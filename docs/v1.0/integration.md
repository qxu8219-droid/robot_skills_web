# Robot Skills ｜ v1.0 前后端联调约定

这份接口草案由两端共用。前端按页面和任务状态开发，后端按资源和执行流程开发。前端先按本稿模拟响应和事件，独立完成设计与开发，记录额外字段和歧义。后端启动后，在 M0 对齐并产出第一版 OpenAPI 文档、运行事件 JSON Schema 和合成样例，作为两个仓库共同使用的版本化契约。下面列的是拟实现的接口。

## 1. 交接边界

- 前端仓库 `git@github.com:qxu8219-droid/robot_skills_web.git` 负责用户操作、信息展示、浏览器预览与状态恢复。前端只使用公开契约和合成测试数据。前端无需访问 ROS、SSH、设备文件系统或仿真进程。
- 独立后端仓库负责导入、计算、模型资源、设备会话、任务执行、记录、权限判断和数据导出。密钥、真实数据、硬件资产与内部地址均在部署环境管理。
- 后端导出可共享的契约包，由前端固定其版本。接口或状态变更在同一轮更新示例、类型与用例。示例使用虚构设备和短轨迹。兼容字段新增不改变旧含义，破坏性变更另起版本。
- API 前缀为 `/api/v1`。HTTP 处理操作与查询，SSE 单向推送运行事件。导入和生成计划等后台任务通过任务 ID 查询。高频样本按时间段读取，不依赖浏览器的事件到达频率。大文件按资源 ID 访问，响应不返回服务器文件路径。

## 2. 页面与接口对照

`{id}` 表示所在资源的 ID。提交异步任务返回 `202 + job_id`，通过 `GET /jobs/{id}` 获取进度、错误或结果引用。运行创建直接返回 `run_id`，与后台处理任务分开。首次进入使用 `GET /session` 查询当前会话、允许操作和活动运行。

| 页面 | 建议接口 | 必须包含的交接信息 |
|---|---|---|
| P01 技能库 | `GET /skills`、`POST /skills`、`PATCH /skills/{id}` | 搜索、标签、模型兼容性、归档、最近结果、分页 |
| P02 技能详情 | `GET /skills/{id}`、`POST /skills/{id}/revisions`、`GET /revisions/{id}`、`PATCH /revisions/{id}`、`POST /revisions/{id}/publish` | 草稿、父版本、变体、轨迹引用、参数定义、阶段、任务语义。发布后修改须派生 |
| P03 文件 | `GET /importers`、`POST /assets`、`POST /imports`、`GET /imports`、`GET /episodes` | 上传资源 ID、关联文件、格式候选、导入任务 ID、重复文件、已归档的数据 |
| P04 映射 | `GET /imports/{id}`、`GET /mappings`、`POST /mappings`、`POST /imports/{id}/normalize` | 解析预览、字段含义、映射模板、问题列表、标准轨迹 ID 和转换报告 |
| P04、P08 回看 | `GET /episodes/{id}`、`GET /episodes/{id}/samples`、`GET /assets/{id}/content` | 轨道、单位、样本区间、阶段、模型和获准访问的附件。时间范围、轨道及最大点数可选 |
| P05 登记 | `GET /target-types`、`GET /targets`、`POST /targets`、`PATCH /targets/{id}`、`GET /targets/{id}` | 设备类型、配置字段、模型与工具、场景、连接状态、运行器可用性 |
| P02、P05 组件与环境 | `GET /components`、`GET /environments`、`POST /environments`、`GET /environments/{id}`、`POST /environments/{id}/probe` | 运行器、求解器、资产、场景、版本、必需和可选依赖、各组件可用性。修改时创建新版本 |
| P05 连接 | `POST /targets/{id}/probe`、`POST /targets/{id}/connect`、`POST /targets/{id}/disconnect`、`GET /targets/{id}/state` | 绑定挑战、指纹、会话、反馈时间、部件能力、当前控制归属、活动运行 |
| P06 计划 | `POST /plans`、`GET /plans/{id}` | 输入轨道、参数快照、目标、转换详情、可执行性与原因、计划预览 |
| P05、P06 启动 | `POST /runs` | 按类型提交回放计划或只读录制请求。返回运行 ID 与当前操作者允许的操作 |
| P07 历史 | `GET /runs` | 按时间、技能、设备、状态、方向和任务结果筛选，支持游标分页 |
| P08 详情 | `GET /runs/{id}`、`GET /runs/{id}/events`、`GET /runs/{id}/stream` | 快照、事件增量、实时订阅、记录完整性与输出轨迹 |
| P08 仿真步骤 | `GET /runs/{id}/steps`、`POST /runs/{id}/recompute` | 每步使用的组件、输入摘要、环境、状态、输出及失败原因。只针对仿真创建新运行，复用未变化的上游输入 |
| P08 操作 | `POST /runs/{id}/cancel`、`POST /runs/{id}/finish-recording`、`POST /runs/{id}/annotations` | 手动取消、结束只读采集、追加标注及证据，返回受理状态 |
| P04、P08 结果 | `GET /runs/{id}/comparison`、`POST /exports` | 可选第二次运行、共同通道、对齐依据、指标与有效覆盖率。按轨迹或运行导出，完成后返回资源 ID |

