use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const MAX_BYTES: usize = 96 * 1024 * 1024;
const INVALID: &str = "请检查文件名、扩展名和写入权限";

#[derive(Clone, Copy)]
pub enum Format {
    Pdf,
    Zip,
}

impl Format {
    pub fn extension(self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
            Self::Zip => "zip",
        }
    }
}

pub fn decode(base64: &str, format: Format) -> Result<Vec<u8>, String> {
    if base64.len() > MAX_BYTES / 3 * 4 {
        return Err("文件超过 96 MiB，请分篇导出".into());
    }
    let bytes = STANDARD.decode(base64).map_err(|_| "导出数据无效")?;
    let valid = match format {
        Format::Pdf => bytes.starts_with(b"%PDF-1.7\n") && bytes.ends_with(b"%%EOF\n"),
        // Only the app's single-disk, no-comment ZIP output is accepted.
        Format::Zip => {
            bytes.len() >= 98
                && bytes.starts_with(b"PK\x03\x04")
                && bytes[bytes.len() - 22..].starts_with(b"PK\x05\x06")
                && bytes.ends_with(&[0, 0])
        }
    };
    if !valid {
        return Err("文件不完整，请重新导出".into());
    }
    Ok(bytes)
}

// The native picker confirms replacement only for the exact chosen name.
// Never replace an existing path reached by adding a missing extension.
pub fn save(chosen: &Path, bytes: &[u8], format: Format) -> Result<String, String> {
    let extension = format.extension();
    let name = chosen.file_name().and_then(|s| s.to_str()).ok_or(INVALID)?;
    if name.contains([':', '\0']) || name.ends_with(['.', ' ']) {
        return Err(INVALID.into());
    }
    let mut path = chosen.to_owned();
    let append = path.extension().is_none();
    if append {
        path.set_extension(extension);
    }
    if !path
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.eq_ignore_ascii_case(extension))
    {
        return Err(INVALID.into());
    }
    let overwrite = match fs::symlink_metadata(&path) {
        Ok(meta) if !meta.is_file() || meta.permissions().readonly() => return Err(INVALID.into()),
        Ok(_) if append => return Err("同名文件已存在，请选择完整文件名".into()),
        Ok(_) => true,
        Err(err) if err.kind() == ErrorKind::NotFound => false,
        Err(err) => return Err(format!("无法检查导出位置（{err}）")),
    };
    let dir = path.parent().ok_or(INVALID)?;
    let mut tmp = NamedTempFile::new_in(dir).map_err(|e| format!("无法创建临时文件（{e}）"))?;
    tmp.write_all(bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|e| format!("无法写入导出文件（{e}）"))?;
    if overwrite {
        tmp.persist(&path)
    } else {
        tmp.persist_noclobber(&path)
    }
    .map_err(|e| format!("无法导出，请检查文件是否被占用（{e}）"))?;
    crate::files::display_path(&path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn pdf_bytes_and_choice_are_validated_before_writing() {
        let decode = |s: &str| super::decode(s, Format::Pdf);
        let save = |p: &Path, b: &[u8]| super::save(p, b, Format::Pdf);
        let dir = tempdir().unwrap();
        let path = dir.path().join("试验 01");
        let data = b"%PDF-1.7\n%binary\xff\n%%EOF\n";
        assert!(decode("not base64").is_err());
        assert!(decode(&STANDARD.encode(b"%PDF-1.7\n")).is_err());
        assert_eq!(decode(&STANDARD.encode(data)).unwrap(), data);
        assert!(save(&path.with_extension("md"), data).is_err());
        assert!(save(&dir.path().join("a:stream.pdf"), data).is_err());
        let result = save(&path, data).unwrap();
        assert_eq!(fs::read(&result).unwrap(), data);
        assert!(save(&path, b"new").is_err());
        assert_eq!(fs::read(&result).unwrap(), data);
        let revised = b"%PDF-1.7\n%updated\n%%EOF\n";
        save(Path::new(&result), revised).unwrap();
        assert_eq!(fs::read(&result).unwrap(), revised);
        assert_eq!(dir.path().read_dir().unwrap().count(), 1);
    }

    #[test]
    fn archive_does_not_overwrite_an_implicit_name_or_a_document() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("带图笔记");
        let mut bytes = [0u8; 100];
        bytes[..4].copy_from_slice(b"PK\x03\x04");
        bytes[78..82].copy_from_slice(b"PK\x05\x06");
        assert!(decode(&STANDARD.encode(bytes), Format::Pdf).is_err());
        assert!(decode(&STANDARD.encode(&bytes[..90]), Format::Zip).is_err());
        let zip = decode(&STANDARD.encode(bytes), Format::Zip).unwrap();
        assert!(save(&path.with_extension("md"), &zip, Format::Zip).is_err());
        assert!(save(&path.with_extension("pdf"), &zip, Format::Zip).is_err());
        save(&path, &zip, Format::Zip).unwrap();
        assert!(save(&path, &[], Format::Zip).is_err());
        assert_eq!(fs::read(path.with_extension("zip")).unwrap(), zip);
    }
}
