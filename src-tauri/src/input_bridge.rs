use arboard::Clipboard;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use std::sync::atomic::AtomicBool;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

static PASTE_SEQUENCE: AtomicU64 = AtomicU64::new(0);
#[cfg(target_os = "macos")]
static ACCESSIBILITY_PROMPTED: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InputMode {
    Type,
    Paste,
}

impl Default for InputMode {
    fn default() -> Self {
        InputMode::Type
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpecialAction {
    AltM,
    CtrlEnter,
    Tab,
    CmdEnter,
    EscThenEnter,
}

impl SpecialAction {
    pub fn label(&self) -> &'static str {
        match self {
            SpecialAction::AltM => "Alt+M 立即引导",
            SpecialAction::CtrlEnter => "Ctrl+Enter 立即发送",
            SpecialAction::Tab => "Tab 加入队列",
            SpecialAction::CmdEnter => "Cmd/Ctrl+Enter 立即发送",
            SpecialAction::EscThenEnter => "Esc 打断并发送",
        }
    }
}

#[derive(Debug)]
pub enum InputError {
    NoAccessibility,
    Clipboard(String),
    KeySimulation(String),
}

impl InputError {
    pub fn code(&self) -> &'static str {
        match self {
            InputError::NoAccessibility => "NO_ACCESSIBILITY",
            InputError::Clipboard(_) => "CLIPBOARD_ERROR",
            InputError::KeySimulation(_) => "KEY_SIMULATION_ERROR",
        }
    }

    pub fn message(&self) -> String {
        match self {
            InputError::NoAccessibility => {
                "请在电脑端授予 YapType「辅助功能」权限后再试".into()
            }
            InputError::Clipboard(err) => format!("读取或写入剪贴板失败: {err}"),
            InputError::KeySimulation(err) => format!("模拟按键失败: {err}"),
        }
    }
}

