import React from "react";
import { Icon } from "../icons/Icon";
import { IconButton } from "./IconButton";

export interface VoiceBarProps {
  active: boolean;
  hint?: string;
  onMicClick: () => void;
  onStopClick: () => void;
  className?: string;
}

export const VoiceBar: React.FC<VoiceBarProps> = ({
  active,
  hint,
  onMicClick,
  onStopClick,
  className = "",
}) => {
  return (
    <div className={`yt-voice-bar ${className}`.trim()}>
      <IconButton
        icon="mic"
        label="唤起语音输入"
        variant="lime"
        onClick={onMicClick}
      />
      <div className="yt-voice-bar__center">
        <Icon name="waveform" size={120} animated={active} />
        {hint && <span className="yt-voice-bar__hint">{hint}</span>}
      </div>
      <IconButton
        icon="stop"
        label="退出连续口述"
        variant="dark"
        iconSize={16}
        onClick={onStopClick}
      />
    </div>
  );
};
