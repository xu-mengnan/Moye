//! The folder picker grants a session-scoped listing. Only clicking a document
//! promotes that individual path into the existing document authorization set.
use super::{files, Session, STATE_ERROR};
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const STALE: &str = "文件夹已关闭或切换，请重新打开";
const INVALID: &str = "无法打开此项，请刷新文件夹";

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

    fn close(&self, id: u64) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|_| STATE_ERROR)?;
        if id == state.0 {
            state.1 = None;
        }
        Ok(())
    }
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

#[tauri::command]
pub async fn open_workspace(
    window: WebviewWindow,
    session: State<'_, Session>,
) -> Result<Option<(u64, String)>, String> {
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
    let name = path
        .file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned();
    Ok(Some((session.workspace.select(root)?, name)))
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
pub fn close_workspace(id: u64, session: State<'_, Session>) -> Result<(), String> {
    session.workspace.close(id)
}

#[cfg(test)]
mod tests {
    use super::*;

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
    }
}
