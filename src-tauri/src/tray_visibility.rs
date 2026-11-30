//! 判断托盘图标是不是被 Mac 的刘海挡住了。
//!
//! 菜单栏图标太多时，macOS 会把放不下的图标排到刘海后面，而且不画出来，用户点不到。
//! 这里只看位置（不看窗口是否在屏幕上），所以全屏播放视频、自动隐藏菜单栏时不会误判。
//! Windows 的图标即使被收起来，也能点「^」找到，所以不算被挡。

use tauri::AppHandle;

/// 图标左边缘 x、图标所在屏幕的左边缘，以及刘海右边缘（没有刘海的屏幕为 None）
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn is_hidden(icon_x: f64, screen_x: f64, notch_right: Option<f64>) -> bool {
    match notch_right {
        Some(edge) => icon_x < edge,
        // 没有刘海：放不下的图标会被排到屏幕最左边
        None => icon_x <= screen_x,
    }
}

#[cfg(target_os = "macos")]
pub fn hidden(app: &AppHandle) -> bool {
    use objc2::MainThreadMarker;
    let Some(tray) = app.tray_by_id("main-tray") else { return true };
    tray.with_inner_tray_icon(|inner| {
        let mtm = MainThreadMarker::new()?;
        let window = inner.ns_status_item()?.button(mtm)?.window()?;
        let screen = window.screen()?;
        let right = screen.auxiliaryTopRightArea();
        let notch = (right.size.width > 0.0).then_some(right.origin.x);
        Some(is_hidden(window.frame().origin.x, screen.frame().origin.x, notch))
    })
    .ok()
    .flatten()
    // 查不到位置时按「被挡」处理：宁可多一个小圆点，也不能让用户叫不回桌宠
    .unwrap_or(true)
}

#[cfg(not(target_os = "macos"))]
pub fn hidden(_app: &AppHandle) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::is_hidden;

    #[test]
    fn notch_and_overflow() {
        // 实测：1470 宽的屏幕，刘海 646–825
        assert!(is_hidden(719.0, 0.0, Some(825.0)));
        assert!(is_hidden(823.0, 0.0, Some(825.0)));
        assert!(!is_hidden(861.0, 0.0, Some(825.0)));
        assert!(is_hidden(0.0, 0.0, None));
        assert!(!is_hidden(719.0, 0.0, None));
        // 左侧的副屏，坐标是负数
        assert!(!is_hidden(-300.0, -1920.0, None));
        assert!(is_hidden(-1920.0, -1920.0, None));
    }
}
