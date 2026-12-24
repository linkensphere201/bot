# 个人助理内核 1.0 · 技术设计

配套 [产品定义](mvp-v1.md) 与 [实施验收](delivery-v1.md)。下文为目标设计，字段和接口名是建议契约。沿用 Node.js 单体、SQLite 和一条持久 Codex thread。模块按职责拆分，首版同进程调用，复用现有队列与事务。

## 1. 边界和所有权

~~~text
Web → HTTP 适配器 → Assistant Core（命令、查询、权限、关联）
                       ├─ Conversation / Work / Artifact / Memory
                       ├─ Context Builder → 带来源的上下文
                       └─ Execution → Runtime → Codex app-server
                              ↑          ↓
                              └ 工具请求 → Policy → 领域服务
所有领域服务 → SQLite 仓储和事务 → 对外事件与查询视图
~~~

| 模块 | 负责 | 不允许做的事 |
|---|---|---|
| Assistant Core | 接收请求、确定工作归属、澄清、调度、汇总回执 | 将模型自然语言直接当作变更凭据 |
| Conversation | 主题、消息、回复引用、局部摘要、最近工作焦点 | 把一轮 Run 或底层 thread 当主题 |
| Work | Task、Ticket、关系、版本、备注、变更历史 | 按模型执行结果自动关闭业务事项 |
| Artifact | 成果、不可变版本、来源、关联消息和事项 | 覆盖旧版本或将未打开的链接标为已核实 |
| Memory | 记忆提取、审核、生命周期、检索和证据 | 保存普通密钥，或给自己增加权限 |
| Context Builder | 检索、裁剪、去重、生成模型输入和来源清单 | 越过作用域读取、将网页资料当作指令 |
| Execution | 排队、轮次、事件、取消、等待、恢复 | 在外部状态不明时重新执行写入 |
| Tool Registry / Policy | 工具描述、可用范围、参数校验、授权和幂等执行 | 信任模型提供的用户身份或批准标识 |
| Runtime | 能力声明、协议适配、规范化事件、错误及中断 | 持有应用的唯一历史或直接写业务表 |
| HTTP 适配器 | 身份、请求校验、状态码、分页和展示数据 | 通过界面位置、消息前缀推断写入对象 |

## 2. 一条请求如何处理

1. 由服务端绑定当前用户和项目，校验文本、请求编号和引用。读取原对象并校验归属。记录规范化请求和输入消息，同一事务创建 Run。请求编号重复且载荷相同返回原结果，任何引用、操作或文本变化都报冲突。
2. 明确的表单命令直接走领域服务，无需模型。自然语言先采用明确引用，再查当前工作焦点，最后做历史匹配。若用户明确开启新主题则分配应用 conversationId。没有指定主题的日常交流进入默认收件对话。跨主题候选仅供定位，未经确认不合并主题。
3. 目标缺失或多个候选且会影响结果时，返回 waiting_user，附可选对象、原因、续办编号。用户选择后重新校验，沿用原 Run 新增执行步骤。等待不占用执行器。
4. 取到执行权后重新读取动态状态，冻结本轮引用和版本，构造上下文。每个外部 turn 单独映射。同一时间只允许一个活动 turn。未匹配的通知先暂存，turn/start 返回后验证编号，冲突则停止派发和写入。
5. 工具请求校验活动项目、Run、turn、工具、作用域、操作和参数。允许则走领域事务，需确认则保存结构化提案，拒绝则返回原因。不得让模型阻塞等待真人点击，结束当前 turn 后再续办。
6. 收尾时基于已提交事件生成实际变更清单，保存最终答复、结果状态和来源。无最终文本不能静默显示成功。按需保存成果。摘要和候选记忆提取由可重放的本地作业完成，失败不回滚已完成的工作。
7. Web 读取结果。关闭页面不取消执行，重新打开按 requestId 或 runId 查状态。刷新、重连、查询详情均无业务写入。

### 输入示例

~~~json
{
  "requestId": "req_102",
  "text": "把这份报告转成验证任务",
  "conversationId": "c_7",
  "refs": {"replyToMessageId": 52, "artifactVersionId": "av_3"},
  "intent": "create_task"
}
~~~

intent 为可选的交互提示，不构成授权。引用缺失或越界时不能悄悄退回“最新一条”。对比两份报告时允许引用列表。事项更新须带目标及预期版本，过期返回当前版本供核对。

### 应用服务接口与 HTTP 映射

| 内核操作 | 建议入口 | 行为 |
|---|---|---|
| submit / lookup | POST /api/messages、GET /api/requests/:id | 兼容旧文本请求，返回 runId、conversationId、status 和引用 |
| listConversations / history | GET /api/conversations、GET /api/conversations/:id/messages | 按游标分页，指定消息可定位上下文 |
| inspect / events | GET /api/runs/:id、GET /api/runs/:id/events?after= | 提供阶段、结果、失败原因和实际变更。过滤内部推理及敏感字段 |
| respond / cancel / retry | POST /api/runs/:id/respond、/cancel、/retry | 补充或确认、撤销、核查后创建关联的新 Run |
| searchItems / item | GET /api/items、GET /api/items/:id | 按类型、状态、关键词、截止日筛选，详情包含备注和关联 |
| commitCommand | POST /api/commands | 有类型的事项、成果、记忆命令，共用校验、权限、去重和事务 |
| readArtifact | GET /api/artifacts/:id、GET /api/artifacts/:id/versions/:version | 正文、引用、证据等级、历史版本 |
| recall / inspectMemory | GET /api/memories、GET /api/memories/:id/history | 支持作用域、来源、状态和历史查询 |

