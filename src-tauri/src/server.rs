use crate::input_bridge;
use crate::state::{AppSettings, AppState, HistoryItem};
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use rust_embed::Embed;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tokio::net::TcpListener;

#[derive(Embed)]
#[folder = "../dist"]
struct WebAssets;

#[derive(Deserialize)]
struct WsQuery {
    token: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum ClientMessage {
    Ping,
    TypeText {
        id: String,
        text: String,
        #[serde(default, rename = "pressEnter")]
        press_enter: bool,
    },
    PressEnter {
        id: String,
    },
    Undo {
        id: String,
    },
    SpecialSend {
        id: String,
        #[serde(default)]
        text: Option<String>,
        action: input_bridge::SpecialAction,
    },
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum ServerMessage {
    Pong,
    Welcome {
        #[serde(rename = "hostName")]
        host_name: String,
        settings: AppSettings,
        #[serde(rename = "accessibilityGranted")]
        accessibility_granted: bool,
        history: Vec<HistoryItem>,
    },
    Ack {
        id: String,
        ok: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        code: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        message: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none", rename = "historyItem")]
        history_item: Option<HistoryItem>,
    },
    Revoked {
        message: String,
    },
}

pub async fn bind_lan_listener() -> (TcpListener, u16) {
    for port in 17890..=17910 {
        if let Ok(listener) = TcpListener::bind(("0.0.0.0", port)).await {
            return (listener, port);
        }
    }
    let listener = TcpListener::bind(("0.0.0.0", 0))
        .await
        .expect("failed to bind any local TCP port");
    let port = listener
        .local_addr()
        .expect("failed to inspect bound port")
        .port();
    (listener, port)
}

pub async fn run_lan_server(listener: TcpListener, state: Arc<AppState>) {
    let app = Router::new()
        .route("/api/health", get(health_handler))
        .route("/api/auth-check", get(auth_check_handler))
        .route("/ws", get(ws_handler))
        .fallback(static_handler)
        .with_state(state);

    if let Err(err) = axum::serve(listener, app).await {
        eprintln!("YapType LAN server stopped: {err}");
    }
}

async fn health_handler() -> impl IntoResponse {
    Json(serde_json::json!({
        "ok": true,
        "name": "YapType"
    }))
}

async fn auth_check_handler(
    Query(query): Query<WsQuery>,
    State(state): State<Arc<AppState>>,
) -> Response {
    let candidate = query.token.unwrap_or_default();
    if state.verify_token(&candidate) {
        (StatusCode::OK, Json(serde_json::json!({ "ok": true }))).into_response()
    } else {
        (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({
                "ok": false,
                "code": "INVALID_TOKEN",
                "message": "安全码已失效，请重新扫码"
            })),
        )
            .into_response()
    }
}

const MAX_WS_MESSAGE_BYTES: usize = 256 * 1024;
const MAX_INPUT_TEXT_BYTES: usize = 64 * 1024;

async fn ws_handler(
    ws: WebSocketUpgrade,
    Query(query): Query<WsQuery>,
    State(state): State<Arc<AppState>>,
) -> Response {
    let candidate = query.token.unwrap_or_default();
    let revoke_rx = state.revoke_tx.subscribe();
    if !state.verify_token(&candidate) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({
                "ok": false,
                "code": "INVALID_TOKEN",
                "message": "安全码无效，请重新扫码"
            })),
        )
            .into_response();
    }

    ws.max_message_size(MAX_WS_MESSAGE_BYTES)
        .on_upgrade(move |socket| handle_socket(socket, state, revoke_rx))
}

