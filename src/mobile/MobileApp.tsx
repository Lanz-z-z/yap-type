import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  ConnectionState,
  Icon,
  IconButton,
  Modal,
  StatusBadge,
  Switch,
  TextArea,
  TextInput,
  Toast,
  ToastMessage,
} from "../design-system/components";
import {
  ClientMessage,
  HistoryItem,
  ServerMessage,
  SpecialAction,
} from "../shared/protocol";
import "./mobile.css";

const STORAGE_TOKEN_KEY = "yaptype.token";
const STORAGE_PREFS_KEY = "yaptype.mobile.prefs";

type AutoSendMode = "off" | "type" | "enter";
type SpecialActionSetting = "off" | SpecialAction;

interface MobilePrefs {
  primaryIncludesEnter: boolean;
  autoSendMode: AutoSendMode;
  autoSendDelay: number;
  specialAction: SpecialActionSetting;
}

const DEFAULT_PREFS: MobilePrefs = {
  primaryIncludesEnter: true,
  autoSendMode: "off",
  autoSendDelay: 1.5,
  specialAction: "alt_m",
};

const AUTO_SEND_DELAYS = [1, 1.5, 2, 3];

const SPECIAL_ACTION_OPTIONS: Array<{
  value: SpecialActionSetting;
  shortLabel: string;
  title: string;
  appHint: string;
  desc: string;
}> = [
  {
    value: "alt_m",
    shortLabel: "立即引导",
    title: "Alt + M",
    appHint: "Antigravity (agy)",
    desc: "上屏后按 Alt+M 立即引导（空内容直接发快捷键）",
  },
  {
    value: "ctrl_enter",
    shortLabel: "立即发送",
    title: "Ctrl + ↵",
    appHint: "Claude Code",
    desc: "上屏后按 Ctrl+Enter 立即发送",
  },
  {
    value: "tab",
    shortLabel: "加入队列",
    title: "Tab",
    appHint: "Codex / Gemini CLI",
    desc: "上屏后按 Tab 加入任务队列",
  },
  {
    value: "cmd_enter",
    shortLabel: "立即发送",
    title: "⌘/Ctrl + ↵",
    appHint: "Cursor / 网页 AI",
    desc: "上屏后按 ⌘/Ctrl+Enter 发送",
  },
  {
    value: "esc_then_enter",
    shortLabel: "打断发送",
    title: "Esc 打断发",
    appHint: "OpenCode / 通用",
    desc: "先按 Esc 打断，再上屏并回车",
  },
  {
    value: "off",
    shortLabel: "",
    title: "关闭",
    appHint: "隐藏按钮",
    desc: "隐藏快捷栏中的 AI 发送按钮",
  },
];

