# 本机 Codex 验证阶段架构

> 本文记录旧验证版架构。新方案见 [内核设计 1.0](core-v1.md)。

基线：2026-12-10。按用户最新指令，先使用本机 codex app-server 验证，再接个人微信；替代此前先接独立模型／搜索 API 的实施顺序。

## 部署与唯一 chat

```text
本机验证页面（之后增加微信消息桥）
              |
    127.0.0.1:8787 本机 API
              |
     SQLite 持久消息与串行 Worker
              |
   Codex app-server（stdio JSON-RPC）
       |                   |
 内置 web_search       assistant_items 动态工具
                           |
                    事项事务与变更记录
```

Node.js 24 内置 HTTP、SQLite 和子进程能力，无第三方 npm 运行依赖。数据位于本项目 `.local/assistant.sqlite`。Codex 使用当前本机登录与配置；项目 cwd 始终为 E:\projects\bot-agent。

只创建一次“微信助理 · 本地验证”。数据库保存 thread ID，后续执行 thread/resume；失败不回退 thread/start，不 fork，不运行子代理。CLI 验证与网页共用固定锁端口 18787，禁止同时成为该 thread 的两个 Worker。单个服务内消息逐条执行。

App 中的显式项目归属与 cwd 不是同一字段：本次移入项目请求被工具权限阻止，必须手动完成侧栏归属；不能假装仅设置 cwd 就已移入项目。

## 运行协议

用本机 CLI 0.146.0 生成的版本化协议校验参数。连接 initialize / initialized，account/read 核实登录，model/list 选择默认模型。模型目录并不保证真实推理权限，错误原样记录。

thread/start 注册 assistant_items；恢复同一 thread 后沿用持久化动态工具。收到 item/tool/call 时验证 thread、turn、工具名和当前 Run 状态，然后执行事务，回传 success 及实际结果。普通推理返回 turn/completed，只有 completed 才记成功，错误与中断单独记录。

只使用 read-only 文件沙箱，关闭 shell_tool、apply_patch_freeform 和 apps 功能；指令限制为搜索和本地事项工具。没有实现通用执行审批，不支持的服务器请求返回错误，不自动批准命令。这个验证版本仍沿用本机 Codex 配置，不能作为向不可信用户开放的安全边界。

## 对话与数据

| 数据 | 用途 |
| --- | --- |
| settings | 唯一 thread ID |
| messages | 入站文字和最终答复 |
| runs | 请求幂等标识、状态、thread/turn、结果、错误 |
| items | 类型 task/ticket、标题、描述、状态、优先级、截止日期 |
| item_events | 创建、补充、更新历史 |
| tool_calls | 调用幂等标识、参数、事务返回 |
| run_events | 答复、真实搜索与动态工具事件 |

App 自己持久保存交流记录及任务事实，Codex thread 承担当前模型的历史与压缩。跨模型供应商切换、App 自己的上下文摘要器尚未实现。

事项默认 pending，可改为 in_progress、done；类型区分任务与工单，共享事项服务。创建、更新和备注保留变更记录。不提供删除。编号不明确时应先查询；有多个候选则询问。日期采用 Asia/Shanghai，返回具体 YYYY-MM-DD。

## 可靠性

请求编号唯一：同一消息重试不会再次入队，同文但不同请求编号分别处理。请求编号冲突会报错。事项写入、变更记录和工具幂等结果在同一数据库事务中提交。

只有当前运行中的 Run 可接受新的工具写入；迟到调用拒绝。工具调用重放返回先前结果。Run 完成后保存最终回复，不拿模型的“已完成”措辞替代数据库写入证据。

启动时将上次 running 标记 interrupted，不自动重放；queued 保留。用户应先核查事项，再决定是否重新提问。中断可能发生在事项已写入、最终答复尚未保存之间，因此不能把失败等同于没有副作用。

五分钟执行超时后请求中断并停止继续派发，避免向实际状态不明的 thread 发送新轮次。页面关闭不影响 Worker。重启失败不删除历史。

当前只支持正常停止后重启恢复，不支持接管另一客户端中正在进行的 turn。不要同时在桌面 chat 和本地验证页发送指令。

## 访问与呈现

仅绑定 127.0.0.1。接口需要随机 Bearer token，并校验 Host、Origin；token 放在本机页面及忽略的运行元数据中。页面把用户和模型文字按文本呈现，只将 http/https Markdown 来源转换为安全外链。

本机部署仍会通过 Codex 发送提示词和搜索请求到远程服务，不是离线模式。API、SQLite、日志不应对其他用户共享。

## 后续微信接入

本机微信版本为 4.2.1.11；候选 wxauto 的免费兼容表此前仅列出至 4.1.8.107，尚未验证。待独立验证身份识别、入站新消息、去重及指定会话收发后，微信桥接再使用同一后端。正式微信阶段还需渠道绑定、持久 outbox、发送状态不明核实；本阶段未实现这些能力。
