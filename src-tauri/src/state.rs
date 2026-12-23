use crate::input_bridge::{self, InputMode};
use crate::network::{discover_lan_interfaces, NetworkInterfaceInfo};
use chrono::Local;
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::RwLock;
use tauri::{AppHandle, Emitter};
use tokio::sync::broadcast;

const MAX_HISTORY_ITEMS: usize = 20;
pub const STATE_EVENT_NAME: &str = "yaptype://state-changed";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default)]
    pub input_mode: InputMode,
    pub restore_clipboard: bool,
    pub allow_remote_keys: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            input_mode: InputMode::Type,
            restore_clipboard: true,
            allow_remote_keys: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: u64,
    pub text: String,
    pub pressed_enter: bool,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSnapshot {
    pub host_name: String,
    pub port: u16,
    pub selected_ip: String,
    pub interfaces: Vec<NetworkInterfaceInfo>,
    pub token: String,
    pub pair_url: String,
    pub connected_clients: usize,
    pub accessibility_granted: bool,
    pub settings: AppSettings,
    pub history: Vec<HistoryItem>,
}

pub struct AppState {
    pub host_name: String,
    pub port: u16,
    pub token: RwLock<String>,
    pub token_epoch: AtomicU64,
    pub selected_ip: RwLock<String>,
    pub interfaces: RwLock<Vec<NetworkInterfaceInfo>>,
    pub settings: RwLock<AppSettings>,
    pub connected_clients: AtomicUsize,
    pub history: RwLock<VecDeque<HistoryItem>>,
    pub next_history_id: AtomicU64,
    pub revoke_tx: broadcast::Sender<u64>,
    pub app_handle: RwLock<Option<AppHandle>>,
}

impl AppState {
    pub fn new(port: u16) -> Self {
        let interfaces = discover_lan_interfaces();
        let selected_ip = interfaces
            .first()
            .map(|i| i.ip.clone())
            .unwrap_or_else(|| "127.0.0.1".into());
        let host_name = hostname::get()
            .ok()
            .and_then(|s| s.into_string().ok())
            .map(|s| s.trim_end_matches(".local").to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "My Computer".into());

        let (revoke_tx, _) = broadcast::channel(16);

        let initial_token = load_or_create_token();

        Self {
            host_name,
            port,
            token: RwLock::new(initial_token),
            token_epoch: AtomicU64::new(1),
            selected_ip: RwLock::new(selected_ip),
            interfaces: RwLock::new(interfaces),
            settings: RwLock::new(AppSettings::default()),
            connected_clients: AtomicUsize::new(0),
            history: RwLock::new(VecDeque::with_capacity(MAX_HISTORY_ITEMS)),
            next_history_id: AtomicU64::new(1),
            revoke_tx,
            app_handle: RwLock::new(None),
        }
    }

    pub fn attach_app_handle(&self, handle: AppHandle) {
        if let Ok(mut guard) = self.app_handle.write() {
            *guard = Some(handle);
        }
    }

    pub fn verify_token(&self, candidate: &str) -> bool {
        self.token
            .read()
            .map(|guard| !candidate.is_empty() && *guard == candidate)
            .unwrap_or(false)
    }

    pub fn rotate_token(&self) -> DesktopSnapshot {
        let new_token = generate_token();
        save_token(&new_token);
        if let Ok(mut guard) = self.token.write() {
            *guard = new_token;
        }
        let epoch = self.token_epoch.fetch_add(1, Ordering::SeqCst) + 1;
        let _ = self.revoke_tx.send(epoch);
        self.emit_change();
        self.snapshot()
    }

    pub fn refresh_interfaces(&self) -> DesktopSnapshot {
        let list = discover_lan_interfaces();
        let current = self.selected_ip.read().map(|g| g.clone()).unwrap_or_default();
        let keep_current = list.iter().any(|i| i.ip == current);

        if let Ok(mut guard) = self.interfaces.write() {
            *guard = list.clone();
        }
        if !keep_current {
            if let Some(first) = list.first() {
                if let Ok(mut ip_guard) = self.selected_ip.write() {
                    *ip_guard = first.ip.clone();
                }
            }
        }
        self.emit_change();
        self.snapshot()
    }

