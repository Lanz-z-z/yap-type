import React, { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  Button,
  Card,
  Icon,
  IconButton,
  StatusBadge,
  Switch,
  Toast,
  ToastMessage,
} from "../design-system/components";
import { desktopApi } from "../shared/api";
import { DesktopSnapshot } from "../shared/protocol";
import "./desktop.css";

function formatInterfaceLabel(name: string): string {
  const lower = name.toLowerCase();
  if (lower === "en0" || lower.includes("wi-fi") || lower.includes("wifi") || lower.includes("wlan")) {
    return "Wi-Fi";
  }
  if (lower.startsWith("en") || lower.includes("eth")) {
    return "以太网";
  }
  return name;
}

export const DesktopApp: React.FC = () => {
  const [snapshot, setSnapshot] = useState<DesktopSnapshot | null>(null);
  const [qrSvg, setQrSvg] = useState<string>("");
  const [tab, setTab] = useState<"settings" | "history">("settings");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage["tone"] = "success") => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 2000);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const refresh = () => {
      desktopApi.getSnapshot().then((next) => {
        if (!disposed) setSnapshot(next);
      });
    };
    refresh();
    desktopApi.subscribeState(setSnapshot).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });
    window.addEventListener("focus", refresh);
    return () => {
      disposed = true;
      unlisten?.();
      window.removeEventListener("focus", refresh);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const accessibilityGranted = snapshot?.accessibilityGranted ?? true;
  useEffect(() => {
    if (accessibilityGranted) return;
    let disposed = false;
    const timer = window.setInterval(() => {
      desktopApi.getSnapshot().then((next) => {
        if (!disposed) setSnapshot(next);
      });
    }, 1500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [accessibilityGranted]);

  useEffect(() => {
    if (!snapshot?.pairUrl) return;
    QRCode.toString(snapshot.pairUrl, {
      type: "svg",
      margin: 0,
      color: { dark: "#17181C", light: "#FFFFFF" },
    })
      .then(setQrSvg)
      .catch(() => setQrSvg(""));
  }, [snapshot?.pairUrl]);

  if (!snapshot) {
    return (
      <div className="yt-desktop" style={{ justifyContent: "center", alignItems: "center" }}>
        <StatusBadge status="connecting" label="启动中" />
      </div>
    );
  }

  const badgeStatus = snapshot.connectedClients > 0 ? "connected" : "disconnected";
  const badgeLabel =
    snapshot.connectedClients > 0
      ? `已连接 ${snapshot.connectedClients} 台`
      : "等待扫码";

  const handleCopyUrl = async () => {
    try {
      await desktopApi.copyText(snapshot.pairUrl);
      showToast("已复制配对链接");
    } catch {
      showToast("复制失败", "error");
    }
  };

  const handleCopyToken = async () => {
    try {
      await desktopApi.copyText(snapshot.token);
      showToast("已复制安全码");
    } catch {
      showToast("复制失败", "error");
    }
  };

  const handleRotateToken = async () => {
    const next = await desktopApi.rotateToken();
    setSnapshot(next);
    showToast("安全码已刷新");
  };

  const handleRefreshNet = async () => {
    const next = await desktopApi.refreshInterfaces();
    setSnapshot(next);
    showToast("网络已刷新");
  };

  const handleCopyHistory = async (text: string) => {
    try {
      await desktopApi.copyText(text);
      showToast("已复制");
    } catch {
      showToast("复制失败", "error");
    }
  };

  return (
    <div className="yt-desktop">
      <header className="yt-desktop__header" data-tauri-drag-region>
        <div className="yt-desktop__brand" data-tauri-drag-region>
          <Icon name="brand-wave" size={26} />
          <div>
            <div className="yt-desktop__brand-title">YapType</div>
            <div className="yt-desktop__brand-sub">大声嘀嘀咕咕</div>
          </div>
        </div>
        <div className="yt-desktop__header-actions">
          <StatusBadge status={badgeStatus} label={badgeLabel} />
          <IconButton
            icon="close"
            label="收起到菜单栏（后台保持运行）"
            variant="surface"
            size="sm"
            onClick={() => desktopApi.hidePopover()}
          />
        </div>
      </header>

      {!snapshot.accessibilityGranted && (
        <div className="yt-desktop__alert">
          <div className="yt-desktop__alert-left">
            <Icon name="warning" size={18} style={{ flexShrink: 0 }} />
            <span>请开启「辅助功能」权限</span>
          </div>
          <Button
            variant="dark"
            size="sm"
            onClick={() => {
              void desktopApi.openAccessibilitySettings();
            }}
          >
            去授权
          </Button>
        </div>
      )}

      <Card padding={18} className="yt-desktop__qr-card">
        <div
          className="yt-desktop__qr-box"
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />

        <div className="yt-desktop__qr-caption">
          <div className="yt-desktop__qr-tip">手机扫码，即刻语音上屏</div>
          <div className="yt-desktop__qr-url">
            http://{snapshot.selectedIp}:{snapshot.port}
          </div>
          <button
            type="button"
            className="yt-desktop__token-pill"
            title="点击复制安全码"
            onClick={handleCopyToken}
          >
            <span className="yt-desktop__token-label">安全码</span>
            <code className="yt-desktop__token-code">{snapshot.token}</code>
          </button>
        </div>

        {snapshot.interfaces.length > 1 && (
          <div className="yt-desktop__iface-row">
            {snapshot.interfaces.map((iface) => (
              <button
                key={iface.ip}
                type="button"
                className={`yt-desktop__iface-chip ${
                  iface.ip === snapshot.selectedIp
                    ? "yt-desktop__iface-chip--active"
                    : ""
                }`}
                onClick={async () => {
                  const next = await desktopApi.selectInterfaceIp(iface.ip);
                  setSnapshot(next);
                }}
              >
                {formatInterfaceLabel(iface.name)} · {iface.ip}
              </button>
            ))}
          </div>
        )}

        <div className="yt-desktop__qr-actions">
          <Button variant="soft" size="md" icon="copy" onClick={handleCopyUrl}>
            复制链接
          </Button>
          <Button variant="secondary" size="md" icon="refresh" onClick={handleRotateToken}>
            刷新安全码
          </Button>
        </div>
      </Card>

      <div className="yt-desktop__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "settings"}
          className={`yt-desktop__tab ${tab === "settings" ? "yt-desktop__tab--active" : ""}`}
          onClick={() => setTab("settings")}
        >
          控制与安全
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "history"}
          className={`yt-desktop__tab ${tab === "history" ? "yt-desktop__tab--active" : ""}`}
          onClick={() => setTab("history")}
        >
          最近记录 ({snapshot.history.length})
        </button>
      </div>

      {tab === "settings" ? (
        <Card padding={18} className="yt-desktop__setting-list">
          <div>
            <div className="yt-desktop__setting-title">上屏方式</div>
            <div className="yt-desktop__mode-seg" role="radiogroup" aria-label="上屏方式">
              <button
                type="button"
                role="radio"
                aria-checked={snapshot.settings.inputMode === "type"}
                className={`yt-desktop__mode-btn ${
                  snapshot.settings.inputMode === "type"
                    ? "yt-desktop__mode-btn--active"
                    : ""
                }`}
                onClick={async () => {
                  const next = await desktopApi.updateSettings({
                    ...snapshot.settings,
                    inputMode: "type",
                  });
                  setSnapshot(next);
                }}
              >
                模拟打字
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={snapshot.settings.inputMode === "paste"}
                className={`yt-desktop__mode-btn ${
                  snapshot.settings.inputMode === "paste"
                    ? "yt-desktop__mode-btn--active"
                    : ""
                }`}
                onClick={async () => {
                  const next = await desktopApi.updateSettings({
                    ...snapshot.settings,
                    inputMode: "paste",
                  });
                  setSnapshot(next);
                }}
              >
                剪贴板粘贴
              </button>
            </div>
            <div className="yt-desktop__setting-desc yt-desktop__mode-desc">
              {snapshot.settings.inputMode === "type"
                ? "直接输入字符，不碰剪贴板，终端不触发粘贴折叠"
                : "通过粘贴瞬间输入，适合超长文本"}
            </div>
          </div>

          {snapshot.settings.inputMode === "paste" && (
            <div className="yt-desktop__setting-row">
              <div>
                <div className="yt-desktop__setting-title">还原原剪贴板</div>
                <div className="yt-desktop__setting-desc">
                  粘贴后恢复原有内容
                </div>
              </div>
              <Switch
                checked={snapshot.settings.restoreClipboard}
                ariaLabel="还原原剪贴板"
                onChange={async (checked) => {
                  const next = await desktopApi.updateSettings({
                    ...snapshot.settings,
                    restoreClipboard: checked,
                  });
                  setSnapshot(next);
                }}
              />
            </div>
          )}

          <div className="yt-desktop__setting-row">
            <div>
              <div className="yt-desktop__setting-title">允许遥控按键</div>
              <div className="yt-desktop__setting-desc">
                关闭后仅允许输入文字
              </div>
            </div>
            <Switch
              checked={snapshot.settings.allowRemoteKeys}
              ariaLabel="允许遥控按键"
              onChange={async (checked) => {
                const next = await desktopApi.updateSettings({
                  ...snapshot.settings,
                  allowRemoteKeys: checked,
                });
                setSnapshot(next);
              }}
            />
          </div>
        </Card>
      ) : (
        <Card padding={16}>
          <div className="yt-desktop__history-head">
            <span style={{ fontSize: 13, fontWeight: 700 }}>仅内存暂存，退出即清</span>
            {snapshot.history.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const next = await desktopApi.clearHistory();
                  setSnapshot(next);
                  showToast("已清空");
                }}
              >
                清空
              </Button>
            )}
          </div>

          {snapshot.history.length === 0 ? (
            <div className="yt-desktop__empty">
              <Icon name="brand-wave" size={28} style={{ opacity: 0.25 }} />
              <span>暂无上屏记录</span>
            </div>
          ) : (
            <div className="yt-desktop__history-list">
              {snapshot.history.map((item) => (
                <div key={item.id} className="yt-desktop__history-item">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="yt-desktop__history-text">{item.text}</div>
                    <div className="yt-desktop__history-meta">
                      <span>{item.timestamp}</span>
                      {item.pressedEnter && (
                        <span className="yt-desktop__history-tag">已回车</span>
                      )}
                    </div>
                  </div>
                  <IconButton
                    icon="copy"
                    label="复制这条记录"
                    variant="surface"
                    size="sm"
                    onClick={() => handleCopyHistory(item.text)}
                  />
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <footer className="yt-desktop__footer">
        <span>{snapshot.hostName}</span>
        <button type="button" className="yt-desktop__quit" onClick={handleRefreshNet}>
          刷新网络
        </button>
      </footer>

      <Toast toast={toast} />
    </div>
  );
};
