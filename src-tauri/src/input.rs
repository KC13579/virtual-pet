//! 检测「用户正在敲键盘 / 点鼠标」，供皮肤做键盘、鼠标发光之类的反应。
//!
//! 隐私说明：这里只判断「有没有按键被按下」，不读取是哪个键，更不会记录输入内容。
//! macOS 用的是系统空闲计时（和睡觉功能同一个接口），不需要「输入监控」权限；
//! Windows 用 GetAsyncKeyState 查询按键状态，同样不需要额外权限。
//! 只有当前皮肤声明了 inputReactions 时才会开启检测。

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub static ENABLED: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone, Copy, PartialEq, Default)]
pub struct InputActivity {
    pub keyboard: bool,
    pub mouse: bool,
}

/// 检测间隔
const POLL_MS: u64 = 50;

#[cfg(target_os = "macos")]
fn sample() -> InputActivity {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
    }
    // kCGEventSourceStateHIDSystemState = 1
    let since = |t: u32| unsafe { CGEventSourceSecondsSinceLastEventType(1, t) };
    // 刚刚（两次检测之间）发生过就算「正在按」
    let recent = |t: u32| since(t) < (POLL_MS as f64 / 1000.0) * 2.5;
    // 10 = KeyDown, 12 = FlagsChanged（单独按 Shift / Cmd 等）
    let keyboard = recent(10) || recent(12);
    // 1 = LeftMouseDown, 3 = RightMouseDown, 25 = OtherMouseDown, 22 = ScrollWheel
    let mouse = recent(1) || recent(3) || recent(25) || recent(22);
    InputActivity { keyboard, mouse }
}

#[cfg(target_os = "windows")]
fn sample() -> InputActivity {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    // 最高位 = 现在按着；最低位 = 上次查询后按过（快速敲击也不会漏）
    let pressed = |vk: i32| unsafe { (GetAsyncKeyState(vk) as u16 & 0x8001) != 0 };
    let mouse_keys = [0x01, 0x02, 0x04, 0x05, 0x06]; // 左、右、中、侧键
    let mouse = mouse_keys.iter().any(|&vk| pressed(vk));
    let keyboard = (0x08..=0xFE).filter(|vk| !mouse_keys.contains(vk)).any(pressed);
    InputActivity { keyboard, mouse }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn sample() -> InputActivity {
    InputActivity::default()
}

/// 只在状态变化时通知前端，几乎不占 CPU
pub fn spawn(app: AppHandle) {
    thread::spawn(move || {
        let mut last = InputActivity::default();
        loop {
            if !ENABLED.load(Ordering::Relaxed) {
                if last != InputActivity::default() {
                    last = InputActivity::default();
                    let _ = app.emit_to("main", "input-activity", last);
                }
                thread::sleep(Duration::from_millis(500));
                continue;
            }
            let now = sample();
            if now != last {
                let _ = app.emit_to("main", "input-activity", now);
                last = now;
            }
            thread::sleep(Duration::from_millis(POLL_MS));
        }
    });
}
