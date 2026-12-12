//! Image writes are scoped to the selected document's sibling assets directory.
//! No directory or output filename is accepted from the WebView.
use crate::files;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const MAX: usize = 4 * 1024 * 1024;
const MAX_COPY: usize = 16 * 1024 * 1024;
const BAD_IMAGE: &str = "图片格式或内容不受支持";
const BAD_DIR: &str = "无法安全使用文档的图片目录";

#[derive(Serialize)]
pub struct Saved {
    #[serde(flatten)]
    pub doc: files::Document,
    pub replacements: Vec<Option<String>>,
}

#[derive(Deserialize)]
pub struct CopySpan {
    span: [usize; 2],
    relative: String,
}

fn decode(data: &str, limit: usize) -> Result<(&'static str, Vec<u8>), String> {
    let (prefix, payload) = data.split_once(',').ok_or(BAD_IMAGE)?;
    let ext = match prefix {
        "data:image/png;base64" => "png",
        "data:image/jpeg;base64" => "jpg",
        "data:image/gif;base64" => "gif",
        "data:image/webp;base64" => "webp",
        "data:image/avif;base64" => "avif",
        _ => return Err(BAD_IMAGE.into()),
    };
    if payload.len() > limit.div_ceil(3) * 4 {
        return Err(format!("图片超过 {} MiB", limit / 1024 / 1024));
    }
    let bytes = STANDARD.decode(payload).map_err(|_| BAD_IMAGE)?;
    if bytes.len() > limit || files::raster(ext, &bytes).is_none() {
        return Err(BAD_IMAGE.into());
    }
    Ok((ext, bytes))
}

// Also reject directory junctions on Windows.
fn ordinary(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    !metadata.is_symlink()
}

// Keep non-ASCII characters legible and encode Markdown / URL delimiters.
fn url_component(name: &str) -> String {
    let mut url = String::new();
    for ch in name.chars() {
        if ch.is_alphanumeric() || matches!(ch, '-' | '_' | '.') {
            url.push(ch);
        } else {
            for byte in ch.encode_utf8(&mut [0; 4]).as_bytes() {
                url.push_str(&format!("%{byte:02X}"));
            }
        }
    }
    url
}

pub fn store(document: &Path, data: &str) -> Result<String, String> {
    store_with_limit(document, data, MAX)
}

fn store_with_limit(document: &Path, data: &str, limit: usize) -> Result<String, String> {
    if !document.is_absolute() || !files::local(document) || !files::allowed(document) {
        return Err(BAD_DIR.into());
    }
    let (ext, bytes) = decode(data, limit)?;
    let stem = document
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or(BAD_DIR)?;
    if stem.contains('\\') || stem.chars().any(char::is_control) {
        return Err(BAD_DIR.into());
    }
    let parent = fs::canonicalize(document.parent().ok_or(BAD_DIR)?).map_err(|_| BAD_DIR)?;
    if !files::local(&parent) {
        return Err(BAD_DIR.into());
    }
    let folder = format!("{stem}.assets");
    let directory = parent.join(&folder);
    if let Err(e) = fs::create_dir(&directory) {
        if e.kind() != ErrorKind::AlreadyExists {
            return Err(BAD_DIR.into());
        }
    }
    let meta = fs::symlink_metadata(&directory).map_err(|_| BAD_DIR)?;
    if !meta.is_dir() || !ordinary(&meta) {
        return Err(BAD_DIR.into());
    }
    let directory = fs::canonicalize(directory).map_err(|_| BAD_DIR)?;
    if directory.parent() != Some(parent.as_path()) {
        return Err(BAD_DIR.into());
    }
    let hash = format!("{:x}", Sha256::digest(&bytes));
    let file = format!("image-{}.{ext}", &hash[..24]);
    let target = directory.join(&file);
    let url = format!("./{}/{file}", url_component(&folder));
    let io_error = |e: std::io::Error| format!("图片写入失败（{e}）");
    let mut tmp = NamedTempFile::new_in(&directory).map_err(io_error)?;
    tmp.write_all(&bytes).map_err(io_error)?;
    tmp.as_file().sync_all().map_err(io_error)?;
    if let Err(e) = tmp.persist_noclobber(&target) {
        // Only reuse a matching regular file. A user may have replaced it.
        let old = fs::symlink_metadata(&target).map_err(|_| io_error(e.error))?;
        if !ordinary(&old)
            || !old.is_file()
            || old.len() != bytes.len() as u64
            || fs::read(target).map_err(io_error)? != bytes
        {
            return Err("同名图片已存在且内容不同".into());
        }
    }
    Ok(url)
}