pub fn is_accessibility_granted() -> bool {
    #[cfg(target_os = "macos")]
    {
        macos::is_accessibility_trusted()
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

pub fn open_accessibility_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        if macos::is_accessibility_trusted() {
            return Ok(());
        }
        // 首次点击仅触发系统原生弹窗（自动注册应用并自带「打开系统设置」按钮），避免同时弹出两个窗口；
        // 若用户之前拒绝/关闭后再次点击，系统可能抑制重复弹窗，改直接跳转「辅助功能」设置页兜底。
        if !ACCESSIBILITY_PROMPTED.swap(true, Ordering::SeqCst) {
            let _ = macos::prompt_accessibility_trust();
            return Ok(());
        }
        std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
            .spawn()
            .map_err(|e| format!("无法打开系统设置: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok(())
    }
}

pub fn copy_to_clipboard(text: &str) -> Result<(), String> {
    let mut clipboard = Clipboard::new().map_err(|e| e.to_string())?;
    clipboard
        .set_text(text.to_string())
        .map_err(|e| e.to_string())
}

pub async fn input_text(
    text: String,
    press_enter: bool,
    mode: InputMode,
    restore_clipboard: bool,
) -> Result<(), InputError> {
    match mode {
        InputMode::Type => type_text_unicode(text, press_enter).await,
        InputMode::Paste => paste_text(text, press_enter, restore_clipboard).await,
    }
}

pub async fn type_text_unicode(text: String, press_enter: bool) -> Result<(), InputError> {
    if !is_accessibility_granted() {
        return Err(InputError::NoAccessibility);
    }

    tokio::task::spawn_blocking(move || -> Result<(), InputError> {
        let has_newline = text.contains('\n');
        simulate_unicode_text(&text).map_err(InputError::KeySimulation)?;
        if press_enter {
            // 留足终端/AI CLI 渲染与 paste-burst 冷却时间，避免末尾回车被防粘贴机制吞掉
            let wait_ms = if has_newline { 160 } else { 80 };
            std::thread::sleep(Duration::from_millis(wait_ms));
            simulate_enter().map_err(InputError::KeySimulation)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| InputError::KeySimulation(e.to_string()))?
}

pub async fn paste_text(
    text: String,
    press_enter: bool,
    restore_clipboard: bool,
) -> Result<(), InputError> {
    if !is_accessibility_granted() {
        return Err(InputError::NoAccessibility);
    }

    let seq = PASTE_SEQUENCE.fetch_add(1, Ordering::SeqCst) + 1;

    let previous = tokio::task::spawn_blocking(move || -> Result<Option<String>, InputError> {
        let mut clipboard =
            Clipboard::new().map_err(|e| InputError::Clipboard(e.to_string()))?;
        let prev = if restore_clipboard {
            clipboard.get_text().ok()
        } else {
            None
        };

        clipboard
            .set_text(text)
            .map_err(|e| InputError::Clipboard(e.to_string()))?;

        // 给系统粘贴板同步留出极短缓冲，确保目标应用读到新内容
        std::thread::sleep(Duration::from_millis(25));
        simulate_paste().map_err(InputError::KeySimulation)?;

        if press_enter {
            std::thread::sleep(Duration::from_millis(45));
            simulate_enter().map_err(InputError::KeySimulation)?;
        }

        Ok(prev)
    })
    .await
    .map_err(|e| InputError::KeySimulation(e.to_string()))??;

    if restore_clipboard {
        if let Some(prev_text) = previous {
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(260)).await;
                if PASTE_SEQUENCE.load(Ordering::SeqCst) == seq {
                    let _ = tokio::task::spawn_blocking(move || {
                        if let Ok(mut cb) = Clipboard::new() {
                            let _ = cb.set_text(prev_text);
                        }
                    })
                    .await;
                }
            });
        }
    }

    Ok(())
}

pub async fn send_enter() -> Result<(), InputError> {
    if !is_accessibility_granted() {
        return Err(InputError::NoAccessibility);
    }
    tokio::task::spawn_blocking(simulate_enter)
        .await
        .map_err(|e| InputError::KeySimulation(e.to_string()))?
        .map_err(InputError::KeySimulation)
}

pub async fn send_undo() -> Result<(), InputError> {
    if !is_accessibility_granted() {
        return Err(InputError::NoAccessibility);
    }
    tokio::task::spawn_blocking(simulate_undo)
        .await
        .map_err(|e| InputError::KeySimulation(e.to_string()))?
        .map_err(InputError::KeySimulation)
}

pub async fn send_special_action(
    text: Option<String>,
    action: SpecialAction,
    mode: InputMode,
    restore_clipboard: bool,
) -> Result<(), InputError> {
    if !is_accessibility_granted() {
        return Err(InputError::NoAccessibility);
    }

    let trimmed = text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());

    if action == SpecialAction::EscThenEnter {
        tokio::task::spawn_blocking(simulate_escape)
            .await
            .map_err(|e| InputError::KeySimulation(e.to_string()))?
            .map_err(InputError::KeySimulation)?;

        if let Some(content) = trimmed {
            tokio::time::sleep(Duration::from_millis(120)).await;
            input_text(content, true, mode, restore_clipboard).await?;
        }
        return Ok(());
    }

    if let Some(content) = trimmed {
        let has_newline = content.contains('\n');
        input_text(content, false, mode, restore_clipboard).await?;
        tokio::time::sleep(Duration::from_millis(if has_newline { 160 } else { 120 })).await;
    }

    tokio::task::spawn_blocking(move || match action {
        SpecialAction::AltM => simulate_alt_m(),
        SpecialAction::CtrlEnter => simulate_ctrl_enter(),
        SpecialAction::Tab => simulate_tab(),
        SpecialAction::CmdEnter => simulate_cmd_enter(),
        SpecialAction::EscThenEnter => Ok(()),
    })
    .await
    .map_err(|e| InputError::KeySimulation(e.to_string()))?
    .map_err(InputError::KeySimulation)
}

