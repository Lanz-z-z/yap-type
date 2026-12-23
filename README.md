<p align="center">
  <img src="./docs/assets/github-banner.png" alt="YapType · 大声嘀嘀咕咕" width="640" />
</p>

<h1 align="center">大声嘀嘀咕咕 · YapType</h1>

<p align="center">
  <strong>局域网语音输入工具：手机扫码即用，借手机输入法语音说话，文字瞬间上屏到电脑光标处。</strong><br />
  Speak on your phone, type straight into your desktop cursor over LAN. No phone app required.
</p>

<p align="center">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-C3F45C?style=flat-square&labelColor=17181C" />
  <img alt="Platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-EFFAD7?style=flat-square&labelColor=17181C" />
  <img alt="Stack" src="https://img.shields.io/badge/stack-Tauri%20v2%20%2B%20React-FFFFFF?style=flat-square&labelColor=17181C" />
</p>

---

## 为什么做 YapType？

手机上的语音输入法（iOS 听写、微信输入法、豆包输入法、Gboard 等）已经把中文、中英混排和智能标点做到了极致，而在电脑上直接说话打字往往需要额外付费软件、安装虚拟声卡或忍受高延迟。

**大声嘀嘀咕咕（YapType）** 用最轻巧的方式打通手机与电脑：

- **手机零安装（PWA）**：相机扫一下电脑菜单栏二维码即可打开，iOS / Android 通吃，也可添加到主屏幕；核心操作区置顶并自适应虚拟键盘高度。
- **任意输入框瞬间上屏（双模式）**：
  - **模拟打字（默认推荐）**：直接注入原生 Unicode 键盘事件（macOS `CGEventKeyboardSetUnicodeString` / Windows `KEYEVENTF_UNICODE`），不碰剪贴板，在 Ghostty 等终端 TUI 中不会触发括号粘贴（Bracketed Paste）折叠，支持中英混排、Emoji 与多段换行（内部换行使用 `Shift+Enter`，不误提交）。
  - **剪贴板粘贴（兼容兜底）**：写入剪贴板 → 模拟 `Cmd+V` / `Ctrl+V` → 延迟安全还原原剪贴板，适合超长千字文本。
- **单手遥控与 AI 工具适配**：
  - 支持「仅上屏」「上屏并回车」「仅回车」「撤销电脑（`Cmd+Z` / `Ctrl+Z`）」以及可配置的 **AI 特殊发送 / 立即引导** 动作（内置 `Antigravity (agy) Alt+M`、`Claude Code Ctrl+Enter`、`Codex / Gemini CLI Tab`、`Cursor / Web AI Cmd/Ctrl+Enter`、`OpenCode / 通用 Esc→Enter` 等候选）。
  - 支持「停顿自动上屏 / 上屏并回车」连续口述模式，内置分级防误触（换行自动暂停、删字或移动光标改错时锁定不抢发、句末未完标点延长缓冲、触碰输入区冻结倒计时）。
- **纯局域网安全直连**：零云端中转、历史仅驻留内存（退出即清）；首次启动生成配对安全码（Pairing Token）并本地持久化，重启电脑免重扫，同时支持一键刷新安全码并实时踢掉旧设备；自动过滤 VPN / Docker 等虚拟网卡，支持关闭远程回车/撤销开关。

---

## 架构概览

```text
[手机浏览器 / PWA]  ──(局域网 WebSocket + Pairing Token)──▶  [YapType 桌面端 (Tauri v2 + Axum)]
   │ 借力手机语音输入法                                            │ 模拟 Unicode 打字（默认）/ 剪贴板兜底
   │ 仅上屏 / 上屏并回车 / AI 立即引导 / 停顿自动发                 ▼
                                                          [电脑当前光标所在的任意输入框]
```

## 青柠绿 UI 组件套件

桌面端菜单栏 Popover 与手机端 PWA 共用 `src/design-system/` 中的同一套青柠绿 Design System 组件库。开发模式下访问 `http://localhost:1420/?mode=kit` 可直接预览全量组件。

<p align="center">
  <img src="./docs/assets/ui-kit-preview.png" alt="YapType 青柠绿 UI Kit" width="560" />
</p>

---

## 快速上手

### 1. macOS 权限说明

首次在 macOS 上使用时，需要在 **系统设置 → 隐私与安全性 → 辅助功能** 中勾选 **YapType**（用于模拟粘贴、回车与撤销）。若未授权，应用顶部会提供一键跳转引导。

### 2. 本地开发

环境要求：Node.js 20+、`pnpm`、Rust 1.77+。

```bash
# 安装前端依赖
pnpm install

# 先构建一次手机端静态包（内嵌进局域网服务）
pnpm build

# 启动桌面应用开发模式
pnpm tauri dev
```

浏览器预览各端界面（无需启动桌面也可单独调试 UI）：
- 组件库总览：`http://localhost:1420/?mode=kit`
- 桌面 Popover 预览：`http://localhost:1420/?mode=desktop`
- 手机页面预览：`http://localhost:1420/?mode=mobile`

### 3. 打包发布

```bash
pnpm tauri build
```

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
