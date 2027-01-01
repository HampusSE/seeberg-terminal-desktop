#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bank;
mod vault;
use bank::reader;
use tauri_plugin_notification::NotificationExt;
mod market;
mod reports;
use std::{
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc, Arc, Mutex,
    },
    time::Duration,
};
use tauri::{Manager, State};

use serde_json::{json, Value};
type Answer = Result<Value, String>;
type Replies = Arc<Mutex<std::collections::HashMap<u64, mpsc::Sender<Answer>>>>;
struct Worker {
    child: Child,
    pending: Replies,
    writer: Arc<mpsc::Sender<String>>,
}
struct Service(Option<Worker>);
static SERIAL: AtomicU64 = AtomicU64::new(1);
fn permitted(action: &str) -> bool {
    matches!(
        action,
        "state"
            | "hub/status"
            | "hub/warm"
            | "hub/review"
            | "hub/select"
            | "hub/connect"
            | "hub/return"
            | "hub/bank-page"
            | "hub/close"
            | "hub/refresh"
            | "hub/retry"
            | "hub/find"
            | "hub/instrument"
            | "hub/preview"
            | "hub/handoff"
            | "hub/prompt"
            | "hub/ask"
            | "hub/schedule"
            | "hub/arm"
            | "hub/halt"
            | "hub/job"
            | "active/view"
            | "active/stop"
            | "active/replay"
            | "active/continuous"
            | "signin"
            | "loginStatus"
            | "cancelLogin"
            | "signout"
            | "prepare"
            | "ask"
            | "models"
            | "news"
            | "headlines"
            | "notices"
            | "stockholm"
            | "insights/day"
            | "insights/events"
            | "insights/company"
            | "insights/save"
            | "insights/sectors"
            | "insights/map"
            | "insights/days"
            | "insights/quality"
            | "insights/report"
            | "insights/export"
            | "insights/panel"
            | "insights/replay"
            | "insights/rounds"
            | "insights/prepare"
            | "insights/ask"
            | "lab/view"
            | "lab/feed"
            | "lab/preview"
            | "lab/start"
            | "lab/pause"
            | "lab/resume"
            | "lab/stop"
            | "outlook/view"
            | "outlook/day"
            | "outlook/toggle"
            | "outlook/add"
            | "outlook/remove"
            | "chat/context"
            | "chat/prepare"
            | "chat/start"
            | "chat/poll"
            | "chat/stop"
            | "brief/view"
            | "brief/save"
            | "brief/read"
            | "brief/shown"
            | "brief/rule"
            | "brief/remove"
            | "brief/cancel"
            | "brief/prepare"
            | "brief/ask"
            | "brief/auto"
            | "brief/restore"
            | "brief/forget"
            | "reference"
            | "research"
            | "preview"
            | "confirm"
            | "cancel"
            | "fees"
            | "alert"
            | "remove"
            | "start"
            | "stop"
            | "ideas/view"
            | "ideas/begin"
            | "ideas/answer"
            | "ideas/market"
            | "ideas/register"
            | "ideas/resolve"
            | "board/view"
            | "board/lookup"
            | "board/plan"
            | "board/start"
            | "board/stop"
            | "board/trial"
            | "board/lock"
            | "board/forward"
            | "board/momentum"
            | "board/freeze"
            | "studies/view"
            | "studies/files"
            | "studies/insider"
            | "studies/shorts"
    )
}
impl Service {
    fn launch(
        root: &Path,
        dir: &Path,
        desktop: Option<(tauri::AppHandle, usize)>,
    ) -> Option<Worker> {
        let mut command = Command::new(root.join("node.exe"));
        // Paketeringsprovet ska vara fristående även på en ansluten utvecklingsdator.
        #[cfg(test)]
        command.env_remove("AVANZA_MCP_DIR");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        command
            // Node 24 kan inte läsa huvudmodulen med Windows utökade sökvägsprefix.
            // Välj mappen själv och låt Node slå upp filen relativt den.
            .arg("desktop-host.mjs")
            .arg(dir);
        #[cfg(test)]
        command.arg(format!("--test-port={}", tests::test_port()));
        let mut child = command
            .env_remove("NODE_OPTIONS")
            .env_remove("NODE_PATH")
            .current_dir(root)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let mut input = child.stdin.take()?;
        let (output, queue) = mpsc::channel::<String>();
        let writer = Arc::new(output);
        let replies = Arc::downgrade(&writer);
        std::thread::spawn(move || {
            for msg in queue {
                if writeln!(input, "{msg}").is_err() {
                    break;
                }
            }
        });
        let stream = child.stdout.take()?;
        let (tx, rx) = mpsc::channel();
        let pending = Replies::default();
        let inbox = pending.clone();
        std::thread::spawn(move || {
            let mut lines = BufReader::new(stream).lines();
            let _ = tx.send(matches!(lines.next(),Some(Ok(line)) if line=="ready"));
            for line in lines.map_while(std::result::Result::ok) {
                let Ok(mut msg) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                if msg["bank"].is_u64() {
                    if matches!(msg["cmd"].as_str(), Some("seal-ai" | "open-ai")) {
                        if desktop.is_some() {
                            if let Some(channel) = replies.upgrade() {
                                let _ = channel.send(vault::reply(&mut msg));
                            }
                        }
                        continue;
                    }
                    if let Some((app, hwnd)) = &desktop {
                        bank::route(app, *hwnd, msg, replies.clone());
                    }
                    continue;
                }
                let Some(id) = msg["id"].as_u64() else {
                    continue;
                };
                let Ok(mut map) = inbox.lock() else { break };
                if let Some(reply) = map.remove(&id) {
                    let answer = if let Some(error) = msg["error"].as_str() {
                        Err(error.to_owned())
                    } else {
                        Ok(msg["value"].take())
                    };
                    let _ = reply.send(answer);
                }
            }
            if let Some((app, _)) = desktop {
                let _ = app.run_on_main_thread(bank::shutdown);
            }
            if let Ok(mut map) = inbox.lock() {
                map.clear();
            };
        });
        if rx.recv_timeout(Duration::from_secs(12)) == Ok(true) {
            Some(Worker {
                child,
                pending,
                writer,
            })
        } else {
            let _ = child.kill();
            let _ = child.wait();
            None
        }
    }
    fn alive(&mut self) -> bool {
        matches!(self.0.as_mut().map(|w| w.child.try_wait()), Some(Ok(None)))
    }
    fn stop(&mut self) {
        if let Some(Worker {
            mut child, writer, ..
        }) = self.0.take()
        {
            drop(writer);
            for _ in 0..100 {
                if matches!(child.try_wait(), Ok(Some(_))) {
                    return;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}
impl Drop for Service {
    fn drop(&mut self) {
        self.stop()
    }
}
struct Desk {
    dir: Option<PathBuf>,
    service: Arc<Mutex<Service>>,
}
impl Desk {
    fn online(&self) -> bool {
        self.service.lock().is_ok_and(|mut s| s.alive())
    }
}
fn workspace(root: &Path) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(root)?;
    let pointer = root.join("workspace.txt");
    if pointer.try_exists()? {
        let contents = std::fs::read_to_string(pointer)?;
        let p = PathBuf::from(contents.trim().trim_start_matches('\u{feff}'));
        if p.is_absolute() && p.join("radar.sqlite").is_file() {
            return Ok(p);
        }
        return Err(std::io::Error::other(
            "Kontrollera sökvägen i workspace.txt",
        ));
    }
    Ok(root.join("data"))
}
#[derive(serde::Serialize)]
struct Payload {
    market: market::Snapshot,
    online: bool,
}
#[tauri::command]
async fn desk_snapshot(
    window: tauri::WebviewWindow,
    desk: State<'_, Desk>,
    months: u32,
) -> Result<Payload, String> {
    if window.label() != "main" {
        return Err("Okänd vy".into());
    }
    let dir = desk
        .dir
        .clone()
        .ok_or("Kontrollera sökvägen till din datamapp i workspace.txt och starta om.")?;
    let online = desk.online();
    tauri::async_runtime::spawn_blocking(move || {
        market::snapshot(&dir, months)
            .map(|market| Payload { market, online })
            .map_err(|_| "Kontrollera den lokala marknadsdatabasen och läs in på nytt.".to_string())
    })
    .await
    .map_err(|_| "Läsningen avbröts".to_string())?
}
fn exchange(service: &Mutex<Service>, action: &str, args: Value) -> Answer {
    if !permitted(action) || !args.is_object() {
        return Err("Okänd åtgärd.".into());
    }
    let id = SERIAL.fetch_add(1, Ordering::Relaxed);
    let payload = json!({"id":id,"action":action,"args":args}).to_string();
    if payload.len() > 48000 {
        return Err("För mycket text.".into());
    }
    let (tx, rx) = mpsc::channel();
    let offline = "Den lokala tjänsten saknas. Kontrollera port 4371 och starta om.";
    let pending = {
        let mut guard = service.lock().map_err(|_| offline)?;
        let worker = guard.0.as_mut().ok_or(offline)?;
        let input = &worker.writer;
        {
            let mut map = worker.pending.lock().map_err(|_| offline)?;
            if map.len() >= 24 {
                return Err("Vänta på pågående anrop.".into());
            }
            map.insert(id, tx);
        }
        if input.send(payload).is_err() {
            worker.pending.lock().map_err(|_| offline)?.remove(&id);
            return Err(offline.into());
        }
        worker.pending.clone()
    };
    match rx.recv_timeout(Duration::from_secs(85)) {
        Ok(result) => result,
        Err(_) => {
            pending.lock().map_err(|_| offline)?.remove(&id);
            Err("Svaret uteblev. Kontrollera utfallet före ett nytt försök.".into())
        }
    }
}

#[tauri::command]
async fn desk_call(
    window: tauri::WebviewWindow,
    desk: State<'_, Desk>,
    action: String,
    args: Value,
) -> Answer {
    if window.label() != "main" {
        return Err("Okänd vy".into());
    }
    let service = desk.service.clone();
    let data_dir = desk.dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if action == "setup/folder" && args == json!({}) {
            let folder = data_dir
                .filter(|p| p.is_dir())
                .ok_or("Datamappen saknas.")?;
            open::that_detached(folder).map_err(|_| "Kunde inte öppna datamappen.")?;
            return Ok(json!({"opened":true}));
        }
        if action == "setup/guide" && args == json!({}) {
            open::that_detached("https://github.com/HampusSE/avanza-mcp")
                .map_err(|_| "Kunde inte öppna guiden.")?;
            return Ok(json!({"opened":true}));
        }
        if action == "insights/folder" && args == json!({}) {
            let root = window
                .path()
                .app_local_data_dir()
                .map_err(|_| "Mappen saknas.")?;
            let dir = reports::folder(&root, false)?;
            open::that_detached(dir).map_err(|_| "Kunde inte öppna rapportmappen.")?;
            return Ok(json!({"opened":true}));
        }
        if action == "insights/export" {
            let root = window
                .path()
                .app_local_data_dir()
                .map_err(|_| "Mappen saknas.")?;
            let report = exchange(&service, &action, args.clone())?;
            return reports::save(&root, &args, &report);
        }
        let result = exchange(&service, &action, args)?;
        if action == "brief/view"
            && result["notify"].as_bool() == Some(true)
            && !window.is_focused().unwrap_or(true)
        {
            let _ = window.request_user_attention(Some(tauri::UserAttentionType::Informational));
            let _ = window
                .app_handle()
                .notification()
                .builder()
                .title("Seeberg Terminal")
                .body("Nytt i din bevakning. Öppna översikten för att granska träffen.")
                .show();
        }
        if action == "signin" {
            let ticket = result["ticket"]
                .as_str()
                .filter(|s| s.len() == 36 && s.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
                .ok_or("Ogiltigt inloggningsförsök.")?;
            if open::that_detached(format!(
                "http://127.0.0.1:4371/auth/desktop?ticket={ticket}"
            ))
            .is_err()
            {
                let _ = exchange(&service, "cancelLogin", json!({}));
                return Err("Kunde inte öppna inloggningen.".into());
            }
            return Ok(json!({"waiting":true}));
        }
        Ok(result)
    })
    .await
    .map_err(|_| "Tjänsten avbröts".to_string())?
}
fn trusted_source(value: &str) -> Option<String> {
    let url = tauri::Url::parse(value).ok()?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return None;
    }
    let host = url.host_str()?;
    [
        "avanza.se",
        "placera.se",
        "fi.se",
        "nasdaq.com",
        "nasdaqomxnordic.com",
        "riksbank.se",
        "scb.se",
        "ecb.europa.eu",
        "volvogroup.com",
        "investorab.com",
        "cision.com",
        "mfn.se",
        "globenewswire.com",
        "newsweb.oslobors.no",
        "inderes.se",
        "aktiespararna.se",
        "di.se",
        "esma.europa.eu",
        "sec.gov",
        "borsdata.se",
        "euroclear.com",
        "finansinspektionen.se",
        "bolagsverket.se",
        "sandvik.com",
        "home.sandvik",
        "sebgroup.com",
        "saab.com",
        "hmgroup.com",
        "astrazeneca.com",
        "atlascopcogroup.com",
        "ericsson.com",
        "evolution.com",
    ]
    .into_iter()
    .any(|d| host == d || host.ends_with(&format!(".{d}")))
    .then(|| url.to_string())
}
#[tauri::command]
fn open_source(
    window: tauri::WebviewWindow,
    desk: State<'_, Desk>,
    book: String,
    key: Option<String>,
    link: Option<String>,
    article_only: Option<bool>,
) -> Result<Option<Value>, String> {
    if window.label() != "main" {
        return Err("Okänd vy".into());
    }
    let url = match link {
        Some(value) => trusted_source(&value),
        None => market::source(
            desk.dir.as_deref().ok_or("Datamapp saknas")?,
            &book,
            &key.unwrap_or_default(),
        ),
    }
    .ok_or("Källan kan inte öppnas automatiskt.")?;
    if let Some(site) = reader::publisher(&url) {
        let id = SERIAL.fetch_add(1, Ordering::Relaxed);
        reader::open(window.hwnd().map_err(|_| "Fönstret saknas.")?, id, url)
            .map_err(|_| "Stäng en öppen läsare eller bankvy innan du öppnar nästa artikel.")?;
        return Ok(Some(json!({"id":id,"site":site})));
    }
    if article_only == Some(true) {
        return Err("Artikeln saknar en godkänd länk för läsvyn.".into());
    }
    open::that_detached(url)
        .map(|_| None)
        .map_err(|_| "Kunde inte öppna webbläsaren.".into())
}
#[tauri::command]
fn article(window: tauri::WebviewWindow, id: u64, close: bool) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Okänd vy".into());
    }
    Ok(reader::status(id, close).to_owned())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .setup(|app| {
            let dir = workspace(&app.path().app_local_data_dir()?).ok();
            let root = app.path().resource_dir()?.join("runtime");
            let win = app
                .get_webview_window("main")
                .ok_or("Huvudfönstret saknas")?;
            let parent = win.hwnd()?.0 as usize;
            win.on_window_event(|event| {
                if matches!(
                    event,
                    tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }
                ) {
                    bank::resize()
                }
            });
            let service =
                Mutex::new(Service(dir.as_ref().and_then(|d| {
                    Service::launch(&root, d, Some((app.handle().clone(), parent)))
                })));
            app.manage(Desk {
                dir,
                service: Arc::new(service),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            desk_snapshot,
            desk_call,
            open_source,
            article
        ])
        .build(tauri::generate_context!())
        .expect("Kunde inte öppna terminalen")
        .run(|handle, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                reader::shutdown();
                bank::shutdown();
                if let Ok(mut service) = handle.state::<Desk>().service.lock() {
                    service.stop()
                }
            }
        })
}
#[cfg(test)]
mod tests {
    use super::*;
    // Both launches use the same OS-assigned port so the single-instance
    // assertion still exercises the actual listener without touching the app.
    pub(super) fn test_port() -> u16 {
        static PORT: std::sync::OnceLock<u16> = std::sync::OnceLock::new();
        *PORT.get_or_init(|| {
            std::net::TcpListener::bind("127.0.0.1:0")
                .unwrap()
                .local_addr()
                .unwrap()
                .port()
        })
    }

