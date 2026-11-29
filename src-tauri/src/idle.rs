//! 读取系统空闲时间（距离上一次键盘/鼠标操作的秒数）。
//! 只读取一个时间戳，不监听任何按键内容，也不需要额外权限。

#[cfg(target_os = "macos")]
pub fn seconds() -> f64 {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
    }
    // kCGEventSourceStateHIDSystemState = 1, kCGAnyInputEventType = !0
    unsafe { CGEventSourceSecondsSinceLastEventType(1, u32::MAX) }
}

#[cfg(target_os = "windows")]
pub fn seconds() -> f64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    unsafe {
        if GetLastInputInfo(&mut info) != 0 {
            GetTickCount().wrapping_sub(info.dwTime) as f64 / 1000.0
        } else {
            0.0
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn seconds() -> f64 {
    0.0
}
