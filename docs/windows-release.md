# Windows 发布

在源码仓库根目录使用 Node.js 24、Git、Windows 自带的 tar.exe 和 .NET Framework 4 编译器。首次构建先运行 `npm ci`，之后运行 `npm run release`。

脚本会编译、运行测试、在新的时间戳目录里安装生产依赖并验证后端模块可以加载。新增源码文件应先加入 Git，发布脚本只收集 Git 已跟踪的源码所对应的编译文件。

生成的目录、ZIP 和同名的 `.zip.sha256` 位于 `release\`，均由 Git 忽略。可以用 PowerShell 的 `Get-FileHash` 核对 ZIP 的 SHA-256。脚本不会推送 Git 或上传 GitHub Releases。

目标电脑需要 Node.js 24 和已登录的 Codex CLI。解压整个 ZIP 后双击 `dist\bot-agent.exe`，终端显示后台日志。飞书需在目标电脑独立配置，详见 [飞书接入](feishu.md)。压缩包不包含原机器的会话、数据库或凭据。
