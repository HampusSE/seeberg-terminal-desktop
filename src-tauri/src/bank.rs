//! Windows. Bankens två InPrivate-vyer har ingen Tauri-brygga och ingen felsökningsport.
//! Endast den synliga vyn får hantera inloggning och användarens egna bankärenden.
//! Alla COM-objekt skapas, används och stängs på fönstrets STA-tråd.
use serde_json::{json, Value};
use std::{
    cell::{Cell, RefCell},
    rc::Rc,
    sync::mpsc,
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    core::{w, Interface, Result as Win, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::{E_FAIL, HWND, RECT},
        UI::{
            HiDpi::GetDpiForWindow,
            WindowsAndMessaging::{
                CreateWindowExW, DestroyWindow, GetClientRect, SetWindowPos, HWND_BOTTOM, HWND_TOP,
                SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
                SWP_SHOWWINDOW, WS_CHILD, WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_DISABLED,
            },
        },
    },
};

const ORIGIN: &str = "https://www.avanza.se";
const LOGIN: &str = "/logga-in.html";
const OVERVIEW: &str = "/min-ekonomi/oversikt.html";
const HOLDINGS: &str = "/min-ekonomi/innehav.html";
const HISTORY: &str = "/min-ekonomi/transaktioner.html";
const LISTS: &str = "/hall-koll/bevakningslistor.html";
const DEPOSIT: &str = "/overforingar/insattningar.html";
const MAX: usize = 6 * 1024 * 1024;
type Sink = Rc<RefCell<Vec<Value>>>;
fn err() -> windows::core::Error {
    E_FAIL.into()
}
fn approved(url: &str) -> bool {
    url.starts_with("https://www.avanza.se/")
        && tauri::Url::parse(url).is_ok_and(|u| {
            u.origin().ascii_serialization() == ORIGIN
                && u.username().is_empty()
                && u.password().is_none()
        })
}
fn book_id(id: &str) -> bool {
    !id.starts_with('0') && (1..=15).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit())
}
fn target(args: &Value, manual: bool) -> Option<String> {
    let path = match args["kind"].as_str()? {
        "overview" => OVERVIEW,
        "holdings" => HOLDINGS,
        "history" | "transactions" => HISTORY,
        "lists" => LISTS,
        "deposit" if manual => DEPOSIT,
        "monthly" if manual => "/manadssparande.html",
        "savings" if manual => "/sparkonto.html",
        "goals" if manual => "/min-ekonomi/sparmal/spara-tillsammans.html",
        "screen" if manual => "/aktier/hitta.html",
        ty => {
            let prefix = match ty {
                "STOCK" => "/aktier/om-aktien.html/",
                "FUND" => "/fonder/om-fonden.html/",
                "INDEX" => "/index/om-indexet.html/",
                "EXCHANGE_TRADED_FUND" => "/borshandlade-produkter/etf-torg/om-fonden.html/",
                _ => return None,
            };
            let book = args["book"].as_str()?;
            if !book_id(book) {
                return None;
            }
            return Some(format!("{prefix}{book}"));
        }
    };
    Some(path.into())
}
fn matches_view(path: &str, url: &str) -> bool {
    if !approved(url) {
        return false;
    }
    let Ok(u) = tauri::Url::parse(url) else {
        return false;
    };
    if path == LISTS {
        return u.path() == LISTS
            && u.fragment().is_none()
            && u.query().is_none_or(|s| {
                s.strip_prefix("id=").is_some_and(|id| {
                    !id.is_empty() && id.len() <= 20 && id.bytes().all(|b| b.is_ascii_digit())
                })
            });
    }
    if [OVERVIEW, HOLDINGS, HISTORY].contains(&path) {
        return u.path() == path && u.query().is_none() && u.fragment().is_none();
    }
    u.path() == path
        || u.path()
            .strip_prefix(path)
            .is_some_and(|v| v.starts_with('/'))
}
// Läs bara de förväntade svaren i den aktiva läsvyn. Inga cookies eller autentiseringssvar.
fn resource(path: &str, url: &str) -> Option<&'static str> {
    if !approved(url) {
        return None;
    }
    let u = tauri::Url::parse(url).ok()?;
    let key = u.path().strip_prefix("/_api/")?;
    if path == OVERVIEW && key == "account-overview/overview/categorizedAccounts" {
        return Some("accounts");
    }
    if path == HOLDINGS && key == "position-data/positions" {
        return Some("holdings");
    }
    if path == HISTORY && key == "transactions/list" {
        return Some("history");
    }
    if path == LISTS && key == "watchlist/watchlist" {
        return Some("lists");
    }
    let id = path.rsplit('/').next()?;
    if !book_id(id) {
        return None;
    }
    if path.starts_with("/aktier/") {
        if key == format!("stock-guide/{id}") {
            return Some("info");
        }
        if key == format!("stock-guide/news/{id}") {
            return Some("news");
        }
        if let Some(field) = key.strip_prefix(&format!("stock-guide/{id}/")) {
            return match field {
                "details" => Some("details"),
                "quote" => Some("quote"),
                "marketplace" => Some("marketplace"),
                "orderdepth" => Some("orderdepth"),
                _ => None,
            };
        }
    } else if path.starts_with("/fonder/") {
        for (prefix, name) in [
            ("fund-reference/reference/", "main"),
            ("fund-reference/portfolio-data/", "extra"),
            ("fund-guide/total-fee/", "fee"),
        ] {
            if key == format!("{prefix}{id}") {
                return Some(name);
            }
        }
        if key == format!("fund-guide/chart/{id}/one_year") {
            return Some("today");
        }
    } else if path.starts_with("/index/") && key == format!("market-index/{id}") {
        return Some("main");
    } else if path.starts_with("/borshandlade-produkter/") {
        if key == format!("market-etf/{id}") {
            return Some("main");
        }
        if key == format!("market-etf/{id}/details") {
            return Some("extra");
        }
    }
    if key == format!("price-chart/stock/{id}") {
        let mut periods = u.query_pairs().filter(|(k, _)| k == "timePeriod");
        let (_, period) = periods.next()?;
        if periods.next().is_some() {
            return None;
        }
        return [
            "today",
            "one_week",
            "one_month",
            "three_months",
            "one_year",
            "five_years",
        ]
        .into_iter()
        .find(|&s| s == period);
    }
    None
}
fn text(get: impl FnOnce(*mut PWSTR) -> Win<()>) -> Win<String> {
    let mut data = PWSTR::null();
    get(&mut data)?;
    Ok(CoTaskMemPWSTR::from(data).to_string())
}
fn src(view: &ICoreWebView2) -> Win<String> {
    text(|s| unsafe { view.Source(s) })
}
fn capture(
    view: &ICoreWebView2,
    env: &ICoreWebView2Environment,
    path: &str,
    items: Sink,
) -> Win<()> {
    let path = path.to_owned();
    let env = env.clone();
    let mut token = 0;
    unsafe {
        view.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
        view.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                let a = args.ok_or_else(err)?;
                let req = a.Request()?;
                let url = text(|s| req.Uri(s))?;
                let method = text(|s| req.Method(s))?;
                if !matches!(method.as_str(), "GET" | "HEAD" | "OPTIONS")
                    || !(approved(&url)
                        || url.starts_with("https://cdn.avanza.se/")
                        || url.starts_with("data:")
                        || url.starts_with("blob:https://www.avanza.se/"))
                    || url.starts_with("https://www.avanza.se/handla/order")
                    || url.starts_with("https://www.avanza.se/_api/trading")
                    || url.starts_with("https://www.avanza.se/_api/order-entry")
                {
                    let denied = env.CreateWebResourceResponse(None, 403, w!("Denied"), w!(""))?;
                    a.SetResponse(&denied)?;
                }
                Ok(())
            })),
            &mut token,
        )?;
        view.cast::<ICoreWebView2_2>()?
            .add_WebResourceResponseReceived(
                &WebResourceResponseReceivedEventHandler::create(Box::new(move |sender, args| {
                    let (Some(v), Some(a)) = (sender, args) else {
                        return Ok(());
                    };
                    if !matches_view(&path, &src(&v)?) {
                        return Ok(());
                    }
                    let req = a.Request()?;
                    if text(|s| req.Method(s))? != "GET" {
                        return Ok(());
                    }
                    let url = text(|s| req.Uri(s))?;
                    let Some(name) = resource(&path, &url) else {
                        return Ok(());
                    };
                    let response = a.Response()?;
                    let mut status = 0;
                    response.StatusCode(&mut status)?;
                    if status != 200 {
                        if items.borrow().len() < 24 {
                            items.borrow_mut().push(json!({"key":name,"status":status}))
                        }
                        return Ok(());
                    }
                    let sink = items.clone();
                    response.GetContent(
                        &WebResourceResponseViewGetContentCompletedHandler::create(Box::new(
                            move |r, stream| {
                                if r.is_err() || stream.is_none() || sink.borrow().len() >= 24 {
                                    return Ok(());
                                }
                                let stream = stream.unwrap();
                                let mut buf = vec![0u8; 32768];
                                let mut bytes = Vec::new();
                                loop {
                                    let mut n = 0;
                                    if stream
                                        .Read(
                                            buf.as_mut_ptr().cast(),
                                            buf.len() as u32,
                                            Some(&mut n),
                                        )
                                        .is_err()
                                    {
                                        return Ok(());
                                    }
                                    if n == 0 {
                                        break;
                                    }
                                    if bytes.len() + n as usize > MAX {
                                        return Ok(());
                                    }
                                    bytes.extend_from_slice(&buf[..n as usize]);
                                }
                                if let Ok(data) = serde_json::from_slice::<Value>(&bytes) {
                                    sink.borrow_mut()
                                        .push(json!({"key":name,"status":200,"data":data}));
                                } else {
                                    sink.borrow_mut().push(json!({"key":name,"status":422}));
                                }
                                Ok(())
                            },
                        )),
                    )?;
                    Ok(())
                })),
                &mut token,
            )?;
    }
    Ok(())
}

