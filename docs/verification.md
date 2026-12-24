# 本机验证记录

日期：2026-12-10。项目：E:\projects\bot-agent。

## 环境

Node.js 24.15.0；codex-cli 0.146.0；沿用已登录 ChatGPT 账号。默认配置的 gpt-6.1-sol 在真实调用时被账号拒绝，故改为使用 model/list 目录默认 gpt-5.6-luna，真实推理成功。

## 对话约束

全部真实验证仅使用 同一个本机会话，名称“微信助理 · 本地验证”，cwd 为项目根目录。跨进程重启与后台服务均恢复同一个 ID。未 fork 或创建额外临时 chat。

App list_threads 查询返回 projectId=null，因此没有把 cwd 等同于侧栏归属。调用 move_thread_to_project 指向已有项目时，工具返回“MCP tool call requires approval, but approval policy is never”。侧栏归属尚待用户手动完成。

## 自动测试

npm.cmd test：6/6 通过。覆盖协议响应、失败与断开；入站重放及同文新消息；事项事务与工具调用幂等；中断不重放；唯一 thread 恢复失败不另建；跨 thread／turn 及迟到写入拒绝。测试使用模拟协议进程，不创建真实 chat。

## 真实 Codex 验收

1. 握手及 account/read 成功。
2. 第一次推理保留为 failed：配置模型不受账号支持，未创建事项。
3. 同一 chat 切换到目录默认模型，通过动态工具创建测试工单 #1，优先级 high。
4. 重启验证进程，同一 thread 为 #1 追加“重启恢复验收通过”，状态改为 done，读取详情成功。
5. 执行真实 web_search，run_events 中保存了 webSearch 事件、官方域名搜索结果及 URL，最终回答含 Markdown 来源。验证了搜索工具确实被调用；未据此宣称所有模型结论准确。
6. 再次启动后台服务，页面 API 通过同一 thread 查询 #1，返回 done 和上述备注。

## HTTP 与页面

GET / 返回页面；页面脚本语法通过。未授权 GET /api/state 为 403；恶意 Origin 为 403；空消息为 400；合法中文消息为 202；同 requestId 重放返回同一 Run，最终真实查询成功。

尚未进行浏览器视觉验收，未接入微信，未读取聊天或发送微信消息。

## 后台重启

通过 stop-local.ps1 正常停止，再通过 start-local.ps1 启动。服务 ready，thread ID 保持不变，工单 #1 仍为 done。再次调用启动脚本返回 Already running，没有重复启动 Worker。验证完成后保留服务运行，入口为 http://127.0.0.1:8787 。

## 微信接入预检（2026-12-10）

用户要求验证微信接入。本次未创建 Codex chat，后端继续复用原 thread。

- 本机微信 4.2.1.11 正在运行，存在非零窗口句柄；这不能证明已登录或可访问聊天控件。
- 本机助理 API 为 ready，原 thread ID 不变。
- 下载 wxauto4 41.1.7 的 Python 3.12 Windows wheel 到忽略目录 `.local/wheels`，仅检查发行元数据，没有安装或运行其中的界面操作。
- 发布者文档仍列出微信 4.1，免费版兼容至 4.1.8.107。不能把文档未列出 4.2 解释为实测不兼容，也不能宣称已经兼容。
- Computer Use 的 sky.list_apps 失败：`Computer Use native pipe is unavailable: failed to connect native pipe: 系统找不到指定的文件。 (os error 2)`。等待后重试、重置 JS 环境再初始化后重试，结果相同。
- 因原生界面通道不可用，本次未核实登录、联系人身份、入站消息、发送或自动回复。

新增环境预检脚本：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/check-wechat.ps1`。结果写入 `.local/wechat-preflight.json`，不打印令牌，不读取聊天，不发送消息；这只是环境预检，不是微信收发验收。

下一步需恢复 Codex App 的 Computer Use 原生连接，再验证微信窗口与联系人；真实发送前明确指定测试目标和测试内容。不要通过降级、付费或另一条未验证的界面自动化路径假装已经排除上述阻塞。

资料：https://docs.wxauto.org/docs/install.html ，2026-12-10 读取。

## 直接 wxauto 登录状态探测（2026-12-10 16:20）

用户明确要求直接使用 wxauto，不再依赖 Codex Computer Use。已在项目 Python 3.12 虚拟环境安装 wxauto4==41.1.7 及依赖，新增 requirements-wechat.txt 和 scripts/probe-wxauto.py。

执行 `.venv\Scripts\python.exe scripts/probe-wxauto.py`：导入成功，但 `WeChat(debug=False, resize=False)` 初始化失败，异常为“未找到已登录的客户端主窗口”，未能执行 IsOnline。报告保存至 `.local/wxauto-login-check.json`。未调用联系人、消息读取、发送或登录操作。

进一步仅枚举微信进程的窗口类型：存在可见、未最小化的窗口，类名 Qt51514QWindowIcon。此结果只能证明窗口存在，不能证明已登录，不能据此认定 4.2 一定不兼容。当前可能是登录状态或新版窗口识别差异，仍待核实。

wxauto 连接已登录的桌面客户端，不代替手机扫码／登录确认。需先确认客户端已经进入会话列表，再继续兼容性及收发验证。后端仍保留原项目、原验证 thread。

## 进入会话列表后再次验证（2026-12-10 16:27）

用户确认微信已进入会话列表后，重新使用 wxauto4 41.1.7 探测，仍在初始化阶段报“未找到已登录的客户端主窗口”，未能进入 IsOnline。

进一步仅读取窗口控件的类名和类型，没有读取消息或联系人。可见微信主窗口存在：Win32 类名 Qt51514QWindowIcon，与 wxauto 的 _win_cls_name 相同。wxauto 的 UIA 主控件预期为 mmui::MainWindow，实际窗口 UIA 类名为 Qt51514QWindowIcon，直接子控件是 PaneControl（Qt51514QWindowIcon、MMUIRenderSubWindowHW）。使用公开 WeChatMainWnd(hwnd=实际句柄, resize=False) 直接绑定后，exists() 报“对象没有 control 属性”。这表明当前环境下默认窗口发现及显式句柄绑定均未成功，提示控件适配／可访问性问题；尚未独立证明所有微信 4.2 环境都不兼容。

探测脚本现显式设置 start_listener=False、ads=False、resize=False，失败时保存不含聊天内容的控件诊断。最新结果位于 .local/wxauto-login-check.json。没有调用消息读取或发送，没有创建新 chat。下一步应调查微信 4.2 的 UIA 暴露与桥接适配，无需反复要求用户重新登录。

## 讲述人开启后的对照验证（2026-12-10 16:40）

用户手动开启讲述人后重新运行探测，确认 Narrator.exe 正在运行。wxauto 初始化仍报“未找到已登录的客户端主窗口”，显式 hwnd 绑定仍报缺少 control 属性。

进一步递归枚举微信窗口的 UIA 控件类名、类型和子节点数量（不读取文本），实际仅有三个节点：Qt51514QWindowIcon WindowControl，两个 PaneControl 子节点（Qt51514QWindowIcon 和 MMUIRenderSubWindowHW），两个子节点均无后代，遍历未截断。没有暴露预期的 mmui::MainWindow 或可用的搜索／聊天输入控件。记录保存至 .local/wechat-narrator-check.json。

结论：本机本次测试中，开启讲述人没有恢复微信的控件树，无法修复当前 wxauto4 41.1.7 与微信 4.2.1.11 的连接。用户可以关闭讲述人；后续需要评估支持该版本的桥接实现，或在用户明确选择后另行验证兼容客户端。没有发送或读取聊天消息，没有新建 chat。
