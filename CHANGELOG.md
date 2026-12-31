# 更新日志

记录 `dsh-ssh-workbench` 的重要变更。版本号遵循语义化版本。

> 产品对外名称：**SSH Workbench / 远程工作台**（v1.6.4 起统一）。包名 `dsh-ssh-workbench`、数据目录 `~/.dsh/ssh-workbench`。历史条目中的旧标识已统一为当前名称，便于检索。

## [2.2.2] - 2026-12-31

- 新增和编辑资源使用紧凑表单，窄栏单列。已保存密码默认不读取，点击眼睛在原框显示，支持直接替换和撤销。
- 设置新增「隐藏资源连接地址」，同步隐藏本浏览器侧栏与设置资源卡的连接详情，含 IP 的名称改用编号。

## [2.2.1] - 2026-12-31

- 文件夹上传移入「上传」菜单，与多选模式互斥。传输记录优先显示资源名、文件夹名和目标路径，长文本及操作按钮在窄栏内换行。

## [2.2.0] - 2026-12-31

- 同窗口共享传输中心，支持跨面板查看进度、取消和逐项结果；多选、目录上传、ZIP 下载、复制、移动和删除。
- 新增目录收藏与最近访问、终端目录联动和目标核验后的手动重连。
- 大目录列表与网格按视口渲染，加入真实浏览器多终端、万项目录和流式下载回归。

## [2.1.0] - 2026-12-30

- 客户端拆为 ESM 模块，隔离样式、双语字典和终端依赖，保留 DSH 单文件加载。
- 分拆后端路由，共享资源状态与轮询；新增隔离 Chrome 交互测试、构建一致性和发布包检查。

## [2.0.12] - 2026-12-30

- 多面板上传绑定选择器、资源和目录；历史共享，清除已完成不丢弃续传记录，支持确认清理暂存。暂存仅在提交成功时计入写入日志。
- 批量任务区分排队与运行，断连无退出码统一为未知；重试草稿保留工作目录、Shell、超时和后台模式。
- 后台状态支持单条与批量核对，显示超时和跳过统计。隐私模式不保存新任务的状态路径，无法据此核对。

## [2.0.11] - 2026-12-30

右侧栏「远程工作台」直接打开资源列表，不再显示或记忆「远程文件」下拉选项。资源卡进入文件浏览后，页头按对话区的 38px 行高含边框布局，只保留返回和资源名。

## [2.0.10] - 2026-12-30

兼容策略改为只声明最低 DSH 版本，不再设置支持上限。

- `engines.dsh`（顶层及 `dsh.engines.dsh`）和 DSH peer 范围改为 `>=0.2.1-rc.1`，未来 DSH 版本不会再被版本门禁直接跳过。
- 不兼容时由 DSH 插件加载器或具体调用处正常报错，便于升级后快速暴露问题；仍保留最低版本约束，避免在缺少必要 API 的旧版本上静默异常。

## [2.0.9] - 2026-12-30

适配 DSH 0.4.1-alpha.1，修复升级后插件在 bundle 列表可见但运行时入口消失的问题。

- 根因：`engines.dsh` 上限仍是 `<0.4.0`，DSH 0.4.1-alpha.1 的兼容性判定跳过整个 bundle（`rows: []`、运行时无插件条目）。
- 将顶层及 `dsh.engines.dsh`、相关 DSH peerDependencies 支持范围放宽到 `<0.5.0`，覆盖当前 0.4.x；React peer 同时兼容 `^18.3.1 || ^19.3.1`。
- 不授予版本豁免，不修改 DSH 安装目录；重新打包并按正常插件安装流程验证加载。

## [2.0.8] - 2026-12-30

修复层级模式打开工作区文件时 DSH 0.4 报 `path must be an absolute path`。

- 根因：系统文件层级模式把工作区根路径截掉后用相对路径生成 `dsh-resource://file/session/...` 地址；DSH 0.4 的工作区文件授权要求资源地址携带工作区绝对路径。
- 修复：点击文件时使用真实绝对路径（反斜杠归一化为 `/`、逐段编码并保留 Windows 盘符冒号）生成 session 资源地址，保留工作区根边界校验，不再从地址中丢弃根路径。
- 兼容原有浮动面板与非浮动面板的打开行为；新增客户端回归断言，防止再次生成相对资源地址。

## [2.0.7] - 2026-12-27

恢复个人使用场景的执行明细记录，并把记录策略与展示策略分开。

- 默认在本机保存命令、工作目录、文件路径和结果摘要；设置项改为可选的「不记录执行明细」，开启后新记录仅保存元数据，旧明细隐藏但不自动删除，清空记录仍会移除全部内容。旧版 `logDetails` 偏好不再作为默认关闭明细的依据，迁移后新默认生效。
- 日志列表只显示单行摘要，折叠行不再嵌入完整多行命令；点击展开后才显示完整命令/操作内容，提供复制按钮、命令代码块和资源/时间/工作目录/退出码等元信息。
- 未记录明细的旧条目或隐私模式条目在展开区明确提示，而不是显示空白。
- CSV 导出拆分为「导出摘要」与「导出明细」：摘要不包含命令、路径、工作目录和原始异常文本；导出明细为显式动作并提示可能含敏感信息。
- 远程单机与批量执行日志补充记录工作目录；默认记录明细后，任务重试可直接回填命令。

## [2.0.6] - 2026-12-27

替换文件面板折叠图标并优化对话底部工作台拖拽高度时的卡顿。

- 文件面板折叠按钮改用 DSH 原生 `IconPanelLeftOutlineRegular`（与官方右侧栏相同的镜像方式），无原生图标库时使用同轮廓回退图形。
- 对话底部工作台开始拖拽高度时进入 `resizing` 状态：终端暂停逐帧 `fit()`，拖拽结束后只适配一次并同步 PTY；拖拽期间禁用内容区指针命中与文本选择，并对 dock 使用布局/绘制隔离。
- 增加窗口失焦结束拖拽，避免拖拽异常中断后终端一直处于暂停适配状态。

## [2.0.5] - 2026-12-27

远程工作台右侧文件面板支持折叠/展开，主工作台与对话底部工作台共用同一实现。

- 工作台顶栏右侧新增文件面板折叠按钮，带中英文 `title`、无障碍标签和 `aria-expanded` 状态；折叠后终端占满全部宽度，展开后恢复此前拖拽的比例。
- 折叠状态写入 `dsh-ssh-workbench.workbench.filesCollapsed`，下次打开主工作台或对话底部工作台保持一致；首次默认展开。
- 折叠时保留文件面板挂载，只隐藏显示，重新展开后保留当前目录与预览状态；折叠时隐藏分隔拖拽条，避免误操作。

## [2.0.4] - 2026-12-27

完善资源新增/编辑的交互闭环与表单视觉层级。

- 编辑已有资源时，表单替代目标位置的资源摘要卡片并原地展开为同一张卡片，不再在卡片下叠加第二张表单卡片；新增表单仍位于列表顶部。
- 表单按信息层级重新分行：名称/目标地址、端口/用户名/默认 Shell、认证方式/对应凭据、描述/分类；启用开关与取消/保存统一放在底部操作栏。
- 凭据标签回到字段上方，与同一行认证方式对齐；已保存密码的状态与查看/替换按钮排列在同一控制行，窄侧栏自动换行。
- 表单内支持 Esc 关闭（聚焦下拉选择器时除外）；打开时自动聚焦名称输入框；保存成功后清空搜索与分类筛选以保持新资源可见；保存/取消在提交中禁用。
- 表单打开期间隐藏新增入口，并禁用其他资源行的编辑/删除/排序操作，避免无意丢弃未保存内容或并行打开多个表单。

## [2.0.3] - 2026-12-27

重排资源编辑/新增表单，提高空间利用率。

- 表单改为响应式网格：设置页宽布局下连接信息（名称、地址、端口、用户名）四列一行，Shell、认证方式、分类和启用状态紧凑排列；侧栏窄宽度自动回落为两列/单列。
- 密码和密钥行改为横向布局：已保存密码、查看/替换按钮或密钥路径共享一行，替换密码时保留清楚的原密码操作；描述字段独立整行。
- 表单底部操作区增加细分隔线，保持取消/保存右对齐。

## [2.0.2] - 2026-12-27

资源编辑改为在对应资源卡片下方展开。

- 在设置页和侧栏资源列表中编辑已有资源时，表单直接出现在该资源卡片下面，不再跳到列表顶部；新增资源仍从顶部表单开始。
- 编辑当前被搜索或分类筛选隐藏的资源时，表单退回顶部显示，避免编辑入口丢失。
- 取消/保存/收起后表单消失；切换编辑其他资源时表单移动到目标资源卡片下方。

## [2.0.1] - 2026-12-27

收口任务与日志入口，避免两个页面展示同一份记录。

- 设置页只保留一个 **「操作与任务」** 标签；原独立的「任务」标签移除。
- 页内筛选为 **全部 / 执行任务 / 文件 / 资源**；「执行任务」继续按批次展示任务状态、退出码和人工接手动作，并保留后台状态核对。
- 清空记录仍在「全部」中进行；执行任务视图内不再重复展示日志搜索、导出和清空按钮。
- 同步更新 README、快速上手、安全说明、验收文档与客户端回归断言。

## [2.0.0] - 2026-12-26

按三阶段路线图落地工作台可靠性、操作边界与任务接手能力。

### 改进

- **结果可信**：上传、续传、同目录复制改为独占临时文件 + 校验 + 提交；复制/续传需要严格原子发布能力，缺失时保留临时文件并拒绝发布。覆盖前重新核对目标变化，取消或失败不删除原文件；续传校验原始快照、连续偏移和前缀内容，缺失或截短的临时文件不会重建为稀疏文件。
- **批量摘要**：`remote_exec` 先保留每个任务顺序、状态和退出码或后台启动标识，再按失败优先分配详情预算；按 UTF-8 字节计算并在执行前拒绝无法容纳全量摘要的配置。
- **操作边界**：编辑资源不再自动读取已保存密码，改为「已保存 / 查看 / 替换」，关闭或切换时清空明文。写入开关更名「允许 AI 文件写入工具」并明确不限制 Shell 或人工操作；覆盖确认显示资源、完整路径和大小/时间变化。**操作日志默认只保存元数据**，完整命令和文件路径需显式开启；旧详情关闭时隐藏但不自动删除，CSV 单元格防止表格公式注入。
- **资源入口**：资源卡可直接进入独立远程文件浏览，无需先开终端；连接测试失败可在卡片和文件页重试、编辑。
- **任务接手**：新增「设置 → 远程工作台 → 任务」视图，按批次展示子任务状态、退出码、重试来源和资源变化；支持复制摘要、回到原会话、为失败任务准备草稿。重试仅允许原失败任务且资源 ID、主机、端口、用户名未变化，绝不自动重试成功或未知任务。
- **后台状态核对**：POSIX 后台启动器写完成标记，任务页手动核对读取到明确退出码后才标记成功/失败；仅启动标记、断连、过期记录或 Windows 目标保持未知，不凭 PID 推断完成。
- **兼容性**：补充顶层 `engines.dsh` 声明；保持发布包零安装运行时依赖。

### 测试与验证

- 默认测试 **338 项通过**，SSH/SFTP 集成测试通过；`dist/dsh-ssh-workbench-2.0.0.tgz` 自包含打包与隔离临时目录离线安装通过。详细验收清单与已知边界见 `docs/acceptance-v2.0.0.md`。测试覆盖暂存提交、目标变化、取消清理、续传缺失/截短、批量摘要预算、日志过滤、凭据按需读取及后台状态核对。

## [1.7.21] - 2026-12-23

解除远程工作台 256 MiB 的浏览器下载限制：大文件改为流式写盘。

### 原因

- 旧实现为了一个下载按钮，先按文件大小分配 `Uint8Array`，把 2 MiB SFTP 分块全部收集在渲染进程内存里，最后再包成一个 Blob 触发浏览器下载。256 MiB 的保护阈值是为了避免多 GiB 文件把渲染进程内存和 Blob 拷贝撑爆。

### 改进

- **大文件流式保存**：超过 256 MiB（或大小未知）的文件用 `showSaveFilePicker` 选择保存位置，`createWritable()` 后将 2 MiB 分块直接 `write({position, data})` 写入磁盘；不再分配整文件 `Uint8Array`/Blob、不再有 256 MiB 上限。取消/失败会 `abort()` 临时文件，完成后 `close()`。
- 256 MiB 以内的文件保持原来的一键下载路径；本地文件和远程 SFTP 共用该逻辑。浏览器不支持 File System Access 时显示明确提示（Chrome / Edge / DSH 桌面版支持；可用终端下载兜底）。
- 大文件下载仍复用原来的 `open-read` / `read-chunk` / `close-read` 会话、进度和传输记录，并在取消时中止读取请求。

### 内部

- 增加 `downloadFileStreamed` 客户端路径、移除旧的 `files.downloadTooLarge` 文案并更新中英 key；新增客户端回归测试（流式写入、保存 handle、超限分支），全量 312 项通过。

## [1.7.20] - 2026-12-22

密码输入框默认隐藏，按需通过眼睛按钮显示。

### 改进

- **SSH 密码默认隐藏**：新增/编辑资源的密码输入框初始 `type="password"`（圆点）；只有点击眼睛按钮才临时切换为明文，按钮的无障碍标签同步为「显示登录密码 / 隐藏登录密码」。
- **每次编辑重新隐藏**：`openNew`、`openEdit` 和切换认证方式时都会把可见性重置为 `false`；已保存的密码仍只在点击「编辑」时通过 `/server/credential/reveal` 按需回填，`/servers` 与 `/state` 列表响应不包含密码。
- 同步更新 README、`docs/quickstart.md`、`docs/architecture.md`、`SECURITY.md` 的密码查看说明；更新客户端回归断言（默认 `useState(false)`、打开/编辑处重置、眼睛按钮仍显式切换）。

### 发布

- 版本 1.7.20；包含 1.7.16–1.7.19 全部未发布的分类/标签顺序、操作日志、日志详情与 CSV、终端工作台拖拽优化。
- 全量 311 项单元测试通过。

## [1.7.19] - 2026-12-22

修复底部终端工作台拖拽高度时的卡顿（前端渲染 / 终端 resize 放大问题）。

### 修复

- **拖高度不再逐像素重渲染**：`WorkbenchDockPanel` 原来在每个 `mousemove` 里 `setHeight`，会重渲染整个 `WorkbenchPage`（所有终端页签 + 文件面板）。现在用 `requestAnimationFrame` 合并移动事件，直接把高度写到 dock 的 DOM style；`setHeight` 只在 `mouseup` 提交一次，并正确处理非左键、拖动中断/卸载清理。
- **终端 resize 不再每像素轰炸**：`WorkbenchTerminal` 的 `ResizeObserver` 原来每个回调都 `fit.fit()` 并无条件 `POST /terminal/resize`。现在本地 fit 按帧合并；远端 PTY resize 用 90ms trailing debounce，且 cols/rows 未变化时跳过；卸载时清理所有 frame/timer。

