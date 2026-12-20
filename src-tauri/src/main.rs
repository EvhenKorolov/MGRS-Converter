#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod geo;
mod parse;

use parse::Point;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, State};

/// Район работ по умолчанию — точка из примера прежней версии (54-90149, 74-21743).
const ANCHOR: (f64, f64) = (49.538211, 37.917226);
const HISTORY_MAX: usize = 500;

#[derive(Serialize, Deserialize, Clone)]
struct Hist {
    id: u64,
    input: String,
    mgrs: String,
    lat: f64,
    lon: f64,
    sk42: String,
}

struct Store {
    dir: PathBuf,
    settings: Map<String, Value>,
    history: Vec<Hist>,
}

struct App(Mutex<Store>);

impl App {
    fn get(&self) -> MutexGuard<'_, Store> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn read_json<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
    let Ok(s) = std::fs::read_to_string(path) else { return T::default() };
    serde_json::from_str(&s).unwrap_or_else(|_| {
        // испорченный файл не затираем молча — оставляем рядом копию
        let _ = std::fs::rename(path, path.with_extension("bad"));
        T::default()
    })
}

/// Через временный файл: сбой посреди записи не портит прежние данные.
fn write_json(path: &Path, v: &impl Serialize) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    let s = serde_json::to_string_pretty(v).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, s).and_then(|_| std::fs::rename(&tmp, path)).map_err(|e| format!("{}: {e}", path.display()))
}

impl Store {
    fn load(dir: PathBuf) -> Self {
        Store { settings: read_json(&dir.join("settings.json")), history: read_json(&dir.join("history.json")), dir }
    }
    fn save_settings(&self) -> Result<(), String> {
        write_json(&self.dir.join("settings.json"), &self.settings)
    }
    fn save_history(&self) -> Result<(), String> {
        write_json(&self.dir.join("history.json"), &self.history)
    }
    fn anchor(&self) -> (f64, f64) {
        let g = |i: usize| self.settings.get("anchor").and_then(|a| a.get(i)).and_then(Value::as_f64);
        match (g(0), g(1)) {
            (Some(a), Some(b)) if (0.0..=84.0).contains(&a) && (-180.0..=180.0).contains(&b) => (a, b),
            _ => ANCHOR,
        }
    }
    fn json(&self) -> Value {
        let a = self.anchor();
        json!({
            "settings": self.settings, "history": self.history, "dir": self.dir.display().to_string(),
            "anchor": parse::from_latlon(a.0, a.1).ok(), "version": env!("CARGO_PKG_VERSION"),
        })
    }
}

/// Данные лежат рядом с программой (как в «Рапорт-Контроль»); если туда нельзя писать — в профиле пользователя.
fn data_dir(app: &tauri::App) -> PathBuf {
    let near = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("data")));
    if let Some(d) = near {
        let probe = d.join(".probe");
        if std::fs::create_dir_all(&d).is_ok() && std::fs::write(&probe, b"").is_ok() {
            let _ = std::fs::remove_file(probe);
            return d;
        }
    }
    let d = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("mgrs-converter"));
    let _ = std::fs::create_dir_all(&d);
    d
}

#[tauri::command]
fn get_state(app: State<App>) -> Value {
    app.get().json()
}

#[tauri::command]
fn save_settings(app: State<App>, data: Map<String, Value>) -> Result<Value, String> {
    let mut s = app.get();
    s.settings.extend(data);
    s.save_settings()?;
    Ok(s.json())
}

/// Ошибки — короткие коды, тексты на трёх языках живут в интерфейсе.
#[tauri::command]
fn convert(app: State<App>, text: String, fmt: String) -> Result<Point, &'static str> {
    parse::parse(&text, &fmt, app.get().anchor())
}

#[tauri::command]
fn convert_point(lat: f64, lon: f64) -> Result<Point, &'static str> {
    parse::from_latlon(lat, lon)
}

#[derive(Serialize)]
struct Line {
    n: usize,
    input: String,
    point: Option<Point>,
    error: Option<&'static str>,
}

#[tauri::command(async)]
fn convert_many(app: State<App>, text: String, fmt: String) -> Vec<Line> {
    let anchor = app.get().anchor();
    text.lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty())
        .map(|(i, l)| {
            let r = parse::parse(l, &fmt, anchor);
            Line { n: i + 1, input: l.trim().into(), error: r.as_ref().err().copied(), point: r.ok() }
        })
        .collect()
}

#[tauri::command]
fn hist_add(app: State<App>, input: String, mgrs: String, lat: f64, lon: f64, sk42: String) -> Result<Value, String> {
    let mut s = app.get();
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let id = s.history.iter().map(|h| h.id + 1).max().unwrap_or(0).max(now);
    // та же точка ещё раз — поднимаем наверх, а не плодим повторы
    s.history.retain(|h| h.mgrs != mgrs);
    s.history.insert(0, Hist { id, input, mgrs, lat, lon, sk42 });
    s.history.truncate(HISTORY_MAX);
    s.save_history()?;
    Ok(s.json())
}

/// Без `id` очищает всю историю.
#[tauri::command]
fn hist_remove(app: State<App>, id: Option<u64>) -> Result<Value, String> {
    let mut s = app.get();
    s.history.retain(|h| id.is_some_and(|i| i != h.id));
    s.save_history()?;
    Ok(s.json())
}