## 3. 一轮闭环传递的对象

1. `asset_id → import_id → episode_id`。解析时保留来源与原始文件。归一化之后的标准轨迹可被多个技能修订或计划引用。
2. `skill_id → revision_id`。修订固定参数定义、所需部件与默认轨迹。单次参数改动只写入新计划。直接导入的轨迹也可以不经过技能库进行实验。
3. `episode_id + track_ids + target_id + mode + params → plan_id`。仿真计划另含不可变的 `environment_revision_id`、场景初态和组件参数。选择来自某次运行的轨道时保留 `parent_run_id`。修订与输入不同时，明确记录派生关系，实际输入以选择的轨道为准。
4. `plan_id → run_id → outputs[]`。每次执行生成新记录。输出包含标准轨迹 ID、轨道 ID、来源、含义、可用范围、完整性和派生关系。允许同一轨迹容纳多条相关轨道。
5. 反向回放创建新计划，前一次运行只提供输入。新计划不能自动触发执行。只读录制直接产生运行和输出，无需计划。

### 组合仿真对接

环境版本引用多个组件实例。组件声明 `component_id, implementation, version, capabilities, inputs, outputs, parameters, runner_id`，步骤声明 `step_id, depends_on, required, bindings`。技能修订声明所需能力及基准配置。后端返回每个依赖的可用性与实际版本，前端根据定义展示，避免按插件名写页面分支。

捡布的完整仿真流程包含机器人运动、libuipc 布料接触求解和结果合成。导出至少区分机器人控制目标、仿真响应、夹爪驱动意图、布面和接触力。真机计划选择明确的控制轨道及映射。标记为观测的滑轨、布面和反力仅用于分析。单独姿态复现无需布料求解器。在 `pose_replay` 下用实测掌轨重算布料时，另行声明接触求解步骤、初态和驱动策略，将布面标为推算结果。若缺少必需组件，完整仿真计划返回 `unsupported` 及 `missing_dependencies`。历史结果可单独回看。

运行增加 `step_started, step_progress, step_completed, step_failed` 事件。步骤输出带 `origin = computed | reused | imported`，注明原始运行和有效时间段。布面、网格等分段资源按需读取。若必需的求解步骤失败，保存已有产物并返回部分记录，无法声称完整求解成功。重新计算须产生新运行和新来源记录。

### 合成联调示例

下方使用虚构标识。仿真上游运行保留控制目标和反馈两种输出，操作者只选择有控制语义的目标。数值由测试适配器生成。

```json
{
  "mode": "hardware_replay",
  "revision_id": "rev_demo_2",
  "parent_run_id": "run_sim_demo",
  "episode_id": "ep_sim_demo",
  "track_ids": ["sim.command.arm", "sim.command.gripper"],
  "target_id": "mock_robot_a",
  "mapping_id": "map_demo_1",
  "params": {}
}
```

`POST /plans` 完成后取回计划。前端依据后端给出的 `ready` 或 `unsupported` 与原因展示结果。启动时只引用该计划，避免同时传另一套参数。

```json
{"kind":"replay","plan_id":"plan_demo_3"}
```

只读录制走相同的创建入口，载荷独立。

```json
{"kind":"capture","target_id":"mock_robot_a","channels":["arm.observed","gripper.observed"]}
```

### 运行状态与异常

| 维度 | 约定 |
|---|---|
| 回放模式 | `pose_replay` 复现实测姿态，`physics_replay` 按目标重算，`hardware_replay` 执行真机计划 |
| 轨道角色 | `reference` 计划参考，`command` 已提交指令，`observed` 实测或仿真读回，`event` 离散事件。另带来源域 |
| 运行状态 | `queued → running → finishing → completed`。手动停止进入 `cancel_requested`，收到结果才转 `cancelled`。执行错误为 `failed`，状态无法核实为 `unknown`，对账后可更新 |
| 发送进度 | `submitted_count / planned_count`，整轨控制器只提供整段提交回执时保留其粒度。录制显示时间和采样数 |
| 设备结果 | `not_applicable / pending / accepted / completed / rejected / cancelled / failed / unknown`，以设备能提供的证据为准 |
| 任务效果 | `unknown / success / failure`，标注附阶段、证据、操作者和时间。运行完成不会自动更新任务效果 |
| 归档完整性 | `pending / complete / partial / missing`。输出缺失时仍能查看已有记录 |
| 时间 | 绝对和相对纳秒在 JSON 中均用十进制字符串，时间范围采用左闭右开，可单独取末帧。来源时钟、计划和实际时间独立。展示单位可换算 |
| 可操作权限 | 每个会话返回 `allowed_actions`。设备控制权归后端，观察会话可查阅，不能用第二页面重复接管已有运行 |

