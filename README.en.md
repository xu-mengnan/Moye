<p align="center"><img width="72" src="desktop/icon.svg" alt="Moye"></p>

<h1 align="center">墨页 Moye</h1>

<p align="center">
<a href="https://github.com/xu-mengnan/Moye/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/xu-mengnan/Moye?color=236f60"></a>
<a href="https://github.com/xu-mengnan/Moye/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/xu-mengnan/Moye/total?color=236f60"></a>
<a href="https://github.com/xu-mengnan/Moye/actions/workflows/build.yml"><img alt="Build" src="https://github.com/xu-mengnan/Moye/actions/workflows/build.yml/badge.svg"></a>
<a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-236f60"></a>
</p>

A lightweight, local-first Markdown editor with a Chinese interface. Edit the line under your cursor and see the rest of the document typeset. No account or library import required.

[Try Moye online](https://xu-mengnan.github.io/Moye/editor/) · [Website](https://xu-mengnan.github.io/Moye/) · [Releases](https://github.com/xu-mengnan/Moye/releases/latest) · [简体中文](README.md)

![Moye displaying code, a flowchart and math](docs/images/tech.png)

## Download

| Platform | Package | Getting started |
| --- | --- | --- |
| Windows 10 / 11 x64 | [Portable ZIP](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Windows-x64.zip) | Extract and run 墨页.exe. Requires WebView2. |
| macOS 13 or later | [Universal ZIP](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-macOS-universal.zip) | Extract and drag 墨页.app into Applications. |
| Modern browsers | [Single HTML file](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Offline.html) | Open locally. If write access is unavailable, save a downloaded copy. |

The Windows binary is unsigned. The macOS app is ad hoc signed and has not been notarized by Apple. Check SHA256SUMS.txt on the release page. If your system blocks the app, try the browser version or build from source.

## What's new in v0.9.0

- **Take a note and its pictures with you.** Choose 文件 → 导出 Markdown 压缩包, review the images and download a ZIP. The exported copy uses relative paths to its sibling `.assets` folder. Network images keep their original URLs. [Export preview](docs/images/bundle.png)
- **Keep links working.** On desktop, review incoming and outgoing links before renaming or moving files in the folder tree. Select the documents to update. Choose 工具 → 检查文档链接 to locate missing documents and headings in the open folder. [Link preview](docs/images/link-review.png)
- **Find a document and resume editing.** Press Ctrl / ⌘ + Alt + O to search names and paths. Use Ctrl / ⌘ + Shift + Backspace to return to a recent edit. Pin frequent documents or reveal the current file in Explorer or Finder on desktop. [Quick open](docs/images/quick.png)

## Long documents and PDF export

- **Organize a long document.** Press Ctrl / ⌘ + Shift + H to filter the outline by title or level. Drag a heading to move its section with all child sections. Right-click to copy, duplicate, delete, promote or demote it. Each change takes one undo. [Outline screenshot](docs/images/outline.png)
- **Export a PDF offline.** Choose 文件 → 导出 PDF to preview pages and customize the paper, margins, headers, footers and page breaks. Generate a linked table of contents, page numbers and hierarchical bookmarks. [PDF preview](docs/images/pdf.png)

## Saving and recovery

- **Optional autosave.** In 工具 → 设置, enable 自动保存到原文件 to write to authorized files after three seconds of inactivity. It defaults to off. Save manually after a conflict, a restore or clearing the entire document.
- **Selective recovery.** Open 文件 → 历史版本 → 对比当前 to compare an earlier version with your current text. Choose individual changes to restore, then review and save. A single undo reverses the restore.
- **Draft backup.** Use 文件 → 草稿备份与恢复 to export selected local drafts and unsaved edits to a plain-text `.moye.json` file. Importing creates independent drafts and preserves existing documents. Back up external images and saved files separately.

## Working with files and folders

- **Full-text search.** Press Ctrl / ⌘ + Alt + F to search the current folder and open documents, including unsaved edits. Use ↑ and ↓ to select a match and Enter to jump to it. Search shows up to 500 matches. Folder scans cover up to 50,000 entries and skip files larger than 16 MiB.
- **Links between notes.** Follow relative links such as `[Transactions](./database.md#transactions)` with a click in reading mode or Ctrl / ⌘ + click in live mode. Use Alt + Left and Alt + Right to go back and forward. You may need to select files outside the authorized folder.
- **Session restore.** Resume with your tabs, selection, scroll position and folded sections. Desktop builds also reopen the last folder and its expanded directories. Browser support depends on directory permissions. If you imported a file list, select the folder again.
- **External changes.** On desktop and in browsers with a file handle, compare the current document with its disk copy. Pick individual changes, reload the file or save a separate copy. Press Ctrl / ⌘ + S to write a merge to disk.
- **Local images.** On desktop, review and approve changes to image paths before moving a note or folder. Save As copies local images by default when changing folders. Return to the window to retry missing images. ZIP, HTML, PDF export and printing flag missing local images.
- **Fenced code.** View line numbers, fold blocks, choose a language and use automatic indentation. Copying or exporting a folded block includes its full contents.

## Writing with Moye

- Click any cell in live mode to edit a Markdown table. Insert or remove rows and columns, set alignment and paste tab-separated data.
- On desktop, use the folder tree to create, rename and move documents or directories. Check skipped files and links outside the folder manually. Browser users can create entries with a writable directory handle.
- Click the arrow beside a heading to collapse a section, or choose 视图 → 折叠全部标题 to collapse all sections. Saving, printing and exporting always include the full text.
- Type `/` at the beginning of a line to find templates for a table of contents, footnotes, highlights, superscripts, subscripts, front matter and GitHub alerts.
- Open a folder or individual UTF-8 files. Switch tabs, browse the outline, edit Markdown, toggle tasks, search, replace and enter focus mode.
- Press F10 to open the File menu. Use the arrow keys to navigate, Enter to run a command and Esc to close the menu. See 帮助 → 快捷键 for other shortcuts.
- Copy highlighted code, typeset math with KaTeX and preview common Mermaid syntax using beautiful-mermaid. Some diagrams are unsupported.
- On desktop, pasted images go into a sibling `.assets` directory by default. New drafts embed images until first save. Include the image folder when sharing the Markdown file. The browser edition embeds inserted images.
- Use Ctrl / ⌘ + S to save. Desktop saves check for external changes and stage writes in the same directory. Closing a tab keeps the local draft.
- Preview and restore local versions via 文件 → 历史版本. Saving is a separate step. Up to 20 text snapshots per document, 100 MiB total. Drafts and versions do not sync across devices. Back up files before clearing storage.
- Use the 文件 menu to export standalone HTML or PDF with local images. PDF exports include searchable text and embed math and diagrams as images. Remote images are off by default. Review embedded content before sharing. Ctrl / ⌘ + P opens the system print dialog.

## Development

Use Node.js 24. Run `npm ci`, `npm test`, then `npm run build`. To test in a disposable browser, run `npx playwright install chromium` and `npm run test:browser`. Run `npm run site` to stage the website in `output/pages/`.

Native builds use Tauri 2 and Rust. Run `./desktop/build.ps1` with MSVC and the Windows SDK or `bash desktop/build-macos.sh` with Xcode tools. [User guide (Chinese)](docs/usage.md) · [Build guide](desktop/README.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](docs/roadmap.md) · [Privacy](docs/privacy.md) · [Security](SECURITY.md) · [Report a problem](https://github.com/xu-mengnan/Moye/issues/new/choose)

Released under the [MIT License](LICENSE). Third-party notices are available under 帮助 → 开源许可 and in the desktop packages.
