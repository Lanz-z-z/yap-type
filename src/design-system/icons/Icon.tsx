import React from "react";

export type IconName =
  | "brand-wave"
  | "waveform"
  | "enter"
  | "send"
  | "undo"
  | "connect"
  | "disconnect"
  | "mic"
  | "stop"
  | "refresh"
  | "settings"
  | "copy"
  | "close"
  | "clear"
  | "check"
  | "sync-success"
  | "history"
  | "qrcode"
  | "warning"
  | "status-connected"
  | "status-connecting"
  | "status-disconnected";

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
  animated?: boolean;
}

const WAVEFORM_BARS = [
  { x: 2, y: 15.0, h: 6 },
  { x: 10, y: 14.0, h: 8 },
  { x: 18, y: 12.5, h: 11 },
  { x: 26, y: 10.0, h: 16 },
  { x: 34, y: 6.5, h: 23 },
  { x: 42, y: 13.0, h: 10 },
  { x: 50, y: 11.0, h: 14 },
  { x: 58, y: 8.0, h: 20 },
  { x: 66, y: 1.0, h: 34 },
  { x: 74, y: 8.0, h: 20 },
  { x: 82, y: 11.0, h: 14 },
  { x: 90, y: 13.5, h: 9 },
  { x: 98, y: 7.0, h: 22 },
  { x: 106, y: 10.0, h: 16 },
  { x: 114, y: 13.0, h: 10 },
  { x: 122, y: 14.5, h: 7 },
  { x: 130, y: 15.0, h: 6 },
];

