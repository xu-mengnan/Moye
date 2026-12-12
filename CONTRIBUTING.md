# 参与墨页开发

可以从复现一个问题、补一条测试、改进文案或完善文档开始。参与讨论前请阅读[社区行为准则](CODE_OF_CONDUCT.md)。项目按 [MIT 许可](LICENSE)分发，提交前请确认你有权以该许可提供这些改动。

## 反馈与选题

- 先搜索[已有议题](https://github.com/xu-mengnan/Moye/issues)。同一问题可以直接补充复现条件。
- [报告问题](https://github.com/xu-mengnan/Moye/issues/new?template=bug_report.yml)时请写明版本、系统、使用的客户端以及最短复现步骤。请用虚构内容替换私人文档、用户名、路径和截图中的敏感信息。
- [提出功能建议](https://github.com/xu-mengnan/Moye/issues/new?template=feature_request.yml)时，可以附上当前操作和希望减少的步骤。涉及存储格式、文件权限或新增依赖的大改动，建议先讨论设计。可参考[路线图](docs/roadmap.md)。
- 涉及未授权访问或数据泄露的情况，请按[安全报告流程](SECURITY.md)私下反馈。

## 本地验证

使用 Node.js 24，在仓库根目录运行以下命令。

```sh
npm ci
npm test
npm run build
```

在独立的浏览器配置中打开生成的 `墨页.html`，用测试文档验证修改。构建还会生成供桌面版嵌入的 `dist/index.html`。请直接改 `src/` 下的源文件，构建产物无需提交。

自动化浏览器测试使用 Playwright。首次运行时安装匹配的 Chromium，构建前端后再运行测试。此测试会创建测试草稿并模拟部分桌面调用。

```sh
npx playwright install chromium
npm run test:browser
```

桌面端请先按[构建说明](desktop/README.md)准备 Rust 和系统工具链。构建前端后，可单独运行后端测试。

```sh
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

涉及编辑器或文件操作时，请在临时目录用副本测试。下面的检查点可按改动范围选用。

| 修改范围 | 建议验证 |
| --- | --- |
| 编辑与渲染 | 中文输入、撤销重做、切换编辑和阅读模式，检查源码是否保持原意 |
| 保存与恢复 | 新建后取消保存、外部修改冲突、恢复历史后再保存、UTF-8 BOM 与换行 |
| 工作区和图片 | 同名文档、切换文件夹、含空格的中文路径、导出 HTML 后检查图片 |
| 离线能力 | 断网运行，保持「加载网络图片」关闭，检查公式和图表 |

## 记录用户可见的改动

修改功能、快捷键、默认设置、存储位置或兼容性时，请同步更新[使用指南](docs/usage.md)，并将改动写入 [CHANGELOG.md](CHANGELOG.md) 的待发布部分。描述入口、使用方法、升级影响和已知限制。发布时按[发行流程](docs/releasing.md)整理为带版本号的条目。

## 提交合并请求

从 `main` 创建分支，每次尽量解决一个问题。修复缺陷时附上回归测试。新增依赖时同步提交对应锁文件，并检查许可文本能否进入发行包。

合并请求中请说明使用场景和验证结果，标注未测试的平台。界面调整可附脱敏截图。提交之前检查差异，避免把真实笔记、密钥和本机构建目录带入仓库。