fn simulate_unicode_text(text: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::type_unicode_text(text)
    }
    #[cfg(target_os = "windows")]
    {
        windows::type_unicode_text(text)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = text;
        Err("当前操作系统暂未实现 Unicode 键盘输入".into())
    }
}

fn simulate_paste() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_V, macos::FLAG_COMMAND)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_combo(windows::VK_CONTROL, windows::VK_V)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_enter() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_RETURN, 0)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_single(windows::VK_RETURN)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_undo() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_Z, macos::FLAG_COMMAND)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_combo(windows::VK_CONTROL, windows::VK_Z)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_alt_m() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_M, macos::FLAG_ALTERNATE)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_combo(windows::VK_MENU, windows::VK_M)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_escape() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_ESCAPE, 0)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_single(windows::VK_ESCAPE)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_tab() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_TAB, 0)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_single(windows::VK_TAB)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_ctrl_enter() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_RETURN, macos::FLAG_CONTROL)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_combo(windows::VK_CONTROL, windows::VK_RETURN)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

fn simulate_cmd_enter() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        macos::send_key(macos::KEY_RETURN, macos::FLAG_COMMAND)
    }
    #[cfg(target_os = "windows")]
    {
        windows::send_combo(windows::VK_CONTROL, windows::VK_RETURN)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("当前操作系统暂未实现系统按键模拟".into())
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::ffi::c_void;
    use std::ptr;
    use std::time::Duration;

    pub const KEY_V: u16 = 0x09;
    pub const KEY_Z: u16 = 0x06;
    pub const KEY_RETURN: u16 = 0x24;
    pub const KEY_M: u16 = 0x2E;
    pub const KEY_TAB: u16 = 0x30;
    pub const KEY_ESCAPE: u16 = 0x35;
    pub const FLAG_SHIFT: u64 = 0x0002_0000;
    pub const FLAG_CONTROL: u64 = 0x0004_0000;
    pub const FLAG_ALTERNATE: u64 = 0x0008_0000;
    pub const FLAG_COMMAND: u64 = 0x0010_0000;
    const K_CG_HID_EVENT_TAP: u32 = 0;
    const K_CG_EVENT_SOURCE_STATE_PRIVATE: i32 = -1;
    // CGEventKeyboardSetUnicodeString 单次事件硬上限 20 个 UTF-16 码元，取 16 留足安全余量
    const MAX_UTF16_CHUNK: usize = 16;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        static kAXTrustedCheckOptionPrompt: *const c_void;
        fn AXIsProcessTrusted() -> bool;
        fn AXIsProcessTrustedWithOptions(options: *const c_void) -> bool;
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceCreate(state_id: i32) -> *mut c_void;
        fn CGEventCreateKeyboardEvent(
            source: *const c_void,
            virtual_key: u16,
            key_down: bool,
        ) -> *mut c_void;
        fn CGEventSetFlags(event: *mut c_void, flags: u64);
        fn CGEventKeyboardSetUnicodeString(
            event: *mut c_void,
            string_length: usize,
            unicode_string: *const u16,
        );
        fn CGEventPost(tap: u32, event: *mut c_void);
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFBooleanTrue: *const c_void;
        static kCFTypeDictionaryKeyCallBacks: u8;
        static kCFTypeDictionaryValueCallBacks: u8;
        fn CFDictionaryCreate(
            allocator: *const c_void,
            keys: *const *const c_void,
            values: *const *const c_void,
            num_values: isize,
            key_callbacks: *const c_void,
            value_callbacks: *const c_void,
        ) -> *const c_void;
        fn CFRelease(cf: *const c_void);
    }

    pub fn is_accessibility_trusted() -> bool {
        unsafe { AXIsProcessTrusted() }
    }

    pub fn prompt_accessibility_trust() -> bool {
        unsafe {
            let keys = [kAXTrustedCheckOptionPrompt];
            let values = [kCFBooleanTrue];
            let options = CFDictionaryCreate(
                ptr::null(),
                keys.as_ptr(),
                values.as_ptr(),
                1,
                &kCFTypeDictionaryKeyCallBacks as *const u8 as *const c_void,
                &kCFTypeDictionaryValueCallBacks as *const u8 as *const c_void,
            );
            if options.is_null() {
                return AXIsProcessTrusted();
            }
            let trusted = AXIsProcessTrustedWithOptions(options);
            CFRelease(options);
            trusted
        }
    }

    pub fn send_key(keycode: u16, flags: u64) -> Result<(), String> {
        unsafe {
            let source = CGEventSourceCreate(K_CG_EVENT_SOURCE_STATE_PRIVATE);
            let src_ptr = if source.is_null() {
                ptr::null()
            } else {
                source as *const c_void
            };

            let down = CGEventCreateKeyboardEvent(src_ptr, keycode, true);
            if down.is_null() {
                if !source.is_null() {
                    CFRelease(source);
                }
                return Err("创建按下事件失败".into());
            }
            // 始终显式设置 flags（含 0），避免继承前序 Shift/Option 等修饰键残留
            CGEventSetFlags(down, flags);
            CGEventPost(K_CG_HID_EVENT_TAP, down);
            CFRelease(down);

            std::thread::sleep(Duration::from_millis(10));

            let up = CGEventCreateKeyboardEvent(src_ptr, keycode, false);
            if up.is_null() {
                if !source.is_null() {
                    CFRelease(source);
                }
                return Err("创建抬起事件失败".into());
            }
            CGEventSetFlags(up, flags);
            CGEventPost(K_CG_HID_EVENT_TAP, up);
            CFRelease(up);

            if !source.is_null() {
                CFRelease(source);
            }
        }
        Ok(())
    }

    fn send_utf16_chunk(units: &[u16]) -> Result<(), String> {
        if units.is_empty() {
            return Ok(());
        }
        unsafe {
            let source = CGEventSourceCreate(K_CG_EVENT_SOURCE_STATE_PRIVATE);
            let src_ptr = if source.is_null() {
                ptr::null()
            } else {
                source as *const c_void
            };

            let down = CGEventCreateKeyboardEvent(src_ptr, 0, true);
            if down.is_null() {
                if !source.is_null() {
                    CFRelease(source);
                }
                return Err("创建 Unicode 按下事件失败".into());
            }
            CGEventSetFlags(down, 0);
            CGEventKeyboardSetUnicodeString(down, units.len(), units.as_ptr());
            CGEventPost(K_CG_HID_EVENT_TAP, down);
            CFRelease(down);

            let up = CGEventCreateKeyboardEvent(src_ptr, 0, false);
            if up.is_null() {
                if !source.is_null() {
                    CFRelease(source);
                }
                return Err("创建 Unicode 抬起事件失败".into());
            }
            CGEventSetFlags(up, 0);
            CGEventKeyboardSetUnicodeString(up, units.len(), units.as_ptr());
            CGEventPost(K_CG_HID_EVENT_TAP, up);
            CFRelease(up);

            if !source.is_null() {
                CFRelease(source);
            }
        }
        Ok(())
    }

    pub fn type_unicode_text(text: &str) -> Result<(), String> {
        let normalized = text.replace("\r\n", "\n");
        let mut chunk: Vec<u16> = Vec::with_capacity(MAX_UTF16_CHUNK);
        let mut encode_buf = [0u16; 2];

        for ch in normalized.chars() {
            if ch == '\n' {
                if !chunk.is_empty() {
                    send_utf16_chunk(&chunk)?;
                    chunk.clear();
                    std::thread::sleep(Duration::from_millis(12));
                }
                // 文本内换行使用 Shift+Return，避免在终端 AI / 聊天框中被当成直接提交
                send_key(KEY_RETURN, FLAG_SHIFT)?;
                std::thread::sleep(Duration::from_millis(22));
                continue;
            }

            let encoded = ch.encode_utf16(&mut encode_buf);
            if chunk.len() + encoded.len() > MAX_UTF16_CHUNK {
                send_utf16_chunk(&chunk)?;
                chunk.clear();
                std::thread::sleep(Duration::from_millis(10));
            }
            chunk.extend_from_slice(encoded);
        }

        if !chunk.is_empty() {
            send_utf16_chunk(&chunk)?;
        }

        Ok(())
    }
}

