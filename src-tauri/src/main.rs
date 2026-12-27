#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assets;
mod binary_export;
mod files;
mod reveal;
mod workspace;
use files::Document;
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, DragDropEvent, Manager, State, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;

const TYPES: &[&str] = &["md", "markdown", "mkd", "mdown", "mdx", "txt"];
const STATE_ERROR: &str = "文件状态异常，请重新启动墨页";

// Workspace operations use a separate, session-scoped folder grant. Opening
// a document promotes only that specific file to the read/save grant set.
#[derive(Default)]
struct Session {
    workspace: workspace::Workspace,
    pending: Mutex<Vec<String>>,
    photos: Mutex<Vec<PathBuf>>,
    grants: Mutex<HashSet<String>>,
    recent: Mutex<Vec<String>>,
}

fn recent_path(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_local_data_dir().ok()?.join("recent.json"))
}
fn restore(app: &AppHandle) {
    let Some(path) = recent_path(app) else { return };
    let Ok(bytes) = fs::read(path) else { return };
    let Ok(mut paths) = serde_json::from_slice::<Vec<String>>(&bytes) else {
        return;
    };
    paths.retain(|p| Path::new(p).is_absolute() && files::allowed(Path::new(p)));
    let s = app.state::<Session>();
    s.grants.lock().unwrap().extend(paths.iter().cloned());
    *s.recent.lock().unwrap() = paths;
}
fn remember(app: &AppHandle, path: &str, keep: bool) -> Result<(), String> {
    let s = app.state::<Session>();
    let mut recent = s.recent.lock().map_err(|_| STATE_ERROR)?;
    recent.retain(|p| p != path);
    if keep {
        recent.insert(0, path.to_owned());
        s.grants
            .lock()
            .map_err(|_| STATE_ERROR)?
            .insert(path.to_owned());
    }
    persist_recents(app, &recent);
    Ok(())
}
fn persist_recents(app: &AppHandle, recent: &[String]) {
    if let Some(target) = recent_path(app) {
        // Disk write failure here must not turn a successful document save
        // into a failed one. Explicitly reopening via the picker still works.
        let _ = (|| -> std::io::Result<()> {
            let dir = target.parent().unwrap();
            fs::create_dir_all(dir)?;
            let mut temp = tempfile::NamedTempFile::new_in(dir)?;
            temp.write_all(&serde_json::to_vec(recent)?)?;
            temp.persist(target)?;
            Ok(())
        })();
    }
}
impl Session {
    fn authorize(&self, paths: impl IntoIterator<Item = PathBuf>) -> Vec<String> {
        let mut grants = self.grants.lock().unwrap();
        paths
            .into_iter()
            .filter(|p| p.is_absolute() && files::allowed(p))
            .filter_map(|p| p.into_os_string().into_string().ok())
            .inspect(|p| {
                grants.insert(p.clone());
            })
            .collect()
    }
    fn check(&self, path: &str) -> Result<(), String> {
        if self.grants.lock().map_err(|_| STATE_ERROR)?.contains(path) {
            Ok(())
        } else {
            Err("请使用「打开」重新选择此文件".into())
        }
    }
}
fn present(app: &AppHandle, paths: impl IntoIterator<Item = PathBuf>) {
    let session = app.state::<Session>();
    let batch = session.authorize(paths);
    session.pending.lock().unwrap().extend(batch);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        // The front-end also drains at startup, so early notifications are safe.
        let _ = w.eval("window.dispatchEvent(new Event('moye-open'))");
    }
}
#[tauri::command]
fn drain_paths(session: State<'_, Session>) -> Vec<String> {
    std::mem::take(&mut *session.pending.lock().unwrap())
}
#[tauri::command]
async fn dropped_photo(session: State<'_, Session>) -> Result<Option<(String, String)>, String> {
    let Some(path) = session.photos.lock().map_err(|_| STATE_ERROR)?.pop() else {
        return Ok(None);
    };
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("图片路径无效")?;
    if path.metadata().map_err(|_| "图片不可用")?.len() > 4 * 1024 * 1024 {
        return Err("图片超过 4 MB，请压缩后再插入".into());
    }
    let data = files::image(&path.with_file_name("drop.md"), name)?;
    Ok(Some((name.to_owned(), data)))
}
#[tauri::command]
fn recent_paths(session: State<'_, Session>) -> Vec<String> {
    session.recent.lock().unwrap().clone()
}
#[tauri::command]
fn forget(app: AppHandle, path: String) -> Result<(), String> {
    remember(&app, &path, false)
}
#[tauri::command]
async fn open_dialog(
    window: WebviewWindow,
    session: State<'_, Session>,
) -> Result<Vec<String>, String> {
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("打开文档")
        .add_filter("Markdown 和文本", TYPES)
        .blocking_pick_files();
    Ok(session.authorize(
        picked
            .unwrap_or_default()
            .into_iter()
            .filter_map(|p| p.into_path().ok()),
    ))
}
#[tauri::command]
async fn read_doc(app: AppHandle, path: String) -> Result<Document, String> {
    app.state::<Session>().check(&path)?;
    let d = files::read(Path::new(&path))?;
    remember(&app, &d.path, true)?;
    Ok(d)
}
// Reading for comparison must neither reorder the recent list nor follow
// a replacement link to a different file. Only transfer text after a change.
#[tauri::command]
async fn peek_doc(
    session: State<'_, Session>,
    path: String,
    version: Option<String>,
) -> Result<Option<Document>, String> {
    session.check(&path)?;
    files::peek(Path::new(&path), version.as_deref())
}
#[tauri::command]
async fn image(
    session: State<'_, Session>,
    path: String,
    relative: String,
) -> Result<String, String> {
    session.check(&path)?;
    files::image(Path::new(&path), &relative)
}

