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

![墨页编辑界面，展示顶部菜单栏、文档大纲、标签和即时排版](docs/images/day.png)

## 选择版本

| 平台 | 下载 | 启动 |
| --- | --- | --- |
| Windows 10 / 11 x64 | [便携版 ZIP](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Windows-x64.zip) | 解压到固定目录，运行 `墨页.exe`。可选运行 `注册打开方式.cmd` 登记右键菜单 |
| macOS 13+ | [Apple Silicon 与 Intel 通用版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-macOS-universal.zip) | 解压并把 `墨页.app` 拖入「应用程序」 |
| 现代浏览器 | [单文件离线版](https://github.com/xu-mengnan/Moye/releases/latest/download/Moye-Offline.html) | 下载后双击打开。文件写回受浏览器权限限制，必要时下载副本 |

Windows 版使用系统 WebView2，未做商业代码签名。macOS 版为临时签名，未经 Apple 公证。请核对[发行页](https://github.com/xu-mengnan/Moye/releases/latest)的 SHA256SUMS.txt。若系统限制运行，可用浏览器版或[从源码构建](desktop/README.md)。

## v0.9.0 更新

- **带图迁移。** 「文件 → 导出 Markdown 压缩包」列出本篇用到的图片和缺图。确认后生成 ZIP，解压就能继续编辑。图片路径只在包内改写，原稿保留。
- **整理文档链接。** 桌面版在文件树中移动或重命名前会列出受影响的文稿，勾选后自动调整文档链接和图片路径。「工具 → 检查文档链接」可在整个文件夹中定位失效链接和章节。
- **回到上次编辑处。** 按 Ctrl / ⌘ + Alt + O 模糊查找文件名和路径。按 Ctrl / ⌘ + Shift + Backspace 回到最近修改处。可固定常用文档，桌面版还可在资源管理器或访达中选中文件。

<details><summary>查看快速打开、链接预览和 Markdown 打包界面</summary>

![按目录区分不同旅行笔记中的同名文档](docs/images/quick.png)

![重命名前核对三篇文稿中的引用](docs/images/link-review.png)

![核对将放入压缩包的笔记和图片](docs/images/bundle.png)
</details>

## 长文整理与 PDF 导出

- **整理长文。** 按 Ctrl / ⌘ + Shift + H 按标题和层级筛选大纲。拖动标题可以移动整节，右键可复制、删除或升降级。每次调整都可以一次撤销。
- **直接导出 PDF。** 选择「文件 → 导出 PDF」，预览分页和可点击目录。可设置纸张、页边距、页眉页脚、页码、分级书签和另起一页的章节。

<details><summary>查看大纲与 PDF 导出界面</summary>

![在大纲里筛选标题、复制和调整整节内容](docs/images/outline.png)

![预览技术笔记的 PDF 页面，调整目录和分页](docs/images/pdf.png)
</details>

## 保存与恢复

- **自动保存到原文件。** 在「工具 → 设置」开启，停止输入 3 秒后写回已有权限的文件。默认关闭。清空全文、检测到外部修改或恢复旧稿时请手动保存。
- **只找回需要的段落。** 「文件 → 历史版本 → 对比当前」并排显示修改，勾选要恢复的部分。检查后按 Ctrl / ⌘ + S 确认，也可撤销。
- **换设备前备份草稿。** 「文件 → 草稿备份与恢复」可把多篇草稿保存为一个明文 `.moye.json`。恢复时新增独立草稿，保留同名原稿。外部图片和已保存的文件请单独备份。

<details><summary>查看历史版本对比和草稿备份</summary>

![勾选要恢复的路线，保留后来改过的日期](docs/images/history.png)

![选择需要备份的两篇草稿](docs/images/backup.png)
</details>

## 搜索、整理与编辑

| 需要做什么 | 怎样操作 |
| --- | --- |
| 搜索整份资料 | 按 Ctrl / ⌘ + Alt + F 打开「全文搜索」，查找文件夹里尚未打开的笔记和未保存的修改。按 ↑ ↓ 选择，Enter 跳到匹配处。 |
| 跳到另一篇笔记 | 用 Ctrl / ⌘ + K 插入相对链接，如 `[事务](./数据库.md#事务)`。阅读时单击，编辑时按住 Ctrl / ⌘ 单击。用 Alt + ← 和 Alt + → 后退、前进。 |
| 接着上次的位置写 | 重启后恢复标签、光标、滚动位置和折叠状态。桌面版还会重新打开上次的文件夹并展开原来的目录。 |
| 处理外部修改 | 其他程序修改了当前文件时，点「查看差异」逐处选用磁盘内容，也可以重新加载或另存。合并后按 Ctrl / ⌘ + S 写回。 |
| 整理带图文档 | 桌面版移动文档或目录前，可确认更新本地图片引用。跨目录另存时默认复制图片。导出 ZIP、HTML、PDF 或打印前会列出缺失的本地图片。 |
| 编辑代码块 | 按行号查看代码，点行数旁的箭头折叠。编辑和源码模式可切换语言，按 Enter 自动缩进。复制和导出都保留完整代码。 |

全文搜索最多显示 500 处匹配，文件夹搜索最多遍历 50,000 个条目，跳过大于 16 MiB 的磁盘文档。浏览器能否恢复文件夹和检测外部修改取决于文件系统权限。只导入文件清单时，下次需重新选择文件夹。详见[使用指南](docs/usage.md)和[更新说明](CHANGELOG.md)。

<details><summary>查看全文搜索结果和定位方式</summary>

![全文搜索显示匹配的文件、行列号和上下文](docs/images/search.png)
</details>

## 写作与整理

- 在表格里点单元格打开网格，增删行列、修改对齐方式，或从电子表格粘贴多行多列。
- 在文件树中点「+」新建文稿或目录。浏览器需要目录写入权限。移动和重命名请用桌面版，预览时可以取消、勾选更新或只变更位置。请手动核对跳过的文件和目录外的引用。
- 点标题旁的箭头收起一节，或选「视图 → 折叠全部标题」。保存、打印与导出保留全文。
- 行首输入 `/`，用中英文搜索 30 种模板。支持目录、脚注、YAML 头信息、高亮、上下标和提示块。[打开语法示例](docs/markdown-examples.md)

<details><summary>查看可视化表格编辑器</summary>

![在墨页中直接编辑表格单元格](docs/images/table.png)
</details>

## 试试这几件事

1. **打开文件夹。** 在文件树中选两篇笔记。标签会区分不同目录里的同名文档。关闭标签保留草稿，可从最近文档重新打开。
2. **写技术笔记。** 在新环境打开「技术笔记.md」，试试 19 种语言的代码高亮、一键复制、KaTeX 公式和 Mermaid 流程图。图表使用 beautiful-mermaid，支持常见语法，复杂图表请检查结果。
3. **粘贴一张图。** 桌面版默认将新图存到文档旁的同名 `.assets` 目录，新稿先嵌入，首次保存时再写出。可在「工具 → 设置」中选择直接嵌入。补回缺图后切回窗口，或选「工具 → 重新加载本地图片」。
4. **用键盘操作。** 按 F10 打开「文件」菜单，用 ← → 切换菜单、↑ ↓ 选择命令，按 Enter 执行，按 Esc 关闭。其他快捷键见「帮助 → 快捷键」。
5. **分享文档。** 需要继续编辑时，选「文件 → 导出 Markdown 压缩包」，连同解压后的 .assets 文件夹保留。只需阅读时，可选「导出 HTML」或「导出 PDF」。发出前请检查内容和图片。按 Ctrl / ⌘ + P 可打开系统打印。

<details><summary>查看公式、流程图和代码示例</summary>

![技术笔记](docs/images/tech.png)
</details>
<details><summary>查看深色模式</summary>

![深色模式](docs/images/night.png)
</details>

## 文件与隐私

- 桌面版支持按原路径打开 UTF-8 文本。保存前核对 SHA-256，先写临时文件再替换，发现版本冲突时暂停写回。其他进程仍可能在最后一次检查后写入。未修改时保留原字节，编辑混合换行的文本后采用首次遇到的换行格式。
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

墨页采用 [MIT 许可证](LICENSE)。第三方组件保留各自的许可，前端声明见「帮助 → 开源许可」，桌面依赖声明见发行包中的 THIRD-PARTY-NOTICES.txt。
