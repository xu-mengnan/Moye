//! Only the folder picker can grant a new root. Its last selection can be
//! reopened by the native host, never supplied by a document or renderer.
//! General document IPC stays limited to explicitly opened documents.
use super::{files, persist_recents, Session, STATE_ERROR};
use serde::Serialize;
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const STALE: &str = "文件夹已关闭或切换，请重新打开";
const INVALID: &str = "无法打开此项，请刷新文件夹";
const EXISTS: &str = "已有同名文件或文件夹，请换一个名称";

#[derive(Default)]
pub struct Workspace(Mutex<(u64, Option<PathBuf>)>);

impl Workspace {
    fn select(&self, root: PathBuf) -> Result<u64, String> {
        let mut state = self.0.lock().map_err(|_| STATE_ERROR)?;
        state.0 += 1;
        state.1 = Some(root);
        Ok(state.0)
    }

    fn root(&self, id: u64) -> Result<PathBuf, String> {
        let state = self.0.lock().map_err(|_| STATE_ERROR)?;
        state
            .1
            .clone()
            .filter(|_| id == state.0)
            .ok_or_else(|| STALE.into())
    }

    fn close(&self, id: u64) -> Result<bool, String> {
        let mut state = self.0.lock().map_err(|_| STATE_ERROR)?;
        if id == state.0 {
            state.1 = None;
            return Ok(true);
        }
        Ok(false)
    }

    // Keep the same folder selected until the filesystem operation finishes.
    fn modify<T>(&self, id: u64, op: impl FnOnce(&Path) -> Result<T, String>) -> Result<T, String> {
        let state = self.0.lock().map_err(|_| STATE_ERROR)?;
        let root = state.1.as_deref().filter(|_| state.0 == id).ok_or(STALE)?;
        op(root)
    }
}

fn saved_workspace(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_local_data_dir().ok()?.join("workspace.json"))
}

fn save_selection(file: &Path, root: &Path) -> std::io::Result<()> {
    let parent = file.parent().ok_or(std::io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(parent)?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    temp.write_all(&serde_json::to_vec(root)?)?;
    temp.persist(file)?;
    Ok(())
}

fn read_selection(file: &Path) -> Result<Option<PathBuf>, String> {
    let bytes = match fs::read(file) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(INVALID.into()),
    };
    let root: PathBuf = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    // A replaced parent or a redirected root must not grant access to a new tree.
    if !root.is_absolute()
        || !root.is_dir()
        || fs::canonicalize(&root).map_err(|_| INVALID)? != root
        || linked(&fs::symlink_metadata(&root).map_err(|_| INVALID)?)
    {
        return Err(INVALID.into());
    }
    Ok(Some(root))
}

fn workspace_info(id: u64, root: &Path) -> Result<(u64, String, String), String> {
    let path = files::display_path(root)?;
    let name = root
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(&path)
        .to_owned();
    Ok((id, name, path))
}

#[tauri::command]
pub async fn restore_workspace(
    app: AppHandle,
    session: State<'_, Session>,
) -> Result<Option<(u64, String, String)>, String> {
    let Some(file) = saved_workspace(&app) else {
        return Ok(None);
    };
    let Some(root) = read_selection(&file).map_err(|_| "无法恢复上次的文件夹，请重新选择")?
    else {
        return Ok(None);
    };
    let mut state = session.workspace.0.lock().map_err(|_| STATE_ERROR)?;
    // A picker or close operation during startup always wins.
    if state.0 != 0 {
        return Ok(None);
    }
    let info = workspace_info(1, &root)?;
    *state = (1, Some(root));
    Ok(Some(info))
}

#[derive(Serialize, Debug)]
pub struct Entry {
    name: String,
    directory: bool,
}

fn visible(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains(['/', '\\', ':'])
        && !name.chars().any(char::is_control)
}

fn linked(info: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // DIRECTORY junctions and other reparse points are not regular folders.
        if info.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    info.is_symlink()
}

fn resolve(root: &Path, relative: &str, directory: bool) -> Result<PathBuf, String> {
    let mut path = root.to_owned();
    if linked(&fs::symlink_metadata(root).map_err(|_| INVALID)?) {
        return Err(INVALID.into());
    }
    if !relative.is_empty() {
        for name in relative.split('/') {
            if !visible(name) {
                return Err(INVALID.into());
            }
            path.push(name);
            if linked(&fs::symlink_metadata(&path).map_err(|_| INVALID)?) {
                return Err(INVALID.into());
            }
        }
    }
    let path = fs::canonicalize(path).map_err(|_| INVALID)?;
    if !path.starts_with(root)
        || (directory && !path.is_dir())
        || (!directory && (!files::allowed(&path) || !path.is_file()))
    {
        return Err(INVALID.into());
    }
    Ok(path)
}