#[tauri::command]
async fn asset_fingerprint(data: String) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(data.as_bytes()))
}

#[tauri::command]
async fn save_image(
    session: State<'_, Session>,
    path: String,
    data: String,
) -> Result<String, String> {
    session.check(&path)?;
    let document = Path::new(&path);
    if !document.is_file() || document.is_symlink() {
        return Err("原文档已移动，请重新打开".into());
    }
    assets::store(document, &data)
}

fn suggested(name: &str, default: &str) -> String {
    name.rsplit(['/', '\\'])
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or(default)
        .to_owned()
}
#[tauri::command]
async fn save_doc(
    window: WebviewWindow,
    path: Option<String>,
    version: Option<String>,
    name: String,
    text: String,
    as_new: bool,
    image_base: Option<String>,
    asset_spans: Option<Vec<[usize; 2]>>,
    copy_spans: Option<Vec<assets::CopySpan>>,
) -> Result<Option<assets::Saved>, String> {
    let app = window.app_handle();
    let session = app.state::<Session>();
    let saved = if let (false, Some(source), Some(expected)) =
        (as_new, path.as_ref(), version.as_ref())
    {
        session.check(source)?;
        assets::Saved {
            doc: files::save(Path::new(source), &text, Some(expected))?,
            replacements: vec![],
        }
    } else {
        let mut dialog = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("保存 Markdown 文档")
            .set_file_name(suggested(&name, "未命名.md"))
            .add_filter("Markdown 和文本", TYPES);
        // A copy may inherit the image directory, never the original write binding.
        let source = path
            .as_deref()
            .or(image_base.as_deref())
            .filter(|p| session.check(p).is_ok())
            .map(Path::new);
        if let Some(source) = source {
            if let Some(dir) = source.parent() {
                dialog = dialog.set_directory(dir)
            }
        }
        let Some(choice) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let mut dest = choice.into_path().map_err(|_| "请选择本地文件")?;
        if dest.extension().is_none() {
            dest.set_extension("md");
        }
        let spans = asset_spans.as_deref().unwrap_or_default();
        let copies = copy_spans.as_deref().unwrap_or_default();
        if dest.is_symlink() {
            return Err("请另存为普通文件".into());
        }
        if dest.exists() {
            let existing = files::read(&dest)?;
            if path.as_ref() == Some(&existing.path) && version.as_ref() != Some(&existing.version)
            {
                return Err("CONFLICT".into());
            }
            assets::save_new(&dest, &text, Some(&existing.version), spans, source, copies)?
        } else {
            assets::save_new(&dest, &text, None, spans, source, copies)?
        }
    };
    remember(app, &saved.doc.path, true)?;
    Ok(Some(saved))
}
#[tauri::command]
async fn export_backup(
    window: WebviewWindow,
    name: String,
    text: String,
) -> Result<Option<String>, String> {
    let choice = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("备份草稿")
        .set_file_name(suggested(&name, "墨页草稿.moye.json"))
        .add_filter("墨页草稿备份", &["json"])
        .blocking_save_file();
    let Some(choice) = choice else {
        return Ok(None);
    };
    let dest = choice.into_path().map_err(|_| "请选择本地文件")?;
    files::export_backup(&dest, &text).map(Some)
}
#[tauri::command]
async fn export_html(window: WebviewWindow, name: String, text: String) -> Result<bool, String> {
    let choice = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("导出 HTML")
        .set_file_name(suggested(&name, "文档.html"))
        .add_filter("HTML", &["html", "htm"])
        .blocking_save_file();
    let Some(choice) = choice else {
        return Ok(false);
    };
    let mut dest = choice.into_path().map_err(|_| "请选择本地文件")?;
    if dest.extension().is_none() {
        dest.set_extension("html");
    }
    let ext = dest
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase();
    if !matches!(ext.as_str(), "htm" | "html") || dest.is_symlink() {
        return Err("请选择 .html 文件".into());
    }
    let dir = dest.parent().ok_or("无效的导出位置")?;
    let mut temp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    temp.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    temp.persist(&dest).map_err(|e| e.to_string())?;
    Ok(true)
}
#[tauri::command]
async fn export_pdf(
    window: WebviewWindow,
    name: String,
    data: String,
    source: Option<String>,
) -> Result<Option<String>, String> {
    export_binary(window, name, data, source, binary_export::Format::Pdf)
}
#[tauri::command]
async fn export_zip(
    window: WebviewWindow,
    name: String,
    data: String,
    source: Option<String>,
) -> Result<Option<String>, String> {
    export_binary(window, name, data, source, binary_export::Format::Zip)
}

