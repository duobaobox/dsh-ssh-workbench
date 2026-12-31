# SSH Workbench（dsh-ssh-workbench）

DeepSeek Harness 的**远程工作台**：SSH 终端、本地与远程文件、@服务器 对话执行，Windows 宿主和目标都能用。

不是又一个 SSH 客户端：它把远程执行接进 DSH 的对话与审批，把终端、SFTP 文件管理和本地文件放在同一个工作台里；安装包自包含、开箱即用。

插件不改 DSH 的本地工具语义；左侧导航提供一个独立的「远程工作台」，把终端与文件管理放在一起（本地和远程都能用）。**所有远程执行都显式带目标**：原生 `bash` / `pwsh` 只在本机生效；对话里 `@资源名` 只是告诉模型“这轮可能用哪台”，模型实际调用 `remote_bash({ server, command })`、`remote_pwsh({ server, command })`、`remote_exec({ tasks })`，必要时用 `remote_read` / `remote_glob` / `remote_grep` 查远程文件。没有会话级 active target，也没有“切回本地”的状态残留：多轮对话里目标不会静默漂移。另外保留一道**危险命令黑名单**作为兜底。

- 适用：DSH 0.2.1-rc.1 及以上（`engines.dsh: >=0.2.1-rc.1`，不设支持上限；当前已在 0.4.1-alpha.1 验证）；0.3 起改用 `webserver/authorize` 审批与 `open-in-app` 路由
- 平台：macOS / Linux / Windows 上的 DSH；远程目标支持 POSIX 与 Windows（PowerShell）

![远程工作台：远程 SSH 终端与 SFTP 文件管理](docs/images/remote-workbench.png)

![在对话里 @资源 执行，结果直接回到会话](docs/images/chat-at-resource.png)

## 能力

