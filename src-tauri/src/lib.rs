//! 呆呆桌宠 - Rust 后端
//! 负责：窗口点击穿透、鼠标位置、系统空闲时间、本地数据存储、托盘菜单、皮肤扫描、开机自启。

mod idle;
mod input;
mod skins;
mod tray_visibility;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

#[derive(Clone, Copy, Deserialize, Debug)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Default)]
struct HitState {
    /// 桌宠窗口里可以交互的区域（逻辑像素，相对窗口左上角）
    rects: Vec<Rect>,
    /// 探头时需要全局鼠标位置（眼睛跟随）
    tracking: bool,
    /// 强制整窗可交互（拖动等）
    force: bool,
}

struct AppState {
    hit: Mutex<HitState>,
    data: Mutex<HashMap<String, Value>>,
    data_file: PathBuf,
    data_root: PathBuf,
}

/// 免打扰：桌宠完全隐藏。只保存在内存里，重新启动程序后一定能看到桌宠。
static DND: AtomicBool = AtomicBool::new(false);

/// 托盘菜单里的「免打扰」一项，开关时要改文字
struct DndMenuItem(MenuItem<tauri::Wry>);

#[derive(Serialize, Clone)]
struct CursorPayload {
    x: f64,
    y: f64,
    inside: bool,
}

/// 数据目录：macOS ~/Library/Application Support/daidai-pet，Windows %APPDATA%\daidai-pet
fn data_root(app: &AppHandle) -> PathBuf {
    let base = app.path().data_dir().unwrap_or_else(|_| std::env::temp_dir());
    base.join("daidai-pet")
}

/// 开发/命令行模式下，从可执行文件向上找仓库里的 skins 文件夹
fn repo_skins_dir() -> Option<PathBuf> {
    let mut starts = vec![];
    if let Ok(exe) = std::env::current_exe() {
        starts.push(exe);
    }
    if let Ok(cwd) = std::env::current_dir() {
        starts.push(cwd);
    }
    for start in starts {
        for dir in start.ancestors() {
            let cand = dir.join("skins");
            if cand.join("example-sprite").is_dir() || cand.join("private").is_dir() {
                return Some(cand);
            }
        }
    }
    None
}

fn skin_roots(app: &AppHandle) -> Vec<PathBuf> {
    let state = app.state::<AppState>();
    let mut roots = vec![state.data_root.join("skins")];
    if let Some(repo) = repo_skins_dir() {
        roots.push(repo.join("private"));
        roots.push(repo);
    }
    // 私人构建可以把皮肤随应用分发，移走仓库后也能读取。
    if let Ok(resources) = app.path().resource_dir() {
        roots.push(resources.join("skins"));
    }
    roots
}

// ---------------- 命令 ----------------

#[tauri::command]
fn set_hit_rects(state: tauri::State<AppState>, rects: Vec<Rect>) {
    state.hit.lock().unwrap().rects = rects;
}

#[tauri::command]
fn set_interaction(state: tauri::State<AppState>, tracking: bool, force: bool) {
    let mut h = state.hit.lock().unwrap();
    h.tracking = tracking;
    h.force = force;
}

#[tauri::command]
fn system_idle_seconds() -> f64 {
    idle::seconds()
}

#[tauri::command]
fn get_data(state: tauri::State<AppState>, key: String) -> Option<Value> {
    state.data.lock().unwrap().get(&key).cloned()
}

#[tauri::command]
fn set_data(app: AppHandle, state: tauri::State<AppState>, key: String, value: Value) -> Result<(), String> {
    let snapshot = {
        let mut data = state.data.lock().unwrap();
        data.insert(key.clone(), value);
        serde_json::to_string_pretty(&*data).map_err(|e| e.to_string())?
    };
    // 先写临时文件再改名，避免写到一半断电导致数据损坏
    let tmp = state.data_file.with_extension("json.tmp");
    fs::write(&tmp, snapshot).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &state.data_file).map_err(|e| e.to_string())?;
    let _ = app.emit("data-changed", key);
    Ok(())
}