### 实测（1440×813 headless，96 次拖动事件）

- 修复前：96 个 `mousemove` → 96 个 `/terminal/resize` 请求 + 32 个终端 read 请求；`TaskDuration` 0.975s（Script 0.177s、Style 0.194s）。
- 修复后：同样的拖动不再逐像素发 resize（拖动起点/终点相同，0 请求）；`TaskDuration` 0.726s（Script 0.081s）；页面内 60Hz、2 秒持续拖动 121 帧、最大帧间隔 16.8ms、无 >50ms 长任务；期间仅 2 个合并后的 resize 请求。实际体感会随机器和会话长度不同，但这两个主要热点的放大效果已消除。

### 内部

- 新增客户端源码回归断言（rAF 直接写 DOM、仅 mouseup 提交 state、resize 去重与 debounce），全量 311 项通过。

## [1.7.18] - 2026-12-22

操作日志排查能力补全：完整命令详情 + CSV 导出。

### 新增

- **点击一行展开完整记录**：日志行新增展开按钮（键盘可用，`aria-expanded`），展开后显示完整摘要/命令、完整本地时间与时区、目标、类型（含类型代码）、原始结果、耗时（含 ms）、会话 ID；命令中的换行和长文本不再被截断。
- **记录完整命令**：远程执行（`remote_exec` / `remote_bash` / `remote_pwsh`，含后台启动）额外保存 `command` 字段，列表仍用最多 200 字符的摘要，详情与搜索使用完整命令。**1.7.18 之前的历史条目只保存过 200 字摘要，无法还原超出部分**。1.7.17 新增的搜索也同步覆盖完整命令。
- **导出 CSV**：操作日志工具栏新增「导出 CSV」，导出**当前类型筛选 + 搜索条件下**的全部匹配行（不是当前只加载的前 40 条），文件名 `dsh-ssh-workbench-activity-YYYYMMDD-HHmmss.csv`。文件带 UTF-8 BOM、CRLF 与 RFC 4180 引号/换行转义；列为 本地时间、UTC 时间、类型、类型代码、目标、完整摘要/命令、结果、耗时(ms)、会话 ID（共 9 列）。

### 内部

- `activity.js` 的 append 规范化新增可选 `command` 字段；`remote-shell-tool.js` 的 4 处记录与 `remote-exec-tool.js` 的 per-task 记录都写入完整原始命令。
- 新增 4 项测试（完整命令保存/读取、shell/exec 摘要与命令分离、客户端 CSV 与展开结构回归），全量 311 项通过。

## [1.7.17] - 2026-12-22

操作日志从「最近 30 条平铺列表」升级为可按日期、类型和关键字查看的本地操作记录。

### 新增

- **显示完整本地日志**：`GET /activity` 从只返回最新 30 条改为按存储上限返回最多 200 条并返回 `total`；设置 → 操作日志可直接翻看全部记录。
- **日期分组与本地时间**：按浏览器本地时区显示 `HH:mm:ss`（修复此前直接截取 UTC 时间的问题），按「今天 / 昨天 / 日期」分组；执行记录显示耗时。
- **筛选与搜索**：类型标签「全部 / 执行 / 文件 / 资源」带数量；搜索框匹配资源名、操作内容、类型文案与结果；列表分段展示，每批 40 条，可继续加载；筛选无结果显示空状态。
- **可读的结果状态**：`success / ok / saved / removed / trusted` 转成中文（英文界面同步）并按成功/失败着色；仍保留原始错误码（如 `AUTH_FAILED`、`exit 1`）。
- **清空确认**：清空操作日志前弹出确认框并显示将清空的条数；失败时展示错误，不再静默。

### 内部

- 操作日志行的筛选、分组与格式化均在客户端完成；API 响应新增 `total`，旧条目缺少耗时字段时仍兼容。
- 新增 2 项测试（路由 200 条上限；客户端日志结构回归），全量 309 项通过。

## [1.7.16] - 2026-12-22

资源分类的完整管理闭环：统一创建、按需排序、资源排序与卡片瘦身。

### 新增

- **分类管理**：设置页「纳管资源」工具栏新增「管理分类」按钮。弹窗可创建、重命名、删除、上移/下移分类，顺序持久化到 `~/.dsh/ssh-workbench/categories.json`；删除分类会把使用它的资源置为未分类，重命名会同步改写资源引用。
- **标签顺序（含全部/未分类）**：标签顺序升级为 v2 布局（`categories` + `tabs`），「全部」「未分类」也作为可移动的固定标签出现在管理列表中；**默认顺序改为 用户分类 → 全部 → 未分类**（此前全部在最前）。`/categories/reorder` 改为接收完整 `tabs` 顺序，重排后用户分类顺序跟随标签顺序；旧的扁平分类数组自动迁移成新默认顺序，旧的既有用户分类保持原次序。
- **资源排序**：设置页资源行在「编辑」前新增上移/下移图标按钮，按当前筛选结果逐行调整顺序，完整顺序写回资源库并同步到右侧栏。
- **分类接口**：新增 `/categories`（GET）及 `/categories/create|rename|remove|reorder`、`/server/reorder`；`/state` 同步返回有效分类与 `tabs` 顺序；固定标签使用 `@all` / `@none`，用户分类标签使用 `cat:<name>`。

### 改进

- **分类选择闭环**：资源编辑里的「分类」从自由输入改为下拉选择（列出管理好的分类 + 未分类）；旧版留下的 `group` 值自动并入分类表，首次迁移保持原先的字母序（`localeCompare('zh-Hans-CN')`），之后以手动排序为准；分类筛选与搜索仍可叠加。
- **卡片瘦身**：移除资源卡片上的分类色块（筛选标签已足够）；「已信任 / 未信任」文字 chip 改为紧凑的盾牌图标（勾/感叹号，颜色区分，tooltip 与 aria-label 保留文字）。
- 分类标签条在右侧栏的高度受限滚动容器中显式 `flex-shrink: 0`，修复被压成 8px 发丝线的问题。

### 内部

- 新增 `lib/core/categories.js`（规范化、去重、持久化、与旧 `group` 合并）及 3 个单测分组覆盖分类接口与资源排序；`test/routes.test.js` 的假 secrets/categories 依赖改为内存实现。
- 中英字典保持一一对应；单元测试 304 → 307。

## [1.7.15] - 2026-12-14

适配 DSH 0.3.0-rc.1。0.3 移除了插件依赖的两个 API，导致数据面整体不可用，本版本是兼容性修复。

### 修复

- **资源上下文按需注入**：之前只要存在纳管资源，每条人类消息都会注入整份清单和 `@` 规则（`[ssh-workbench] Managed remote resources (…)`），与远程无关的一句「你好」也会带上。现在只有会话与纳管资源相关时才注入：当前或历史消息 `@` 过资源、本会话调用过远程工具，或已带有资源上下文；普通对话不再出现插件提示词。`targetContext:false` 仍可彻底关闭。
- **数据面恢复可用**（0.3 破坏性变更）：DSH 0.3 删除了 `ctx.connection.requestRejection`，把浏览器信任与凭据校验收进 `webserver/authorize` 瀑布。插件原来的自建围栏因此恒返回 503 `connection approval fence unavailable`，设置页、资源列表、SFTP 与终端全部不可用。现在 Web 路由以 `auth: 'required'` 注册，由 DSH 自己完成准入；仍在暴露 `requestRejection` 的旧宿主继续按原逻辑校验。同时改为通过 `ctx.inject(['connection'])` 捕获服务句柄，避免 `ctx.get()` 在未注入时取不到值。
- **「在应用中打开」恢复**（0.3 破坏性变更）：0.3 移除了 Session 的 `openWorkspacePath` / `workspacePathApplications` Remote。层级文件页改用 Host 官方的 `/open-in-app/apps` 与 `/open-in-app/open` 路由；旧宿主仍优先走 Session Remote，因此降级到 0.2 也能用。
- **行操作按钮样式恢复一致**：`@` 按钮由插件自绘，而「更多操作」走 DSH 的 `contextMenu.button` 工厂。0.3 下不传 `size` 会渲染成裸原生按钮（截图里的方框），与 `@` 完全不像。现在显式传 `size: 'row'`（24px 命中区、14px 图形，官方列表行规格），并把 `@` 按钮的盒模型、三级文字色与 hover 行为对齐到同一套。

### 新增

- 层级文件页的目录打开方式与原生文件页一致：工具栏按钮使用 Host 应用目录里的**第一个应用**为默认（macOS 为访达，Windows 为文件资源管理器），菜单显示「访达（默认）/ VS Code / GitHub Desktop / 终端」；此前误把访达从列表里过滤掉，默认因此变成了 VS Code。目录右键仍是「用 <默认应用> 打开」子菜单列出全部应用，并保留「在访达中显示」。
- 本地**文件**行改用 DSH 原生的 `remote.desktopFiles`（OS 文件关联）：菜单显示「用 <系统默认应用> 打开」与「在访达中显示」，不再把文件交给只接受目录的 `/open-in-app/open` 路由。没有该服务的旧宿主回退为「用默认应用打开」。
- `engines.dsh` 上限由 `<0.3.0` 放宽到 `<0.4.0`，`README` 的适用版本同步更新。

### 资源管理与设置改版（2026-12-22）

- **资源分类标签**：每个资源可填写自定义「分类」（新增/编辑表单里；旧数据自动视为未分类）。右侧栏及设置页的资源列表上方显示 `全部 / 各分类 / 未分类` 标签和对应数量，点击即可筛选；搜索继续在所选分类内生效，卡片也带分类色块。没填过分类时不显示标签栏。
- **明文查看已保存密码**：编辑密码认证的资源时，表单会按需读取并明文填入已保存的登录密码（默认明文显示，眼睛按钮可隐藏），忘记密码可直接查看。新增需要鉴权、单资源按需读取的 `POST /dsh-ssh-workbench/server/credential/reveal`；`/servers`、`/state` 列表响应仍不包含密码，也不影响加密存储。
- **设置页新增「设置」标签**：远程工作台设置页从两栏（纳管资源 / 操作日志）改为三栏，在操作日志后新增「设置」，收纳原先位于 DSH 插件管理页的三个开关：在侧边栏显示远程工作台、允许远程写入、系统文件浏览使用层级模式。插件管理页不再渲染这三个入口。
- **修复侧边栏齿轮跳转**：右侧栏「远程工作台」面板的齿轮按钮此前会在设置对话框中误点到被遮挡的背景文字，停在「账号与余额」。现在只扫描 portal 出来的对话框内部，点击设置菜单后定位到「远程工作台」section。

### 内部

- `test/routes.test.js` 增加 Web 路由必须以 `auth: 'required'` 注册的断言；`test/client-bundle.test.js` 把行按钮测试改为同时校验官方工厂的 `size: 'row'` 与两端共用的 24px 几何，并把打开方式的断言换到 `open-in-app` 路由。
- 中英字典 279 项保持一一对应；单元测试 304 项（含分类字段、密码按需读取路由、设置标签与齿轮跳转的回归断言）。

## [1.7.14] - 2026-11-27

### 新增（远程文件引用自动带目标）

- 远程文件面板/工作台文件行点 `@` 时，引用从裸路径 `@/root/a.png` 改为**带资源名**的 `@aly:/root/a.png`；引用 chip 显示 `aly:a.png`（目录为 `aly:logs/`），Toast 也显示资源名。模型收到的就是带目标的文本，可直接调用 `remote_read({ server: "aly", path: "/root/a.png" })` / `remote_glob` / `remote_grep`，不再需要逐台探测“这个文件在哪台机器”。
- 路径含空格时整体加引号：`@"aly:/root/my file.png"`；远程目录没有本地补全可驱动，引号会闭合（本地目录仍保留 DSH 原生的“引号不闭合以便逐级补全”行为）。
- 远程面板尚未选资源时，`@` 不会插入 `@:/path` 这种无目标引用，而是提示“请先选择一个远程资源，再引用远程文件”。
- `managed-context` 每轮注入的资源规则新增一条：`@<server>:<path>` 表示该资源上的远程文件，应使用 `remote_*` 文件工具而不是原生本地工具；`extractServerMentions` 已能把 `@aly:/root/x` 识别为对 `aly` 的提及（`:` 是合法边界）。
- 本地文件引用保持原样（`@<路径>`）；模型上下文中的资源清单与“不确定就问”的规则不变。

### 新增（对话列内的终端底部面板）

- 右侧栏每个纳管资源卡片的「终端」按钮会把完整工作台展开在 **AI 对话列内部、mainPanel 下方的 `bottomRow`**（与 DSH 的 `PIRFFq_bottomRow` 同一个容器类），而不是 frame 级全宽区域，也不是右侧栏页签。对话与终端共享 center column，右侧资源栏保持整列高度。
- 面板复用完整 `WorkbenchPage`：左侧终端标签、右侧 SFTP 文件面板、`+` 新建本地/其他远程连接、主题切换和可拖动分隔条全部保留；`WorkbenchPage` 填满面板宽度，右侧不再出现空白区域。打开面板时对话区域自动缩短，关闭后恢复。
- 去掉 dock 自己的「远程终端」标题栏；关闭按钮作为 `WorkbenchPage` 的可选 `onClose` 放进终端 tab 条右侧，只在 dock 变体出现，完整工作台不显示。这样只有一处 `WorkbenchPage` 实现，没有复制终端 UI。
- 对话与终端之间新增 6px 水平分割条，拖动即可调整面板高度，并记住到 `localStorage`（`dsh-ssh-workbench.dockHeight`）；默认高度约为视口 46%，最大不超过对话列高度减 180px。
- 完整工作台进入后，右侧文件区不再默认显示本机文件；只有在选中/新建本地终端后显示本地文件，选中远程终端后显示该资源文件，没有 tab 时显示提示文案。
- 切换到项目、会话或其他左侧导航功能时自动关闭 dock 并结束其终端会话（检测 `data-conversation-session` 消失或变化）。
- 资源卡片的「引用」文字按钮改为 `@` 图标，保留原有插入 `@资源名` 的行为；终端按钮使用独立图标。

### 内部（收尾清理）

- 删除 `lib/client.js` 中 4 个已无调用方的 tool-card 辅助函数（`textFromToolContent` / `toolArgs` / `toolErrorCode` / `toolRowFailureText`）与 14 个死 i18n key（`tool.*`、`local.root`、`settings.platformHint`、`workbench.saving` 等），中英字典保持 265 项一一对应。
- 删除 27 条只服务于已移除 tool-card 的 CSS 规则（`.tool-*`、`.io-*`、`.result-pre`、`.row`、`.button-outline`、`.button-primary`）及其在 `prefers-reduced-motion` 与 hover 选择器里的残留引用。
- 删除已完成的 `docs/review-2026-11-26.md` 审查快照（其结论已落到 1.7.12/1.7.13 的 CHANGELOG）；CHANGELOG 里的引用改为不带路径的表述。
- `.gitignore` 增加 `promo-deck/`（本地宣传稿，不随包发布）与 `*.sketch` / `*.fig`。
- 新增 `test/remote-mention.test.js`（从 bundle 抽取 `fileMentionText` / `fileReference` 求值，覆盖 POSIX/Windows 路径、空格引号、目录闭合、非法字符、chip/clipboard 字段）；`mentions` 与 `managed-context` 测试补充 server-qualified 引用用例；单元测试 294 → 299。

