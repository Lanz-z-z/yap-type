import React, { useEffect } from "react";
import { IconButton } from "./IconButton";

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="yt-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="yt-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="yt-modal__header">
          <h2 className="yt-modal__title">{title}</h2>
          <IconButton
            icon="close"
            label="关闭"
            variant="surface"
            size="sm"
            onClick={onClose}
          />
        </div>
        <div className="yt-modal__body">{children}</div>
      </div>
    </div>
  );
};