fn export_binary(
    window: WebviewWindow,
    name: String,
    data: String,
    source: Option<String>,
    format: binary_export::Format,
) -> Result<Option<String>, String> {
    let bytes = binary_export::decode(&data, format)?;
    let (title, fallback, label) = match format {
        binary_export::Format::Pdf => ("导出 PDF", "文档.pdf", "PDF 文档"),
        binary_export::Format::Zip => ("导出 Markdown 压缩包", "文档.zip", "ZIP 压缩包"),
    };
    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title(title)
        .set_file_name(suggested(&name, fallback))
        .add_filter(label, &[format.extension()]);
    if let Some(path) = source.filter(|s| window.state::<Session>().check(s).is_ok()) {
        if let Some(dir) = Path::new(&path).parent() {
            dialog = dialog.set_directory(dir);
        }
    }
    let choice = dialog.blocking_save_file();
    let Some(choice) = choice else {
        return Ok(None);
    };
    let path = choice.into_path().map_err(|_| "请选择本地文件")?;
    binary_export::save(&path, &bytes, format).map(Some)
}
#[tauri::command]
fn caption(window: WebviewWindow, title: String) {
    let _ = window.set_title(&title);
}
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    let dest = tauri::Url::parse(&url).map_err(|_| "链接格式有误")?;
    if !matches!(dest.scheme(), "http" | "https" | "mailto") {
        return Err("不支持此链接".into());
    }
    open::that_detached(dest.as_str()).map_err(|e| e.to_string())
}
#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0)
}

fn request_close(app: &AppHandle) -> bool {
    app.get_webview_window("main").is_some_and(|w| {
        w.eval("window.dispatchEvent(new Event('moye-close'))")
            .is_ok()
    })
}

fn main() {
    let builder = tauri::Builder::default().manage(Session::default());
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        present(
            app,
            args.into_iter()
                .skip(1)
                .map(|arg| Path::new(&cwd).join(arg)),
        );
    }));
    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            restore(app.handle());
            let cwd = std::env::current_dir().unwrap_or_default();
            let args = std::env::args_os().skip(1).map(|arg| cwd.join(arg));
            present(app.handle(), args);
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                if paths.iter().any(|p| files::allowed(p)) {
                    present(window.app_handle(), paths.clone())
                } else {
                    let s = window.state::<Session>();
                    s.photos.lock().unwrap().extend(paths.iter().rev().cloned());
                    if let Some(w) = window.get_webview_window("main") {
                        let _ = w.eval("window.dispatchEvent(new Event('moye-photos'))");
                    }
                }
            }
            WindowEvent::CloseRequested { api, .. } => {
                if request_close(window.app_handle()) {
                    api.prevent_close();
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            workspace::open_workspace,
            workspace::restore_workspace,
            workspace::workspace_text,
            workspace::workspace_entries,
            workspace::workspace_open,
            workspace::workspace_create,
            workspace::workspace_move,
            workspace::close_workspace,
            drain_paths,
            dropped_photo,
            recent_paths,
            forget,
            open_dialog,
            read_doc,
            peek_doc,
            image,
            asset_fingerprint,
            save_image,
            assets::save_rebased,
            save_doc,
            export_backup,
            export_html,
            export_pdf,
            export_zip,
            reveal::reveal_doc,
            caption,
            open_link,
            quit
        ])
        .build(tauri::generate_context!())
        .expect("无法启动墨页");
    app.run(|_app, _event| {
        #[cfg(target_os = "macos")]
        match _event {
            tauri::RunEvent::Opened { urls, .. } => {
                present(_app, urls.into_iter().filter_map(|u| u.to_file_path().ok()))
            }
            tauri::RunEvent::Reopen { .. } => present(_app, Vec::new()),
            tauri::RunEvent::ExitRequested {
                api, code: None, ..
            } => {
                if request_close(_app) {
                    api.prevent_exit();
                }
            }
            _ => {}
        }
    });
}
