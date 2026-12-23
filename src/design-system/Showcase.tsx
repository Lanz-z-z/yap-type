import React, { useState } from "react";
import {
  Button,
  Card,
  Icon,
  IconButton,
  StatusBadge,
  Switch,
  TextInput,
  VoiceBar,
} from "./components";

export const Showcase: React.FC = () => {
  const [inputA, setInputA] = useState("");
  const [inputB, setInputB] = useState("你好，世界");
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [recording, setRecording] = useState(true);

  const swatches = [
    { hex: "#C3F45C", text: "#17181C" },
    { hex: "#EFFAD7", text: "#17181C" },
    { hex: "#17181C", text: "#FFFFFF" },
    { hex: "#E5E7EB", text: "#17181C" },
    { hex: "#FFFFFF", text: "#17181C" },
  ];

  return (
    <div
      style={{
        maxWidth: 720,
        margin: "0 auto",
        padding: "28px 20px 64px",
        display: "flex",
        flexDirection: "column",
        gap: 20,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon name="brand-wave" size={30} />
          <strong style={{ fontSize: 24, letterSpacing: "-0.02em" }}>YapType</strong>
        </div>
        <span style={{ fontSize: 16, fontWeight: 700 }}>青柠绿 / UI Kit</span>
      </div>

      <Card padding={24} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {swatches.map((s) => (
            <span
              key={s.hex}
              style={{
                background: s.hex,
                color: s.text,
                padding: "10px 18px",
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 700,
                boxShadow: "var(--yt-shadow-sm)",
              }}
            >
              {s.hex}
            </span>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <Button variant="primary" icon="enter">
            回车
          </Button>
          <Button variant="primary" icon="send">
            上屏
          </Button>
          <Button variant="primary" icon="enter" disabled>
            回车
          </Button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <Button variant="secondary" icon="undo">
            撤销
          </Button>
          <Button variant="soft" icon="connect">
            连接设备
          </Button>
          <Button variant="secondary" icon="disconnect">
            断开连接
          </Button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
          <IconButton icon="mic" label="麦克风" variant="lime" />
          <IconButton icon="stop" label="停止" variant="dark" iconSize={16} />
          <IconButton icon="refresh" label="刷新" variant="surface" />
          <IconButton icon="settings" label="设置" variant="surface" />
          <IconButton icon="copy" label="复制" variant="surface" />
          <IconButton icon="history" label="历史" variant="surface" />
          <IconButton icon="qrcode" label="二维码" variant="surface" />
          <IconButton icon="close" label="关闭" variant="surface" />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <TextInput value={inputA} onChange={setInputA} placeholder="请输入文字" />
          <TextInput value={inputB} onChange={setInputB} active />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <StatusBadge status="connected" />
          <StatusBadge status="connecting" />
          <StatusBadge status="disconnected" />
          <StatusBadge status="error" label="未授权限" />
          <Switch checked={checkedA} onChange={setCheckedA} ariaLabel="示例开" />
          <Switch checked={checkedB} onChange={setCheckedB} ariaLabel="示例关" />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <VoiceBar
              active={recording}
              hint={recording ? "停顿 1.5s 自动上屏" : "已暂停"}
              onMicClick={() => setRecording(true)}
              onStopClick={() => setRecording(false)}
            />
          </div>
          <div className="yt-toast" style={{ animation: "none" }}>
            <Icon name="sync-success" size={22} />
            <span>已同步到电脑</span>
          </div>
        </div>
      </Card>
    </div>
  );
};