| 能力 | 说明 |
|---|---|
| 远程资源纳管 | 右侧栏/设置页：增删改查、连接测试、host key 指纹确认、密码/私钥凭据（0600 存储）；已保存的登录密码默认不读取：编辑表单显示「已保存密码」，只有点击「查看」才通过鉴权接口读取，或点「替换密码」提交新密码；明文在隐藏、关闭、切换表单/认证方式后清空，列表响应不包含密码；连接测试/选中目标后会采集 hostname 等信息（hostname 显示在资源卡片；内核/磁盘只存储，不在列表展示） |
| 资源分类与排序 | 分类和标签顺序都统一在 **设置 → 远程工作台 → 纳管资源 → 管理分类** 中管理：可创建、重命名、删除并上移/下移任意标签。用户分类与固定的「全部」「未分类」都可以移动，**默认顺序是 用户分类 → 全部 → 未分类**；顺序持久化到 `~/.dsh/ssh-workbench/categories.json`（v2 布局，旧数组自动迁移）。资源编辑表单里从下拉框选择所属分类，不再自由输入。列表上方的标签页按这个顺序显示和筛选，搜索在所选分类内继续生效。资源可在设置页逐行上移/下移，顺序写回资源库并同步到右侧栏；未分组旧数据自动归入「未分类」，首次迁移沿用原先的字母序 |
| `@资源` 提示 | 消息里 `@web-1` 会让模型在工具调用里带上 `server: "web-1"`（资源名支持中文/非 ASCII）；`@` 多个资源时用 `remote_exec` 一次并行执行。`@` 只是本轮的提示，不是全局 active target；模型仍可按上下文显式选择其他资源 |
| 执行目标 | 每个远程工具调用自己带 `server`：`remote_bash({ server, command })`、`remote_pwsh({ server, command })`、`remote_exec({ tasks: [{ server, command }] })`。不存在“当前目标”，因此切回本机只是改调原生 `bash` / `pwsh`，不需要 `ssh_workbench_target`，也不会把本地命令误发到远程 |
| Windows 宿主 | Windows 上的 DSH 没有原生 `bash`（DSH 按平台禁用）：插件在两种宿主上都注册 `remote_bash` / `remote_pwsh` / `remote_exec`，所以 Windows 宿主也能操作 POSIX 目标；原生 `pwsh` 仍只作用于本机 |
| Windows 目标 | Windows 目标经插件自有的 `remote_pwsh` 执行：命令包成 UTF-16LE 的 `-EncodedCommand` 脚本（避免引号转义），强制 UTF-8 输出并回传真实退出码；PowerShell 危险命令另有黑名单 |
| 方言探测 | 目标实际是 POSIX 还是 Windows 由连接后的 `uname -s` / `cmd.exe /c ver` 探测并写入 `facts.dialect`，不依赖手工填写的 `platform`；探测结果用于选择 `remote_bash` / `remote_pwsh`、超时包装和目标上下文文案 |
| 远程文件工具 | `remote_read` / `remote_glob` / `remote_grep` 直接操作远程文件（显式 `server`）；`remote_write` / `remote_edit` 默认关闭，可在 **设置 → 远程工作台 → 设置** 的「允许 AI 文件写入工具」开关或 `remoteFileWrite` 配置里开启。该开关只限制这两个 AI 文件工具，不限制 Shell 命令或人工文件操作，也不代表服务器只读。原生 `read`/`write`/`edit`/`glob`/`grep` 仍只作用于本地 |
| `remote_exec` 多资源并行 | 一次调用传 `tasks: [{ server, command, workdir?, timeoutMs?, run_in_background? }]`；每个任务**显式指定目标**，按各自方言选择 POSIX/Windows 执行器，并发执行（默认 4，上限 8），逐任务超时、输出上限与错误隔离；不依赖也不修改任何会话目标状态。任务可单独立 `run_in_background`，返回远端 pid 与日志 |
| `remote_bash` / `remote_pwsh` | `command`、`workdir`（绝对路径 / `~/x` / 相对路径）、`timeoutMs`、取消沿用同一套语义；POSIX 目标超时后远端命令组会被终止（远端有 `timeout` 时含 `-k` 补 KILL），Windows 目标只能客户端停止等待 |
| 结果输出 | 原生 `bash` / `pwsh` 保留 DSH 原生终端卡片；`remote_bash` / `remote_pwsh` / `remote_exec` 返回带 server / cwd / 退出码 / stdout / stderr 的文本结果 |
| 后台任务 | `run_in_background: true` 在远端起**脱离会话**的进程：POSIX 用 `nohup` 重定向到 `~/.dsh/ssh-workbench/logs`（`DSH_SSH_WORKBENCH_LOG_DIR` 可覆盖，不可写时回退 `/tmp`），Windows 用 `Start-Process` + 日志文件；POSIX 启动器还会写完成标记，「操作与任务」中「执行任务」的「核对后台状态」读取到明确退出码后才标记成功；仅启动、断连或 Windows 目标目前保持「结果未知」。结果返回 pid、日志路径和读取/停止命令（`tail -f` / `kill`、`Get-Content -Wait` / `Stop-Process`）。它不注册到 DSH 本地 `job_*` 注册表，进程在工具调用返回后继续运行 |
| 资源卡片 | 显示名称、用户名@地址、主机名和连接状态；名称超过 10 个字符时省略显示（悬停看完整名称）；已信任/未信任改为紧凑盾牌图标（tooltip 与无障碍标签保留文字），不再占一个文字 chip；卡片不再重复显示分类（筛选标签已足够）；不再显示平台徽标，系统类型只在内部用于选择执行器 |
| 操作与任务 | **设置 → 远程工作台 → 操作与任务**：显示本地保存的最近 **200** 条操作，按本地时间显示并按天分组；可按「全部 / 执行任务 / 文件 / 资源」筛选并搜索；「执行任务」内按批次展示任务状态、退出码、资源变化和重试入口。默认在本机记录命令、工作目录、文件路径和结果摘要，但列表只显示单行摘要，点击行后才展开完整命令、目录和元信息，可直接复制命令；在设置页打开「不记录执行明细」后，新记录只保存元数据并隐藏旧明细（旧文件不会自动删除，清空记录可移除）。支持「导出摘要」和「导出明细」两种 CSV：摘要不含命令/路径/工作目录，明细为显式操作并提示可能包含敏感信息；均使用 UTF-8 BOM、标准 CSV 引号转义并对以 `= + - @` 等开头的单元格做文本保护。日志是本地概览（非审计），写入失败不影响操作本身 |
| 执行统计 | composer 下方的 pill 只读展示本会话的远程执行次数，结构对齐 DSH Token 用量弹窗：标题「远程执行」+ 总次数、分隔线、目标名 → 次数；没有执行时不显示。执行中 pill 会实时显示当前目标（单目标为 `host165 · 执行中`，多目标为 `2 个目标 · 执行中`），1.5 秒轮询；它不切换目标、不打开工作台，也不显示成功/失败或用时 |
| 远程工作台 | 左侧导航的独立页面：左侧终端（本地终端 / 远程 SSH 终端），右侧文件管理（本地用户主目录 / 远程 SFTP，远程默认打开登录 home；home 探测失败会按 2s→60s 退避自动重探，主机恢复后无需重开面板），远程读取按预算放大 SFTP 读块（1 MiB 上限，高延迟链路上比 ssh2 默认 64 KiB 快约 38%），文件可**在工作台内直接预览**，拖动分隔条调整宽度；顶栏右侧可**折叠/展开文件面板**，折叠后终端占满宽度并记住状态，主工作台与对话底部工作台共用同一套模板和偏好；每个页签一个终端会话，仅活动页签轮询、非活动页签暂停并在切回时续读（UI 能力，不占模型工具）；底部终端面板拖高度改为逐帧 DOM 更新、松手后才提交 React 状态，终端在拖动停止后合并发送 resize（1.7.19，修复拖动卡顿） |
| 大文件下载 | 超过 256 MiB（或大小未知）的文件改用 File System Access API 的「保存位置」选择器，把 2 MiB 的 SFTP 分块**直接流式写入**用户选择的本地文件，不再分配整文件的 `Uint8Array`/Blob，因此没有 256 MiB 上限；需要浏览器支持 `showSaveFilePicker`（Chrome / Edge / DSH 桌面版），不支持时给出明确提示（可用终端或 `scp` 下载）。256 MiB 以内仍是一键下载 |
| 引用到对话 | 文件行悬浮时，在「更多操作」左侧有一个 `@` 按钮：点一下把该文件/目录作为引用插入当前会话输入框，输入框里显示 DSH 官方引用 chip，模型收到的是 `@<路径>`（目录末尾带 `/`，路径含空格时用 `@"路径"` 形式）。**远程文件会自动带目标**：远程面板/工作台引用的文件写成 `@<资源名>:<路径>`（例如 `@aly:/root/a.png`，chip 也显示 `aly:a.png`），模型据此直接调用 `remote_read` / `remote_glob` / `remote_grep`，不需要逐台探测。本地文件仍是不带前缀的 `@<路径>` |
| 视图切换 | 文件管理工具栏可切换**列表/网格**两种视图（位于「传输记录」之后，工作台本地文件页没有传输记录按钮时紧跟搜索）；网格是大图标卡片、按面板宽度自动换行，图片文件显示**真实缩略图**（懒加载、单图 2 MiB、超限回退图标），悬浮时右上角同样有 `@` 引用与「更多操作」；偏好本地记忆，远程、本地与右侧栏层级页共用 |
| 资源卡片终端 | 右侧栏每个资源卡片有「终端」按钮：点击后在 **AI 对话列内部、`mainPanel` 下方的 `bottomRow`**（复用 DSH 的 `PIRFFq_bottomRow` 容器类）展开完整工作台并直接连接该资源；对话区自动缩短，右侧资源栏保持整列高度。面板复用完整工作台（终端标签、`+` 新建本地/其他远程连接、右侧 SFTP 文件面板、主题与左右分栏），并填满面板宽度；没有终端 tab 时右侧不默认显示本机文件，只有本地/远程 tab 才对应显示。对话与终端之间可拖动水平分割条调整高度（记住上次高度）；关闭按钮放在终端 tab 条右侧，与 tab 同行。切换到项目、会话或其他左侧导航功能会自动关闭面板并结束其终端会话，再次点击任意资源的终端按钮可重新打开并连接。资源卡片的「引用」已改为 `@` 图标 |
| 侧边栏开关 | **设置 → 远程工作台 → 设置** 里的「在侧边栏显示远程工作台」可关闭左侧导航入口；关闭后 `@资源名` 远程执行、设置页与模型工具不受影响。右侧栏「远程工作台」面板的齿轮按钮会直接打开远程工作台的设置页 |
| 系统文件层级模式 | **设置 → 远程工作台 → 设置** 里的「系统文件浏览使用层级模式」默认关闭。开启后右侧栏「工作区文件」改为带面包屑/上级导航的层级浏览器，只浏览当前会话目录；保留 DSH 原生的刷新、搜索与打开方式（「用 <默认应用> 打开」子菜单列出全部已安装应用，另有「在访达中显示」一行，与原生文件树一致）；两者都走 Host 官方的 `open-in-app` 路由（DSH 0.3 起）；目录跳转用面包屑/返回/上级与可点击路径完成，不再单独提供「选择目录」；关闭恢复 DSH 原生页面 |
| 危险命令黑名单 | `rm -rf /`、`mkfs`、`dd of=/dev/*`、`fdisk/parted/wipefs`、改根目录权限、fork bomb 等同步拦截；多行脚本、`&`、引号/转义、路径变体、`$()`/`eval` 都会先还原再判断；其他命令交给 DSH 审批 |

