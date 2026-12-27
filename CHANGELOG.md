# 墨页更新记录

## [v0.9.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.9.0) · 2026-12-28

这一版方便把带图笔记交给别人继续编辑，也方便整理自己的文件夹。移动或重命名文档前可以核对哪些链接会变，写作中断后可以直接回到最后一次修改的位置。

[使用指南](docs/usage.md) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.9.0/docs/privacy.md)

### Markdown 打包迁移

- 选择「文件 → 导出 Markdown 压缩包」，核对图片和缺图清单。桌面版可选保存位置，浏览器版会请求下载 ZIP。使用浏览器时，可以从已打开的文件夹中选择文稿，或用「工具 → 关联图片文件夹」指定图片来源。
- 解压后将 `笔记.md` 和随附的 `笔记.assets` 放在一起。相同内容的图片只存一份，同名的不同图片会加序号。支持提取可识别的嵌入图。只在包内改写图片路径，原稿和编辑区保持不变。
- 压缩包包含本篇未保存的修改，不包含其他文档和历史。网络图片保留原网址。缺图可取消后补齐，继续导出则保留相应原引用。单图上限 16 MiB，打包内容和 ZIP 各最多 96 MiB。分享前请核对文字和图片。

[查看打包清单](https://github.com/xu-mengnan/Moye/blob/v0.9.0/docs/images/bundle.png)

### 文档链接自动维护

- 在桌面版文件树中移动或重命名文档或目录时，预览哪些文稿、哪些行需要调整。可以逐篇勾选、只调整位置或取消操作。例如把 `路线.md` 移到「归档」时，指向它的 `路线.md#地图` 可更新为 `./归档/路线.md#地图`。随文稿移动的相对文档链接和图片路径也会调整。
- 磁盘原文和未保存的草稿分别更新。只将选中文稿的路径变化写回磁盘，预览后发生冲突的文稿会跳过并提示。单次最多检查 5,000 个条目，未加载的文档最多 16 MiB。跳过的文件和目录外的引用请手动核对。
- 在桌面或浏览器版选「工具 → 检查文档链接」，按找不到文档、找不到章节或未能核实筛选，点击结果定位原文。打开文件夹可检查最多 50,000 个条目，未打开时检查当前文稿。只读检查，不访问网络。

[查看重命名前的预览](https://github.com/xu-mengnan/Moye/blob/v0.9.0/docs/images/link-review.png)

### 快速打开与最近编辑位置

- 在侧栏点击「快速打开」，或按 Ctrl / ⌘ + Alt + O。按文件名或路径模糊查找，用 ↑ ↓ 选择，按 Enter 打开。只枚举文件名和目录，最多扫描 50,000 个条目，显示前 100 项。
- 按 Ctrl / ⌘ + Shift + Backspace 回到上次实际修改文字的位置。「搜索 → 最近编辑位置」保留最多 40 处，滚动和切换文稿不新增记录。
- 「文件 → 固定文档」可把常用笔记放在最近文档顶部。桌面版还可在资源管理器或访达中选中当前文件。浏览器占用快捷键时，可从「文件」和「搜索」菜单操作。

[查看快速打开](https://github.com/xu-mengnan/Moye/blob/v0.9.0/docs/images/quick.png)

### 升级与兼容性

原文件、草稿和历史无需迁移。旧版在移动后处理图片引用，本版在移动前一并预览文档链接和图片路径。通过墨页以外的程序移动文件时，请用链接检查查找失效项。请先备份重要文件。需要回退时保存修改并退出程序，再换回 [v0.8.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.8.0)。回退程序不会撤销文件移动或已写入的路径变化。

### 下载与安装

- [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.9.0/Moye-Windows-x64.zip) 解压后运行 `墨页.exe`，需要 WebView2。
- [macOS 13 及以上](https://github.com/xu-mengnan/Moye/releases/download/v0.9.0/Moye-macOS-universal.zip) 兼容 Apple Silicon 与 Intel，解压后将 `墨页.app` 拖入「应用程序」。
- [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.9.0/Moye-Offline.html) 下载后用现代浏览器打开。
- [SHA-256 校验清单](https://github.com/xu-mengnan/Moye/releases/download/v0.9.0/SHA256SUMS.txt) 用于核对以上三个文件。

Windows 版未做商业代码签名，macOS 版使用临时签名，未经 Apple 公证。[查看全部改动](https://github.com/xu-mengnan/Moye/compare/v0.8.0...v0.9.0)

## [v0.8.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.8.0) · 2026-12-27

这一版方便整理和分享长篇文稿。可以在大纲里把一节连同正文和子章节移到新位置，再直接导出带页码、可点击目录和分级书签的 PDF。桌面版与浏览器版都可以离线完成。

[使用指南](docs/usage.md) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.8.0/docs/privacy.md)

### 导出 PDF

- 在「文件 → 导出 PDF」查看分页预览。用箭头或页码框切换页面，点「适合宽度」放大查看。可以设置纸张、横竖方向、字号和四边页边距。桌面版可选保存位置，浏览器会请求下载。原有打印入口改名为「系统打印」，快捷键仍是 Ctrl / ⌘ + P。
- 勾选目录后，墨页按所选标题层级生成带页码的目录，点击可跳转。原文已有的 `[TOC]` 不会重复显示。PDF 书签独立于目录，保留标题层级。可在页眉和页脚使用文档标题、当前章节、页码和总页数，也可以按层级或指定章节另起一页。
- 代码按页面宽度换行，表格跨页时重复表头，超高图片等比缩小。正文可搜索和复制，公式和图表以图片嵌入。排版依赖本机可用字体，网络图片需允许跨域读取。分享前请核对预览和缺图提示。单份 PDF 上限为 96 MiB。

[查看 PDF 导出示例](https://github.com/xu-mengnan/Moye/blob/v0.8.0/docs/images/pdf.png)

### 大纲搜索与章节整理

- 点击「文档大纲」旁的放大镜，或按 Ctrl / ⌘ + Shift + H。按关键词和标题层级筛选，用方向键选择，按 Enter 跳转。
- 在编辑或源码模式下拖动标题，整节会随之移动。右键或点击「…」可以复制原文、创建章节副本、与同级章节交换位置、删除整节或调整标题级别。每次修改均可一次撤销。
- 操作范围包含未在筛选结果中显示的子章节。阅读模式可以搜索、跳转和复制。引用和列表内部的标题只支持跳转。含有同名标题时，请检查调整后的手写锚点。

[查看大纲操作示例](https://github.com/xu-mengnan/Moye/blob/v0.8.0/docs/images/outline.png)

### 四项修复

- 等待自动保存时取消另存为，原来的自动保存会重新计时。因冲突、恢复旧稿等原因暂停的文稿仍需手动确认。
- 阅读包含大量标题的长文时，滚动到文末不再为每个标题重复查找对应的大纲项。
- 从最近文档创建副本时保留相对路径图片的来源。桌面版把副本保存到其他目录时可复制图片。浏览器中，解除一个副本的图片关联不会影响原稿。
- 修复手写锚点在阅读时能跳转、导出 HTML 后失效的问题。例如 `[查看](#API)` 可以跳到 `## API`，也支持带空格的标题。

### 升级与兼容性

文稿、草稿和历史记录无需迁移。导出 PDF 不修改原文件。大纲编辑会修改正文，开启自动保存后，修改会按原设置写回。请先保存重要文稿并备份图片。需要回退时，保存修改、退出程序，再替换为 [v0.7.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.7.0) 的文件。回退程序不会撤销已写入磁盘的修改。

### 下载与安装

- [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.8.0/Moye-Windows-x64.zip) 解压后运行 `墨页.exe`，需要 WebView2。
- [macOS 13 及以上](https://github.com/xu-mengnan/Moye/releases/download/v0.8.0/Moye-macOS-universal.zip) 兼容 Apple Silicon 与 Intel，解压后将 `墨页.app` 拖入「应用程序」。
- [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.8.0/Moye-Offline.html) 下载后用现代浏览器打开。
- [SHA-256 校验清单](https://github.com/xu-mengnan/Moye/releases/download/v0.8.0/SHA256SUMS.txt) 用于核对以上三个文件。

Windows 版未做商业代码签名，macOS 版使用临时签名，未经 Apple 公证。[查看全部改动](https://github.com/xu-mengnan/Moye/compare/v0.7.0...v0.8.0)

## [v0.7.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.7.0) · 2026-12-19

这版集中改进保存与恢复。写作时可以让墨页自动保存原文件。误删一段话后，可以从旧稿中只取回这一段，保留后来改过的其他内容。换电脑前，还可以一次备份多篇本地草稿。

[使用指南](docs/usage.md) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.7.0/docs/privacy.md)

### 自动保存到原文件

- 桌面版和支持文件写入的浏览器可在「工具 → 设置」开启，默认关闭。点击「应用」后，从下一次编辑起，停止输入 3 秒自动尝试写回已有权限的文件。新稿请先手动保存，单纯打开文稿不会写回。
- 原文件被其他程序修改、文件权限失效或写入失败时暂停，保留编辑内容。检查后请主动保存。后台不会弹出另存对话框或下载副本。清空整篇文稿或只留下空白时，需手动保存。
- 修复了浏览器首次保存新稿后因默认换行格式而误判外部修改的问题。浏览器在提交写入前会再次核对原文件。其他程序仍可能在最后一次检查后写入。

### 历史版本对比与选择性恢复

- 桌面版和浏览器版都可以在「文件 → 历史版本」翻页预览全文，解决了以往只能看到前 8,000 个字符的问题。选择「对比当前」，逐处勾选后点「恢复所选」。例如，勾选早先写的出发地点，保留后来改过的返程日期。单行差异会标出改动范围。
- 预览仍可整篇恢复。差异按行分组，超过 15 万行的文稿合为一处。恢复到编辑区后可一次撤销，自动保存会暂停，核对后按 Ctrl / ⌘ + S 写入文件。

[查看恢复示例](https://github.com/xu-mengnan/Moye/blob/v0.7.0/docs/images/history.png)

### 草稿备份与恢复

- 在「文件 → 草稿备份与恢复」勾选本地草稿和未写回的文稿，点击「备份所选」。桌面版请另选新文件名，浏览器版会请求下载。
- 选择「从备份恢复」并打开 `.moye.json`，勾选需要的文稿。导入会创建独立草稿，同名时自动改名，原稿与磁盘文件保留。
- 每份明文备份上限为 1,000 篇、64 MiB，包含正文和嵌入图片。备份不包含历史记录和文件权限。请妥善保管备份，另行复制外部图片和已保存的文件。

[查看备份示例](https://github.com/xu-mengnan/Moye/blob/v0.7.0/docs/images/backup.png)

### 升级与兼容性

原有 Markdown、草稿和历史记录无需迁移，自动保存需自行开启。桌面版、离线 HTML 和在线版分别保存本地数据。升级前请保存重要文稿并备份图片。回退到 [v0.6.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.6.0) 前请先保存修改并退出。旧版不能直接导入新备份，已经写入磁盘的修改也不会随回退撤销。

### 下载与安装

- [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.7.0/Moye-Windows-x64.zip) 解压后运行 `墨页.exe`，需要 WebView2。
- [macOS 13+](https://github.com/xu-mengnan/Moye/releases/download/v0.7.0/Moye-macOS-universal.zip) 解压后将 `墨页.app` 拖入「应用程序」。
- [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.7.0/Moye-Offline.html) 下载后用现代浏览器打开。

Windows 版未做商业代码签名，macOS 版采用临时签名，未经 Apple 公证。请核对 [SHA-256 校验值](https://github.com/xu-mengnan/Moye/releases/download/v0.7.0/SHA256SUMS.txt)。

[完整代码变更](https://github.com/xu-mengnan/Moye/compare/v0.6.0...v0.7.0)

## [v0.6.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.6.0) · 2026-12-13

常用操作从右上角的「…」移到了窗口顶部。现在可以从「文件」找回历史版本，从「视图」折叠长文，也可以按 **F10** 打开菜单，用方向键选择命令。

[在线体验](https://xu-mengnan.github.io/Moye/editor/) · [使用指南](docs/usage.md) · [反馈](https://github.com/xu-mengnan/Moye/issues/new/choose)

### 顶部菜单栏

在桌面版和浏览器版中，点击菜单名打开下拉菜单，鼠标移到另一个菜单名上即可切换。用键盘时，按左右方向键切换菜单，上下方向键选择命令，Enter 执行，Esc 收起。部分系统或浏览器会占用功能键，此时可直接点击菜单。

- **文件**。打开文件或文件夹、保存、另存为、查看历史版本、导出 HTML 或打印为 PDF。浏览器版还可以下载 Markdown 副本。选定文件夹后，收起的侧边栏会自动展开，显示文件树。
- **编辑**。撤销、重做，给选中文字加粗或加斜体，也可以插入链接、图片、表格和代码块。阅读模式下编辑命令不可用。
- **视图**。切换主题、侧边栏和专注模式，调整字号，折叠或展开全部标题。进入专注模式后菜单栏会隐藏，按 Esc 返回。
- **搜索**。在当前文档查找与替换，或打开全局搜索查找多篇文稿。
- **工具**。打开设置、检查外部修改或处理本地图片。可用命令取决于当前文档的位置和访问权限。
- **帮助**。查看快捷键和开源许可。

[查看菜单栏与编辑界面](https://github.com/xu-mengnan/Moye/blob/v0.6.0/docs/images/day.png) · [查看深色模式](https://github.com/xu-mengnan/Moye/blob/v0.6.0/docs/images/night.png)

### 白底墨羽图标

Windows、macOS 和浏览器版统一使用白底墨羽图标。Windows 资源管理器可能暂时显示缓存的旧图标，不影响文档打开和保存。

### 升级与兼容性

- 原有格式工具栏、「编辑 / 源码 / 阅读」按钮和快捷键继续保留。文件树和最近文档行尾的「…」仍用于操作对应的文件或目录。
- 文档格式、草稿存储位置和默认设置未变，无需迁移。升级前请将重要草稿保存到文件，退出旧版后再替换程序。桌面版、离线 HTML 和在线版的本地数据各自独立。
- 如需回退，保存修改并退出后换回 [v0.5.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.5.0)。旧版仍从右上角的「…」打开更多操作。

### 下载与安装

| 平台 | 安装方式 |
| --- | --- |
| [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.6.0/Moye-Windows-x64.zip) | 解压到固定目录，运行 `墨页.exe`。需要系统 WebView2。可选运行 `注册打开方式.cmd` 登记打开方式。 |
| [macOS 13+](https://github.com/xu-mengnan/Moye/releases/download/v0.6.0/Moye-macOS-universal.zip) | Apple Silicon 与 Intel 通用版。解压后把 `墨页.app` 拖入「应用程序」。 |
| [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.6.0/Moye-Offline.html) | 下载后用现代浏览器打开。保存受浏览器权限限制，必要时下载副本。 |

Windows 版未做商业代码签名，macOS 版采用临时签名，未经 Apple 公证。请核对下载来源和 [SHA-256 校验值](https://github.com/xu-mengnan/Moye/releases/download/v0.6.0/SHA256SUMS.txt)。若系统限制运行，可使用浏览器版或[从源码构建](https://github.com/xu-mengnan/Moye/blob/v0.6.0/desktop/README.md)。

[完整代码变更](https://github.com/xu-mengnan/Moye/compare/v0.5.0...v0.6.0) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.6.0/docs/privacy.md)

## [v0.5.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.5.0) · 2026-12-12

打开笔记文件夹，按 **Ctrl + Alt + F** 就能在还没打开的文稿里查找正文。沿着链接跳到另一篇笔记的具体章节，按 **Alt + ←** 回到刚才读到的地方。写代码时，围栏顶部可以切换语言或收起整段代码。

[在线体验](https://xu-mengnan.github.io/Moye/editor/) · [使用指南](docs/usage.md) · [反馈](https://github.com/xu-mengnan/Moye/issues/new/choose)

### 全文搜索

- 点击侧栏「全文搜索」，或按 Ctrl + Alt + F（macOS 为 ⌘ + Option + F）。搜索范围可选当前文件夹、已打开文稿或两者。有未保存修改时优先搜索编辑区中的文字。
- 结果显示文件路径、行列号和上下文。用 ↑ ↓ 选择，按 Enter 跳转并选中匹配内容。搜索可以中途停止，也可以查看跳过文件的原因。
- 文件夹搜索最多遍历 50,000 个条目，跳过超过 16 MiB 的磁盘文档，最多显示 500 处匹配。Ctrl / ⌘ + F 仍用于当前文档的查找和替换。

[查看全文搜索示例](https://github.com/xu-mengnan/Moye/blob/v0.5.0/docs/images/search.png) · [查看代码块工具栏](https://github.com/xu-mengnan/Moye/blob/v0.5.0/docs/images/tech.png)

### 跨文档跳转

- 修复了插入本地文档链接时误加 `https://` 前缀、阅读时无法打开相对链接的问题。按 Ctrl / ⌘ + K 可以输入相对路径和章节锚点，支持中文文件名。
- 例如，在首页写入 `[看事务](./数据库/MySQL.md#事务)`。阅读时单击链接，编辑时按住 Ctrl / ⌘ 单击。第二个同名标题可用 `#事务-1` 定位。若目标文件尚未授权，请手动选择它或打开包含两篇文稿的文件夹。
- 点击左上角的后退、前进箭头，或按 Alt + ← 和 Alt + → 返回原位置、再次前往目标。导出 HTML 时保留相对链接，分享时请一并提供目标文档。

### 图片检查与迁移

- 修复了桌面版补回图片后仍显示缺图的问题。切回墨页窗口会重试加载，也可选择「更多操作 → 重新加载本地图片」。导出 HTML 和打印前会列出未加载的本地图片路径，可以取消并修复。
- 桌面版跨目录另存时，默认将引用的本地图片复制到新文档同名的 `.assets` 目录并更新路径。原图和原文保留。图片复制失败时停止保存。取消勾选复制选项会保留原路径，换目录后请核对图片。
- 在桌面文件树中移动文档、移动目录或给目录改名后，墨页会列出需要更新图片路径的文档。**确认后仅将图片路径改动写入磁盘**，其他未保存的编辑仍在编辑区。停止检查或取消更新会保留文档原文，文件位置已经改变。
- 移动或改名目录时，检查范围包括当前文件树里尚未打开的文稿，最多检查 5,000 个条目，未加载的文档上限为 16 MiB。请自行核对跳过的文档和笔记间的普通链接。

### 恢复工作状态

- 重启后恢复上次的显示模式、标签、光标、滚动位置，以及标题和代码块的折叠状态。阅读模式单独记住折叠状态。
- 桌面版会重新打开上次的文件夹，保留已展开的目录。支持保存目录句柄的浏览器可在权限过期时点击「重新授权文件夹」。仅导入文件清单时需重新选择目录。主动关闭文件夹可取消下次恢复。

### 外部修改与冲突处理

- 在桌面版或已获得文件访问权限的浏览器中，当前文件被其他程序修改时，点击「查看差异」或「更多操作 → 检查外部修改」。可以逐处勾选要采用的磁盘内容，保留其余本地修改，也可以重新加载全部或另存副本。
- 点击「应用到编辑区」后可撤销。若要替换尚未保存的文字，墨页会先保留一份「合并前」草稿。处理保存冲突后，请核对结果，再按 Ctrl / ⌘ + S 写回文件。

### 代码块增强

- 围栏代码块显示行号，长行自动换行时沿用同一编号。点击代码块顶部的行数可收起或展开代码。折叠后仍能复制完整代码，打印与导出保留全文。行号和折叠控件不会写进 Markdown。
- 在编辑或源码模式用语言菜单切换高亮语言，修改会写入围栏起始行，支持撤销。在代码块中按 Enter 会延续缩进，左括号和 Python 冒号后会增加缩进，在成对括号之间回车会将右括号移到单独一行。

### 升级与兼容性

- 升级前请将重要草稿保存到文件，并备份文档及图片目录。退出旧版后再替换程序，已有 Markdown 文件无需转换。草稿和工作状态保存在本机，桌面版、离线 HTML 和在线版各自独立。
- 如需回退，请保存修改并退出，再换回 [v0.4.0](https://github.com/xu-mengnan/Moye/releases/tag/v0.4.0)。旧版无法恢复新增的工作状态。已确认的文件移动、路径修改和保存操作不会随程序回退而撤销。

### 下载与安装

| 平台 | 安装方式 |
| --- | --- |
| [Windows 10 / 11 x64](https://github.com/xu-mengnan/Moye/releases/download/v0.5.0/Moye-Windows-x64.zip) | 解压到固定目录，运行 `墨页.exe`。需要系统 WebView2。可选运行 `注册打开方式.cmd` 登记打开方式。 |
| [macOS 13+](https://github.com/xu-mengnan/Moye/releases/download/v0.5.0/Moye-macOS-universal.zip) | Apple Silicon 与 Intel 通用版。解压后把 `墨页.app` 拖入「应用程序」。 |
| [浏览器离线版](https://github.com/xu-mengnan/Moye/releases/download/v0.5.0/Moye-Offline.html) | 下载后用现代浏览器打开。保存受浏览器权限限制，必要时下载副本。 |

Windows 版未做商业代码签名，macOS 版采用临时签名，未经 Apple 公证。请核对下载来源和 [SHA-256 校验值](https://github.com/xu-mengnan/Moye/releases/download/v0.5.0/SHA256SUMS.txt)。若系统限制运行，可使用浏览器版或[从源码构建](https://github.com/xu-mengnan/Moye/blob/v0.5.0/desktop/README.md)。

[完整代码变更](https://github.com/xu-mengnan/Moye/compare/v0.4.0...v0.5.0) · [隐私说明](https://github.com/xu-mengnan/Moye/blob/v0.5.0/docs/privacy.md)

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