function loadInitialToken(): string {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get("token")?.trim();
  if (fromQuery) {
    localStorage.setItem(STORAGE_TOKEN_KEY, fromQuery);
    params.delete("token");
    const nextQuery = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${window.location.hash}`
    );
    return fromQuery;
  }
  return localStorage.getItem(STORAGE_TOKEN_KEY) ?? "";
}

function loadPrefs(): MobilePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      primaryIncludesEnter:
        typeof parsed.primaryIncludesEnter === "boolean"
          ? parsed.primaryIncludesEnter
          : DEFAULT_PREFS.primaryIncludesEnter,
      autoSendMode:
        parsed.autoSendMode === "type" ||
        parsed.autoSendMode === "enter" ||
        parsed.autoSendMode === "off"
          ? parsed.autoSendMode
          : DEFAULT_PREFS.autoSendMode,
      autoSendDelay:
        typeof parsed.autoSendDelay === "number" && parsed.autoSendDelay >= 0.5
          ? parsed.autoSendDelay
          : DEFAULT_PREFS.autoSendDelay,
      specialAction: SPECIAL_ACTION_OPTIONS.some((o) => o.value === parsed.specialAction)
        ? parsed.specialAction
        : DEFAULT_PREFS.specialAction,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export const MobileApp: React.FC = () => {
  const [token, setToken] = useState<string>(loadInitialToken);
  const [tokenDraft, setTokenDraft] = useState<string>(token);
  const [status, setStatus] = useState<ConnectionState>("connecting");
  const [statusError, setStatusError] = useState<string | null>(null);
  const [hostName, setHostName] = useState<string>("");
  const [accessibilityOk, setAccessibilityOk] = useState<boolean>(true);
  const [allowRemoteKeys, setAllowRemoteKeys] = useState<boolean>(true);

  const [text, setText] = useState<string>("");
  const [isComposing, setIsComposing] = useState<boolean>(false);
  const [countdownMs, setCountdownMs] = useState<number | null>(null);
  const [countdownCancelled, setCountdownCancelled] = useState<boolean>(false);
  const [editingPaused, setEditingPaused] = useState<boolean>(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [prefs, setPrefs] = useState<MobilePrefs>(loadPrefs);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const pingTimer = useRef<number | null>(null);
  const autoSendTimer = useRef<number | null>(null);
  const countdownTick = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const manuallyDisconnected = useRef<boolean>(false);
  const revokedRef = useRef<boolean>(false);
  const editingPausedRef = useRef<boolean>(false);

  const setEditingPausedSync = useCallback((paused: boolean) => {
    editingPausedRef.current = paused;
    setEditingPaused(paused);
  }, []);

  const showToast = useCallback(
    (msg: string, tone: ToastMessage["tone"] = "success") => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      setToast({ id: Date.now(), text: msg, tone });
      toastTimer.current = window.setTimeout(() => setToast(null), 2200);
    },
    []
  );

  const updatePrefs = useCallback((patch: Partial<MobilePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // 适配移动端软键盘弹出后的可视高度，确保顶部操作区始终稳在屏幕内
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewportHeight = () => {
      if (rootRef.current) {
        rootRef.current.style.setProperty("--yt-vvh", `${Math.round(vv.height)}px`);
      }
    };
    syncViewportHeight();
    vv.addEventListener("resize", syncViewportHeight);
    return () => {
      vv.removeEventListener("resize", syncViewportHeight);
    };
  }, []);

  const clearAutoSendTimers = useCallback(() => {
    if (autoSendTimer.current) {
      window.clearTimeout(autoSendTimer.current);
      autoSendTimer.current = null;
    }
    if (countdownTick.current) {
      window.clearInterval(countdownTick.current);
      countdownTick.current = null;
    }
    setCountdownMs(null);
  }, []);

  const clearTimers = () => {
    if (reconnectTimer.current) {
      window.clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    if (pingTimer.current) {
      window.clearInterval(pingTimer.current);
      pingTimer.current = null;
    }
  };

  const connect = useCallback(
    (activeToken: string) => {
      clearTimers();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      if (!activeToken) {
        setStatus("disconnected");
        setStatusError("请扫码或输入安全码连接");
        return;
      }

      manuallyDisconnected.current = false;
      revokedRef.current = false;
      setStatus("connecting");
      setStatusError(null);

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(
        activeToken
      )}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      let didOpen = false;

      ws.onopen = () => {
        didOpen = true;
        setStatus("connected");
        setStatusError(null);
        pingTimer.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" } satisfies ClientMessage));
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerMessage;
          if (msg.type === "welcome") {
            setHostName(msg.hostName);
            setAccessibilityOk(msg.accessibilityGranted);
            setAllowRemoteKeys(msg.settings.allowRemoteKeys);
            setHistory(msg.history ?? []);
          } else if (msg.type === "ack") {
            if (msg.ok) {
              setAccessibilityOk(true);
              if (msg.historyItem) {
                setHistory((prev) =>
                  [
                    msg.historyItem!,
                    ...prev.filter((i) => i.id !== msg.historyItem!.id),
                  ].slice(0, 20)
                );
              }
              showToast(msg.message ?? "已同步到电脑", "success");
            } else {
              if (msg.code === "NO_ACCESSIBILITY") {
                setAccessibilityOk(false);
              }
              showToast(msg.message ?? "发送失败", "error");
            }
          } else if (msg.type === "revoked") {
            revokedRef.current = true;
            setStatus("error");
            setStatusError(msg.message);
            showToast(msg.message, "error");
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        // onclose handles retry
      };

      ws.onclose = () => {
        clearTimers();
        if (manuallyDisconnected.current) {
          setStatus("disconnected");
          return;
        }
        if (revokedRef.current) {
          setStatus("error");
          return;
        }

        // 若握手阶段直接失败，先校验是否因安全码失效导致 401，避免无限来回重连
        if (!didOpen) {
          fetch(`/api/auth-check?token=${encodeURIComponent(activeToken)}`)
            .then((res) => {
              if (wsRef.current !== ws || manuallyDisconnected.current) return;
              if (res.status === 401) {
                revokedRef.current = true;
                setStatus("error");
                setStatusError("安全码已失效，请重新扫码");
                return;
              }
              setStatus("disconnected");
              reconnectTimer.current = window.setTimeout(() => {
                connect(activeToken);
              }, 2000);
            })
            .catch(() => {
              if (wsRef.current !== ws || manuallyDisconnected.current) return;
              setStatus("disconnected");
              reconnectTimer.current = window.setTimeout(() => {
                connect(activeToken);
              }, 2500);
            });
          return;
        }

        setStatus("disconnected");
        reconnectTimer.current = window.setTimeout(() => {
          connect(activeToken);
        }, 2000);
      };
    },
    [showToast]
  );

  useEffect(() => {
    connect(token);

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        !manuallyDisconnected.current &&
        !revokedRef.current &&
        wsRef.current?.readyState !== WebSocket.OPEN
      ) {
        connect(token);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimers();
      clearAutoSendTimers();
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, token, clearAutoSendTimers]);

  const sendPayload = useCallback(
    (payload: ClientMessage): boolean => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        showToast("尚未连接到电脑", "error");
        return false;
      }
      ws.send(JSON.stringify(payload));
      return true;
    },
    [showToast]
  );

  const sendText = useCallback(
    (content: string, pressEnter: boolean, clearAfter = true) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      clearAutoSendTimers();
      setCountdownCancelled(false);
      setEditingPausedSync(false);
      const sent = sendPayload({
        type: "type_text",
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        pressEnter,
      });
      if (sent && clearAfter) {
        setText("");
      }
    },
    [sendPayload, clearAutoSendTimers, setEditingPausedSync]
  );

  const endsWithNewline = /\r?\n[ \t]*$/.test(text);
  const endsWithIncompletePunctuation =
    !endsWithNewline && /[，,、：:；;]$/.test(text.trimEnd());

  // 停止输入后倒计时自动上屏（避开 IME 组词、换行续写、删字改错、句末未完标点）
  useEffect(() => {
    clearAutoSendTimers();

    if (
      prefs.autoSendMode === "off" ||
      status !== "connected" ||
      isComposing ||
      countdownCancelled ||
      editingPaused ||
      endsWithNewline ||
      !text.trim()
    ) {
      return;
    }

    const effectiveDelaySec = endsWithIncompletePunctuation
      ? Math.max(prefs.autoSendDelay * 2, 3)
      : prefs.autoSendDelay;
    const totalMs = Math.round(effectiveDelaySec * 1000);
    const deadline = Date.now() + totalMs;
    setCountdownMs(totalMs);

    countdownTick.current = window.setInterval(() => {
      const left = Math.max(0, deadline - Date.now());
      setCountdownMs(left);
    }, 100);

    autoSendTimer.current = window.setTimeout(() => {
      sendText(text, prefs.autoSendMode === "enter", true);
    }, totalMs);

    return () => {
      clearAutoSendTimers();
    };
  }, [
    text,
    status,
    isComposing,
    countdownCancelled,
    editingPaused,
    endsWithNewline,
    endsWithIncompletePunctuation,
    prefs.autoSendMode,
    prefs.autoSendDelay,
    sendText,
    clearAutoSendTimers,
  ]);

  const pauseForEditing = useCallback(() => {
    if (prefs.autoSendMode === "off") return;
    clearAutoSendTimers();
    setEditingPausedSync(true);
    setCountdownCancelled(true);
  }, [prefs.autoSendMode, clearAutoSendTimers, setEditingPausedSync]);

  const handleTextChange = (next: string) => {
    if (!next.trim()) {
      setEditingPausedSync(false);
      setCountdownCancelled(false);
    } else if (!editingPausedRef.current) {
      setCountdownCancelled(false);
    }
    setText(next);
  };

  // 捕获明确的退格/删除动作（delete*），区分于语音输入法的实时纠错替换（insertReplacementText）
  const handleEditorBeforeInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    if (prefs.autoSendMode === "off" || !text.trim()) return;
    const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType ?? "";
    if (inputType.startsWith("delete")) {
      pauseForEditing();
    } else if (inputType === "insertLineBreak") {
      clearAutoSendTimers();
    }
  };

  // 手指/鼠标点进已有内容准备改错别字时，先立刻冻结倒计时，避免在移动光标瞬间误发
  const handleEditorPointerDown = () => {
    if (prefs.autoSendMode !== "off" && text.trim().length > 0) {
      clearAutoSendTimers();
      setCountdownCancelled(true);
    }
  };

  // 光标落点确认后：若光标移到文本中间或选中了文字，则保持暂停直到改完手动发或点「恢复」；
  // 若只是点到末尾准备接着说，则不锁死，继续说话会重新计时
  const handleEditorSelect = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    if (prefs.autoSendMode === "off" || !text.trim()) return;
    const el = e.currentTarget;
    const isEditingMiddle =
      el.selectionStart !== el.selectionEnd || el.selectionStart < el.value.length;
    if (isEditingMiddle) {
      pauseForEditing();
    }
  };

  const handleSpecialSend = () => {
    if (prefs.specialAction === "off") return;
    clearAutoSendTimers();
    setCountdownCancelled(false);
    setEditingPausedSync(false);
    const trimmed = text.trim();
    const sent = sendPayload({
      type: "special_send",
      id: `special-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed || undefined,
      action: prefs.specialAction,
    });
    if (sent && trimmed) {
      setText("");
    }
  };

  const handleManualDisconnect = () => {
    manuallyDisconnected.current = true;
    clearTimers();
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setStatus("disconnected");
    showToast("已断开连接");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      sendText(text, true);
      return;
    }
    if (
      (e.key === "Backspace" || e.key === "Delete") &&
      prefs.autoSendMode !== "off" &&
      text.trim().length > 0
    ) {
      pauseForEditing();
    }
  };

  const isConnected = status === "connected";
  const hasText = text.trim().length > 0;
  const latestItem = history[0];
  const primaryActionEnter = prefs.primaryIncludesEnter;
  const activeSpecialOption =
    SPECIAL_ACTION_OPTIONS.find((o) => o.value === prefs.specialAction) ??
    SPECIAL_ACTION_OPTIONS[0];

  return (
    <div ref={rootRef} className="yt-mobile">
      <header className="yt-mobile__header">
        <div className="yt-mobile__brand">
          <Icon name="brand-wave" size={24} style={{ flexShrink: 0 }} />
          <div className="yt-mobile__brand-text">
            <div className="yt-mobile__title">YapType</div>
            <div className="yt-mobile__host" title={hostName || undefined}>
              {hostName || "大声嘀嘀咕咕"}
            </div>
          </div>
        </div>

        <div className="yt-mobile__header-right">
          <button
            type="button"
            onClick={() => {
              if (!isConnected) setPairModalOpen(true);
            }}
          >
            <StatusBadge
              status={status}
              label={status === "error" ? "安全码失效" : undefined}
            />
          </button>
          <IconButton
            icon="history"
            label="历史记录"
            variant="surface"
            size="sm"
            onClick={() => setHistoryOpen(true)}
          />
          <IconButton
            icon="settings"
            label="设置"
            variant="surface"
            size="sm"
            onClick={() => setSettingsOpen(true)}
          />
        </div>
      </header>

      {statusError && (
        <div className="yt-mobile__banner">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="warning" size={18} style={{ flexShrink: 0 }} />
            <span>{statusError}</span>
          </div>
          <Button
            variant="dark"
            size="sm"
            onClick={() => {
              setTokenDraft(token);
              setPairModalOpen(true);
            }}
          >
            配对连接
          </Button>
        </div>
      )}

      {!accessibilityOk && isConnected && (
        <div className="yt-mobile__banner">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="warning" size={18} style={{ flexShrink: 0 }} />
            <span>电脑未开启「辅助功能」权限</span>
          </div>
        </div>
      )}

      <section className="yt-mobile__actions">
        <div className="yt-mobile__send-row">
          <Button
            variant="soft"
            size="lg"
            icon={primaryActionEnter ? "send" : "enter"}
            disabled={!isConnected || !hasText}
            onClick={() => sendText(text, !primaryActionEnter)}
          >
            {primaryActionEnter ? "仅上屏" : "上屏并回车"}
          </Button>
          <Button
            variant="primary"
            size="lg"
            icon={primaryActionEnter ? "enter" : "send"}
            disabled={!isConnected || !hasText}
            onClick={() => sendText(text, primaryActionEnter)}
          >
            {primaryActionEnter ? "上屏并回车" : "仅上屏"}
          </Button>
        </div>

        <div
          className={`yt-mobile__quick-row ${
            prefs.specialAction !== "off" ? "yt-mobile__quick-row--with-special" : ""
          }`}
        >
          {prefs.specialAction !== "off" && (
            <Button
              variant="dark"
              size="sm"
              disabled={!isConnected || !allowRemoteKeys}
              onClick={handleSpecialSend}
            >
              {activeSpecialOption.shortLabel}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon="enter"
            disabled={!isConnected || !allowRemoteKeys}
            onClick={() =>
              sendPayload({
                type: "press_enter",
                id: `enter-${Date.now()}`,
              })
            }
          >
            回车
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="undo"
            disabled={!isConnected || !allowRemoteKeys}
            onClick={() =>
              sendPayload({
                type: "undo",
                id: `undo-${Date.now()}`,
              })
            }
          >
            撤销
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="clear"
            disabled={!hasText}
            onClick={() => {
              clearAutoSendTimers();
              setCountdownCancelled(false);
              setEditingPausedSync(false);
              setText("");
              textareaRef.current?.focus();
            }}
          >
            清空
          </Button>
        </div>
      </section>

      {prefs.autoSendMode !== "off" && (
        <div
          className={`yt-mobile__autosend-bar ${
            countdownMs !== null ? "yt-mobile__autosend-bar--counting" : ""
          }`}
        >
          <span className="yt-mobile__autosend-text">
            {countdownMs !== null
              ? `${endsWithIncompletePunctuation ? "标点缓冲 · " : ""}${(
                  countdownMs / 1000
                ).toFixed(1)}s 后${
                  prefs.autoSendMode === "enter" ? "发送" : "上屏"
                }`
              : editingPaused && hasText
              ? "修改中 · 已暂停自动上屏"
              : endsWithNewline && hasText
              ? "已换行 · 续写后继续计时"
              : countdownCancelled && hasText
              ? "已暂停 · 继续输入恢复"
              : `停顿 ${prefs.autoSendDelay}s ${
                  prefs.autoSendMode === "enter" ? "自动发送" : "自动上屏"
                }`}
          </span>
          {countdownMs !== null ? (
            <button
              type="button"
              className="yt-mobile__autosend-action"
              onClick={pauseForEditing}
            >
              暂停
            </button>
          ) : (editingPaused || countdownCancelled) && hasText ? (
            <button
              type="button"
              className="yt-mobile__autosend-action"
              onClick={() => {
                setEditingPausedSync(false);
                setCountdownCancelled(false);
              }}
            >
              恢复
            </button>
          ) : (
            <button
              type="button"
              className="yt-mobile__autosend-action"
              onClick={() => setSettingsOpen(true)}
            >
              调整
            </button>
          )}
        </div>
      )}

      <main className="yt-mobile__editor">
        <TextArea
          ref={textareaRef}
          value={text}
          onChange={handleTextChange}
          onBeforeInput={handleEditorBeforeInput}
          onInput={handleEditorBeforeInput}
          onPointerDown={handleEditorPointerDown}
          onSelect={handleEditorSelect}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={() => setIsComposing(false)}
          active={hasText}
          placeholder="点击此处，用输入法语音说话…"
          onKeyDown={handleKeyDown}
        />
      </main>

      {latestItem && (
        <button
          type="button"
          className="yt-mobile__recent"
          onClick={() => {
            setCountdownCancelled(true);
            setText(latestItem.text);
            textareaRef.current?.focus();
          }}
        >
          <span className="yt-mobile__recent-label">上次</span>
          <span className="yt-mobile__recent-text">{latestItem.text}</span>
          <Icon name="history" size={14} style={{ color: "var(--yt-text-secondary)" }} />
        </button>
      )}

      <Modal open={historyOpen} title="历史记录" onClose={() => setHistoryOpen(false)}>
        {history.length === 0 ? (
          <div
            style={{
              padding: "32px 12px",
              textAlign: "center",
              color: "var(--yt-text-secondary)",
              fontSize: 14,
            }}
          >
            暂无记录
          </div>
        ) : (
          <div className="yt-mobile__sheet-list">
            {history.map((item) => (
              <div key={item.id} className="yt-mobile__history-card">
                <div className="yt-mobile__history-text">{item.text}</div>
                <div className="yt-mobile__history-foot">
                  <span style={{ fontSize: 12, color: "var(--yt-text-secondary)" }}>
                    {item.timestamp}
                    {item.pressedEnter ? " · 已回车" : ""}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setCountdownCancelled(true);
                        setText(item.text);
                        setHistoryOpen(false);
                        textareaRef.current?.focus();
                      }}
                    >
                      编辑
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      icon="send"
                      disabled={!isConnected}
                      onClick={() => {
                        sendText(item.text, false, false);
                        setHistoryOpen(false);
                      }}
                    >
                      重发
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={settingsOpen} title="设置" onClose={() => setSettingsOpen(false)}>
        <div className="yt-mobile__sheet-list">
          <div>
            <div className="yt-mobile__setting-title">停顿自动上屏</div>
            <div className="yt-mobile__setting-desc">
              说完停顿后自动发送并清空
            </div>
            <div className="yt-mobile__seg" role="radiogroup" aria-label="停顿自动上屏">
              {(
                [
                  { value: "off", label: "关闭" },
                  { value: "type", label: "仅上屏" },
                  { value: "enter", label: "上屏并回车" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={prefs.autoSendMode === opt.value}
                  className={`yt-mobile__seg-btn ${
                    prefs.autoSendMode === opt.value ? "yt-mobile__seg-btn--active" : ""
                  }`}
                  onClick={() => {
                    setCountdownCancelled(false);
                    updatePrefs({ autoSendMode: opt.value });
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {prefs.autoSendMode !== "off" && (
            <div>
              <div className="yt-mobile__setting-desc">停顿时长</div>
              <div className="yt-mobile__seg">
                {AUTO_SEND_DELAYS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`yt-mobile__seg-btn ${
                      prefs.autoSendDelay === sec ? "yt-mobile__seg-btn--active" : ""
                    }`}
                    onClick={() => {
                      setCountdownCancelled(false);
                      updatePrefs({ autoSendDelay: sec });
                    }}
                  >
                    {sec} 秒
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="yt-mobile__setting-title">AI 快捷发送</div>
            <div className="yt-mobile__preset-grid" role="radiogroup" aria-label="AI 快捷发送">
              {SPECIAL_ACTION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={prefs.specialAction === opt.value}
                  className={`yt-mobile__preset-btn ${
                    prefs.specialAction === opt.value ? "yt-mobile__preset-btn--active" : ""
                  }`}
                  onClick={() => updatePrefs({ specialAction: opt.value })}
                >
                  <span className="yt-mobile__preset-title">{opt.title}</span>
                  <span className="yt-mobile__preset-hint">{opt.appHint}</span>
                </button>
              ))}
            </div>
            <div className="yt-mobile__setting-desc" style={{ marginTop: 6 }}>
              {activeSpecialOption.desc}
            </div>
          </div>

          <div className="yt-mobile__setting-row">
            <div>
              <div className="yt-mobile__setting-title">主按钮默认回车</div>
              <div className="yt-mobile__setting-desc">
                关闭后主按钮为「仅上屏」
              </div>
            </div>
            <Switch
              checked={prefs.primaryIncludesEnter}
              ariaLabel="主按钮默认回车"
              onChange={(checked) => updatePrefs({ primaryIncludesEnter: checked })}
            />
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            {isConnected ? (
              <Button
                variant="secondary"
                size="md"
                icon="disconnect"
                fullWidth
                onClick={() => {
                  handleManualDisconnect();
                  setSettingsOpen(false);
                }}
              >
                断开连接
              </Button>
            ) : (
              <Button
                variant="soft"
                size="md"
                icon="connect"
                fullWidth
                onClick={() => {
                  connect(token);
                  setSettingsOpen(false);
                }}
              >
                连接设备
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              icon="qrcode"
              fullWidth
              onClick={() => {
                setSettingsOpen(false);
                setTokenDraft(token);
                setPairModalOpen(true);
              }}
            >
              重新配对
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={pairModalOpen} title="配对电脑" onClose={() => setPairModalOpen(false)}>
        <div className="yt-mobile__sheet-list">
          <p
            style={{
              margin: 0,
              fontSize: 13,
              color: "var(--yt-text-secondary)",
              lineHeight: 1.55,
            }}
          >
            用手机相机扫电脑二维码即可连接，或直接输入安全码：
          </p>
          <TextInput
            value={tokenDraft}
            onChange={setTokenDraft}
            placeholder="输入安全码"
            active
          />
          <Button
            variant="primary"
            size="lg"
            icon="connect"
            fullWidth
            disabled={!tokenDraft.trim()}
            onClick={() => {
              const cleaned = tokenDraft.trim();
              localStorage.setItem(STORAGE_TOKEN_KEY, cleaned);
              setPairModalOpen(false);
              if (cleaned === token) {
                connect(cleaned);
              } else {
                setToken(cleaned);
              }
            }}
          >
            立即连接
          </Button>
        </div>
      </Modal>

      <Toast toast={toast} />
    </div>
  );
};