### v2.2.1 文件与终端

- **传输记录**：同一窗口内可查看、取消其他面板发起的上传、下载、复制和批量任务。关闭文件面板不终止传输；遇到无人确认的冲突则停止，不默认覆盖。刷新窗口不能保留运行中的浏览器文件句柄；有检查点的单文件上传可重新选原文件续传。
- **上传与多选**：普通模式点「上传」箭头，选择「上传文件」或「上传文件夹」，目标是当前目录。上传文件夹保留层级，不包含空目录。点「多选」后隐藏上传入口，只对已选项目下载 ZIP、复制、移动或删除。退出多选即可再次上传。确认前核对资源及路径，传输记录可展开逐项结果。
- **收藏与最近目录**：书签按钮按资源 ID 或本地根目录隔离，最多收藏 32 个、最近 20 个。路径和传输记录保存在浏览器本地，与操作日志隐私设置分开。
- **终端与文件**：在文件工具栏填入切换目录命令，检查后自行回车。「跟随终端目录」默认关闭，需 Shell 发送 OSC 7；不猜测提示符。断连确认后可点「重新连接」，校验资源后另开终端，旧页签留作只读历史，不重放命令。

批量限制和传输条件见 [快速上手](docs/quickstart.md)。

### 可靠性与统一任务入口

