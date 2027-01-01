//! Fristående artikelvy. Inga cookies, nätverkshändelser eller sidtexter delas med banken eller appen.
use super::*;
use std::time::{Duration, Instant};

pub fn publisher(value: &str) -> Option<&'static str> {
    let u = tauri::Url::parse(value).ok()?;
    if value.len() > 3072
        || u.scheme() != "https"
        || u.port().is_some()
        || !u.username().is_empty()
        || u.password().is_some()
        || u.path().len() < 2
    {
        return None;
    }
    match u.host_str()? {
        "view.news.eu.nasdaq.com" if u.path() == "/view" => Some("view.news.eu.nasdaq.com"),
        "www.placera.se" | "placera.se" => Some("placera.se"),
        "www.mfn.se" | "mfn.se" => Some("mfn.se"),
        "www.scb.se" if u.path().starts_with("/hitta-statistik/") => Some("www.scb.se"),
        "www.riksbank.se" if u.path().starts_with("/sv/") => Some("www.riksbank.se"),
        "www.ecb.europa.eu" if u.path().starts_with("/press/") => Some("www.ecb.europa.eu"),
        "www.avanza.se"
            if u.path().starts_with("/placera/") || u.path().starts_with("/nyheter/") =>
        {
            Some("www.avanza.se")
        }
        _ => None,
    }
}
struct Reader {
    id: u64,
    parent: HWND,
    view: Slot,
    broken: Rc<Cell<bool>>,
    start: Instant,
}
thread_local! {static READER:RefCell<Option<Reader>>=const{RefCell::new(None)};}
pub fn active() -> bool {
    READER.with(|r| r.borrow().is_some())
}
pub fn resize() {
    READER.with(|r| {
        if let Ok(state) = r.try_borrow() {
            if let Some(reader) = state.as_ref() {
                if let Ok(front) = reader.view.try_borrow() {
                    if let Some(v) = front.as_ref() {
                        let _ = v.layout(reader.parent);
                    }
                }
            }
        }
    })
}
pub fn shutdown() {
    READER.with(|r| {
        let old = r.borrow_mut().take();
        drop(old);
    });
}
pub fn status(id: u64, close: bool) -> &'static str {
    READER.with(|r| {
        let mut state = r.borrow_mut();
        let Some(reader) = state.as_ref().filter(|v| v.id == id) else {
            return "closed";
        };
        if close {
            let old = state.take();
            drop(state);
            drop(old);
            return "closed";
        }
        if reader.broken.get() {
            return "error";
        }
        let status = reader
            .view
            .borrow()
            .as_ref()
            .map(|view| view.nav.get())
            .unwrap_or("waiting");
        if status == "waiting" && reader.start.elapsed() > Duration::from_secs(22) {
            "slow"
        } else {
            status
        }
    })
}
fn configure_article(
    parent: HWND,
    host: Host,
    controller: ICoreWebView2Controller,
    url: String,
) -> Win<View> {
    let site = publisher(&url).ok_or_else(err)?;
    let v = private_view(host, controller, String::new())?;
    let mut token = 0;
    unsafe {
        v.web.Settings()?.SetAreDefaultScriptDialogsEnabled(false)?;
        let state = v.nav.clone();
        v.web.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                let args = args.ok_or_else(err)?;
                let target = text(|s| args.Uri(s))?;
                if publisher(&target) != Some(site) {
                    args.SetCancel(true)?;
                    state.set("blocked");
                } else {
                    state.set("waiting");
                }
                Ok(())
            })),
            &mut token,
        )?;
        let state = v.nav.clone();
        v.web.add_NavigationCompleted(
            &NavigationCompletedEventHandler::create(Box::new(move |_, args| {
                let args = args.ok_or_else(err)?;
                let mut ok = Default::default();
                args.IsSuccess(&mut ok)?;
                let mut status = 0;
                args.cast::<ICoreWebView2NavigationCompletedEventArgs2>()?
                    .HttpStatusCode(&mut status)?;
                if state.get() != "blocked" {
                    state.set(if ok.as_bool() && (200..400).contains(&status) {
                        "loaded"
                    } else {
                        "error"
                    });
                }
                Ok(())
            })),
            &mut token,
        )?;
    }
    v.layout(parent)?;
    v.show(&url)?;
    Ok(v)
}
pub fn open(parent: HWND, id: u64, url: String) -> Win<()> {
    if active()
        || publisher(&url).is_none()
        || SESSION.with(|s| {
            s.borrow().as_ref().is_some_and(|s| {
                !s.signed.get()
                    || s.front.borrow().as_ref().is_some_and(|v| unsafe {
                        let mut visible = Default::default();
                        v.ctl.IsVisible(&mut visible).is_err() || visible.as_bool()
                    })
            })
        })
    {
        return Err(err());
    }
    let data = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or_else(err)?)
        .join("se.seeberg.terminal.desktop")
        .join(if cfg!(test) {
            "NewsReaderTest"
        } else {
            "NewsReader"
        });
    let view = Slot::default();
    let dest = Rc::downgrade(&view);
    let broken = Rc::new(Cell::new(false));
    let entry = Reader {
        id,
        parent,
        view,
        broken: broken.clone(),
        start: Instant::now(),
    };
    unsafe {
        CreateCoreWebView2EnvironmentWithOptions(
            PCWSTR::null(),
            &HSTRING::from(data.as_os_str()),
            None,
            &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |hr, env| {
                if dest.upgrade().is_none() {
                    return Ok(());
                }
                let failed = broken.clone();
                let result = hr.and_then(|_| {
                    let env = env.ok_or_else(err)?.cast::<ICoreWebView2Environment10>()?;
                    let options = env.CreateCoreWebView2ControllerOptions()?;
                    options.SetIsInPrivateModeEnabled(true)?;
                    let host = Host::new(parent, false)?;
                    env.CreateCoreWebView2ControllerWithOptions(
                        host.0,
                        &options,
                        &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(
                            move |result, c| {
                                if let Some(slot) = dest.upgrade() {
                                    match result.and_then(|_| {
                                        configure_article(parent, host, c.ok_or_else(err)?, url)
                                    }) {
                                        Ok(v) => *slot.borrow_mut() = Some(v),
                                        Err(_) => failed.set(true),
                                    }
                                } else if let Some(c) = c {
                                    let _ = c.Close();
                                }
                                Ok(())
                            },
                        )),
                    )
                });
                if result.is_err() {
                    broken.set(true);
                }
                Ok(())
            })),
        )?;
    }
    READER.with(|r| *r.borrow_mut() = Some(entry));
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn separate_sites() {
        assert_eq!(
            publisher("https://www.placera.se/telegram/x"),
            Some("placera.se")
        );
        assert_eq!(
            publisher("https://www.scb.se/hitta-statistik/x"),
            Some("www.scb.se")
        );
        for url in [
            "https://placera.se.evil.test/x",
            "https://www.placera.se@bank.example/a",
            "https://a@www.placera.se/nyhet",
            "https://www.avanza.se/logga-in.html",
            "https://www.avanza.se/nyheter/../_api/order",
            "http://www.placera.se/artikel",
            "https://www.ecb.europa.eu/account",
            "https://www.scb.se:8443/hitta-statistik/x",
            "file:///tmp/test",
        ] {
            assert!(publisher(url).is_none());
        }
    }
}
