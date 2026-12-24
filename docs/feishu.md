# 飞书接入

独立模块位于 `src/channels/feishu/`。本机服务通过官方 Node SDK 建立出站长连接，无需公网回调。电脑需开机联网。没有配置文件时不加载 SDK，也不连接飞书。

## 首次配置

1. 在[飞书开发者后台](https://open.feishu.cn/app)创建企业自建应用，添加机器人能力。选择应用身份权限。私聊需要 `im:message.p2p_msg:readonly`，群聊需要 `im:message.group_at_msg:readonly`，回复需要 `im:message:send_as_bot`。无需读取全部群消息。
2. 启动 Bot Agent。双击 `scripts\Configure-Feishu.cmd`，输入凭证与基础信息中的 App ID 和 App Secret。密钥使用当前 Windows 用户的 DPAPI 加密，写入 `.local/feishu.json`。不要粘贴到聊天、日志或命令参数。更换应用时原授权列表自动重置。
3. 查看 `.local/background.json` 指向的 stdout 日志，确认出现「飞书长连接已就绪」。在事件与回调中选择长连接订阅，添加接收消息事件 `im.message.receive_v1`。配置可用范围并发布版本。外部群另需[开启对外共享](https://open.feishu.cn/document/develop-robots/add-bot-to-external-group?lang=zh-CN)。
4. 私聊机器人发送 `/id 自选核对码`。将机器人加入目标群后，用飞书的 @ 功能选中机器人，再输入 `/id 另一核对码`。核对码使用 6 到 32 个英文字母、数字、下划线或短横线。此命令只在本机记录识别信息，不回复、不给予权限。私聊核对码请勿发在群里。
5. 在项目根目录运行以下 PowerShell 命令。根据发送时间、应用 ID 和自己的核对码确认记录，只使用本人私聊的 openId 和预期群的 chatId。切勿直接信任最近一次记录。

```powershell
& ./scripts/configure-feishu.ps1 -ShowIds
& ./scripts/configure-feishu.ps1 -OwnerOpenId 'ou_替换为本人' -GroupChatIds @('oc_替换为目标群')
```

两种授权可单独设置。省略的选项保持原值，群列表整组替换。清空群授权用 `-GroupChatIds @()`，取消私聊授权用 `-OwnerOpenId ''`。保存后自动请求本机管理员接口重载。若正在执行，请待空闲后运行 `npm run feishu:configure -- -Reload`。停用用 `npm run feishu:configure -- -Disable`，确认重载成功后生效。

## 数据边界

个人专用群可单独授权只读任务查询。用 `& ./scripts/configure-feishu.ps1 -TaskReadGroupIds @('oc_目标群')` 设置已授权群的子集，传入空数组可撤销全部群的查询权。移除群或更换应用也会清除对应授权。授权按群生效，新加入的成员也能查看群内回复，邀请他人前请先撤销权限。

在该群 @ 机器人发送「当前任务进度」「未完成任务」「已完成任务」「任务列表 第 2 页」「搜索任务 体检」或「任务 #1」。数据直接读取本机任务表，详情包含描述和最近三条备注。查询不调用大模型，不开放工单、个人聊天、私人记忆或写入权限。

- 私聊仅接受指定本人消息。复用个人助理的 Web 默认聊天、记忆和队列。变更提案仍需到 Web 核对。
- 私聊和群聊中，含多列表格的回复优先使用 12px Markdown 卡片。任务列表仅在本页有截止日期时展示截止列。卡片格式被拒绝（230001 或 230099）时回退到普通[飞书富文本消息](https://open.feishu.cn/document/server-docs/im-v1/message-content-description/create_json?lang=zh-CN)，富文本返回 230001 时改发纯文本，超时不重发。长消息截取前 3000 字。显示效果取决于客户端版本。
- 群内所有成员均可在已授权群中明确 @ 机器人进行问答。每群独立模型会话，不调用个人上下文构建器、记忆或工单工具。发送给模型的内容包括群问题，该群的历史可能影响后续回复。建议先在小范围测试群验证。
- 本地 `.local/feishu.sqlite` 保存获准的消息、回答、处理状态、消息与会话编号，`.local/feishu-discovery.jsonl` 保存识别记录。这些文件未加密，独立于原助理库，不在原数据库备份范围内，不提交 Git。群问答不进入个人 Web 聊天。
- 同一应用和消息编号只处理一次。重启时中断的群请求及发送结果不确定的回复不自动重放，避免重复发言。可另发新问题。未授权私聊、非白名单群、非文本和普通群消息不会进入问答队列。