- **文件传输保护**：上传、续传、同目录复制先写独占临时文件，校验大小后才发布；取消或失败不会删除目标文件，未完成副本不会显示为成功。复制和续传的最终提交要求原子发布能力（本地用 link/rename；远端无 `posix-rename@openssh.com` / `hardlink@openssh.com` 时拒绝发布并保留临时文件，可另存或重新上传）。目标在传输期间发生变化会重新询问，不静默覆盖。普通首次上传仍使用原有上传流程和确认覆盖。
- **任务中心**：**设置 → 远程工作台 → 操作与任务 → 执行任务** 展示最近 200 条操作中的远程执行子任务，按批次和状态筛选；支持查看任务 ID、资源、退出码、重试来源、复制摘要、回到会话以及为失败任务准备人工确认的重试草稿。默认记录命令明细，重试时可直接回填；若开启了「不记录执行明细」或使用旧记录，可能需要重新填写。不会自动重试，也不会自动选择成功或未知任务。清空记录请在「全部」中进行。
- **资源卡快捷入口**：侧栏资源卡可直接打开独立文件浏览，不必先建立终端；文件页头仅保留返回和资源名，连接测试和编辑留在资源卡。

**不做**：诊断包、HTTP 探测、跨主机文件分发、远程 IDE/SSHFS/透明代理（远程文件能力是显式的 `remote_*` 工具，不把本地 `read`/`write` 隐式重定向到远端）、命令分级（allow/guarded）、AI 风险解释和审计。

