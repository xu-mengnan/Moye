"""Build portable archives and verify every member against its source."""
import json
import re
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "packages"


def usage_text():
    """Convert the headings, lists and inline code used by the portable guide."""
    version = json.loads((ROOT / "package.json").read_text("utf-8"))["version"]
    markdown = (ROOT / "docs/usage.md").read_text("utf-8")
    title, body = markdown.split("\n", 1)
    if not title.startswith("# ") or not body.strip():
        raise ValueError("docs/usage.md 缺少标题或内容")
    body = re.sub(r"^## (.+)$", r"【\1】", body, flags=re.M)
    body = re.sub(r"^- ", "· ", body, flags=re.M)
    body = re.sub(r"`([^`\n]+)`", r"\1", body)
    text = f"{title[2:]}  ·  v{version}\n{body}"
    target = OUTPUT / "使用说明.txt"
    target.write_bytes(text.replace("\n", "\r\n").encode("utf-8-sig"))
    return target


def archive(name, members):
    stream = BytesIO()
    with ZipFile(stream, "w") as z:
        for rel, source in members.items():
            info = ZipInfo.from_file(source, rel)
            info.create_system = 3
            executable = source.suffix in (".exe", ".sh", ".command")
            info.external_attr = (0o100755 if executable else 0o100644) << 16
            z.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(stream) as z:
        assert z.testzip() is None and len(z.namelist()) == len(members)
        for rel, source in members.items():
            assert z.read(rel) == source.read_bytes()
    target = OUTPUT / name
    target.write_bytes(stream.getvalue())
    print(name, len(members), target.stat().st_size)


def package(exe=None):
    exe = exe or ROOT / "墨页.exe"
    if exe.stat().st_size < 1_000_000 or exe.read_bytes()[:2] != b"MZ":
        raise ValueError("请先重新构建原生 Windows 版")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    guide = usage_text()
    windows = {"LICENSE": ROOT / "LICENSE", "墨页.exe": exe, "使用说明.txt": guide,
               "THIRD-PARTY-NOTICES.txt": ROOT / "THIRD-PARTY-NOTICES.txt"}
    for name in ["MoyeAssociation.ps1", "注册打开方式.cmd", "取消注册.cmd"]:
        windows[name] = ROOT / "desktop/association" / name
    archive("墨页-Windows.zip", windows)
    archive("墨页-离线浏览器版.zip", {
        "LICENSE": ROOT / "LICENSE", "墨页.html": ROOT / "墨页.html",
        "墨页.command": ROOT / "desktop/墨页.command",
        "使用说明.txt": guide,
    })
    paths = [ROOT / n for n in [
        "LICENSE", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "README.en.md", "CODE_OF_CONDUCT.md",
        ".gitignore", ".gitattributes", "package.json", "package-lock.json",
        "README.md", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock", "src-tauri/build.rs",
        "src-tauri/tauri.conf.json",
    ]]
    for folder in ["src", "src/pdf", "test", "src-tauri/icons", "src-tauri/src", "desktop", "desktop/association"]:
        paths.extend(p for p in (ROOT / folder).iterdir() if p.is_file())
    for folder in [".github", "site", "scripts", "docs"]:
        paths.extend(p for p in (ROOT / folder).rglob("*") if p.is_file()
                     and p.suffix in {".md", ".png", ".yml", ".mjs", ".html", ".css"})
    archive("墨页-源码.zip", {p.relative_to(ROOT).as_posix(): p for p in sorted(paths)})


if __name__ == "__main__":
    from argparse import ArgumentParser

    cli = ArgumentParser(description=__doc__)
    cli.add_argument("--exe", type=Path, help="Use a separately built Windows executable")
    package(cli.parse_args().exe)
