use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const MAX_PDF: usize = 96 * 1024 * 1024;
const INVALID: &str = "请选择普通的 .pdf 文件";

pub fn decode(base64: &str) -> Result<Vec<u8>, String> {
    if base64.len() > MAX_PDF / 3 * 4 {
        return Err("PDF 超过 96 MiB，请分篇导出".into());
    }
    let bytes = STANDARD.decode(base64).map_err(|_| "PDF 数据无效")?;
    if !bytes.starts_with(b"%PDF-1.7\n") || !bytes.ends_with(b"%%EOF\n") {
        return Err("PDF 不完整，请重新导出".into());
    }
    Ok(bytes)
}

// The native picker confirms replacement only for the exact chosen name.
// Never replace an existing path reached by adding a missing extension.
pub fn save(chosen: &Path, bytes: &[u8]) -> Result<String, String> {
    let name = chosen.file_name().and_then(|s| s.to_str()).ok_or(INVALID)?;
    if name.contains([':', '\0']) || name.ends_with(['.', ' ']) {
        return Err(INVALID.into());
    }
    let mut path = chosen.to_owned();
    let append = path.extension().is_none();
    if append {
        path.set_extension("pdf");
    }
    if !path
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.eq_ignore_ascii_case("pdf"))
    {
        return Err(INVALID.into());
    }
    let overwrite = match fs::symlink_metadata(&path) {
        Ok(meta) if !meta.is_file() || meta.permissions().readonly() => return Err(INVALID.into()),
        Ok(_) if append => return Err("同名 PDF 已存在，请选择完整文件名".into()),
        Ok(_) => true,
        Err(err) if err.kind() == ErrorKind::NotFound => false,
        Err(err) => return Err(format!("无法检查导出位置（{err}）")),
    };
    let dir = path.parent().ok_or(INVALID)?;
    let mut tmp = NamedTempFile::new_in(dir).map_err(|e| format!("无法创建 PDF 临时文件（{e}）"))?;
    tmp.write_all(bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|e| format!("无法写入 PDF（{e}）"))?;
    if overwrite {
        tmp.persist(&path)
    } else {
        tmp.persist_noclobber(&path)
    }
    .map_err(|e| format!("无法导出 PDF，请检查文件是否被占用（{e}）"))?;
    crate::files::display_path(&path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn pdf_bytes_and_choice_are_validated_before_writing() {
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
}