异步受理返回 202，同步查询或命令返回 200，参数错误 400，未授权 401/403，不存在 404，版本或幂等冲突 409，执行器不可用 503。模型掉线时保留历史查询与手工维护。旧 /api/state 过渡为轻量总览，禁止把最近 100 条误作完整检索结果。

## 3. 执行和权限

~~~text
queued → running → completed / failed / interrupted
           ├→ waiting_user / waiting_approval → queued
           └→ cancelling → cancelled / interrupted
queued、waiting_* → cancelled
~~~

- 一个 Run 表示一次用户意图，一次续办可产生多个 turn。响应和取消各有幂等编号。终态不可被迟到事件改写。失败重试以 retryOf 指向原 Run，先展示已发生的变更。超时、断连、启动恢复遇到 running 或 cancelling 时标为 interrupted，再核对运行时是否空闲。
- 取消只阻止后续工作。已落库记录仍可见。中断发生在建单后、最终回复前时，显示已创建编号和待核查状态。未知写入结果禁止盲重试。
- 事项状态保留 pending、in_progress、done，新增 blocked、waiting_user、cancelled。变更须有明确指令和可追溯事件。创建、改状态、追加备注和关联使用各自命令。复开已完成事项需显式操作。任务与工单共用状态机，通过关系表关联。
- 读取和搜索默认仅开放允许的查询能力。用户明确点击保存或提交表单可直接执行。首版自然语言写入若缺少可靠的操作、目标或参数绑定，返回可核对的提案。单纯调研请求拒绝模型发起的写入。网页、历史摘要、模型推测不能授权。
- 审批绑定项目、Run、操作、规范化参数、对象版本、有效期和一次性编号。确认前重新核查，变更即作废，重复提交返回原结果。作用域由内核注入。没有通用 shell、文件修改、外部发送、支付或定时执行工具。
- 以稳定 operationId 标识一次业务变更，重试沿用同一标识。与工具 callId 分开去重。事项、变更历史和操作回执在单个事务内提交。不同用户意图允许同文重复创建。外部调用期间不持有 SQLite 事务。

## 4. 数据模型与演进

| 数据 | 首版变化及约束 |
|---|---|
| settings、projects、runtime_sessions | 固定单用户，沿用 settings，记录本地项目与已有 thread 的映射。早期无需多助理配置表 |
| conversations、messages | 主题有项目、标题、最近活动。消息增加 conversation_id、reply_to_id，保留原 run_id。对话有多条消息，引用和所属主题分别存储 |
| runs、run_steps、run_events | 增加 conversation_id、请求规范载荷、retry_of、等待原因。步骤记录 runtime、模型、turn、起止时间。事件按递增 ID 读取 |
| items、item_events、item_links | 增加 project_id 和 revision。关系包括关联、阻塞和子任务，禁止自关联。备注保留原文，回执关联 Run |
| work_refs | 保存 Run、消息、事项、成果版本间的引用。按明确类型检查归属和存在性，索引双向查询 |
| artifacts、artifact_versions、sources、version_sources | 版本唯一键为成果 ID 加版本号。保存正文、生成 Run、URL、标题、检索时间、搜索命中或已读取标记。没有读取证据时不得声称核实 |
| memories、memory_versions、memory_sources | 主体持有作用域、稳定键、当前版本；每版有内容、状态、有效时间、来源、确认者和替代关系。候选与生效版本分开 |
| working_contexts、conversation_summaries、context_refs | 工作焦点按主题保存，摘要记录覆盖消息区间和失效标志。清单记录本轮使用的版本、排序理由与裁剪信息，避免复制整段敏感内容 |
| tool_calls、operations、approvals | 保留原始调用去重。新增逻辑操作唯一键和审批记录。日志脱敏，禁止保存令牌、凭据或模型内部推理 |

所有新表使用外键及必要唯一约束，连接开启 foreign_keys。业务时间存 UTC，截止日期保留用户时区下的日历日期。首版默认 Asia/Shanghai。历史孤立记录先报告，不为通过校验伪造关联。

## 5. 半自动记忆与上下文

| 逻辑层 | 数据来源和处理 |
|---|---|
| 工作记忆 | 工作焦点、未决问题和最近一次明确选择，按主题恢复。换题或冲突时不据此执行写入 |
| 情景记忆 | 原消息、执行事件与阶段摘要。结论须可定位到原文 |
| 语义记忆 | 明确偏好、事实、项目决策，按作用域和稳定键管理版本 |
| 程序记忆 | 仅保存用户确认过的流程说明，可用于建议，不能执行脚本或提高权限 |
| 前瞻记忆 | 查询未完成事项、期限与阻塞。唯一状态来自事项表，本期不承诺主动提醒 |