fn list(root: &Path, relative: &str) -> Result<Vec<Entry>, String> {
    let dir = resolve(root, relative, true)?;
    let items = fs::read_dir(dir).map_err(|_| "无法读取该文件夹，请检查访问权限")?;
    let mut result = Vec::new();
    for item in items.flatten() {
        let Ok(name) = item.file_name().into_string() else {
            continue;
        };
        if !visible(&name) {
            continue;
        }
        let Ok(info) = item.metadata() else { continue };
        if linked(&info) {
            continue;
        }
        let directory = info.is_dir();
        if directory || (info.is_file() && files::allowed(&item.path())) {
            result.push(Entry { name, directory });
        }
    }
    Ok(result)
}

// The parent must exist and pass the same component checks as opening a file.
// Only the final component may be new. Reject Windows device names even on Mac
// so a portable folder can be opened on both systems.
fn destination(root: &Path, relative: &str, directory: bool) -> Result<PathBuf, String> {
    if relative.starts_with('/') {
        return Err(INVALID.into());
    }
    let (folder, name) = relative.rsplit_once('/').unwrap_or(("", relative));
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    let serial = stem
        .strip_prefix("COM")
        .or_else(|| stem.strip_prefix("LPT"));
    if !visible(name)
        || name.trim() != name
        || name.ends_with('.')
        || name.contains(['<', '>', '"', '|', '?', '*'])
        || matches!(
            stem.as_str(),
            "CON" | "AUX" | "NUL" | "PRN" | "CONIN$" | "CONOUT$"
        )
        || serial.is_some_and(|n| {
            matches!(
                n,
                "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
        || (!directory && !files::allowed(Path::new(name)))
    {
        return Err("名称无效，请使用普通文件名和支持的文档扩展名".into());
    }
    let parent = resolve(root, folder, true)?;
    let lower = name.to_lowercase();
    for item in fs::read_dir(&parent).map_err(|_| INVALID)? {
        let item = item.map_err(|_| INVALID)?;
        if item.file_name().to_string_lossy().to_lowercase() == lower {
            return Err(EXISTS.into());
        }
    }
    Ok(parent.join(name))
}

fn write_error(error: std::io::Error) -> String {
    match error.kind() {
        std::io::ErrorKind::AlreadyExists => EXISTS.into(),
        std::io::ErrorKind::PermissionDenied => "访问被拒绝，请检查目录权限或文件占用情况".into(),
        _ => format!("无法完成文件操作（{error}）"),
    }
}

fn create(session: &Session, id: u64, relative: &str, directory: bool) -> Result<(), String> {
    session.workspace.modify(id, |root| {
        let path = destination(root, relative, directory)?;
        if directory {
            fs::create_dir(path).map_err(write_error)
        } else {
            fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(path)
                .map(|_| ())
                .map_err(write_error)
        }
    })
}

// std::fs::rename may replace a file that a different application creates
// after our checks. The OS must also enforce "no replacement" atomically.
#[cfg(windows)]
fn rename_exclusive(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn MoveFileExW(old: *const u16, new: *const u16, flags: u32) -> i32;
    }
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
    let (old, new) = (wide(from), wide(to));
    // SAFETY: both paths are validated, NUL-terminated UTF-16 buffers alive
    // for the whole call. No REPLACE_EXISTING or COPY_ALLOWED flags.
    if unsafe { MoveFileExW(old.as_ptr(), new.as_ptr(), 0) } == 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn rename_exclusive(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::{
        ffi::CString,
        os::raw::{c_char, c_int, c_uint},
        os::unix::ffi::OsStrExt,
    };
    unsafe extern "C" {
        #[cfg(target_os = "macos")]
        fn renamex_np(from: *const c_char, to: *const c_char, flags: c_uint) -> c_int;
        #[cfg(target_os = "linux")]
        fn renameat2(
            old_dir: c_int,
            from: *const c_char,
            new_dir: c_int,
            to: *const c_char,
            flags: c_uint,
        ) -> c_int;
    }
    let old = CString::new(from.as_os_str().as_bytes())?;
    let new = CString::new(to.as_os_str().as_bytes())?;
    // SAFETY: CString owns each NUL-terminated path until the call returns.
    #[cfg(target_os = "macos")]
    let rc = unsafe { renamex_np(old.as_ptr(), new.as_ptr(), 4) }; // RENAME_EXCL
    #[cfg(target_os = "linux")]
    let rc = unsafe { renameat2(-100, old.as_ptr(), -100, new.as_ptr(), 1) }; // AT_FDCWD, RENAME_NOREPLACE
    if rc != 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
fn rename_exclusive(_from: &Path, _to: &Path) -> std::io::Result<()> {
    Err(std::io::Error::from(std::io::ErrorKind::Unsupported))
}

fn relocate(
    session: &Session,
    id: u64,
    from: &str,
    to: &str,
    directory: bool,
    persist: impl FnOnce(&[String]),
) -> Result<(String, String), String> {
    if from.is_empty() {
        return Err(INVALID.into());
    }
    session.workspace.modify(id, |root| {
        let source = resolve(root, from, directory)?;
        let target = destination(root, to, directory)?;
        if directory && target.starts_with(&source) {
            return Err("不能将文件夹移动到自身或其子目录".into());
        }
        let (old, new) = (files::display_path(&source)?, files::display_path(&target)?);
        // Acquire in remember() order before changing anything on disk.
        let mut recent = session.recent.lock().map_err(|_| STATE_ERROR)?;
        let mut grants = session.grants.lock().map_err(|_| STATE_ERROR)?;
        let mut pending = session.pending.lock().map_err(|_| STATE_ERROR)?;
        if recent.iter().any(|p| Path::new(p).starts_with(&new)) {
            return Err("目标路径已有最近记录，请先检查并移除失效记录".into());
        }
        let remap = |s: &String| match Path::new(s).strip_prefix(&old) {
            Ok(tail) if tail.as_os_str().is_empty() => new.clone(),
            Ok(tail) if directory => Path::new(&new).join(tail).to_string_lossy().into_owned(),
            _ => s.clone(),
        };
        rename_exclusive(&source, &target).map_err(write_error)?;
        *grants = grants.iter().map(remap).collect();
        for p in recent.iter_mut().chain(pending.iter_mut()) {
            *p = remap(p);
        }
        persist(&recent);
        Ok((old, new))
    })
}

#[tauri::command]
pub async fn workspace_create(
    session: State<'_, Session>,
    id: u64,
    relative: String,
    directory: bool,
) -> Result<(), String> {
    create(&session, id, &relative, directory)
}

#[tauri::command]
pub async fn workspace_move(
    app: AppHandle,
    session: State<'_, Session>,
    id: u64,
    from: String,
    to: String,
    directory: bool,
) -> Result<(String, String), String> {
    relocate(&session, id, &from, &to, directory, |paths| {
        persist_recents(&app, paths)
    })
}

#[tauri::command]
pub async fn open_workspace(
    window: WebviewWindow,
    session: State<'_, Session>,
) -> Result<Option<(u64, String, String)>, String> {
    let Some(picked) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("打开文件夹")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|_| "请选择本地文件夹")?;
    let root = fs::canonicalize(&path).map_err(|_| "无法访问该文件夹")?;
    if !root.is_dir() {
        return Err(INVALID.into());
    }
    files::display_path(&root)?;
    let id = session.workspace.select(root.clone())?;
    if let Some(file) = saved_workspace(window.app_handle()) {
        // A read-only app-data directory must not prevent the user from opening a folder.
        let _ = save_selection(&file, &root);
    }
    Ok(Some(workspace_info(id, &root)?))
}

const SEARCH_LIMIT: u64 = 16 * 1024 * 1024;

// Search never promotes a file into the save grant or recent-document list.
fn search_text(root: &Path, relative: &str) -> Result<String, String> {
    let path = resolve(root, relative, false)?;
    let file = fs::File::open(path).map_err(|_| INVALID)?;
    let too_large = "搜索跳过超过 16 MiB 的文档";
    if file.metadata().map_err(|_| INVALID)?.len() > SEARCH_LIMIT {
        return Err(too_large.into());
    }
    let mut text = String::new();
    file.take(SEARCH_LIMIT + 1)
        .read_to_string(&mut text)
        .map_err(|_| INVALID)?;
    if text.len() as u64 > SEARCH_LIMIT {
        return Err(too_large.into());
    }
    if text.contains('\0') {
        return Err(INVALID.into());
    }
    Ok(text)
}

#[tauri::command]
pub async fn workspace_text(
    id: u64,
    relative: String,
    session: State<'_, Session>,
) -> Result<String, String> {
    search_text(&session.workspace.root(id)?, &relative)
}

#[tauri::command]
pub async fn workspace_entries(
    id: u64,
    relative: String,
    session: State<'_, Session>,
) -> Result<Vec<Entry>, String> {
    list(&session.workspace.root(id)?, &relative)
}

#[tauri::command]
pub async fn workspace_open(
    id: u64,
    relative: String,
    session: State<'_, Session>,
) -> Result<String, String> {
    authorize_document(&session, id, &relative)
}

fn authorize_document(session: &Session, id: u64, relative: &str) -> Result<String, String> {
    let path = resolve(&session.workspace.root(id)?, relative, false)?;
    session
        .authorize([PathBuf::from(files::display_path(&path)?)])
        .pop()
        .ok_or_else(|| INVALID.into())
}

#[tauri::command]
pub fn close_workspace(app: AppHandle, id: u64, session: State<'_, Session>) -> Result<(), String> {
    if session.workspace.close(id)? {
        if let Some(file) = saved_workspace(&app) {
            if let Err(e) = fs::remove_file(file) {
                if e.kind() != std::io::ErrorKind::NotFound {
                    return Err("文件夹已关闭，但无法清除上次的目录记录".into());
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restored_roots_and_search_are_scoped_and_do_not_authorize_documents() {
        let temp = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(temp.path()).unwrap();
        let record = root.join("workspace.json");
        assert_eq!(read_selection(&record).unwrap(), None);
        save_selection(&record, &root).unwrap();
        assert_eq!(read_selection(&record).unwrap(), Some(root.clone()));
        fs::write(&record, "\"../not-a-root\"").unwrap();
        assert!(read_selection(&record).is_err());
        let session = Session::default();
        let id = session.workspace.select(root.clone()).unwrap();
        fs::write(root.join("笔记.md"), "第一行\r\n第二行").unwrap();
        let base = session.workspace.root(id).unwrap();
        assert_eq!(search_text(&base, "笔记.md").unwrap(), "第一行\r\n第二行");
        assert!(session.grants.lock().unwrap().is_empty());
        assert!(session.recent.lock().unwrap().is_empty());
        fs::write(root.join("binary.md"), "a\0b").unwrap();
        fs::File::create(root.join("huge.md"))
            .unwrap()
            .set_len(SEARCH_LIMIT + 1)
            .unwrap();
        for bad in ["binary.md", "huge.md", "../笔记.md", "workspace.json"] {
            assert!(search_text(&base, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn create_scoped_documents_and_directories_without_overwriting() {
        let temp = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(temp.path()).unwrap();
        let session = Session::default();
        let id = session.workspace.select(root.clone()).unwrap();
        create(&session, id, "写作", true).unwrap();
        create(&session, id, "写作/第一篇.MD", false).unwrap();
        let note = root.join("写作").join("第一篇.MD");
        assert_eq!(fs::read(&note).unwrap(), b"");
        fs::write(&note, "原稿").unwrap();
        for name in [
            "写作/第一篇.md",
            "写作/第一篇.MD",
            "写作/1.png",
            "/outside.md",
            "../outside.md",
            "写作//2.md",
            "NUL.txt",
            "a.md:1.md",
            "bad?.md",
            ".hidden.md",
            "../new/name.txt",
        ] {
            assert!(create(&session, id, name, false).is_err(), "{name}");
        }
        for name in [
            "",
            "写作",
            "写作/第一篇.MD",
            "/",
            "..",
            "a/../b",
            "COM1",
            "ab.",
            "  ",
            "外部\\目录",
        ] {
            assert!(create(&session, id, name, true).is_err(), "{name}");
        }
        assert!(session.grants.lock().unwrap().is_empty());
        assert_eq!(fs::read_to_string(note).unwrap(), "原稿");
        session.workspace.close(id).unwrap();
        assert!(create(&session, id, "过期.md", false).is_err());
    }

    #[test]
    fn move_tracks_only_the_selected_subtree_and_never_replaces() {
        let temp = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(temp.path()).unwrap();
        let session = Session::default();
        let id = session.workspace.select(root.clone()).unwrap();
        for dir in ["甲", "甲/子目录", "甲乙", "归档"] {
            create(&session, id, dir, true).unwrap();
        }
        let relative = "甲/子目录/草稿.md";
        create(&session, id, relative, false).unwrap();
        create(&session, id, "甲乙/旧稿.md", false).unwrap();
        let note = authorize_document(&session, id, relative).unwrap();
        let other = authorize_document(&session, id, "甲乙/旧稿.md").unwrap();
        fs::write(&note, "编辑内容").unwrap();
        *session.recent.lock().unwrap() = vec![note.clone(), other.clone()];
        *session.pending.lock().unwrap() = vec![note.clone()];
        for (from, to, dir) in [
            ("", "x", true),
            ("甲", "../x", true),
            ("甲", "甲/子目录/x", true),
            ("甲", "归档", true),
            (relative, "甲乙/旧稿.md", false),
            (relative, "文本.cmd", false),
        ] {
            assert!(relocate(&session, id, from, to, dir, |_| panic!()).is_err());
        }
        let moved = files::display_path(
            &root
                .join("归档")
                .join("笔记")
                .join("子目录")
                .join("草稿.md"),
        )
        .unwrap();
        relocate(&session, id, "甲", "归档/笔记", true, |recent| {
            assert_eq!(recent, &[moved.clone(), other.clone()])
        })
        .unwrap();
        assert!(session.check(&note).is_err());
        assert!(session.check(&moved).is_ok());
        assert_eq!(session.pending.lock().unwrap()[0], moved);
        let (src, dest) = relocate(
            &session,
            id,
            "归档/笔记/子目录/草稿.md",
            "新稿.md",
            false,
            |_| {},
        )
        .unwrap();
        assert_eq!(src, moved);
        assert_eq!(fs::read_to_string(&dest).unwrap(), "编辑内容");
        assert!(session.check(&src).is_err());
        assert!(session.check(&dest).is_ok());
        assert!(session.check(&other).is_ok());
        assert!(rename_exclusive(Path::new(&dest), Path::new(&other)).is_err());
        assert_eq!(fs::read(&other).unwrap(), b"");
    }

    #[test]
    fn folder_changes_invalidate_stale_requests_and_only_grant_clicked_documents() {
        let temp = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(temp.path()).unwrap();
        let session = Session::default();
        let old = session.workspace.select(root.clone()).unwrap();
        let id = session.workspace.select(root.clone()).unwrap();
        session.workspace.close(old).unwrap();
        assert!(session.workspace.root(old).is_err());
        assert_eq!(session.workspace.root(id).unwrap(), root);
        let file = root.join("笔记.MD");
        fs::write(&file, "hello").unwrap();
        assert_eq!(list(&root, "").unwrap().len(), 1);
        assert!(session.grants.lock().unwrap().is_empty());
        let path = authorize_document(&session, id, "笔记.MD").unwrap();
        assert_eq!(path, files::display_path(&file).unwrap());
        session.workspace.close(id).unwrap();
        assert!(session.workspace.root(id).is_err());
        assert!(authorize_document(&session, id, "笔记.MD").is_err());
        assert!(session.check(&path).is_ok());
    }

    #[test]
    fn lists_one_level_and_validates_every_component_on_open() {
        let temp = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(temp.path()).unwrap();
        fs::create_dir(root.join("文稿")).unwrap();
        for name in ["文稿/1.md", "文稿/2.txt", ".hidden.md", "image.png"] {
            fs::write(root.join(name), "内容").unwrap();
        }
        let top = list(&root, "").unwrap();
        assert_eq!(top.len(), 1);
        assert!(top[0].directory);
        assert_eq!(list(&root, "文稿").unwrap().len(), 2);
        assert_eq!(
            resolve(&root, "文稿/1.md", false).unwrap(),
            root.join("文稿/1.md")
        );
        for bad in [
            "",
            "../1.md",
            "./文稿/1.md",
            "/文稿/1.md",
            "文稿\\1.md",
            "文稿//1.md",
            "文稿/../.hidden.md",
            "C:/1.md",
            "image.png",
            ".hidden.md",
            "文稿",
        ] {
            assert!(resolve(&root, bad, false).is_err(), "{bad}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn directory_and_file_symlinks_are_excluded() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(temp.path()).unwrap();
        let note = other.path().join("a.md");
        fs::write(&note, "outside").unwrap();
        symlink(&note, root.join("test.md")).unwrap();
        symlink(other.path(), root.join("external")).unwrap();
        assert!(list(&root, "").unwrap().is_empty());
        assert!(list(&root, "external").is_err());
        assert!(resolve(&root, "test.md", false).is_err());
        let session = Session::default();
        let id = session.workspace.select(root.clone()).unwrap();
        assert!(create(&session, id, "external/new.md", false).is_err());
        assert!(relocate(&session, id, "test.md", "new.md", false, |_| {}).is_err());
        assert!(relocate(&session, id, "external", "another", true, |_| {}).is_err());
        assert_eq!(fs::read_to_string(note).unwrap(), "outside");
    }
}