## [1.7.13] - 2026-11-26

本版本是 review 收尾批次：按 ROI 完成剩余的高价值小项（Then 阶段的 3/6/7 前半与快赢杂项），对齐安全文档，并把发布链路固化进 CI。它是 1.7.12 之后的正式版。

### 安全与信任

- **区分「主机密钥变更」与「未知主机」**（P2-11）：`known-hosts` 新增结构化 `verifyStatus`（`match` / `changed` / `unknown`），broker 的 `hostVerifier` 采用它；受信主机指纹变化时连接错误现在是 `HOST_KEY_MISMATCH`（附旧/新指纹与专属 suggestedAction），不再是笼统的 `HOST_KEY_UNKNOWN`。首次接触未记录主机的语义不变。
- **`readTextFile` 只把「文件不存在」当首次运行**（P3-4）：权限、EISDIR 等真实读故障现在带路径抛错，不再静默回落空状态（旧行为会让 known_hosts/prefs/secrets/store 像被「清空」一样继续跑，可能触发 TOFU 重记与配置覆盖）。
- **SECURITY.md / README 与实现重新对齐**（P2-15）：SECURITY.md 的「不做原子替换、不做备份」已过时——1.7.12 起覆盖写有明确的 posix-rename/备份搬移语义，现如实描述；README 的写入语义同步更新；`localRoot` 缺失路径的词法兜底行为补入安全说明。

### 资源与诚实性

- **本地传输会话有界且可回收**（P2-6）：本地文件 API 的传输会话上限 8 个（超限逐出最旧），60 秒空闲回收（与远端运行时一致），描述符不再无界累积；关闭未知会话现在报 `404 unknown transfer session`（远端本来就会抛 `TRANSFER_SESSION`），不再返回静默成功让客户端误以为传输完成。
- **`remote_glob` 如实报告截断**（P2-3）：当访问预算（`maxResults × 20`）把遍历截断、仍有目录未探索时，结果现在标注 `[results truncated by the configured limit]`——包括「0 命中但其实没搜完」的情况，不再谎报 `(no matches)`。
- **`remote_grep` 透出 stderr**（P2-3）：grep 在 `head` 后退出码恒为 0/1，权限拒绝等警告只出现在 stderr；现把首行 stderr（含行数提示）附加到输出，搜索失败可诊断。
- **客户端 `tr` 守卫**（P3-3）：bundle 前段第二处 `tr` 现与后段一致——locale 服务返回 `undefined` 时回落 fallback 文案，不再把字面 `"undefined"` 渲染到 UI。

### 发布链路

- **CI 固化发布检查**：`npm publish --dry-run`（捕捉 files/exports/peerDependencies 漂移）与 tarball artifact 上传（保留 14 天）加入 CI；1.7.10 起失败的 SSH 集成测试已修复，CI 恢复可信。

### 内部

- **`withSftp` 的超时定时器改为 ref'd**：该定时器就是超时保证本身——unref 时，宿主事件循环一旦空闲，进程会先于超时 reject 退出，操作被静默丢弃（Node 22 测试运行器上表现为测试挂起）。`finally` 中的 `clearTimeout` 保证它不会超出调用生命期。
- 单元测试 287 → 294（主机密钥双语义、本地会话逐出/未知关闭 404、glob 截断、grep stderr、readTextFile 故障、verifyStatus）。

## [1.7.12] - 2026-11-26

本版本落实 2026-11-26 代码审查的 P0 与全部 P1 修复（数据完整性、执行语义、审批围栏、PowerShell 黑名单），并完成可快赢的 P2 项。

### 修复（数据完整性）

- **`remote_edit` 不再吞 `$` 替换序列**：旧实现把 `oldText/newText` 直接传给 `String.replace`，`$$`、`$&`、`` $` ``、`$'` 会被解释成别的内容并静默写坏文件；现改用函数替换器，`newText` 永远按字面写入。
- **覆盖写入有明确的原子性语义**：OpenSSH 的标准 SFTP rename 在目标已存在时拒绝，旧实现的「临时文件 + rename」会退化为直接截断写（`remote_edit` 目标必存在，几乎总走这条路）。现改为：优先使用服务器广告的 `posix-rename@openssh.com` 原子覆盖；无该扩展时执行「备份-替换」舞步（旧目标移作 `.sdh-bak-*` 备份、新文件入位、成功后清备份、失败时回滚原目标），并在返回值注明 `atomic:false`/`backup-replace`；Windows 目标与无 rename 支持的运行时仍直写并如实注明。
- **上传覆盖不再有「先删后挪」空窗**：旧流程覆盖上传时先 `remove` 目标再 `rename` 临时分片，rename 一旦失败原文件已经没了；现改为单次 `rename` 携带 `overwrite` 标志，续传流程同样收敛为单次覆盖改名。
- **远程文件重命名不再依赖服务器语义**：`/sftp/rename` 增加目标存在预检，目标已存在时返回 `409 TARGET_EXISTS`（附 `targetType`）；客户端弹「覆盖确认」后再带 `overwrite:true` 重发；目标是目录时始终拒绝。此前部分服务器会静默覆盖、OpenSSH 则直接报错，行为不可预测。
- **纳管资源重名防护**：`/server/create` 与 `/server/update` 对重名返回 `409 NAME_EXISTS`，不再默默追加一条与现有资源同名的记录（同名会让 `@引用`/`server` 参数静默绑定到第一条）。

### 修复（执行与编码语义）

- **无 exit-status 的通道关闭不再视为成功**：旧实现把「连接断了但没收到退出码」当 exit 0 处理，写命令可能在结果未知时被报告为成功；现标记 `outcome:'failed'`、附 `note`（channel closed without an exit status）与 `errorCode EXEC_FAILED`。
- **输出捕获按字节且保 UTF-8 完整**：stdout/stderr 捕获改为字节级 Buffer 窗口，SSH 分块切断多字节字符不再产生 U+FFFD；`maxOutputBytes`/`maxStderrBytes`/批量预算现在真正按字节计（此前按 UTF-16 码元，中文输出可超预算约 3 倍）。
- **远端 `timeout` deadline 早于客户端取消**：包装秒数改为 `ceil((timeoutMs-1500)/1000)`，远端 `timeout` 先触发并把退出码 124 映射为 `timeout` 结果，而不是客户端先到点强杀、远端进程继续跑。
- **`withSftp` 超时不再提前释放通道**：超时后等待滞留 handler 结算才释放通道槽，滞留操作不会与下一个排队操作在同一连接上竞速。

### 修复（安全与边界）

- **Web 载体审批围栏 fail-closed**：`registerRoutes` 在 connection 服务缺失或无 `requestRejection` 时返回 `503 FENCE_UNAVAILABLE`，不再静默放行（Desktop Connection Fetch 载体本就按会话管控，不受影响）。
- **PowerShell 根删除黑名单可挡管道与通配**：旧规则按 `|` 切分语句导致 `Get-ChildItem C:\ -Recurse -Force | Remove-Item -Recurse -Force`、`rm -r -fo C:\*`、`del /s /q C:\*` 全部放行；现按整条管道判定「删除 cmdlet + 递归标志 + 根目标」三条件，通配根、`-Path` 参数形式与 `ri`/`rd` 等别名一并覆盖；无递归标志的普通管道删除仍放行。
- **secrets 密钥损坏不再静默轮换**：密钥文件存在但不可读/非 32 字节时抛出带修复指引的错误，不再悄悄生成新密钥把旧密文变成永久不可解（仅文件缺失时才生成新密钥）。
- **后台日志目录收紧为 0700**：远端 `nohup` 日志目录创建成功后 `chmod 700`（回退 `/tmp` 的分支不受影响），避免其他本地账号枚举日志。

### 修复（发布链路）

- **SSH 集成测试自 v1.7.10 起必红的问题**：测试内嵌 ssh2 服务器的 exec fixture 对探针命令返回 `hello uname -s`，无法通过 v1.7.10 引入的 `dialectFromProbe` 校验；fixture 现对 `uname -s` / `cmd.exe /c ver` 返回真实探针输出，`npm run test:ssh` 恢复通过（P0）。
- **SFTP 集成 fixture 改为 OpenSSH 语义**：RENAME handler 在目标存在时返回 FAILURE（此前无条件覆盖，掩盖了真实服务器的拒绝行为），并新增覆盖写断言。

### 变更（内部质量）

- `errorBody` 在 SshError 时附带 `code`/`fingerprint`，客户端 `api()` 错误对象附带 `code`/`fingerprint`/`status`/`targetType`，结构化处理取代解析本地化文案。
- 目录列表缓存按「远程服务器 id / 本地适配器实例」分作用域，会话级本地文件页不再共享 `__local__` 单一缓存键；超过 8 MiB 的请求体现在能收到真正的 413 JSON 而不是连接重置。
- `publicConfig` 补齐 `poolMaxServers`/`maxChannelsPerServer`/`localRoot`；测试桩记录 schema 默认值，`APPLY_DEFAULTS` 与 `Config` schema 的 25 个默认值有逐键 parity 测试守护。
- 单元测试 272 → 287：新增字节捕获/UTF-8 边界、无退出码失败、withSftp 通道持有、rename 409/覆盖、重名 409、围栏 503、413 排水、secrets 坏密钥、APPLY_DEFAULTS parity、上传/重命名源码断言。

## [1.7.11] - 2026-11-25

### 新增（文件列表 / 网格视图切换）

- 文件管理工具栏新增列表/网格视图切换（分段控件，位于「传输记录」之后；工作台本地文件页没有传输记录按钮，此时紧跟搜索按钮）。网格视图把每个条目渲染成竖向卡片：大图标在上、名称在下（最多两行、超长省略），按容器宽度自动换行排列，窄面板也不会挤成一行。
- 两种视图共用同一套交互：点击进入目录/预览文件、右键菜单、`@` 引用与「更多操作」按钮，网格卡片上这两个按钮悬浮时浮在卡片右上角。
- 网格视图为图片文件（`png/jpg/jpeg/gif/webp/bmp/ico/svg`）显示真实缩略图：复用 `/sftp/read` 通道按 `base64` 读取，单图预算 2 MiB，超出（或读取失败）回退文件类型图标，不做残缺解码；缩略图仅在卡片进入视口附近时懒加载，同一时刻最多 3 个读取共享连接池；blob URL 按目录持有，切换目录即撤销，内存不随浏览历史累积。
- 视图选择记忆在 `localStorage`（`dsh-ssh-workbench.files.viewMode`），刷新或重开面板后保持；远程 SFTP、工作台本地文件、右侧栏层级页共用同一份偏好。

### 新增（文件行「引用到对话」）

- 文件行在鼠标悬浮（或键盘焦点进入）时，在「更多操作」按钮左侧多出一个 `@` 按钮：点一下就把该文件/目录作为引用插入当前会话的输入框。文件生成 `file` 引用、目录生成 `folder` 引用，文案与 DSH 官方 `@` 文件引用一致（目录末尾保留 `/`，路径含空格时用 `@"path"` 引号形式），模型收到的是 `@<路径>`。
- 插入复用 DSH 官方引用通道（`slash/input-insert-reference`），因此输入框里显示的是官方引用 chip；通道不可用时回退为插入 `@路径 ` 纯文本。工作台内的文件页没有会话上下文时自动取当前打开的会话，仍然失败则在文件列表上方给出提示。
- 引用按钮与「更多操作」共用 24×24 的图标按钮样式，不额外占用行宽，不改变原有菜单行为。
- 引用成功/失败的提示改走 DSH 官方 `Toast`（顶部悬浮、自动消失）：此前提示行插在文件列表上方，显示期间会把整列内容向下推 24px，2.6 秒后再弹回，属明显的布局跳动。

### 修复（确认弹窗按钮未遵循 DSH 设计）

- 远程文件删除、重命名、新建文件夹、上传冲突以及删除纳管资源的确认弹窗，统一改用 DSH 官方 `Button` primitive（次要操作 `outline`，主操作 `primary`；删除操作沿用官方错误色 `outline`），不再使用插件自绘的 ghost/danger 按钮；按钮高度、内边距、圆角和间距与官方确认弹窗一致。
- 删除操作执行期间，取消与删除按钮都会禁用；取消按钮自动获得焦点，与官方弹窗行为一致。

### 变更（层级页去掉多余的「选择目录」）

- 「系统文件浏览使用层级模式」开启后的工作区文件页不再显示「选择目录」按钮：该页固定以当前会话目录为根，且已有面包屑、返回/上级、可点击路径与 `~` 图标回到根目录，系统目录选择器既跳不出会话目录、也不比现有导航更快，属于重复入口。
- 同时移除仅为该按钮注入的 `uiWorkspace` 依赖与服务句柄，插件不再申请该服务。

### 修复（远程执行偶发「ssh2 module has no Client export」）

- 重写 `vendor` 内 ssh2 的加载方式（新增 `lib/core/ssh2-loader.js`）：先 `require()` 并清理可能被污染的 `require.cache`，再退回动态 `import()`、二次 `require()`、带版本号参数的 `import()`，并同时接受 CJS 以命名导出、`default`、`module.exports` 三种形态暴露的模块；不再依赖单一 ESM 互操作结果。
- 加载失败不再被永久缓存：此前一旦某次加载失败（例如插件重装时短暂读到空的 vendor 文件），`ssh2Promise` 会把这个拒绝缓存到宿主进程结束，导致远程执行与 SFTP 全部报错，只能重启 DSH 才能恢复。现在失败会清空缓存，下一次调用自动重试。
- 说明：宿主内存中已固化的旧状态需要重启 DSH 后才会消失；此修复保证之后不会再次出现「重启才能恢复」。

### 变更（内部清理）

- 本地面板的作用域缓存改为有上限的 LRU（8 个会话目录），淘汰与宿主拆卸时都会关闭对应适配器的文件句柄；正在传输中的适配器不会被回收。
- 分块上传/下载只使用开启该传输的适配器，不再根据会话 id 前缀猜测回退，避免跨会话句柄串用。
- 客户端把本地文件后端的合成资源 id 收敛为一个常量，服务端与客户端各定义一次，调用点不再重复字面量。

### 修复（跨平台路径处理，Windows 远程）

面向 Windows 远程资源（以及 Windows 宿主的本地面板）补齐了此前只在 POSIX 路径上成立的假设。macOS 本地与 Linux 远程已实测通过；Windows 一侧按代码路径修正，待实机复核。