## 安装

DSH 插件管理里搜索 `dsh-ssh-workbench` 安装，或：

```bash
dsh plugin --profile desktop add dsh-ssh-workbench
```

从源码构建：

```bash
npm ci --prefix scripts --ignore-scripts
npm run build
npm test
npm run pack
# 然后在 DSH 的插件管理里安装 dist/dsh-ssh-workbench-2.2.1.tgz
```

发布包是**自包含**的：SSH 传输依赖（纯 JS 的 ssh2 及其依赖）已放在 `vendor/` 里随包携带，安装时不会运行 `node-gyp`、不需要 Xcode Command Line Tools，也不会额外下载依赖；包体积因此略大（约 1.1 MB），换来任何机器开箱即装。组件与许可证见 `vendor/NOTICE.md`。

本地开发时，也可以在 DSH 的插件管理页直接安装本目录（Bundle 安装会读取 `package.json` 的 `dsh` 字段）。

安装后在 **设置 → 远程工作台** 里添加资源。

![在 DSH 插件页中的远程工作台](docs/images/plugin.png)

## 用法

1. 先说目标，再说要做什么：

```
@web-1 看下磁盘和内存
```

模型会调用 `remote_bash({ server: "web-1", command })`（Windows 目标是 `remote_pwsh`），命令实际跑在目标上。`read` / `write` / `edit` / `glob` / `grep` 仍然作用于本机；要读写远程文件，模型会改用 `remote_read` / `remote_glob` / `remote_grep`（写入需在 **设置 → 远程工作台 → 设置** 里打开「允许 AI 文件写入工具」）：

```
@web-1 把 /etc/nginx/nginx.conf 里 worker_connections 改成 2048，改完 nginx -t
```

2. 同时提到多个资源时，让模型用 `remote_exec` 一次并行执行，不必逐个切换：

```
@web-1 @db-1 各自看下磁盘
→ 模型调用 remote_exec({ tasks: [
    { server: "web-1", command: "df -h" },
    { server: "db-1", command: "df -h" }
  ] })
```

每个 task 自带目标，命令在各自服务器上并发执行，结果按任务顺序返回到同一条工具卡片；不读取也不改变任何会话目标状态。composer 下方的 pill 只读展示本会话执行次数，点开是按目标列出的计数卡；不负责切换或打开工作台。

3. 切回本机：直接让模型用原生 `bash` / `pwsh`，不需要任何“切目标”动作；远程调用只有显式带 `server` 才会发出。

## 安全模型

- **黑名单兜底**：`remote_bash` / `remote_pwsh` / `remote_exec` 执行前经过同步、单调的 `ctx.tools.guard()`：每个显式 `server`（以及 `remote_exec` 的每个 task）都会按对应方言检查，命中机器毁灭类命令直接拒绝；该拦截不受审批策略影响。原生 `bash` / `pwsh` 是本地工具，不经过远程黑名单。POSIX 规则先按 shell 语义还原（去引号/转义、剥包装、路径规范化、`$()`/`eval` 递归）再匹配，PowerShell 规则覆盖 `Format-Volume`、`Clear-Disk`、`diskpart`、`bcdedit`、整盘递归删除等；两者都只是 best-effort。
- **审批**：插件不做自己的 ask 清单，远程命令是否弹审批完全由 DSH 的会话预设（`ask` / `never`）决定。
- **凭据**：密码存于 `~/.dsh/ssh-workbench/`（0600 文件 + 本机密钥），私钥只存路径；servers.json 0600。
- **主机身份**：严格校验 known_hosts；未知指纹会显示 SHA256 并询问是否信任，由用户决定；信任后写入插件自己的 known_hosts。**如果服务器重装或更换导致指纹变化，连接会被拒绝并提示「服务器主机密钥已变化」**，核对后可在界面点「更新信任」。
- **本地文件面板**：本地文件浏览/读写/删除默认在本地用户主目录内进行（可用 `localRoot` 改到其他绝对路径）；指向目录外的符号链接与越界路径一律拒绝，删除链接只删除链接本身。
- **注意**：远程命令在服务器上执行，不受 DSH 本地文件沙箱约束；安全边界是服务器自身的权限、主机身份校验和黑名单。