// Eget barnfönster gör lagret oberoende av ordningen mellan Wry och WebView2.
// Läsaren är avstängd för inmatning och ligger alltid helt utanför klientytan.
// Då kan även sidor som väntar på en aktiv vy initiera sina tabeller.
struct Host(HWND);
impl Host {
    fn new(parent: HWND, read_only: bool) -> Win<Self> {
        let mut style = WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS;
        if read_only {
            style |= WS_DISABLED;
        }
        unsafe {
            Ok(Self(CreateWindowExW(
                Default::default(),
                w!("STATIC"),
                w!(""),
                style,
                0,
                0,
                1,
                1,
                Some(parent),
                None,
                None,
                None,
            )?))
        }
    }
    fn layout(&self, parent: HWND, read_only: bool) -> Win<RECT> {
        unsafe {
            let mut r = RECT::default();
            GetClientRect(parent, &mut r)?;
            let dpi = GetDpiForWindow(parent).max(96) as i32;
            let x = 14 * dpi / 96;
            let y = 104 * dpi / 96;
            let (left, top, width, height) = if read_only {
                (-1500, 0, 1440, 960)
            } else {
                (x, y, (r.right - 2 * x).max(1), (r.bottom - x - y).max(1))
            };
            SetWindowPos(
                self.0,
                None,
                left,
                top,
                width,
                height,
                SWP_NOACTIVATE | SWP_NOZORDER,
            )?;
            Ok(RECT {
                left: 0,
                top: 0,
                right: width,
                bottom: height,
            })
        }
    }
    fn display(&self, read_only: bool) -> Win<()> {
        unsafe {
            SetWindowPos(
                self.0,
                Some(if read_only { HWND_BOTTOM } else { HWND_TOP }),
                0,
                0,
                0,
                0,
                SWP_SHOWWINDOW | SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            )
        }
    }
    fn hide(&self) -> Win<()> {
        unsafe {
            SetWindowPos(
                self.0,
                None,
                0,
                0,
                0,
                0,
                SWP_HIDEWINDOW | SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER,
            )
        }
    }
}
impl Drop for Host {
    fn drop(&mut self) {
        unsafe {
            let _ = DestroyWindow(self.0);
        }
    }
}

