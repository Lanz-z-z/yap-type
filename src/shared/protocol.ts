export interface NetworkInterfaceInfo {
  name: string;
  ip: string;
  recommended: boolean;
}

export type InputMode = "type" | "paste";

export interface AppSettings {
  inputMode: InputMode;
  restoreClipboard: boolean;
  allowRemoteKeys: boolean;
}

export interface HistoryItem {
  id: number;
  text: string;
  pressedEnter: boolean;
  timestamp: string;
}

export interface DesktopSnapshot {
  hostName: string;
  port: number;
  selectedIp: string;
  interfaces: NetworkInterfaceInfo[];
  token: string;
  pairUrl: string;
  connectedClients: number;
  accessibilityGranted: boolean;
  settings: AppSettings;
  history: HistoryItem[];
}

export type ServerMessage =
  | { type: "pong" }
  | {
      type: "welcome";
      hostName: string;
      settings: AppSettings;
      accessibilityGranted: boolean;
      history: HistoryItem[];
    }
  | {
      type: "ack";
      id: string;
      ok: boolean;
      code?: string;
      message?: string;
      historyItem?: HistoryItem;
    }
  | {
      type: "revoked";
      message: string;
    };

export type SpecialAction =
  | "alt_m"
  | "ctrl_enter"
  | "tab"
  | "cmd_enter"
  | "esc_then_enter";

export type ClientMessage =
  | { type: "ping" }
  | { type: "type_text"; id: string; text: string; pressEnter: boolean }
  | { type: "press_enter"; id: string }
  | { type: "undo"; id: string }
  | { type: "special_send"; id: string; text?: string; action: SpecialAction };
