# SSH Workbench 2.0.12 交付与验收说明

日期：2026-12-27 ｜ 基线：v1.7.21（`2365a80`）｜ 交付：`dist/dsh-ssh-workbench-2.0.12.tgz`

## 一、交付范围

三阶段路线图中的 A1–A4、B1–B4、C1–C3 已落实到工作树，并生成本地发布包。未修改用户 DSH profile，未代替用户执行真实服务器验收。

| 阶段 | 已交付 | 对应位置 |
|---|---|---|
| 结果可信 | 独占临时文件上传/续传/复制、大小与快照校验、目标变化重新确认、取消清理、严格原子发布 | `lib/core/transfer-stage.js`、`lib/core/local-file-api.js`、`lib/core/ssh.js`、`lib/routes.js`、`lib/client.js` |
| 结果可信 | 批量任务全量摘要、失败优先详情、UTF-8 字节预算与执行前拒绝 | `lib/core/batch-summary.js`、`lib/core/remote-exec-tool.js` |
| 操作可控 | 已保存密码默认不读取，显式查看/替换，迟到响应失效 | `lib/client.js`、相关凭据路由与回归 |
| 操作可控 | 默认本地记录命令/工作目录/路径/结果摘要，列表单行摘要、展开显示命令与元信息；可显式开启「不记录执行明细」并隐藏旧明细；摘要/含明细双导出与 CSV 文本保护 | `lib/core/activity.js`、`lib/core/prefs.js`、`lib/routes.js`、`lib/client.js`、`lib/core/remote-shell-tool.js`、`lib/core/remote-exec-tool.js` |
| 操作可控 | 写入开关明确限定 AI 文件工具；覆盖确认显示资源、路径、变化信息 | `lib/client.js`、`lib/core/remote-file-tools.js` 既有权限边界 |
| 操作可控 | 资源卡独立文件入口，列表加载失败可重试，编辑留在资源卡 | `lib/client.js` 的 `ResourceFiles` |
| 操作可控 | 操作日志与执行任务合并为单一「操作与任务」页面，页内筛选「全部 / 执行任务 / 文件 / 资源」 | `lib/client.js` 设置页 |
| 操作可控 | 已有资源的编辑表单在对应资源卡下方行内展开，新增仍在顶部 | `lib/client.js` 设置页与侧栏资源列表 |
| 操作可控 | 编辑表单原位置替换卡片展开；按信息层级分行，凭据对齐，启用与操作按钮统一在底部；Esc/自动聚焦/提交禁用/行操作互斥完成交互闭环 | `lib/client.js` 资源表单 |
| 操作可控 | 主工作台与对话底部工作台共用同一 `WorkbenchPage`；顶栏右侧文件面板可折叠/展开，终端占满宽度，状态和拖拽比例分别持久化；折叠按钮使用 DSH 原生镜像面板图标 | `lib/client.js` 的 `WorkbenchPage`、`WorkbenchDockPanel` |
| 工作可接续 | 任务 ID/批次 ID、资源稳定 ID 与端点校验、重启后未知、失败任务关联重试 | `lib/core/task-history.js`、`lib/core/remote-shell-tool.js`、`lib/core/remote-exec-tool.js`、`lib/routes.js`、`lib/client.js` |
| 工作可接续 | POSIX 后台完成标记、手动状态核对、Windows/断连保持未知 | `lib/core/background.js`、`lib/routes.js`、`操作与任务 → 执行任务` |

## 二、自动化证据

最终执行结果：

- `npm test`：**354 项通过，0 失败**（含 DSH 0.4 绝对资源路径回归断言）（含暂存故障、批量预算、日志隐私、凭据、任务身份、后台状态核对、客户端结构回归）。
- `npm run test:ssh`：`SSH INTEGRATION OK`。
- `npm run test:ssh:sftp`：`SFTP INTEGRATION OK`。
- `npm pack --ignore-scripts --pack-destination dist`：生成 `dist/dsh-ssh-workbench-2.0.12.tgz`，**104 个文件**；未包含安装脚本、`binding.gyp` 或 `.node`，保留 `dependencies` 为空的自包含约束。因本机用户 npm 缓存目录权限异常，打包和离线安装使用隔离临时缓存完成。
- 临时目录执行 `npm install --offline --ignore-scripts --legacy-peer-deps`：**added 1 package**，成功从发布包安装。
- POSIX 后台启动器本地烟测：命令退出码为 7 时，`.status` 文件写入 `exit 7`。

## 三、关键验收场景（建议人工执行）

1. **文件保护**：对已存在目标执行复制或上传冲突；在传输中取消、断网、重启面板，确认原目标内容不变，未完成文件不被当作成功副本；恢复续传时选择同一源文件，确认成功后内容一致。远端服务器若不支持 `posix-rename@openssh.com` / `hardlink@openssh.com`，复制/续传提交应拒绝并保留 `.sdh-*.part`，而不是覆盖。
2. **批量结果**：让 `remote_exec` 执行 8 个任务并使最后一项失败；确认返回仍包含 8 项状态与最后一项退出码，详情按预算截断。
3. **凭据与日志**：编辑已有密码资源但不点查看，确认不读取明文；切换密码查看、关闭表单后不出现旧明文。默认打开「操作与任务 → 全部」，确认列表只显示单行摘要，点击行展开后才能看到完整命令、工作目录和元信息；「导出摘要」不含命令与路径，「导出明细」为显式操作；打开「不记录执行明细」仅隐藏旧明细、不删除，清空后移除。
4. **资源入口**：从资源卡两步内进入文件列表，不先开终端；确认页头仅有返回与资源名，分隔线与对话区对齐，加载失败可重试。
5. **任务接手**：在 **设置 → 远程工作台 → 操作与任务 → 执行任务** 查看任务；验证改名后原资源仍可核对、更换地址/删除后禁止重试、只有失败任务可准备草稿、成功/未知项不自动重试。POSIX 后台任务点击「核对后台状态」，只有读到退出码才变成成功/失败；Windows 后台任务保持未知。

## 四、已知边界与未完成的外部验证

- 未在真实生产 OpenSSH 服务器、真实 Windows 目标上执行端到端测试；严格发布扩展在测试中以故障替身覆盖，真实服务器需在最终验收中确认扩展行为。
- Windows 后台启动器当前不写完成标记，手动核对后保持「未知」；这是有意 fail-closed，而不是误报成功。
- 对话底部工作台拖拽性能优化已通过客户端回归断言；真实浏览器帧率/性能剖析与视觉走查尚未执行。
- 未进行真实浏览器窗口的明暗主题、窄屏和键盘视觉走查；已运行客户端结构/回归断言与全部源码语法检查，界面仍需最终安装验收。
- 普通首次上传仍沿用确认覆盖与预检查流程；复制和续传采用更严格的原子发布要求。快照复查与提交之间仍有极小的并发窗口，不能替代 SSH 最小权限。
- 操作日志是本地概览（最多 200 条），不是防篡改审计；命令明细可能包含密码或令牌，默认记录在本机私有文件；开启「不记录执行明细」不会删除旧文件，需要清理请清空记录。stdout/stderr 全文默认不保存为日志字段。