struct View {
    host: Host,
    nav: Rc<Cell<&'static str>>,
    news: Rc<Cell<bool>>,
    ctl: ICoreWebView2Controller,
    web: ICoreWebView2,
    path: String,
    items: Sink,
}
impl Drop for View {
    fn drop(&mut self) {
        unsafe {
            let _ = self.ctl.Close();
        }
    }
}
impl View {
    fn layout(&self, hwnd: HWND) -> Win<()> {
        let rect = self.host.layout(hwnd, !self.path.is_empty())?;
        unsafe { self.ctl.SetBounds(rect) }
    }
    fn hide(&self) -> Win<()> {
        self.host.hide()?;
        unsafe {
            self.ctl.SetIsVisible(false)?;
            self.web.Navigate(w!("about:blank"))
        }
    }
    fn show(&self, url: &str) -> Win<()> {
        unsafe {
            self.web.Navigate(&HSTRING::from(url))?;
            self.ctl.SetIsVisible(true)?;
            self.host.display(false)?;
            let _ = self
                .ctl
                .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        }
        Ok(())
    }
}
type Slot = Rc<RefCell<Option<View>>>;
struct Session {
    id: String,
    hwnd: HWND,
    env: Option<ICoreWebView2Environment>,
    front: Slot,
    reader: Slot,
    broken: Rc<Cell<bool>>,
    reading: String,
    signed: Rc<Cell<bool>>,
}
thread_local! {static SESSION:RefCell<Option<Session>>=const{RefCell::new(None)};}
#[path = "reader.rs"]
pub mod reader;

