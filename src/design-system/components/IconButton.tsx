import React from "react";
import { Icon, IconName } from "../icons/Icon";

export type IconButtonVariant = "lime" | "dark" | "surface" | "soft";
export type IconButtonSize = "md" | "sm";

export interface IconButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  iconSize?: number;
}

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  label,
  variant = "surface",
  size = "md",
  iconSize,
  className = "",
  ...rest
}) => {
  const resolvedIconSize = iconSize ?? (size === "md" ? 22 : 18);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={[
        "yt-icon-btn",
        `yt-icon-btn--${variant}`,
        `yt-icon-btn--${size}`,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      <Icon name={icon} size={resolvedIconSize} />
    </button>
  );
};