- **远程登录目录不再丢失**：远程 home 探针此前只认以 `/` 开头的返回值，Windows 的 `C:/Users/x` 会被判为失败并回退到 SFTP 根 `/`，文件面板一打开就是盘根列表；现在接受盘符与 UNC 形态，直接落在登录目录。
- **新建/重命名不再拼错绝对路径**：对话框里输入 `C:\Users\x\new` 一类路径不再被当成相对路径拼到当前目录后面；同时开启层级模式（`lockRoot`）时，越界路径会在提交前被拦下。
- **SFTP 列表不再混用分隔符**：目录条目路径按远端 root 实际使用的分隔符拼接，`C:\Users\x` 下得到 `C:\Users\x\name`，`C:/Users/x` 下得到 `C:/Users/x/name`，不再出现 `C:\Users\x/name`；盘符根（`C:`）单独补回分隔符。
- **搜索结果路径与层级正确**：层级页搜索结果按导航根的分隔符拼接，Windows 下不再出现 `C:\A/B` 混排；缩进层级与目录标签改为按 `/` 和 `\` 双分隔符切分，Windows 下不再一律压平成 0 级、目录标签不再为空。
- **上一级与面包屑改用段感知比较**：`goUp` 与面包屑判断是否仍在导航根内时，不再用字符串前缀 `startsWith`（根 `/a/b` 会把 `/a/bc` 误判为子目录），且比较前统一分隔符并对盘符/UNC 折小写。
- **隐藏文件判定统一**：列表条目新增 `hidden` 字段，面板据此过滤；`lib/core/localfs.js` 三平台一律按 `.` 前缀判定。说明：Node 的 `fs.Stats` 不暴露 Windows 隐藏属性（逐条调用 `attrib` 成本高且受 OEM 代码页影响），因此 Windows 上「显示隐藏文件」只覆盖点号命名的文件，这一限制已写入 README。
- 客户端新增一组跨平台路径助手（`isAbsoluteFilePath`/`normalizeFilePath`/`relativeToRoot`/`isWithinFilePath`/`filePathDepth`/`dirNameOf`），原先散落在面板、面包屑、搜索结果里的路径判断全部收敛到这里；服务端的 `sftpPathSeparator`/`joinSftpPath` 同样导出，便于单测。
- 大小写折叠只用于**比较**：`relativeToRoot` 返回的路径段保留用户/服务器写的原始大小写，否则 `C:\Users\Duobao` 的面包屑会显示成 `users\duobao`。
- 新增 `test/path-helpers.test.js`：直接从 `lib/client.js` 抽取上述助手求值（不复制实现），覆盖 POSIX/盘符/UNC 三种绝对形态、分隔符与大小写归一、段感知包含判断、相对层级与目录名、返回段的大小写保留，以及 `joinSftpPath` 的六种根形态。

### 新增（远程读取吞吐：按预算放大 SFTP 读请求）

远程网格缩略图与预览要把文件整段读回本地，而这条路径此前一直用 ssh2 默认的 64 KiB 读块：在 82 ms 往返的链路上，1.2 MiB 的图片要 5.1 秒，瓶颈是往返次数而不是带宽。

- `lib/core/ssh.js` 的 `readRemoteBuffer` 改为按调用方预算设置 `highWaterMark`（新增 `sftpReadHighWaterMark()`，上限 1 MiB、下限保持 ssh2 默认的 64 KiB），同一次读取的往返轮次因此少了一个数量级：同一张 1.18 MiB 的 PNG，1 MiB 读块耗时 3.7 秒（319 KB/s），默认 64 KiB 为 5.1 秒（231 KB/s），**快 38%**（三轮交错重测的中位数；256 KiB 与 4 MiB 都更差）。
- 小预算读取不会因此多拉数据：256 KiB 的预览请求仍只取 256 KiB（`truncated` 照常标记），只有大文件才用满 1 MiB 读块。
- 明确否决了「打开 SSH 层压缩」这条更直觉的方案：同一链路上 `zlib@openssh.com` 实测更慢（PNG 5.97s vs 5.13s，慢 16%；文本 4.01s vs 4.06s 在噪声内）。原因是 PNG/JPEG/WebP 本身已压缩，zlib 压不掉字节，只增加两端 CPU；真正的瓶颈是往返延迟。该结论记在这里，避免以后重复踩坑。
- 新增 `test/path-helpers.test.js` 中的 `sftpReadHighWaterMark` 用例：默认 1 MiB、按预算收缩、不小于 64 KiB、非法预算回退到上限。

### 修复（远程登录目录探测失败后不再重试）

- 远程文件面板首次打开时若登录目录探测失败（主机休眠、VPN 断开、握手超时等），此前会把这次失败当成定案：该资源在整个会话里都停在 SFTP 根 `/`，切走页签再切回来也不会重新探测，只能重开工作台。
- 现在失败只是那一刻的结论：面板停留在该资源上时按 2s → 4s → 8s … 的退避（封顶 60 秒）自动重探，主机恢复后无需任何操作就会落到登录目录；切走再切回仍会立刻重试（受同一冷却约束，避免死主机被反复握手）。
- 单次探测有 20 秒看门狗，永不返回的请求不会一直占着「探测中」标记而堵死后续重试；探测成功即停止重试并清除退避计数。
- 顺带修掉一个竞态：客户端 5 秒的兜底失败快照不再覆盖之后才到达的成功结果（此前 6 秒才返回的 home 会被 5 秒的失败挡住，直到下次重试）。
- 退避曲线抽成 `homeRetryDelay()` 并新增 `test/home-retry.test.js`（从 bundle 抽函数求值），覆盖首轮 2s、逐次翻倍、封顶 60 秒以及脏计数（`undefined`/`NaN`/负数/小数）。

### 修复（连接失败提示未本地化）

- 断开或不可达的资源上新建终端时，ssh2 的原始报错 `Timed out while waiting for handshake` 会原样显示在中文界面里；现在这类握手/连接超时同样归入「无法连接该资源：…」，与 `ECONNREFUSED`、`EHOSTUNREACH`、`getaddrinfo` 等失败共用同一条本地化文案。
- 新增 `test/workbench-errors.test.js`：从 bundle 中抽取 `workbenchTerminalOpenError` 求值，覆盖握手超时、套接字/DNS 失败、终端上限/未知资源/资源被禁用，以及未知错误保持原文不改写。

### 新增（终端打开过程可见）

- 点「+」新建终端时，页签条右侧立刻出现一行进度提示：`正在连接 <资源名>…` / `正在打开本地终端…`，带小 spinner 与 `role="status"`（`aria-live="polite"`）。此前点击后界面毫无反应，而路由要等 ssh2 握手结束才返回——资源不可达时最久约 15 秒没有任何反馈，用户只能反复点击。
- 客户端给 `/terminal/open` 加了 20 秒上限（比 `connectTimeoutMs` 的 15 秒稍宽）：超时后提示「连接 <资源名> 超时（20 秒），请检查网络或资源是否在线」，并撤销进度提示。若请求在放弃之后才姗姗返回并真的建好了会话，客户端会立刻把它关掉，不留在宿主里占终端槽位。
- 进度提示用单调序号（`openSeqRef`）绑定本次打开，快速连点多个资源时不会被过期请求提前清掉。

### 新增（界面冒烟测试 `test/ui/`）

- 新增 `npm run test:ui`：用 Chrome DevTools Protocol 驱动**真实 DSH 桌面窗口**做端到端冒烟，而不是断言 bundle 源码字符串。覆盖十一个场景：工作台文件面板工具条顺序、远程面板视图切换位于「传输记录」之后、列表/网格切换与偏好持久化、面包屑进出目录、网格卡片悬浮操作、删除确认弹窗按钮规格、Markdown 预览、网格缩略图解码与超限回退、远程登录目录解析、远程网格缩略图，以及不可达资源的「连接中提示 + 超时文案」（需设 `DSH_UI_UNREACHABLE=<资源名>`，否则跳过）。
- 脚本自行完成认证与定位：从 `~/.dsh/.credentials.yaml` 读取 `client-connection/browser-session` 的 secret 现签 `dsh-auth-*` cookie，并通过 `lsof` 探测正在监听的 DSH 端口，无需手工登录或写死端口。
- fixture 由脚本在 `$HOME` 下临时创建（PNG 用内置 zlib 手写编码，不引入依赖；超限样本用随机噪点保证真的超过 2 MiB 预算），跑完自动清理；`DSH_UI_KEEP=1` 可保留现场。
- 每个场景开始前强制重载，避免工作台页签与目录状态跨场景泄漏；关闭浏览器前先导航到 `about:blank`，让页面 `pagehide` 里的 beacon 关掉本次打开的终端会话——否则每跑一次会泄漏一个 PTY，累计 12 次后宿主拒绝再开终端。
- 环境变量：`DSH_UI_SERVER`（远程目标，默认 `aly`）、`DSH_UI_UNREACHABLE`（不可达资源名，用于超时场景）、`DSH_UI_PORT`、`DSH_UI_HEADLESS=0`（显示窗口）、`DSH_UI_KEEP=1`（保留 fixture 与 profile）。

## [1.7.10] - 2026-11-14

### 修复（Windows 资源「测试连接」误报）

- 连接测试不再依赖资源记录里的 `platform` 提示：先按提示方言探测，失败后自动尝试另一种方言；Windows 探针改用 `cmd.exe /c ver`（部分 Windows OpenSSH 配置下 `cmd /c ver` 会被错误解析成带引号的 `ver`）。以实际成功的探针决定 `platform`，并在成功后触发 facts 刷新/持久化。此前 Windows 资源保存为 `posix` 时测试连接会一直红色报错，但 AI 执行却正常。
- 测试连接成功后自动刷新资源列表，把探测到的方言与主机名持久化到资源记录。

### 修复（连接失败缺少提醒）

- 资源「测试连接」失败时，除行内结果外，同时通过 DSH 官方 `Toast` primitive 在界面顶部弹出可见提醒（约 4 秒后自动消失，`role="alert"`）；网络异常/请求失败也走同一条提醒通道，不再只写进容易忽略的行内文案。
- Toast 不可用时保留行内错误回退，插件仍可加载。

### 调整（资源卡片）

- 去掉资源卡片上冗余的系统标签（`Linux`/`Windows` 等），仅保留主机名与连接状态。
- 资源名称超过 10 个字符时在卡片上省略显示（`…`），悬停提示仍显示完整名称；编辑表单不受影响。

## [1.7.9] - 2026-11-14

### 修复（Windows 系统「工作区文件」）

- 层级模式改为按**会话 `cwd`** 创建受限的本地文件浏览根，不再套用工作台本地面板的 `localRoot`。Windows 会话目录在用户目录之外（如 `C:\A\B\lumina`）时也可以正常浏览；越出会话目录仍会被拒绝。
- 面包屑首段显示会话完整路径，Windows 下用 `\` 分隔；路径根为完整 `C:\...` 时不再只显示最后一段。
- 本地文件路由支持 `session` 作用域；分块读写会记录并复用打开它的会话作用域。
- `withinRoot` 对 Windows 盘符/UNC 路径做大小写不敏感比较。
- 层级页工具栏增加「选择目录」按钮（调用 DSH Host 原生目录选择器），选择结果仍限制在当前会话目录内。

## [1.7.8] - 2026-11-14

### 变更（远程执行能力补齐）

- `remote_exec` 的每个 task 支持 `run_in_background`：批量任务里可以混跑前台命令和后台进程，后台任务立即返回远端 pid 与日志，其余 task 继续并发；`timeoutMs` 只约束启动，不再需要为长任务单独切到 `remote_bash` / `remote_pwsh`。
- 远程写入原子化（POSIX）：`remote_write` / `remote_edit` 先写同目录临时文件，再 `rename` 覆盖目标，并尽量保留原权限位；连接中断或写入失败时原文件保持不变。Windows 目标保持直接写入；软链目标写穿链接而不是替换链接。
- POSIX 后台日志从 `/tmp` 移到 `~/.dsh/ssh-workbench/logs`（`DSH_SSH_WORKBENCH_LOG_DIR` 可覆盖），避免系统 tmp 清理；该目录不可写时自动回退 `/tmp`。

### 文档

- README / quickstart / architecture 同步上述行为；明确 composer 下方 pill 只反映工具调用，后台进程启动后 pill 消失不代表远端进程结束。

## [1.7.7] - 2026-11-14

### 新增（工作区文件补齐原生能力）

- 页头补回搜索：走 Host 的 `workspaceFiles/search`（ripgrep），按文件名或路径匹配，输入即搜、结果按层级缩进、右侧显示所在目录，支持清空与 Esc 关闭；结果过多或搜索未完成时给出提示。默认排除 `node_modules`、`dist` 等目录，与官方一致。
- 「在应用中打开」由单个按钮升级为官方同款拆分按钮：主按钮用默认应用打开当前目录并显示该应用图标与名称，右侧箭头列出 Host 上可用的全部应用（来自 `session.workspacePathApplications`，含 Finder/VS Code/GitHub Desktop/终端等），选哪个用哪个。没有可用应用列表时回退为单按钮，按系统默认应用打开。
- 两处都沿用 `remote.workspaceFiles` / `remote.session` 命名空间，只读取 DSH 已提供的宿主能力，不新增后端接口。

## [1.7.6] - 2026-11-14

### 变更（设置页改为即时生效）

- 插件管理页去掉「保存」按钮：每个开关拨动后立即提交该字段并回读生效值。旧 Host 不支持新字段时仍提示重启，而不是谎报成功。
- 三个开关保持一致的三态偏好语义（设置页覆盖优先，未设置回落到 `cordis.patch.yml`）。

### 变更（层级模式按本地/远程分工）

- 「工作区文件」层级页是**本机**目录浏览，因此隐藏只对远程有意义的「上传 / 新建文件夹 / 传输记录」，也不再显示行菜单里的「下载 / 复制文件」——这些仍保留在远程工作台的 SFTP 面板。
- 该页补回 DSH 原生的「在应用中打开」：页头按钮打开当前目录，行菜单对文件/目录用系统默认应用打开（走 Host 的 `session.openWorkspacePath`，因此只对 Host 本地路径生效）。远程 SFTP 页面不显示该入口。

## [1.7.5] - 2026-11-14

### 修复（层级模式对齐官方观感）

- 指南页（开始页）入口改回 DSH 官方的 `workspace` 条目：沿用官方 id、`workspace.files` 命令、`order: 10` 与官方图标，位置回到第一格而不是掉到列表末尾。
- 页签图标改用官方 `FileTypeIcon` 的 folder 图形（16px），与 DSH 自己的「工作区文件」页签一致，不再使用插件自绘图标。
- 页签标题与指南文案仍为「工作区文件 / Workspace files」，与原生页同名。

## [1.7.2] - 2026-11-13

### 新增（系统文件浏览层级模式）

- 插件管理页新增「系统文件浏览使用层级模式」开关，默认关闭。开启后，右侧栏的「工作区文件」页由插件接管，改为带面包屑、后退/上级/根目录导航的层级浏览器；关闭后恢复 DSH 原生文件页。
- 接管页只浏览当前会话目录：根目录固定为会话 `cwd`，输入路径或点击上级都不能越界；文件通过 DSH 资源协议 `dsh-resource://file/session/...` 交给官方预览打开，Markdown/代码/图片/PDF 等仍享受官方预览能力。
- 该开关与 `remoteFileWrite` 一样支持三态偏好：设置页覆盖优先，未设置时回落到 `systemFileHierarchy` 配置（默认 `false`）。
- `POST /dsh-ssh-workbench/prefs` 增加 `systemFileHierarchy` 字段；`GET /state` 的 `config.systemFileHierarchy` 返回实际生效值。