async fn handle_socket(
    socket: WebSocket,
    state: Arc<AppState>,
    mut revoke_rx: tokio::sync::broadcast::Receiver<u64>,
) {
    state.increment_clients();
    let (mut sender, mut receiver) = socket.split();

    let welcome = ServerMessage::Welcome {
        host_name: state.host_name.clone(),
        settings: state.current_settings(),
        accessibility_granted: input_bridge::is_accessibility_granted(),
        history: state.get_history(),
    };
    if let Ok(payload) = serde_json::to_string(&welcome) {
        if sender.send(Message::Text(payload.into())).await.is_err() {
            state.decrement_clients();
            return;
        }
    }

    loop {
        tokio::select! {
            _ = revoke_rx.recv() => {
                let msg = ServerMessage::Revoked {
                    message: "安全码已刷新，请重新扫码".into(),
                };
                if let Ok(payload) = serde_json::to_string(&msg) {
                    let _ = sender.send(Message::Text(payload.into())).await;
                }
                let _ = sender.close().await;
                break;
            }
            incoming = receiver.next() => {
                match incoming {
                    Some(Ok(Message::Text(raw))) => {
                        let response = process_client_message(&raw, &state).await;
                        if let Some(reply) = response {
                            if let Ok(payload) = serde_json::to_string(&reply) {
                                if sender.send(Message::Text(payload.into())).await.is_err() {
                                    break;
                                }
                            }
                        }
                    }
                    Some(Ok(Message::Ping(bytes))) => {
                        if sender.send(Message::Pong(bytes)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }

    state.decrement_clients();
}

async fn process_client_message(raw: &str, state: &Arc<AppState>) -> Option<ServerMessage> {
    let parsed: ClientMessage = match serde_json::from_str(raw) {
        Ok(msg) => msg,
        Err(_) => return None,
    };

    match parsed {
        ClientMessage::Ping => Some(ServerMessage::Pong),
        ClientMessage::TypeText {
            id,
            text,
            press_enter,
        } => {
            if text.is_empty() {
                return Some(ServerMessage::Ack {
                    id,
                    ok: false,
                    code: Some("EMPTY_TEXT".into()),
                    message: Some("输入内容为空".into()),
                    history_item: None,
                });
            }
            if text.len() > MAX_INPUT_TEXT_BYTES {
                return Some(ServerMessage::Ack {
                    id,
                    ok: false,
                    code: Some("TEXT_TOO_LONG".into()),
                    message: Some("单次内容过长，请分段发送".into()),
                    history_item: None,
                });
            }

            let settings = state.current_settings();
            let actual_enter = press_enter && settings.allow_remote_keys;
            match input_bridge::input_text(
                text.clone(),
                actual_enter,
                settings.input_mode,
                settings.restore_clipboard,
            )
            .await
            {
                Ok(()) => {
                    let item = state.push_history(text, actual_enter);
                    let message = if press_enter && !settings.allow_remote_keys {
                        Some("已上屏（已关闭遥控回车）".into())
                    } else if actual_enter {
                        Some("已上屏并回车".into())
                    } else {
                        Some("已上屏".into())
                    };
                    Some(ServerMessage::Ack {
                        id,
                        ok: true,
                        code: None,
                        message,
                        history_item: Some(item),
                    })
                }
                Err(err) => {
                    state.emit_change();
                    Some(ServerMessage::Ack {
                        id,
                        ok: false,
                        code: Some(err.code().into()),
                        message: Some(err.message()),
                        history_item: None,
                    })
                }
            }
        }
        ClientMessage::PressEnter { id } => {
            let settings = state.current_settings();
            if !settings.allow_remote_keys {
                return Some(ServerMessage::Ack {
                    id,
                    ok: false,
                    code: Some("REMOTE_KEYS_DISABLED".into()),
                    message: Some("电脑已关闭遥控按键".into()),
                    history_item: None,
                });
            }
            match input_bridge::send_enter().await {
                Ok(()) => Some(ServerMessage::Ack {
                    id,
                    ok: true,
                    code: None,
                    message: Some("已发送回车".into()),
                    history_item: None,
                }),
                Err(err) => {
                    state.emit_change();
                    Some(ServerMessage::Ack {
                        id,
                        ok: false,
                        code: Some(err.code().into()),
                        message: Some(err.message()),
                        history_item: None,
                    })
                }
            }
        }
        ClientMessage::Undo { id } => {
            let settings = state.current_settings();
            if !settings.allow_remote_keys {
                return Some(ServerMessage::Ack {
                    id,
                    ok: false,
                    code: Some("REMOTE_KEYS_DISABLED".into()),
                    message: Some("电脑已关闭遥控按键".into()),
                    history_item: None,
                });
            }
            match input_bridge::send_undo().await {
                Ok(()) => Some(ServerMessage::Ack {
                    id,
                    ok: true,
                    code: None,
                    message: Some("已执行撤销".into()),
                    history_item: None,
                }),
                Err(err) => {
                    state.emit_change();
                    Some(ServerMessage::Ack {
                        id,
                        ok: false,
                        code: Some(err.code().into()),
                        message: Some(err.message()),
                        history_item: None,
                    })
                }
            }
        }
        ClientMessage::SpecialSend { id, text, action } => {
            let settings = state.current_settings();
            if !settings.allow_remote_keys {
                return Some(ServerMessage::Ack {
                    id,
                    ok: false,
                    code: Some("REMOTE_KEYS_DISABLED".into()),
                    message: Some("电脑已关闭遥控按键".into()),
                    history_item: None,
                });
            }
            let trimmed = text
                .as_deref()
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .map(ToOwned::to_owned);
            if trimmed.as_ref().is_some_and(|t| t.len() > MAX_INPUT_TEXT_BYTES) {
                return Some(ServerMessage::Ack {
                    id,
                    ok: false,
                    code: Some("TEXT_TOO_LONG".into()),
                    message: Some("单次内容过长，请分段发送".into()),
                    history_item: None,
                });
            }
            match input_bridge::send_special_action(
                trimmed.clone(),
                action,
                settings.input_mode,
                settings.restore_clipboard,
            )
            .await
            {
                Ok(()) => {
                    let history_item = trimmed.map(|content| state.push_history(content, true));
                    let msg = if history_item.is_some() {
                        format!("已发送 ({})", action.label())
                    } else {
                        format!("已触发 {}", action.label())
                    };
                    Some(ServerMessage::Ack {
                        id,
                        ok: true,
                        code: None,
                        message: Some(msg),
                        history_item,
                    })
                }
                Err(err) => {
                    state.emit_change();
                    Some(ServerMessage::Ack {
                        id,
                        ok: false,
                        code: Some(err.code().into()),
                        message: Some(err.message()),
                        history_item: None,
                    })
                }
            }
        }
    }
}

async fn static_handler(uri: Uri) -> impl IntoResponse {
    let raw_path = uri.path().trim_start_matches('/');
    let path = if raw_path.is_empty() {
        "index.html"
    } else {
        raw_path
    };

    if let Some(file) = WebAssets::get(path) {
        return asset_response(path, file.data.into_owned());
    }

    if let Some(index) = WebAssets::get("index.html") {
        return asset_response("index.html", index.data.into_owned());
    }

    (StatusCode::NOT_FOUND, "YapType mobile bundle not found").into_response()
}

fn asset_response(path: &str, bytes: Vec<u8>) -> Response {
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    let cache = if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    (
        [
            (header::CONTENT_TYPE, mime.as_ref().to_string()),
            (header::CACHE_CONTROL, cache.to_string()),
        ],
        bytes,
    )
        .into_response()
}