    #[test]
    #[ignore = "kräver färdig runtime"]
    fn packaged_service() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("runtime")
            .canonicalize()
            .unwrap();
        let data = std::env::temp_dir().join(format!(
            "seeberg host {} {}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&data).unwrap();
        let mut service = Service(Service::launch(&root, &data, None));
        assert!(service.alive());
        assert!(data.join("radar.sqlite").is_file());
        assert!(Service::launch(&root, &data, None).is_none());
        assert!(service.alive());
        let guard = Mutex::new(service);
        assert!(exchange(&guard, "state", json!({})).unwrap()["ai"]["choices"].is_array());
        assert_eq!(
            exchange(&guard, "active/view", json!({})).unwrap()["state"],
            "idle"
        );
        assert!(exchange(&guard, "active/start", json!({})).is_err());
        assert!(!permitted("active/order"));
        let start = exchange(&guard, "brief/view", json!({})).unwrap();
        assert_eq!(start["prefs"]["auto"], false);
        assert_eq!(start["configured"], false);
        assert_eq!(start["canRemember"], true);
        assert!(exchange(&guard, "brief/auto", json!({})).is_err());
        assert!(permitted("chat/start") && permitted("chat/poll") && permitted("chat/stop"));
        assert!(!permitted("chat/send"));
        assert!(
            exchange(&guard, "chat/context", json!({"book":"5364"})).unwrap()["facts"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        assert!(exchange(&guard,"chat/prepare",json!({"book":"5364","automatic":false,"question":"Test","risk":"balanced","model":"","provider":"copy","preset":"company","sources":""})).unwrap()["text"].is_string());
        let missing = json!({"uid":"12345678-4321-4123-a567-123456789abc"});
        assert!(exchange(&guard, "chat/poll", missing.clone()).is_err());
        exchange(&guard, "chat/start", missing.clone()).unwrap();
        assert_eq!(
            exchange(&guard, "chat/poll", missing).unwrap()["state"],
            "error"
        );
        assert!(!permitted("seal-ai"));
        assert!(!permitted("open-ai"));
        let test = exchange(&guard, "outlook/view", json!({})).unwrap();
        let lab = exchange(&guard, "lab/view", json!({})).unwrap();
        assert_eq!(lab["runs"], json!([]));
        assert!(!permitted("lab/archive"));
        assert!(!permitted("lab/order"));
        assert!(!permitted("insights/order"));
        assert!(!permitted("insights/decision"));
        assert!(permitted("insights/quality"));
        assert!(permitted("insights/report"));
        assert!(permitted("insights/export"));
        assert!(permitted("insights/panel"));
        assert!(!permitted("insights/folder"));
        assert!(exchange(
            &guard,
            "insights/export",
            json!({"run": 1,"day":"2026-12-30","path":"outside"})
        )
        .is_err());
        assert!(exchange(
            &guard,
            "insights/quality",
            json!({"run":1,"day":"2026-12-30"})
        )
        .is_err());
        assert!(exchange(&guard, "insights/day", json!({})).unwrap()["global"]["rows"].is_array());
        for cmd in [
            "insights/sectors",
            "insights/events",
            "insights/days",
            "insights/rounds",
        ] {
            assert!(exchange(&guard, cmd, json!({})).is_ok(), "{cmd}");
        }
        assert_eq!(test["active"], false);
        assert_eq!(test["progress"], 0);
        assert!(!permitted("outlook/prime"));
        assert!(!permitted("outlook/order"));
        assert!(permitted("hub/status"));
        assert!(permitted("hub/bank-page"));
        assert!(!permitted("hub/pay"));
        assert!(!permitted("hub/submit"));
        assert_eq!(
            exchange(&guard, "hub/status", json!({})).unwrap()["state"],
            "offline"
        );
        assert!(exchange(&guard, "hub/connect", json!({})).is_err());
        assert!(exchange(&guard, "studies/files", json!({})).unwrap()["missing"].is_array());
        assert!(exchange(&guard, "studies/files", json!({"month":"2025-01"})).is_err());
        for cmd in ["ideas/view", "board/view", "studies/view"] {
            assert!(exchange(&guard, cmd, json!({})).is_ok())
        }
        assert!(exchange(&guard, "../state", json!({})).is_err());
        assert!(exchange(&guard, "confirm", json!({"uid":"invalid"})).is_err());
        let mut service = guard.into_inner().unwrap();
        service.stop();
        assert!(!service.alive());
        assert!(std::net::TcpListener::bind(("127.0.0.1", test_port())).is_ok());
        std::fs::remove_dir_all(&data).unwrap();
    }
    #[test]
    fn missing_workspace() {
        let folder = std::env::temp_dir().join(format!("seeberg-path-{}", std::process::id()));
        std::fs::create_dir(&folder).unwrap();
        assert_eq!(workspace(&folder).unwrap(), folder.join("data"));
        let pointer = folder.join("workspace.txt");
        std::fs::write(&pointer, "../unknown").unwrap();
        assert!(workspace(&folder).is_err());
        assert!(!folder.join("data").exists());
        std::fs::remove_file(pointer).unwrap();
        std::fs::remove_dir(folder).unwrap();
    }
    #[test]
    fn allowlist() {
        assert!(!permitted("state?url=abc"));
        assert!(!permitted("open"));
        assert!(trusted_source("https://www.placera.se/news").is_some());
        for url in [
            "file:///tmp/x",
            "https://avanza.se.example.org",
            "https://avanza.se@evil.example/",
            "http://www.placera.se",
            "https://evilplacera.se",
        ] {
            assert!(trusted_source(url).is_none());
        }
    }
}