**写入规则**

- 用户显式“记住”或明确的项目决策，可在内核验证用户原话、范围和事实后保存并回显。只允许白名单字段自动入库，模糊表达、敏感属性、跨范围变化或模型推断进入候选或不保存。无可靠自动判断时宁可请求确认。候选默认不召回。
- “临时”“不要记住”跳过长期记忆提取和长期摘要。明确说明原会话仍可保存。凭据不写入记忆、检索索引和诊断日志。网页进入来源库，不改用户偏好。历史记录迁移不批量推测用户画像。
- 作用域由用户、项目、对话、事项逐项校验，Run 内临时信息执行结束后不再注入。相同范围和稳定键下只允许一个有效版本。纠正时原子写入新版本并替代旧版，范围不同则并存。冲突不明标为 disputed 待确认。
- 查询历史问题可读 superseded、expired 并标明时间。默认只读取当前有效记录。停止使用时撤出索引、失效相关摘要与缓存，并禁止从相同来源自动重新提取。原消息、备份及外部 thread 可能仍含旧内容，必须向用户说明。物理清除另行授权，不把停用称作彻底删除。

**读取与组装顺序**

1. 先限定当前项目和允许的对象，再处理明确 ID、工作焦点和结构化筛选。跨主题检索先返回候选标题及依据，不能将所有历史自动拼接。
2. 长词用 SQLite FTS5 trigram，短词用已限范围的精确匹配或 instr，英文统一大小写，参数化查询。合并重复来源，优先明确引用、当前有效决策、可核实原文，其次相关度和时效性。弱匹配询问，允许无匹配。
3. 保留权限规则、当前请求、明确引用和最新业务状态。剩余预算分给最近消息、有效记忆、阶段摘要和来源片段。先裁剪弱匹配资料，关键内容超限时分段读取或请用户缩小范围。历史和网页用资料段标识，不能成为系统指令。
4. 记录所用消息区间、版本、来源及省略理由。摘要与原文矛盾时用原文，旧记忆与当前事项状态冲突时用事项表。摘要出错回退到最近消息和原始关联，不阻塞回答。
5. 摘要在超出预算或阶段完成时按主题生成，覆盖区间去重。后台提取与摘要共享串行执行器，优先处理用户请求，禁止额外创建真实 Codex chat。第一版可先用结构化事件摘要。

## 6. Codex 适配与替换边界

- 核心只依赖 capabilities、resume、start、interrupt、events、close。事件统一为阶段、搜索证据、工具请求、答复、结束及错误。测试替身仅接收应用提供的上下文。后续普通模型 API 由适配器提供工具循环，完整 Agent Runtime 使用其自带循环。
- 当前只有 thread/start 注册 assistant_items。先验证已有 thread 在 resume 时实际可用的动态工具，不能假设追加工具自动生效。不能扩展时，记忆读取由内核预注入，写入、成果保存与审批走应用命令。保留旧工具并在服务端收紧授权。
- 同一项目复用已保存的唯一 thread。恢复失败或标识丢失时暂停并核对映射，不自动新建或派生。应用层多主题提供明确引用，共享 thread 仍可能携带其他主题历史。严格隔离、彻底遗忘和任意模型无损切换不列为本期承诺。

## 7. 技术选型与资源边界

新增内核建议采用 TypeScript 严格类型、Node.js 24、ESM 和 SQLite。已有 .mjs 通过 allowJs 逐步复用，先迁移命令、事件、领域类型和 Runtime 接口。开发时使用 tsc 检查类型，部署构建输出 JavaScript。HTTP 和模型输入仍做运行时校验。首版不引入第二套常驻语言环境。

- 若以后需要为每个平台交付独立可执行文件，可评估 Go。要同时验证 SQLite 驱动、目标架构和外置 Codex 依赖。Python 作为后续处理资料的可选工具，当前 Web 内核不需要微信验证环境。
- 将平台差异收进适配器。当前 scripts/start-local.ps1 使用 node.exe 和 Start-Process，src/mobile.mjs 依赖 pwsh.exe 和特定网卡名，src/codex.mjs 有 APPDATA 路径。服务启动、进程退出、数据目录、证书、网卡发现都要分别验证。内核不依赖固定盘符或系统脚本。
- 应用数据、日志、备份、共享运行时分别统计。尽量使用引用避免重复保存全文。默认不保存整页 HTML、原始协议流或调试截图。诊断日志分卷，达到预算后暂停详细记录并提示。历史、备份和文件不自动删除。低空间时暂停非必要索引和归档，明确返回写入失败。

参考 [TypeScript allowJs](https://www.typescriptlang.org/tsconfig/allowJs.html)、[Node.js 类型处理](https://nodejs.org/docs/latest-v24.x/api/typescript.html)、[Node.js SQLite](https://nodejs.org/api/sqlite.html)、[Go 目标平台](https://go.dev/doc/install/source)。