#[cfg(target_os = "windows")]
mod windows {
    use std::mem::size_of;
    use std::time::Duration;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
    };

    pub const VK_TAB: u16 = 0x09;
    pub const VK_SHIFT: u16 = 0x10;
    pub const VK_CONTROL: u16 = 0x11;
    pub const VK_MENU: u16 = 0x12;
    pub const VK_ESCAPE: u16 = 0x1B;
    pub const VK_RETURN: u16 = 0x0D;
    pub const VK_M: u16 = 0x4D;
    pub const VK_V: u16 = 0x56;
    pub const VK_Z: u16 = 0x5A;

    fn make_key(vk: u16, key_up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if key_up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    fn make_unicode(unit: u16, key_up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: 0,
                    wScan: unit,
                    dwFlags: KEYEVENTF_UNICODE | if key_up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    pub fn send_single(vk: u16) -> Result<(), String> {
        let inputs = [make_key(vk, false), make_key(vk, true)];
        let sent =
            unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), size_of::<INPUT>() as i32) };
        if sent == inputs.len() as u32 {
            Ok(())
        } else {
            Err("Windows SendInput 执行未完整".into())
        }
    }

    pub fn send_combo(modifier: u16, key: u16) -> Result<(), String> {
        let inputs = [
            make_key(modifier, false),
            make_key(key, false),
            make_key(key, true),
            make_key(modifier, true),
        ];
        let sent =
            unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), size_of::<INPUT>() as i32) };
        if sent == inputs.len() as u32 {
            Ok(())
        } else {
            Err("Windows SendInput 组合键执行未完整".into())
        }
    }

    pub fn type_unicode_text(text: &str) -> Result<(), String> {
        let normalized = text.replace("\r\n", "\n");
        let mut batch: Vec<INPUT> = Vec::with_capacity(32);

        for ch in normalized.chars() {
            if ch == '\n' {
                if !batch.is_empty() {
                    let sent = unsafe {
                        SendInput(batch.len() as u32, batch.as_ptr(), size_of::<INPUT>() as i32)
                    };
                    if sent != batch.len() as u32 {
                        return Err("Windows Unicode SendInput 执行未完整".into());
                    }
                    batch.clear();
                    std::thread::sleep(Duration::from_millis(8));
                }
                // 文本内换行使用 Shift+Return，避免在聊天框/AI 输入框中提前提交
                send_combo(VK_SHIFT, VK_RETURN)?;
                std::thread::sleep(Duration::from_millis(20));
                continue;
            }

            let mut buf = [0u16; 2];
            for &unit in ch.encode_utf16(&mut buf).iter() {
                batch.push(make_unicode(unit, false));
                batch.push(make_unicode(unit, true));
            }
            if batch.len() >= 32 {
                let sent = unsafe {
                    SendInput(batch.len() as u32, batch.as_ptr(), size_of::<INPUT>() as i32)
                };
                if sent != batch.len() as u32 {
                    return Err("Windows Unicode SendInput 执行未完整".into());
                }
                batch.clear();
                std::thread::sleep(Duration::from_millis(8));
            }
        }

        if !batch.is_empty() {
            let sent = unsafe {
                SendInput(batch.len() as u32, batch.as_ptr(), size_of::<INPUT>() as i32)
            };
            if sent != batch.len() as u32 {
                return Err("Windows Unicode SendInput 执行未完整".into());
            }
        }

        Ok(())
    }
}
