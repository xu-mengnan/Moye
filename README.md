# 墨页 Moye

轻量、离线的中文 Markdown 编辑器。直接打开电脑上的 Markdown 文件，点入一行编辑语法，移开光标查看排版。支持用 Ctrl / ⌘ + S 保存原文件。

[下载最新版本](https://github.com/xu-mengnan/Moye/releases/latest) · [使用说明](使用说明.txt) · [构建记录](https://github.com/xu-mengnan/Moye/actions/workflows/build.yml)

| 平台 | 下载 | 启动 |
| --- | --- | --- |
| Windows 10 / 11 x64 | [便携版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Windows-x64.zip) | 解压到固定位置，运行 `墨页.exe`。可选运行 `注册打开方式.cmd` 加入右键菜单 |
| macOS 13+ | [Apple Silicon 与 Intel 通用版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-macOS-universal.zip) | 解压后将 `墨页.app` 拖入「应用程序」 |
| 浏览器 | [单文件离线版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Offline.html) | 下载后用浏览器打开。保存权限和本地图片访问受浏览器限制 |

Windows 版使用系统 WebView2，未做商业代码签名。Mac 版为临时签名，未经 Apple 公证。若系统限制运行，可从源码构建或使用浏览器版。

![墨页即时编辑界面](界面预览.png)

## 文件工作流

- Windows 可从资源管理器、右键菜单、命令行或文件选择器打开文档。再次启动时把文件转交当前窗口。macOS 从访达接收打开文档事件。
- 原生程序按文件规范路径维护最近记录。选中记录时从磁盘读取文档，未保存的修改留作恢复草稿。路径只用于定位，不要求笔记放在同一个目录。
- 按 Ctrl / ⌘ + S 保存到原位置。保存前核对 SHA-256，在原目录写入临时文件，写完再替换。检测到外部改动时提示另存。该检查不能完全排除其他进程恰好在最终替换前写入的情况。
- 支持 UTF-8 文本和 BOM。未改动的原文件按原字节保存，编辑混合换行的文件后按首次遇到的换行样式输出。
- 原生版相对路径图片以文档为基准解析，支持同级和上级目录中的常用光栅图片。HTML 导出会嵌入已载入的本地图片。默认不加载网络图片。
- 编辑、源码、阅读共用一份原文。支持大纲、任务、表格、图片、代码块、列表、查找替换、撤销重做、字号、深色主题和专注模式。暂未实现公式、Mermaid 或云同步。

## 构建与测试

桌面版基于 Tauri 2 和 Rust。前端共用 CodeMirror 6 与 markdown-it，运行时无需 Node.js、Rust 或后台服务。

Windows 运行 `./desktop/build.ps1`。macOS 运行 `bash desktop/build-macos.sh`。详见[桌面构建说明](desktop/README.md)与[macOS 说明](desktop/macOS.md)。

仅构建浏览器版或更新嵌入的前端时，在 Node.js 24 环境执行以下命令。

```sh
npm ci
npm test
npm run build
```

生成 `墨页.html` 与 `dist/index.html`。后者供 Tauri 在编译时嵌入。后端测试使用 `cargo test --locked --manifest-path src-tauri/Cargo.toml`。可在全新的 Playwright 浏览器测试会话中打开单文件版，运行 `playwright-cli run-code --filename=test/browser-smoke.js`。该用例会写入测试草稿、修改示例并下载测试文件。

## 源码

| 位置 | 职责 |
| --- | --- |
| `src-tauri/src/main.rs` | 启动参数、打开事件、原生对话框、最近路径、退出确认与前端通信 |
| `src-tauri/src/files.rs` | 原文、版本校验、临时文件替换与图片读取 |
| `src/native.js` | 原生调用、文档标识、恢复状态和图片缓存 |
| `src/main.js`、`src/ui.js` | 文档切换、菜单、快捷键与设置 |
| `src/editor.js`、`src/live.js` | 编辑、格式操作和即时排版 |
| `src/markdown.js`、`src/prose.css` | 解析、大纲、统计、阅读和打印 |
| `src/library.js`、`src/files.js`、`src/local-images.js` | 草稿、浏览器版文件接口、图片及导出 |
| `desktop/`、`test/` | 系统关联、构建、打包和回归测试 |

Windows 的最近文件列表位于本机应用数据目录 `app.moye.markdown/recent.json`。草稿使用当前 WebView 的 IndexedDB，浏览器单文件版使用各自的浏览器存储。卸载、迁移或清理数据之前，请保存重要文件。
