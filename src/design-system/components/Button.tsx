import React from "react";
import { Icon, IconName } from "../icons/Icon";

export type ButtonVariant = "primary" | "secondary" | "soft" | "dark" | "danger";
export type ButtonSize = "lg" | "md" | "sm";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconSize?: number;
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = "primary",
  size,
  icon,
  iconSize,
  fullWidth = false,
  className = "",
  children,
  ...rest
}) => {
  const resolvedSize: ButtonSize =
    size ?? (variant === "primary" ? "lg" : "md");
  const resolvedIconSize =
    iconSize ?? (resolvedSize === "lg" ? 20 : resolvedSize === "md" ? 18 : 16);

  return (
    <button
      type="button"
      className={[
        "yt-btn",
        `yt-btn--${variant}`,
        `yt-btn--${resolvedSize}`,
        fullWidth ? "yt-btn--full" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {icon && <Icon name={icon} size={resolvedIconSize} />}
      {children}
    </button>
  );
};
