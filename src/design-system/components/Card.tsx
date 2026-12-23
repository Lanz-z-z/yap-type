import React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: number | string;
}

export const Card: React.FC<CardProps> = ({
  padding = 20,
  className = "",
  style,
  children,
  ...rest
}) => {
  return (
    <div
      className={`yt-card ${className}`.trim()}
      style={{ padding, ...style }}
      {...rest}
    >
      {children}
    </div>
  );
};