## 已知限制

- **stdout/stderr 顺序**：两者是独立管道，收集后分开返回（与原生 bash 的值契约一致），交错顺序会丢失；看 `make`/`pip install` 这类日志时需要留意。
- **Windows 本地路径**：工作台本地文件面板按 Windows 分隔符处理面包屑与文件名；系统「工作区文件」层级模式以会话 `cwd` 为根，不受 `localRoot` 限制，可直接浏览 `C:\A\B\...` 这类工作区。远程 Windows 资源的登录目录、列表路径、搜索结果层级与上一级/面包屑判断同样支持盘符与 UNC 形态（`C:\Users\x`、`C:/Users/x`、`\\host\share`），不会混用分隔符。
- **Windows 隐藏文件**：列表里的「隐藏文件」在多平台统一按 `.` 前缀判定。Node 的 `fs.Stats` 不暴露 Windows 隐藏属性，逐条调用 `attrib` 成本高且受 OEM 代码页影响，因此在 Windows 上带隐藏属性但无点号前缀的文件仍会显示，需要在资源管理器里另行隐藏。
- **`remote_exec` 批量规则**：一次最多 8 个 task、默认并发 4。返回内容先保留每个任务的顺序、状态和退出码或后台启动标识，再按失败优先分配详情预算；任何任务结论都不会被详细输出挤掉，预算不足以容纳全量摘要时在执行前拒绝。每个 task 都可以单独设置 `run_in_background`。
- **后台任务**：`run_in_background` 返回的是远端 pid + 日志，不是 DSH 本地 job id；`timeoutMs` 和取消只影响启动调用，不作用于已脱离的进程。POSIX 日志默认写在 `~/.dsh/ssh-workbench/logs`（可用 `DSH_SSH_WORKBENCH_LOG_DIR` 覆盖），只有该目录不可写时才回退 `/tmp`。POSIX 会在同目录写入 `.status` 完成标记（退出码）；「操作与任务 → 执行任务」手动核对后才会把有明确退出码的后台任务标为成功或失败，Windows 目标当前不写该标记，保持未知。
- **超时终止**：远端有 `timeout` 时，超时会连同远端进程组一起终止（支持 `-k` 时再补一次 KILL，缓冲时间可用 `timeoutKillAfterMs` 调整）；远端没有 `timeout` 时只能停止等待，stderr 会提示"命令可能仍在运行"。**取消（Esc）不会立刻杀远端**：通道关闭后远端仍会计时到自己的 deadline。
- **stdin 恒为 EOF**：远程命令的 stdin 在启动后立即关闭（等价 `</dev/null`），`cat`/`read` 等读 stdin 的命令会直接得到 EOF。
- **文件工具分本地/远程**：原生 `read`/`write`/`edit`/`glob`/`grep` 只作用于本地；远程文件用显式的 `remote_read`/`remote_glob`/`remote_grep`，写入用 `remote_write`/`remote_edit`（默认关闭）。POSIX 目标的远程写入会先写同目录临时文件再 `rename` 替换——覆盖已有文件时优先用 OpenSSH 的 `posix-rename` 原子替换，服务器不广告该扩展时退化为「备份搬移」（旧文件移到 `.sdh-bak-*` 后替换、失败自动恢复）——并尽量保留原权限位；Windows 目标没有可靠的覆盖 rename，仍为直接写入；软链目标会写穿链接而不是替换链接。修改配置前仍建议备份；大文件/二进制仍建议走右侧栏 SFTP 面板。
- **composer pill 与后台任务**：pill 只在工具调用开始/结束时更新；`run_in_background` 的进程在工具返回后继续运行，pill 不会保持“执行中”，这不代表远端进程已结束。
- **并发由 DSH 调度**：`remote_exec` 显式声明并行安全，因此一次批量任务会真正并发（受 `batchConcurrency` 上限约束）；原生 `bash` 与 `remote_bash` / `remote_pwsh` 仍是 exclusive 工具，同一轮里的多个 shell 调用按 DSH 调度串行。插件为单台服务器提供最多 6 条并发通道。
- **目标标识**：DSH 的工具卡片是官方渲染且没有装饰插槽，插件不替换卡片；远程调用的目标由工具参数（`server`）与结果里的 `target` / `cwd` 行体现，composer 下方的 pill 另提供本会话执行次数与执行中的实时目标。
- **侧边栏开关**：开关存放在 `~/.dsh/ssh-workbench/prefs.json`，在 **设置 → 远程工作台 → 设置** 里切换后当前窗口立即生效；关闭时左侧导航不再出现远程工作台入口，右侧栏的「远程工作台」入口保持不变。四个开关（侧边栏显示、允许 AI 文件写入工具、不记录执行明细、系统文件浏览使用层级模式）集中在这里，不再出现在插件管理页。
- **终端生命周期**：终端会话跟随工作台页面/页签，关闭页签或离开工作台会结束会话；页面刷新/关闭时通过 `sendBeacon` 尽力补发关闭，但进程崩溃或 Host 异常退出后仍依赖 30 分钟空闲回收（尚未做跨页面保活或重连恢复）。本地终端依赖 Host 的 PTY 服务，不可用时给出提示。
- **本地文件边界**：工作台的本地文件面板与本地终端默认以**本地用户主目录**为根（`$HOME`，与常规 SSH 客户端的「本地」面板一致，面包屑显示真实路径），越界路径与指向外部的符号链接都会被拒绝；需要固定其他目录时用 `localRoot` 配置（绝对路径或 `~/...`），需要操作主目录以外的本地路径时用本地终端。远程文件仍走 SFTP，远程文件面板默认打开登录 home。
- **终端渲染资源**：xterm 随客户端 bundle 内置（`src/client/vendor/xterm.js` 只是构建输入，不再有运行时脚本路由），不依赖额外脚本路由或 CSP 放行；首次打开工作台时加载。
- **终端操作边界**：本地/远程终端是用户主动输入，不经过 agent 的审批与黑名单；SSH 权限边界不变。
- **黑名单是 best-effort**：`bash -c`、base64、脚本文件、解释器 heredoc 正文不会被解析；heredoc 正文会按可执行文本检查（fail-closed，写脚本时可能误拦）。`remote_exec` 会对每个 task 按自己目标方言逐条过 guard，但仍是 best-effort。真正的边界是 SSH 最小权限 + host-key + DSH 审批。

