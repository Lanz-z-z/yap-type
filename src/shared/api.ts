import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { AppSettings, DesktopSnapshot } from "./protocol";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

const MOCK_SNAPSHOT: DesktopSnapshot = {
  hostName: "MacBook-Pro",
  port: 17890,
  selectedIp: "192.168.1.8",
  interfaces: [
    { name: "en0", ip: "192.168.1.8", recommended: true },
    { name: "en5", ip: "10.0.0.12", recommended: false },
  ],
  token: "DEMO8X4K2P9Q7M3N",
  pairUrl: "http://192.168.1.8:17890/?token=DEMO8X4K2P9Q7M3N",
  connectedClients: 1,
  accessibilityGranted: true,
  settings: {
    inputMode: "type",
    restoreClipboard: true,
    allowRemoteKeys: true,
  },
  history: [
    {
      id: 2,
      text: "帮我把登录页的报错文案改得更友好一点，顺便检查下超时的兜底逻辑",
      pressedEnter: true,
      timestamp: "18:20:14",
    },
    {
      id: 1,
      text: "把刚才那个方案整理成三点发给我",
      pressedEnter: false,
      timestamp: "18:18:02",
    },
  ],
};

export const desktopApi = {
  async getSnapshot(): Promise<DesktopSnapshot> {
    if (!isTauriRuntime()) return structuredClone(MOCK_SNAPSHOT);
    return invoke<DesktopSnapshot>("get_desktop_snapshot");
  },

  async rotateToken(): Promise<DesktopSnapshot> {
    if (!isTauriRuntime()) {
      const token = Math.random().toString(36).slice(2, 14).toUpperCase();
      MOCK_SNAPSHOT.token = token;
      MOCK_SNAPSHOT.pairUrl = `http://${MOCK_SNAPSHOT.selectedIp}:${MOCK_SNAPSHOT.port}/?token=${token}`;
      return structuredClone(MOCK_SNAPSHOT);
    }
    return invoke<DesktopSnapshot>("rotate_token");
  },

  async refreshInterfaces(): Promise<DesktopSnapshot> {
    if (!isTauriRuntime()) return structuredClone(MOCK_SNAPSHOT);
    return invoke<DesktopSnapshot>("refresh_interfaces");
  },

  async selectInterfaceIp(ip: string): Promise<DesktopSnapshot> {
    if (!isTauriRuntime()) {
      MOCK_SNAPSHOT.selectedIp = ip;
      MOCK_SNAPSHOT.pairUrl = `http://${ip}:${MOCK_SNAPSHOT.port}/?token=${MOCK_SNAPSHOT.token}`;
      return structuredClone(MOCK_SNAPSHOT);
    }
    return invoke<DesktopSnapshot>("select_interface_ip", { ip });
  },

  async updateSettings(settings: AppSettings): Promise<DesktopSnapshot> {
    if (!isTauriRuntime()) {
      MOCK_SNAPSHOT.settings = settings;
      return structuredClone(MOCK_SNAPSHOT);
    }
    return invoke<DesktopSnapshot>("update_settings", { settings });
  },

  async clearHistory(): Promise<DesktopSnapshot> {
    if (!isTauriRuntime()) {
      MOCK_SNAPSHOT.history = [];
      return structuredClone(MOCK_SNAPSHOT);
    }
    return invoke<DesktopSnapshot>("clear_history");
  },

  async copyText(text: string): Promise<void> {
    if (!isTauriRuntime()) {
      await navigator.clipboard?.writeText(text);
      return;
    }
    await invoke("copy_text", { text });
  },

  async openAccessibilitySettings(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("open_accessibility_settings");
  },

  async hidePopover(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("hide_popover");
  },

  async quitApp(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("quit_app");
  },

  async subscribeState(
    handler: (snapshot: DesktopSnapshot) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<DesktopSnapshot>("yaptype://state-changed", (event) => {
      handler(event.payload);
    });
  },
};