#[tauri::command]
async fn open_panel(app: AppHandle, view: String) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("panel") {
        let _ = w.emit("navigate", view);
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    let url = WebviewUrl::App(format!("index.html?view={view}").into());
    let (w, h) = if view == "welcome" { (380.0, 460.0) } else { (440.0, 600.0) };
    WebviewWindowBuilder::new(&app, "panel", url)
        .title("呆呆的小窝")
        .inner_size(w, h)
        .resizable(false)
        .maximizable(false)
        .center()
        .focused(true)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn list_skins(app: AppHandle) -> Vec<skins::SkinInfo> {
    let roots = skin_roots(&app);
    let list = skins::scan(&roots);
    // 允许前端通过 asset 协议读取这些皮肤图片
    let scope = app.asset_protocol_scope();
    for s in &list {
        let _ = scope.allow_directory(&s.dir, true);
    }
    list
}

#[tauri::command]
fn open_skins_dir(app: AppHandle) -> Result<String, String> {
    let dir = app.state::<AppState>().data_root.join("skins");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(target_os = "windows")]
    let opener = "explorer";
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let opener = "xdg-open";
    std::process::Command::new(opener).arg(&dir).spawn().map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let al = app.autolaunch();
    if enabled { al.enable() } else { al.disable() }.map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct AppInfo {
    debug: bool,
    version: String,
    platform: &'static str,
    data_dir: String,
}

#[tauri::command]
fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        debug: cfg!(debug_assertions),
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS,
        data_dir: app.state::<AppState>().data_root.to_string_lossy().into_owned(),
    }
}

/// 当前皮肤需要键盘 / 鼠标反应时开启检测，不需要时关闭
#[tauri::command]
fn set_input_watch(enabled: bool) {
    input::ENABLED.store(enabled, std::sync::atomic::Ordering::Relaxed);
}

/// 前端调试日志（仅在设置了 DAIDAI_DEBUG 环境变量时输出）
#[tauri::command]
fn debug_log(msg: String) {
    if std::env::var("DAIDAI_DEBUG").is_ok() {
        eprintln!("[js] {msg}");
    }
}

/// 免打扰开关的系统部分：托盘图标和菜单文字。隐藏窗口由前端在告别动画之后完成。
#[tauri::command]
fn set_dnd(app: AppHandle, enabled: bool) {
    DND.store(enabled, Ordering::Relaxed);
    let _ = app.state::<DndMenuItem>().0.set_text(if enabled { DND_MENU_ON } else { DND_MENU_OFF });
    if let Some(tray) = app.tray_by_id("main-tray") {
        let icon = if enabled { dnd_icon() } else { app.default_window_icon().cloned() };
        let _ = tray.set_icon(icon);
    }
}

/// 托盘图标是不是被挡住、点不到（Mac 刘海）
#[tauri::command]
fn tray_icon_hidden(app: AppHandle) -> bool {
    tray_visibility::hidden(&app)
}

/// 小圆点状态下整个窗口都能点
#[tauri::command]
fn set_click_through(app: AppHandle, enabled: bool) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_ignore_cursor_events(enabled);
    }
}

const DND_MENU_OFF: &str = "开启免打扰";
const DND_MENU_ON: &str = "✓ 结束免打扰";

fn dnd_icon() -> Option<tauri::image::Image<'static>> {
    tauri::image::Image::from_bytes(include_bytes!("../icons/tray-dnd.png")).ok()
}

/// 结束免打扰：先在这里把窗口显示出来（系统可能会让隐藏的网页休眠），再通知前端恢复
fn end_dnd(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
    }
    let _ = app.emit_to("main", "tray", "dnd-off");
}

#[tauri::command]
fn set_tray_tooltip(app: AppHandle, text: String) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(text));
    }
}

// ---------------- 后台线程 ----------------

