# 墨页更新记录

## [v0.4.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.4.0) · 2026-12-12

现在可以直接点进表格改数据，在文件树中整理文稿，或者把暂时不读的章节收起来。输入半角 `/` 可以搜索并插入 Markdown 模板。

[在线体验](https://xu-mengnan.github.io/Moye/editor/) · [使用指南](docs/usage.md) · [语法示例](https://github.com/xu-mengnan/Moye/blob/v0.4.0/docs/markdown-examples.md) · [反馈](https://github.com/xu-mengnan/Moye/issues/new/choose)

### 可视化表格编辑

- 在「编辑」模式点击表格单元格，或点击工具栏的「插入表格」，在网格里直接输入。用 Tab 和 Shift + Tab 前后移动，按列设置左对齐、居中或右对齐。
- 从当前单元格向上或向下插入行，向左或向右插入列，也可移除多余的行或列。从电子表格复制多行多列，以制表符分隔的数据可以从当前格开始粘贴。
- 表格修改会写回 Markdown 正文，支持撤销和重做。关闭网格后仍可切换「源码」核对原文。按 Ctrl / ⌘ + S 才会保存到文件。超过 16,000 个单元格的表格请使用源码模式。

### 文件树管理

- 打开文件夹后，从目录旁的「+」或子目录菜单新建文档和文件夹。桌面版可通过行尾菜单或右键重命名、移动文档及整个目录，操作范围限于已打开的文件夹。
- 移动或改名后，已打开的标签、最近记录和恢复草稿会跟随新路径。未保存的文字仍在编辑区，保存前会继续检查文件版本。目标重名时停止操作，不覆盖已有内容。
- 浏览器支持目录写入并获授权时可以新建。仅导入文件列表时只读浏览目录。需要重命名或移动时，请使用桌面版。

### 标题折叠

- 点击正文标题旁的折叠控件可收起正文及下级章节，下一处同级或更高层级的标题仍然可见。从「更多操作」可一次折叠或展开全部标题。
- 在编辑或源码模式用 Ctrl / ⌘ + Alt + [ 折叠全部，用 Ctrl / ⌘ + Alt + ] 展开全部。通过大纲跳转时，隐藏目标的章节会自动展开。
- 折叠只改变显示，状态保留在当前会话中。保存的 Markdown、导出的 HTML 和打印内容保留全部章节。

### Markdown 语法补全

- 在编辑或源码模式的行首输入 `/`，按中文名称或英文缩写筛选 30 种模板。用方向键选择，Enter 或 Tab 插入，Esc 关闭。工具栏「补全」和 Ctrl + 空格也能调出候选。选区可直接套用高亮等格式，插入脚注会保留选中文字。支持单步撤销。
- 在代码围栏起始行输入语言前缀即可补全，例如 py 可补为 python。内置 19 种代码语言及 Mermaid，围栏内的正文不会弹出此菜单。
- 单独一行的 `[TOC]` 会按标题生成可点击目录。重名标题分别定位，修改标题后目录与大纲同步。脚注支持中文标签、自动编号、重复引用、缩进续段和从文末返回原位置。
- 新增 `==高亮==`、`x^2^`、`H~2~O` 和 NOTE、TIP、IMPORTANT、WARNING、CAUTION 提示块。阅读、打印、导出 HTML 时保留排版。
- 识别文首常用的 YAML 键值头信息。编辑时可见，阅读和导出时省略，不计入大纲及正文统计。不会解析为应用配置。

### 升级与兼容性

- 升级前请把重要草稿保存到文件并备份。退出旧版后再替换程序，桌面版、单文件浏览器版和在线版的草稿仍然分别保存在本机。
- 文件树操作直接改变磁盘上的名称和位置。移动整个目录时会带上目录下的所有内容，包括未在文件树中显示的文件。单独移动文档不会自动搬运图片，重命名和移动也不会重写相对链接。建议把文档与资源放在同一目录后整体移动，并核对引用。
- 已有文稿中的这些标记会按新规则显示。原 Markdown 保持原样，若想直接展示语法，可使用行内代码或围栏代码块。系统可能占用 Ctrl + 空格，此时可点击工具栏按钮。
- 「Markdown 速查表」增加示例。已有草稿库中的示例不会被覆盖。使用方法见[使用指南](docs/usage.md)。

### 下载与安装

| 平台 | 安装方式 |
| --- | --- |
| [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.4.0/Moye-Windows-x64.zip) | 解压到固定位置，运行 `墨页.exe`。需要系统 WebView2。可选运行 `注册打开方式.cmd` 登记打开方式。 |
| [macOS 13+](https://github.com/xu-mengnan/Moye/releases/download/v0.4.0/Moye-macOS-universal.zip) | Apple Silicon 与 Intel 通用版。解压后把 `墨页.app` 拖入「应用程序」。 |
| [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.4.0/Moye-Offline.html) | 下载后用现代浏览器打开。保存受浏览器权限限制，必要时下载副本。 |

Windows 版未做商业代码签名，macOS 版采用临时签名，未经 Apple 公证。请核对下载来源和 [SHA-256 校验值](https://github.com/xu-mengnan/Moye/releases/download/v0.4.0/SHA256SUMS.txt)。若系统限制运行，可选浏览器版或[从源码构建](https://github.com/xu-mengnan/Moye/blob/v0.4.0/desktop/README.md)。

[完整代码变更](https://github.com/xu-mengnan/Moye/compare/v0.3.0...v0.4.0) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.4.0/docs/privacy.md)

## [v0.3.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.3.0) · 2026-12-12

现在可以从文件树打开多篇笔记，在标签之间切换，或从历史版本中找回改写前的段落。技术文档新增代码高亮、公式和流程图，离线也能预览和导出。

[在线体验](https://xu-mengnan.github.io/Moye/editor/) · [使用指南](docs/usage.md) · [问题反馈](https://github.com/xu-mengnan/Moye/issues/new/choose)

### 升级与兼容性

- **从 v0.2.0 升级前先保存重要草稿。** 按 `Ctrl / ⌘ + S` 保存为文件，再退出旧版并替换程序。桌面版、离线 HTML 和在线版各自保存草稿与历史，不会自动同步。
- **桌面版新插入的图片默认单独存放。** 例如，在 `游记.md` 中粘贴图片后，墨页会在旁边创建 `游记.assets` 目录，正文使用相对路径。已有文档中的图片不会因升级而批量转换。要延续旧版行为，可在「设置 → 插入图片」选择「嵌入 Markdown」。

### 文件夹与标签页

- 点击侧栏「打开文件夹」或按 `Ctrl / ⌘ + Shift + O`，逐层展开文件树。可以刷新、切换或关闭文件夹，关闭文件夹后仍可编辑已经打开的文档。
- 同时打开多篇文稿时显示标签栏。同名文档会显示用于区分的上级目录。按 `Ctrl + Tab` 切换标签，按 `Ctrl / ⌘ + W` 或单击鼠标中键收起标签。
- 关闭标签会保留草稿，可从「最近文档」找回。重新启动后会恢复标签列表。部分浏览器会占用上述快捷键，可改用按钮。

### 保存提示与历史恢复

- 顶部区分「仅本地草稿」「未写入文件」和「已保存到文件」，窄窗口仍显示简短状态。桌面版退出时，写过内容的新稿也会提示保存，可选择「保存并退出」「仅保留本地草稿」或取消。
- 在「更多操作 → 历史版本」选择时间并预览，点击「恢复到编辑区」即可找回旧稿。恢复可撤销，确认后再按 `Ctrl / ⌘ + S` 写入文件。
- 历史记录默认开启，每篇最多保留 20 版，全部版本正文合计最多 100 MiB。外部图片不随历史备份。可在设置中停止记录，或在历史窗口中清除当前文档或全部文档的历史。

### 图片与分享

- 新稿的图片先嵌入正文，首次保存到磁盘时再把能识别的新图写入资源目录。单张新图上限为 4 MiB。目录写入失败时保留嵌入内容。浏览器版继续使用内嵌图片。
- **跨目录另存或分享时，请一起复制图片目录。** 另存不会自动搬运原有相对路径图片。撤销插入也不会删除已写入磁盘的图片。

### 代码、公式与流程图

- 为代码块标明语言，例如 `python`、`js` 或 `sql`，即可显示语法高亮。内置 19 种语言，编辑和阅读模式均可一键复制代码。
- 用 `$...$` 输入行内公式，用 `$$...$$` 输入独立公式。KaTeX 与字体随应用提供，无需联网加载。
- 在 `mermaid` 代码块中编写常用流程图、时序图等。渲染器支持部分 Mermaid 语法，未能渲染的图表会保留源码。
- 「更多操作 → 导出 HTML」会保留代码高亮、公式和成功渲染的图表，并嵌入已载入的本地图片。分享前建议打开导出文件核对。

### 下载与安装

| 版本 | 使用方法 |
| --- | --- |
| [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.3.0/Moye-Windows-x64.zip) | 解压到固定目录，运行 `墨页.exe`。需要系统 WebView2。可选运行 `注册打开方式.cmd`，将墨页加入右键「打开方式」。 |
| [macOS 13+](https://github.com/xu-mengnan/Moye/releases/download/v0.3.0/Moye-macOS-universal.zip) | Apple Silicon 与 Intel 通用版。解压后将 `墨页.app` 拖入「应用程序」。 |
| [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.3.0/Moye-Offline.html) | 下载单个 HTML 文件，用现代浏览器打开。保存取决于浏览器权限，无法写回时可下载副本。 |

Windows 版未做商业代码签名，macOS 版为临时签名，未经 Apple 公证。请核对下载来源和 [SHA-256 校验值](https://github.com/xu-mengnan/Moye/releases/download/v0.3.0/SHA256SUMS.txt)。若系统限制运行，可使用浏览器版或[从源码构建](https://github.com/xu-mengnan/Moye/blob/v0.3.0/desktop/README.md)。

墨页从本版起采用 [MIT 许可证](https://github.com/xu-mengnan/Moye/blob/v0.3.0/LICENSE)。[官网](https://xu-mengnan.github.io/Moye/) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.3.0/PRIVACY.md) · [完整代码变更](https://github.com/xu-mengnan/Moye/compare/v0.2.0...v0.3.0)

## [v0.2.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.2.0) · 2026-12-12

本版提供 Windows 便携版、macOS 通用版和单文件浏览器版。用墨页直接打开电脑上的 Markdown 文件，在同一栏里编辑和查看排版，无需注册或启动本地服务。

[本版使用说明](https://github.com/xu-mengnan/Moye/blob/v0.2.0/使用说明.txt) · [macOS 构建与文件关联](https://github.com/xu-mengnan/Moye/blob/v0.2.0/desktop/macOS.md)

### 升级与兼容性

首次公开发行。三个客户端各自保存草稿。请用磁盘上的 Markdown 文件在设备之间传递笔记。

### 打开与编辑

- 点击「打开」或按 `Ctrl / ⌘ + O` 选择一个或多个文件。Windows 还支持从资源管理器、右键「打开方式」和命令行打开文档，macOS 支持从访达打开。
- 桌面版按完整路径区分不同目录下的同名文档。在「最近文档」中悬停文件名可查看路径，选择记录时会重新读取磁盘内容，保留待恢复的修改。
- 在「编辑」中点进一行查看并修改 Markdown 标记，移开光标后查看排版。「源码」显示全部标记，「阅读」提供只读预览。三个视图共用同一份原文。
- 使用工具栏插入标题、列表、表格、引用、链接、图片和代码块。点击任务框切换完成状态，点击文档大纲跳转，按 `Ctrl / ⌘ + F` 查找与替换。支持撤销、重做、字号调整、深色主题和专注模式。

### 文件保存与草稿恢复

- 按 `Ctrl / ⌘ + S` 保存。首次保存新稿时选择位置，按 `Ctrl / ⌘ + Shift + S` 可另存为。支持 UTF-8 及带 BOM 的文本。桌面版保留未修改文件的原始字节，编辑混合换行文档后采用首次出现的换行格式。
- 桌面版保存前检查原文件是否被其他程序修改。检测到冲突时会提示另存，避免直接覆盖外部修改。正常保存时先在同一目录写入临时文件，再替换原文件。
- 已有文件存在未保存修改时，退出桌面版可选择写回、保留本地草稿或取消。若恢复时发现磁盘原文已变，未保存的不同内容会单独保留为恢复副本。
- **看到「草稿已保存」时，仍需主动保存到文件。** 草稿仅供本机恢复。更换设备、清理浏览器数据或升级前，请先保存重要文稿并备份。

### 图片与导出

- 桌面版可按文档位置读取 `fig/图.png`、`../images/cover.jpg` 等相对路径，支持 PNG、JPEG、WebP、GIF 和 AVIF，单张最多 16 MiB。浏览器版可在「更多操作」中手动关联图片文件夹。
- 直接粘贴、拖入或通过工具栏插入的新图片会嵌入 Markdown 正文，单张上限为 4 MiB。网络图片默认关闭，可在设置中开启。
- 从「更多操作」导出 HTML，可嵌入已载入的本地图片。选择「打印 / 导出 PDF」可使用系统打印面板另存为 PDF。

### 下载与安装

| 版本 | 使用方法 |
| --- | --- |
| [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.2.0/Moye-Windows-x64.zip) | 解压到固定目录，运行 `墨页.exe`。需要系统 WebView2。可选运行 `注册打开方式.cmd`，将墨页加入右键「打开方式」。 |
| [macOS 13+](https://github.com/xu-mengnan/Moye/releases/download/v0.2.0/Moye-macOS-universal.zip) | Apple Silicon 与 Intel 通用版。解压后将 `墨页.app` 拖入「应用程序」。 |
| [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.2.0/Moye-Offline.html) | 下载单个 HTML 文件，用现代浏览器打开。保存取决于浏览器权限，无法写回时可下载副本。 |

Windows 版未做商业代码签名，macOS 版为临时签名，未经 Apple 公证。请核对下载来源和 [SHA-256 校验值](https://github.com/xu-mengnan/Moye/releases/download/v0.2.0/SHA256SUMS.txt)。若系统限制运行，可使用浏览器版或[从源码构建](https://github.com/xu-mengnan/Moye/blob/v0.2.0/desktop/README.md)。
