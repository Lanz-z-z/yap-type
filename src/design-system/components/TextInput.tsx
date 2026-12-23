import React from "react";
import { Icon } from "../icons/Icon";

export interface TextInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  active?: boolean;
}

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(
  ({ value, onChange, onClear, active = false, className = "", ...rest }, ref) => {
    return (
      <div
        className={[
          "yt-input-shell",
          active ? "yt-input-shell--active" : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <input
          ref={ref}
          className="yt-input-field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        />
        {value.length > 0 && (
          <button
            type="button"
            className="yt-input-clear"
            aria-label="清空"
            onClick={() => {
              onChange("");
              onClear?.();
            }}
          >
            <Icon name="clear" size={20} />
          </button>
        )}
      </div>
    );
  }
);
TextInput.displayName = "TextInput";

export interface TextAreaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  active?: boolean;
}

export const TextArea = React.forwardRef<HTMLTextAreaElement, TextAreaProps>(
  ({ value, onChange, onClear, active = false, className = "", ...rest }, ref) => {
    return (
      <div
        className={[
          "yt-input-shell",
          "yt-textarea-shell",
          active ? "yt-input-shell--active" : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <textarea
          ref={ref}
          className="yt-input-field yt-textarea-field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        />
        {value.length > 0 && (
          <button
            type="button"
            className="yt-input-clear"
            aria-label="清空输入"
            onClick={() => {
              onChange("");
              onClear?.();
            }}
          >
            <Icon name="clear" size={22} />
          </button>
        )}
      </div>
    );
  }
);
TextArea.displayName = "TextArea";
