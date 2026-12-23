import React from "react";
import { Icon, IconName } from "../icons/Icon";

export type ConnectionState = "connected" | "connecting" | "disconnected" | "error";

export interface StatusBadgeProps {
  status: ConnectionState;
  label?: string;
  className?: string;
}

const DEFAULT_META: Record<
  ConnectionState,
  { icon: IconName; label: string; animated?: boolean }
> = {
  connected: { icon: "status-connected", label: "已连接" },
  connecting: { icon: "status-connecting", label: "连接中", animated: true },
  disconnected: { icon: "status-disconnected", label: "未连接" },
  error: { icon: "warning", label: "连接异常" },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  className = "",
}) => {
  const meta = DEFAULT_META[status];
  return (
    <span className={`yt-badge yt-badge--${status} ${className}`.trim()}>
      <Icon
        name={meta.icon}
        size={status === "error" ? 15 : 14}
        animated={meta.animated}
      />
      <span>{label ?? meta.label}</span>
    </span>
  );
};