### 修复

- 层级浏览器在接管模式下隐藏资源选择器，避免从「工作区文件」页切换到其他本机/远程资源而绕过会话目录边界。

## [1.7.1] - 2026-11-13

### 新增（右键菜单）

- 远程/本地文件行复用 DSH 官方的 `contextMenu` 服务：右键、`Shift+F10` 与行尾省略号按钮打开同一套菜单，不再使用插件私有的 `primitives.Menu` 弹层。菜单项为打开、下载、复制文件、复制路径、重命名、删除；删除标红并单独分组。
- 菜单动作在打开时按当前行解析，标签跟随界面语言；单个动作失败会写回面板错误行，不会静默失败。
- 官方菜单服务不可用时（例如宿主版本较旧）自动回退到原有省略号菜单，功能不缺失。

### 新增

- 插件管理页新增「允许远程写入」开关：`remote_write` / `remote_edit` 不必再改配置文件，直接在「插件 → 远程工作台」里打开或关闭。开关存在本地偏好（`~/.dsh/ssh-workbench/prefs.json`），未设置时回落到 `remoteFileWrite` 配置，因此既可以用 UI 临时启用，也可以用配置文件做默认值。
- `GET /state` 的 `config.remoteFileWrite` 现在返回**实际生效**的值（偏好优先、配置兜底），设置页、模型上下文与工具拒绝逻辑共用同一判定。
- 写开关变化会立即生效：工具执行时按调用解析，模型上下文每轮重新读取，不需要重启 DSH。
- 设置页在保存后会回读实际生效的值：如果当前运行的 DSH 还是旧版本、后端不接受这个开关，界面会提示「重启 DSH 后生效」，而不是谎报保存成功。

### 新增（文件预览）

- CSV / TSV 直接在预览页签里渲染成表格：逗号/制表符分隔、支持引号包裹与转义、字段内换行、CRLF；可在「表格 / 源码」之间切换。大表按 500 行、40 列截断并分别提示是行还是列被截断。
- SVG 按图片渲染，同时保留「源码」视图；其余矢量/位图格式行为不变。

### 修复

- 文件预览不再静默截断：超过读取上限时，头部显示「已截断」徽标（悬停给出说明），底部行数改用「前 N 行」。之前 1 MB 以上的日志只显示开头部分，但界面看不出任何区别。
- 图片超过预览上限时不再渲染残缺图片，改为明确提示「图片超过预览上限，无法完整显示；请下载后查看」，底部也不再显示无意义的行数。
- 被读取上限截断的表格，底部从「N 行 · M 列」改用「前 N 行 · M 列」，与文本类预览口径一致。

### 变更

- 写工具与上下文里「写入已关闭」的提示不再指向裸配置项，改为提示在插件设置里打开开关。
- `POST /dsh-ssh-workbench/prefs` 现在同时接受 `sidebar` 与 `remoteFileWrite`，返回体带上生效后的 `config`；只传 `sidebar` 仍然兼容。

## [1.7.0] - 2026-11-13

以 1.6.4 为基线的一个中版本：远程执行改为「每次调用显式带目标」，并补齐远程文件工具、多资源并行与执行指示。

### 执行模型：每个远程调用显式带目标

- 移除会话级 active target、`ssh_workbench_target` 工具和原生 `bash` 的远程拦截。原生 `bash` / `pwsh` 现在始终只在本机运行；远程工作只有一条路：显式指定 `server`。
- 工具矩阵统一为 `remote_bash({ server, command })`（POSIX 目标）、`remote_pwsh({ server, command })`（Windows 目标）、`remote_exec({ tasks: [{ server, command }] })`（多目标并行）；两种宿主都注册全部远程工具。
- `@资源名` 不再改变执行状态，只作为本轮目标提示进入上下文；后续无 `@` 的追问不会把命令静默带走。切回本机不需要任何「切换目标」动作。
- 每轮上下文始终注入纳管资源清单（名称 / 平台 / 状态）与显式 server 工具规则；无 `@` 时模型也能直接选目标，并明确禁止读取 `servers.json` 猜配置。
- 删除旧的 `TARGET_NOT_SELECTED`、target store replay/POST `/target`、native bash router 及其测试。

### 远程文件工具

- 新增 `remote_read`、`remote_glob`、`remote_grep`：远程文件读取/查找/搜索，全部显式 `server`，通过 SFTP（read/glob）或目标方言命令（grep）执行，并受结果/输出上限约束。
- 新增 `remote_write`、`remote_edit`：默认关闭，需在配置中显式设置 `remoteFileWrite: true`；`remote_edit` 默认要求 oldText 唯一匹配，可用 `replaceAll: true` 覆盖。
- 原生 `read`/`write`/`edit`/`glob`/`grep` 仍只作用于本地；远程文件能力是显式的 `remote_*` 工具，不做 SSHFS 或透明重定向。
- 新增配置：`remoteFileReadBytes`（262144）、`remoteFileEditBytes`（2097152）、`remoteFileWrite`（false）、`remoteGlobMaxResults`（200）、`remoteGlobMaxDepth`（4）、`remoteGrepMaxResults`（200）。

### 多资源并行

- `remote_exec({ tasks: [{ server, command, workdir?, timeoutMs? }], concurrency? })` 一次调用跨多台服务器并行采集；不读取也不改变任何会话目标状态。
- 全量预检后再执行：任一 task 的目标/命令/目录/超时非法时整批拒绝，不会执行一半；单任务失败、传输错误或超时只影响该任务，结果按输入顺序返回。
- 声明 `isConcurrencySafe: true`，由 DSH 工具批处理调度并行；工具内部再按 `batchConcurrency`（默认 4，上限 8）跨服务器并发，并受单连接 `maxChannelsPerServer` 约束。
- 配置新增 `maxBatchTasks`、`batchConcurrency`、`maxBatchOutputBytes`；输出预算按任务均分，避免一次 fan-out 撑爆上下文。

### 状态查询性能

- `remote_exec` 新增 `probe:false`：跳过方言探测和 `timeoutGuard` 能力探测，直接用 `facts.dialect` / 记录平台判断。
- 新增 `connectTimeoutMs`：按调用限制 SSH 建连时间，一路透传到 broker 的 `readyTimeout`；状态类批量查询可用 `probe:false + connectTimeoutMs: 4000`，避免不可达目标拖满 15–30 秒。

### 执行指示（composer pill）

- 底部 pill 是执行账本的只读投影，结构对齐 DSH Token 用量卡：标题「远程执行」+ 总次数、分隔线、目标名 → 次数；不显示成功/失败或用时，不承担切换目标或打开工作台。
- 远程调用进行中显示实时目标：单目标 `host165 · 执行中`，多目标 `2 个目标 · 执行中`；结束后回退为本会话次数（`远程执行 · N 次`）。1.5 秒轮询。
- 通过 around-dispatch 的 `tools/execute` 钩子维护内存 in-flight 记录，覆盖全部 `remote_*` 工具；不恢复 active target，不改变执行语义。

### 安全

- 黑名单 guard 从工具参数解析显式 `server`；`remote_exec` 逐 task 校验，任一 task 命中则整批拒绝；方言事实缺失时同时跑 POSIX 与 PowerShell 规则。
- 原生 `bash` / `pwsh` 是本地工具，不再经过远程黑名单。

### 整理

- 模块按当前职责重命名：`mentions.js`（@ 提示）、`posix-shell.js`（POSIX 命令构造）、`remote-shell-tool.js`（远程 shell 工具）、`managed-context.js`（每轮上下文注入）、`execution-stats.js`（执行统计）。
- 删除遗留死代码与过时注释，统一文档与代码中的执行模型表述。
- 测试 220/220，SSH/SFTP 集成测试通过。

## [1.6.4] - 2026-11-09

### 品牌统一：SSH Workbench / 远程工作台

- 插件、npm 包、GitHub 仓库与文档从 `sdh-ssh-ops` 改名为 `dsh-ssh-workbench`；中文名统一为「远程工作台」，英文名 **SSH Workbench**。
- 模型工具 `ssh_ops_target` 改名为 `ssh_workbench_target`；Web 数据面路由 `/sdh-ssh-ops/*` 改为 `/dsh-ssh-workbench/*`；Client 模块 id、localStorage key、CSS 命名空间同步更新。
- 数据目录从 `~/.dsh/ssh-ops` 迁移到 `~/.dsh/ssh-workbench`，旧目录在首次启动时自动迁移；仍可用 `DSH_SSH_WORKBENCH_DIR` 覆盖。
- 安装包继续零运行时依赖、自包含；README 增加 npm 安装方式，并补充远程工作台定位与差异化说明。

## [1.6.3] - 2026-11-09

### 自包含安装：不再需要原生编译

- 移除 npm 运行时依赖 `ssh2`，把 ssh2 1.17.0 和它的纯 JS 依赖（`asn1` / `bcrypt-pbkdf` / `safer-buffer` / `tweetnacl`）vendor 到 `vendor/`；`broker.js` 直接动态 import 包内副本。
- 修复在未安装 Xcode Command Line Tools 的 Mac 上安装时，`cpu-features` 的 `node-gyp` 编译失败或被 DSH 安装器 60 秒无输出看门狗终止、界面显示「未能获取安装结果 / exit code 1」的问题。
- 安装插件不再需要编译工具链，也不额外下载依赖，离线机器可安装；发布包约 515 KB（解压约 2.1 MB），随包附带 `vendor/NOTICE.md` 及各组件 LICENSE。ssh2 的可选原生模块（`cpu-features` / `nan` / `sshcrypto.node`）不随包携带，自动回退纯 JS 实现。
- 集成测试改用 `vendor/ssh2`，不再依赖本机 DSH profile 中安装的 ssh2；CI 增加 SSH/SFTP 集成测试步骤。

## [1.6.2] - 2026-11-08

### 开源文档收敛

- 删除仓库中的过程性文档：v1.3 QA 报告/修复记录/证据截图与脚本、旧设计文档（design-v1.0）、命名计划、产品文案内部文档；仓库只保留 README、quickstart、architecture、CONTRIBUTING、SECURITY、CHANGELOG。
- 测试与示例数据脱敏：真实服务器地址/主机名/用户名替换为文档专用地址（`192.0.2.0/24` 等）与通用占位符，不再包含个人目录路径。
- 文档链接收敛：README/CONTRIBUTING/architecture 只链接当前维护文档；`package.json` 的发布清单同步精简。
- 无用户可见行为变化；`npm test` 213/213。

## [1.6.1] - 2026-11-08

### 收尾：死代码清理 + 文档归档

- 移除已下线/未使用代码：`~/.ssh/config` 导入器（`parseSshConfig` / `importSshConfig` / `readSshConfig`）及测试、`selectServers`/`serverSummary`/`findServer`、`collectMentions`、`dialectLabel`、`adapterForDialect`、`createRemoteBashTool` 兼容别名、`/server/refresh-facts` 死路由，以及 client 端 6 个未引用函数与 5 个未使用图标常量。
- 文档清理：移除 v1.3 实测/修复/证据记录、旧设计文档与产品文案内部文档；仓库只保留用户文档（README/quickstart/architecture）与贡献者文档。
- 文档校正：README/CONTRIBUTING/quickstart/architecture 与当前实现对齐（方言探测、`remote_bash`/`remote_pwsh`、后台任务、平台徽标、测试命令与目录结构）。
- 权限分级（readonly/write/full）确认不做；安全定位保持“黑名单 best-effort + DSH 审批 + 最小权限 SSH 账号”。
- 无用户可见行为变化；`npm test` 213/213，SSH/SFTP 集成测试通过。

## [1.6.0] - 2026-11-08

### 后台任务 + Windows 本地文件面板/平台徽标

