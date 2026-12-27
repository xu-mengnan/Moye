//! Native document operations. The caller authorizes document paths. Images
//! accept decoded relative paths only and never grant access to another document.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, ErrorKind, Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tempfile::NamedTempFile;

const CONFLICT: &str = "CONFLICT";
const BAD_PATH: &str = "路径无效，请选择本地 Markdown 文件";
const TEXT_ONLY: &str = "只支持 UTF-8 编码的 Markdown 或纯文本文件";
const IMAGE_LIMIT: u64 = 16 * 1024 * 1024;
static SAVES: Mutex<()> = Mutex::new(());

#[derive(Debug, Serialize)]
pub struct Document {
    pub path: String,
    pub name: String,
    pub text: String,
    pub version: String,
}

fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}

#[cfg(windows)]
fn device_name(name: &str) -> bool {
    // A verbatim parent path could otherwise create NUL.md or COM1.md, which
    // ordinary Windows paths (including the path returned to the UI) cannot open.
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON" | "AUX" | "NUL" | "PRN" | "CONIN$" | "CONOUT$"
    ) || stem
        .strip_prefix("COM")
        .or_else(|| stem.strip_prefix("LPT"))
        .is_some_and(|n| {
            matches!(
                n,
                "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
}

pub fn allowed(path: &Path) -> bool {
    // A stream named file.exe:note.md on Windows is not a Markdown document.
    let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
        return false;
    };
    #[cfg(windows)]
    if device_name(name) {
        return false;
    }
    !name.contains([':', '\0'])
        && matches!(
            extension(path).as_str(),
            "md" | "markdown" | "mkd" | "mdown" | "mdx" | "txt"
        )
}

pub(crate) fn display_path(path: &Path) -> Result<String, String> {
    let raw = path.to_str().ok_or(BAD_PATH)?;
    #[cfg(windows)]
    {
        if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
            return Ok(format!(r"\\{unc}"));
        }
        if let Some(drive) = raw.strip_prefix(r"\\?\") {
            if drive.as_bytes().get(1) == Some(&b':') {
                return Ok(drive.to_owned());
            }
        }
    }
    Ok(raw.to_owned())
}

fn document(path: &Path, text: String) -> Result<Document, String> {
    let name = path.file_name().and_then(|s| s.to_str()).ok_or(BAD_PATH)?;
    Ok(Document {
        path: display_path(path)?,
        name: name.to_owned(),
        version: format!("{:x}", Sha256::digest(text.as_bytes())),
        text,
    })
}

fn existing(path: &Path, saving: bool) -> Result<PathBuf, String> {
    if !allowed(path) {
        return Err(TEXT_ONLY.into());
    }
    // Opening a link returns the resolved document. If that exact path later
    // becomes a link, do not redirect a save to a different file.
    if saving && path.is_symlink() {
        return Err(CONFLICT.into());
    }
    let real = fs::canonicalize(path).map_err(|err| match err.kind() {
        ErrorKind::NotFound if saving => CONFLICT.to_owned(),
        ErrorKind::NotFound => "找不到文件，请确认文件是否已移动或删除".to_owned(),
        _ => format!("无法访问文件，请检查权限（{err}）"),
    })?;
    if !allowed(&real) || !real.is_file() {
        return Err(TEXT_ONLY.into());
    }
    Ok(real)
}

pub fn read(path: &Path) -> Result<Document, String> {
    let real = existing(path, false)?;
    // Keep the BOM and line endings in the byte-for-byte version token.
    let text = fs::read_to_string(&real).map_err(|err| match err.kind() {
        ErrorKind::InvalidData => TEXT_ONLY.to_owned(),
        _ => format!("无法读取文档（{err}）"),
    })?;
    if text.contains('\0') {
        return Err(TEXT_ONLY.into());
    }
    document(&real, text)
}

pub fn reveal_target(path: &Path) -> Result<PathBuf, String> {
    let resolved = existing(path, false)?;
    let target = PathBuf::from(display_path(&resolved)?);
    if path != target || !target.is_absolute() {
        return Err("文件位置已变化，请重新打开".into());
    }
    Ok(target)
}

pub fn peek(path: &Path, version: Option<&str>) -> Result<Option<Document>, String> {
    let real = existing(path, true)?;
    if Path::new(&display_path(&real)?) != path {
        return Err(CONFLICT.into());
    }
    let doc = read(path)?;
    if Path::new(&doc.path) != path {
        return Err(CONFLICT.into());
    }
    Ok((version != Some(doc.version.as_str())).then_some(doc))
}