## 配置

在 profile 的 `cordis.patch.yml` 里覆盖（只写想改的字段）：

| 键 | 默认 | 说明 |
|---|---|---|
| `commandTimeoutMs` | `120000` | 单条远程命令默认超时；模型可用 bash 的 `timeoutMs` 覆盖 |
| `maxCommandTimeoutMs` | `1800000` | 单条远程命令超时上限 |
| `timeoutKillAfterMs` | `5000` | 远端 `timeout -k` 的宽限：TERM 后多久补 SIGKILL；0 = 只用 TERM |
| `maxOutputBytes` | `102400` | stdout 保留上限（头尾保留，中间截断） |
| `maxStderrBytes` | `16384` | stderr 独立保留上限（默认明显小于 stdout，保护上下文） |
| `maxBatchTasks` | `8` | 一次 `remote_exec` 最多任务数 |
| `batchConcurrency` | `4` | `remote_exec` 默认并发数；模型可请求更小值，不能超过此配置 |
| `maxBatchOutputBytes` | `262144` | 一次 `remote_exec` 所有任务共享的 stdout/stderr 总预算 |
| `remoteFileReadBytes` | `262144` | `remote_read` 单次读取上限（字节） |
| `remoteFileEditBytes` | `2097152` | `remote_write` / `remote_edit` 的文件上限（字节） |
| `remoteFileWrite` | `false` | `remote_write` / `remote_edit` 的默认开关；**设置 → 远程工作台 → 设置** 里的「允许 AI 文件写入工具」可覆盖它，默认关闭。不限制 Shell 或人工文件操作 |
| `systemFileHierarchy` | `false` | 系统「工作区文件」是否使用插件的层级浏览器；**设置 → 远程工作台 → 设置** 里的「系统文件浏览使用层级模式」可覆盖它 |
| `remoteGlobMaxResults` | `200` | `remote_glob` 结果上限 |
| `remoteGlobMaxDepth` | `4` | `remote_glob` 递归深度上限 |
| `remoteGrepMaxResults` | `200` | `remote_grep` 结果上限 |
| `transferChunkTimeoutMs` | `30000` | SFTP 分块读写看门狗；卡死时关闭会话，UI 可从 offset 续传 |
| `connectTimeoutMs` | `15000` | SSH 建连超时 |
| `hostKeyMode` | `strict` | `strict` / `accept-new` |
| `connectionPool` | `true` | 每台服务器复用一条连接 |
| `poolIdleMs` | `90000` | 空闲连接回收时间 |
| `poolMaxServers` | `8` | 连接池最多缓存的目标数 |
| `maxChannelsPerServer` | `6` | 单连接并发通道上限 |
| `prewarm` | `true` | UI 选中服务器时预热连接 |
| `targetContext` | `true` | 按需注入：仅当会话 `@` 过纳管资源、调用过远程工具或已有资源上下文时，才注入资源清单与 `@资源名` 提示；普通对话不注入。关掉后一律不注入（工具仍可显式调用） |
| `localRoot` | `""`（空 = 用户主目录） | 工作台本地文件面板与本地终端的根目录；必须是绝对路径或 `~/...`，非法值回退用户主目录 |