- **后台任务统一**：`run_in_background: true` 从“直接报不支持”改为真正启动远端后台进程。POSIX 目标用 `nohup "$SHELL" -lc` 启动并把 stdout/stderr 重定向到 `/tmp` 日志；Windows 目标用 `Start-Process -RedirectStandardOutput/-RedirectStandardError -WindowStyle Hidden -PassThru` 启动内层 PowerShell 脚本。启动器输出 pid/日志标记，工具返回 pid、日志路径以及 `tail -f` / `kill`（POSIX）或 `Get-Content -Wait` / `Stop-Process`（Windows）提示；没有产生 pid 时返回 `REMOTE_BACKGROUND_FAILED`。原生 bash 路由（POSIX 宿主）同样支持。
- 后台进程与工具调用脱离，调用返回后继续运行；它不在 DSH 本地 `job_*` 注册表里，`timeoutMs`/取消只作用于启动调用。POSIX 日志生成在 `/tmp`，可能被系统清理。
- **Windows 本地文件面板**：面包屑、上级目录、路径拼接、预览文件名全部改为按根路径识别分隔符（`C:\` / UNC 用 `\`，其余用 `/`）；修复 Windows 上 `C:\Users\...` 被当成一个路径段、混合分隔符导航的问题。
- **平台徽标**：资源列表/设置页新增 Linux / Windows 徽标，取自连接后探测的 `facts.dialect`；连接测试结果显示探测到的平台；`/servers`、`/state` 与 `serverSummary` 都返回 `dialect`。
- 后台任务的 PowerShell 启动脚本同样经过 `-EncodedCommand`，无本地 shell 依赖；POSIX 启动器在 `sh -c` 内运行，fish/csh 登录 shell 只需要解析外层简单命令。

## [1.5.0] - 2026-11-08

### 目标方言自动探测 + Windows 目标 `remote_pwsh`

- **方言探测**：连接测试/选中目标时执行 `uname -s`（POSIX）和 `cmd /c ver`（Windows）探测目标真实方言，写入 `facts.dialect`；清单里的 `platform` 降级为探测前的提示值。原生 bash 路由、`remote_bash`、`remote_pwsh`、超时包装、broker 的 cwd 前缀与连接探针、目标上下文统一读取 `effectiveDialect()`，不再相信手填字段。
- **`remote_pwsh`（Windows 目标）**：macOS/Linux 与 Windows 宿主都注册。命令包装成 UTF-16LE base64 的 `powershell -NoProfile -NonInteractive -EncodedCommand`，不依赖 sshd 默认 shell 是 `cmd.exe` 还是 PowerShell，也避免引号转义；脚本内强制 UTF-8 输出、`workdir` 用 `Set-Location -LiteralPath`、显式回传 `$LASTEXITCODE` / `$?`。Windows 没有 POSIX `timeout`，超时/取消只停止客户端等待，结果文本会明确提示进程可能仍在运行。
- **PowerShell 黑名单**：`ctx.tools.guard()` 按工具名路由规则集，新增 `Format-Volume`、`Clear-Disk`、`Initialize-Disk`、`Remove-Partition`、`diskpart`、`bcdedit`、`cipher /w`、`vssadmin/wbadmin delete`、整盘/系统目录递归删除等（仍是 best-effort，不是权限边界）。
- **工具矩阵**：POSIX 宿主 = 原生 `bash`（POSIX 目标）+ `remote_pwsh`（Windows 目标）；Windows 宿主 = `remote_bash`（POSIX 目标）+ `remote_pwsh`（Windows 目标）。`remote_bash` 与 `remote_pwsh` 会互相拒绝错误方言并给出改用建议，即使 `platform` 提示填错也能靠探测纠正。
- `ssh_workbench_target` 的描述/返回与目标上下文按方言给出正确工具名（`bash` / `remote_bash` / `remote_pwsh`）和 `workdir` 参数写法；连接测试结果返回探测到的平台。

## [1.4.0] - 2026-11-08

### Windows 宿主可远程执行：插件自有 `remote_bash` + 条件式目标上下文

- **根因**：Windows 版 DSH 按平台禁用内置 `bash`（`dsh-web-app` 的 preset 里 `tool-bash` 带 `disabled: process.platform === 'win32'`，同时只启用 `pwsh`）。插件此前通过 `tools/execute` 拦截名为 `bash` 的工具调用，因此在 Windows 宿主上永远不命中：远程执行静默失效，但 `@资源` 注入的上下文仍写着“bash 在远端执行”。
- **Windows 宿主**上现在注册插件自有工具 `remote_bash`（POSIX 目标）：参数 `command` / `workdir` / `timeoutMs`，复用现有 SSH 运行时、远端 `timeout` 包装、输出截断、危险命令黑名单与活动记录；原生 `pwsh` 不再被拦截，始终只在本机执行。
- **POSIX 宿主**（macOS/Linux）行为不变：继续复用原生 `bash` 路由，保留原生终端卡片与全部参数语义。顺带修复了“目标被标成 Windows 时，上下文仍声称 bash 可远程执行”的误导。
- **目标上下文条件化**：只有宿主确实存在远程执行通道时才注入；文案按宿主平台使用正确的工具名（`bash` / `remote_bash`）与 `workdir` 参数写法；`ssh_workbench_target` 的描述、成功返回和 detach 返回同步更新。
- 黑名单 guard 同时覆盖 `bash` 与 `remote_bash`。
- **修复 Windows 上工作台“本机”终端**：此前固定给本地 shell 传 POSIX 的 `-i`（`cmd.exe`/`pwsh` 不接受），现在按 `terminalEnvironment().platform` 分支，Windows 直接启动首选 shell（ComSpec）。
- 本版本尚未包含 Windows 目标执行（`remote_pwsh`）；Windows 目标暂由上下文明确提示不可用。

## [1.3.14] - 2026-11-08

### 工作台顶栏按钮与 DSH 窗口控件对齐

- macOS 侧边栏收起后，工作台顶栏与 DSH 的「展开侧边栏 / 新会话」窗口控件同排；此前两组的图标尺寸（14 vs 16）、按钮间距（2px vs 8px）和垂直基线（48px 居中 vs leading 控件 top 11px）不一致，看起来一排按钮不齐。
- 现在统一为官方 `HeaderLeadingControls` 规格：28×28 命中区、**16px 图标**、按钮之间 **8px** 间距；顶栏内容下移 2px，与窗口控件中心线对齐；左侧从 `--dsh-frame-leading-clearance` 处开始，和官方控件保持同一节奏。
- 「+」按钮外层菜单容器改为 flex 居中，避免因行盒高度让两个图标按钮差 1px；顶栏内按钮现在处于同一水平线上。
- 只影响 macOS 桌面顶栏；Web/Windows 的 38px 顶栏与既有布局不变。

## [1.3.12] - 2026-11-08

### 主机密钥变化时提供显式“更新信任”

- 修复：服务器重装/迁移导致主机密钥变化时，连接虽然会失败，但界面此前只在“首次未信任”时给出信任入口，已信任过的地址无法在 UI 里更新指纹。
- 现在测试连接如果发现**已知地址的指纹与保存值不同**，会展示「服务器主机密钥已变化」：同时给出原指纹与新指纹、风险提示（若非本人变更需警惕中间人攻击），并提供「更新信任」按钮；确认后覆盖保存新指纹。
- 首次连接仍是「是否信任」的 TOFU 确认；后续正常连接不做任何变动。英文文案同步。
- README / quickstart / SECURITY 增加设备更换/重装后的处理说明。

## [1.3.11] - 2026-11-08

### 主机指纹首次信任文案改为“是否信任”

- 首次连接出现未知主机密钥时，不再要求用户先去服务器控制台/云平台核对指纹，改为简单的信任确认：
  - 标题：是否信任该服务器的主机密钥？
  - 说明：信任后会保存该指纹；以后若主机密钥变化，连接会被拒绝。
  - 按钮：信任 / 取消。
- 这是标准的 TOFU（首次使用即信任）语义：是否信任由用户自己决定；安全兜底仍是保存指纹并在后续指纹变化时拒绝连接。英文文案同步。
- README / quickstart / SECURITY 的说明同步调整。

## [1.3.10] - 2026-11-08

### 工作台顶栏适配 macOS 桌面窗口 chrome

- macOS 桌面下 DSH 使用 hiddenInset 标题栏：工作台顶栏现在占据 48px 窗口顶带（`--dsh-frame-top-clearance`），并在左侧导航收起时用 `--dsh-frame-leading-clearance` 在左侧避让红绿灯与「展开侧边栏 / 新会话」控件；不再与窗口按钮重叠，图标与官方页签/页头基线对齐。
- Web GUI、Windows 及非 macOS 载体保持原来的 38px 顶栏，不受影响。

## [1.3.9] - 2026-11-08

### 工作台本地根目录改为本地用户主目录

- 本地文件面板与本地终端的默认根目录，从 DSH Host 默认工作目录（Desktop 下通常是 `~/.dsh/profiles/desktop`）改为**操作系统用户主目录**（`$HOME`），与常见 SSH 客户端的「本地」面板习惯一致；`~/.dsh` 等目录仍在主目录下，可直接浏览。
- 新增插件配置 `localRoot`：填绝对路径或 `~/...` 可固定工作台本地根目录；相对/非法值回退用户主目录并记 warning。
- 本地文件访问仍严格限制在该 root 内，越界路径与指向外部的符号链接继续拒绝；面包屑显示真实路径。
- 文档同步（README 能力/限制/配置表、quickstart、architecture、product-copy）。

## [1.3.8] - 2026-11-08

### 远程工作台实测修复（安全 / 数据 / 体验 / 性能）

本版本修复了 v1.3.7 远程工作台实测中确认的问题（实测记录未随仓库发布）。

**本地文件安全与数据（localfs）**

- **修复符号链接越界写**：`write` / `mkdir` / `rename` 目标如果经由 root 内符号链接指向 root 外（包括「链接目录 + 新文件名」这种尚不存在的子路径），现在一律拒绝；此前会被写到工作区外。
- **修复删除「链接→目录」导致数据丢失**：删除符号链接现在只 unlink 链接本身，绝不 follow 到目标；此前会递归删掉真实目录树。指向 root 外的链接也可以安全删除。
- **修复 root 含符号链接组件时无法导航**：`/localfs/root` 与 `list` 返回的路径统一 realpath 规范化，macOS `/tmp`、`/var/folders` 或软链工作区下可以正常进入子目录、读取/预览文件。
- **local rename 语义对齐远端**：rename 符号链接只移动链接本身，目标已存在时明确报错（不再静默覆盖）。
- `remove('')` 不再能删除工作区根；本地 list 用 lstat 区分 `dir/file/link`，并补齐 `longname/mode/uid/gid/atime` 等字段。

**工作台客户端**

- **工作台内文件预览**：右栏单击文件现在直接在工作台里打开预览（文本/图片/二进制提示，可关闭回到原目录）；此前必报「当前宿主不支持打开预览页签」。
- **进入工作台不再自动多开本地终端**：空态与「+」菜单是唯一入口，行为与文档一致。
- **页签焦点**：新建/切换/关闭页签后自动聚焦对应终端，切过去直接打字即可。
- **仅活动页签轮询**：非活动页签暂停长轮询并中止在途请求，切回时按 cursor 续读；修复 ≥6 个页签占满连接池导致输入回显 >15s 的问题。
- **输入顺序**：按键输入改为串行队列，单飞发送，避免慢链路下乱序/丢字（失败不阻塞后续按键）。
- **关闭/刷新会话回收**：卸载时继续 fetch 关闭，另加 `pagehide/beforeunload` 的 `sendBeacon` 兜底，并对「open 尚未返回时页面已卸载」的会话补发关闭，减少 12 槽位被历史会话占满的问题。
- 目录列表加请求序号，避免快速导航时旧响应覆盖新目录；终端主题初始化、分栏拖拽监听清理与比例持久化、本地根标签显示真实路径。
- 终端打开错误本地化：页签上限、资源不存在/已禁用、无法连接等映射为可操作文案；远程文件面板默认打开登录用户的 home（通过新增 `/sftp/home` 获取，失败回退 `/`）。

**终端与数据面**

- 终端滚动缓冲按 UTF-16 码点边界截断；12 会话上限的并发竞态修复；`close()` 立即唤醒挂起的长轮询并返回 `exited:true`。
- 新增 `runtime.sftpHome()` 与 `GET/POST /sftp/home`；SFTP 错误补充「操作 + 路径」上下文；请求体超限返回 413；`write-chunk/read-chunk` 的 `offset` 必须为非负整数。
- 本地上传完成后目录缓存会失效（此前最长 5s 看不到新文件），activity 不再记 `unknown`。

**文档**

- 更新 README / quickstart / architecture / product-copy：工作台预览、远程默认 home、本地根目录真实路径、终端生命周期（刷新/关闭尽力回收，异常退出仍依赖 30 分钟空闲回收）、xterm 内联说明。

## [1.3.7] - 2026-11-08

### 修复：终端/文件分栏出现两条竖线

- 终端与右侧文件管理之间的 5px 拖拽分隔条原来左右各描了一条 hairline，浅色终端下看起来是两条多余的竖线；现在只在分隔条正中保留**一条** hairline，拖拽热区不变。

## [1.3.6] - 2026-11-08

### 修复：工作台「+」弹窗位置与顶栏垂直居中

- **修复新标签页弹窗位置**：「+」的下拉菜单改为锚定在按钮正下方展开（此前沿用文件面板下拉菜单的 `position:fixed` + 视口坐标，会跑到窗口左上角并盖住左侧导航）。点击菜单外部仍可关闭。
- **顶栏按钮与页签上下居中**：去掉 tab strip 顶部的 10px 内边距，38px 顶栏内 28px 的按钮/页签上下各留 5px，不再贴顶。
- **终端容器底色跟随终端主题**：深色/浅色主题下容器与终端同色，顶栏与终端之间不再出现一条白色缝隙。

## [1.3.5] - 2026-11-08

### 工作台顶栏对齐侧边栏 tab strip 规范

- 终端明暗切换、新标签页两个按钮移到终端页签**之前**（左侧），页签随后排列。
- 页签完全按 DSH 侧边栏 tab strip 规格：38px 条（28px tab + 10px 上内边距）、tab 高 28px / 最小 80 / 最大 170 / 圆角 `--dsw-radius-sm` / 13px；选中背景 `--dsw-alias-markdown-tag`，hover 用 `--dsw-alias-interactive-bg-hover`。
- 关闭按钮改为 20×20、绝对定位在 tab 右上，仅 hover/选中显示；`+` 按钮 28×28。
- 顶栏高度与右侧文件面板头部（38px）对齐。

## [1.3.4] - 2026-11-08

### 工作台顶栏按侧边栏规范重做

- 顶栏恢复白色页面表面（不再用终端深色底），与 DSH 右侧栏 tab strip 一致。
- 终端页签复用侧边栏页签样式：前缀图标 + 标题 + 关闭、28px 高、选中态 hairline；不再自造独立样式。
- 右侧操作改为：**终端明暗切换**按钮（太阳/月亮）和 **新标签页**「+」按钮，复用侧边栏的 icon button 与 tooltip 规范。
- 终端明暗是工作台自己的偏好（默认深色），存 localStorage，与 DSH 主题独立；切换只影响终端屏幕。
- 清理工作台不再使用的文案 key。

## [1.3.3] - 2026-11-08

### 工作台 UI 收口（按截图反馈）

- 去掉工作台页顶部预留的空白带（不再为窗口 clearance 留白），打开后终端/文件直接贴顶。
- 顶栏去掉「返回对话」按钮和「远程工作台」标题，只保留终端页签与「+」，名字由左侧导航行表达。
- 顶栏改用终端主题深色：通过插件主题 token（`--dsh-ssh-workbench-term-*`）定义浅色/深色两套，终端屏幕、顶栏、页签选中态共用同一套颜色；页签改为深色 hairline 选中态。
- xterm 主题色优先从 body/root 的 CSS 变量读取，回退到内置终端色。

## [1.3.2] - 2026-11-08

### 修复：终端加载失败与工作台 UI

- **xterm 改为随客户端 bundle 内置**：不再通过动态 `<script>` 从插件路由加载，避免宿主 CSP/路由导致 `xterm script failed to load`；Desktop 载体也不再受脚本路由限制。
- **文件管理统一**：右侧文件管理不再单独实现本地面板，本地与远程复用同一个文件面板与文件预览组件；本地侧通过 `__local__` 伪目标实现与 SFTP 相同的分块读写/上传下载/续传接口，工作区根目录与越界校验保持不变。
- **工作台 UI**：头部增加「返回对话」、标题与页签分隔；页签改用带 hairline 的选中态；终端加载/失败状态居中提示；左右分栏与远程文件面板视觉对齐。
- 本地终端启动参数改为通用 `-i`；终端输出按 UTF-8 边界解码。

## [1.3.1] - 2026-11-08

### 修正（打包前自测）

- 本地终端启动参数兼容更多 shell；终端输出按 UTF-8 边界解码，避免中文被 TCP 分块截断。
- 工作台页签在关闭/打开失败后的选中态修正；本地文件下载超过读取上限时明确提示改用终端。
- 文档与安装包版本同步。

## [1.3.0] - 2026-11-08

### 修正：远程工作台改为左侧导航的独立页面

- 1.2.0 把工作台做成了右侧栏页签，方向不对；1.3.0 改为 **左侧导航独立入口 + 全页工作台**：左侧终端、右侧文件管理，中间分隔条可拖动，本地与远程都支持。
- 终端：远程会话走现有 ssh2 broker 的交互 shell 通道；本地会话走 Host 的 PTY 服务（`ctx.subprocess.spawnTerminal`）。客户端用随包分发的 xterm.js 渲染，会话输入/输出通过已认证的插件路由轮询，关闭页签或离开页面即结束会话。
- 文件：远程侧复用 SFTP 面板；本地侧新增受工作区根目录约束的本地文件浏览器（浏览、预览、下载、上传、重命名、删除、新建文件夹）。
- 右侧栏恢复 1.1.0 形态：「远程工作台」（资源管理）+「远程文件」+ 引导卡，不再受工作台开关影响。
- 插件管理开关改为控制 **左侧导航的远程工作台入口**；关闭后左侧导航不出现入口，右侧栏、`@资源名` 远程执行、设置页与模型工具不受影响。
- 新增 `lib/core/terminals.js`、`lib/core/localfs.js`、`GET/POST /terminal/*` 与 `/localfs/*` 路由、`vendor/xterm.js`（MIT，随包分发）及对应单测。
- 已知限制：终端会话不做跨页面保活/重连恢复；本地文件管理限定在默认工作目录内；终端为用户主动操作，不经过 agent 审批与黑名单。

## [1.2.0] - 2026-11-08

> 注：本版把工作台放在右侧栏，方向已被 1.3.0 取代。

### 新增：右侧栏「远程工作台」（P1）

- 右侧栏合并为单一「远程工作台」页签：引导卡与页签同名，顶部切换「文件 / 资源」。
  - 文件视图复用现有 SFTP 浏览器（面包屑、上传/下载、重命名、删除、新建文件夹、预览、传输记录与续传），并按工作台顶部的资源选择器切换目标；
  - 资源视图复用设置页同一套资源增删改查与连接测试；
  - 右上角齿轮直接打开 设置 → 远程工作台。
- 旧「远程工作台」「远程文件」页签仍保留注册，避免已保存的侧边栏布局丢失内容，但不再出现在引导卡中。

### 新增：插件管理里的侧边栏开关

- 插件管理 → 远程工作台 → 配置 新增「在侧边栏显示远程工作台」开关，持久化到 `~/.dsh/ssh-workbench/prefs.json`（0600）。
- 关闭后不再注册任何右侧栏页签、引导卡与 better-sidebar 入口；`@资源名` 的远程执行、设置页、模型工具和 target pill 均不受影响。
- 保存后当前窗口立即生效（重新注册/注销 slot 与 tab type），其他窗口在下一次加载时读取同一 Host 偏好；已打开的旧页签刷新页面后消失。
- 新增 `GET/POST /dsh-ssh-workbench/prefs` 路由、`lib/core/prefs.js` 与单测；配置页同时提供 `view: 'summary'` 摘要。

### 后续（P2）

- 交互式 SSH 终端（ssh2 PTY + xterm 渲染）将在下一阶段接入同一工作台，本期不引入新的终端依赖。

## [1.1.0] - 2026-11-08

### 产品命名与描述统一
- 产品名统一为「远程工作台」（英文 `SSH Workbench`），覆盖插件管理元数据、设置导航/页面标题、右侧栏引导卡与页签；同一位置不再出现 `SSH 运维` / `SSH 管理` / `SSH` / `服务器` 等旧名。
- 描述统一为：**SSH 终端、本地与远程文件、@服务器 对话执行，Windows 宿主和目标都能用。** 设置页 intro 使用长描述，引导卡使用「纳管资源与远程文件」。
- 侧边栏页签、引导卡、设置页三处同名「远程工作台」；设置页资源页签改为「纳管资源」；@ 菜单分组、chip 提示、目标 pill 提示、文件面板资源选择统一使用「纳管资源 / 资源」；协议字段（SSH 端口/密码/主机密钥）保留 `SSH` 前缀。
- 新增内部产品文案规范文档（于 1.6.2 随过程性文档一并移除）。
- `ssh_workbench_target` 工具描述措辞对齐为 managed remote resource；工具名、参数名、上下文标签、黑名单前缀等技术标识不变。

### 文档事实修复
- README/quickstart：移除已无 UI 入口的 `~/.ssh/config` 导入说明；设置路径改为「设置 → 远程工作台」；安装版本更新为 1.1.0；文件面板能力改为“浏览、只读预览、上传/下载、重命名、删除、新建文件夹、传输续传”，不再声称在线编辑；quickstart 补充“远程文件”章节与当前表单字段。
- 删除 ssh config 导入的客户端死函数与 `/import/ssh-config` 路由；`importSshConfig` 解析保留为内部能力与单测。
- 设计文档与安全说明同步产品名；文档中的旧版本号同步到 v1.1。

### i18n
- 补齐英文缺失 key（`files.transferUploading` / `files.transferDownloading`）。
- 清除 zh 16 组、en 14 组重复 key，以及 61 个无引用死 key（zh/en 各 61 个）。
- 新增 `test/product-copy.test.js`：检查 locale 元数据、zh/en key 对齐、重复 key、旧产品名回流，以及 README/quickstart 的产品名、设置路径与安装版本。

## [1.0.8] - 2026-11-08

### 变更
- 去掉设置页「导入系统 known_hosts」：实际使用中导入结果为 0 台（冲突 1 / 未找到 1），且系统 known_hosts 与插件自有信任库重复，收益低。后端的导入解析、路由、测试与文档一并删除；主机信任仍走插件自己的 known_hosts + UI 指纹确认。
- 设置页主按钮改用 DSH 官方 Button primitive（`@deepseek-ai/dsh-client-ui-primitives` 的 `Button`）：primary 使用 `--dsw-alias-button-primary-fill/-hover` 与 `--dsw-alias-label-primary-foreground`，默认 md 规格（36px 高、14px 字号、`--dsw-radius-md`、左右 14px 内边距），不再用自造的蓝色 `button-info-fill` 样式。受影响：添加纳管资源、保存/信任/文件确认等 primary 按钮。无 primitives 时回退样式也按官方规格实现。

## [1.0.7] - 2026-11-08

### 修复
- composer 参数行的目标指示没有真正继承同排“统计 pill”的样式，导致字号偏大、颜色偏深。按 DSH `StatsPills.module.css` 的实际规格重做：外层 anchor `font-size: calc(var(--dsh-content-font-size-secondary,13px) - 1px)`、`line-height: calc(20px + var(--dsh-content-font-delta-secondary,0))`；按钮 `color: var(--dsw-alias-label-tertiary)`、`font: inherit`、`font-variant-numeric: tabular-nums`、`gap: 6px`、`padding: 1px 8px`、`border-radius: var(--dsw-radius-sm)`；图标 `14x14`；hover 背景 `--dsw-alias-interactive-bg-hover`、文字变 secondary。现在四项读数视觉完全一致。

## [1.0.6] - 2026-11-08

### 修复
- 设置页「SSH 管理 → 服务器」与侧边栏对齐：去掉服务器行上的 hostname chip 和手动“刷新主机信息”图标。上一版只清理了侧边栏的内核/磁盘，设置页仍显示 hostname 等连接快照，两个入口不一致。facts 仍会在连接测试/选中目标时自动采集（hostname 仅用于目标上下文，不在列表展示）。

## [1.0.5] - 2026-11-08

### 调整
- composer 参数行的目标指示与同排参数统一：去掉绿色圆点，改为同样式的灰色线性图标（服务器机架 glyph，14px、currentColor、随行字体/颜色），点击行为保留。
- 目标指示固定排在参数行最后（`conversation.composer.dock` 注册 order 100）：有远程目标时出现在末尾，切到 local 后整条消失，不占位。

## [1.0.4] - 2026-11-08

### 变更（UI 收敛，来自真机截图反馈）
- 当前目标指示从 composer 工具行的按钮 chip 移到 **composer 下方参数行**（`conversation.composer.dock`，与“轮次/步数、tok/s、上下文占用”同级），去掉边框/按钮外观，改成与参数行一致的小字号文本 + 状态圆点；点击仍可打开右侧服务器面板。
- 服务器卡片（侧边栏与设置页）不再显示 **内核版本**（如 `7.0.2-6-pve`）与 **磁盘占用**（如 `磁盘 20%`）：这两项是连接时采集的快照，不连服务器时会过期。facts 仍保留在 servers.json（hostname 继续用于目标上下文），设置页仍可手动“刷新主机信息”。
- 目标上下文注入只再附加 hostname，不再放磁盘百分比，避免把过期容量写进模型上下文。

## [1.0.3] - 2026-11-08

### 新增（借鉴 luminax SSH 插件的可迁移能力）
- **取消结果说明远端状态**：`Esc`/abort 取消后，stderr 明确提示“通道已关闭”，并按远端是否有 `timeout` 能力说明远端进程是“可能仍在运行”还是“会在 deadline 被终止”，与 timeout 的提示口径一致。
- **目标可见性**：目标切换后的首条远程命令在 stderr 追加一行 `[remote] target: <name> (<user>@<host>:<port>)`；原生 bash 卡片的 cwd 标签带服务器前缀（如 `web-1:/var/log`）；输入框活动区常驻“目标: <name>”chip。DSH 的 bash 卡片是官方渲染且没有装饰插槽，因此不替换卡片，用这三处保证可知。
- **主机信息（facts）**：连接测试、`ssh_workbench_target` 选中目标、或手动刷新时采集 hostname/内核/uptime/根分区并写入 servers.json；服务器列表显示 hostname、内核、磁盘百分比；目标上下文注入也带一行摘要。修复了 routes/client 早已读取但从未填充的 hostname chip 死代码。
- **系统 known_hosts 导入**：设置页新增“导入系统 known_hosts”，解析 `~/.ssh/known_hosts` 与 `/etc/ssh/ssh_known_hosts`（支持非默认端口、`|1|salt|hash` 哈希主机名、`@revoked`、多 key 类型），只做显式导入；与插件已有指纹冲突时报告而不覆盖（`overwrite` 可强制）。
- **配置变更生命周期**：修改/删除服务器或变更凭据时主动关闭该目标的 SFTP 传输会话，避免旧连接继续向旧主机写入。
- **SFTP 可靠性**：分块读写增加 30s 看门狗（`transferChunkTimeoutMs`），卡死时关闭会话并让 UI 可从 offset 续传；上传显式 `close-write` 后用远端 `stat` 校验 size（不匹配报 `SFTP_SIZE_MISMATCH`）。
- **上下文纪律**：目标上下文注入增加两条约束（不要用 bash 里的 ssh/scp 绕到其他服务器；变更后先验证，exit 0 不等于完成）。
- **stderr 独立上限**：新增 `maxStderrBytes`（默认 16KB），stdout 仍用 `maxOutputBytes`，避免异常命令刷屏吃掉模型上下文；顺带修复了 broker 捕获头部在单块大输出时可能超过 cap 的旧问题。

## [1.0.2] - 2026-11-08

### 修复（黑名单加固：把 shell 语义还原后再匹配）
- **引号/转义绕过**：`"mkfs.ext4"`、`'mkfs.ext4'`、`\rm -rf /`、`m\kfs.ext4`、`cat > "/dev/sda"`、`dd of='/dev/sda'` 之前都能绕过。现在每个分段先按 shell 规则切成 argv words（去掉引号和反斜杠），`sudo`/`timeout`/`env`/`!`/赋值等包装在 words 层剥离，再做规则匹配。
- **路径变体**：`rm -rf /etc/`（尾斜杠）、`/root/`、`//`、`/etc/../`、`/tmp/..`、`/etc/*`、`/{etc,root}`、`${HOME}`、`~root`、`chmod -R 777 /etc/` 之前都会放行；现在路径做词法规范化（折叠 `//`、去尾斜杠、消解 `..`、展开 `~`/`${HOME}`），glob/brace 取字面前缀后再判断，`chmod`/`chown` 也对根文件系统目标生效。
- **设备写入缺口**：`shred`/`blkdiscard`/`sgdisk`/`gdisk`/`cfdisk`、`dd of=/dev/nbd0|zram0`、`cp`/`mv`/`tee` 写块设备之前未覆盖；重定向改为 token 级检测（`2>&1` 不会被误判，引号内的 `"> /dev/sda"` 也不会误报）。
- **命令替换/`eval`**：`echo "$(mkfs.ext4 /dev/sdb1)"`、反引号、`eval 'mkfs...'` 之前能绕过；现在 `$()`/反引号/`eval` 内容递归分类（深度上限 2）。
- 仍未覆盖（声明为 best-effort）：`bash -c`、base64、脚本文件、解释器 heredoc 正文。安全边界仍是 SSH 最小权限 + host-key + DSH 审批。

### 修复（@ 目标与选择）
- **非 ASCII 服务器名无法 @ 绑定**：`@测试机` 之前不匹配（host 与 client 正则都是 ASCII），会在无提示的情况下把 bash 留在本地/旧目标。现在 host 端按清单别名做 Unicode 前缀匹配（支持 `@测试机看下磁盘` 这种紧跟中文的写法，同时保持邮箱不误判），client 端 chip 正则同步。
- **多目标未选择时不再静默本地执行**：`@a @b` 后 active 为空，模型若不先调 `ssh_workbench_target` 直接 bash，现在返回 `TARGET_NOT_SELECTED` 错误；`ssh_workbench_target({ server: "local" })` 会同时清空待选目标。

### 修复（超时兜底）
- 超时能力探测改为 `sh -c '...'` 执行，fish/csh 登录 shell 也能跑；探测同时返回登录 shell 路径，wrapper 改为 `timeout ... '<shell>' -c '<cmd>'`，不再依赖 POSIX `${SHELL:-...}` 展开（fish/csh 不支持）。
- 探测失败/非零退出也按"实际执行过"缓存为 `none`，避免这类服务器**每条命令都多一次探测 RTT**；首次并发调用共享同一个 in-flight 探测。
- 远端 `timeout` 先于客户端计时到期（返回 exit 124）时，现在映射为 `timedOut: true`，不再表现为普通失败。
- 新增配置 `timeoutKillAfterMs`（默认 5000）：`timeout -k` 的宽限时间，0 表示只用 TERM。

### 变更
- 目标上下文注入去重：上一条 `ssh-workbench-target` 消息仍在本次 step 的消息里时，不再每个 turn 重复追加；仅在被压缩掉或目标变化时重新注入。
- 文档补充：黑名单仍属 best-effort、heredoc 正文按可执行文本检查（fail-closed）、取消不会立即杀远端（等到远端 deadline）、stdout/stderr 顺序丢失等已知边界。

## [1.0.1] - 2026-11-07

### 修复
- **黑名单可被换行符和单个 `&` 绕过**：`gate.js` 的分段只识别 `;`/`|`/`&&`，模型生成的多行脚本（`echo x\nmkfs ...`）或后台分隔（`sleep 0.1 & mkfs ...`）会整段放过。现在 `\n`、`\r`、单个 `&` 都是分段符；`2>&1`、`&>file` 等重定向不会被误切；`!`、`exec`、`setsid`、`timeout` 包装也会被剥离后再匹配规则。
- **超时后远端进程不被杀死**：客户端超时只关闭 SSH channel，`nohup`/后台化的远端进程会继续执行。`remote-bash` 现在先探测远端 `timeout` 能力（`kill`/`basic`/`none`，按服务器缓存），可用时把命令包成 `timeout -k 5 <秒> "$SHELL" -c '<命令>'`，让远端在同一个 deadline 终止整个进程组；超时结果会在 stderr 里说明远端是"已终止"还是"可能仍在运行"。
- **远程 bash 的 stdin 永不 EOF**：`broker` 只监听 stdout/stderr，从未关闭 stdin，`cat`、`read`、交互式安装脚本会一直挂到超时。现在 exec 通道建立后立即关闭 stdin（等价 `</dev/null`），读 stdin 的命令会立刻拿到 EOF。

### 变更
- 目标上下文注入加强提示：`read/write/edit/glob/grep` 永远在本地 DSH 主机执行，远程文件必须通过 `bash`（heredoc、`sed -i`）或 GUI SFTP 面板修改；`working_directory` 只影响本地工具。
- 文档补充已知限制：stdout/stderr 交错顺序丢失（与原生 value 契约一致）、远端无 `timeout` 时超时仅停止等待、同轮 bash 调用并发由 DSH 调度层决定。

## [1.0.0] - 2026-11-07

### 破坏性重构：插件从「远程工作台箱」变成「远程执行能力层」

需求：agent 自己的 `bash` / `read` / `write` / `edit` 已经够用，插件只需要补上「SSH 到服务器」这一项能力，再加一道危险命令黑名单；审批、UI、提示词、会话全部用 DSH 原生的。

### 移除
- 删除全部 14 个模型工具：`ssh_workbench_server_list`、`ssh_workbench_server_exec`、`ssh_workbench_server_facts`、`ssh_workbench_server_connect`、`ssh_workbench_diagnose`、`ssh_workbench_batch_exec`、`ssh_workbench_http_probe`、`ssh_workbench_files`、`ssh_workbench_terminal_open/send/read/signal/close/list`。
- 删除诊断包（`packs.js`）、HTTP 探测（`probe.js`）、SSH 终端（`terminal.js`）及 `tools/pre-execute` 审批闸门、系统提示词段。
- 删除精简模式 preset 残留与相关文档。

### 新增
- **原生 bash 透明远程执行**：会话 `@服务器` 后，DSH 原生 `bash` 工具经 `tools/execute` waterfall 重定向到 SSH；返回值按原生 bash 输出契约构造，由 DSH 校验并用原生 renderer 渲染。未绑定目标时行为零变化。
- **目标绑定**：`@名字` 自动绑定；多个 `@` 置空并要求模型选择；`ssh_workbench_target`（唯一新增模型工具）切换/回到 `local`；会话恢复时从历史人类消息回放目标。
- **目标上下文注入**：每个 turn 首步或目标变化时注入一条紧凑 user-role 上下文，说明 bash 在远程、文件工具在本地、如何切换。
- **黑名单**：改用 `ctx.tools.guard()`（同步、单调），只对「有 active 目标的 bash」生效；命中 `rm -rf /`、`mkfs`、`dd of=/dev/*`、分区工具、根目录 chmod、fork bomb 等直接拒绝。
- `targetContext` 配置开关；`commandTimeoutMs` 默认 120s、`maxCommandTimeoutMs` 上限。

### 保留
- 服务器清单 / `~/.ssh/config` 导入 / 加密凭据 / known_hosts 严格校验 / 连接池 / 连接测试 / SFTP 文件面板 / `@` 引用 chip / 本地 activity 概览。

### 兼容性
- 旧版本会话中对已删除工具的调用记录只会退回通用渲染；旧的自定义 preset（lean）不再提供，相关会话无法恢复该模式。
- 依赖 DSH `tools/execute` 扩展点（0.2.1-rc.1 起可用，官方 timeout 插件同款用法）。

## [0.2.30] - 2026-11-07

### 修复
- 精简模式工具掩码从 allow 改为 deny（0.2.26 起存在的问题）：preset 组合内的工具（`bash`/`read`/`write`/`edit`/`read_image`/`ask_user_question`）同样注册在可被 `ctx.tools.restrict()` 限制的继承作用域，之前 allow 只放行 `ssh_workbench_*` + `working_directory`，导致精简模式实际只剩 SSH 工具、本地命令与文件能力全部丢失（实测会话工具列表只剩 24 个且不含任何 preset 工具）。
  - 现改为 deny 列表：只隐藏会话检索、本地终端、ralph、worktree、依赖发现与团队工具等无关全局工具，preset 自带工具不再受影响。
  - 说明：Agent Teams 的工具注册在 agent 自身作用域（`agent.ctx`），`restrict` 无法移除；彻底隐藏需要从 profile 去掉对应 bundle。

## [0.2.29] - 2026-11-07

### 变更
- 精简模式补齐文件工具（21 个工具，对齐 Lumina 的默认工具哲学）：
  - 开启 `edit` 与 `read_image`（`tool-fs` 配置 `edit: true` / `readImage: true`）。此前只能整文件 `write`，改一个片段成本高；图片也无法查看。
  - persona 增加 Local tools 用法：搜索/列目录用 bash 的 `rg`/`find`/`ls`（本模式没有 glob/grep 工具）；改文件前先 read，精确替换用 edit，write 只用于新建或整文件重写，图片用 read_image。
  - `glob`/`grep`/`web`/`todo` 仍不挂载：Lumina 默认集同样没有这些工具（`grep`/`find`/`ls` 代码存在但默认不激活），搜索交给 bash；需要查文档等能力时使用 standard 模式。

## [0.2.28] - 2026-11-06

### 修复
- 精简模式的工具行为修正，保持 19 个工具的定位不变：
  - `tool-bash` / `tool-pwsh` 在精简 preset 里关闭 `enableRunInBackground` 与 `promoteOnTimeout`。jobs 注册表是部署级全局的，但该 preset 没有挂 `job_*` 控制工具，此前模型可能起一个后台任务却无法读取或停止；现在超时命令直接按 deadline 结束，不再产生失控 job id。
  - persona 增加一条：忽略运行时上下文里的 team-lead / teammate 指令（profile 的 Agent Teams bundle 会注入"You are the Team Lead named lead…use list_agents"，而精简模式没有队友也没有团队工具，属于必需上下文，压不掉，只能中和）。
- 模式描述改为「SSH 插件自带的精简模式」，明确该模式的产品定位。

## [0.2.27] - 2026-11-06

### 新增
- 精简模式的 `@服务器` 确定性解析：`agent/pre-step`（prepend）在每轮第一步扫描 human 用户消息里的 `@名字`，命中纳管清单（名称或 id，大小写不敏感）时追加一条 `source.kind = ssh-workbench-reference` 的 user 上下文，写明名称、`user@host:port`、平台与启用状态，并重申"@名字 是纳管服务器，不是队友"。未命中不注入、零 token；每轮最多一次。
  - 优先用 `@deepseek-ai/dsh-llm` 的 `createUserMessage` 构造消息，解析不到时退回同构的本地消息对象；任何异常只记 warn，不阻断该轮。
  - 仅对绑定 `lean` preset 的 agent 生效；新增配置 `serverReference`（默认 `true`）可关闭。

## [0.2.26] - 2026-11-06

### 新增
- 精简模式工具面收敛：插件对绑定 `lean` preset 的 agent 应用 `ctx.tools.restrict({ allow })`，只保留 14 个 `ssh_workbench_*` + preset 本地工具 + `working_directory`（约 19 个），隐藏团队、会话检索、本地终端、ralph、worktree、依赖发现等 24 个全局工具；首次请求工具 schema 约 7.4K → 3.8K token。
  - 通过 `agent/created` 与 `agent-preset/selected` 两个钩子应用掩码（覆盖空白会话切换 preset 的路径），切走 `lean` 时自动解除，agent dispose 自动清理。
  - allow 掩码按实际存在的全局工具名计算，避免 `restrict()` 对不存在的工具名抛错；任何失败只记 warn，不影响 preset 与工具。
  - 新增配置 `leanToolScope`（默认 `true`），置 `false` 可关闭收敛。

## [0.2.25] - 2026-11-06

### 变更
- Agent 模式由「SSH 运维」改名为「精简模式」（preset id `ssh-workbench` → `lean`，preset 行 `preset-ssh-workbench` → `preset-lean`）。开发阶段无历史会话依赖，id 直接切换。
  - persona 重写为英文闭环方法论：Goal & boundaries / Observe & execute / Verify & recover / Report；精简模式同时可作为通用精简 agent 使用，`@服务器` 时进入 SSH 运维上下文。
  - 展示名与描述更新为「精简模式」。
- 插件系统提示段按同一方法论重组：Goal & boundaries / Observe & execute / Verify & report，删除通用远程开发噪音（测试管道、.gitignore、pkill 等），体积约 2.8KB → 1.7KB。
- 工具描述对齐精简语义：`ssh_workbench_server_list` 改为“目标缺失/歧义时才用，用户给的名字优先”；`ssh_workbench_server_exec` 去掉“先调 server_list”的表述；`ssh_workbench_batch_exec` 明确“短只读检查、避免长复合一行”；`ssh_workbench_diagnose` 描述收敛。

## [0.2.24] - 2026-11-06

### 新增
- 插件自带 Agent 模式「SSH 运维」（preset id `ssh-workbench`）：以 bundle 补丁 `preset.patch.yml` 声明，装插件即多一个可选的会话模式，不修改 DSH 安装、profile bundle 列表或内置 preset。
  - 直接工具调用（`native`，钉死不继承部署默认的 PTC 呈现）。
  - `persona complete: true` + 精简运维提示词，去掉 PTC 的 SDK 声明块与基础提示噪音；不注入运行时上下文。
  - 工具面收敛为 ssh_workbench_*（profile 全局注册自动可见）+ bash/pwsh + read/write + ask_user_question + 压缩，不挂团队/子代理/计划/Web 等编码类工具。
  - 不想用时在 profile 补丁里加 `- id: preset-ssh-workbench` + `disabled: true` 即可关闭。

## [0.2.23] - 2026-11-05

### 优化
- 模型指引调整，减少无效轮次与过度调查：
  - 目标已被用户点名时直接使用该名称执行，不再要求先调用 `ssh_workbench_server_list`；仅当目标缺失或有歧义时才列清单。
  - `ssh_workbench_batch_exec` 收敛为「多条短只读检查 / 跨目标同命令」；探索性诊断建议一次一条 `ssh_workbench_server_exec`，避免复合命令失败后触发连锁排查。
  - 新增诊断范围纪律：用最小证据集回答问题，结论先行、证据精简。

## [0.2.22] - 2026-11-05

### 文档
- 文档体系改为**中文为主**：README、CHANGELOG、CONTRIBUTING、SECURITY、架构说明全部中文化；quickstart 与两份 cookbook 校对版本号、安装路径与链接。
- README 重写为中文开源首页（定位、特性、安装、上手、审批模型、工具、配置、开发、文档索引）。

## [0.2.21] - 2026-11-05

### 变更
- 开源整理：删除内部过程文档与验证截图，新增 LICENSE / CHANGELOG / CONTRIBUTING / SECURITY / 架构文档。
- 清理代码注释中的内部引用；测试与文档中的个人服务器名/域名改为通用示例。
- 包元数据整理：移除 `private`，补充 `keywords`/`author`，`files` 纳入 LICENSE、CHANGELOG、CONTRIBUTING、SECURITY 与架构文档。
- 新增 GitHub Actions CI（单测 + 打包）。

## [0.2.20] - 2026-11-05

### 修复
- 补齐 `ssh_workbench_diagnose`、`ssh_workbench_batch_exec`、`ssh_workbench_server_list` 的工具卡片与中英文标签。
- 工具卡片摘要支持批量的 `commands` 与诊断包的 `pack`。
- upload 的本地文件不存在时返回更友好的错误。

### 新增
- `npm run test:live -- <server>` 真机回归脚本（cwd / patch / upload-download / 错误分类）。

## [0.2.19] - 2026-11-05

### 新增
- `ssh_workbench_server_exec`、`ssh_workbench_batch_exec` 新增 `cwd` 参数（POSIX `cd --`，Windows `cd /d` / PowerShell）。
- `ssh_workbench_files` 新增 `patch`（片段替换、唯一命中校验、`replaceAll`、`dryRun`、行号/行数统计）与 `upload` / `download`（二进制安全、64MiB 上限、sha256 校验）。
- exec 失败按 126/127/130/137、权限不足、磁盘满、只读文件系统给出具体错误码与建议。
- systemPrompt 增补远程开发指引；新增 quickstart、远程开发 cookbook、运维 cookbook。

## [0.2.17] - 2026-11-05

### 变更
- 审批模型简化：插件只硬阻断机器级黑名单，其余命令完全跟随 DSH 会话预设（ask / 自动审查 / 完全权限）；移除插件侧 ask 清单、只读白名单、`autoApprove` 与服务器 `trustLevel`。

## [0.2.16] - 2026-11-05

### 变更
- 恢复「黑名单 + DSH 审批」模型，移除临时的只读白名单、`autoApprove` 与服务器 `trustLevel`。

## [0.2.15] - 2026-11-05

### 修复
- 活动日志区分 `success` / `exit N` / `failed (CODE)` / `partial (N of M)`，不再把命令非零退出一律显示为失败。
- 操作日志增加「清空记录」。

## [0.2.13] – [0.2.14] - 2026-11-05

### 新增
- 连接 broker：每台服务器复用一条 SSH 连接、SFTP 子系统复用、空闲回收、连接预热、facts 缓存。
- 诊断包（system/service/logs/disk/network/http/docker/cert）、批量执行、专用 HTTP 探测。
- 活动日志、更清晰的执行结果、文件面板分块传输。

### 移除
- 旧数据面路由与未使用的传输辅助代码。

## [0.2.11] - 2026-11-05

### 变更
- UI 对齐 DSH 设计规范；服务器表单改为插件自绘下拉；危险按钮改为 ghost danger 样式。

## [0.2.8] – [0.2.10] - 2026-11-04

### 新增
- 专用 `ssh_workbench_http_probe`（GET/HEAD、host 白名单）；更清晰的审批拒绝提示。

## [0.1.x] - 2026-11-02

### 新增
- 初始版本：服务器清单、加密凭据、host-key 固定、`@` 引用、exec/facts 工具、SFTP 文件面板、交互式 SSH 终端、设置页与右侧栏面板。
