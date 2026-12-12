# 桌面构建

在项目根目录执行。日常使用无需这些开发工具。

### Windows x64

安装 Node.js 24、Rust MSVC 工具链、Visual Studio C++ Build Tools 和 Windows SDK。关闭旧版墨页后，在 PowerShell 执行 `./desktop/build.ps1`。脚本会安装项目依赖，运行测试，构建包含前端资源的原生程序，再把程序和文件关联脚本复制到项目根目录。可用 `-SkipInstall` 复用现有 node_modules。

`desktop/association/test.ps1` 使用模拟注册表检查候选程序登记、路径引号、其他程序信息保留和取消注册。构建不会改动当前用户的注册表。运行发行包里的「注册打开方式.cmd」才会在当前用户下登记候选程序。可使用 `MoyeAssociation.ps1 -Action Register -NoSettings` 跳过显示设置页。Windows 的默认应用由用户选择。

### macOS

见 [macOS 构建与关联](macOS.md)。`墨页.command` 只用于可选的浏览器版。

### 发行

构建完成后，用 Python 3 生成依赖许可清单和发行包。

```powershell
python desktop/notices.py --target x86_64-pc-windows-msvc --output THIRD-PARTY-NOTICES.txt
python desktop/package.py
```

当根目录的开发版正在使用时，可用 `python desktop/package.py --exe <路径>` 指定另行编译的 Windows 可执行文件。脚本将 Windows 版、离线浏览器版和源码打包到 `output/packages/`。前两种包内的 `使用说明.txt` 由 [docs/usage.md](../docs/usage.md) 自动生成，源码包只保留 Markdown 原稿。macOS 原生包由 Mac 构建脚本单独生成。在 GitHub Actions 手动运行 Build Moye 可以构建两个桌面版本。勾选 draft 后，工作流在浏览器测试和两个平台的构建都通过时创建未公开的发行草稿，供维护者检查。

详见[发行流程](../docs/releasing.md)。修改版本号时同步更新 package.json、package-lock.json、Cargo.toml、Cargo.lock、tauri.conf.json 和用户文档。检查发行附件后再发布，并在同一提交手动运行 Publish Moye site。网站可通过 `npm run build` 和 `npm run site` 构建到 `output/pages/`。工作流仅上传该目录。