#[tauri::command(async)]
fn copy_text(text: String) -> Result<(), String> {
    arboard::Clipboard::new().and_then(|mut c| c.set_text(text)).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn paste_text() -> Result<String, String> {
    match arboard::Clipboard::new().and_then(|mut c| c.get_text()) {
        Err(arboard::Error::ContentNotAvailable) => Ok(String::new()),
        r => r.map_err(|e| e.to_string()),
    }
}

#[tauri::command]
fn open_maps(lat: f64, lon: f64) -> Result<(), String> {
    let url = format!("https://www.google.com/maps/search/?api=1&query={lat:.6},{lon:.6}");
    let run = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", &url]).spawn();
    run.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_data(app: State<App>) -> Result<(), String> {
    let dir = app.get().dir.clone();
    std::process::Command::new("explorer").arg(dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[derive(Deserialize)]
struct Row {
    input: String,
    mgrs: String,
    lat: f64,
    lon: f64,
    sk42: String,
}

fn xml(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn csv(s: &str) -> String {
    // строка, похожая на формулу, не должна выполниться в Excel
    let s = if s.starts_with(['=', '+', '@', '-']) { format!("'{s}") } else { s.into() };
    format!("\"{}\"", s.replace('"', "\"\""))
}

fn render(kind: &str, rows: &[Row]) -> Option<String> {
    let body = |f: &dyn Fn(&Row) -> String| rows.iter().map(f).collect::<String>();
    let head = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
    Some(match kind {
        "csv" => format!(
            "\u{feff}Ввід;MGRS;Широта;Довгота;СК-42 X, Y\r\n{}",
            body(&|r| format!("{};{};{:.6};{:.6};{}\r\n", csv(&r.input), csv(&r.mgrs), r.lat, r.lon, csv(&r.sk42)))
        ),
        "gpx" => format!(
            "{head}<gpx version=\"1.1\" creator=\"MGRS Converter\" xmlns=\"http://www.topografix.com/GPX/1/1\">\n{}</gpx>\n",
            body(&|r| format!(
                "<wpt lat=\"{:.7}\" lon=\"{:.7}\"><name>{}</name><desc>{}</desc></wpt>\n",
                r.lat,
                r.lon,
                xml(&r.mgrs),
                xml(&r.input)
            ))
        ),
        "kml" => format!(
            "{head}<kml xmlns=\"http://www.opengis.net/kml/2.2\"><Document>\n{}</Document></kml>\n",
            body(&|r| format!(
                "<Placemark><name>{}</name><description>{}</description><Point><coordinates>{:.7},{:.7},0</coordinates></Point></Placemark>\n",
                xml(&r.mgrs),
                xml(&r.input),
                r.lon,
                r.lat
            ))
        ),
        _ => return None,
    })
}

/// `None` — пользователь закрыл окно выбора файла.
#[tauri::command(async)]
fn export(window: tauri::WebviewWindow, kind: String, rows: Vec<Row>) -> Result<Option<String>, String> {
    let text = render(&kind, &rows).ok_or("kind")?;
    let Some(path) = rfd::FileDialog::new()
        .set_parent(&window)
        .set_file_name(format!("coordinates.{kind}"))
        .add_filter(kind.to_uppercase(), &[&kind])
        .save_file()
    else {
        return Ok(None);
    };
    std::fs::write(&path, text).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(Some(path.display().to_string()))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .setup(|app| {
            let dir = data_dir(app);
            app.manage(App(Mutex::new(Store::load(dir))));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            save_settings,
            convert,
            convert_point,
            convert_many,
            hist_add,
            hist_remove,
            copy_text,
            paste_text,
            open_maps,
            open_data,
            export
        ])
        .run(tauri::generate_context!())
        .expect("не удалось запустить окно программы");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_are_escaped() {
        let r = [Row {
            input: "=A1 <&> \"x\"".into(),
            mgrs: "37U DQ 21660 87852".into(),
            lat: 49.5,
            lon: 37.9,
            sk42: "54-90149, 74-21743".into(),
        }];
        let c = render("csv", &r).unwrap();
        assert!(c.starts_with('\u{feff}') && c.contains("\"'=A1 <&> \"\"x\"\"\";\"37U DQ"));
        assert!(render("gpx", &r).unwrap().contains("<desc>=A1 &lt;&amp;&gt; &quot;x&quot;</desc>"));
        assert!(render("kml", &r).unwrap().contains("<coordinates>37.9000000,49.5000000,0<"));
        assert!(render("exe", &r).is_none());
    }

    #[test]
    fn broken_store_is_kept_aside() {
        let d = std::env::temp_dir().join(format!("mgrs-test-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(d.join("history.json"), "{oops").unwrap();
        let mut s = Store::load(d.clone());
        assert!(s.history.is_empty() && d.join("history.bad").exists());
        assert_eq!(s.anchor(), ANCHOR);
        s.settings.insert("anchor".into(), json!([50.45, 30.52]));
        s.save_settings().unwrap();
        assert_eq!(Store::load(d.clone()).anchor(), (50.45, 30.52));
        std::fs::remove_dir_all(d).unwrap();
    }
}