> 右侧栏的工作台开关不在 `cordis.patch.yml` 里，而是在 **设置 → 远程工作台 → 设置** 里的「在侧边栏显示远程工作台」；它只影响 UI 入口，不影响模型工具。

示例：

```yaml
- id: dsh-ssh-workbench
  name: 'dsh-ssh-workbench'
  config:
    commandTimeoutMs: 300000
    maxOutputBytes: 262144
```

## 开发

```bash
npm ci --prefix scripts --ignore-scripts
npm run build
npm test              # 单元测试（无需网络或真实 SSH）
npm run test:browser  # Chrome 隔离交互测试，不访问 DSH 或服务器
npm run test:ssh      # SSH 传输集成（进程内 ssh2.Server）
npm run test:ssh:sftp # SFTP 集成（进程内 ssh2.Server）
npm run test:ui       # 界面冒烟（需要本机运行中的 DSH Desktop）
npm run pack          # 打包到 dist/
```

`npm run test:ui` 用 Chrome DevTools Protocol 驱动真实窗口，覆盖文件面板的工具条顺序、列表/网格切换与偏好记忆、面包屑导航、网格缩略图与超限回退、确认弹窗按钮规格、预览与远程 home 解析。它需要 macOS + 已安装的 Chrome + 一个运行中的 DSH Desktop（脚本自行从 `~/.dsh/.credentials.yaml` 取浏览器会话凭据并探测端口），fixture 在 `$HOME` 下临时创建、跑完删除。可选环境变量：`DSH_UI_SERVER`（远程目标，默认 `aly`）、`DSH_UI_UNREACHABLE`（一个当前不可达的资源名，用于跑「连接中提示 + 超时」场景；不设则跳过该场景）、`DSH_UI_PORT`、`DSH_UI_HEADLESS=0` 显示窗口、`DSH_UI_KEEP=1` 保留 fixture 便于排查。

更多文档：[快速上手](docs/quickstart.md) · [执行模型](docs/execution-model.md) · [架构说明](docs/architecture.md) · [贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md) · [更新日志](CHANGELOG.md)。

## 参与贡献

- 开发与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，不要开公开 issue。

## License

MIT。终端渲染使用随包分发的 [xterm.js](https://github.com/xtermjs/xterm.js)（MIT），许可文本见 [vendor/XTERM-LICENSE](vendor/XTERM-LICENSE)。