// Både banken och nyhetsläsaren ska sakna åtkomst till Tauri, lösenord och nedladdningar.
fn private_view(host: Host, ctl: ICoreWebView2Controller, path: String) -> Win<View> {
    let mut token = 0;
    unsafe {
        ctl.SetIsVisible(false)?;
        let web = ctl.CoreWebView2()?;
        let items = Sink::default();
        let nav = Rc::new(Cell::new("waiting"));
        let view = View {
            host,
            nav: nav.clone(),
            news: Rc::new(Cell::new(false)),
            ctl,
            web: web.clone(),
            path: path.clone(),
            items: items.clone(),
        };
        let s = web.Settings()?;
        s.SetAreDefaultContextMenusEnabled(false)?;
        s.SetAreDevToolsEnabled(false)?;
        s.SetAreHostObjectsAllowed(false)?;
        s.SetIsWebMessageEnabled(false)?;
        s.SetIsStatusBarEnabled(false)?;
        s.cast::<ICoreWebView2Settings3>()?
            .SetAreBrowserAcceleratorKeysEnabled(false)?;
        let settings = s.cast::<ICoreWebView2Settings4>()?;
        settings.SetIsGeneralAutofillEnabled(false)?;
        settings.SetIsPasswordAutosaveEnabled(false)?;
        web.add_NewWindowRequested(
            &NewWindowRequestedEventHandler::create(Box::new(|_, a| {
                a.ok_or_else(err)?.SetHandled(true)
            })),
            &mut token,
        )?;
        web.cast::<ICoreWebView2_4>()?.add_DownloadStarting(
            &DownloadStartingEventHandler::create(Box::new(|_, a| {
                a.ok_or_else(err)?.SetCancel(true)
            })),
            &mut token,
        )?;
        web.add_PermissionRequested(
            &PermissionRequestedEventHandler::create(Box::new(|_, a| {
                a.ok_or_else(err)?
                    .SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)
            })),
            &mut token,
        )?;

        Ok(view)
    }
}
fn configure(
    host: Host,
    ctl: ICoreWebView2Controller,
    env: &ICoreWebView2Environment,
    path: String,
    hwnd: HWND,
) -> Win<View> {
    let mut token = 0;
    unsafe {
        let view = private_view(host, ctl, path.clone())?;
        let web = view.web.clone();
        let s = web.Settings()?;
        let nav = view.nav.clone();
        let items = view.items.clone();
        let dest = path.clone();
        web.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, a| {
                let args = a.ok_or_else(err)?;
                let u = text(|s| args.Uri(s)).unwrap_or_default();
                let allowed = if dest.is_empty() {
                    approved(&u) || u == "about:blank"
                } else {
                    matches_view(&dest, &u)
                };
                if !allowed {
                    nav.set(if u.starts_with(&format!("{ORIGIN}{LOGIN}")) {
                        "expired"
                    } else {
                        "blocked"
                    });
                    args.SetCancel(true)?
                }
                Ok(())
            })),
            &mut token,
        )?;
        if !path.is_empty() {
            let state = view.nav.clone();
            web.add_NavigationCompleted(
                &NavigationCompletedEventHandler::create(Box::new(move |_, a| {
                    if state.get() == "waiting" {
                        let mut ok = Default::default();
                        a.ok_or_else(err)?.IsSuccess(&mut ok)?;
                        state.set(if ok.as_bool() { "loaded" } else { "error" });
                    }
                    Ok(())
                })),
                &mut token,
            )?;
        }
        view.layout(hwnd)?;
        if path.is_empty() {
            #[cfg(not(test))]
            view.show(&format!("{ORIGIN}{LOGIN}"))?;
        } else {
            s.SetAreDefaultScriptDialogsEnabled(false)?;
            capture(&web, env, &path, items)?;
            view.host.display(true)?;
            view.ctl.SetIsVisible(true)?;
            web.Navigate(&HSTRING::from(format!("{ORIGIN}{path}")))?;
        }
        Ok(view)
    }
}
fn create(s: &Session, path: String) -> Win<()> {
    let env = s.env.as_ref().ok_or_else(err)?.clone();
    let env10 = env.cast::<ICoreWebView2Environment10>()?;
    let hwnd = s.hwnd;
    let host = Host::new(hwnd, !path.is_empty())?;
    let dest = Rc::downgrade(if path.is_empty() { &s.front } else { &s.reader });
    let broken = s.broken.clone();
    unsafe {
        let options = env10.CreateCoreWebView2ControllerOptions()?;
        options.SetIsInPrivateModeEnabled(true)?;
        env10.CreateCoreWebView2ControllerWithOptions(
            host.0,
            &options,
            &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |hr, c| {
                if let Some(slot) = dest.upgrade() {
                    match hr.and_then(|_| configure(host, c.ok_or_else(err)?, &env, path, hwnd)) {
                        Ok(view) => *slot.borrow_mut() = Some(view),
                        Err(_) => broken.set(true),
                    }
                } else if let Some(c) = c {
                    let _ = c.Close();
                }
                Ok(())
            })),
        )
    }
}
fn start(hwnd: HWND, id: String) -> Win<()> {
    let dir = std::env::var_os("LOCALAPPDATA").ok_or_else(err)?;
    let data = std::path::PathBuf::from(dir)
        .join("se.seeberg.terminal.desktop")
        .join(if cfg!(test) {
            "PublicViewTest"
        } else {
            "PrivateBankView"
        });
    let session = Session {
        id: id.clone(),
        hwnd,
        env: None,
        front: Slot::default(),
        reader: Slot::default(),
        broken: Rc::new(Cell::new(false)),
        reading: String::new(),
        signed: Rc::new(Cell::new(false)),
    };
    SESSION.with(|x| *x.borrow_mut() = Some(session));
    unsafe {
        CreateCoreWebView2EnvironmentWithOptions(
            PCWSTR::null(),
            &HSTRING::from(data.as_os_str()),
            None,
            &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |status, env| {
                SESSION.with(|x| {
                    let mut binding = x.borrow_mut();
                    if let Some(s) = binding.as_mut().filter(|s| s.id == id) {
                        s.env = env;
                        if status.is_err() || create(s, String::new()).is_err() {
                            s.broken.set(true);
                        }
                    }
                });
                Ok(())
            })),
        )
    }
}
pub fn shutdown() {
    SESSION.with(|x| {
        x.borrow_mut().take();
    });
}
pub fn resize() {
    reader::resize();
    SESSION.with(|x| {
        if let Ok(state) = x.try_borrow() {
            if let Some(s) = state.as_ref() {
                if let Some(v) = s.front.borrow().as_ref() {
                    let _ = v.layout(s.hwnd);
                }
            }
        }
    });
}
// Endast en läsflik i den dolda aktievyn, aldrig i inloggningen eller ett bankärende.
const STOCK_NEWS: &str = r#"(() => {
  const tabs = Array.from(document.querySelectorAll('button[role="tab"]')).filter(t =>
    t.getClientRects().length && [t.textContent,t.getAttribute('aria-label')].some(s=>s && /^Nyheter\s*&\s*Forum$/i.test(s.trim())) &&
    !t.closest('form, [contenteditable=true]') && !t.matches('[aria-disabled=true],:disabled'));
  if (tabs.length !== 1) return false;
  const tab = tabs[0];
  if (tab.getAttribute('aria-selected') !== 'true') tab.click();
  return true;
})()"#;
const SIGNED: &str = r#"Array.from(document.querySelectorAll('button,[role=button]')).some(b=>b.getClientRects().length&&[b.textContent,b.getAttribute('aria-label')].some(s=>s&&/^Logga\s+ut$/i.test(s.trim())))"#;
fn run(hwnd: HWND, q: &Value) -> Win<Value> {
    let cmd = q["cmd"].as_str().ok_or_else(err)?;
    let id = q["session"]
        .as_str()
        .filter(|s| s.len() == 36)
        .ok_or_else(err)?;
    if matches!(cmd, "begin" | "show") && reader::active() {
        return Err(err());
    }
    if cmd == "begin" {
        if SESSION.with(|s| s.borrow().is_some()) {
            return Err(err());
        }
        start(hwnd, id.into())?;
        return Ok(json!(true));
    }
    SESSION.with(|x| {
        let mut binding = x.borrow_mut();
        let s = binding.as_mut().filter(|s| s.id == id).ok_or_else(err)?;
        if cmd == "close" {
            binding.take();
            return Ok(json!(true));
        }
        if s.broken.get() {
            return Err(err());
        }
        if cmd == "end-read" {
            if s.reading == q["ticket"].as_str().unwrap_or("") {
                s.reader = Slot::default();
                s.reading.clear()
            }
            return Ok(json!(true));
        }
        if cmd == "read" {
            if !s.signed.get() || !s.reading.is_empty() {
                return Err(err());
            }
            let path = target(q, false).ok_or_else(err)?;
            s.reading = q["ticket"]
                .as_str()
                .filter(|v| v.len() == 36)
                .ok_or_else(err)?
                .to_owned();
            create(s, path)?;
            return Ok(json!(true));
        }
        let front = s.front.borrow();
        let Some(f) = front.as_ref() else {
            return Ok(json!({"waiting":true}));
        };
        match cmd {
            "login" => {
                if !s.signed.get() {
                    let location = src(&f.web)?;
                    if approved(&location) && !location.starts_with(&format!("{ORIGIN}{LOGIN}")) {
                        let signed = s.signed.clone();
                        let web = f.web.clone();
                        unsafe {
                            f.web.ExecuteScript(
                                &HSTRING::from(SIGNED),
                                &ExecuteScriptCompletedHandler::create(Box::new(
                                    move |status, value| {
                                        if status.is_ok()
                                            && value == "true"
                                            && src(&web).is_ok_and(|current| current == location)
                                        {
                                            signed.set(true)
                                        }
                                        Ok(())
                                    },
                                )),
                            )?
                        }
                    }
                }
                if s.signed.get() {
                    f.hide()?;
                }
                Ok(json!({"signed":s.signed.get()}))
            }
            "hide" => {
                f.hide()?;
                Ok(json!(true))
            }
            "show" if s.signed.get() => {
                let path = target(q, true).ok_or_else(err)?;
                f.layout(hwnd)?;
                f.show(&format!("{ORIGIN}{path}"))?;
                Ok(json!(true))
            }
            "back" if s.signed.get() => {
                unsafe {
                    f.web.GoBack()?;
                }
                Ok(json!(true))
            }
            "poll" if s.signed.get() && Some(s.reading.as_str()) == q["ticket"].as_str() => {
                let r = s.reader.borrow();
                let Some(view) = r.as_ref() else {
                    return Ok(json!({"waiting":true}));
                };
                let state = view.nav.get();
                if matches!(state, "expired" | "blocked" | "error")
                    || !matches_view(&view.path, &src(&view.web)?)
                {
                    return Ok(json!({"waiting":true,"navigation":state}));
                }
                if q["news"] == true
                    && state == "loaded"
                    && view.path.starts_with("/aktier/om-aktien.html/")
                    && !view.news.replace(true)
                    && !view.items.borrow().iter().any(|row| row["key"] == "news")
                {
                    let done = view.news.clone();
                    unsafe {
                        view.web.ExecuteScript(
                            &HSTRING::from(STOCK_NEWS),
                            &ExecuteScriptCompletedHandler::create(Box::new(
                                move |status, value| {
                                    done.set(status.is_ok() && value == "true");
                                    Ok(())
                                },
                            )),
                        )?
                    }
                }
                let data = std::mem::take(&mut *view.items.borrow_mut());
                Ok(json!({"items":data,"navigation":state}))
            }
            _ => Err(err()),
        }
    })
}
// Privat kanal från den paketerade tjänsten. Inga godtyckliga skript, länkar eller kommandon från webbsidor.
pub fn route(
    app: &tauri::AppHandle,
    hwnd: usize,
    request: Value,
    sender: std::sync::Weak<mpsc::Sender<String>>,
) {
    let _=app.run_on_main_thread(move||{
 if let Some(tx)=sender.upgrade(){
 let result=run(HWND(hwnd as *mut _),&request);
 let _=tx.send(json!({"bank":request["bank"],"ok":result.is_ok(),"value":result.unwrap_or(Value::Null)}).to_string());
 }
 });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bank_layer() {
        use windows::Win32::UI::WindowsAndMessaging::*;
        unsafe {
            let parent = CreateWindowExW(
                Default::default(),
                w!("STATIC"),
                w!("Kontroll"),
                WS_OVERLAPPEDWINDOW,
                0,
                0,
                1280,
                900,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            {
                let app = Host::new(parent, false).unwrap();
                let front = Host::new(parent, false).unwrap();
                let reader = Host::new(parent, true).unwrap();
                app.display(false).unwrap();
                assert_eq!(GetTopWindow(Some(parent)).unwrap(), app.0);
                let frame = front.layout(parent, false).unwrap();
                assert!(frame.bottom > 0 && frame.right > 0);
                for _ in 0..2 {
                    front.display(false).unwrap();
                    reader.layout(parent, true).unwrap();
                    reader.display(true).unwrap();
                    assert_eq!(GetTopWindow(Some(parent)).unwrap(), front.0);
                    assert_eq!(GetWindow(front.0, GW_HWNDNEXT).unwrap(), app.0);
                    let mut r = RECT::default();
                    GetWindowRect(reader.0, &mut r).unwrap();
                    let mut bounds = RECT::default();
                    GetWindowRect(parent, &mut bounds).unwrap();
                    assert!(r.right < bounds.left);
                    assert_ne!(
                        GetWindowLongW(reader.0, GWL_STYLE) as u32 & WS_DISABLED.0,
                        0
                    );
                    front.hide().unwrap();
                    assert_eq!(GetWindowLongW(front.0, GWL_STYLE) as u32 & WS_VISIBLE.0, 0);
                }
            }
            DestroyWindow(parent).unwrap();
        }
    }
    #[test]
    fn allowlist() {
        assert!(!approved("https://www.avanza.se.other.test/"));
        assert!(!approved("https://www.avanza.se@other.test/"));
        assert!(!approved("http://www.avanza.se/"));
        for page in ["deposit", "monthly", "savings", "goals", "screen"] {
            assert!(target(&json!({"kind":page}), false).is_none());
            assert!(target(&json!({"kind":page}), true).is_some());
        }
        assert!(target(&json!({"kind":"FUND","book":"123/../../"}), true).is_none());
        assert!(!matches_view(
            LISTS,
            &format!("{ORIGIN}{LISTS}?id=4&token=a")
        ));
        assert!(matches_view(LISTS, &format!("{ORIGIN}{LISTS}?id=123")));
        let p = target(&json!({"kind":"STOCK","book":"5247"}), false).unwrap();
        assert_eq!(
            resource(&p, "https://www.avanza.se/_api/stock-guide/5247/quote"),
            Some("quote")
        );
        assert_eq!(
            resource(&p, "https://www.avanza.se/_api/stock-guide/52471/quote"),
            None
        );
        assert_eq!(
            resource(
                &p,
                "https://www.avanza.se/_api/account-overview/overview/categorizedAccounts"
            ),
            None
        );
        assert_eq!(
            resource(LOGIN, "https://www.avanza.se/_api/authentication/sessions"),
            None
        );
        assert_eq!(
            resource(HOLDINGS, "https://www.avanza.se/_api/transactions/list"),
            None
        );
    }
    #[test]
    #[ignore = "Öppnar en dold offentlig kurssida i en tillfällig WebView2-profil"]
    fn public_webview() {
        use std::time::{Duration, Instant};
        use windows::Win32::{
            System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED},
            UI::WindowsAndMessaging::*,
        };
        fn spin(mut f: impl FnMut() -> bool) {
            let start = Instant::now();
            while start.elapsed() < Duration::from_secs(20) {
                unsafe {
                    let mut msg = MSG::default();
                    while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                        let _ = TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                }
                if f() {
                    return;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            panic!("Tiden gick ut")
        }
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok().unwrap();
            let hwnd = CreateWindowExW(
                Default::default(),
                w!("STATIC"),
                w!("Kontroll"),
                WS_OVERLAPPEDWINDOW,
                0,
                0,
                1280,
                900,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            let id = "11111111-2222-4333-8444-555555555555";
            start(hwnd, id.into()).unwrap();
            spin(|| {
                SESSION.with(|x| {
                    let a = x.borrow();
                    let s = a.as_ref().unwrap();
                    assert!(!s.broken.get());
                    let ready = s.front.borrow().is_some();
                    ready
                })
            });
            SESSION.with(|x| x.borrow().as_ref().unwrap().signed.set(true));
            for (kind, book, keys) in [
                ("STOCK", "5247", vec!["quote", "info", "today", "news"]),
                ("FUND", "878733", vec!["main", "today"]),
            ] {
                run(
                    hwnd,
                    &json!({"cmd":"read","session":id,"ticket":id,"book":book,"kind":kind}),
                )
                .unwrap();
                let mut seen = std::collections::BTreeSet::new();
                spin(|| {
                    let v = run(
                        hwnd,
                        &json!({"cmd":"poll","session":id,"ticket":id,"news":true}),
                    )
                    .unwrap();
                    if let Some(rows) = v["items"].as_array() {
                        for r in rows {
                            if r["status"] == 200 {
                                let k = r["key"].as_str().unwrap().to_string();
                                println!("{} {}", kind, k);
                                seen.insert(k);
                            }
                        }
                    }
                    keys.iter().all(|k| seen.contains(*k))
                });
                run(hwnd, &json!({"cmd":"end-read","session":id,"ticket":id})).unwrap();
            }
            shutdown();
            if let Ok(url) = std::env::var("SEEBERG_TEST_ARTICLE") {
                assert_eq!(reader::publisher(&url), Some("placera.se"));
                reader::open(hwnd, 101, url.clone()).unwrap();
                assert!(reader::open(hwnd, 102, url.clone()).is_err());
                spin(|| reader::status(101, false) != "waiting");
                assert_eq!(reader::status(101, false), "loaded");
                assert_eq!(reader::status(101, true), "closed");
                assert!(!reader::active());
                reader::open(hwnd, 102, url).unwrap();
                assert_eq!(reader::status(101, true), "closed");
                assert!(reader::active());
                reader::shutdown();
                println!("ARTICLE loaded, closed, reopened");
            }
            DestroyWindow(hwnd).unwrap();
        }
    }
}