fn new_path(path: &Path) -> Result<PathBuf, String> {
    if !allowed(path) {
        return Err(TEXT_ONLY.into());
    }
    let parent = path.parent().filter(|p| !p.as_os_str().is_empty());
    let dir = fs::canonicalize(parent.unwrap_or_else(|| Path::new(".")))
        .map_err(|err| format!("无法访问保存目录（{err}）"))?;
    let target = dir.join(path.file_name().ok_or(BAD_PATH)?);
    match fs::symlink_metadata(&target) {
        Ok(_) => Err(CONFLICT.into()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(target),
        Err(e) => Err(format!("无法检查保存位置（{e}）")),
    }
}

fn write_error(err: io::Error) -> String {
    match err.kind() {
        ErrorKind::NotFound | ErrorKind::AlreadyExists => CONFLICT.into(),
        ErrorKind::PermissionDenied => "没有文件写入权限，请另存到其他位置".into(),
        _ => format!("写入失败，请确认文件未被占用且磁盘空间足够（{err}）"),
    }
}

pub fn save(path: &Path, text: &str, expected: Option<&str>) -> Result<Document, String> {
    if text.contains('\0') {
        return Err(TEXT_ONLY.into());
    }
    // Two app windows must not both pass the same version check.
    let _save = SAVES.lock().map_err(|_| "保存状态异常，请重新启动墨页")?;
    let target = if expected.is_some() {
        existing(path, true)?
    } else {
        new_path(path)?
    };
    let result = document(&target, text.to_owned())?;
    let dir = target.parent().ok_or(BAD_PATH)?;
    // Stage on the same volume. Never open the user's file with truncate().
    let mut tmp = NamedTempFile::new_in(dir)
        .map_err(|err| format!("无法在文档目录中创建临时文件（{err}）"))?;
    tmp.write_all(text.as_bytes()).map_err(write_error)?;
    tmp.as_file().sync_all().map_err(write_error)?;

    if let Some(version) = expected {
        let metadata = fs::symlink_metadata(&target).map_err(write_error)?;
        if !metadata.is_file() {
            return Err(CONFLICT.into());
        }
        let permissions = metadata.permissions();
        if permissions.readonly() {
            return Err("文件为只读，请另存到其他位置".into());
        }
        // Verify write access to the original itself, not only to its parent.
        let mut original = OpenOptions::new()
            .read(true)
            .write(true)
            .open(&target)
            .map_err(write_error)?;
        let mut digest = Sha256::new();
        io::copy(&mut original, &mut digest).map_err(write_error)?;
        if format!("{:x}", digest.finalize()) != version {
            return Err(CONFLICT.into());
        }
        drop(original);
        tmp.as_file()
            .set_permissions(permissions)
            .map_err(write_error)?;
        tmp.persist(&target).map_err(|err| write_error(err.error))?;
    } else {
        // Another process could have created the destination since new_path().
        tmp.persist_noclobber(&target)
            .map_err(|err| write_error(err.error))?;
    }
    Ok(result)
}

/// Backups are independent exports. No document grant, recent entry or
/// overwrite is needed, including when another file appears after the picker.
pub fn export_backup(path: &Path, text: &str) -> Result<String, String> {
    let name = path.file_name().and_then(|s| s.to_str()).ok_or(BAD_PATH)?;
    let lower = name.to_ascii_lowercase();
    if name.contains(':') || text.len() > 64 * 1024 * 1024 {
        return Err("请检查备份名称和大小".into());
    }
    let mut dest = path.to_owned();
    if !lower.ends_with(".moye.json") {
        if lower.ends_with(".json") || lower.ends_with(".moye") {
            dest.set_extension("moye.json");
        } else {
            dest.set_file_name(format!("{name}.moye.json"));
        }
    }
    let dir = dest.parent().ok_or("无效的备份位置")?;
    let mut temp = NamedTempFile::new_in(dir).map_err(write_error)?;
    temp.write_all(text.as_bytes()).map_err(write_error)?;
    temp.as_file().sync_all().map_err(write_error)?;
    temp.persist_noclobber(&dest).map_err(|error| {
        if error.error.kind() == ErrorKind::AlreadyExists {
            "同名备份已存在，请换一个文件名".to_owned()
        } else {
            write_error(error.error)
        }
    })?;
    display_path(&dest)
}

pub(crate) fn raster(ext: &str, data: &[u8]) -> Option<&'static str> {
    match ext {
        "png" if data.starts_with(b"\x89PNG\r\n\x1a\n") => Some("png"),
        "jpeg" | "jpg" | "jfif" if data.starts_with(b"\xff\xd8\xff") => Some("jpeg"),
        "gif" if data.starts_with(b"GIF87a") || data.starts_with(b"GIF89a") => Some("gif"),
        "webp" if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") => Some("webp"),
        "avif"
            if data.get(4..8) == Some(b"ftyp")
                && matches!(data.get(8..12), Some(b"avif" | b"avis")) =>
        {
            Some("avif")
        }
        _ => None,
    }
}