export const Icon: React.FC<IconProps> = ({
  name,
  size = 20,
  animated = false,
  className = "",
  ...rest
}) => {
  if (name === "brand-wave") {
    const height = Math.round((size * 16) / 25);
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={height}
        viewBox="0 0 25 16"
        fill="none"
        className={className}
        aria-hidden="true"
        {...rest}
      >
        <rect x="1" y="5.5" width="3.5" height="5" rx="1.75" fill="currentColor" />
        <rect x="6" y="3.5" width="3.5" height="9" rx="1.75" fill="currentColor" />
        <rect x="11" y="0.5" width="3.5" height="15" rx="1.75" fill="currentColor" />
        <rect x="16" y="3.5" width="3.5" height="9" rx="1.75" fill="currentColor" />
        <rect x="21" y="5.5" width="3.5" height="5" rx="1.75" fill="currentColor" />
      </svg>
    );
  }

  if (name === "waveform") {
    const height = Math.round((size * 36) / 136);
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={height}
        viewBox="0 0 136 36"
        fill="none"
        className={`${animated ? "yt-wave-animated" : ""} ${className}`.trim()}
        aria-hidden="true"
        {...rest}
      >
        {WAVEFORM_BARS.map((bar, index) => (
          <rect
            key={bar.x}
            x={bar.x}
            y={bar.y}
            width="4"
            height={bar.h}
            rx="2"
            fill="currentColor"
            style={
              animated
                ? { animationDelay: `${(index % 6) * 0.11}s` }
                : undefined
            }
          />
        ))}
      </svg>
    );
  }

  const common = {
    xmlns: "http://www.w3.org/2000/svg",
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...rest,
  };

  switch (name) {
    case "enter":
      return (
        <svg {...common} className={className}>
          <path d="M21 6v4a4 4 0 0 1-4 4H3m4-4-4 4 4 4" />
        </svg>
      );
    case "send":
      return (
        <svg {...common} className={className}>
          <path d="M12 20V4m-7 7 7-7 7 7" />
        </svg>
      );
    case "undo":
      return (
        <svg {...common} className={className}>
          <path d="M8 3 4 7l4 4M4 7h10a6.5 6.5 0 0 1 0 13H8" />
        </svg>
      );
    case "connect":
      return (
        <svg {...common} className={className}>
          <g transform="rotate(-38 12 12)">
            <path d="M9 7.8H5.8a4.2 4.2 0 0 0 0 8.4H9M15 7.8h3.2a4.2 4.2 0 0 1 0 8.4H15M9.6 12h4.8" />
          </g>
        </svg>
      );
    case "disconnect":
      return (
        <svg {...common} className={className}>
          <g transform="rotate(-38 12 12)">
            <path d="M9 7.8H5.8a4.2 4.2 0 0 0 0 8.4H9M15 7.8h3.2a4.2 4.2 0 0 1 0 8.4H15M12 5v4m0 6v4" />
          </g>
        </svg>
      );
    case "mic":
      return (
        <svg {...common} className={className}>
          <rect x="8" y="2" width="8" height="12" rx="4" />
          <path d="M4.5 11a7.5 7.5 0 0 0 15 0M12 18.5V22m-3.5 0h7" />
        </svg>
      );
    case "stop":
      return (
        <svg {...common} className={className}>
          <rect x="4" y="4" width="16" height="16" rx="2" stroke="none" fill="currentColor" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common} className={className}>
          <path d="M3 9a9.5 9.5 0 0 1 18-1m0-4v5h-5M21 15a9.5 9.5 0 0 1-18 1m0 4v-5h5" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common} className={className}>
          <path d="M20.07,9.84 22.44,10.16 22.44,13.84 20.07,14.16 19.48,15.10 19.23,16.17 20.68,18.08 18.08,20.68 16.18,19.23 15.10,19.48 14.16,20.07 13.84,22.44 10.16,22.44 9.84,20.07 8.90,19.48 7.83,19.23 5.92,20.68 3.32,18.08 4.77,16.17 4.52,15.10 3.93,14.16 1.56,13.84 1.56,10.16 3.93,9.84 4.52,8.90 4.77,7.82 3.32,5.92 5.92,3.32 7.82,4.77 8.90,4.52 9.84,3.93 10.16,1.56 13.84,1.56 14.16,3.93 15.10,4.52 16.18,4.77 18.08,3.32 20.68,5.92 19.23,7.82 19.48,8.90Z" />
          <circle cx="12" cy="12" r="3.55" />
        </svg>
      );
    case "copy":
      return (
        <svg {...common} className={className}>
          <rect x="2" y="7" width="15" height="15" rx="2.7" />
          <path d="M7 7V4.7A2.7 2.7 0 0 1 9.7 2h9.6A2.7 2.7 0 0 1 22 4.7v9.6a2.7 2.7 0 0 1-2.7 2.7H17" />
        </svg>
      );
    case "close":
      return (
        <svg {...common} className={className}>
          <path d="M5 5l14 14M19 5 5 19" />
        </svg>
      );
    case "clear":
      return (
        <svg {...common} className={className}>
          <circle cx="12" cy="12" r="11" stroke="none" fill="#999999" />
          <path stroke="white" d="M8 8l8 8m0-8-8 8" />
        </svg>
      );
    case "check":
      return (
        <svg {...common} className={className}>
          <path d="M5 12l5 5 9-9" />
        </svg>
      );
    case "sync-success":
      return (
        <svg {...common} className={className}>
          <circle cx="12" cy="12" r="11" stroke="none" fill="#C3F45C" />
          <path stroke="#17181C" d="M7 12l3.5 3.5L17 9" />
        </svg>
      );
    case "history":
      return (
        <svg {...common} className={className}>
          <path d="M3 5v5h5M3 10a9 9 0 1 1 .8 6M12 7v5l3.5 2" />
        </svg>
      );
    case "qrcode":
      return (
        <svg {...common} className={className}>
          <rect x="3" y="3" width="6" height="6" rx="1" />
          <rect x="15" y="3" width="6" height="6" rx="1" />
          <rect x="3" y="15" width="6" height="6" rx="1" />
          <path d="M15 21v-6h3m3 0h0m0 4v2h-2" />
        </svg>
      );
    case "warning":
      return (
        <svg {...common} className={className}>
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 7.5v5M12 16.5h0" />
        </svg>
      );
    case "status-connected":
      return (
        <svg {...common} className={className}>
          <circle cx="12" cy="12" r="7" stroke="none" fill="#008519" />
        </svg>
      );
    case "status-connecting":
      return (
        <svg
          {...common}
          className={`${animated ? "yt-spin" : ""} ${className}`.trim()}
        >
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => (
            <circle
              key={deg}
              cx="12"
              cy="3"
              r="2.25"
              transform={`rotate(${deg} 12 12)`}
              stroke="none"
              fill="#737373"
              opacity={1 - idx * 0.075}
            />
          ))}
        </svg>
      );
    case "status-disconnected":
      return (
        <svg {...common} className={className}>
          <circle cx="12" cy="12" r="7" stroke="none" fill="#909090" />
        </svg>
      );
  }
};
