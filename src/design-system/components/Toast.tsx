import React from "react";
import { Icon } from "../icons/Icon";

export type ToastTone = "success" | "error" | "info";

export interface ToastMessage {
  id: number;
  text: string;
  tone?: ToastTone;
}

export interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  if (!toast) return null;
  const tone = toast.tone ?? "success";

  return (
    <div className="yt-toast-anchor" role="status" aria-live="polite">
      <div
        key={toast.id}
        className={`yt-toast ${tone === "error" ? "yt-toast--error" : ""}`.trim()}
      >
        {tone === "error" ? (
          <Icon name="warning" size={20} style={{ color: "#F87171" }} />
        ) : (
          <Icon name="sync-success" size={22} />
        )}
        <span>{toast.text}</span>
      </div>
    </div>
  );
};