启动、仿真重算、取消和结束录制携带 `Idempotency-Key`。同一次意图的重试复用同一键，同键不同参数返回冲突。浏览器刷新后先查活动运行，响应丢失时通过 `GET /runs/by-request/{key}` 按原键找回同一请求。不能以新键自动重发。控制权冲突返回现有运行引用。

快照含 `last_seq`。订阅 `/runs/{id}/stream?after={last_seq}`，每条事件携带 `run_id, seq, type, t_ns, payload`，SSE 的事件 ID 使用同一序号。重复事件丢弃，缺口通过 `events?after=...` 补读。历史已压缩则重取快照。断开事件流只改变前端连接提示。设备停止或结束须有执行端结果。

普通告警写入事件记录，不改变执行状态。错误响应统一提供 `code, message, details, request_id, retryable`，可定位到具体字段、轨道、缺失能力或冲突运行。凭证、原始命令行与服务器目录不得出现在错误响应里。

## 4. 独立开发与联调验收

前端交付前使用合成对象模拟成功、空数据、缺少依赖、拒绝、请求超时和事件中断。模拟环境不得向真实设备发送请求。下表列出每个联调阶段所需的后端能力，前端可提前完成对应的操作与展示。双方开始联调时逐项切换为真实接口，保留模拟用例用于回归。

| 里程碑 | 后端提供 | 前端可并行验证 | 双方共同完成的判据 |
|---|---|---|---|
| M0 契约 | 资源字段、状态、事件、错误、示例与模拟目标 | P01–P08 页面任务与合成状态 | 两仓库使用同一契约版本，无真实设备也能验证主流程 |
| M1 离线 | 文件、导入、映射、标准轨迹、技能版本、样本读取 | P01–P04 | 可从两类源文件转换并创建修订，回读数据含义一致 |
| M2 仿真 | 设备能力、执行计划、任务快照、Isaac 复现、环境依赖和 libuipc 接触求解 | P05、P06、P08 的仿真流程 | 真实历史记录在 Isaac 复现。完整捡布物理回放独立导出目标、响应、布面和反力 |
| M3 机端联调 | R1 Pro 只读采集、测试运行器、运行事件、取消和归档 | P05–P08 的录制、模拟执行和断线恢复 | 导出的仿真目标可生成真机计划。重复提交只创建一次运行。只读采集没有运动输出 |
| M4 现场与发布 | 真机适配、返回记录、对比和扩展性测试 | F01–F08 全流程回归 | 一轮全新的 Isaac + libuipc → R1 Pro → Isaac 链路可追溯，执行与任务成败分别登记 |

### 共同测试清单

| 用例 | 输入与操作 | 预期证据 |
|---|---|---|
| C01 多来源 | 两份同形数组，分别是参考与实测，列序打乱 | 归一化后按名还原，单位正确，未将实测升级为控制目标 |
| C02 时间轴 | 原时钟重复、非等间隔、末尾附加观测 | 停留段保留，事件只出现一次，末尾观测不计发送量 |
| C03 版本 | 旧修订生成运行后派生新修订 | 旧计划、运行仍能查到当时的参数和输入 |
| C04 异构能力 | 一台有双爪的模拟设备，一台只接整轨的单臂 | 相同页面可完成单臂兼容动作，捡布计划列出缺失部件 |
| C05 仿真导出 | 在隔离仿真中改变一处目标并独立导出 | 导出和离线计划随之变化，原文件不变。测试变体仅用于离线核对 |
| C06 会话恢复 | 双击、丢失响应、刷新、双窗口、事件重放 | 一次启动只有一个运行。无重复发令，观察者无法写入 |
| C07 设备状态 | 一般告警、取消受理、执行端失联 | 告警可查，手动取消待确认，失联可标未知，均不会伪造停止或成功 |
| C08 闭环 | 从仿真指令到真机执行，再用新实测进入仿真 | 两次仿真与中间真机运行 ID 彼此关联，附上游输出、映射、实际结果和人工标注 |
| C09 缺失语义 | 导入无工具标定的旧轨迹，再导入有抓取坐标的样本 | 旧数据仍可回看，未知不填零。已知坐标、工具、阶段与来源往返不丢失 |
| C10 结果分离 | 控制接口只确认接收、运行已归档、无任务标注 | 发送完成、设备已接收、任务未知三个事实同时成立 |
| C11 缺少组件 | 仿真运行器可用，必需的接触求解器不可用 | 姿态复现仍可用。完整捡布任务给出缺失原因，不能自动采用旧布面 |
| C12 分步重算 | 保持机器人目标不变，在仿真中改变布料初态 | 新运行重算接触，注明复用的上游。旧结果不变，不触发真机 |
| C13 插件扩展 | 登记一个输出虚构测量值的可选测试组件 | 不新增页面或任务类型即可登记、查看输入输出和追踪步骤状态 |

M0–M3 允许合成输入或回环分别验证接口。M4 的真机执行、Isaac 实际运行、libuipc 新求解和任务效果需要独立证据。若只能完成回环，应记录验收进度，不能把历史成功记录作为新平台的现场结果。
