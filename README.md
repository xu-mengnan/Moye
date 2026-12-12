<p align="center"><img width="72" src="desktop/icon.svg" alt="Moye"></p>

<h1 align="center">墨页 Moye</h1>

<p align="center">
<a href="https://github.com/xu-mengnan/Moye/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/xu-mengnan/Moye?color=236f60"></a>
<a href="https://github.com/xu-mengnan/Moye/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/xu-mengnan/Moye/total?color=236f60"></a>
<a href="https://github.com/xu-mengnan/Moye/actions/workflows/build.yml"><img alt="Build" src="https://github.com/xu-mengnan/Moye/actions/workflows/build.yml/badge.svg"></a>
<a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-236f60"></a>
</p>

**轻量、离线的中文 Markdown 编辑器。** 直接打开电脑里的 .md 文件，点进一行修改语法，移开光标即见排版。无需账号，也不用导入笔记库。

[在线体验](https://xu-mengnan.github.io/Moye/editor/) · [官网](https://xu-mengnan.github.io/Moye/) · [下载最新版](https://github.com/xu-mengnan/Moye/releases/latest) · [使用说明](docs/usage.md) · [English](README.en.md)

![墨页编辑界面，展示文档大纲、标签和即时排版](docs/images/day.png)

## 选择版本

| 平台 | 下载 | 启动 |
| --- | --- | --- |
| Windows 10 / 11 x64 | [便携版 ZIP](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Windows-x64.zip) | 解压到固定目录，运行 `墨页.exe`。可选运行 `注册打开方式.cmd` 登记右键菜单 |
| macOS 13+ | [Apple Silicon 与 Intel 通用版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-macOS-universal.zip) | 解压并把 `墨页.app` 拖入「应用程序」 |
| 现代浏览器 | [单文件离线版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Offline.html) | 下载后双击打开。文件写回受浏览器权限限制，必要时下载副本 |

Windows 版使用系统 WebView2，未做商业代码签名。macOS 版为临时签名，未经 Apple 公证。请核对[发行页](https://github.com/xu-mengnan/Moye/releases/latest)的 SHA256SUMS.txt。若系统限制运行，可用浏览器版或[从源码构建](desktop/README.md)。

## v0.4.0 新功能

| 需要做什么 | 怎样操作 |
| --- | --- |
| 编辑表格 | 点单元格打开网格。可增删行列、调整对齐方式，从电子表格粘贴多行多列。 |
| 整理资料 | 桌面版在文件树中点「+」新建，右键重命名或移动文档及目录。同名不覆盖。移动不会自动改写相对链接。 |
| 浏览长文 | 点标题旁的箭头收起一节，或在更多菜单中折叠全部。保存、打印与导出保留全文。 |
| 插入语法 | 行首输入 `/`，用中英文搜索 30 种模板。支持目录、脚注、YAML 头信息、高亮、上下标和提示块。 |

浏览器版在获得目录写入权限时支持新建。移动和重命名请使用桌面版。[查看更新说明](CHANGELOG.md) · [打开语法示例](docs/markdown-examples.md)

<details><summary>查看可视化表格编辑器</summary>

![在墨页中直接编辑表格单元格](docs/images/table.png)
</details>

## 试试这几件事

1. **打开文件夹。** 在文件树中选两篇笔记。标签会区分不同目录里的同名文档。关闭标签保留草稿，可从最近文档重新打开。
2. **写技术笔记。** 在新环境打开「技术笔记.md」，试试 19 种语言的代码高亮、一键复制、KaTeX 公式和 Mermaid 流程图。图表使用 beautiful-mermaid，支持常见语法，复杂图表请检查结果。
3. **粘贴一张图。** 桌面版默认将新图存到文档旁的同名 `.assets` 目录，新稿先嵌入，首次保存时再写出。设置中可选择直接嵌入。跨目录另存时请一起复制原有图片目录。
4. **找回旧稿。** 在更多菜单里打开「历史版本」。预览后可恢复到编辑区，支持撤销。用 Ctrl / ⌘ + S 写入文件。仅保留草稿时，内容只在本机应用或浏览器里。
5. **分享文档。** 更多菜单支持导出 HTML 和打印为 PDF。HTML 会嵌入已载入的本地图片，发出前请检查内容。

<details><summary>查看公式、流程图和代码示例</summary>

![技术笔记](docs/images/tech.png)
</details>
<details><summary>查看深色模式</summary>

![深色模式](docs/images/night.png)
</details>

## 文件与隐私

- 桌面版支持按原路径打开 UTF-8 文本。保存前核对 SHA-256，先写临时文件再替换，发现外部改动时提示另存。其他进程仍可能在最后一次检查后写入。未修改时保留原字节，编辑混合换行的文本后采用首次遇到的换行格式。
- 桌面版按文档位置解析相对路径图片。网络图片默认关闭。浏览器可手动关联图片目录，插入图片时直接嵌入正文。
- 本地历史默认开启，每篇最多 20 版，全部版本正文合计最多 100 MiB。草稿和历史不跨设备同步。清理数据或卸载前请保存重要内容。详见[隐私说明](docs/privacy.md)。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `src/`、`src-tauri/` | 编辑器前端与 Rust 桌面端 |
| `desktop/` | 平台构建、文件关联与打包 |
| `scripts/` | 前端打包和版本说明生成脚本 |
| `docs/` | [使用指南](docs/usage.md)、[隐私说明](docs/privacy.md)、[路线图](docs/roadmap.md)、[发行流程](docs/releasing.md)及截图 |
| `site/` | 官网源码 |
| `test/` | 单元测试与浏览器回归测试 |

## 开发和参与

Node.js 24 环境运行以下命令生成 `墨页.html` 和桌面内嵌的 `dist/index.html`。

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run site
```

桌面版采用 Tauri 2 和 Rust。Windows 使用 `./desktop/build.ps1`，macOS 使用 `bash desktop/build-macos.sh`。详见[桌面构建](desktop/README.md)和 [macOS 说明](desktop/macOS.md)。官网构建输出到 `output/pages/`。

[提交反馈](https://github.com/xu-mengnan/Moye/issues/new/choose) · [更新记录](CHANGELOG.md) · [路线图](docs/roadmap.md) · [参与贡献](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [私密安全报告](SECURITY.md)

墨页采用 [MIT 许可证](LICENSE)。第三方组件保留各自的许可，前端声明见「更多操作 → 开源许可」，桌面依赖声明见发行包中的 THIRD-PARTY-NOTICES.txt。
