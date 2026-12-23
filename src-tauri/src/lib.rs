mod input_bridge;
mod network;
mod server;
mod state;

use state::{AppSettings, AppState, DesktopSnapshot};
use std::sync::Arc;
#[cfg(target_os = "macos")]
use tauri::image::Image;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, PhysicalPosition, State,
};

#[cfg(target_os = "macos")]
const TRAY_ICON_BYTES: &[u8] = include_bytes!("../icons/tray-template.png");

#[tauri::command]
fn get_desktop_snapshot(state: State<'_, Arc<AppState>>) -> DesktopSnapshot {
    state.snapshot()
}

#[tauri::command]
fn rotate_token(state: State<'_, Arc<AppState>>) -> DesktopSnapshot {
    state.rotate_token()
}

#[tauri::command]
fn refresh_interfaces(state: State<'_, Arc<AppState>>) -> DesktopSnapshot {
    state.refresh_interfaces()
}

#[tauri::command]
fn select_interface_ip(state: State<'_, Arc<AppState>>, ip: String) -> DesktopSnapshot {
    state.select_ip(ip)
}

#[tauri::command]
fn update_settings(state: State<'_, Arc<AppState>>, settings: AppSettings) -> DesktopSnapshot {
    state.update_settings(settings)
}

#[tauri::command]
fn clear_history(state: State<'_, Arc<AppState>>) -> DesktopSnapshot {
    state.clear_history()
}

#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    input_bridge::copy_to_clipboard(&text)
}

#[tauri::command]
fn open_accessibility_settings() -> Result<(), String> {
    input_bridge::open_accessibility_settings()
}

#[tauri::command]
fn hide_popover(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

fn position_window_near_tray(window: &tauri::WebviewWindow, tray_rect: Option<tauri::Rect>) {
    let Some(rect) = tray_rect else {
        return;
    };
    let Ok(win_size) = window.outer_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let (rect_x, rect_y, rect_w, rect_h) = match (rect.position, rect.size) {
        (tauri::Position::Physical(pos), tauri::Size::Physical(size)) => {
            (pos.x, pos.y, size.width as i32, size.height as i32)
        }
        (tauri::Position::Logical(pos), tauri::Size::Logical(size)) => (
            (pos.x * scale) as i32,
            (pos.y * scale) as i32,
            (size.width * scale) as i32,
            (size.height * scale) as i32,
        ),
        _ => return,
    };

    let win_w = win_size.width as i32;
    let win_h = win_size.height as i32;
    let mut target_x = rect_x + rect_w / 2 - win_w / 2;
    let mut target_y = rect_y + rect_h + 6;

    // 约束在托盘所在屏幕可见范围内，避免靠屏幕右侧时裁切出界
    if let Ok(monitors) = window.available_monitors() {
        let matched = monitors.into_iter().find(|m| {
            let pos = m.position();
            let size = m.size();
            rect_x >= pos.x
                && rect_x <= pos.x + size.width as i32
                && rect_y >= pos.y
                && rect_y <= pos.y + size.height as i32
        });
        if let Some(monitor) = matched.or_else(|| window.current_monitor().ok().flatten()) {
            let m_pos = monitor.position();
            let m_size = monitor.size();
            let margin = (12.0 * scale) as i32;
            let min_x = m_pos.x + margin;
            let max_x = (m_pos.x + m_size.width as i32 - win_w - margin).max(min_x);
            let min_y = m_pos.y + margin;
            let max_y = (m_pos.y + m_size.height as i32 - win_h - margin).max(min_y);
            // 若托盘位于屏幕底部（如 Windows 底部任务栏），改为向上弹出避免遮挡任务栏
            if target_y > max_y {
                target_y = rect_y - win_h - 6;
            }
            target_x = target_x.clamp(min_x, max_x);
            target_y = target_y.clamp(min_y, max_y);
        }
    }

    let _ = window.set_position(PhysicalPosition::new(target_x, target_y));
}

fn show_main_window(window: &tauri::WebviewWindow, tray_rect: Option<tauri::Rect>) {
    position_window_near_tray(window, tray_rect);
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

fn toggle_main_window(app: &tauri::AppHandle, tray_rect: Option<tauri::Rect>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let is_visible = window.is_visible().unwrap_or(false);
    let is_focused = window.is_focused().unwrap_or(false);

    if is_visible && is_focused {
        let _ = window.hide();
        return;
    }

    show_main_window(&window, tray_rect);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let runtime = tokio::runtime::Runtime::new().expect("failed to create tokio runtime");
    let (listener, port) = runtime.block_on(server::bind_lan_listener());
    let shared_state = Arc::new(AppState::new(port));

    let server_state = Arc::clone(&shared_state);
    std::thread::spawn(move || {
        runtime.block_on(server::run_lan_server(listener, server_state));
    });

    let app_state_for_setup = Arc::clone(&shared_state);

    tauri::Builder::default()
        .manage(shared_state)
        .invoke_handler(tauri::generate_handler![
            get_desktop_snapshot,
            rotate_token,
            refresh_interfaces,
            select_interface_ip,
            update_settings,
            clear_history,
            copy_text,
            open_accessibility_settings,
            hide_popover,
            quit_app,
        ])
        .setup(move |app| {
            app_state_for_setup.attach_app_handle(app.handle().clone());

            let open_item = MenuItem::with_id(app, "open", "打开 YapType", true, None::<&str>)?;
            let copy_item = MenuItem::with_id(app, "copy_url", "复制配对链接", true, None::<&str>)?;
            let rotate_item =
                MenuItem::with_id(app, "rotate_token", "刷新安全码", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let tray_menu =
                Menu::with_items(app, &[&open_item, &copy_item, &rotate_item, &quit_item])?;

            let state_for_menu = Arc::clone(&app_state_for_setup);
            let mut tray_builder = TrayIconBuilder::with_id("yaptype-tray")
                .tooltip("大声嘀嘀咕咕 · YapType")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            show_main_window(&window, None);
                        }
                    }
                    "copy_url" => {
                        let _ = input_bridge::copy_to_clipboard(&state_for_menu.pair_url());
                    }
                    "rotate_token" => {
                        state_for_menu.rotate_token();
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        rect,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle(), Some(rect));
                    }
                });

            #[cfg(target_os = "macos")]
            {
                let tray_image = Image::from_bytes(TRAY_ICON_BYTES)
                    .unwrap_or_else(|_| app.default_window_icon().unwrap().clone());
                tray_builder = tray_builder.icon_templated(tray_image);
            }
            #[cfg(not(target_os = "macos"))]
            {
                if let Some(icon) = app.default_window_icon().cloned() {
                    tray_builder = tray_builder.icon(icon);
                }
            }

            tray_builder.build(app)?;

            if let Some(window) = app.get_webview_window("main") {
                // 允许窗口跟随所有桌面空间，避免切换 Space 后点击托盘找不到窗口
                let _ = window.set_visible_on_all_workspaces(true);
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running YapType");
}