// On first save the document path is known only after the native dialog.
// Convert just the approved URL byte spans before the single atomic write.
// A failed image write leaves that image embedded.
pub fn save_new(
    document: &Path,
    text: &str,
    version: Option<&str>,
    spans: &[[usize; 2]],
    source: Option<&Path>,
    copies: &[CopySpan],
) -> Result<Saved, String> {
    if spans.is_empty() && copies.is_empty() {
        return Ok(Saved {
            doc: files::save(document, text, version)?,
            replacements: vec![],
        });
    }
    let mut output = String::new();
    let mut cursor = 0;
    let mut replacements = Vec::new();
    let mut jobs: Vec<_> = spans.iter().map(|&s| (s, None)).collect();
    jobs.extend(
        copies
            .iter()
            .map(|item| (item.span, Some(item.relative.as_str()))),
    );
    jobs.sort_unstable_by_key(|(span, _)| span[0]);
    let mut copied = HashMap::new();
    for ([start, end], relative) in jobs {
        let invalid = "图片位置发生变化，请重新保存";
        output.push_str(text.get(cursor..start).ok_or(invalid)?);
        let data = text.get(start..end).ok_or(invalid)?;
        // Never silently save a broken relative link. Users may explicitly
        // opt out of copying or repair the missing file and retry.
        let url = if let Some(relative) = relative {
            let source = source.ok_or("原文档不可用，请重新打开或取消复制图片")?;
            if source.parent() == document.parent() {
                Some(data.to_owned())
            } else {
                if !copied.contains_key(relative) {
                    let url = files::image(source, relative)
                        .and_then(|data| store_with_limit(document, &data, MAX_COPY))
                        .map_err(|err| format!("未保存文档，无法复制「{relative}」：{err}"))?;
                    copied.insert(relative, url);
                }
                copied.get(relative).cloned()
            }
        } else {
            store(document, data).ok()
        };
        output.push_str(url.as_deref().unwrap_or(data));
        replacements.push(url);
        cursor = end;
    }
    output.push_str(&text[cursor..]);
    Ok(Saved {
        doc: files::save(document, &output, version)?,
        replacements,
    })
}