/// 读取鼠标位置，决定窗口哪些区域可点击（其余区域点击穿透）。
/// 鼠标离窗口远时降低频率，几乎不占 CPU。
fn spawn_cursor_thread(app: AppHandle) {
    thread::spawn(move || {
        let mut last_hit: Option<bool> = None;
        let mut last_inside = false;
        let mut last_xy = (f64::NAN, f64::NAN);
        loop {
            // 免打扰时没有任何东西可以点，不读取鼠标位置
            if DND.load(Ordering::Relaxed) {
                last_hit = None; // 结束后重新设置点击穿透
                thread::sleep(Duration::from_millis(500));
                continue;
            }
            let mut delay = 150;
            if let Some(win) = app.get_webview_window("main") {
                if let (Ok(cur), Ok(pos), Ok(size), Ok(scale), Ok(true)) = (
                    app.cursor_position(),
                    win.outer_position(),
                    win.inner_size(),
                    win.scale_factor(),
                    win.is_visible(),
                ) {
                    let lx = (cur.x - pos.x as f64) / scale;
                    let ly = (cur.y - pos.y as f64) / scale;
                    let w = size.width as f64 / scale;
                    let h = size.height as f64 / scale;
                    let inside = lx >= 0.0 && ly >= 0.0 && lx < w && ly < h;
                    let (tracking, hit) = {
                        let st = app.state::<AppState>();
                        let hs = st.hit.lock().unwrap();
                        let on_rect = hs
                            .rects
                            .iter()
                            .any(|r| lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h);
                        (hs.tracking, hs.force || (inside && on_rect))
                    };
                    if last_hit != Some(hit) {
                        let _ = win.set_ignore_cursor_events(!hit);
                        last_hit = Some(hit);
                    }
                    let moved = (lx - last_xy.0).abs() > 0.5 || (ly - last_xy.1).abs() > 0.5 || last_xy.0.is_nan();
                    if (moved && (inside || tracking)) || inside != last_inside {
                        let _ = app.emit_to("main", "cursor", CursorPayload { x: lx, y: ly, inside });
                        last_xy = (lx, ly);
                    }
                    last_inside = inside;
                    let near = lx > -100.0 && ly > -100.0 && lx < w + 100.0 && ly < h + 100.0;
                    if near || tracking {
                        delay = 33;
                    }
                }
            }
            thread::sleep(Duration::from_millis(delay));
        }
    });
}

/// 每 10 秒发一次心跳，驱动提醒和作息检查（即使窗口被系统节流也不会漏掉）
fn spawn_tick_thread(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(10));
        let _ = app.emit_to("main", "tick", ());
    });
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let dnd = MenuItem::with_id(app, "dnd", DND_MENU_OFF, true, None::<&str>)?;
    let center = MenuItem::with_id(app, "center", "回到屏幕中央", true, None::<&str>)?;
    let reminders = MenuItem::with_id(app, "reminders", "计时提醒…", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "设置…", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&dnd, &center, &reminders, &settings, &sep, &quit])?;

    app.manage(DndMenuItem(dnd));

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("呆呆")
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "dnd" => {
                if DND.load(Ordering::Relaxed) {
                    end_dnd(app);
                } else {
                    let _ = app.emit_to("main", "tray", "dnd-on");
                }
            }
            "reminders" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_panel(app, "reminders".into()).await;
                });
            }
            "settings" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_panel(app, "settings".into()).await;
                });
            }
            "quit" => {
                let _ = app.emit_to("main", "tray", "quit");
                // 前端播放告别动画后会自己退出；保险起见 3 秒后强制退出
                let app = app.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(3));
                    app.exit(0);
                });
            }
            other => {
                let _ = app.emit_to("main", "tray", other.to_string());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // 重复启动时，不开第二只猫，而是把现有的显示出来（同时结束免打扰）
            if DND.load(Ordering::Relaxed) {
                end_dnd(app);
            } else if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle().clone();
            let root = data_root(&handle);
            let _ = fs::create_dir_all(root.join("skins"));
            let data_file = root.join("data.json");
            let mut data: HashMap<String, Value> = fs::read_to_string(&data_file)
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok())
                .unwrap_or_default();
            if !data.contains_key("settings") {
                if let Ok(resources) = app.path().resource_dir() {
                    if let Some(defaults) = skins::bundled_defaults(&resources) {
                        data.insert("settings".into(), defaults);
                    }
                }
            }
            app.manage(AppState {
                hit: Mutex::new(HitState::default()),
                data: Mutex::new(data),
                data_file,
                data_root: root,
            });

            build_tray(&handle)?;
            spawn_cursor_thread(handle.clone());
            input::spawn(handle.clone());
            spawn_tick_thread(handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_hit_rects,
            set_interaction,
            system_idle_seconds,
            get_data,
            set_data,
            open_panel,
            quit_app,
            list_skins,
            open_skins_dir,
            get_autostart,
            set_autostart,
            app_info,
            set_tray_tooltip,
            set_dnd,
            tray_icon_hidden,
            set_click_through,
            debug_log,
            set_input_watch
        ])
        .run(tauri::generate_context!())
        .expect("启动呆呆桌宠失败");
}