    pub fn select_ip(&self, ip: String) -> DesktopSnapshot {
        if let Ok(mut guard) = self.selected_ip.write() {
            *guard = ip;
        }
        self.emit_change();
        self.snapshot()
    }

    pub fn update_settings(&self, next: AppSettings) -> DesktopSnapshot {
        if let Ok(mut guard) = self.settings.write() {
            *guard = next;
        }
        self.emit_change();
        self.snapshot()
    }

    pub fn current_settings(&self) -> AppSettings {
        self.settings
            .read()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn push_history(&self, text: String, pressed_enter: bool) -> HistoryItem {
        let item = HistoryItem {
            id: self.next_history_id.fetch_add(1, Ordering::SeqCst),
            text,
            pressed_enter,
            timestamp: Local::now().format("%H:%M:%S").to_string(),
        };
        if let Ok(mut guard) = self.history.write() {
            guard.push_front(item.clone());
            while guard.len() > MAX_HISTORY_ITEMS {
                guard.pop_back();
            }
        }
        self.emit_change();
        item
    }

    pub fn clear_history(&self) -> DesktopSnapshot {
        if let Ok(mut guard) = self.history.write() {
            guard.clear();
        }
        self.emit_change();
        self.snapshot()
    }

    pub fn get_history(&self) -> Vec<HistoryItem> {
        self.history
            .read()
            .map(|g| g.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn increment_clients(&self) {
        self.connected_clients.fetch_add(1, Ordering::SeqCst);
        self.emit_change();
    }

    pub fn decrement_clients(&self) {
        let mut current = self.connected_clients.load(Ordering::SeqCst);
        while current > 0 {
            match self.connected_clients.compare_exchange_weak(
                current,
                current - 1,
                Ordering::SeqCst,
                Ordering::SeqCst,
            ) {
                Ok(_) => break,
                Err(actual) => current = actual,
            }
        }
        self.emit_change();
    }

    pub fn pair_url(&self) -> String {
        let ip = self.selected_ip.read().map(|g| g.clone()).unwrap_or_default();
        let token = self.token.read().map(|g| g.clone()).unwrap_or_default();
        format!("http://{}:{}/?token={}", ip, self.port, token)
    }

    pub fn snapshot(&self) -> DesktopSnapshot {
        let selected_ip = self.selected_ip.read().map(|g| g.clone()).unwrap_or_default();
        let interfaces = self.interfaces.read().map(|g| g.clone()).unwrap_or_default();
        let token = self.token.read().map(|g| g.clone()).unwrap_or_default();
        let pair_url = format!("http://{}:{}/?token={}", selected_ip, self.port, token);

        DesktopSnapshot {
            host_name: self.host_name.clone(),
            port: self.port,
            selected_ip,
            interfaces,
            token,
            pair_url,
            connected_clients: self.connected_clients.load(Ordering::SeqCst),
            accessibility_granted: input_bridge::is_accessibility_granted(),
            settings: self.current_settings(),
            history: self.get_history(),
        }
    }

    pub fn emit_change(&self) {
        let snapshot = self.snapshot();
        if let Ok(guard) = self.app_handle.read() {
            if let Some(handle) = guard.as_ref() {
                let _ = handle.emit(STATE_EVENT_NAME, snapshot);
            }
        }
    }
}

fn token_file_path() -> Option<std::path::PathBuf> {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA").map(std::path::PathBuf::from);
    #[cfg(not(target_os = "windows"))]
    let base = std::env::var_os("HOME")
        .map(std::path::PathBuf::from)
        .map(|h| h.join(".config"));

    base.map(|dir| dir.join("yap-type").join("token"))
}

fn save_token(token: &str) {
    let Some(path) = token_file_path() else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if std::fs::write(&path, token).is_ok() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
    }
}

fn load_or_create_token() -> String {
    if let Some(path) = token_file_path() {
        if let Ok(raw) = std::fs::read_to_string(&path) {
            let trimmed = raw.trim();
            if trimmed.len() >= 8 && trimmed.len() <= 64 {
                return trimmed.to_string();
            }
        }
    }
    let fresh = generate_token();
    save_token(&fresh);
    fresh
}

fn generate_token() -> String {
    const CHARSET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz";
    let mut rng = rand::thread_rng();
    (0..16)
        .map(|_| {
            let idx = rng.gen_range(0..CHARSET.len());
            CHARSET[idx] as char
        })
        .collect()
}
