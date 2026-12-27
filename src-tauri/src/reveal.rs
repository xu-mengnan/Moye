use crate::{files, Session};
use std::path::Path;
use tauri::State;

#[tauri::command]
pub async fn reveal_doc(session: State<'_, Session>, path: String) -> Result<(), String> {
    session.check(&path)?;
    let target = files::reveal_target(Path::new(&path))?;
    tauri::async_runtime::spawn_blocking(move || reveal(&target))
        .await
        .map_err(|_| "无法显示文档所在位置".to_owned())?
}

#[cfg(windows)]
fn reveal(target: &Path) -> Result<(), String> {
    use std::{os::windows::ffi::OsStrExt, ptr};
    use windows_sys::Win32::{
        System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::Shell::{SHOpenFolderAndSelectItems, SHParseDisplayName},
    };
    let name: Vec<u16> = target.as_os_str().encode_wide().chain(Some(0)).collect();
    // Use a separate apartment and an absolute item ID. There is no command
    // line to interpret characters such as commas or spaces in the filename.
    std::thread::spawn(move || {
        let mut id = ptr::null_mut();
        // SAFETY: name lives through the call and is NUL-terminated. The
        // shell owns the layout of the PIDL. Release it before leaving COM.
        unsafe {
            if CoInitializeEx(ptr::null(), COINIT_APARTMENTTHREADED as u32) < 0 {
                return Err("无法连接资源管理器".to_string());
            }
            let parsed = SHParseDisplayName(name.as_ptr(), ptr::null_mut(), &mut id, 0, ptr::null_mut());
            let shown = parsed >= 0 && !id.is_null()
                && SHOpenFolderAndSelectItems(id, 0, ptr::null(), 0) >= 0;
            CoTaskMemFree(id.cast());
            CoUninitialize();
            if shown {
                Ok(())
            } else {
                Err("无法定位文档，请检查文件是否已移动".to_string())
            }
        }
    })
    .join()
    .map_err(|_| "无法在资源管理器中显示文档".to_string())?
}

#[cfg(target_os = "macos")]
fn reveal(target: &Path) -> Result<(), String> {
    let result = std::process::Command::new("/usr/bin/open")
        .arg("-R")
        .arg(target)
        .status()
        .map_err(|e| format!("无法打开访达（{e}）"))?;
    if result.success() {
        Ok(())
    } else {
        Err("无法在访达中定位该文档".into())
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
fn reveal(target: &Path) -> Result<(), String> {
    let dir = target.parent().ok_or("找不到所在目录")?;
    open::that_detached(dir).map_err(|e| e.to_string())
}