pub(crate) fn local(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::path::{
            Component::Prefix,
            Prefix::{Disk, VerbatimDisk},
        };
        if let Some(Prefix(prefix)) = path.components().next() {
            return matches!(prefix.kind(), Disk(_) | VerbatimDisk(_));
        }
    }
    !path.to_string_lossy().starts_with("//")
}

/// The caller strips URL query/fragment and percent-decodes exactly once.
pub fn image(document: &Path, relative: &str) -> Result<String, String> {
    let relative = relative.replace('\\', "/");
    if relative.is_empty()
        || relative.starts_with('/')
        || relative.contains(':')
        || relative.chars().any(char::is_control)
        || !allowed(document)
        || !local(document)
    {
        return Err("仅支持相对于文档的本地图片路径".into());
    }
    #[cfg(windows)]
    if relative.split('/').any(device_name) {
        return Err("图片路径包含 Windows 设备名".into());
    }
    let base = document.parent().ok_or(BAD_PATH)?;
    // A document in notes/ can legitimately reference ../fig/插图.png.
    let path = fs::canonicalize(base.join(relative)).map_err(|_| "找不到本地图片")?;
    let ext = extension(&path);
    if !local(&path)
        || !matches!(
            ext.as_str(),
            "png" | "jpeg" | "jpg" | "jfif" | "gif" | "webp" | "avif"
        )
        || !path.is_file()
    {
        return Err("仅支持本地 PNG、JPEG、GIF、WebP 和 AVIF 图片".into());
    }
    let file = File::open(&path).map_err(|_| "无法读取本地图片")?;
    if file.metadata().map_err(|_| "无法读取图片信息")?.len() > IMAGE_LIMIT {
        return Err("本地图片超过 16 MiB".into());
    }
    let mut bytes = Vec::new();
    file.take(IMAGE_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "图片读取失败")?;
    if bytes.len() as u64 > IMAGE_LIMIT {
        return Err("本地图片超过 16 MiB".into());
    }
    let mime = raster(&ext, &bytes).ok_or("图片格式与内容不一致")?;
    Ok(format!(
        "data:image/{mime};base64,{}",
        STANDARD.encode(bytes)
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn reveal_requires_an_existing_document_at_its_original_location() {
        let folder = tempdir().unwrap();
        let file = folder.path().join("选择, 空格 #1.md");
        assert!(reveal_target(&file).is_err());
        let saved = save(&file, "内容", None).unwrap();
        let path = Path::new(&saved.path);
        assert_eq!(reveal_target(path).unwrap(), path);
        assert!(reveal_target(folder.path()).is_err());
        fs::rename(path, path.with_extension("bin")).unwrap();
        assert!(reveal_target(path).is_err());
        assert!(reveal_target(&path.with_extension("bin")).is_err());
    }

    #[test]
    fn exact_utf8_roundtrip_in_unicode_directory() {
        let dir = tempdir().unwrap();
        let nested = dir.path().join("项目 笔记");
        fs::create_dir(&nested).unwrap();
        let path = nested.join("随记 #1.MD");
        let text = "\u{feff}# 今日 🌲\r\n\r\n* 内容\r\n";
        let created = save(&path, text, None).unwrap();
        assert_eq!(created.name, "随记 #1.MD");
        assert!(!created.path.starts_with(r"\\?\"));
        let doc = read(Path::new(&created.path)).unwrap();
        assert_eq!(doc.text, text);
        assert_eq!(doc.version, created.version);
        let saved = save(&path, "abc", Some(&doc.version)).unwrap();
        assert_eq!(
            saved.version,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(fs::read(&path).unwrap(), b"abc");
    }

    #[test]
    fn exports_standalone_backup_without_clobbering_existing_files() {
        let dir = tempdir().unwrap();
        let dest = dir.path().join("项目 笔记.moye.json");
        let other = dir.path().join("项目 笔记.json");
        fs::write(&other, "已有文件").unwrap();
        let data = "{\"format\":\"moye-drafts\",\"text\":\"🌳草稿\\n\"}";
        let written = export_backup(&other, data).unwrap();
        assert_eq!(Path::new(&written), dest);
        assert_eq!(fs::read_to_string(&dest).unwrap(), data);
        for name in ["项目 笔记", "项目 笔记.moye", "项目 笔记.moye.json"] {
            assert!(export_backup(&dir.path().join(name), "其他内容").is_err());
        }
        assert_eq!(fs::read_to_string(&other).unwrap(), "已有文件");
        assert_eq!(fs::read_to_string(&dest).unwrap(), data);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    }

    #[test]
    fn comparison_only_returns_changed_text_and_never_writes() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("示例.md");
        let saved = save(&file, "版本一", None).unwrap();
        let path = Path::new(&saved.path);
        assert!(peek(path, Some(&saved.version)).unwrap().is_none());
        fs::write(path, "版本二").unwrap();
        let next = peek(path, Some(&saved.version)).unwrap().unwrap();
        assert_eq!(next.text, "版本二");
        assert!(save(path, "旧稿", Some(&saved.version)).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "版本二");
        fs::remove_file(path).unwrap();
        assert!(peek(path, None).is_err());
    }

    #[test]
    fn never_overwrite_unexpected_or_deleted_documents() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("test.md");
        let first = save(&path, "ABC", None).unwrap();
        assert_eq!(save(&path, "new", None).unwrap_err(), CONFLICT);
        fs::write(&path, "XYZ").unwrap();
        assert_eq!(save(&path, "", Some(&first.version)).unwrap_err(), CONFLICT);
        assert_eq!(fs::read(&path).unwrap(), b"XYZ");
        fs::remove_file(&path).unwrap();
        assert_eq!(save(&path, "", Some(&first.version)).unwrap_err(), CONFLICT);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn refuse_unsupported_and_readonly_targets() {
        let dir = tempdir().unwrap();
        #[cfg(windows)]
        for name in ["nUl.md", "Prn.md", "COM1.log.txt", "Lpt².markdown"] {
            assert!(!allowed(Path::new(name)));
        }
        for name in ["run.exe", "x.exe:x.md", "x.md.bat", "no-extension"] {
            assert!(save(&dir.path().join(name), "x", None).is_err());
        }
        let path = dir.path().join("safe.markdown");
        fs::write(&path, b"\xFF").unwrap();
        assert!(read(&path).is_err());
        fs::write(&path, b"A\0B").unwrap();
        assert!(read(&path).is_err());
        fs::write(&path, "original").unwrap();
        let original = fs::metadata(&path).unwrap().permissions();
        let mut readonly = original.clone();
        readonly.set_readonly(true);
        fs::set_permissions(&path, readonly).unwrap();
        let doc = read(&path).unwrap();
        let saved = save(&path, "modified", Some(&doc.version));
        fs::set_permissions(&path, original).unwrap();
        assert!(saved.is_err());
        assert_eq!(fs::read(&path).unwrap(), b"original");
    }

    #[test]
    fn sibling_images_accept_decoded_names_and_require_raster_bytes() {
        let dir = tempdir().unwrap();
        let notes = dir.path().join("notes");
        let fig = dir.path().join("fig");
        fs::create_dir(&notes).unwrap();
        fs::create_dir(&fig).unwrap();
        let path = notes.join("doc.md");
        fs::write(&path, "").unwrap();
        let png = fig.join("图 片#1.png");
        fs::write(&png, b"\x89PNG\r\n\x1a\n").unwrap();
        for name in ["../fig/图 片#1.png", r".\..\fig\图 片#1.png"] {
            assert_eq!(
                image(&path, name).unwrap(),
                "data:image/png;base64,iVBORw0KGgo="
            );
        }
        for name in [
            "/bad.png",
            r"C:\bad.png",
            r"\\host\share\a.png",
            "file:///bad.png",
            "https://host/bad.png",
        ] {
            assert!(image(&path, name).is_err());
        }
        fs::write(&png, "<svg/>").unwrap();
        assert!(image(&path, "../fig/图 片#1.png").is_err());
        File::create(&png)
            .unwrap()
            .set_len(IMAGE_LIMIT + 1)
            .unwrap();
        assert!(image(&path, "../fig/图 片#1.png")
            .unwrap_err()
            .contains("16 MiB"));
    }
}