// Only write an explicitly granted document and compare its disk version
// immediately before replacement. Do not add unopened files to recents.
#[tauri::command]
pub async fn save_rebased(
    session: tauri::State<'_, crate::Session>,
    path: String,
    version: String,
    text: String,
) -> Result<files::Document, String> {
    session.check(&path)?;
    files::save(Path::new(&path), &text, Some(&version))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;
    const PNG: &str = "data:image/png;base64,iVBORw0KGgo=";

    #[test]
    fn asset_paths_roundtrip_and_never_overwrite() {
        let root = tempdir().unwrap();
        let doc = root.path().join("图 #1(a)%.md");
        fs::write(&doc, "").unwrap();
        let url = store(&doc, PNG).unwrap();
        assert!(url.starts_with("./图%20%231%28a%29%25.assets/image-"));
        assert_eq!(url, store(&doc, PNG).unwrap());
        let relative = format!("图 #1(a)%.assets/{}", url.rsplit('/').next().unwrap());
        assert_eq!(files::image(&doc, &relative).unwrap(), PNG);
        let target = root.path().join(relative);
        fs::write(&target, "original").unwrap();
        assert!(store(&doc, PNG).is_err());
        assert_eq!(fs::read(&target).unwrap(), b"original");
    }

    #[test]
    fn migration_uses_exact_byte_ranges_and_falls_back_to_embedded() {
        let root = tempdir().unwrap();
        let doc = root.path().join("目录.md");
        let bad = "data:image/png;base64,eA==";
        let text = format!("\u{feff}示例 {PNG}\r\n![图]({PNG})\r\n![坏]({bad})");
        let span = |url: &str| {
            let i = text.rfind(url).unwrap();
            [i, i + url.len()]
        };
        let saved = save_new(&doc, &text, None, &[span(PNG), span(bad)], None, &[]).unwrap();
        let url = saved.replacements[0].as_ref().unwrap();
        assert!(saved.replacements[1].is_none());
        let expected = format!("\u{feff}示例 {PNG}\r\n![图]({url})\r\n![坏]({bad})");
        assert_eq!(fs::read_to_string(&doc).unwrap(), expected);
        assert_eq!(files::read(&doc).unwrap().version, saved.doc.version);
    }

    #[test]
    fn save_as_copies_only_referenced_images_across_folders() {
        let root = tempdir().unwrap();
        let source = root.path().join("稿件.md");
        let folder = root.path().join("发布");
        fs::create_dir(&folder).unwrap();
        let dest = folder.join("新 稿.md");
        let old = root.path().join("图 #1.png");
        let bytes = STANDARD.decode("iVBORw0KGgo=").unwrap();
        fs::write(&old, &bytes).unwrap();
        let url = "./图%20%231.png";
        let text = format!("\u{feff}笔记\r\n![图]({url}?v=1) ![图]({url})");
        fs::write(&source, &text).unwrap();
        let copies: Vec<_> = text
            .match_indices(url)
            .map(|(index, _)| CopySpan {
                span: [index, index + url.len()],
                relative: "./图 #1.png".into(),
            })
            .collect();
        let saved = save_new(&dest, &text, None, &[], Some(&source), &copies).unwrap();
        let copied = saved.replacements[0].as_deref().unwrap();
        assert!(copied.starts_with("./新%20稿.assets/image-"));
        assert_eq!(saved.doc.text, text.replace(url, copied));
        assert_eq!(fs::read_to_string(&source).unwrap(), text);
        assert_eq!(fs::read(&old).unwrap(), bytes);
        assert_eq!(
            files::image(&dest, &copied.replace("%20", " ")).unwrap(),
            PNG
        );
        assert_eq!(
            fs::read_dir(folder.join("新 稿.assets")).unwrap().count(),
            1
        );
        let sibling = root.path().join("同目录.md");
        assert_eq!(
            save_new(&sibling, &text, None, &[], Some(&source), &copies)
                .unwrap()
                .doc
                .text,
            text
        );
        assert!(!root.path().join("同目录.assets").exists());
    }

    #[test]
    fn copy_failure_does_not_replace_destination() {
        let root = tempdir().unwrap();
        let source = root.path().join("稿件.md");
        let folder = root.path().join("发布");
        fs::create_dir(&folder).unwrap();
        let dest = folder.join("原稿.md");
        fs::write(&dest, "未修改").unwrap();
        let text = "![](x.png)";
        let version = files::read(&dest).unwrap().version;
        for bad in ["x.png", "https://example.com/1.jpg", "C:/1.jpg", "文档.txt"] {
            let copies = [CopySpan {
                span: [4, 9],
                relative: bad.to_owned(),
            }];
            assert!(save_new(&dest, text, Some(&version), &[], Some(&source), &copies).is_err());
            assert_eq!(fs::read_to_string(&dest).unwrap(), "未修改");
        }
    }

    #[test]
    fn invalid_assets_cannot_create_directories_or_clobber_files() {
        let root = tempdir().unwrap();
        let doc = root.path().join("note.md");
        let target = root.path().join("note.assets");
        for invalid in [
            "data:image/gif;base64,iVBORw0KGgo=",
            "data:image/svg+xml;base64,AAAA",
            "",
        ] {
            assert!(store(&doc, invalid).is_err());
        }
        assert!(!target.exists());
        fs::write(&target, "regular file").unwrap();
        assert!(store(&doc, PNG).is_err());
        assert_eq!(fs::read_to_string(target).unwrap(), "regular file");
    }

    #[cfg(unix)]
    #[test]
    fn asset_directory_symlinks_are_never_followed() {
        let root = tempdir().unwrap();
        let other = tempdir().unwrap();
        std::os::unix::fs::symlink(other.path(), root.path().join("note.assets")).unwrap();
        assert!(store(&root.path().join("note.md"), PNG).is_err());
        assert_eq!(fs::read_dir(other.path()).unwrap().count(), 0);
    }
}
