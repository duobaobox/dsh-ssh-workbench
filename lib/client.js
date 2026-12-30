// dsh-ssh-workbench — client half.
//
// Registers the product surfaces on the DSH web client:
//   • Settings → SSH Workbench: managed-resource inventory, credentials,
//     connection test and host-key trust.
//   • Right Sidebar → SSH Workbench: the same inventory as a live panel.
//   • A better-sidebar tab when that replacement sidebar owns the right column.
//
// Client entries are classic scripts registered through the platform module
// loader; the factory receives a synchronous `require` over the frozen
// platform module table (React 18, primitives, slots, locale).
window.__ModuleLoader__.load({
  id: 'dsh-ssh-workbench',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement
    // Native product artwork (file-type icons / folder open-close) shared with
    // the shipped Files panel; optional so the plugin still loads on hosts that
    // don't expose the primitives table.
    let primitives = null
    try { primitives = require('@deepseek-ai/dsh-client-ui-primitives') } catch { primitives = null }
    // Portal the dock panel to document.body so the composer's stacking context
    // cannot clip or cover it. Optional: fall back to inline when unavailable.
    let ReactDOM = null
    try { ReactDOM = require('react-dom') } catch { ReactDOM = null }

    const useState = React.useState
    const useEffect = React.useEffect
    const useCallback = React.useCallback
    const useRef = React.useRef

    const NS = 'dsh-ssh-workbench'
    const BASE = '/dsh-ssh-workbench'
    // Category tab tokens shared with lib/core/categories.js: category tabs
    // are `cat:<name>`; the two movable fixed tabs are all/none.
    const CATEGORY_TAB_ALL = '@all'
    const CATEGORY_TAB_NONE = '@none'
    const categoryTabToken = (name) => 'cat:' + name
    /**
     * Synthetic resource id the Host uses for the local disk adapter. Mirrors
     * `LOCAL_FILE_REF` in `lib/core/local-file-api.js`; the client cannot import
     * the host half, so the literal lives here once instead of at each call site.
     */
    const LOCAL_REF = '__local__'

    const zh = {
      'settings.title': '远程工作台',
      'settings.intro': '统一纳管服务器、虚拟机等可 SSH 访问的远程资源。对话里 @资源名 后，命令直接在该资源上执行：POSIX 宿主复用 DSH 原生 bash（原生终端卡片），Windows 宿主用 remote_bash，Windows 目标用 remote_pwsh；左侧导航的远程工作台把终端与文件管理放在一起，本地和远程都能用。插件只兜底拦截机器毁灭类命令，其余审批仍由会话预设决定。',
      'guide.title': '远程工作台',
      'guide.description': '纳管资源与远程文件',
      'workbench.title': '远程工作台',
      'workbench.filesNeedTab': '选择或新建终端后显示对应文件',
      'workbench.dockSplit': '拖动调整终端面板高度',
      'workbench.closeDock': '关闭终端面板',
      'workbench.local': '本地终端',
      'workbench.newTab': '新标签页',
      'workbench.themeToggle': '终端明暗切换',
      'workbench.newLocal': '本地终端',
      'workbench.chooseServer': '选择远程资源',
      'workbench.close': '关闭终端',
      'workbench.empty': '点击「+」新建本地或远程终端',
      'workbench.terminalLoading': '终端加载中…',
      'workbench.terminalFailed': '终端加载失败：{msg}',
      'workbench.terminalExited': '终端已退出',
      'workbench.errTooManyTerminals': '终端页签已达上限（12），请先关闭一个',
      'workbench.errUnknownResource': '无法连接该资源：资源不存在或已被删除',
      'workbench.errDisabledResource': '该资源已禁用，请先在设置中启用',
      'workbench.errConnect': '无法连接该资源：{msg}',
      'workbench.errConnectTimeout': '连接 {name} 超时（{seconds} 秒），请检查网络或资源是否在线',
      'workbench.connecting': '正在连接 {name}…',
      'workbench.connectingLocal': '正在打开本地终端…',
      'workbench.errTerminalsUnavailable': '当前宿主不支持终端，请检查插件后端是否正常',
      'workbench.previewUnsupported': '该条目暂不支持预览（仅支持普通文件）',
      'workbench.sidebarTitle': '在侧边栏显示远程工作台',
      'workbench.sidebarHint': '关闭后左侧导航不再出现远程工作台；@ 资源名 的远程执行、设置页和模型工具不受影响。',
      'workbench.enabled': '已开启',
      'workbench.disabled': '已关闭',
      'workbench.sidebarLoadFailed': '读取侧边栏设置失败：{msg}',
      'workbench.sidebarSaveFailed': '保存失败：{msg}',
      'workbench.writeTitle': '允许 AI 文件写入工具',
      'workbench.writeHint': '仅控制 remote_write / remote_edit。关闭后仍可读取文件，不限制 Shell 命令或人工操作，也不代表服务器只读。',
      'workbench.logTitle': '不记录执行明细',
      'workbench.logHint': '默认在本机记录命令、工作目录、文件路径和结果摘要，列表内收起，展开后才显示。开启后新记录只保存元数据并隐藏旧明细；旧明细不会自动删除，可在操作与任务中清空记录。',
      'workbench.writeOn': '已允许',
      'workbench.writeOff': '已禁止',
      'workbench.writeNeedRestart': '已保存，但当前运行的后端还不支持这个开关，重启 DSH 后生效。',
      'workbench.hierarchyTitle': '系统文件浏览使用层级模式',
      'workbench.hierarchyHint': '开启后右侧栏「工作区文件」改为带面包屑和向上导航的层级浏览器，只浏览当前会话目录；关闭时保持 DSH 原生文件页。',
      'workbench.hierarchyOn': '层级模式',
      'workbench.hierarchyOff': '原生模式',
      'workbench.saved': '已保存',
      'workbench.split': '拖动调整终端与文件宽度',
      'workbench.hideFiles': '收起文件面板',
      'workbench.showFiles': '展开文件面板',
      'settings.edit': '编辑',
      'settings.editTitle': '编辑纳管资源',
      'settings.passwordSaved': '已保存密码',
      'settings.passwordView': '查看',
      'settings.passwordHide': '隐藏',
      'settings.passwordReplace': '替换密码',
      'settings.passwordKeep': '保留原密码',
      'settings.passwordMissing': '未找到已保存的密码，请替换密码。',
      'settings.passwordLoadFailed': '读取已保存的密码失败：{msg}',
      'settings.deleted': '已删除',
      'settings.addTitle': '新增纳管资源',
      'settings.delete': '删除',
      'settings.deleteConfirm': '删除纳管资源「{name}」？',
      'settings.known': '已信任',
      'settings.unknown': '未信任',
      'settings.disabled': '已禁用',
      'settings.platformPosix': 'Linux',
      'settings.platformWindows': 'Windows',
      'panel.title': '远程工作台',
      'panel.refresh': '刷新',
      'panel.test': '测试连接',
      'panel.error': '操作失败：{msg}',
      'panel.search': '搜索资源…',
      'panel.add': '添加纳管资源',
      'panel.collapseForm': '收起添加表单',
      'panel.settings': '管理纳管资源（设置）',
      'panel.loading': '加载中…',
      'panel.emptyNew': '暂无纳管资源，点击「添加纳管资源」录入第一台',
      'panel.noMatch': '未找到匹配「{q}」的资源',
      'panel.quote': '引用',
      'panel.terminal': '终端',
      'panel.browseFiles': '浏览远程文件',
      'panel.retry': '重试',
      'panel.backToServers': '返回资源列表',
      'panel.unavailable': '资源已移除或停用，请重新选择。',
      'panel.terminalNeedSession': '请先在对话中打开一个会话，再打开远程终端',
      'panel.quoted': '已引用 @{name}，接着输入远程操作要求即可',
      'panel.quoteNeedSession': '请先在对话中打开一个会话，再使用引用',
      'panel.quoteFailed': '引用失败，请重试',
      'panel.testOk': '{n}ms · {platform}',
      'panel.testFailed': '连接失败：{msg}',
      'panel.trustTitle': '是否信任该服务器的主机密钥？',
      'panel.trustHint': '信任后会保存该指纹；以后若主机密钥变化，连接会被拒绝。',
      'panel.trustButton': '信任',
      'panel.trustChangedTitle': '服务器主机密钥已变化',
      'panel.trustChangedHint': '如果这是你主动重装系统或更换了服务器，核对后可以更新信任；如果不是，可能存在中间人攻击，请先确认。',
      'panel.trustChangedButton': '更新信任',
      'panel.trustPrevious': '原指纹：{fp}',
      'panel.trustNewLabel': '新指纹：',
      'panel.trusting': '信任中…',
      'panel.cancel': '取消',
      'panel.save': '保存',
      'panel.saving': '保存中…',
      'panel.saved': '已保存',
      'panel.name': '名称 *',
      'panel.namePlaceholder': '如 prod-web-1',
      'panel.host': '目标地址 *',
      'panel.hostPlaceholder': '192.0.2.10',
      'panel.port': 'SSH 端口',
      'panel.user': '登录用户名 *',
      'panel.userPlaceholder': 'root',
      'panel.shell': '默认 Shell',
      'panel.auth': '认证方式',
      'panel.authPassword': '密码',
      'panel.authKey': '密钥文件',
      'panel.password': '登录密码 *',
      'panel.passwordPlaceholder': '登录密码',
      'panel.showPassword': '显示登录密码',
      'panel.hidePassword': '隐藏登录密码',
      'panel.keyPath': '密钥文件路径 *',
      'panel.keyPathPlaceholder': '/Users/you/.ssh/id_ed25519',
      'panel.description': '描述',
      'panel.descriptionPlaceholder': '可选，如：生产环境 Web 服务器',
      'panel.group': '分类',
      'panel.groupPlaceholder': '可选，如：生产、测试、家庭',
      'panel.groupAll': '全部',
      'panel.groupUngrouped': '未分类',
      'panel.groupFilterLabel': '按分类筛选资源',
      'panel.enable': '启用该纳管资源',
      'panel.storageHint': '纳管资源保存在 ~/.dsh/ssh-workbench/servers.json，设置页与侧边栏共用',
      'panel.requiredFields': '名称、目标地址、登录用户名为必填项',
      'panel.portInvalid': 'SSH 端口必须是 1 到 65535 之间的数字',
      'panel.passwordRequired': '登录密码不能为空',
      'panel.keyRequired': '密钥文件路径不能为空',
      'source.section': '纳管资源',
      'files.title': '远程文件',
      'files.systemTitle': '工作区文件',
      'files.systemDescription': '层级浏览当前会话目录',
      'files.noSessionDir': '当前会话还没有工作目录',
      'files.outsideRoot': '只能在当前会话目录内浏览',
      'files.up': '上一级',
      'files.refresh': '刷新',
      'files.empty': '目录为空',
      'files.noServers': '还没有纳管资源',
      'files.chooseServer': '选择资源',
      'files.serverMenu': '切换资源',
      'files.pickServerHint': '选择一个纳管资源，然后展开目录、点击文件即可在独立页签阅读。',
      'files.showHidden': '显示隐藏文件',
      'files.viewGrid': '网格视图',
      'files.viewList': '列表视图',
      'files.back': '后退',
      'files.home': '回到根目录',
      'files.copyPathDone': '已复制路径：{path}',
      'files.enterPath': '输入路径，回车跳转',
      'files.created': '已创建文件夹 {name}',
      'files.more': '更多操作',
      'files.mention': '引用到对话',
      'files.mentioned': '已引用 @{name}',
      'files.mentionFailed': '无法插入引用：请先在会话输入框里放好光标',
      'files.mentionNoServer': '请先选择一个远程资源，再引用远程文件',
      'files.openFile': '打开',
      'files.actionFailed': '操作失败：{message}',
      'files.downloadFile': '下载',
      'files.copyFile': '复制文件',
      'files.openInApp': '在应用中打开',
      'files.openInAppWith': '用 {app} 打开',
      'files.openInAppMore': '选择其他应用打开',
      'files.revealInApp': '在访达中显示',
      'files.openInFinder': '在访达中显示',
      'files.openInAppDefault': '{app}（默认）',
      'files.appFinder': '访达',
      'files.appExplorer': '文件资源管理器',
      'files.appFileManager': '文件管理器',
      'files.appTerminal': '终端',
      'files.openInDefaultApp': '用默认应用打开',
      'files.search': '搜索文件',
      'files.searchPlaceholder': '搜索文件名或路径',
      'files.searchClear': '清空搜索',
      'files.searching': '正在搜索…',
      'files.searchFailed': '搜索失败，请稍后重试',
      'files.searchEmpty': '没有匹配的文件',
      'files.searchTruncated': '结果较多，只显示前面一部分',
      'files.searchIncomplete': '搜索未完成，结果可能不全',
      'files.copyPathEntry': '复制路径',
      'files.rename': '重命名',
      'files.delete': '删除',
      'files.deleteTitle': '删除',
      'files.deleteConfirm': '删除「{name}」？',
      'files.deleteDirHint': '目录会连同其中的内容一起删除，此操作不可撤销。',
      'files.renameTitle': '重命名',
      'files.overwriteTitle': '覆盖确认',
      'files.overwritePrompt': '「{path}」已存在，覆盖后将替换原有内容。',
      'files.name': '名称',
      'files.cancel': '取消',
      'files.confirm': '确定',
      'files.upload': '上传文件',
      'files.copying': '正在复制 {name}',
      'files.transferCancel': '取消',
      'files.transferUploading': '正在上传 {name}',
      'files.transferDownloading': '正在下载 {name}',
      'files.history': '传输记录',
      'files.historyEmpty': '暂无传输记录',
      'files.historyClear': '清除已完成',
      'files.historyDelete': '移除记录',
      'files.discardPart': '清理暂存',
      'files.discardConfirm': '确认删除暂存文件并放弃续传？不会修改目标文件。',
      'files.targetChanged': '上传目标已变化，请重新选择文件。',
      'files.storageFailed': '传输历史未能持久保存，仅本次可用。',
      'files.historyResume': '继续传输',
      'files.historyClose': '返回文件',
      'files.conflictTitle': '目标已存在同名{kind}',
      'files.conflictKindFile': '文件',
      'files.conflictKindDir': '目录',
      'files.conflictUploadPath': '上传目录中已有：{path}',
      'files.skip': '跳过',
      'files.conflictOverwrite': '覆盖',
      'files.renameAction': '重命名…',
      'files.applyAll': '对后续同名文件同样处理',
      'files.conflictNameRequired': '名称不能为空',
      'files.conflictNameInvalid': '名称不能包含 / 或 \\',
      'files.uploadFailed': '上传失败：{msg}',
      'files.downloadFailed': '下载失败：{msg}',
      'files.copyFailed': '复制失败：{msg}',
      'files.downloadStreamUnsupported': '当前浏览器不支持大文件流式保存，请使用 Chrome / Edge / DSH 桌面版，或改用终端下载',
      'files.resumeMissing': '续传记录不完整或临时文件已不存在，请重新上传。',
      'files.stageChanged': '目标可能已变化，提交前请再次核对。',
      'files.stageDetails': '{server} · 原文件 {oldSize} {time} → 新文件 {size}',
      'files.stageChecking': '正在核对已传输内容：{name}',
      'files.stageContinue': '确认提交',
      'files.stagePreserved': '暂存文件：{path}。请检查后另存或重新上传。',
      'files.resumeMismatch': '选择的文件与传输记录不一致（大小或修改时间不同）',
      'files.resumeSelect': '请选择与记录相同的源文件',
      'files.transferStatusCompleted': '已完成',
      'files.transferStatusPartial': '部分失败',
      'files.transferStatusFailed': '失败',
      'files.transferStatusCancelled': '已取消',
      'files.transferUpload': '上传',
      'files.transferDownload': '下载',
      'files.transfersCount': '{n} 条记录',
      'files.hideHidden': '隐藏隐藏文件',
      'files.newFolder': '新建文件夹',
      'files.newFolderTitle': '新建文件夹',
      'files.loading': '读取目录…',
      'files.viewerTitle': '文件预览',
      'files.copy': '复制',
      'files.copied': '已复制',
      'files.code': '代码',
      'files.wrap': '换行',
      'files.unwrap': '不换行',
      'files.footnotes': '脚注',
      'files.previewMode': '预览',
      'files.sourceMode': '源码',
      'files.viewerLoading': '读取文件…',
      'files.viewerBinary': '二进制文件，暂不支持在线阅读',
      'files.truncated': '已截断',
      'files.viewerTruncated': '文件较大，这里只显示开头一部分。',
      'files.viewerImageTruncated': '图片超过预览上限，无法完整显示；请下载后查看。',
      'files.tableMode': '表格',
      'files.imageMode': '图片',
      'files.tableRows': '{n} 行 · {columns} 列',
      'files.tableRowsPartial': '前 {n} 行 · {columns} 列',
      'files.linesPartial': '前 {n} 行',
      'files.tableTruncatedRows': '表格较大，只显示前 {rows} 行。',
      'files.tableTruncatedColumns': '表格较宽，只显示前 {columns} 列。',
      'files.tableTruncatedBoth': '表格较大，只显示前 {rows} 行、前 {columns} 列。',
      'files.viewerDirectory': '该条目是目录，无法预览',
      'files.viewerNoParams': '预览参数缺失，请从远程文件重新打开',
      'files.openUnavailable': '当前宿主不支持打开预览页签',
      'overview.activityHint': '共 {n} 条 · 本地记录（最多保留 200 条，非审计）',
      'overview.activityEmpty': '还没有操作记录',
      'overview.activityClear': '清空记录',
      'overview.activitySearchPlaceholder': '搜索资源、操作或结果',
      'overview.activityFilterAll': '全部',
      'overview.activityFilterLabel': '按操作类型筛选',
      'overview.activityFilterTasks': '执行任务',
      'overview.activityFilterFile': '文件',
      'overview.activityFilterResource': '资源',
      'overview.activityNoMatch': '没有匹配的操作记录',
      'overview.activityToday': '今天',
      'overview.activityYesterday': '昨天',
      'overview.activityUnknownDate': '未知日期',
      'overview.activityLoadMore': '加载更多（还有 {n} 条）',
      'overview.activityClearConfirm': '确定清空全部 {n} 条操作日志？清空后无法恢复。',
      'overview.outcomeSuccess': '成功',
      'overview.outcomeOk': '通过',
      'overview.outcomeSaved': '已保存',
      'overview.outcomeRemoved': '已删除',
      'overview.outcomeTrusted': '已信任',
      'overview.activityExpand': '展开详情',
      'overview.activityCollapse': '收起详情',
      'overview.activityDetailSummary': '完整记录',
      'overview.activityDetailCommand': '执行命令',
      'overview.activityDetailContent': '操作内容',
      'overview.activityDetailUnavailable': '该记录未保存执行明细（当前为不记录明细模式）',
      'overview.activityCopyCommand': '复制',
      'overview.activityCopied': '已复制',
      'overview.activityCopyFailed': '复制失败',
      'overview.activityDetailCwd': '工作目录',
      'overview.activityDetailTime': '时间',
      'overview.activityDetailTarget': '目标',
      'overview.activityDetailKind': '类型',
      'overview.activityDetailOutcome': '结果',
      'overview.activityDetailDuration': '耗时',
      'overview.activityDetailSession': '会话',
      'overview.activityCsvTime': '时间（本地）',
      'overview.activityCsvUtc': '时间（UTC）',
      'overview.activityCsvKind': '类型',
      'overview.activityCsvKindCode': '类型代码',
      'overview.activityCsvTarget': '目标',
      'overview.activityCsvSummary': '摘要/命令',
      'overview.activityCsvOutcome': '结果',
      'overview.activityCsvDuration': '耗时（ms）',
      'overview.activityCsvSession': '会话 ID',
      'overview.activityExportCsv': '导出 CSV',
      'overview.activityExportSummary': '导出摘要',
      'overview.activityExportDetails': '导出明细',
      'overview.activityExportDetailsHint': '导出筛选的 {n} 条记录，含命令、路径和工作目录（可能含敏感信息）',
      'overview.activityExportNoDetails': '当前筛选没有可导出的执行明细',
      'overview.activityExportedDetails': '已导出 {n} 条操作日志（含明细 CSV）',
      'overview.activityCsvCwd': '工作目录',
      'overview.activityExportHint': '导出当前筛选的 {n} 条日志',
      'overview.activityExported': '已导出 {n} 条操作日志（CSV）',
      'overview.kind.exec': '执行',
      'overview.kind.test': '测试',
      'overview.kind.trust': '信任',
      'overview.kind.import': '导入',
      'overview.kind.file-write': '写文件',
      'overview.kind.file-mkdir': '建目录',
      'overview.kind.file-remove': '删除文件',
      'overview.kind.file-rename': '重命名',
      'overview.kind.server-create': '新增资源',
      'overview.kind.server-update': '更新资源',
      'overview.kind.server-remove': '删除资源',
      'common.loading': '加载中…',
      'chip.serverTitle': '纳管的远程资源',
      'files.lines': '{n} 行',
      'files.fileCount': '{n} 个文件',
      'files.fileCountMore': '{name} 等 {n} 个文件',
      'files.fileSeparator': '、',
      'files.chunkIncomplete': '文件分块读取不完整',
      'tasks.title': '远程任务',
      'tasks.hint': '最近 200 条操作中的远程执行子任务，按批次查看和核对。刷新只核对本地记录，不连接远端；清空记录请在「全部」中操作。',
      'tasks.empty': '暂无远程任务。通过对话执行远程命令后可在此查看。',
      'tasks.all': '全部',
      'tasks.failed': '失败',
      'tasks.success': '成功',
      'tasks.cancelled': '已取消，需核对',
      'tasks.timeout': '超时，需核对',
      'tasks.unknown': '结果未知',
      'tasks.running': '执行中',
      'tasks.queued': '排队中',
      'tasks.checkSummary': '核对 {checked} 项 · 成功 {success} · 失败 {failed} · 未知 {unknown}（超时 {timedOut}）· 跳过 {skipped}',
      'tasks.started': '后台已启动，结果未知',
      'tasks.verify': '待核对',
      'tasks.batch': '批次',
      'tasks.unavailable': '原资源已停用、移除或地址已变，不能重试。',
      'tasks.session': '返回会话',
      'tasks.copy': '复制摘要',
      'tasks.copied': '摘要已复制',
      'tasks.draft': '交给 AI 分析',
      'tasks.retry': '准备重试',
      'tasks.review': '核对目标与命令。仅生成草稿，不会执行；重复执行前请确认没有副作用。',
      'tasks.missing': '未保存命令，请重新填写',
      'tasks.insert': '放入对话草稿',
      'tasks.manual': '无法写入当前对话，请复制草稿并粘贴到目标会话。',
      'tasks.analysis': '请分析以下远程任务摘要，只提供核对建议，不要执行命令。',
      'tasks.confirm': '请先核对工作目录、命令与副作用，等我明确确认后再按会话审批执行。仅使用 remote_bash 或 remote_pwsh，严格按以下 server 和 retryOf，不得更换目标。',
      'tasks.parent': '重试来源',
      'tasks.noMatch': '此筛选下暂无任务',
      'tasks.detail': '查看详情',
      'tasks.task': '任务',
      'tasks.check': '核对后台状态',
      'tasks.checked': '已核对后台任务状态',
      'tasks.checkFailed': '核对后台状态失败：{msg}',
      'tasks.verifiedAt': '最近核对',
      'tasks.cwd': '工作目录',
      'settings.tabServers': '纳管资源',
      'settings.tabActivity': '操作与任务',
      'settings.tabSettings': '设置',
      'settings.manageCategories': '管理分类',
      'settings.categoriesTitle': '管理分类',
      'settings.categoriesHint': '统一创建分类并调整顺序；在资源编辑里选择分类。删除分类后，使用它的资源会变成未分类。',
      'settings.categoryPlaceholder': '新分类名称',
      'settings.addCategory': '添加分类',
      'settings.categoryRename': '重命名',
      'settings.categoryRemove': '删除',
      'settings.categoryMoveUp': '上移分类',
      'settings.categoryMoveDown': '下移分类',
      'settings.categoryUsage': '{n} 个资源',
      'settings.categoryDeleteConfirm': '删除分类「{name}」？{n} 个资源将变为未分类。',
      'settings.noCategories': '还没有分类，在上方输入名称创建一个。',
      'settings.moveUp': '上移资源',
      'settings.moveDown': '下移资源',
      'target.popTitle': '远程执行',
      'target.popCount': '{n} 次',
      'target.rowCount': '{n} 次',
      'target.execChip': '远程执行 · {n} 次',
      'target.execTitle': '本会话远程执行次数',
      'target.runningOne': '{name} · 执行中',
      'target.runningMany': '{n} 个目标 · 执行中',
      'target.runningValue': '{n} 个目标执行中',
      'target.runningLabel': '执行中',
      'common.close': '关闭',
    }

    const en = {
      'settings.title': 'SSH Workbench',
      'settings.intro': 'Manage SSH-accessible servers, VMs, and other remote resources in one place. Mention @name in a conversation and commands run on that resource: POSIX Hosts reuse the native bash tool with its terminal card, Windows Hosts use remote_bash, and Windows targets use remote_pwsh; the SSH Workbench in the left navigation pairs terminals with file management for both the local workspace and remote resources. The plugin only blocks machine-destroying commands; DSH session presets decide everything else.',
      'guide.title': 'SSH Workbench',
      'guide.description': 'Resources and remote files',
      'workbench.title': 'SSH Workbench',
      'workbench.filesNeedTab': 'Select or create a terminal to browse its files',
      'workbench.dockSplit': 'Drag to resize the terminal panel',
      'workbench.closeDock': 'Close terminal panel',
      'workbench.local': 'Local terminal',
      'workbench.newTab': 'New tab',
      'workbench.themeToggle': 'Toggle terminal light/dark',
      'workbench.newLocal': 'Local terminal',
      'workbench.chooseServer': 'Choose a remote resource',
      'workbench.close': 'Close terminal',
      'workbench.empty': 'Click + to open a local or remote terminal',
      'workbench.terminalLoading': 'Loading terminal…',
      'workbench.terminalFailed': 'Terminal failed to load: {msg}',
      'workbench.terminalExited': 'Terminal exited',
      'workbench.errTooManyTerminals': 'Terminal tab limit (12) reached — close one first',
      'workbench.errUnknownResource': 'Cannot open this resource: it no longer exists',
      'workbench.errDisabledResource': 'This resource is disabled — enable it in Settings first',
      'workbench.errConnect': 'Cannot connect to the resource: {msg}',
      'workbench.errConnectTimeout': 'Timed out after {seconds}s while connecting to {name} — check the network or whether the resource is online',
      'workbench.connecting': 'Connecting to {name}…',
      'workbench.connectingLocal': 'Opening the local terminal…',
      'workbench.errTerminalsUnavailable': 'Terminals are unavailable on this host; check the plugin backend',
      'workbench.previewUnsupported': 'This entry cannot be previewed (regular files only)',
      'workbench.sidebarTitle': 'Show SSH Workbench in the sidebar',
      'workbench.sidebarHint': 'When off, the left sidebar no longer shows SSH Workbench. @name remote execution, Settings, and model tools keep working.',
      'workbench.enabled': 'On',
      'workbench.disabled': 'Off',
      'workbench.sidebarLoadFailed': 'Failed to read sidebar settings: {msg}',
      'workbench.sidebarSaveFailed': 'Save failed: {msg}',
      'workbench.writeTitle': 'Allow AI file write tools',
      'workbench.writeHint': 'Controls only remote_write / remote_edit. Turning this off still allows reading and does not restrict shell commands or manual actions. It does not make the server read-only.',
      'workbench.logTitle': 'Do not record execution details',
      'workbench.logHint': 'By default commands, working directories, file paths and result summaries are recorded locally, collapsed in the list and shown only when expanded. When enabled, new entries store metadata only and old details are hidden; old details are not deleted automatically. Clear records in Activity & tasks to remove them.',
      'workbench.writeOn': 'Allowed',
      'workbench.writeOff': 'Blocked',
      'workbench.writeNeedRestart': 'Saved, but the running backend does not support this switch yet. Restart DSH to apply it.',
      'workbench.hierarchyTitle': 'Hierarchical system file browser',
      'workbench.hierarchyHint': 'Replaces the right-sidebar Workspace Files page with the breadcrumb-and-up hierarchy browser, limited to the current session directory. Off keeps the native DSH file page.',
      'workbench.hierarchyOn': 'Hierarchical',
      'workbench.hierarchyOff': 'Native',
      'workbench.saved': 'Saved',
      'workbench.split': 'Drag to resize the terminal and file panes',
      'workbench.hideFiles': 'Hide file pane',
      'workbench.showFiles': 'Show file pane',
      'settings.edit': 'Edit',
      'settings.editTitle': 'Edit resource',
      'settings.passwordSaved': 'Password saved',
      'settings.passwordView': 'View',
      'settings.passwordHide': 'Hide',
      'settings.passwordReplace': 'Replace password',
      'settings.passwordKeep': 'Keep saved password',
      'settings.passwordMissing': 'Saved password unavailable. Please replace it.',
      'settings.passwordLoadFailed': 'Could not read the saved password: {msg}',
      'settings.deleted': 'Deleted',
      'settings.addTitle': 'Add resource',
      'settings.delete': 'Delete',
      'settings.deleteConfirm': 'Delete resource "{name}"?',
      'settings.known': 'trusted',
      'settings.unknown': 'untrusted',
      'settings.disabled': 'disabled',
      'settings.platformPosix': 'Linux',
      'settings.platformWindows': 'Windows',
      'panel.title': 'SSH Workbench',
      'panel.refresh': 'Refresh',
      'panel.test': 'Test connection',
      'panel.error': 'Failed: {msg}',
      'panel.search': 'Search resources…',
      'panel.add': 'Add managed resource',
      'panel.collapseForm': 'Collapse add form',
      'panel.settings': 'Manage resources (Settings)',
      'panel.loading': 'Loading…',
      'panel.emptyNew': 'No managed resources yet — click Add managed resource to register the first one',
      'panel.noMatch': 'No resources match "{q}"',
      'panel.quote': 'Reference',
      'panel.terminal': 'Terminal',
      'panel.browseFiles': 'Browse remote files',
      'panel.retry': 'Retry',
      'panel.backToServers': 'Back to resources',
      'panel.unavailable': 'Resource removed or disabled. Select another resource.',
      'panel.terminalNeedSession': 'Open a conversation first, then open a remote terminal',
      'panel.quoted': 'Referenced @{name} — keep typing your request',
      'panel.quoteNeedSession': 'Open a conversation first, then use Reference',
      'panel.quoteFailed': 'Reference failed, please retry',
      'panel.testOk': '{n}ms · {platform}',
      'panel.testFailed': 'Connection failed: {msg}',
      'panel.trustTitle': 'Trust this server host key?',
      'panel.trustHint': 'The fingerprint is saved after you trust it; connections are rejected if it changes later.',
      'panel.trustButton': 'Trust',
      'panel.trustChangedTitle': 'The server host key has changed',
      'panel.trustChangedHint': 'If you reinstalled or replaced this server yourself, update the trust after checking. Otherwise this may be a man-in-the-middle attack — verify before continuing.',
      'panel.trustChangedButton': 'Update trust',
      'panel.trustPrevious': 'Previous fingerprint: {fp}',
      'panel.trustNewLabel': 'New fingerprint:',
      'panel.trusting': 'Saving…',
      'panel.cancel': 'Cancel',
      'panel.save': 'Save',
      'panel.saving': 'Saving…',
      'panel.saved': 'Saved',
      'panel.name': 'Name *',
      'panel.namePlaceholder': 'e.g. prod-web-1',
      'panel.host': 'Target address *',
      'panel.hostPlaceholder': '192.0.2.10',
      'panel.port': 'SSH port',
      'panel.user': 'Login user *',
      'panel.userPlaceholder': 'root',
      'panel.shell': 'Default shell',
      'panel.auth': 'Auth',
      'panel.authPassword': 'Password',
      'panel.authKey': 'Key file',
      'panel.password': 'Login password *',
      'panel.passwordPlaceholder': 'Login password',
      'panel.showPassword': 'Show password',
      'panel.hidePassword': 'Hide password',
      'panel.keyPath': 'Key file path *',
      'panel.keyPathPlaceholder': '/Users/you/.ssh/id_ed25519',
      'panel.description': 'Description',
      'panel.descriptionPlaceholder': 'Optional, e.g. production web server',
      'panel.group': 'Category',
      'panel.groupPlaceholder': 'Optional, e.g. Production, Testing, Home',
      'panel.groupAll': 'All',
      'panel.groupUngrouped': 'Uncategorized',
      'panel.groupFilterLabel': 'Filter resources by category',
      'panel.enable': 'Enable this managed resource',
      'panel.storageHint': 'Managed resources live in ~/.dsh/ssh-workbench/servers.json, shared by Settings and the sidebar',
      'panel.requiredFields': 'Name, target address and login user are required',
      'panel.portInvalid': 'SSH port must be a number between 1 and 65535',
      'panel.passwordRequired': 'Login password is required',
      'panel.keyRequired': 'Key file path is required',
      'source.section': 'Managed resources',
      'files.title': 'Remote files',
      'files.systemTitle': 'Workspace files',
      'files.systemDescription': 'Browse the current session directory hierarchically',
      'files.noSessionDir': 'This session has no working directory yet',
      'files.outsideRoot': 'Only the current session directory can be browsed',
      'files.up': 'Up',
      'files.refresh': 'Refresh',
      'files.empty': 'Empty directory',
      'files.noServers': 'No managed resources',
      'files.chooseServer': 'Select resource',
      'files.serverMenu': 'Switch resource',
      'files.pickServerHint': 'Select a managed resource, expand folders, and click a file to read it in its own tab.',
      'files.showHidden': 'Show hidden files',
      'files.viewGrid': 'Grid view',
      'files.viewList': 'List view',
      'files.back': 'Back',
      'files.home': 'Go to root',
      'files.copyPathDone': 'Copied path: {path}',
      'files.enterPath': 'Enter a path and press Enter',
      'files.created': 'Folder created: {name}',
      'files.more': 'More actions',
      'files.mention': 'Reference in chat',
      'files.mentioned': 'Referenced @{name}',
      'files.mentionFailed': 'Could not insert the reference — put the caret in the composer first',
      'files.mentionNoServer': 'Select a remote resource before referencing a remote file',
      'files.openFile': 'Open',
      'files.actionFailed': 'Action failed: {message}',
      'files.downloadFile': 'Download',
      'files.copyFile': 'Copy file',
      'files.openInApp': 'Open in app',
      'files.openInAppWith': 'Open with {app}',
      'files.openInAppMore': 'Open with another app',
      'files.revealInApp': 'Show in Finder',
      'files.openInFinder': 'Show in Finder',
      'files.openInAppDefault': '{app} (default)',
      'files.appFinder': 'Finder',
      'files.appExplorer': 'File Explorer',
      'files.appFileManager': 'File Manager',
      'files.appTerminal': 'Terminal',
      'files.openInDefaultApp': 'Open in default app',
      'files.search': 'Search files',
      'files.searchPlaceholder': 'Search by name or path',
      'files.searchClear': 'Clear search',
      'files.searching': 'Searching…',
      'files.searchFailed': 'Search failed, please try again',
      'files.searchEmpty': 'No matching files',
      'files.searchTruncated': 'Too many matches; only the first ones are shown',
      'files.searchIncomplete': 'Search incomplete; results may be partial',
      'files.copyPathEntry': 'Copy path',
      'files.rename': 'Rename',
      'files.delete': 'Delete',
      'files.deleteTitle': 'Delete',
      'files.deleteConfirm': 'Delete "{name}"?',
      'files.deleteDirHint': 'The folder and everything inside it will be deleted. This cannot be undone.',
      'files.renameTitle': 'Rename',
      'files.overwriteTitle': 'Overwrite',
      'files.overwritePrompt': '"{path}" already exists; overwriting replaces its contents.',
      'files.name': 'Name',
      'files.cancel': 'Cancel',
      'files.confirm': 'OK',
      'files.upload': 'Upload files',
      'files.copying': 'Copying {name}',
      'files.transferCancel': 'Cancel',
      'files.history': 'Transfer history',
      'files.historyEmpty': 'No transfers yet',
      'files.historyClear': 'Clear completed',
      'files.historyDelete': 'Remove record',
      'files.discardPart': 'Discard partial file',
      'files.discardConfirm': 'Delete the staged file and give up resume? The destination is unchanged.',
      'files.targetChanged': 'Destination changed. Select files again.',
      'files.storageFailed': 'Transfer history is only in memory.',
      'files.historyResume': 'Resume transfer',
      'files.historyClose': 'Back to files',
      'files.conflictTitle': 'A {kind} with this name already exists',
      'files.conflictKindFile': 'file',
      'files.conflictKindDir': 'folder',
      'files.conflictUploadPath': 'Already in the upload folder: {path}',
      'files.skip': 'Skip',
      'files.conflictOverwrite': 'Overwrite',
      'files.renameAction': 'Rename…',
      'files.applyAll': 'Apply the same choice to later conflicts',
      'files.conflictNameRequired': 'Name cannot be empty',
      'files.conflictNameInvalid': 'Name cannot contain / or \\',
      'files.uploadFailed': 'Upload failed: {msg}',
      'files.downloadFailed': 'Download failed: {msg}',
      'files.copyFailed': 'Copy failed: {msg}',
      'files.downloadStreamUnsupported': 'This browser cannot stream large files to disk. Use Chrome, Edge or DSH Desktop, or download from a terminal',
      'files.resumeMissing': 'Incomplete transfer record or missing partial file. Restart the upload.',
      'files.stageChanged': 'The destination may have changed. Check it again before publishing.',
      'files.stageDetails': '{server} · Existing {oldSize} {time} → New {size}',
      'files.stageChecking': 'Checking uploaded contents: {name}',
      'files.stageContinue': 'Confirm publication',
      'files.stagePreserved': 'Staged path: {path}. Check it before saving under a new name or restarting.',
      'files.resumeMismatch': 'The selected file does not match the transfer record (size or modified time)',
      'files.resumeSelect': 'Choose the same source file to resume',
      'files.transferStatusCompleted': 'Completed',
      'files.transferStatusPartial': 'Partly failed',
      'files.transferStatusFailed': 'Failed',
      'files.transferStatusCancelled': 'Cancelled',
      'files.transferUpload': 'Upload',
      'files.transferDownload': 'Download',
      'files.transfersCount': '{n} records',
      'files.hideHidden': 'Hide hidden files',
      'files.newFolder': 'New folder',
      'files.newFolderTitle': 'New folder',
      'files.loading': 'Reading folder…',
      'files.viewerTitle': 'File preview',
      'files.copy': 'Copy',
      'files.copied': 'Copied',
      'files.code': 'Code',
      'files.wrap': 'Wrap',
      'files.unwrap': 'No wrap',
      'files.footnotes': 'Footnotes',
      'files.previewMode': 'Preview',
      'files.sourceMode': 'Source',
      'files.viewerLoading': 'Reading file…',
      'files.viewerBinary': 'Binary file; inline reading is not available',
      'files.truncated': 'Truncated',
      'files.viewerTruncated': 'This file is large; only the beginning is shown.',
      'files.viewerImageTruncated': 'This image is larger than the preview limit and cannot be shown in full; download it to view.',
      'files.tableMode': 'Table',
      'files.imageMode': 'Image',
      'files.tableRows': '{n} rows · {columns} columns',
      'files.tableRowsPartial': 'first {n} rows · {columns} columns',
      'files.linesPartial': 'first {n} lines',
      'files.tableTruncatedRows': 'This table is large; only the first {rows} rows are shown.',
      'files.tableTruncatedColumns': 'This table is wide; only the first {columns} columns are shown.',
      'files.tableTruncatedBoth': 'This table is large; only the first {rows} rows and {columns} columns are shown.',
      'files.viewerDirectory': 'This entry is a directory; it cannot be previewed',
      'files.viewerNoParams': 'Missing preview parameters; reopen from Remote files',
      'files.openUnavailable': 'This host cannot open preview tabs',
      'overview.activityHint': '{n} entries · local log (up to 200, not an audit trail)',
      'overview.activityEmpty': 'No operations recorded yet',
      'overview.activityClear': 'Clear log',
      'overview.activitySearchPlaceholder': 'Search resource, action or result',
      'overview.activityFilterAll': 'All',
      'overview.activityFilterLabel': 'Filter by operation type',
      'overview.activityFilterTasks': 'Tasks',
      'overview.activityFilterFile': 'Files',
      'overview.activityFilterResource': 'Resources',
      'overview.activityNoMatch': 'No matching activity',
      'overview.activityToday': 'Today',
      'overview.activityYesterday': 'Yesterday',
      'overview.activityUnknownDate': 'Unknown date',
      'overview.activityLoadMore': 'Load more ({n} remaining)',
      'overview.activityClearConfirm': 'Clear all {n} activity entries? This cannot be undone.',
      'overview.outcomeSuccess': 'Success',
      'overview.outcomeOk': 'OK',
      'overview.outcomeSaved': 'Saved',
      'overview.outcomeRemoved': 'Removed',
      'overview.outcomeTrusted': 'Trusted',
      'overview.activityExpand': 'Show details',
      'overview.activityCollapse': 'Hide details',
      'overview.activityDetailSummary': 'Full entry',
      'overview.activityDetailCommand': 'Command',
      'overview.activityDetailContent': 'Details',
      'overview.activityDetailUnavailable': 'Execution details were not recorded (metadata-only mode).',
      'overview.activityCopyCommand': 'Copy',
      'overview.activityCopied': 'Copied',
      'overview.activityCopyFailed': 'Copy failed',
      'overview.activityDetailCwd': 'Working directory',
      'overview.activityDetailTime': 'Time',
      'overview.activityDetailTarget': 'Target',
      'overview.activityDetailKind': 'Type',
      'overview.activityDetailOutcome': 'Result',
      'overview.activityDetailDuration': 'Duration',
      'overview.activityDetailSession': 'Session',
      'overview.activityCsvTime': 'Time (local)',
      'overview.activityCsvUtc': 'Time (UTC)',
      'overview.activityCsvKind': 'Type',
      'overview.activityCsvKindCode': 'Type code',
      'overview.activityCsvTarget': 'Target',
      'overview.activityCsvSummary': 'Summary/command',
      'overview.activityCsvOutcome': 'Result',
      'overview.activityCsvDuration': 'Duration (ms)',
      'overview.activityCsvSession': 'Session ID',
      'overview.activityExportCsv': 'Export CSV',
      'overview.activityExportSummary': 'Export summary',
      'overview.activityExportDetails': 'Export details',
      'overview.activityExportDetailsHint': 'Export {n} filtered entries with commands, paths and working directory (may contain sensitive data)',
      'overview.activityExportNoDetails': 'No recorded execution details in this filter',
      'overview.activityExportedDetails': 'Exported {n} activity entries with details (CSV)',
      'overview.activityCsvCwd': 'Working directory',
      'overview.activityExportHint': 'Export the {n} filtered entries',
      'overview.activityExported': 'Exported {n} activity entries (CSV)',
      'overview.kind.exec': 'Exec',
      'overview.kind.test': 'Test',
      'overview.kind.trust': 'Trust',
      'overview.kind.import': 'Import',
      'overview.kind.file-write': 'Write file',
      'overview.kind.file-mkdir': 'Mkdir',
      'overview.kind.file-remove': 'Remove file',
      'overview.kind.file-rename': 'Rename',
      'overview.kind.server-create': 'Resource added',
      'overview.kind.server-update': 'Resource updated',
      'overview.kind.server-remove': 'Resource removed',
      'common.loading': 'Loading…',
      'chip.serverTitle': 'Managed remote resource',
      'files.lines': '{n} lines',
      'files.fileCount': '{n} files',
      'files.fileCountMore': '{name} and {n} files',
      'files.fileSeparator': ', ',
      'files.chunkIncomplete': 'File chunk read was incomplete',
      'tasks.title': 'Tasks',
      'tasks.hint': 'Remote execution subtasks in the latest 200 activities, grouped by batch. Refresh checks local records only. Switch to All to clear records.',
      'tasks.empty': 'No tasks yet. Run a remote command in chat to see it here.',
      'tasks.all': 'All',
      'tasks.failed': 'Failed',
      'tasks.success': 'Succeeded',
      'tasks.cancelled': 'Cancelled · verify',
      'tasks.timeout': 'Timed out · verify',
      'tasks.unknown': 'Unknown',
      'tasks.running': 'Running',
      'tasks.queued': 'Queued',
      'tasks.checkSummary': 'Checked {checked} · Success {success} · Failed {failed} · Unknown {unknown} (timeout {timedOut}) · Skipped {skipped}',
      'tasks.started': 'Launched · completion unknown',
      'tasks.verify': 'Verify',
      'tasks.batch': 'Batch',
      'tasks.unavailable': 'Resource disabled, removed or changed. Retry unavailable.',
      'tasks.session': 'Open session',
      'tasks.copy': 'Copy summary',
      'tasks.copied': 'Summary copied',
      'tasks.draft': 'Draft analysis',
      'tasks.retry': 'Prepare retry',
      'tasks.review': 'Review target and command. Only a draft is created. Check for side effects before repeating any operation.',
      'tasks.missing': 'Command not stored. Enter it again.',
      'tasks.insert': 'Insert draft',
      'tasks.manual': 'Cannot insert here. Copy the draft into the intended session.',
      'tasks.analysis': 'Analyze this remote task summary. Suggest verification steps only; do not execute commands.',
      'tasks.confirm': 'Review the working directory, command and side effects. Wait for my explicit confirmation and follow session approvals. Use only remote_bash or remote_pwsh with these exact server and retryOf values.',
      'tasks.parent': 'Retry of',
      'tasks.noMatch': 'No matching tasks',
      'tasks.detail': 'Details',
      'tasks.task': 'Task',
      'tasks.check': 'Verify background status',
      'tasks.checked': 'Background task status checked',
      'tasks.checkFailed': 'Could not check background status: {msg}',
      'tasks.verifiedAt': 'Last checked',
      'tasks.cwd': 'Working directory',
      'settings.tabServers': 'Managed resources',
      'settings.tabActivity': 'Activity & tasks',
      'settings.tabSettings': 'Settings',
      'settings.manageCategories': 'Manage categories',
      'settings.categoriesTitle': 'Manage categories',
      'settings.categoriesHint': 'Create categories and set their order here; pick one when editing a resource. Removing a category makes its resources uncategorized.',
      'settings.categoryPlaceholder': 'New category name',
      'settings.addCategory': 'Add category',
      'settings.categoryRename': 'Rename',
      'settings.categoryRemove': 'Delete',
      'settings.categoryMoveUp': 'Move category up',
      'settings.categoryMoveDown': 'Move category down',
      'settings.categoryUsage': '{n} resources',
      'settings.categoryDeleteConfirm': 'Delete category "{name}"? {n} resources will become uncategorized.',
      'settings.noCategories': 'No categories yet. Enter a name above to create one.',
      'settings.moveUp': 'Move resource up',
      'settings.moveDown': 'Move resource down',
      'target.popTitle': 'Remote executions',
      'target.popCount': '{n} runs',
      'target.rowCount': '{n} runs',
      'target.execChip': 'Remote · {n} runs',
      'target.execTitle': 'Remote executions in this session',
      'target.runningOne': '{name} · running',
      'target.runningMany': '{n} targets · running',
      'target.runningValue': '{n} targets running',
      'target.runningLabel': 'running',
      'common.close': 'Close',
      'files.transferUploading': 'Uploading {name}',
      'files.transferDownloading': 'Downloading {name}',
    }

    // The official Electron shell serves the shared API over its private
    // dsh-app carrier; legacy browser hosts keep their own route prefix.
    function apiPath(path) {
      const protocol = typeof window !== 'undefined' && window.location ? window.location.protocol : ''
      return protocol === 'dsh-app:' ? '/api' + path : path
    }

    async function api(path, options) {
      const response = await fetch(apiPath(BASE + path), {
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        ...options,
      })
      let body = {}
      try {
        body = await response.json()
      } catch {
        body = {}
      }
      if (!response.ok || body.ok === false) {
        const error = new Error(body.error || response.statusText || 'request failed')
        // Structured fields from the route's errorBody(): lets callers react
        // to TARGET_EXISTS / NAME_EXISTS instead of parsing localized text.
        if (body.code) error.code = body.code
        if (body.fingerprint) error.fingerprint = body.fingerprint
        if (body.targetType) error.targetType = body.targetType
        error.status = response.status
        throw error
      }
      return body
    }

    const post = (path, payload, options = {}) => api(path, { method: 'POST', body: JSON.stringify(payload ?? {}), ...options })

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function codeOf(error) {
      return error instanceof Error ? error.code : undefined
    }

    const styles = {
      section: { display: 'flex', flexDirection: 'column', width: '100%' },
      sectionTitle: { margin: 0, fontSize: 14, fontWeight: 500, lineHeight: '20px', color: 'var(--dsw-alias-label-primary, inherit)' },
      sectionIntro: { margin: 0, color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: 12, lineHeight: '18px' },
      muted: { color: 'var(--dsw-alias-label-tertiary, inherit)' },
    }

    function useServers(intervalMs) {
      const [state, setState] = useState({ loading: true, error: '', servers: [], knownHosts: [], categories: [], tabs: [] })
      const load = useCallback(async () => {
        try {
          // /state rows carry authType / credentialConfigured / hostKeyKnown.
          const knownRequest = api('/known-hosts').catch(() => ({ entries: [] }))
          try {
            const [state, known] = await Promise.all([api('/state'), knownRequest])
            setState({
              loading: false,
              error: '',
              servers: state.servers ?? [],
              knownHosts: known.entries ?? [],
              categories: state.categories ?? [],
              tabs: Array.isArray(state.tabs) ? state.tabs : [],
            })
          } catch {
            const [servers, known] = await Promise.all([api('/servers'), api('/known-hosts').catch(() => ({ entries: [] }))])
            const rows = servers.servers ?? []
            const fallbackCategories = [...new Set(rows.map((row) => String(row.group ?? '').trim()).filter(Boolean))]
            setState({
              loading: false,
              error: '',
              servers: rows,
              knownHosts: known.entries ?? [],
              categories: fallbackCategories,
              tabs: [...fallbackCategories.map(categoryTabToken), CATEGORY_TAB_ALL, CATEGORY_TAB_NONE],
            })
          }
        } catch (error) {
          setState((previous) => ({ ...previous, loading: false, error: messageOf(error) }))
        }
      }, [])
      useEffect(() => {
        load()
        if (!intervalMs) return undefined
        const timer = setInterval(load, intervalMs)
        return () => clearInterval(timer)
      }, [load, intervalMs])
      return { ...state, reload: load }
    }

    // ── right sidebar: managed servers ───────────────────────────────────
    // Ported from Luminax (packages/desktop-ui/src/renderer/src/features/
    // tools-panel/tabs/managed-servers.tsx + features/servers/*): search row,
    // gear/+ header, inline add form and shared list rows with test + Reference.

    /** Composer bridge: composer slots receive `inputActions`; the Reference button uses them. */
    let composerBridge = null
    /** Client `sessions` service: gives the session-scoped ctx that owns composer events. */
    let sessionsService = null
    let workspaceNavigation = null
    /** Set while the sidebar tab service is available; toggled from the settings form. */
    let systemFilesSync = null
    /** Owner client ctx, set in apply(); used by the composer target chip. */
    let clientCtx = null
    /** Namespace service (`remote.session`) used to open Host-local paths in their app. */
    let sessionRemote = null
    /** Namespace service (`remote.workspaceFiles`) used by the local files search. */
    let workspaceFilesRemote = null
    /** Native OS file-association service (`remote.desktopFiles`) for local files. */
    let desktopFilesRemote = null


    /**
     * Bottom workbench panel: the full workbench (terminal tabs + file pane)
     * docked below all columns via `shell.bottom`. Resource-card terminal
     * buttons open it for one resource; `request.seq` makes every click an
     * explicit open request without re-opening it on unrelated re-renders.
     */
    const workbenchDock = { open: false, request: null, seq: 0, listeners: new Set() }
    function notifyWorkbenchDock() {
      for (const listener of [...workbenchDock.listeners]) {
        try { listener() } catch { /* a listener must never break the dock */ }
      }
    }
    function openWorkbenchDock(serverName) {
      workbenchDock.open = true
      workbenchDock.seq += 1
      workbenchDock.request = {
        seq: workbenchDock.seq,
        server: typeof serverName === 'string' ? serverName : '',
      }
      notifyWorkbenchDock()
    }
    function closeWorkbenchDock() {
      if (!workbenchDock.open) return
      workbenchDock.open = false
      workbenchDock.request = null
      notifyWorkbenchDock()
    }
    function useWorkbenchDock() {
      const [, force] = useState(0)
      useEffect(() => {
        const listener = () => force((value) => value + 1)
        workbenchDock.listeners.add(listener)
        return () => { workbenchDock.listeners.delete(listener) }
      }, [])
      return workbenchDock
    }


    /** The open conversation's session id, exposed on the chat region for a11y/debugging. */
    function activeConversationSessionId() {
      if (typeof document === 'undefined') return undefined
      const region = document.querySelector('[data-conversation-session]')
      const value = region ? region.getAttribute('data-conversation-session') : undefined
      return value || undefined
    }

    function ComposerBridge(props) {
      const actions = props && props.inputActions
      const propSessionId = props && props.sessionId
      useEffect(() => {
        if (!actions) return undefined
        const sessionId = propSessionId || activeConversationSessionId()
        composerBridge = { actions, sessionId, propSessionId }
        return () => {
          if (composerBridge && composerBridge.actions === actions) composerBridge = null
        }
      }, [actions, propSessionId])
      return null
    }

    /**
     * Composer dock for the Session's remote resources. The popover deliberately
     * mirrors the shipped usage counter: one header value, a hairline divider,
     * and a label/value grid. It is read-only: targets are shown with their
     * plugin-local execution count for this Session.
     */
    function TargetDock(props) {
      const sessionId = props && props.sessionId
      const [stats, setStats] = useState(null)
      const [running, setRunning] = useState(null)
      const [open, setOpen] = useState(false)
      const [rect, setRect] = useState(null)
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      useEffect(() => {
        ensurePanelStyle()
      }, [])
      useEffect(() => {
        if (!sessionId) return undefined
        let alive = true
        const load = async () => {
          try {
            const body = await api('/target?session=' + encodeURIComponent(sessionId))
            if (!alive) return
            setStats(body && body.stats && typeof body.stats === 'object' ? body.stats : null)
            setRunning(body && body.running && typeof body.running === 'object' ? body.running : null)
          } catch {
            if (!alive) return
            setStats(null)
            setRunning(null)
          }
        }
        void load()
        // The dock is a read-only projection of the execution ledger. Tool
        // events already trigger a refresh on the next turn; this low-frequency
        // fallback keeps a long turn from showing stale counts.
        const timer = setInterval(load, 1500)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [sessionId])
      useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const onPointerDown = (event) => {
          const node = event.target
          if (node && typeof node.closest === 'function' && node.closest('[data-sdh-target-dock]')) return
          if (rootRef.current && node && rootRef.current.contains(node)) return
          if (panelRef.current && node && panelRef.current.contains(node)) return
          setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            setOpen(false)
          }
        }
        document.addEventListener('mousedown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('mousedown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [open])

      const tr = (key, fallback) => {
        try {
          const value = translate(key)
          return typeof value === 'string' && value !== key ? value : fallback
        } catch {
          return fallback
        }
      }
      const statsServers = stats && Array.isArray(stats.servers) ? stats.servers : []
      const rows = statsServers.filter((bucket) => bucket && Number.isFinite(bucket.count) && bucket.count > 0)
      const total = stats && Number.isFinite(stats.count) ? stats.count : 0
      const runningServers = running && Array.isArray(running.servers) ? running.servers.filter((entry) => entry && entry.name) : []
      const runningNames = [...new Set(runningServers.map((entry) => entry.name))]
      // A session with no remote execution has no dock. While a call is in
      // flight we still render: the live target is the point of the indicator.
      if (rows.length === 0 && total === 0 && runningNames.length === 0) return null
      const togglePanel = (event) => {
        if (open) {
          setOpen(false)
          return
        }
        const bounds = event.currentTarget.getBoundingClientRect()
        const viewportWidth = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 320
        const viewportHeight = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 600
        const right = Math.max(8, viewportWidth - bounds.right)
        const bottom = Math.max(8, viewportHeight - bounds.top + 6)
        setRect({ right, bottom })
        setOpen(true)
      }
      const runningOne = runningNames.length === 1
      const label = runningOne
        ? tr('target.runningOne', '{name} · running').replace('{name}', runningNames[0])
        : runningNames.length > 1
          ? tr('target.runningMany', '{n} targets · running').replace('{n}', String(runningNames.length))
          : tr('target.execChip', 'Remote · {n}').replace('{n}', String(total))
      const title = runningNames.length > 0
        ? runningOne
          ? tr('target.runningOne', '{name} · running').replace('{name}', runningNames[0])
          : tr('target.runningMany', '{n} targets · running').replace('{n}', String(runningNames.length))
        : tr('target.execTitle', 'Remote executions in this session')
      const icon = h('svg', {
        viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('rect', { x: 3, y: 4, width: 18, height: 7, rx: 1.5 }),
        h('rect', { x: 3, y: 13, width: 18, height: 7, rx: 1.5 }),
        h('path', { d: 'M6.5 7.5h.01M6.5 16.5h.01M10 7.5h7M10 16.5h7' }))
      const button = h('button', {
        type: 'button',
        className: 'dsh-ssh-workbench-target-pill',
        title,
        'aria-label': title,
        'aria-haspopup': 'dialog',
        'aria-expanded': open ? 'true' : 'false',
        onClick: togglePanel,
      },
        icon,
        h('span', { className: 'dsh-ssh-workbench-target-label' }, label))

      const rowByName = new Map(rows.map((bucket) => [bucket.name, bucket]))
      const detailNames = [
        ...runningNames,
        ...rows.map((bucket) => bucket.name).filter((name) => !runningNames.includes(name)),
      ]
      const details = []
      for (const name of detailNames) {
        const bucket = rowByName.get(name)
        const active = runningNames.includes(name)
        const parts = []
        if (active) parts.push(tr('target.runningLabel', 'running'))
        if (bucket) parts.push(tr('target.rowCount', '{n} runs').replace('{n}', String(bucket.count)))
        details.push(h('dt', { key: name + ':label' }, name))
        details.push(h('dd', {
          key: name + ':value',
          ...(active ? { className: 'dsh-ssh-workbench-target-row-running' } : {}),
        }, parts.join(' · ')))
      }

      const panel = open && rect
        ? h('div', {
            ref: panelRef,
            className: 'dsh-ssh-workbench-target-popover',
            role: 'dialog',
            'aria-label': tr('target.popTitle', 'Remote executions'),
            'data-sdh-target-dock': '',
            style: { right: rect.right + 'px', bottom: rect.bottom + 'px' },
          },
            h('div', { className: 'dsh-ssh-workbench-target-title' },
              h('span', { className: 'dsh-ssh-workbench-target-title-label' }, icon, tr('target.popTitle', 'Remote executions')),
              h('span', { className: 'dsh-ssh-workbench-target-title-value' }, runningNames.length > 0
                ? tr('target.runningValue', '{n} targets running').replace('{n}', String(runningNames.length))
                : tr('target.popCount', '{n} runs').replace('{n}', String(total)))),
            h('div', { className: 'dsh-ssh-workbench-target-rule', 'aria-hidden': true }),
            h('dl', { className: 'dsh-ssh-workbench-target-details' }, ...details))
        : null
      const mountedPanel = panel && ReactDOM && typeof document !== 'undefined'
        ? ReactDOM.createPortal(panel, document.body)
        : panel
      return h('span', { ref: rootRef, className: 'dsh-ssh-workbench-target-anchor', 'data-sdh-target-dock': '' }, button, mountedPanel)
    }

    /**
     * Insert one native reference chip through the composer's session-scoped
     * event (`slash/input-insert-reference`), the same path a trigger pick uses.
     * The composer bridge owns the draft span; the sessions service exposes the
     * session-scoped ctx whose listener owns the editor insertion.
     */
    function insertComposerReference(sessionId, reference) {
      if (!sessionsService || typeof sessionsService.binding !== 'function') return false
      let binding
      try {
        binding = sessionsService.binding(sessionId)
      } catch {
        return false
      }
      const actx = binding && binding.ctx
      if (!actx || typeof actx.bail !== 'function') return false
      const span = composerBridge && composerBridge.actions ? composerBridge.actions.captureInsertion() : undefined
      if (!span) return false
      try {
        // The composer keeps one session-scoped listener for this event; the
        // trigger pipeline dispatches the very same one for a menu pick.
        return actx.bail(actx, 'slash/input-insert-reference', { reference, span }) === true
      } catch {
        return false
      }
    }

    /** Reference object shared by the @ menu pick and the sidebar "Reference" action. */
    function serverReference(name) {
      return {
        source: 'ssh-workbench',
        ref: `@${name}`,
        label: name,
        clipboardText: `@${name}`,
      }
    }

    /**
     * Prompt spelling of one path, mirroring DSH's `formatFileMention`: a
     * directory keeps a trailing slash, whitespace or quotes switch to the
     * `@"path"` grammar (a quoted directory leaves the quote open so typing can
     * descend). A remote file is server-qualified as `@<server>:<path>` so the
     * model can tell which target owns it; there is no local completion to
     * drive, so a quoted remote directory closes its quote.
     * Returns `undefined` for paths the editor grammar cannot hold.
     */
    function fileMentionText(value, isDir, server) {
      const raw = String(value == null ? '' : value)
      if (!raw) return undefined
      const path = isDir ? `${raw.replace(/[\\/]+$/, '')}/` : raw
      const remoteName = typeof server === 'string' ? server.trim() : ''
      const target = remoteName ? `${remoteName}:${path}` : path
      if (/[\u0000-\u001f\u007f-\u009f"]/u.test(target)) return undefined
      if (!/\s/u.test(target)) return `@${target}`
      return isDir && !remoteName ? `@"${target}` : `@"${target}"`
    }

    /**
     * Reference object for one file-row mention. The chip label carries the
     * remote target (`aly:aether.png`) so the destination is visible before the
     * message is sent; `clipboardText` is what the model actually receives.
     */
    function fileReference(mention, label, isDir, server) {
      const remoteName = typeof server === 'string' ? server.trim() : ''
      return {
        source: 'ssh-workbench',
        ref: mention,
        label: remoteName ? `${remoteName}:${label}` : label,
        appearance: isDir ? 'folder' : 'file',
        clipboardText: mention,
      }
    }

    let panelStyleInjected = false
    /**
     * DSH's official Button primitive when available; the fallback mirrors its
     * md/sm spec (36/28 px height, 14/12 px font, primary fill token) so plugin
     * controls follow the platform design instead of a local look.
     */
    function UiButton(props) {
      const Button = primitives && primitives.Button
      if (Button) return h(Button, props)
      const { variant, size, className, style, children, ...rest } = props
      const small = size === 'sm'
      const base = {
        boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        gap: 4, border: 0, borderRadius: small ? 'var(--dsw-radius-sm)' : 'var(--dsw-radius-md)',
        height: small ? 28 : 36, padding: small ? '0 10px' : '0 14px',
        fontFamily: 'inherit', fontSize: small ? 12 : 14, lineHeight: small ? '18px' : '22px',
        cursor: 'pointer', color: 'var(--dsw-alias-label-primary)', background: 'transparent',
        ...(variant === 'primary'
          ? { background: 'var(--dsw-alias-button-primary-fill)', color: 'var(--dsw-alias-label-primary-foreground)' }
          : {}),
        ...(variant === 'outline' ? { border: '.5px solid var(--dsw-alias-border-l3)' } : {}),
        ...style,
      }
      return h('button', { className, style: base, ...rest }, children)
    }

    function ensurePanelStyle() {
      if (panelStyleInjected || typeof document === 'undefined' || !document.head) return
      panelStyleInjected = true
      const style = document.createElement('style')
      style.setAttribute('data-dsh-ssh-workbench', 'panel')
      style.textContent = [
        '@keyframes dsh-ssh-workbench-spin{to{transform:rotate(360deg)}}',
        '.dsh-ssh-workbench-segmented{box-sizing:border-box;display:inline-flex;align-items:center;gap:2px;align-self:flex-start;height:36px;margin-top:20px;padding:4px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform)}',
        '.dsh-ssh-workbench-segmented button{box-sizing:border-box;height:28px;padding:0 14px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;cursor:pointer;transition:background-color .16s ease,color .16s ease,box-shadow .16s ease}',
        '.dsh-ssh-workbench-segmented button:hover:not(.is-active){color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-segmented button.is-active{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-soft)}',
        '.dsh-ssh-workbench-segmented button:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-card-row{box-sizing:border-box;display:flex;align-items:center;gap:8px;min-width:0;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-lg);background:transparent;transition:background-color .12s ease,border-color .12s ease}',
        '.dsh-ssh-workbench-card-row:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-card-row:active{background:var(--dsw-alias-interactive-bg-active)}',
        '.dsh-ssh-workbench-card-actions{display:inline-flex;align-items:center;gap:4px;flex:none;margin-left:4px}',
        '.dsh-ssh-workbench-iconbtn{color:var(--dsw-alias-label-secondary,inherit);background:transparent;border:0;transition:background-color .12s ease,color .12s ease}',
        '.dsh-ssh-workbench-iconbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-iconbtn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}',
        '.dsh-ssh-workbench-iconbtn:disabled{cursor:default;opacity:.4}',
        '.dsh-ssh-workbench-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;line-height:18px;white-space:nowrap;cursor:pointer;transition:background-color .12s ease,color .12s ease,opacity .12s ease}',
        '.dsh-ssh-workbench-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-button:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}',
        '.dsh-ssh-workbench-button:disabled{cursor:default;opacity:.4}',
        '.dsh-ssh-workbench-button:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
        '.dsh-ssh-workbench-button-ghost{color:var(--dsw-alias-label-secondary)}',
        '.dsh-ssh-workbench-button-ghost:hover:not(:disabled){color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-button-danger{border:0;background:transparent;color:var(--dsw-alias-state-error-primary)}',
        '.dsh-ssh-workbench-button-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger)}',
        '.dsh-ssh-workbench-switch{box-sizing:border-box;position:relative;flex:none;width:36px;height:20px;padding:2px;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer;transition:background-color .12s ease}',
        '.dsh-ssh-workbench-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}',
        '.dsh-ssh-workbench-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform .12s ease}',
        '.dsh-ssh-workbench-switch[aria-checked="false"] .dsh-ssh-workbench-switch-thumb{background:var(--dsw-alias-switch-thumb)}',
        '.dsh-ssh-workbench-switch[aria-checked="true"] .dsh-ssh-workbench-switch-thumb{transform:translateX(16px)}',
        '.dsh-ssh-workbench-switch:disabled{cursor:default;opacity:.5}',
        '.dsh-ssh-workbench-switch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
        '.dsh-ssh-workbench-spinner{display:inline-block;box-sizing:border-box;flex:none;border-radius:50%;corner-shape:round;border:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));border-top-color:currentColor;animation:dsh-ssh-workbench-spin .8s linear infinite}',
        '.dsh-ssh-workbench-progress-fill{height:100%;width:100%;transform-origin:left center;background:var(--dsw-alias-state-business-primary);transition:transform .12s linear}',
        '.dsh-ssh-workbench-files-row{box-sizing:border-box;width:100%;min-width:0;color:inherit;font:inherit;text-align:left;border-radius:var(--dsw-radius-md);cursor:pointer;background:0 0;border:0;align-items:center;gap:6px;padding:5px 10px;display:flex}',
        '.dsh-ssh-workbench-files-row:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-files-row:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
        '.dsh-ssh-workbench-files-grid{box-sizing:border-box;display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));align-content:start;gap:6px;padding:10px 10px 14px 8px}',
        '.dsh-ssh-workbench-files-tile{box-sizing:border-box;position:relative;display:flex;flex-direction:column;align-items:center;min-width:0;padding:14px 8px 10px;border:.5px solid transparent;border-radius:var(--dsw-radius-lg);background:0 0;color:inherit;font:inherit;text-align:center;cursor:pointer}',
        '.dsh-ssh-workbench-files-tile:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-files-tile:active{background:var(--dsw-alias-interactive-bg-active)}',
        '.dsh-ssh-workbench-files-tile:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
        '.dsh-ssh-workbench-files-tile-icon{display:flex;align-items:center;justify-content:center;width:100%;height:36px;color:var(--dsw-alias-label-tertiary)}',
        '.dsh-ssh-workbench-files-tile-icon>svg,.dsh-ssh-workbench-files-tile-icon>img{width:32px;height:32px}',
        '.dsh-ssh-workbench-files-tile-icon>img.dsh-ssh-workbench-files-tile-thumb{width:100%;height:56px;object-fit:cover;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform)}',
        '.dsh-ssh-workbench-files-tile-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;width:100%;min-width:0;overflow:hidden;word-break:break-word;font-size:12px;line-height:16px;color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-files-tile .dsh-ssh-workbench-row-actions{position:absolute;top:2px;right:2px;margin-right:0}',
        '.dsh-ssh-workbench-files-note{color:var(--dsw-alias-label-tertiary);margin:0;padding:3px 10px;font-size:12px}',
        '.dsh-ssh-workbench-files-crumb:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-files-crumb:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
        '.dsh-ssh-workbench-row-actions{display:inline-flex;align-items:center;flex:none;opacity:0;transition:opacity .12s ease;margin-right:2px}',
        '.dsh-ssh-workbench-files-row:hover .dsh-ssh-workbench-row-actions,.dsh-ssh-workbench-files-row:focus-within .dsh-ssh-workbench-row-actions,.dsh-ssh-workbench-files-tile:hover .dsh-ssh-workbench-row-actions,.dsh-ssh-workbench-files-tile:focus-within .dsh-ssh-workbench-row-actions{opacity:1}',
        '.dsh-ssh-workbench-row-more,.dsh-ssh-workbench-row-mention{box-sizing:border-box;width:24px;height:24px;border:0;background:0 0;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:5px;flex:none}',
        '.dsh-ssh-workbench-row-more:hover,.dsh-ssh-workbench-row-mention:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
        '.dsh-ssh-workbench-row-more:focus-visible,.dsh-ssh-workbench-row-mention:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-guide-card{box-sizing:border-box;position:relative;width:100%;min-height:56px;display:flex;align-items:center;gap:14px;padding:14px 20px;background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xl);color:var(--dsw-alias-label-primary);text-align:left;font:inherit;cursor:pointer;overflow:hidden;transition:background-color .12s ease}',
        '.dsh-ssh-workbench-guide-card:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-guide-main{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;border-radius:inherit;background:0 0;cursor:pointer}',
        '.dsh-ssh-workbench-guide-main:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}',
        '.dsh-ssh-workbench-guide-icon{position:relative;width:26px;height:26px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);flex:none;pointer-events:none}',
        '.dsh-ssh-workbench-guide-text{position:relative;display:flex;flex-direction:column;flex:1;gap:3px;min-width:0;pointer-events:none}',
        '.dsh-ssh-workbench-guide-title-row{display:flex;align-items:center;gap:4px;min-width:0}',
        '.dsh-ssh-workbench-guide-title{font-size:14px;line-height:1.4;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.dsh-ssh-workbench-guide-desc{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.dsh-ssh-workbench-files-status{display:flex;flex-direction:column;padding:12px 10px}',
        '.dsh-ssh-workbench-files-status p{color:var(--dsw-alias-label-secondary);font-size:var(--dsh-content-font-size-secondary,13px);margin:0;line-height:1.6}',
        '.dsh-ssh-workbench-files-tool{width:28px;height:28px;color:var(--dsw-alias-label-secondary);border-radius:var(--dsw-radius-sm);cursor:pointer;background:0 0;border:none;flex:none;justify-content:center;align-items:center;padding:6px;line-height:1;display:inline-flex}',
        '.dsh-ssh-workbench-files-tool:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-files-tool:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}',
        '.dsh-ssh-workbench-files-tool:disabled{cursor:default;opacity:.45}',
        '.dsh-ssh-workbench-files-tool:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-files-tool svg{width:15px;height:15px}',
        '.dsh-ssh-workbench-view-switch{box-sizing:border-box;display:inline-flex;align-items:center;flex:none;gap:1px;padding:1px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform)}',
        '.dsh-ssh-workbench-view-switch .dsh-ssh-workbench-files-tool{width:24px;height:24px;padding:4px}',
        '.dsh-ssh-workbench-view-switch .dsh-ssh-workbench-files-tool svg{width:14px;height:14px}',
        '.dsh-ssh-workbench-view-switch .dsh-ssh-workbench-files-tool[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-soft)}',
        '.dsh-ssh-workbench-files-split{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-sm);height:28px;font-family:var(--dsw-font-family);align-items:stretch;display:inline-flex;overflow:hidden;flex:none}',
        '.dsh-ssh-workbench-files-split button{color:var(--dsw-alias-label-primary);white-space:nowrap;cursor:pointer;background:0 0;border:0;justify-content:center;align-items:center;font-size:12px;line-height:18px;display:inline-flex}',
        '.dsh-ssh-workbench-files-split .main{gap:4px;padding:4px 6px}',
        '.dsh-ssh-workbench-files-split .chevron{border-left:.5px solid var(--dsw-alias-border-l4);color:var(--dsw-alias-label-secondary);padding:4px 5px 4px 4px}',
        '.dsh-ssh-workbench-files-split button:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-files-split button:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-files-split svg{width:14px;height:14px}',
        '.dsh-ssh-workbench-files-search{box-sizing:border-box;height:42px;padding:8px 8px 4px;flex:none}',
        '.dsh-ssh-workbench-files-search-field{display:flex;gap:2px;align-items:center;height:100%;padding:0 2px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md)}',
        '.dsh-ssh-workbench-files-search-field:focus-within{border-color:var(--dsw-alias-state-business-primary)}',
        '.dsh-ssh-workbench-files-search-glyph{display:inline-flex;flex:none;width:24px;height:24px;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary);padding:4px}',
        '.dsh-ssh-workbench-files-search-glyph svg{width:14px;height:14px}',
        '.dsh-ssh-workbench-files-search-input{flex:1 1 auto;min-width:0;padding:0 4px;color:var(--dsw-alias-label-primary);background:0 0;border:0;outline:0;font:inherit}',
        '.dsh-ssh-workbench-files-search-clear{display:inline-flex;flex:none;width:24px;height:24px;padding:4px;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary);background:0 0;border:0;border-radius:var(--dsw-radius-sm);cursor:pointer}',
        '.dsh-ssh-workbench-files-search-clear:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-files-search-clear svg{width:14px;height:14px}',
        '.dsh-ssh-workbench-files-search-dir{flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:12px}',
        '.dsh-ssh-workbench-files-search-note{padding:6px 10px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}',
        '.dsh-ssh-workbench-card-row:hover .dsh-ssh-workbench-row-actions,.dsh-ssh-workbench-card-row:focus-within .dsh-ssh-workbench-row-actions{opacity:1}',
        '.dsh-ssh-workbench-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:max(24px,var(--dsh-frame-overlay-top,24px)) 24px}',
        '.dsh-ssh-workbench-mask{position:absolute;inset:var(--dsh-frame-chrome-top,0px) 0 0;background:var(--dsw-alias-bg-mask-1)}',
        '.dsh-ssh-workbench-dialog{position:relative;z-index:1;box-sizing:border-box;display:flex;flex-direction:column;gap:20px;width:min(380px,100%);padding:0 0 24px;overflow:hidden;border:0;border-radius:var(--dsw-radius-panel);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);animation:dsh-ssh-workbench-modal-in var(--ds-transition-duration) var(--ds-ease-in-out)}',
        '@keyframes dsh-ssh-workbench-modal-in{from{opacity:0}}',
        '.dsh-ssh-workbench-dialog-header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:22px 14px 12px 24px}',
        '.dsh-ssh-workbench-dialog-title{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-dialog-close{width:28px;height:28px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}',
        '.dsh-ssh-workbench-dialog-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-dialog-close:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-dialog-close svg{width:15px;height:15px}',
        '.dsh-ssh-workbench-dialog-body{display:flex;flex-direction:column;gap:12px;margin-top:20px;padding:0 24px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}',
        '.dsh-ssh-workbench-dialog-body strong{font-size:14px;font-weight:500;color:var(--dsw-alias-label-primary)}',
        '.dsh-ssh-workbench-dialog-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:0 24px}',
        '.dsh-ssh-workbench-iconbtn svg{width:15px;height:15px}',
        '.dsh-ssh-workbench-files-header{scrollbar-width:none}',
        '.dsh-ssh-workbench-files-header::-webkit-scrollbar{display:none}',
        '.dsh-ssh-workbench-empty{color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px;text-align:center;padding:24px}',
        '.dsh-ssh-workbench-note{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;margin:0}',
        '.dsh-ssh-workbench-error{color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;margin:0}',
        '.dsh-ssh-workbench-wb-strip{box-sizing:border-box;display:flex;align-items:center;gap:8px;height:38px;flex:none;padding:0 6px 0 var(--dsh-dockkit-strip-inline-start,10px);background:var(--dsw-alias-bg-base);border-bottom:.5px solid var(--dsw-alias-border-l3)}',
        // macOS desktop: the global-panel page starts under the hiddenInset window chrome. Match the official page chrome: the strip occupies the 48px window band and left-pads past the traffic lights + leading (reopen/new-session) controls instead of colliding with them.
        '[data-platform=darwin] .dsh-ssh-workbench-wb-strip{height:var(--dsh-frame-top-clearance,48px);min-height:48px;padding-top:2px;padding-inline-start:max(10px,var(--dsh-frame-leading-clearance,0px))}',
        '.dsh-ssh-workbench-wb-scroll{display:flex;align-items:center;gap:4px;flex:1;min-width:0;overflow-x:auto}',
        // Pending-open row: sits after the tabs so the click is acknowledged while
        // the SSH handshake is still running (see WORKBENCH_OPEN_TIMEOUT_MS).
        '.dsh-ssh-workbench-wb-opening{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;flex:none;height:28px;padding:0 10px;border-radius:var(--dsw-radius-sm);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1;color:var(--dsw-alias-label-tertiary);max-width:230px}',
        '.dsh-ssh-workbench-wb-opening-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.dsh-ssh-workbench-wb-tab{position:relative;display:inline-flex;align-items:center;gap:5px;flex:0 1 auto;min-width:80px;max-width:170px;height:28px;padding:0 26px 0 10px;border-radius:var(--dsw-radius-sm);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}',
        '.dsh-ssh-workbench-wb-tab:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-wb-tab.is-active{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-markdown-tag)}',
        '.dsh-ssh-workbench-wb-tab-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.dsh-ssh-workbench-wb-tab .dsh-ssh-workbench-wb-close{position:absolute;top:4px;right:4px;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);opacity:0;pointer-events:none;cursor:pointer}',
        '.dsh-ssh-workbench-wb-tab:hover .dsh-ssh-workbench-wb-close,.dsh-ssh-workbench-wb-tab.is-active .dsh-ssh-workbench-wb-close{opacity:1;pointer-events:auto}',
        '.dsh-ssh-workbench-wb-tab .dsh-ssh-workbench-wb-close:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-wb-add{width:28px;height:28px;flex:none;border-radius:var(--dsw-radius-sm)}',
        '.dsh-ssh-workbench-wb-split{position:relative;flex:none;width:5px;cursor:col-resize}',
        '.dsh-ssh-workbench-wb-split::after{content:"";position:absolute;top:0;bottom:0;left:2px;width:.5px;background:var(--dsw-alias-border-l3)}',
        '.dsh-ssh-workbench-dock-split{position:relative;flex:none;height:6px;cursor:row-resize;background:transparent}',
        '.dsh-ssh-workbench-dock-split::after{content:"";position:absolute;left:0;right:0;top:2.5px;height:.5px;background:var(--dsw-alias-border-l3)}',
        '.dsh-ssh-workbench-dock-split:hover::after{background:var(--dsw-alias-brand-primary)}',
        '.dsh-ssh-workbench-wb-dock .dsh-ssh-workbench-wb-strip{height:38px;min-height:38px;padding-top:0;padding-inline-start:10px}',
        '.dsh-ssh-workbench-wb-dock-close{flex:none;margin-left:2px}',
        '.dsh-ssh-workbench-wb-files-toggle{flex:none;margin-left:2px}',
        '.dsh-ssh-workbench-wb-term-note{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);pointer-events:none}',
        '.dsh-ssh-workbench-wb-term-error{color:var(--dsw-alias-state-error-primary)}',
        '.dsh-ssh-workbench-target-anchor{min-width:0;display:inline-flex;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}',
        '.dsh-ssh-workbench-target-pill{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:1px 8px;border:0;border-radius:var(--dsw-radius-sm);background:0 0;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;cursor:pointer}',
        '.dsh-ssh-workbench-target-pill svg{flex:none;width:14px;height:14px}',
        '@media (hover:hover){.dsh-ssh-workbench-target-pill:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}',
        '.dsh-ssh-workbench-target-pill:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '.dsh-ssh-workbench-target-label{min-width:0;overflow:hidden;text-overflow:ellipsis}',
        '.dsh-ssh-workbench-target-popover{position:fixed;z-index:1100;box-sizing:border-box;width:max-content;min-width:min(300px,calc(100vw - 24px),var(--dsh-anchored-max-width,100vw));max-width:min(440px,calc(100vw - 24px),var(--dsh-anchored-max-width,100vw));max-height:var(--dsh-anchored-max-height,70vh);overflow:hidden auto;padding:16px;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu,var(--dsw-menu-surface-fill));backdrop-filter:var(--dsw-menu-backdrop-filter);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);cursor:default;font-size:12px;line-height:18px;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',
        '.dsh-ssh-workbench-target-title{display:flex;justify-content:space-between;gap:16px;margin-bottom:8px;color:var(--dsw-alias-label-primary);font-weight:500}',
        '.dsh-ssh-workbench-target-title-label{display:inline-flex;align-items:center;gap:6px;min-width:0}',
        '.dsh-ssh-workbench-target-title-label svg{flex:none;width:14px;height:14px}',
        '.dsh-ssh-workbench-target-title-value{font-variant-numeric:tabular-nums}',
        '.dsh-ssh-workbench-target-rule{border-top:.5px solid var(--dsw-alias-border-l2);margin-bottom:10px}',
        '.dsh-ssh-workbench-target-details{display:grid;grid-template-columns:minmax(76px,auto) minmax(0,1fr);gap:6px 16px;margin:0;color:var(--dsw-alias-label-tertiary)}',
        '.dsh-ssh-workbench-target-details dt,.dsh-ssh-workbench-target-details dd{min-width:0;margin:0}',
        '.dsh-ssh-workbench-target-details dt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.dsh-ssh-workbench-target-details dd{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;text-align:right}',
        '.dsh-ssh-workbench-target-details dd.dsh-ssh-workbench-target-row-running{color:var(--dsw-alias-label-primary);font-weight:500}',
                '.dsh-ssh-workbench-input{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;padding:0 12px;min-width:0}',
        '.dsh-ssh-workbench-input:focus-visible{outline:none;border-color:var(--dsw-alias-state-business-primary)}',
        '.dsh-ssh-workbench-input-compact{height:28px;padding:0 8px;border-radius:var(--dsw-radius-sm);border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:18px}',
        '.dsh-ssh-workbench-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;cursor:pointer}',
        '.dsh-ssh-workbench-select-trigger svg{flex:none;color:var(--dsw-alias-label-secondary)}',
        '.dsh-ssh-workbench-select-trigger:disabled{cursor:default;opacity:.5}',
        '.dsh-ssh-workbench-select-menu{position:fixed;z-index:100;display:flex;flex-direction:column;gap:2px;width:max-content;max-width:360px;max-height:240px;overflow:auto;padding:4px;border-radius:var(--dsw-radius-lg);background:var(--dsw-menu-surface-fill);backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',
        '.dsh-ssh-workbench-select-item{display:flex;align-items:center;gap:6px;min-height:34px;padding:6px 8px;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;text-align:left;cursor:pointer}',
        '.dsh-ssh-workbench-select-item:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.dsh-ssh-workbench-select-item.is-selected{background:var(--dsw-alias-bg-module-platform)}',
        '.dsh-ssh-workbench-select-item:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-1px}',
        '@media (prefers-reduced-motion:reduce){.dsh-ssh-workbench-card-row,.dsh-ssh-workbench-iconbtn,.dsh-ssh-workbench-button,.dsh-ssh-workbench-switch,.dsh-ssh-workbench-switch-thumb,.dsh-ssh-workbench-files-row,.dsh-ssh-workbench-files-tile,.dsh-ssh-workbench-row-actions,.dsh-ssh-workbench-row-more,.dsh-ssh-workbench-row-mention,.dsh-ssh-workbench-guide-card,.dsh-ssh-workbench-files-tool,.dsh-ssh-workbench-files-crumb,.dsh-ssh-workbench-files-split button,.dsh-ssh-workbench-segmented button{transition:none}}',
        '@media (prefers-reduced-motion:reduce){.dsh-ssh-workbench-spinner,.dsh-ssh-workbench-dialog{animation:none}}',
      ].join('\n')
      document.head.appendChild(style)
    }

    function icon(size, children) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        style: { display: 'block', flexShrink: 0 },
      }, ...children)
    }

    const iconSearch = () => icon(14, [h('circle', { cx: 11, cy: 11, r: 7 }), h('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 })])
    const iconPlus = () => icon(14, [h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('line', { x1: 5, y1: 12, x2: 19, y2: 12 })])
    const iconGear = () => icon(14, [
      h('circle', { cx: 12, cy: 12, r: 3 }),
      h('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }),
    ])
    const iconPlug = () => icon(14, [h('path', { d: 'M13 2 3 14h7l-1 8 10-12h-7l1-8z' })])
    const iconClose = () => icon(14, [h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }), h('line', { x1: 18, y1: 6, x2: 6, y2: 18 })])
    const iconChevronDown = () => icon(12, [h('polyline', { points: '6 9 12 15 18 9' })])
    const iconEye = (off) => icon(13, off
      ? [h('path', { d: 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19' }), h('path', { d: 'M6.61 6.61A13.5 13.5 0 0 0 2 12s3 8 10 8a9.74 9.74 0 0 0 5.39-1.61' }), h('line', { x1: 2, y1: 2, x2: 22, y2: 22 })]
      : [h('path', { d: 'M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z' }), h('circle', { cx: 12, cy: 12, r: 3 })])
    /** Compact host-key trust status: a shield tick or a shield alert. */
    const iconTrust = (known) => icon(14, known
      ? [
          h('path', { d: 'M12 3 5 6v5c0 4.4 2.9 8.3 7 9.8 4.1-1.5 7-5.4 7-9.8V6l-7-3z' }),
          h('polyline', { points: '8.5 12.2 11 14.7 15.5 10' }),
        ]
      : [
          h('path', { d: 'M12 3 5 6v5c0 4.4 2.9 8.3 7 9.8 4.1-1.5 7-5.4 7-9.8V6l-7-3z' }),
          h('line', { x1: 12, y1: 8.5, x2: 12, y2: 13.5 }),
          h('line', { x1: 12, y1: 16.5, x2: 12.01, y2: 16.5 }),
        ])
    const iconMoveUp = () => icon(14, [h('line', { x1: 12, y1: 19, x2: 12, y2: 5 }), h('polyline', { points: '5 12 12 5 19 12' })])
    const iconMoveDown = () => icon(14, [h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('polyline', { points: '5 12 12 19 19 12' })])
    const spinner = (size) => h('span', {
      className: 'dsh-ssh-workbench-spinner',
      'aria-hidden': 'true',
      style: { width: size, height: size },
    })

    /** Official Modal pattern (overlays.md §5.1): mask + 28px panel + Escape/focus restore. */
    function Modal(props) {
      const open = props.open === true
      const name = props.name ?? 'dialog'
      useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const active = document.activeElement
        const scope = document.querySelector('[data-sdh-modal="' + name + '"]')
        const focusable = scope
          ? scope.querySelector('input:not([type="hidden"]), select, textarea, button:not(:disabled)')
          : null
        if (focusable && typeof focusable.focus === 'function') {
          try { focusable.focus() } catch { /* best effort */ }
        }
        const onKeyDown = (event) => {
          if (event.key === 'Tab' && scope) {
            const nodes = Array.prototype.slice.call(scope.querySelectorAll('button:not(:disabled), input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'))
            if (nodes.length > 0) {
              const firstNode = nodes[0]
              const lastNode = nodes[nodes.length - 1]
              if (!event.shiftKey && document.activeElement === lastNode) {
                event.preventDefault()
                firstNode.focus()
              } else if (event.shiftKey && document.activeElement === firstNode) {
                event.preventDefault()
                lastNode.focus()
              }
            }
            return
          }
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          if (typeof props.onClose === 'function') props.onClose()
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          if (active && typeof active.focus === 'function') {
            try { active.focus() } catch { /* best effort */ }
          }
        }
      }, [open, name])
      if (!open) return null
      const dismiss = () => {
        if (typeof props.onClose === 'function') props.onClose()
      }
      return h('div', { className: 'dsh-ssh-workbench-overlay', 'data-sdh-modal': name },
        h('div', { className: 'dsh-ssh-workbench-mask', onClick: dismiss }),
        h('div', {
          className: 'dsh-ssh-workbench-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': typeof props.title === 'string' ? props.title : undefined,
          style: props.width ? { width: 'min(' + props.width + 'px, 100%)' } : undefined,
        },
          h('div', { className: 'dsh-ssh-workbench-dialog-header' },
            h('h2', { className: 'dsh-ssh-workbench-dialog-title' }, props.title),
            h('button', {
              type: 'button',
              className: 'dsh-ssh-workbench-dialog-close',
              'aria-label': props.closeLabel ?? 'Close',
              onClick: dismiss,
            }, iconClose()),
          ),
          h('div', { className: 'dsh-ssh-workbench-dialog-body' }, props.children),
          props.footer ? h('div', { className: 'dsh-ssh-workbench-dialog-footer' }, props.footer) : null,
        ),
      )
    }

    /** DSH-styled select: no native <select>, opens the shared menu material. */
    function Select(props) {
      const [open, setOpen] = useState(false)
      const [rect, setRect] = useState(null)
      const options = Array.isArray(props.options) ? props.options : []
      const selected = options.find((option) => option.value === props.value)
      useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined
        const onPointerDown = (event) => {
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('[data-sdh-select]')) return
          setOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown, true)
        return () => document.removeEventListener('mousedown', onPointerDown, true)
      }, [open])
      const toggle = (event) => {
        if (props.disabled === true) return
        if (open) {
          setOpen(false)
          return
        }
        const bounds = event.currentTarget.getBoundingClientRect()
        setRect({ top: bounds.bottom + 4, left: bounds.left, width: bounds.width })
        setOpen(true)
      }
      return h('div', { 'data-sdh-select': '', style: { position: 'relative', width: '100%', minWidth: 0 } },
        h('button', {
          type: 'button',
          className: (props.className ? props.className + ' ' : '') + 'dsh-ssh-workbench-select-trigger',
          style: props.style,
          disabled: props.disabled === true,
          'aria-label': props.ariaLabel,
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          onClick: toggle,
          onKeyDown: (event) => { if (event.key === 'Escape') setOpen(false) },
        },
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, selected ? selected.label : (props.placeholder ?? '')),
          iconChevronDown(),
        ),
        open && rect
          ? h('div', {
              className: 'dsh-ssh-workbench-select-menu',
              role: 'listbox',
              style: { top: rect.top, left: rect.left, minWidth: Math.max(rect.width, 144) },
              onKeyDown: (event) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } },
            },
              options.map((option) => h('button', {
                key: String(option.value),
                type: 'button',
                role: 'option',
                'aria-selected': option.value === props.value ? 'true' : 'false',
                className: 'dsh-ssh-workbench-select-item' + (option.value === props.value ? ' is-selected' : ''),
                onClick: () => {
                  setOpen(false)
                  if (typeof props.onChange === 'function') props.onChange(option.value)
                },
              }, option.label)),
            )
          : null,
      )
    }

    const panelUi = {
      // DSH sidebar tool button: 28x28, radius sm, 15px icon, ghost hover.
      iconButton: {
        width: 28,
        height: 28,
        border: 'none',
        padding: 0,
        borderRadius: 'var(--dsw-radius-sm, 8px)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        cursor: 'pointer',
      },
      // Button chrome and states live in the .dsh-ssh-workbench-button variants;
      // these objects only keep the per-call layout overrides.
      ghostButton: { flexShrink: 0 },
      fieldLabel: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, inherit)', lineHeight: '18px' },
      card: {
        border: '0.5px solid var(--dsw-alias-border-l3, #e3e3e3)',
        borderRadius: 'var(--dsw-radius-lg)',
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        backgroundColor: 'color-mix(in srgb, var(--dsw-alias-label-primary, #000) 2%, transparent)',
      },
      chip: {
        boxSizing: 'border-box',
        display: 'inline-flex',
        alignItems: 'center',
        height: 18,
        padding: '0 7px',
        borderRadius: 'var(--dsw-radius-sm)',
        background: 'var(--dsw-alias-bg-module-platform)',
        color: 'var(--dsw-alias-label-secondary, inherit)',
        fontSize: 10,
        lineHeight: 1,
        maxWidth: 130,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      dangerButton: { flexShrink: 0 },
      primaryButton: { flexShrink: 0 },
    }

    function ServersManager(props) {
      const t = props.t ?? ((key) => key)
      const isSettings = props.mode === 'settings'
      ensurePanelStyle()
      // The settings section is user-driven (no polling); the sidebar polls.
      const { servers, knownHosts, loading, error, reload, categories, tabs: categoryTabOrder } = useServers(isSettings || props.repairTarget ? 0 : 5000)
      const known = new Set((knownHosts ?? []).map((entry) => entry.address))
      // address → bare sha256 hex; used to distinguish "first use" from "key changed".
      const knownPrints = new Map((knownHosts ?? []).map((entry) => [
        entry.address,
        String(entry.fingerprint ?? '').replace(/^sha256:/i, '').toLowerCase(),
      ]))
      const fingerprintOf = (value) => String(value ?? '').replace(/^sha256:/i, '').toLowerCase()
      const [query, setQuery] = useState('')
      const [formOpen, setFormOpen] = useState(false)
      const [busy, setBusy] = useState('')
      const [refreshing, setRefreshing] = useState(false)
      const [tests, setTests] = useState({})
      const [filesResourceId, setFilesResourceId] = useState('')
      const [trusting, setTrusting] = useState(null)
      const [notice, setNotice] = useState('')
      const [actionError, setActionError] = useState('')
      // Transient app-level notice for connection-test failures. DSH renders
      // this through its own Toast primitive so it follows the shell's
      // placement, timing and theme instead of a plugin-local banner.
      const [toast, setToast] = useState(null)
      const toastSeq = useRef(0)
      const showToast = useCallback((text) => {
        toastSeq.current += 1
        setToast({ seq: toastSeq.current, text })
      }, [])
      const dismissToast = useCallback((seq) => {
        setToast((current) => (current && current.seq === seq ? null : current))
      }, [])
      const [form, setForm] = useState({
        name: '',
        host: '',
        port: '22',
        username: '',
        defaultShell: '/bin/bash',
        authType: 'password',
        password: '',
        keyPath: '',
        description: '',
        group: '',
        enabled: true,
      })
      // Password inputs start hidden every time a form is opened; showing one
      // requires an explicit eye-button click (and is reset on every edit).
      const [showPassword, setShowPassword] = useState(false)
      const [saving, setSaving] = useState(false)
      const [formError, setFormError] = useState('')
      /** null = creating; a server row = editing that server (settings mode). */
      const [editing, setEditing] = useState(null)
      /** Latest password-read request; stale answers from a closed form are dropped. */
      const passwordRequestSeq = useRef(0)
      // Revealed credentials are read-only and never enter the save payload.
      const [revealedPassword, setRevealedPassword] = useState(null)
      const [readingPassword, setReadingPassword] = useState(false)
      const [replacingPassword, setReplacingPassword] = useState(false)
      const hasSavedPassword = editing?.authType === 'password' && editing.credentialConfigured !== false
      useEffect(() => () => { passwordRequestSeq.current += 1 }, [])
      const [deleteTarget, setDeleteTarget] = useState(null)
      // Selected category tab key: 'all', 'none' (uncategorized), or 'group:<name>'.
      const [groupFilter, setGroupFilter] = useState('all')
      // Category manager dialog state. Categories live in their own ordered
      // list on the Host; this dialog is their single management surface.
      const [categoryManagerOpen, setCategoryManagerOpen] = useState(false)
      const [categoryDraft, setCategoryDraft] = useState('')
      const [categoryBusy, setCategoryBusy] = useState('')
      const [categoryError, setCategoryError] = useState('')
      const [categoryEditing, setCategoryEditing] = useState(null)
      const [categoryEditValue, setCategoryEditValue] = useState('')
      const [categoryRemoveTarget, setCategoryRemoveTarget] = useState(null)

      const [settingsTab, setSettingsTab] = useState('servers')
      const [activityRows, setActivityRows] = useState([])
      const [activityLoading, setActivityLoading] = useState(false)
      const [activityError, setActivityError] = useState('')
      const [activityQuery, setActivityQuery] = useState('')
      const [activityKind, setActivityKind] = useState('all')
      const [activityVisible, setActivityVisible] = useState(40)
      const [activityClearOpen, setActivityClearOpen] = useState(false)
      const [activityExpanded, setActivityExpanded] = useState([])
      const loadActivity = useCallback(async () => {
        setActivityLoading(true)
        setActivityError('')
        try {
          const body = await api('/activity')
          setActivityRows(Array.isArray(body.entries) ? body.entries : [])
          setActivityVisible(40)
          setActivityExpanded([])
        } catch (cause) {
          // the activity log is optional; failures never block the page
          setActivityError(messageOf(cause))
        } finally {
          setActivityLoading(false)
        }
      }, [])
      const clearActivity = async () => {
        if (activityLoading) return
        setActivityLoading(true)
        setActivityError('')
        try {
          await post('/activity/clear', {})
          setActivityRows([])
          setActivityVisible(40)
          setActivityExpanded([])
          setActivityClearOpen(false)
        } catch (cause) {
          setActivityError(messageOf(cause))
          setActivityClearOpen(false)
        } finally {
          setActivityLoading(false)
        }
      }
      useEffect(() => {
        if (isSettings && settingsTab === 'activity') loadActivity()
      }, [isSettings, settingsTab, loadActivity])

      const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }))
      const blankForm = () => ({ name: '', host: '', port: '22', username: '', defaultShell: '', authType: 'password', password: '', keyPath: '', description: '', group: '', enabled: true })
      const resetPassword = () => {
        passwordRequestSeq.current += 1
        setRevealedPassword(null)
        setReadingPassword(false)
        setReplacingPassword(false)
        setShowPassword(false)
        setField('password', '')
      }
      const closeForm = () => {
        resetPassword()
        setFormOpen(false)
        setEditing(null)
        setForm(blankForm())
        setFormError('')
      }
      const openNew = () => {
        resetPassword()
        setEditing(null)
        setForm(blankForm())
        setFormError('')
        setFormOpen(true)
      }
      const openEdit = (server) => {
        resetPassword()
        const authType = server.authType ?? server.authRef?.type
        setEditing({ ...server, authType })
        setForm({
          name: server.name,
          host: server.host,
          port: String(server.port),
          username: server.username,
          defaultShell: server.defaultShell || '',
          authType: authType === 'sshKey' ? 'sshKey' : 'password',
          password: '',
          keyPath: server.keyPath || server.authRef?.path || '',
          description: server.description || '',
          group: server.group || '',
          enabled: server.enabled !== false,
        })
        setFormError('')
        setFormOpen(true)
      }
      const revealSavedPassword = async () => {
        if (!hasSavedPassword || replacingPassword || readingPassword || saving) return
        if (revealedPassword !== null) { resetPassword(); return }
        const requestSeq = ++passwordRequestSeq.current
        setReadingPassword(true)
        setFormError('')
        try {
          const body = await post('/server/credential/reveal', { ref: editing.id })
          if (passwordRequestSeq.current !== requestSeq) return
          if (typeof body.password === 'string' && body.password) setRevealedPassword(body.password)
          else setFormError(t('settings.passwordMissing'))
        } catch (cause) {
          if (passwordRequestSeq.current === requestSeq) setFormError(t('settings.passwordLoadFailed', { msg: messageOf(cause) }))
        } finally {
          if (passwordRequestSeq.current === requestSeq) setReadingPassword(false)
        }
      }

      const refresh = async () => {
        setRefreshing(true)
        try {
          await reload()
          await refreshServerCache()
        } finally {
          setRefreshing(false)
        }
      }

      const testServer = async (server) => {
        setBusy(`test:${server.name}`)
        setActionError('')
        try {
          const body = await post('/server/test', { ref: server.id || server.name })
          const result = body.result ?? {}
          setTests((current) => ({ ...current, [server.name]: result }))
          if (!result.ok) {
            // A failed probe is the moment the user needs an answer: surface it
            // through the shell Toast as well as the row result, so a compact
            // panel cannot silently swallow the error.
            showToast(t('panel.testFailed', { msg: result.message || result.errorCode || 'failed' }))
          }
          // A successful test persists probed facts (dialect/hostname/kernel)
          // on the server record; reload so the card shows the real system
          // instead of the stale record hint.
          if (result.ok) {
            try {
              await reload()
            } catch {
              // the test result is still useful even if the reload fails
            }
          }
          const address = `${server.host}:${server.port}`
          const incoming = fingerprintOf(result.fingerprint)
          const stored = knownPrints.get(address) ?? (known.has(address) ? '' : null)
          if (incoming && stored !== null && incoming !== stored) {
            // Known address whose key changed: never overwrite silently — show
            // the old and new fingerprints and let the user update the trust.
            setTrusting({ server, fingerprint: result.fingerprint, previous: stored, changed: true })
          } else if (incoming && stored === null) {
            setTrusting({ server, fingerprint: result.fingerprint, changed: false })
          }
        } catch (cause) {
          setTests((current) => ({ ...current, [server.name]: { ok: false, message: messageOf(cause) } }))
          showToast(t('panel.testFailed', { msg: messageOf(cause) }))
        } finally {
          setBusy('')
        }
      }

      const trustFingerprint = async () => {
        if (!trusting) return
        setBusy('trust')
        setActionError('')
        try {
          await post('/server/trust', { ref: trusting.server.id || trusting.server.name, fingerprint: trusting.fingerprint })
          await refresh()
          setTrusting(null)
        } catch (cause) {
          setActionError(messageOf(cause))
        } finally {
          setBusy('')
        }
      }

      const deleteServer = (server) => {
        setActionError('')
        setDeleteTarget(server)
      }

      const confirmDeleteServer = async () => {
        const server = deleteTarget
        if (!server) return
        setBusy('delete:' + server.name)
        setActionError('')
        try {
          await post('/server/remove', { ref: server.id || server.name })
          setNotice(t('settings.deleted'))
          if (editing && (editing.id === server.id || editing.name === server.name)) {
            closeForm()
          }
          await refresh()
        } catch (cause) {
          setActionError(messageOf(cause))
        } finally {
          setBusy('')
          setDeleteTarget(null)
        }
      }

      const quote = (server) => {
        const bridge = composerBridge
        if (!bridge || !bridge.actions) {
          setNotice(t('panel.quoteNeedSession'))
          return
        }
        try {
          // Prefer the native reference chip (same node the @ menu inserts);
          // fall back to plain '@name ' text when the scoped event is unavailable.
          const sessionId = bridge.sessionId || activeConversationSessionId()
          if (sessionId && insertComposerReference(sessionId, serverReference(server.name))) {
            setNotice(t('panel.quoted', { name: server.name }))
          } else {
            const span = bridge.actions.captureInsertion()
            if (bridge.actions.insertText(`@${server.name} `, span)) setNotice(t('panel.quoted', { name: server.name }))
            else setNotice(t('panel.quoteFailed'))
          }
        } catch {
          setNotice(t('panel.quoteFailed'))
        }
        setTimeout(() => setNotice(''), 2600)
      }

      const openSettingsPage = () => {
        if (typeof document === 'undefined') return
        const visible = (el) => el.getClientRects().length > 0
        const dialog = () => Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).find(visible) || null
        const textOf = (el) => (el.innerText || el.textContent || '').trim()
        // The settings shell portals the dialog next to #root while the page
        // behind it is still in the DOM. Scan only inside the dialog: the old
        // document-wide search could press a background "远程工作台" label and
        // leave the dialog on its previous section.
        const pickSection = (attempt = 0) => {
          const dlg = dialog()
          if (!dlg) { if (attempt < 10) setTimeout(() => pickSection(attempt + 1), 150); return }
          const item = Array.from(dlg.querySelectorAll('button, [role="tab"], [role="menuitem"], a'))
            .find((el) => /^(远程工作台|SSH Workbench)$/i.test(textOf(el)))
          if (item) { item.click(); return }
          if (attempt < 12) setTimeout(() => pickSection(attempt + 1), 150)
        }
        const waitForDialog = (attempt = 0) => {
          if (dialog()) { pickSection(0); return }
          if (attempt < 16) setTimeout(() => waitForDialog(attempt + 1), 200)
        }
        const openSettingsMenuItem = (attempt = 0) => {
          if (dialog()) { pickSection(0); return }
          const item = Array.from(document.querySelectorAll('[role="menuitem"]'))
            .find((el) => /^(设置|Settings)(\s|$)/.test(textOf(el)))
          if (item) { item.click(); waitForDialog(0); return }
          if (attempt < 12) setTimeout(() => openSettingsMenuItem(attempt + 1), 150)
        }
        if (dialog()) { pickSection(0); return }
        const direct = Array.from(document.querySelectorAll('button[aria-label="设置"], button[aria-label="Settings"]')).find(visible)
        if (direct) { direct.click(); waitForDialog(0); return }
        // DSH's account launcher owns the sidebar trigger; open its menu, then
        // the "设置" item. Defer so this click cannot bubble to the menu closer.
        const launcher = Array.from(document.querySelectorAll('button[aria-label="账号菜单"], button[aria-label="Account menu"], [data-slot="settings.launcher"] button')).find(visible)
        if (!launcher) return
        if (Array.from(document.querySelectorAll('[role="menuitem"]')).some((el) => /^(设置|Settings)(\s|$)/.test(textOf(el)))) {
          openSettingsMenuItem(0)
          return
        }
        setTimeout(() => { launcher.click(); setTimeout(() => openSettingsMenuItem(0), 120) }, 0)
      }

      const saveForm = async () => {
        const port = Number.parseInt(form.port, 10)
        if (!form.name.trim() || !form.host.trim() || !form.username.trim()) { setFormError(t('panel.requiredFields')); return }
        if (!Number.isInteger(port) || port <= 0 || port > 65535) { setFormError(t('panel.portInvalid')); return }
        const passwordRequired = form.authType === 'password' && (!hasSavedPassword || replacingPassword)
        if (passwordRequired && !form.password) { setFormError(t('panel.passwordRequired')); return }
        if (form.authType === 'sshKey' && !form.keyPath.trim()) { setFormError(t('panel.keyRequired')); return }
        setSaving(true)
        setFormError('')
        const authRef = form.authType === 'password' ? { type: 'password' } : { type: 'sshKey', path: form.keyPath.trim() }
        try {
          if (editing) {
            await post('/server/update', {
              ref: editing.id || editing.name,
              patch: {
                name: form.name.trim(),
                host: form.host.trim(),
                port,
                username: form.username.trim(),
                defaultShell: form.defaultShell.trim(),
                description: form.description.trim(),
                group: form.group.trim(),
                enabled: form.enabled,
                authRef,
              },
            })
            if (passwordRequired) {
              await post('/server/credential', { ref: editing.id || editing.name, password: form.password })
            }
            setNotice(t('panel.saved'))
          } else {
            await post('/server/create', {
              record: {
                name: form.name.trim(),
                host: form.host.trim(),
                port,
                username: form.username.trim(),
                // platform is only a pre-probe hint; normalizeServer defaults it
                // to posix and the real dialect is detected after connecting.
                defaultShell: form.defaultShell.trim(),
                description: form.description.trim(),
                group: form.group.trim(),
                enabled: form.enabled,
                authRef,
              },
            })
            if (form.authType === 'password') await post('/server/credential', { ref: form.name.trim(), password: form.password })
            setNotice(t('panel.saved'))
          }
          closeForm()
          setGroupFilter('all')
          setQuery('')
          await refresh()
        } catch (cause) {
          setFormError(messageOf(cause))
        } finally {
          setSaving(false)
        }
      }

      const groupNameOf = (server) => String(server?.group ?? '').trim()
      const groupKey = (name) => 'group:' + name
      // The stored category order drives the tab order. Server groups absent
      // from the stored list (legacy free text / direct edits) are appended so
      // they remain visible until the user reorders or renames them.
      const groupNames = []
      for (const name of [
        ...(Array.isArray(categories) ? categories : []),
        ...servers.map(groupNameOf),
      ]) {
        if (!name || groupNames.some((entry) => entry.toLowerCase() === name.toLowerCase())) continue
        groupNames.push(name)
      }
      const groupTabs = []
      const seenTabTokens = new Set()
      const addTabToken = (token) => {
        if (typeof token !== 'string' || seenTabTokens.has(token)) return
        if (token === CATEGORY_TAB_ALL) {
          seenTabTokens.add(token)
          groupTabs.push({ token, key: 'all', label: t('panel.groupAll'), count: servers.length, special: true })
          return
        }
        if (token === CATEGORY_TAB_NONE) {
          seenTabTokens.add(token)
          groupTabs.push({
            token,
            key: 'none',
            label: t('panel.groupUngrouped'),
            count: servers.filter((server) => !groupNameOf(server)).length,
            special: true,
          })
          return
        }
        if (!token.startsWith('cat:')) return
        const name = token.slice(4)
        if (!groupNames.includes(name)) return
        seenTabTokens.add(token)
        groupTabs.push({
          token,
          key: groupKey(name),
          label: name,
          count: servers.filter((server) => groupNameOf(server) === name).length,
          special: false,
          name,
        })
      }
      // Host order first (it includes all/none wherever the user put them),
      // then any legacy category/fixed tabs missing from an older payload.
      for (const token of Array.isArray(categoryTabOrder) ? categoryTabOrder : []) addTabToken(token)
      for (const name of groupNames) addTabToken(categoryTabToken(name))
      addTabToken(CATEGORY_TAB_ALL)
      addTabToken(CATEGORY_TAB_NONE)
      const activeGroupKey = groupTabs.some((tab) => tab.key === groupFilter) ? groupFilter : 'all'
      const keyword = query.trim().toLowerCase()
      const filteredServers = servers.filter((server) => {
        const groupName = groupNameOf(server)
        const inGroup = activeGroupKey === 'all'
          || (activeGroupKey === 'none' ? !groupName : activeGroupKey === groupKey(groupName))
        if (!inGroup) return false
        if (!keyword) return true
        return [server.name, server.host, server.username, server.description ?? '', server.group ?? '', ...(server.tags ?? [])]
          .some((field) => String(field ?? '').toLowerCase().includes(keyword))
      })
      const categoryUsage = (name) => servers.filter((server) => groupNameOf(server) === name).length

      const addCategory = async () => {
        const name = categoryDraft.trim()
        if (!name || categoryBusy) return
        setCategoryBusy('create')
        setCategoryError('')
        try {
          await post('/categories/create', { name })
          setCategoryDraft('')
          await refresh()
        } catch (cause) {
          setCategoryError(messageOf(cause))
        } finally {
          setCategoryBusy('')
        }
      }

      const beginCategoryRename = (name) => {
        setCategoryError('')
        setCategoryRemoveTarget(null)
        setCategoryEditing(name)
        setCategoryEditValue(name)
      }

      const saveCategoryRename = async () => {
        const from = categoryEditing
        const to = categoryEditValue.trim()
        if (!from || !to || categoryBusy) return
        if (to === from) { setCategoryEditing(null); return }
        setCategoryBusy('rename')
        setCategoryError('')
        try {
          await post('/categories/rename', { from, to })
          setCategoryEditing(null)
          setCategoryEditValue('')
          await refresh()
        } catch (cause) {
          setCategoryError(messageOf(cause))
        } finally {
          setCategoryBusy('')
        }
      }

      const removeCategory = async (name) => {
        if (categoryBusy) return
        setCategoryBusy('remove')
        setCategoryError('')
        try {
          await post('/categories/remove', { name })
          setCategoryRemoveTarget(null)
          setCategoryEditing(null)
          await refresh()
        } catch (cause) {
          setCategoryError(messageOf(cause))
        } finally {
          setCategoryBusy('')
        }
      }

      const moveTab = async (token, direction) => {
        if (categoryBusy) return
        const index = groupTabs.findIndex((tab) => tab.token === token)
        const target = index + direction
        if (index < 0 || target < 0 || target >= groupTabs.length) return
        const next = groupTabs.map((tab) => tab.token)
        next[index] = groupTabs[target].token
        next[target] = token
        setCategoryBusy('order')
        setCategoryError('')
        try {
          await post('/categories/reorder', { tabs: next })
          await refresh()
        } catch (cause) {
          setCategoryError(messageOf(cause))
        } finally {
          setCategoryBusy('')
        }
      }

      /**
       * Move one resource one visible step in the current (possibly filtered)
       * list, while writing the complete new inventory order to the Host. The
       * right sidebar and the settings list both render that same order.
       */
      const moveServer = async (server, direction) => {
        if (busy) return
        const visibleIndex = filteredServers.findIndex((entry) => entry.id === server.id)
        const targetServer = filteredServers[visibleIndex + direction]
        if (visibleIndex < 0 || !targetServer) return
        const next = servers.slice()
        const fromIndex = next.findIndex((entry) => entry.id === server.id)
        if (fromIndex < 0) return
        const [moved] = next.splice(fromIndex, 1)
        const targetIndex = next.findIndex((entry) => entry.id === targetServer.id)
        if (targetIndex < 0) return
        next.splice(direction < 0 ? targetIndex : targetIndex + 1, 0, moved)
        setBusy('order:' + server.id)
        setActionError('')
        try {
          await post('/server/reorder', { order: next.map((entry) => entry.id) })
          await refresh()
        } catch (cause) {
          setActionError(messageOf(cause))
        } finally {
          setBusy('')
        }
      }

      const inputClass = isSettings ? 'dsh-ssh-workbench-input' : 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact'
      const inputBase = isSettings ? { height: 34 } : { height: 28 }
      const fieldLabel = (key) => h('span', { style: panelUi.fieldLabel }, t(key))
      const inputFor = (key, extra = {}) => h('input', {
        className: inputClass,
        style: { ...inputBase, ...(extra.style ?? {}) },
        value: form[key],
        placeholder: t(extra.placeholderKey ?? key),
        type: extra.type,
        autoFocus: extra.autoFocus === true,
        onChange: (event) => setField(key, event.target.value),
      })

      const outerStyle = {
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
        lineHeight: 1.5,
        background: 'transparent',
        ...(isSettings ? { minHeight: '100%' } : { height: '100%', minHeight: 0 }),
      }
      const rowActions = (server, test, output, settingsMode, index = -1) => {
        const actionNodes = [
          h('button', {
            key: 'test',
            className: 'dsh-ssh-workbench-iconbtn',
            style: {
              ...panelUi.iconButton,
              color: test ? (test.ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)') : undefined,
            },
            title: output,
            'aria-label': t('panel.test'),
            disabled: busy === 'test:' + server.name,
            onClick: () => testServer(server),
          }, busy === 'test:' + server.name ? spinner(15) : iconPlug()),
        ]
        if (settingsMode) {
          actionNodes.push(
            h('button', {
              key: 'up',
              className: 'dsh-ssh-workbench-iconbtn',
              style: panelUi.iconButton,
              title: t('settings.moveUp'),
              'aria-label': t('settings.moveUp'),
              disabled: busy !== '' || formOpen || index <= 0,
              onClick: () => { void moveServer(server, -1) },
            }, iconMoveUp()),
            h('button', {
              key: 'down',
              className: 'dsh-ssh-workbench-iconbtn',
              style: panelUi.iconButton,
              title: t('settings.moveDown'),
              'aria-label': t('settings.moveDown'),
              disabled: busy !== '' || formOpen || index < 0 || index >= filteredServers.length - 1,
              onClick: () => { void moveServer(server, 1) },
            }, iconMoveDown()),
            h('button', { key: 'edit', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: panelUi.ghostButton, disabled: busy !== '' || formOpen, onClick: () => openEdit(server) }, t('settings.edit')),
            h('button', { key: 'delete', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-danger', style: panelUi.ghostButton, disabled: formOpen || busy === 'delete:' + server.name, onClick: () => deleteServer(server) }, t('settings.delete')),
          )
        } else {
          actionNodes.push(
            h('button', {
              key: 'quote',
              className: 'dsh-ssh-workbench-iconbtn',
              style: panelUi.iconButton,
              title: t('panel.quote'),
              'aria-label': t('panel.quote'),
              onClick: () => quote(server),
            }, iconAt()),
            h('button', {
              key: 'files',
              type: 'button',
              className: 'dsh-ssh-workbench-iconbtn',
              style: panelUi.iconButton,
              title: t('panel.browseFiles'),
              'aria-label': t('panel.browseFiles'),
              'data-sdh-browse-files': server.id,
              disabled: formOpen || server.enabled === false || !server.id,
              onClick: () => setFilesResourceId(server.id),
            }, iconFolderOpen()),
            h('button', {
              key: 'terminal',
              className: 'dsh-ssh-workbench-iconbtn',
              style: panelUi.iconButton,
              title: t('panel.terminal'),
              'aria-label': t('panel.terminal'),
              disabled: server.enabled === false,
              onClick: () => {
                if (!activeConversationSessionId()) {
                  showToast(t('panel.terminalNeedSession'))
                  return
                }
                openWorkbenchDock(server.name)
              },
            }, iconTerminal()),
          )
        }
        return actionNodes
      }
      const trustPanel = (server) => trusting && trusting.server.id === server.id && trusting.server.host === server.host && trusting.server.port === server.port
        ? h('div', { style: { marginTop: 4, border: '0.5px solid var(--dsw-alias-border-l3)', borderRadius: 'var(--dsw-radius-sm)', padding: 8, display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--dsw-alias-bg-layer-1)' } },
            h('strong', { style: { fontSize: 12, lineHeight: '18px' } }, t(trusting.changed ? 'panel.trustChangedTitle' : 'panel.trustTitle')),
            trusting.changed
              ? h('div', { style: { ...panelUi.fieldLabel, lineHeight: 1.4, wordBreak: 'break-all' } }, t('panel.trustPrevious', { fp: 'sha256:' + String(trusting.previous || '').slice(0, 32) + '…' }))
              : null,
            h('div', { style: { display: 'flex', gap: 4, alignItems: 'baseline', flexWrap: 'wrap' } },
              trusting.changed ? h('span', { style: { ...panelUi.fieldLabel, lineHeight: 1.4 } }, t('panel.trustNewLabel')) : null,
              h('code', { style: { fontSize: 10.5, opacity: 0.8, wordBreak: 'break-all' } }, 'sha256:' + String(trusting.fingerprint).slice(0, 32) + '…'),
            ),
            h('div', { style: { ...panelUi.fieldLabel, lineHeight: 1.4 } }, t(trusting.changed ? 'panel.trustChangedHint' : 'panel.trustHint')),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
              h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: panelUi.ghostButton, onClick: () => setTrusting(null) }, t('panel.cancel')),
              h(UiButton, { variant: 'primary', disabled: busy === 'trust', onClick: trustFingerprint }, busy === 'trust' ? t('panel.trusting') : t(trusting.changed ? 'panel.trustChangedButton' : 'panel.trustButton')),
            ),
          )
        : null
      const subtitle = (server, address) => {
        const suffix = server.description
          ? ' · ' + server.description
          : server.tags && server.tags.length
            ? ' · ' + server.tags.join(', ')
            : ''
        return server.username + '@' + address + suffix
      }
      const platformText = (value) => t(String(value) === 'windows' ? 'settings.platformWindows' : 'settings.platformPosix')
      // Keep the card compact: names longer than ten characters collapse on the
      // card, while the full name stays available in the tooltip and editor.
      const shortServerName = (name) => {
        const chars = Array.from(String(name ?? ''))
        return chars.length > 10 ? chars.slice(0, 10).join('') + '…' : chars.join('')
      }
      const hostnameOf = (server) => String(server?.hostname ?? server?.facts?.hostname ?? '').trim()
      const renderServerCard = (server, address, test, isKnown, output, settingsMode) => h('div', {
        key: server.id,
        className: 'dsh-ssh-workbench-card-row',
        'data-sdh-server-card': server.name,
      },
        h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 } },
          h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minWidth: 0 } },
            h('span', { title: server.name, style: { fontSize: settingsMode ? 14 : 13, lineHeight: '20px', fontWeight: 500, color: 'var(--dsw-alias-label-primary, inherit)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, shortServerName(server.name)),
            hostnameOf(server)
              ? h('span', { style: panelUi.chip, title: hostnameOf(server) }, hostnameOf(server))
              : null,
            server.enabled === false ? h('span', { style: panelUi.chip }, t('settings.disabled')) : null,
            h('span', {
              'data-sdh-trust': isKnown ? 'known' : 'unknown',
              role: 'img',
              title: t(isKnown ? 'settings.known' : 'settings.unknown'),
              'aria-label': t(isKnown ? 'settings.known' : 'settings.unknown'),
              style: {
                display: 'inline-flex',
                alignItems: 'center',
                flexShrink: 0,
                color: isKnown ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-warn-primary)',
              },
            }, iconTrust(isKnown)),
          ),
          h('span', { style: { fontSize: 12, lineHeight: '18px', color: settingsMode ? 'var(--dsw-alias-label-secondary, inherit)' : 'var(--dsw-alias-label-tertiary, inherit)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, subtitle(server, address)),
          trustPanel(server),
          test && !test.ok && trusting?.server.id !== server.id
            ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
                h('span', { className: 'dsh-ssh-workbench-error', role: 'alert', style: { flexBasis: '100%', overflowWrap: 'anywhere' } }, output),
                h(UiButton, { size: 'sm', variant: 'outline', disabled: !!busy, onClick: () => testServer(server) }, t('panel.retry')),
                settingsMode ? null : h(UiButton, { size: 'sm', variant: 'outline', disabled: formOpen || !!busy, onClick: () => openEdit(server) }, t('settings.edit')),
              )
            : null,
        ),
        h('div', { className: 'dsh-ssh-workbench-card-actions' }, rowActions(server, test, output, settingsMode, filteredServers.findIndex((entry) => entry.id === server.id))),
      )
      const rowNodes = filteredServers.map((server, index) => {
        const address = server.host + ':' + server.port
        const test = tests[server.name]
        const isKnown = server.hostKeyKnown === true || known.has(address)
        const output = test
          ? (test.ok ? t('panel.testOk', { n: test.latencyMs ?? 0, platform: platformText(test.platform ?? server.dialect ?? server.platform) }) : t('panel.testFailed', { msg: test.message || test.errorCode || 'failed' }))
          : t('panel.test')
        return renderServerCard(server, address, test, isKnown, output, isSettings)
      })
      const stateNodes = [
        error ? h('div', { key: 'error', className: 'dsh-ssh-workbench-error', role: 'alert' }, t('panel.error', { msg: error })) : null,
        actionError ? h('div', { key: 'action-error', className: 'dsh-ssh-workbench-error', role: 'alert' }, actionError) : null,
        notice ? h('div', { key: 'notice', className: 'dsh-ssh-workbench-note', role: 'status' }, notice) : null,
        loading && servers.length === 0
          ? h('div', { key: 'loading', className: 'dsh-ssh-workbench-empty', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 } }, spinner(14), t('panel.loading'))
          : null,
        !loading && servers.length === 0 ? h('div', { key: 'empty', className: 'dsh-ssh-workbench-empty' }, t('panel.emptyNew')) : null,
        servers.length > 0 && filteredServers.length === 0 ? h('div', { key: 'no-match', className: 'dsh-ssh-workbench-empty' }, t('panel.noMatch', { q: query.trim() })) : null,
      ].filter(Boolean)
      const formFieldStyle = { display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }
      const formRowStyle = (columns) => isSettings
        ? { display: 'grid', gridTemplateColumns: columns, gap: 12, alignItems: 'start' }
        : { display: 'flex', flexDirection: 'column', gap: 10 }
      const passwordInput = h('div', { style: { position: 'relative', flex: '1 1 160px', minWidth: 0 } },
        h('input', {
          className: inputClass,
          style: { ...inputBase, paddingRight: 30, width: '100%' },
          type: showPassword ? 'text' : 'password',
          'aria-label': t('panel.password'),
          autoComplete: 'new-password',
          value: form.password,
          placeholder: t('panel.passwordPlaceholder'),
          onChange: (event) => setField('password', event.target.value),
        }),
        h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-iconbtn',
          style: { ...panelUi.iconButton, position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', padding: 4 },
          title: showPassword ? t('panel.hidePassword') : t('panel.showPassword'),
          'aria-label': showPassword ? t('panel.hidePassword') : t('panel.showPassword'),
          onClick: () => setShowPassword((value) => !value),
        }, iconEye(showPassword)))
      const credentialControl = form.authType === 'password'
        ? (hasSavedPassword && !replacingPassword
          ? h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minHeight: inputBase.height, minWidth: 0 } },
              h('span', { style: { ...panelUi.fieldLabel, flex: '1 1 auto', minWidth: 0 } }, t('settings.passwordSaved')),
              h(UiButton, { variant: 'outline', size: 'sm', disabled: readingPassword || saving, onClick: revealSavedPassword },
                t(readingPassword ? 'panel.loading' : revealedPassword === null ? 'settings.passwordView' : 'settings.passwordHide')),
              h(UiButton, { variant: 'outline', size: 'sm', disabled: saving, onClick: () => { resetPassword(); setReplacingPassword(true); setFormError('') } }, t('settings.passwordReplace')),
            )
          : h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minWidth: 0 } },
              revealedPassword !== null
                ? h('input', {
                    className: inputClass,
                    style: { ...inputBase, flex: '1 1 120px', minWidth: 0 },
                    readOnly: true,
                    'aria-label': t('panel.password'),
                    autoComplete: 'off',
                    value: revealedPassword,
                  })
                : passwordInput,
              replacingPassword ? h(UiButton, { variant: 'outline', size: 'sm', disabled: saving, onClick: () => { resetPassword(); setFormError('') } }, t('settings.passwordKeep')) : null,
            ))
        : h('div', { style: { display: 'flex', alignItems: 'center', minHeight: inputBase.height, minWidth: 0 } },
            inputFor('keyPath', { placeholderKey: 'panel.keyPathPlaceholder' }),
          )
      const formTree = formOpen
        ? h('div', {
            'data-sdh-form-card': '',
            'data-sdh-form-mode': editing ? 'edit-inline' : 'add',
            role: 'form',
            'aria-label': editing ? t('settings.editTitle') : t('settings.addTitle'),
            style: isSettings
              ? { ...panelUi.card, marginTop: editing ? 0 : 16, marginBottom: 0, padding: 16, gap: 12 }
              : { ...panelUi.card, marginTop: 0, marginBottom: 4, padding: 12, gap: 10 },
            onKeyDown: (event) => {
              if (event.key !== 'Escape' || saving || event.defaultPrevented) return
              if (typeof event.target?.closest === 'function' && event.target.closest('[data-sdh-select]')) return
              event.preventDefault()
              closeForm()
            },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } },
              h('strong', { style: isSettings ? styles.sectionTitle : { fontSize: 13, lineHeight: '20px', fontWeight: 500 } }, editing ? t('settings.editTitle') : t('settings.addTitle')),
              editing ? h('span', { style: { ...panelUi.fieldLabel, marginLeft: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '55%' }, title: editing.name }, editing.name) : null,
            ),
            h('div', { style: formRowStyle('minmax(0, 1fr) minmax(0, 1fr)') },
              h('label', { style: formFieldStyle }, fieldLabel('panel.name'), inputFor('name', { placeholderKey: 'panel.namePlaceholder', autoFocus: true })),
              h('label', { style: formFieldStyle }, fieldLabel('panel.host'), inputFor('host', { placeholderKey: 'panel.hostPlaceholder' })),
            ),
            h('div', { style: formRowStyle('minmax(88px, 0.32fr) minmax(0, 1fr) minmax(0, 1fr)') },
              h('label', { style: formFieldStyle }, fieldLabel('panel.port'), inputFor('port', { placeholderKey: 'panel.port' })),
              h('label', { style: formFieldStyle }, fieldLabel('panel.user'), inputFor('username', { placeholderKey: 'panel.userPlaceholder' })),
              h('label', { style: formFieldStyle }, fieldLabel('panel.shell'), inputFor('defaultShell', {})),
            ),
            h('div', { style: formRowStyle('minmax(150px, 0.42fr) minmax(0, 1.58fr)') },
              h('div', { style: formFieldStyle }, fieldLabel('panel.auth'),
                h(Select, {
                  className: inputClass,
                  style: { ...inputBase, paddingRight: 8 },
                  value: form.authType,
                  options: [
                    { value: 'password', label: t('panel.authPassword') },
                    { value: 'sshKey', label: t('panel.authKey') },
                  ],
                  ariaLabel: t('panel.auth'),
                  onChange: (next) => {
                    if (next === form.authType) return
                    resetPassword()
                    setField('authType', next)
                  },
                }),
              ),
              h('div', { style: formFieldStyle }, fieldLabel(form.authType === 'password' ? 'panel.password' : 'panel.keyPath'), credentialControl),
            ),
            h('div', { style: formRowStyle('minmax(0, 1fr) minmax(140px, 0.42fr)') },
              h('label', { style: formFieldStyle }, fieldLabel('panel.description'), inputFor('description', { placeholderKey: 'panel.descriptionPlaceholder' })),
              h('label', { style: formFieldStyle }, fieldLabel('panel.group'),
                h(Select, {
                  className: inputClass,
                  style: { ...inputBase, paddingRight: 8 },
                  value: form.group || '',
                  options: [
                    { value: '', label: t('panel.groupUngrouped') },
                    ...groupNames.map((name) => ({ value: name, label: name })),
                    ...(form.group && !groupNames.includes(form.group) ? [{ value: form.group, label: form.group }] : []),
                  ],
                  ariaLabel: t('panel.group'),
                  onChange: (next) => setField('group', next),
                }),
              ),
            ),
            formError ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, formError) : null,
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: isSettings ? 12 : 8, borderTop: '0.5px solid var(--dsw-alias-border-l2)' } },
              h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: inputBase.height, minWidth: 0, flexWrap: 'wrap' } },
                h('button', {
                  type: 'button',
                  role: 'switch',
                  'aria-checked': form.enabled ? 'true' : 'false',
                  'aria-label': t('panel.enable'),
                  className: 'dsh-ssh-workbench-switch',
                  onClick: () => setField('enabled', !form.enabled),
                }, h('span', { className: 'dsh-ssh-workbench-switch-thumb' })),
                h('span', { style: { ...panelUi.fieldLabel, flex: '1 1 auto', minWidth: 0 } }, t('panel.enable')),
              ),
              h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto' } },
                h(UiButton, { variant: 'outline', disabled: saving, onClick: closeForm }, t('panel.cancel')),
                h(UiButton, { variant: 'primary', disabled: saving, onClick: saveForm }, saving ? t('panel.saving') : t('panel.save')),
              ),
            ),
          )
        : null
      const editingRow = formOpen && editing
        ? servers.find((server) => (editing.id ? server.id === editing.id : server.name === editing.name)) ?? editing
        : null
      const editingInlineVisible = Boolean(editingRow && filteredServers.some((server) => server.id === editingRow.id))
      const rowNodesWithInline = filteredServers.map((server, index) => {
        if (!(formOpen && editingRow && server.id === editingRow.id)) return rowNodes[index]
        // Keep one card at the resource's own position while editing: the
        // expanded form replaces the summary card instead of stacking another
        // bordered panel underneath it.
        return h('div', { key: `inline-edit:${server.id}`, 'data-sdh-inline-edit-row': server.id, style: { display: 'flex', flexDirection: 'column' } }, formTree)
      })
      const formTreeAtTop = editing && formOpen && !editingInlineVisible ? formTree : (editing ? null : formTree)
      const refreshIcon = refreshing ? spinner(12) : icon(12, [h('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66' }), h('polyline', { points: '20 4 20 10 14 10' })])
      const searchIcon = (left) => h('span', { style: { position: 'absolute', left: left, top: '50%', transform: 'translateY(-50%)', display: 'flex', color: 'var(--dsw-alias-label-tertiary)' } }, iconSearch())
      const searchInput = (className, styleExtra) => h('input', {
        className: className,
        'aria-label': t('panel.search'),
        value: query,
        placeholder: t('panel.search'),
        onChange: (event) => setQuery(event.target.value),
        style: styleExtra,
      })
      const toggleForm = () => {
        if (formOpen) {
          closeForm()
        } else {
          openNew()
        }
      }
      // Category tabs appear once at least one resource has a category, so a
      // flat ungrouped inventory keeps the plain list it always had. Every
      // count reflects the whole inventory; the search box narrows further.
      const groupTabsNode = groupNames.length > 0
        ? h('div', {
            className: 'dsh-ssh-workbench-segmented',
            role: 'tablist',
            'aria-label': t('panel.groupFilterLabel'),
            'data-sdh-group-tabs': '',
            style: {
              marginTop: isSettings ? 16 : 0,
              marginBottom: 8,
              maxWidth: '100%',
              overflowX: 'auto',
              overflowY: 'hidden',
              alignSelf: 'flex-start',
              // The sidebar's scroll pane is a height-constrained flex column;
              // without this the tab strip shrinks to a sliver above the list.
              flexShrink: 0,
            },
          }, ...groupTabs.map((tab) => h('button', {
            key: tab.key,
            type: 'button',
            role: 'tab',
            'aria-selected': activeGroupKey === tab.key ? 'true' : 'false',
            'data-sdh-group-tab': tab.key,
            className: activeGroupKey === tab.key ? 'is-active' : undefined,
            onClick: () => setGroupFilter(tab.key),
          },
            h('span', null, tab.label),
            h('span', { style: { marginLeft: 5, fontSize: 11, opacity: 0.65, fontVariantNumeric: 'tabular-nums' } }, String(tab.count)),
          )))
        : null
      const clockPart = (value) => String(value).padStart(2, '0')
      const activityDate = (value) => {
        const date = new Date(value)
        return Number.isNaN(date.getTime()) ? null : date
      }
      const activityTimeText = (value) => {
        const date = activityDate(value)
        return date ? `${clockPart(date.getHours())}:${clockPart(date.getMinutes())}:${clockPart(date.getSeconds())}` : ''
      }
      const activityDayKey = (value) => {
        const date = activityDate(value)
        return date ? `${date.getFullYear()}-${clockPart(date.getMonth() + 1)}-${clockPart(date.getDate())}` : 'unknown'
      }
      const activityDayLabel = (value) => {
        const date = activityDate(value)
        if (!date) return t('overview.activityUnknownDate')
        const dayStart = (item) => new Date(item.getFullYear(), item.getMonth(), item.getDate()).getTime()
        const dayDiff = Math.round((dayStart(new Date()) - dayStart(date)) / 86400000)
        if (dayDiff === 0) return t('overview.activityToday')
        if (dayDiff === 1) return t('overview.activityYesterday')
        return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
      }
      const activityKindGroup = (entry) => {
        // Task entries are a first-class filter in the unified activity view.
        if (entry?.taskId) return 'tasks'
        const kind = String(entry?.kind ?? '')
        if (kind === 'exec') return 'exec'
        if (kind.startsWith('file-')) return 'file'
        return 'resource'
      }
      const activityKindText = (kind) => {
        const key = 'overview.kind.' + kind
        const text = t(key)
        return text === key ? String(kind || 'operation') : text
      }
      const activityOutcomeText = (outcome) => {
        if (outcome === 'success') return t('overview.outcomeSuccess')
        if (outcome === 'ok') return t('overview.outcomeOk')
        if (outcome === 'saved') return t('overview.outcomeSaved')
        if (outcome === 'removed') return t('overview.outcomeRemoved')
        if (outcome === 'trusted') return t('overview.outcomeTrusted')
        return outcome
      }
      const activityOutcomeTone = (outcome) => {
        if (['success', 'ok', 'saved', 'removed', 'trusted'].includes(outcome)) return 'var(--dsw-alias-state-success-primary)'
        if (/fail|timeout|^exit\s+(?:[1-9]\d*)/i.test(outcome)) return 'var(--dsw-alias-state-error-primary)'
        return 'var(--dsw-alias-label-secondary, inherit)'
      }
      const activityDurationText = (value) => {
        if (!Number.isFinite(value) || value < 0) return ''
        if (value < 1000) return `${Math.round(value)} ms`
        if (value < 60000) return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} s`
        return `${Math.floor(value / 60000)}m ${Math.round((value % 60000) / 1000)}s`
      }
      const activityLocalDateTime = (value) => {
        const date = activityDate(value)
        return date
          ? `${date.getFullYear()}-${clockPart(date.getMonth() + 1)}-${clockPart(date.getDate())} ${clockPart(date.getHours())}:${clockPart(date.getMinutes())}:${clockPart(date.getSeconds())}`
          : ''
      }
      const activityTimezoneLabel = (value) => {
        const date = activityDate(value)
        if (!date) return ''
        const offset = -date.getTimezoneOffset()
        const sign = offset >= 0 ? '+' : '-'
        const absolute = Math.abs(offset)
        return `UTC${sign}${clockPart(Math.floor(absolute / 60))}:${clockPart(absolute % 60)}`
      }
      const activityFullText = (entry) => {
        const summary = typeof entry.summary === 'string' ? entry.summary : ''
        if (typeof entry.command === 'string' && entry.command) {
          return (summary.startsWith('[background] ') ? '[background] ' : '') + entry.command
        }
        return summary
      }
      // Collapsed rows stay one line and never embed the full multi-line
      // command; the complete text is rendered only inside the expanded detail.
      const activitySummaryText = (entry) => {
        const raw = typeof entry.summary === 'string' && entry.summary.trim()
          ? entry.summary.trim()
          : (typeof entry.command === 'string' ? entry.command.trim() : '')
        if (!raw) return ''
        const first = raw.split(/\r?\n/, 1)[0].trim()
        return first.length > 120 ? first.slice(0, 120) + '…' : first
      }
      const activityCsvCell = (value) => {
        const raw = String(value ?? '')
        const text = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw
        return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
      }
      // CSV includes every row of the current filter (not only the 40-row
      // page), a UTF-8 BOM for spreadsheet apps, and RFC 4180 quoting. Summary
      // export omits commands, paths, cwd and raw exception text on purpose;
      // detailed export is an explicit second action.
      const activityCsv = (rows, includeDetails = false) => {
        const headers = includeDetails
          ? [
              t('overview.activityCsvTime'), t('overview.activityCsvUtc'), t('overview.activityCsvKind'),
              t('overview.activityCsvKindCode'), t('overview.activityCsvTarget'), t('overview.activityCsvCwd'),
              t('overview.activityCsvSummary'), t('overview.activityCsvOutcome'), t('overview.activityCsvDuration'), t('overview.activityCsvSession'),
            ]
          : [
              t('overview.activityCsvTime'), t('overview.activityCsvUtc'), t('overview.activityCsvKind'),
              t('overview.activityCsvKindCode'), t('overview.activityCsvTarget'), t('overview.activityCsvOutcome'),
              t('overview.activityCsvDuration'), t('overview.activityCsvSession'),
            ]
        const lines = [headers.map(activityCsvCell).join(',')]
        for (const entry of rows) {
          const target = entry.server ?? (Array.isArray(entry.servers) ? entry.servers.join(', ') : '')
          const base = [
            activityLocalDateTime(entry.at),
            entry.at ?? '',
            activityKindText(entry.kind),
            entry.kind ?? '',
            target,
          ]
          const tail = [
            entry.outcome ?? '',
            Number.isFinite(entry.durationMs) ? Math.round(entry.durationMs) : '',
            entry.sessionId ?? '',
          ]
          if (includeDetails) {
            base.push(typeof entry.cwd === 'string' ? entry.cwd : '', activityFullText(entry))
          } else {
            // Keep only the coarse status token in the summary export so raw
            // exception strings or file paths never leak through this path.
            tail[0] = String(entry.outcome ?? '').match(/^(exit -?\d+|failed|success|timeout|cancelled|started|blocked|ok|saved|removed|trusted|unknown)\b/)?.[1] ?? 'unknown'
          }
          lines.push([...base, ...tail].map(activityCsvCell).join(','))
        }
        return '\uFEFF' + lines.join('\r\n') + '\r\n'
      }
      // Counts describe the whole log; the search field narrows within the
      // chosen type. Local time/date is derived here (the API stores UTC ISO).
      const activityGroupCounts = { all: activityRows.length, tasks: 0, file: 0, resource: 0 }
      for (const entry of activityRows) {
        if (entry.taskId) activityGroupCounts.tasks += 1
        const group = activityKindGroup(entry)
        if (group === 'file' || group === 'resource') activityGroupCounts[group] += 1
      }
      const activityKindTabs = [
        { id: 'all', label: t('overview.activityFilterAll'), count: activityGroupCounts.all },
        { id: 'tasks', label: t('overview.activityFilterTasks'), count: activityGroupCounts.tasks },
        { id: 'file', label: t('overview.activityFilterFile'), count: activityGroupCounts.file },
        { id: 'resource', label: t('overview.activityFilterResource'), count: activityGroupCounts.resource },
      ]
      const activityKeyword = activityQuery.trim().toLowerCase()
      const activityFilteredRows = activityRows.filter((entry) => {
        if (activityKind !== 'all' && activityKindGroup(entry) !== activityKind) return false
        if (!activityKeyword) return true
        return [
          entry.server,
          ...(Array.isArray(entry.servers) ? entry.servers : []),
          entry.summary,
          entry.command,
          entry.outcome,
          entry.kind,
          activityKindText(entry.kind),
          activityOutcomeText(String(entry.outcome ?? '')),
        ].some((field) => String(field ?? '').toLowerCase().includes(activityKeyword))
      })
      const activityShownRows = activityFilteredRows.slice(0, activityVisible)
      const activityRemaining = activityFilteredRows.length - activityShownRows.length
      const activityHasDetails = activityFilteredRows.some((entry) =>
        (typeof entry.command === 'string' && entry.command.length > 0) ||
        (typeof entry.summary === 'string' && entry.summary.length > 0) ||
        (typeof entry.cwd === 'string' && entry.cwd.length > 0))
      const activityDayGroups = []
      for (const entry of activityShownRows) {
        const key = activityDayKey(entry.at)
        let group = activityDayGroups.find((item) => item.key === key)
        if (!group) {
          group = { key, label: activityDayLabel(entry.at), entries: [] }
          activityDayGroups.push(group)
        }
        group.entries.push(entry)
      }
      const exportActivityCsv = (includeDetails = false) => {
        if (activityFilteredRows.length === 0) return
        if (includeDetails && !activityHasDetails) return
        const blob = new Blob([activityCsv(activityFilteredRows, includeDetails)], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        const stamp = activityLocalDateTime(new Date().toISOString()).replace(/[-:]/g, '').replace(' ', '-')
        anchor.download = `dsh-ssh-workbench-activity-${includeDetails ? 'details-' : 'summary-'}${stamp}.csv`
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        showToast(t(includeDetails ? 'overview.activityExportedDetails' : 'overview.activityExported', { n: activityFilteredRows.length }))
      }
      const copyActivityDetail = async (value) => {
        try {
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard unavailable')
          await navigator.clipboard.writeText(value)
          showToast(t('overview.activityCopied'))
        } catch {
          showToast(t('overview.activityCopyFailed'))
        }
      }
      const activityDetailItem = (label, value) => value
        ? h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
            h('span', { style: { ...styles.muted, flexShrink: 0, minWidth: 56 } }, label),
            h('span', { style: { minWidth: 0, wordBreak: 'break-word' } }, value),
          )
        : null
      const activityRow = (entry) => {
        const target = entry.server ?? (Array.isArray(entry.servers) ? entry.servers.join(', ') : '')
        const fullText = activityFullText(entry)
        const rowSummary = activitySummaryText(entry)
        const detail = [target, rowSummary].filter(Boolean).join(' · ')
        const rawOutcome = String(entry.outcome ?? '')
        const outcome = activityOutcomeText(rawOutcome)
        const duration = activityDurationText(entry.durationMs)
        const label = [activityTimeText(entry.at), activityKindText(entry.kind), detail, outcome, duration].filter(Boolean).join(' · ')
        const rowIndex = activityRows.indexOf(entry)
        const rowKey = String(rowIndex)
        const expanded = activityExpanded.includes(rowKey)
        const fullTime = activityLocalDateTime(entry.at)
        const session = typeof entry.sessionId === 'string' && entry.sessionId ? entry.sessionId : ''
        const cwd = typeof entry.cwd === 'string' && entry.cwd ? entry.cwd : ''
        return h('div', {
          key: (entry.at ?? '') + '-' + (entry.kind ?? '') + '-' + target + '-' + rowIndex,
          role: 'listitem',
          'data-sdh-activity-row': entry.kind ?? 'operation',
          'data-sdh-activity-expanded': expanded ? 'true' : undefined,
          style: { borderBottom: '0.5px solid var(--dsw-alias-border-l2)' },
        },
          h('button', {
            type: 'button',
            'data-sdh-activity-toggle': '',
            'aria-expanded': expanded ? 'true' : 'false',
            'aria-label': `${label} · ${expanded ? t('overview.activityCollapse') : t('overview.activityExpand')}`,
            title: detail || undefined,
            onClick: () => setActivityExpanded((current) => (
              current.includes(rowKey) ? current.filter((key) => key !== rowKey) : [...current, rowKey]
            )),
            style: {
              display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', border: 0, background: 'transparent',
              color: 'inherit', font: 'inherit', textAlign: 'left', padding: '5px 0', fontSize: 13, lineHeight: '20px', cursor: 'pointer',
            },
          },
            h('span', { style: { ...styles.muted, width: 58, flexShrink: 0, fontVariantNumeric: 'tabular-nums' } }, activityTimeText(entry.at)),
            h('span', { style: { width: 84, flexShrink: 0 } }, activityKindText(entry.kind)),
            h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, detail || '—'),
            h('span', { style: { ...styles.muted, flexShrink: 0, color: activityOutcomeTone(rawOutcome) } }, outcome),
            duration ? h('span', { style: { ...styles.muted, flexShrink: 0, fontSize: 11, fontVariantNumeric: 'tabular-nums' } }, duration) : null,
            h('span', {
              style: { ...styles.muted, width: 12, flexShrink: 0, display: 'inline-flex', justifyContent: 'flex-end', transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 150ms ease' },
              'aria-hidden': 'true',
            }, iconChevronDown()),
          ),
          expanded
            ? h('div', {
                'data-sdh-activity-detail': '',
                style: {
                  margin: '0 0 10px 66px', padding: '10px 12px', border: '0.5px solid var(--dsw-alias-border-l2)', borderRadius: 8,
                  background: 'var(--dsw-alias-bg-layer-1, transparent)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, lineHeight: '18px',
                },
              },
                h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                  h('span', { style: { ...styles.muted, fontSize: 11 } },
                    t(entry.kind === 'exec' && entry.command ? 'overview.activityDetailCommand' : 'overview.activityDetailContent')),
                  fullText
                    ? h('button', {
                        type: 'button',
                        className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost',
                        style: { ...panelUi.ghostButton, padding: '2px 6px', fontSize: 11, lineHeight: '18px' },
                        'data-sdh-activity-copy': '',
                        onClick: () => { void copyActivityDetail(fullText) },
                      }, t('overview.activityCopyCommand'))
                    : null,
                ),
                fullText
                  ? h('pre', {
                      'data-sdh-activity-summary': '',
                      style: {
                        margin: 0, padding: '8px 10px', borderRadius: 8, border: '0.5px solid var(--dsw-alias-border-l2)',
                        background: 'var(--dsw-alias-bg-base)', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: '18px',
                        maxHeight: 220, overflow: 'auto',
                      },
                    }, fullText)
                  : h('div', { 'data-sdh-activity-summary': '', style: { ...styles.muted, fontStyle: 'italic' } }, t('overview.activityDetailUnavailable')),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 } },
                  activityDetailItem(t('overview.activityDetailTime'), [fullTime, activityTimezoneLabel(entry.at)].filter(Boolean).join(' ')),
                  activityDetailItem(t('overview.activityDetailTarget'), target),
                  activityDetailItem(t('overview.activityDetailCwd'), cwd),
                  activityDetailItem(t('overview.activityDetailKind'), [activityKindText(entry.kind), entry.kind ? `(${entry.kind})` : ''].filter(Boolean).join(' ')),
                  activityDetailItem(t('overview.activityDetailOutcome'), [rawOutcome, outcome !== rawOutcome ? outcome : ''].filter(Boolean).join(' · ')),
                  activityDetailItem(t('overview.activityDetailDuration'), Number.isFinite(entry.durationMs) ? `${duration} (${Math.round(entry.durationMs)} ms)` : ''),
                  activityDetailItem(t('overview.activityDetailSession'), session),
                ),
              )
            : null,
        )
      }
      const deleteModal = h(Modal, {
        open: deleteTarget != null,
        name: 'server-delete',
        title: t('settings.delete'),
        closeLabel: t('common.close'),
        width: 440,
        onClose: () => { if (deleteTarget && busy !== 'delete:' + deleteTarget.name) setDeleteTarget(null) },
        footer: h(React.Fragment, null,
          h(UiButton, {
            variant: 'outline',
            autoFocus: true,
            disabled: deleteTarget != null && busy === 'delete:' + deleteTarget.name,
            onClick: () => setDeleteTarget(null),
          }, t('panel.cancel')),
          h(UiButton, {
            variant: 'outline',
            style: { color: 'var(--dsw-alias-state-error-primary)' },
            disabled: deleteTarget != null && busy === 'delete:' + deleteTarget.name,
            onClick: confirmDeleteServer,
          }, t('settings.delete')),
        ),
      },
        h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-secondary, inherit)' } }, deleteTarget ? t('settings.deleteConfirm', { name: deleteTarget.name }) : ''),
      )
      const closeCategoryManager = () => {
        if (categoryBusy) return
        setCategoryManagerOpen(false)
        setCategoryError('')
        setCategoryEditing(null)
        setCategoryRemoveTarget(null)
      }
      const categoryActionStyle = { ...panelUi.ghostButton, padding: '2px 6px', fontSize: 12, lineHeight: '18px' }
      const categoryModal = h(Modal, {
        open: categoryManagerOpen,
        name: 'category-manager',
        title: t('settings.categoriesTitle'),
        closeLabel: t('common.close'),
        width: 500,
        onClose: closeCategoryManager,
        footer: h(UiButton, { variant: 'outline', disabled: !!categoryBusy, onClick: closeCategoryManager }, t('common.close')),
      },
        h('p', { style: { margin: '0 0 12px', color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: 12, lineHeight: '18px' } }, t('settings.categoriesHint')),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 } },
          h('input', {
            className: 'dsh-ssh-workbench-input',
            style: { height: 32, flex: 1, minWidth: 0 },
            value: categoryDraft,
            placeholder: t('settings.categoryPlaceholder'),
            'aria-label': t('settings.categoryPlaceholder'),
            'data-sdh-category-input': '',
            onChange: (event) => setCategoryDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              void addCategory()
            },
          }),
          h(UiButton, {
            variant: 'primary',
            disabled: !!categoryBusy || !categoryDraft.trim(),
            onClick: () => { void addCategory() },
          }, categoryBusy === 'create' ? t('panel.saving') : t('settings.addCategory')),
        ),
        categoryError ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, categoryError) : null,
        groupNames.length === 0
          ? h('div', { style: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: '18px', padding: '12px 0 0' } }, t('settings.noCategories'))
          : null,
        h('div', { style: { display: 'flex', flexDirection: 'column', marginTop: 4 } },
              ...groupTabs.map((tab, index) => {
                const name = tab.name ?? tab.token
                const special = tab.special === true
                const editing = !special && categoryEditing === name
                const removing = !special && categoryRemoveTarget === name
                const moveButtons = [
                  h('button', {
                    key: 'up', type: 'button', className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton,
                    title: t('settings.categoryMoveUp'), 'aria-label': t('settings.categoryMoveUp'), 'data-sdh-cat-action': 'up',
                    disabled: !!categoryBusy || index === 0, onClick: () => { void moveTab(tab.token, -1) },
                  }, iconMoveUp()),
                  h('button', {
                    key: 'down', type: 'button', className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton,
                    title: t('settings.categoryMoveDown'), 'aria-label': t('settings.categoryMoveDown'), 'data-sdh-cat-action': 'down',
                    disabled: !!categoryBusy || index === groupTabs.length - 1, onClick: () => { void moveTab(tab.token, 1) },
                  }, iconMoveDown()),
                ]
                // The fixed "all" and "none" tabs can move, but cannot be
                // renamed or deleted.
                const editButtons = special
                  ? []
                  : [
                      h('button', {
                        key: 'rename', type: 'button', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: categoryActionStyle,
                        disabled: !!categoryBusy, 'data-sdh-cat-action': 'rename', onClick: () => beginCategoryRename(name),
                      }, t('settings.categoryRename')),
                      h('button', {
                        key: 'remove', type: 'button', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-danger', style: categoryActionStyle,
                        disabled: !!categoryBusy, 'data-sdh-cat-action': 'remove',
                        onClick: () => { setCategoryError(''); setCategoryRemoveTarget(removing ? null : name) },
                      }, t('settings.categoryRemove')),
                    ]
                const buttons = editing
                  ? [
                      h('button', {
                        key: 'save', type: 'button', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: categoryActionStyle,
                        disabled: !!categoryBusy, 'data-sdh-cat-action': 'save', onClick: () => { void saveCategoryRename() },
                      }, t('panel.save')),
                      h('button', {
                        key: 'cancel', type: 'button', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: categoryActionStyle,
                        onClick: () => { setCategoryEditing(null); setCategoryError('') },
                      }, t('panel.cancel')),
                    ]
                  : [...moveButtons, ...editButtons]
                return h('div', {
                  key: tab.token,
                  'data-sdh-category-row': name,
                  'data-sdh-cat-token': tab.token,
                  style: { display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' },
                },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                    editing
                      ? h('input', {
                          className: 'dsh-ssh-workbench-input',
                          style: { height: 30, flex: 1, minWidth: 0 },
                          value: categoryEditValue,
                          'aria-label': t('settings.categoryRename'),
                          autoFocus: true,
                          onChange: (event) => setCategoryEditValue(event.target.value),
                          onKeyDown: (event) => {
                            if (event.key === 'Enter') { event.preventDefault(); void saveCategoryRename() }
                            if (event.key === 'Escape') { event.preventDefault(); setCategoryEditing(null) }
                          },
                        })
                      : h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, lineHeight: '20px' } }, tab.label),
                    h('span', { style: { flexShrink: 0, fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-tertiary)' } }, t('settings.categoryUsage', { n: tab.count })),
                    ...buttons,
                  ),
                  removing
                    ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' } },
                        h('span', { style: { flex: 1, minWidth: 150 } }, t('settings.categoryDeleteConfirm', { name, n: tab.count })),
                        h('button', {
                          type: 'button', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-danger', style: categoryActionStyle,
                          disabled: !!categoryBusy, 'data-sdh-cat-action': 'confirm-remove', onClick: () => { void removeCategory(name) },
                        }, t('settings.categoryRemove')),
                        h('button', {
                          type: 'button', className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: categoryActionStyle,
                          disabled: !!categoryBusy, onClick: () => setCategoryRemoveTarget(null),
                        }, t('panel.cancel')),
                      )
                    : null,
                )
              }),
            ),
      )
      const activityClearModal = h(Modal, {
        open: activityClearOpen,
        name: 'activity-clear',
        title: t('overview.activityClear'),
        closeLabel: t('common.close'),
        width: 420,
        onClose: () => { if (!activityLoading) setActivityClearOpen(false) },
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', autoFocus: true, disabled: activityLoading, onClick: () => setActivityClearOpen(false) }, t('panel.cancel')),
          h(UiButton, {
            variant: 'outline',
            style: { color: 'var(--dsw-alias-state-error-primary)' },
            disabled: activityLoading,
            'data-sdh-activity-clear-confirm': '',
            onClick: () => { void clearActivity() },
          }, t('overview.activityClear')),
        ),
      },
        h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-secondary, inherit)' } }, t('overview.activityClearConfirm', { n: activityRows.length })),
      )
      // DSH's shell owns the placement/animation of transient notices. Use its
      // Toast primitive when the platform module table exposes it; otherwise
      // keep the failure visible inline (the panel already reports it there).
      const Toast = primitives && primitives.Toast
      const WarningIcon = primitives && primitives.IconWarningOutlineRegular
      const toastNode = toast
        ? (Toast
            ? h(Toast, {
                key: toast.seq,
                text: toast.text,
                icon: WarningIcon ? h(WarningIcon, { size: 18 }) : undefined,
                onDone: () => dismissToast(toast.seq),
              })
            : h('div', { key: toast.seq, role: 'alert', className: 'dsh-ssh-workbench-error', style: { marginTop: 8 } }, toast.text))
        : null
      // A failed terminal opens this same manager, restricted to its editor.
      // Load an up-to-date record, never pass cached authentication data here.
      const repairOpened = useRef(false)
      const repairRow = props.repairTarget && servers.find((row) => row.id === props.repairTarget.id)
      useEffect(() => {
        if (!props.repairTarget) return
        if (formOpen) repairOpened.current = true
        else if (repairOpened.current) {
          if (!saving) props.onRepairClose()
        } else if (repairRow) openEdit(repairRow)
      }, [repairRow, formOpen, saving])
      if (props.repairTarget) {
        return h(Modal, {
          name: 'repair-resource', open: true, width: 480, title: props.repairTarget.name,
          closeLabel: t('common.close'), onClose: () => { if (!saving) props.onRepairClose() },
        }, formTree || (loading || repairRow ? t('panel.loading') : h('div', { role: 'alert' }, error || t('panel.unavailable'))))
      }
      if (isSettings) {
        const serversTab = settingsTab === 'servers'
        const activityTab = settingsTab === 'activity'
        return h('div', { style: outerStyle },
          h('div', { style: styles.section },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              h('h2', { style: styles.sectionTitle }, t('settings.title')),
              h('p', { style: styles.sectionIntro }, t('settings.intro')),
            ),
            h('div', { className: 'dsh-ssh-workbench-segmented', role: 'tablist', 'aria-label': t('settings.title') },
              ...['servers', 'activity', 'settings'].map((tab) => h('button', {
                key: tab,
                type: 'button',
                role: 'tab',
                'data-sdh-settings-tab': tab,
                'aria-selected': settingsTab === tab ? 'true' : 'false',
                className: settingsTab === tab ? 'is-active' : undefined,
                onClick: () => {
                  if (formOpen && tab !== 'servers') resetPassword()
                  setSettingsTab(tab)
                },
              }, t(tab === 'servers' ? 'settings.tabServers' : tab === 'activity' ? 'settings.tabActivity' : 'settings.tabSettings'))),
            ),
            serversTab
              ? h('div', { role: 'tabpanel', style: { display: 'flex', flexDirection: 'column' } },
                  groupTabsNode,
                  h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: groupTabsNode ? 4 : 20 } },
                    h('div', { style: { position: 'relative', flex: 1, minWidth: 220 } },
                      searchIcon(12),
                      searchInput('dsh-ssh-workbench-input', { height: 34, paddingLeft: 32 }),
                    ),
                    h(UiButton, {
                      variant: 'outline',
                      onClick: () => {
                        setCategoryError('')
                        setCategoryEditing(null)
                        setCategoryRemoveTarget(null)
                        setCategoryManagerOpen(true)
                      },
                    }, t('settings.manageCategories')),
            editing && formOpen ? null : h(UiButton, { variant: 'primary', onClick: toggleForm }, formOpen ? t('panel.collapseForm') : t('panel.add')),
                    h('button', { className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton, title: t('panel.refresh'), 'aria-label': t('panel.refresh'), onClick: refresh }, refreshIcon),
                  ),
                  formTreeAtTop,
                  stateNodes,
                  h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 24 } }, rowNodesWithInline),
                  h('p', { style: { margin: '24px 0 0', color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: '18px' } }, t('panel.storageHint')),
                )
              : activityTab
                ? h('div', { role: 'tabpanel', style: { display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
                    h('p', { style: styles.sectionIntro }, t('overview.activityHint', { n: activityRows.length })),
                    activityKind === 'tasks' ? null : h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                      h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: panelUi.ghostButton, disabled: activityLoading, onClick: loadActivity }, t('panel.refresh')),
                      h('button', {
                        className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost',
                        style: panelUi.ghostButton,
                        disabled: activityLoading || activityFilteredRows.length === 0,
                        title: t('overview.activityExportHint', { n: activityFilteredRows.length }),
                        'data-sdh-activity-export': 'summary',
                        onClick: () => exportActivityCsv(false),
                      }, t('overview.activityExportSummary')),
                      h('button', {
                        className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost',
                        style: panelUi.ghostButton,
                        disabled: activityLoading || activityFilteredRows.length === 0 || !activityHasDetails,
                        title: activityHasDetails
                          ? t('overview.activityExportDetailsHint', { n: activityFilteredRows.length })
                          : t('overview.activityExportNoDetails'),
                        'data-sdh-activity-export': 'details',
                        onClick: () => exportActivityCsv(true),
                      }, t('overview.activityExportDetails')),
                      h('button', {
                        className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost',
                        style: panelUi.ghostButton,
                        disabled: activityLoading || activityRows.length === 0,
                        'data-sdh-activity-clear': '',
                        onClick: () => setActivityClearOpen(true),
                      }, t('overview.activityClear')),
                    ),
                  ),
                  activityKind === 'tasks' ? null : activityError ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, t('panel.error', { msg: activityError })) : null,
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                    activityKind === 'tasks' ? null : h('div', { style: { position: 'relative', flex: 1, minWidth: 180 } },
                      searchIcon(12),
                      h('input', {
                        className: 'dsh-ssh-workbench-input',
                        type: 'search',
                        'aria-label': t('overview.activitySearchPlaceholder'),
                        placeholder: t('overview.activitySearchPlaceholder'),
                        value: activityQuery,
                        'data-sdh-activity-search': '',
                        style: { width: '100%', height: 32, paddingLeft: 28, boxSizing: 'border-box' },
                        onChange: (event) => { setActivityQuery(event.target.value); setActivityVisible(40) },
                      }),
                    ),
                    h('div', { className: 'dsh-ssh-workbench-segmented', role: 'tablist', 'aria-label': t('overview.activityFilterLabel'), style: { marginTop: 0, marginBottom: 0, height: 32, flexShrink: 0 } },
                      ...activityKindTabs.map((tab) => h('button', {
                        key: tab.id,
                        type: 'button',
                        role: 'tab',
                        'data-sdh-activity-kind': tab.id,
                        'aria-selected': activityKind === tab.id ? 'true' : 'false',
                        className: activityKind === tab.id ? 'is-active' : undefined,
                        style: { height: 26, padding: '0 9px' },
                        onClick: () => { setActivityKind(tab.id); setActivityVisible(40) },
                      },
                        h('span', null, tab.label),
                        h('span', { style: { marginLeft: 5, fontSize: 11, opacity: 0.65, fontVariantNumeric: 'tabular-nums' } }, String(tab.count)),
                      )),
                    ),
                  ),
                  activityKind === 'tasks'
                    ? h(TaskHistoryPanel, { t, close: props.close, embedded: true })
                    : activityLoading
                      ? h('div', { className: 'dsh-ssh-workbench-empty', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 } }, spinner(14), t('common.loading'))
                      : activityRows.length === 0
                        ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('overview.activityEmpty'))
                        : activityFilteredRows.length === 0
                          ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('overview.activityNoMatch'))
                          : h(React.Fragment, null,
                              h('div', { role: 'list', style: { display: 'flex', flexDirection: 'column' } },
                                ...activityDayGroups.map((group) => h(React.Fragment, { key: group.key },
                                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0 2px' } },
                                    h('span', { style: { fontSize: 12, fontWeight: 500, color: 'var(--dsw-alias-label-secondary, inherit)' } }, group.label),
                                    h('span', { style: { flex: 1, height: '0.5px', background: 'var(--dsw-alias-border-l2)' } }),
                                  ),
                                  ...group.entries.map(activityRow),
                                )),
                              ),
                              activityRemaining > 0
                                ? h('button', {
                                    className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost',
                                    style: { ...panelUi.ghostButton, alignSelf: 'center' },
                                    'data-sdh-activity-more': '',
                                    onClick: () => setActivityVisible((count) => count + 40),
                                  }, t('overview.activityLoadMore', { n: activityRemaining }))
                                : null,
                            ),
                )
                : h('div', { role: 'tabpanel', style: { display: 'flex', flexDirection: 'column', marginTop: 20 } },
                    h(SidebarSettingsForm, { t, onApply: props.onApply }),
                  ),
          ),
          deleteModal,
          categoryModal,
          activityClearModal,
          toastNode,
        )
      }
      const resourcePane = () => {
        const resource = availableResource(servers, { id: filesResourceId })
        const back = () => setFilesResourceId('')
        if (!resource) return h(React.Fragment, null,
          h('div', { role: 'alert', className: 'dsh-ssh-workbench-error' }, t('panel.unavailable')),
          h(UiButton, { size: 'sm', variant: 'outline', onClick: back }, t('panel.backToServers')),
        )
        return h(ResourceFiles, {
          key: resource.id, t, resource, onBack: back,
          trust: trustPanel(resource), trustError: actionError,
          useContextMenu: props.useContextMenu, renderFactorySlot: props.renderFactorySlot,
        })
      }
      const inventoryPane = () => h(React.Fragment, null,
        h('div', {
          style: {
            boxSizing: 'border-box', height: 38, flex: 'none', display: 'flex', alignItems: 'center', gap: 4,
            padding: '0 6px 0 16px', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
          },
        },
          h('div', { style: { position: 'relative', flex: 1, minWidth: 0 } },
            searchIcon(8),
            searchInput('dsh-ssh-workbench-input dsh-ssh-workbench-input-compact', { height: 28, paddingLeft: 26, paddingRight: 6 }),
          ),
          h('button', { className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton, title: t('panel.settings'), 'aria-label': t('panel.settings'), onClick: openSettingsPage }, iconGear()),
          editing && formOpen ? null : h('button', { className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton, title: formOpen ? t('panel.collapseForm') : t('panel.add'), 'aria-label': formOpen ? t('panel.collapseForm') : t('panel.add'), onClick: toggleForm }, iconPlus()),
          h('button', { className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton, title: t('panel.refresh'), 'aria-label': t('panel.refresh'), onClick: refresh }, refreshIcon),
        ),
        h('div', {
          style: {
            flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 8,
            overflowY: 'auto', scrollbarGutter: 'stable',
            '--dsh-scrollbar-thumb': 'var(--dsw-alias-scrollbar-bg-l2)',
            '--dsh-scrollbar-thumb-hover': 'var(--dsw-alias-scrollbar-hover-l2)',
          },
        },
          groupTabsNode,
          formTreeAtTop,
          stateNodes,
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } }, rowNodesWithInline),
        ),
      )
      return h('div', { style: outerStyle },
        filesResourceId ? resourcePane() : inventoryPane(),
        toastNode,
      )
    }

    function availableResource(rows, target) {
      // Once a resource has an id, a later resource reusing its name is not a match.
      if (!target?.id && !target?.name) return null
      return rows.find((row) => row.enabled !== false && (target.id ? row.id === target.id : row.name === target.name)) || null
    }

    function loadResourceHome(id, setHome) {
      let live = true
      const settle = (path) => {
        if (!live) return
        live = false
        clearTimeout(timer)
        setHome(typeof path === 'string' && isAbsoluteFilePath(path) ? path : '/')
      }
      // Older hosts can lack the home route. A late reply must not undo navigation.
      const timer = setTimeout(() => settle('/'), 5000)
      post('/sftp/home', { ref: id }).then((body) => settle(body?.result?.home), () => settle('/'))
      return () => { live = false; clearTimeout(timer) }
    }

    // Resource cards open the existing SFTP explorer directly. Keep the manager
    // mounted so search, category and trust prompts survive Back.
    function ResourceFiles({ t, resource, onBack, trust, trustError, useContextMenu, renderFactorySlot }) {
      const [home, setHome] = useState('')
      const [preview, setPreview] = useState(null)
      useEffect(() => loadResourceHome(resource.id, setHome), [resource.id])
      const header = (locked) => h(React.Fragment, null,
        h('div', { 'data-sdh-resource-files': resource.id, style: { boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 4, height: 38, flex: 'none', padding: '0 8px', borderBottom: '.5px solid var(--dsw-alias-border-l3)' } },
          h('button', { type: 'button', className: 'dsh-ssh-workbench-iconbtn', style: panelUi.iconButton, disabled: locked, onClick: onBack, title: t('panel.backToServers'), 'aria-label': t('panel.backToServers') }, iconArrowLeft()),
          h('strong', { title: `${resource.name} · ${resource.username}@${resource.host}:${resource.port}`, style: { flex: 1, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontWeight: 500 } }, resource.name),
        ),
        trust,
        trustError ? h('div', { role: 'alert', className: 'dsh-ssh-workbench-error' }, trustError) : null,
      )
      if (!home) return h(React.Fragment, null, header(false), h('div', { className: 'dsh-ssh-workbench-empty' }, t('panel.loading')))
      return h('div', { style: { flex: 1, minHeight: 0, position: 'relative' } },
        h(RemoteFilesPanel, {
          t, useContextMenu, renderFactorySlot, controlledServer: resource.id, hideServerPicker: true,
          initialPath: home, resourceHeader: header,
          actions: { openTab: (_, payload) => setPreview(payload.params) },
        }),
        preview ? h('div', { style: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', zIndex: 2, background: 'var(--dsw-alias-bg-base)' } },
          h(RemoteFileViewer, { t, params: preview, onClose: () => setPreview(null) }),
        ) : null,
      )
    }

    function TaskHistoryPanel({ t, close, embedded }) {
      const [rows, setRows] = useState([])
      const [busy, setBusy] = useState(true)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [filter, setFilter] = useState('all')
      const [retry, setRetry] = useState(null)
      const [command, setCommand] = useState('')
      const [manual, setManual] = useState('')
      const label = key => t('tasks.' + key)
      const load = async () => {
        setBusy(true); setNotice(''); setError(''); setManual(''); setRows([])
        try {
          const data = await api('/tasks')
          setRows(Array.isArray(data.entries) ? data.entries : [])
        } catch (cause) { setError(messageOf(cause)) } finally { setBusy(false) }
      }
      useEffect(() => { void load() }, [])
      const checkBackground = async (taskId) => {
        setBusy(true); setNotice(''); setError(''); setManual('')
        try {
          const data = await post('/tasks/check', taskId ? { taskId } : {})
          setRows(Array.isArray(data.entries) ? data.entries : [])
          setNotice(data.checked == null ? label('checked') : t('tasks.checkSummary', data))
        } catch (cause) { setError(label('checkFailed').replace('{msg}', messageOf(cause))) } finally { setBusy(false) }
      }
      const flex = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }
      const muted = { color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' }
      const action = (key, onClick, disabled = false) => h(UiButton, { variant: 'outline', size: 'sm', onClick, disabled }, label(key))
      const summarize = row => JSON.stringify({ server: row.serverId, name: row.server, task: row.taskId, batch: row.batchId, status: row.status, exitCode: row.exitCode, at: row.at, pid: row.pid })
      const draft = text => {
        setNotice(''); setManual('')
        const bridge = composerBridge
        try {
          const span = bridge?.actions?.captureInsertion()
          if (span && bridge.actions.insertText(text, span)) { close?.(); return }
        } catch { /* leave a selectable draft */ }
        setManual(text)
      }
      const copy = async row => {
        setManual(''); setNotice('')
        try { await navigator.clipboard.writeText(summarize(row)); setNotice(label('copied')) }
        catch { setManual(summarize(row)) }
      }
      const groups = new Map()
      const matches = (row, id) => id === 'all' || (id === 'verify' ? ['started', 'unknown', 'cancelled'].includes(row.status) : row.status === id)
      for (const row of rows) {
        if (!matches(row, filter)) continue
        if (!groups.has(row.batchId)) groups.set(row.batchId, [])
        groups.get(row.batchId).push(row)
      }
      const detail = row => h('details', { key: row.taskId, 'data-sdh-task-status': row.status ?? 'unknown', style: { padding: '8px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' } },
        h('summary', { style: { cursor: 'pointer', overflowWrap: 'anywhere' } },
          `${(row.taskIndex ?? 0) + 1}. ${row.server} · ${label(row.status ?? 'unknown')}`,
          row.exitCode != null ? ` · exit ${row.exitCode}` : '', row.pid ? ` · PID ${row.pid}` : ''),
        h('div', { style: { ...muted, margin: '8px 0' } },
          `${label('task')} ${row.taskId} · ${row.serverId} · ${new Date(row.startedAt || row.at).toLocaleString()}`,
          row.durationMs != null ? ` · ${row.durationMs} ms` : '',
          row.verifiedAt ? ` · ${label('verifiedAt')} ${new Date(row.verifiedAt).toLocaleString()}` : '',
          row.currentName && row.currentName !== row.server ? ` → ${row.currentName}` : '',
          row.retryOf ? h('div', null, label('parent') + ' ' + row.retryOf) : null,
          row.command ? h('pre', { style: { whiteSpace: 'pre-wrap' } }, row.command) : null,
          row.cwd ? h('div', null, label('cwd') + ' ' + row.cwd) : null,
          !row.command ? h('div', null, label('missing')) : null,
          !row.available ? h('div', null, label('unavailable')) : null),
        h('div', { style: flex },
          action('copy', () => copy(row)),
          action('draft', () => draft(label('analysis') + '\n' + summarize(row))),
          row.sessionId && workspaceNavigation?.openSession ? action('session', () => { close?.(); workspaceNavigation.openSession(row.sessionId) }) : null,
          row.background && row.available && ['started', 'unknown'].includes(row.status) ? action('check', () => checkBackground(row.taskId), busy) : null,
          row.status === 'failed' && row.available ? action('retry', () => { setRetry(row); setCommand(row.command || '') }) : null))
      const dismiss = () => { setRetry(null); setCommand('') }
      return h('div', { role: embedded ? undefined : 'tabpanel', 'data-sdh-task-view': embedded ? 'embedded' : 'standalone', style: { marginTop: embedded ? 0 : 16 } },
        h('p', { style: muted }, label('hint')),
        h('div', { style: flex }, ...['all', 'failed', 'timeout', 'verify'].map(id => h(UiButton, {
          key: id, size: 'sm', variant: id === filter ? 'primary' : 'outline', 'aria-pressed': id === filter, onClick: () => setFilter(id),
        }, label(id) + ' ' + rows.filter(row => matches(row, id)).length)),
        h(UiButton, { size: 'sm', variant: 'outline', disabled: busy, onClick: load }, t('panel.refresh')),
        rows.some(row => row.background && row.available && ['started', 'unknown'].includes(row.status)) ? action('check', () => checkBackground(), busy) : null),
        error ? h('p', { role: 'alert' }, error) : null,
        notice ? h('p', { role: 'status' }, notice) : null,
        manual ? h('label', null, label('manual'), h('textarea', { readOnly: true, rows: 5, value: manual, onFocus: e => e.target.select(), style: { width: '100%' } })) : null,
        busy ? h('p', { role: 'status' }, t('common.loading')) : !error && !groups.size ? h('p', { style: muted }, label(rows.length ? 'noMatch' : 'empty')) : null,
        ...Array.from(groups, ([id, items]) => h('section', { key: id },
          h('h4', { title: id, style: { margin: '16px 0 4px' } }, label('batch') + ' ' + id.slice(0, 8) + ' · ' + new Date(items[0].queuedAt || items[0].startedAt || items[0].at).toLocaleString()),
          ...items.sort((a, b) => a.taskIndex - b.taskIndex).map(detail))),
        retry ? h(Modal, { name: 'task-retry', open: true, width: 480, title: label('retry'), closeLabel: t('common.close'), onClose: dismiss,
          footer: h(React.Fragment, null, h(UiButton, { variant: 'outline', onClick: dismiss }, t('panel.cancel')),
            action('insert', () => {
              const tool = retry.dialect === 'windows' ? 'remote_pwsh' : retry.dialect === 'posix' ? 'remote_bash' : ''
              draft([label('confirm'), tool, JSON.stringify({ server: retry.serverId, retryOf: retry.taskId, command,
                workdir: retry.cwd, timeoutMs: retry.timeoutMs, run_in_background: retry.background,
              })].filter(Boolean).join('\n'))
              dismiss()
            }, !command.trim())) },
          h('strong', null, `${retry.currentName} · ${retry.serverId}`), h('p', { style: muted }, label('review')),
          h('div', { style: muted }, [retry.cwd || label('missing'), retry.dialect, retry.timeoutMs && `${retry.timeoutMs} ms`, retry.background ? 'run_in_background: true' : 'run_in_background: false'].filter(Boolean).join(' · ')),
          h('textarea', { className: 'dsh-ssh-workbench-input', rows: 5, style: { width: '100%', height: 'auto' }, value: command, placeholder: label('missing'), 'aria-label': label('missing'), onChange: e => setCommand(e.target.value) })) : null)
    }

    /** Settings section entry: the very same manager, plus edit/delete actions. */
    function ServersSettingsPage(props) {
      return h(ServersManager, { t: props.t, mode: 'settings', onApply: props.onApply, close: props.close })
    }

    /** Open the resource list directly, regardless of the old guide preference. */
    function SshGuideEntry(props) {
      const t = props.t ?? ((key) => key)
      ensurePanelStyle()
      // User-picked official line icon for the SSH card (blue, matching DSH's
      // link-style glyph); fall back to the official plugin artwork if the
      // primitives table does not expose it.
      const LinkIcon = primitives && primitives.IconLinkOutlineRegular
      const GuideArtwork = primitives && primitives.PluginArtworkDefault
      const info = typeof props.useTabInfo === 'function' ? props.useTabInfo() : null
      const title = props.title ?? t('guide.title')
      // The host hides descriptions when the guide lists more than four entries;
      // mirror that exactly instead of always drawing our own second line.
      const description = props.description
      return h('div', {
        className: 'dsh-ssh-workbench-guide-card',
        'data-sidebar-right-guide-entry': 'sdh-servers',
      },
        h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-guide-main',
          'aria-label': description === undefined ? title : `${title} ${description}`,
          onClick: () => info?.tab?.actions?.openTab?.('sdh-servers', { replaceTab: true }),
        }),
        h('span', { className: 'dsh-ssh-workbench-guide-icon', style: { color: 'var(--dsw-alias-state-business-primary)' } },
          LinkIcon != null
            // Line icons fill their viewBox (16 units), while the official
            // guide artwork (36 units) has generous internal padding; 18px
            // gives the link glyph the same visual weight as its neighbours.
            ? h(LinkIcon, { size: 18 })
            : (GuideArtwork != null ? h(GuideArtwork, { size: 26 }) : h(ServersTabArtwork, { size: 26 })),
        ),
        h('span', { className: 'dsh-ssh-workbench-guide-text' },
          h('span', { className: 'dsh-ssh-workbench-guide-title-row' },
            h('span', { className: 'dsh-ssh-workbench-guide-title' }, title),
          ),
          description === undefined ? null : h('span', { className: 'dsh-ssh-workbench-guide-desc' }, description),
        ),
      )
    }

    /** Server-rack line artwork shared by the guide entry and the tab title. */
    function ServersTabArtwork(props) {
      const size = props?.size ?? 20
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        style: { display: 'block', flexShrink: 0 },
      },
        h('rect', { x: 3, y: 4, width: 18, height: 6.4, rx: 1.6 }),
        h('rect', { x: 3, y: 13.6, width: 18, height: 6.4, rx: 1.6 }),
        h('circle', { cx: 7, cy: 7.2, r: 0.9, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 7, cy: 16.8, r: 0.9, fill: 'currentColor', stroke: 'none' }),
        h('line', { x1: 11, y1: 7.2, x2: 17, y2: 7.2 }),
        h('line', { x1: 11, y1: 16.8, x2: 17, y2: 16.8 }),
      )
    }

    /** Folder-with-file line artwork shared by the guide entry and the tab title. */
    function FilesTabArtwork(props) {
      const size = props?.size ?? 20
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        style: { display: 'block', flexShrink: 0 },
      },
        h('path', { d: 'M3 6.8A1.8 1.8 0 0 1 4.8 5h4.1l2 2.4h8.3A1.8 1.8 0 0 1 21 9.2v8A1.8 1.8 0 0 1 19.2 19H4.8A1.8 1.8 0 0 1 3 17.2V6.8z' }),
        h('line', { x1: 8, y1: 12.4, x2: 16, y2: 12.4 }),
        h('line', { x1: 8, y1: 15.4, x2: 13.5, y2: 15.4 }),
      )
    }

    /** Terminal-window line artwork for the workbench rail entry. */
    function WorkbenchTabArtwork(props) {
      const size = props?.size ?? 20
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        style: { display: 'block', flexShrink: 0 },
      },
        h('rect', { x: 3, y: 4.5, width: 18, height: 15, rx: 2 }),
        h('line', { x1: 3, y1: 8.5, x2: 21, y2: 8.5 }),
        h('polyline', { points: '6.8 12.2 9.6 14.4 6.8 16.6' }),
        h('line', { x1: 11.6, y1: 16.6, x2: 16.4, y2: 16.6 }),
      )
    }

    /** Decorative server-rack glyph for the sidebar rail (sidebar owns the label). */
    // Client-side mirror of managed server names, used to recognise @mentions
    // and to power the @ completion without a host round trip per keystroke.
    let serverNameSet = new Set()
    let serverRows = []
    let serversFetchedAt = 0

    async function refreshServerCache() {
      try {
        const body = await api('/servers')
        serverRows = Array.isArray(body.servers) ? body.servers : []
        serverNameSet = new Set(serverRows.map((server) => String(server.name).toLowerCase()))
        serversFetchedAt = Date.now()
        return serverRows
      } catch {
        return serverRows
      }
    }

    /**
     * Inline chip for an `@server` mention in a sent user message.
     *
     * Uses the same inline reference-chip spec as `@file` (primitives
     * `_refChip_`: blue `--dsw-alias-state-business-primary`, weight 500,
     * 1em inline icon + 4px gap), with a server-rack glyph instead of the
     * file glyph.
     */
    function SshServerChip(props) {
      const name = props?.node?.data?.name ?? props?.node?.data?.label ?? props?.raw ?? ''
      const chipTitle = tr('chip.serverTitle', '纳管的远程资源')
      const title = props?.raw ? props.raw + ' · ' + chipTitle : chipTitle
      return h('span', {
        title,
        'data-ref-chip': 'ssh-server',
        style: {
          display: 'inline',
          maxWidth: '100%',
          margin: '0 2px',
          color: 'var(--dsw-alias-state-business-primary, #2f6fed)',
          fontWeight: 500,
          whiteSpace: 'inherit',
          overflowWrap: 'anywhere',
        },
      },
        h('svg', {
          width: '1em',
          height: '1em',
          viewBox: '0 0 16 16',
          fill: 'none',
          'aria-hidden': 'true',
          style: { width: '1em', height: '1em', marginRight: 4, verticalAlign: '-0.125em', display: 'inline-block' },
        },
          h('rect', { x: 2, y: 3, width: 12, height: 4, rx: 1, stroke: 'currentColor', strokeWidth: 1.2 }),
          h('rect', { x: 2, y: 9, width: 12, height: 4, rx: 1, stroke: 'currentColor', strokeWidth: 1.2 }),
          h('circle', { cx: 5, cy: 5, r: 0.8, fill: 'currentColor' }),
          h('circle', { cx: 5, cy: 11, r: 0.8, fill: 'currentColor' }),
        ),
        h('span', null, name))
    }

    const sshServerRule = {
      id: 'ssh-server',
      order: 20,
      match(text, from) {
        const token = /(?<![A-Za-z0-9._@-])@([\p{L}\p{N}][\p{L}\p{N}._-]*)/gu
        token.lastIndex = from
        let match
        while ((match = token.exec(text)) !== null) {
          const name = match[1]
          if (serverNameSet.has(name.toLowerCase())) {
            return { id: 'ssh-server', start: match.index, end: match.index + match[0].length, data: { name, label: name } }
          }
        }
        return undefined
      },
    }

    // ── locale lookup ─────────────────────────────────────────────────────
    let translate = (key) => key
    /** Locale lookup with a Chinese fallback for hosts/tests where the locale service is not bound. */
    const tr = (key, fallback) => {
      const value = translate(key)
      return typeof value === 'string' && value !== key ? value : fallback
    }

    const sshServerSource = {
      trigger: '@',
      name: 'ssh-workbench',
      showGroupTitle: true,
      async candidates(_session, { query }) {
        if (Date.now() - serversFetchedAt > 10000) await refreshServerCache()
        const needle = String(query ?? '').trim().toLowerCase()
        return serverRows
          .filter((server) => server.enabled !== false)
          .filter((server) => {
            if (!needle) return true
            const haystack = `${server.name} ${server.username} ${server.host} ${(server.tags || []).join(' ')}`.toLowerCase()
            return haystack.includes(needle)
          })
          .slice(0, 20)
          .map((server) => ({
            name: server.name,
            description: `${server.username}@${server.host}:${server.port}${server.tags && server.tags.length ? ` · ${server.tags.join(', ')}` : ''}`,
            section: translate('source.section'),
            icon: SshServerMenuIcon,
            value: JSON.stringify({ name: server.name }),
          }))
      },
      onPick({ candidate }) {
        let name = ''
        try {
          name = JSON.parse(candidate.value).name
        } catch {
          name = candidate.name
        }
        return { insert: serverReference(name) }
      },
      codec: {
        clipboardText: (ref) => ref,
        serialize: (ref) => Promise.resolve(ref),
      },
    }

    // ── remote files (SFTP) ─────────────────────────────────────────────
    // Luminax reference: features/terminal-workspace/remote-file-tree.tsx +
    // dir-contents.tsx + file-channel.ts. Ported in the servers-manager shell:
    // DSH toolbar band, card rows, inline dialogs, preview/edit below the list.
    const refreshingIcon = () => icon(12, [h('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66' }), h('polyline', { points: '20 4 20 10 14 10' })])

    function filesFormatBytes(value) {
      const size = Number(value)
      if (!Number.isFinite(size) || size < 0) return '—'
      if (size < 1024) return `${size} B`
      const units = ['KiB', 'MiB', 'GiB', 'TiB']
      let v = size
      let i = -1
      do { v /= 1024; i += 1 } while (v >= 1024 && i < units.length - 1)
      return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
    }

    function filesFormatTime(seconds) {
      const value = Number(seconds)
      if (!Number.isFinite(value) || value <= 0) return ''
      const date = new Date(value * 1000)
      const pad = (n) => String(n).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    const FILES_IMAGE_TYPES = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
      webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
    }

    /**
     * Grid-view thumbnails reuse `/sftp/read` with a tighter budget than the
     * 5 MiB preview cap: two mebibytes keeps a whole grid cheap on slow links
     * while covering screenshots and most web images; anything larger keeps
     * its file-type icon instead of paying for a download it cannot finish.
     */
    const FILES_THUMB_MAX_BYTES = 2 * 1024 * 1024
    /** At most three thumbnail reads share the connection pool at a time. */
    const FILES_THUMB_CONCURRENCY = 3

    /** Delimited text rendered as a grid; the value is the field separator. */
    const FILES_TABLE_TYPES = { csv: ',', tsv: '\t' }
    const FILES_TABLE_MAX_ROWS = 500
    const FILES_TABLE_MAX_COLUMNS = 40

    /**
     * The exclusion list DSH's own workspace search ships with. The rules are
     * literal names/paths, so the local page keeps the same results as the
     * native files page instead of searching `node_modules` or `.git`.
     */
    const FILES_SEARCH_EXCLUDED = [
      '.git', '.hg', '.next', '.pnpm-store', '.svn', '.turbo', '.yarn', 'build', 'coverage', 'dist', 'node_modules',
      '.DS_Store', '.Spotlight-V100', '.Trashes', '.fseventsd', 'Thumbs.db', 'desktop.ini', '$RECYCLE.BIN', 'System Volume Information',
    ]

    function filesExtension(name) {
      const text = String(name || '')
      const dot = text.lastIndexOf('.')
      return dot >= 0 ? text.slice(dot + 1).toLowerCase() : ''
    }

    /** Windows drive/UNC roots use `\`, everything else uses `/`. */
    function pathSeparatorFor(value) {
      const text = String(value || '')
      return /^[A-Za-z]:[\\/]/.test(text) || text.startsWith('\\\\') ? '\\' : '/'
    }

    /** Join a directory and a child name with the separator that directory uses. */
    function joinRemotePath(dir, name) {
      const sep = pathSeparatorFor(dir)
      const base = String(dir || sep).replace(/[\\/]+$/, '')
      return base === '' || base === sep ? `${sep}${name}` : `${base}${sep}${name}`
    }

    /** Parent directory; drive roots stay `C:\` instead of becoming `C:`. */
    function parentRemotePath(value) {
      const trimmed = String(value || '/').replace(/[\\/]+$/, '')
      if (trimmed === '' || trimmed === '/') return '/'
      if (/^[A-Za-z]:$/.test(trimmed)) return `${trimmed}\\`
      const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      if (index > 0 && /^[A-Za-z]:$/.test(trimmed.slice(0, index))) return trimmed.slice(0, index + 1)
      return index <= 0 ? pathSeparatorFor(trimmed) : trimmed.slice(0, index)
    }

    /** Last path segment, separator-agnostic. */
    function baseNameOf(value) {
      const trimmed = String(value || '').replace(/[\\/]+$/, '')
      const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      return index >= 0 ? trimmed.slice(index + 1) : trimmed
    }

    // ── cross-platform path comparison ────────────────────────────────────
    // Drive letters and UNC hosts are case-insensitive and may arrive with
    // either separator, so every comparison below normalizes separators first
    // and folds the case of Windows-shaped roots only.
    const DRIVE_ROOT_RE = /^[A-Za-z]:[\\/]/

    /** True when `value` names an absolute path on any supported platform. */
    function isAbsoluteFilePath(value) {
      const text = String(value || '').trim()
      if (text === '') return false
      return text.startsWith('/') || text.startsWith('\\') || DRIVE_ROOT_RE.test(text)
    }

    /** `C:/a/b` → `C:/a/b` (folded), `C:\a\b` → `C:/a/b`, `/a//b/` → `/a/b`. */
    function normalizeFilePath(value) {
      const raw = String(value || '').trim()
      // A UNC share starts with two separators. Collapsing that run would turn
      // `\\host\share` into `/host/share`, which reads as a POSIX path and
      // loses the case folding Windows shares need, so restore the prefix.
      const unc = /^[\\/]{2}/.test(raw)
      let text = raw.replace(/[\\/]+/g, '/').replace(/\/+$/, '')
      if (text === '') return '/'
      if (unc && !text.startsWith('//')) text = `//${text.replace(/^\/+/, '')}`
      const folded = /^[A-Za-z]:/.test(text) || (unc && text.startsWith('//')) ? text.toLowerCase() : text
      return folded
    }

    /**
     * Path of `value` relative to `root`, or `null` when it is not inside it.
     * The comparison is segment-aware: `/a/b` never matches `/a/bc`, and
     * `C:/x` matches `c:\x` because Windows paths are case-insensitive.
     *
     * Only the comparison is folded: the returned segments keep the casing the
     * caller wrote, otherwise Windows breadcrumbs would render `Users\Duobao`
     * as `users\duobao`.
     */
    function relativeToRoot(value, root) {
      const next = normalizeFilePath(value)
      const base = normalizeFilePath(root)
      if (base === '/') return next.startsWith('/') ? next.slice(1) : null
      if (next === base) return ''
      if (!next.startsWith(`${base}/`)) return null
      const skip = base.split('/').filter(Boolean).length
      return String(value || '')
        .replace(/[\\/]+/g, '/')
        .replace(/^\/+/, '')
        .split('/')
        .filter(Boolean)
        .slice(skip)
        .join('/')
    }

    /** True when `value` is `root` itself or lives below it. */
    function isWithinFilePath(value, root) {
      return relativeToRoot(value, root) !== null
    }

    /** Nesting depth of a possibly-windows relative path (`a\b` → 1). */
    function filePathDepth(value) {
      const parts = String(value || '').split(/[\\/]+/).filter(Boolean)
      return parts.length > 0 ? parts.length - 1 : 0
    }

    /** Directory portion of a possibly-windows relative path. */
    function dirNameOf(value) {
      const text = String(value || '').replace(/[\\/]+$/, '')
      const index = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
      return index > 0 ? text.slice(0, index) : ''
    }

    // ── transfer plumbing (chunk window, records, conflicts) ──────────────
    const FILES_TRANSFER_STORAGE_KEY = 'dsh-ssh-workbench.files.transfers.v1'
    const FILES_TRANSFER_LIMIT = 100
    const FILES_CHUNK_BYTES = 2 * 1024 * 1024
    const FILES_TRANSFER_WINDOW = 4
    const FILES_DOWNLOAD_LIMIT = 256 * 1024 * 1024

    function filesTransferPercent(done, total) {
      if (!Number.isFinite(total) || total <= 0) return 100
      return Math.min(100, Math.round((done / total) * 100))
    }

    function filesSpeed(bytesPerSecond) {
      const value = Number(bytesPerSecond)
      if (!Number.isFinite(value) || value <= 0) return '—'
      if (value < 1024) return `${Math.round(value)} B/s`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB/s`
      if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MiB/s`
      return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GiB/s`
    }

    function filesBytesToBase64(bytes) {
      let binary = ''
      const step = 0x8000
      for (let index = 0; index < bytes.length; index += step) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, Math.min(index + step, bytes.length)))
      }
      return btoa(binary)
    }

    function filesBase64ToBytes(base64) {
      const binary = atob(base64)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
    }

    /** Decode a UTF-8 payload from base64; used to show SVG source as text. */
    function decodeBase64Text(base64) {
      try {
        return new TextDecoder('utf-8', { fatal: false }).decode(filesBase64ToBytes(base64))
      } catch {
        return ''
      }
    }

    // One store for all panels. Serialize cross-window read/modify/write on supported hosts.
    function createTransferStore(host, key, limit) {
      const listeners = new Set()
      let memory = []
      let volatile = false
      const read = () => {
        if (volatile) return memory
        try {
          const rows = JSON.parse(host.localStorage.getItem(key) || '[]')
          if (Array.isArray(rows)) memory = rows.filter(row => row && typeof row.id === 'string')
        } catch { /* retain the last valid snapshot */ }
        return memory
      }
      const publish = () => { for (const listener of listeners) listener(memory, volatile) }
      const sync = event => { if (event.key === key || event.key === null) { read(); publish() } }
      function subscribe(listener) {
        if (!listeners.size) host.addEventListener?.('storage', sync)
        listeners.add(listener)
        listener(read(), volatile)
        return () => {
          listeners.delete(listener)
          if (!listeners.size) host.removeEventListener?.('storage', sync)
        }
      }
      function mutate(update) {
        const apply = () => {
          let finished = 0
          memory = update(read()).filter(row => row.stage || ++finished <= limit)
          try { host.localStorage.setItem(key, JSON.stringify(memory)); volatile = false }
          catch { volatile = true }
          publish()
        }
        const locks = host.navigator?.locks
        if (!locks) return apply()
        return locks.request(key, apply).catch(() => { volatile = true; publish() })
      }
      return { read, subscribe,
        add: row => mutate(rows => [row, ...rows.filter(other => other.id !== row.id)]),
        patch: (id, patch) => mutate(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row)),
        remove: id => mutate(rows => rows.filter(row => row.id !== id)),
        clearCompleted: () => mutate(rows => rows.filter(row => row.status !== 'completed')),
      }
    }
    const transferStore = createTransferStore(window, FILES_TRANSFER_STORAGE_KEY, FILES_TRANSFER_LIMIT)

    function takeUploadSelection(intent, target) {
      const pending = intent.current
      intent.current = null
      return pending && pending.server === target.server && pending.dir === target.dir &&
        pending.session === target.session && pending.resourceId === target.resourceId ? pending : null
    }

    function filesNewTransferRecord(fields) {
      return {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        ...fields,
        startedAt: fields.startedAt ?? Date.now(),
        finishedAt: fields.finishedAt ?? Date.now(),
      }
    }

    /** Browser-style name reservation: a.tar.gz → a (1).tar.gz. */
    function filesSuggestAvailableName(name, reserved) {
      if (!reserved.has(name)) return name
      const dot = name.indexOf('.')
      const hasExtension = dot > 0
      const stem = hasExtension ? name.slice(0, dot) : name
      const extension = hasExtension ? name.slice(dot) : ''
      let index = 1
      while (reserved.has(`${stem} (${index})${extension}`)) index += 1
      return `${stem} (${index})${extension}`
    }

    function filesReserveAvailableName(name, reserved) {
      const candidate = filesSuggestAvailableName(name, reserved)
      reserved.add(candidate)
      return candidate
    }

    function filesCopyName(name) {
      const dot = name.lastIndexOf('.')
      return dot > 0 ? `${name.slice(0, dot)}-copy${name.slice(dot)}` : `${name}-copy`
    }

    /** Luminax `runChunkWindow` equivalent: keep N chunks in flight, cancel by signal. */
    async function filesRunChunkWindow(options) {
      const totalBytes = Number(options.totalBytes) || 0
      const startOffset = Number.isInteger(options.startOffset) ? options.startOffset : 0
      const windowSize = Number.isInteger(options.windowSize) ? options.windowSize : FILES_TRANSFER_WINDOW
      const chunkBytes = Number.isInteger(options.chunkBytes) ? options.chunkBytes : FILES_CHUNK_BYTES
      const signal = options.signal
      let nextOffset = startOffset
      let contiguousOffset = startOffset
      const completed = new Map()
      let failure
      const worker = async () => {
        while (failure === undefined && !(signal && signal.aborted)) {
          const offset = nextOffset
          const length = Math.min(chunkBytes, totalBytes - offset)
          if (length <= 0) return
          nextOffset = offset + length
          try {
            const chunk = await options.loadChunk(offset, length)
            if (!chunk || chunk.byteLength !== length) throw new Error(tr('files.chunkIncomplete', '文件分块读取不完整'))
            if (failure !== undefined || (signal && signal.aborted)) return
            await options.saveChunk(offset, chunk)
            completed.set(offset, offset + length)
            while (completed.has(contiguousOffset)) {
              const next = completed.get(contiguousOffset)
              completed.delete(contiguousOffset)
              contiguousOffset = next
            }
            if (typeof options.onContiguousDone === 'function') options.onContiguousDone(contiguousOffset)
            if (typeof options.onChunkDone === 'function') options.onChunkDone(chunk.byteLength)
          } catch (error) {
            failure ??= error
            throw error
          }
        }
      }
      const outcomes = await Promise.allSettled(Array.from({ length: Math.max(1, windowSize) }, worker))
      if (signal && signal.aborted) return { outcome: 'cancelled', contiguous: contiguousOffset }
      for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason
      return { outcome: 'completed', contiguous: contiguousOffset }
    }

    function filesThrottle(callback, intervalMs = 120) {
      let lastAt = -Infinity
      return (force = false) => {
        const now = Date.now()
        if (!force && now - lastAt < intervalMs) return
        lastAt = now
        callback()
      }
    }

    const iconFolder = () => icon(14, [h('path', { d: 'M3 7.4A1.7 1.7 0 0 1 4.7 5.7h3.9l1.8 2.1h7.9A1.7 1.7 0 0 1 20 9.5v7.8a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 17.3V7.4z' })])
    const iconFileGlyph = () => icon(14, [h('path', { d: 'M6.2 3.5h7.1l4.5 4.5v12.5H6.2z' }), h('path', { d: 'M13.3 3.5V8h4.5' })])
    const iconUpload = () => icon(14, [h('path', { d: 'M12 16V4' }), h('polyline', { points: '6 10 12 4 18 10' }), h('line', { x1: 4, y1: 20, x2: 20, y2: 20 })])
    const iconFolderPlus = () => icon(14, [h('path', { d: 'M3 7.4A1.7 1.7 0 0 1 4.7 5.7h3.9l1.8 2.1h7.9A1.7 1.7 0 0 1 20 9.5v7.8a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 17.3V7.4z' }), h('line', { x1: 12, y1: 12, x2: 12, y2: 17 }), h('line', { x1: 9.5, y1: 14.5, x2: 14.5, y2: 14.5 })])

    function nativeFileIcon(name, size = 16) {
      const FileTypeIcon = primitives && primitives.FileTypeIcon
      if (typeof FileTypeIcon === 'function') {
        return h(FileTypeIcon, { kind: primitives.classifyFileType(name), size, style: { flexShrink: 0 } })
      }
      return iconFileGlyph()
    }

    function nativeFolderIcon(expanded, size = 16) {
      const Open = primitives && primitives.IconFolderOpenRegular
      const Closed = primitives && primitives.IconFolderCloseRegular
      if (typeof Open === 'function' && typeof Closed === 'function') {
        return h(expanded ? Open : Closed, { size, style: { flexShrink: 0, opacity: 0.86 } })
      }
      return iconFolder()
    }

    const FILES_LANGUAGE_BY_EXT = {
      js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
      ts: 'typescript', tsx: 'tsx', py: 'python', rb: 'ruby', go: 'go', rs: 'rust',
      java: 'java', kt: 'kotlin', kts: 'kotlin', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp',
      cs: 'csharp', php: 'php', sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'fish',
      ps1: 'powershell', sql: 'sql', json: 'json', jsonc: 'json', yml: 'yaml', yaml: 'yaml',
      toml: 'toml', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'bash', properties: 'ini',
      css: 'css', scss: 'scss', less: 'less', html: 'html', htm: 'html', xml: 'xml', svg: 'xml',
      vue: 'vue', svelte: 'svelte', diff: 'diff', patch: 'diff', dockerfile: 'dockerfile',
      makefile: 'makefile', lua: 'lua', dart: 'dart', swift: 'swift', scala: 'scala', r: 'r',
      graphql: 'graphql', gql: 'graphql', proto: 'protobuf', tex: 'latex', csv: 'csv',
    }

    function filesLanguageOf(name) {
      const ext = filesExtension(name)
      if (FILES_LANGUAGE_BY_EXT[ext]) return FILES_LANGUAGE_BY_EXT[ext]
      const base = String(name || '').toLowerCase()
      if (base === 'dockerfile') return 'dockerfile'
      if (base === 'makefile') return 'makefile'
      return ''
    }

    const FILES_MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdx', 'mdown', 'mkd']

    function splitFrontmatter(source) {
      const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(source)
      if (!match) return { body: source, source: undefined }
      return { body: source.slice(match[0].length), source: match[1] }
    }

    /**
     * Split delimited text into rows and cells. Handles quoted fields (with
     * doubled quotes and embedded newlines), CRLF, and a trailing newline. The
     * reader is bounded so a pathological file cannot stall the renderer.
     */
    function parseDelimitedTable(source, separator) {
      const text = String(source || '').replace(/^\uFEFF/, '')
      const rows = []
      let row = []
      let cell = ''
      let quoted = false
      let index = 0
      const pushCell = () => { row.push(cell); cell = '' }
      const pushRow = () => {
        pushCell()
        rows.push(row)
        row = []
        return rows.length <= FILES_TABLE_MAX_ROWS
      }
      while (index < text.length) {
        const char = text[index]
        if (quoted) {
          if (char === '"') {
            if (text[index + 1] === '"') { cell += '"'; index += 2; continue }
            quoted = false
            index += 1
            continue
          }
          cell += char
          index += 1
          continue
        }
        if (char === '"' && cell === '') { quoted = true; index += 1; continue }
        if (char === separator) { pushCell(); index += 1; continue }
        if (char === '\r') { index += 1; continue }
        if (char === '\n') {
          if (!pushRow()) return { rows, truncated: true }
          index += 1
          continue
        }
        cell += char
        index += 1
      }
      if (cell !== '' || row.length > 0) pushRow()
      return { rows, truncated: rows.length > FILES_TABLE_MAX_ROWS }
    }

    /** Present a parsed table: header row plus a bounded body for rendering. */
    function buildDelimitedTable(source, separator) {
      const parsed = parseDelimitedTable(source, separator)
      const rows = parsed.rows
      if (rows.length === 0) return null
      const columnCount = Math.min(FILES_TABLE_MAX_COLUMNS, rows.reduce((max, cells) => Math.max(max, cells.length), 0))
      const visible = rows.length > FILES_TABLE_MAX_ROWS ? rows.slice(0, FILES_TABLE_MAX_ROWS) : rows
      const rowsTruncated = parsed.truncated || rows.length > visible.length
      const columnsTruncated = rows.some((cells) => cells.length > columnCount)
      return {
        header: visible[0].slice(0, columnCount),
        body: visible.slice(1).map((cells) => cells.slice(0, columnCount)),
        columnCount,
        rowCount: rows.length,
        /** Data rows, i.e. everything after the header line. */
        dataRowCount: Math.max(0, rows.length - 1),
        rowsTruncated,
        columnsTruncated,
        truncated: rowsTruncated || columnsTruncated,
      }
    }

    /** Read the opener's navigation params from a tab's framework information. */
    function tabParamsOf(info) {
      if (!info || !info.tab) return undefined
      const navigation = info.tab.navigation
      if (!navigation) return undefined
      try {
        const snapshot = typeof navigation.getSnapshot === 'function' ? navigation.getSnapshot() : navigation
        return snapshot && snapshot.params
      } catch {
        return undefined
      }
    }

    /** One file preview tab body: read-only reader for a remote file (SFTP). */
    function RemoteFileViewer(props) {
      const t = props.t ?? ((key) => key)
      const params = props.params || {}
      const server = params.server || ''
      const path = params.path || ''
      const name = params.name || baseNameOf(path) || ''
      const [content, setContent] = useState('')
      const [binary, setBinary] = useState(false)
      const [imageUrl, setImageUrl] = useState('')
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [meta, setMeta] = useState(null)
      const [wrap, setWrap] = useState(true)
      const [markdownSource, setMarkdownSource] = useState(false)
      const [tableSource, setTableSource] = useState(false)
      const [imageSource, setImageSource] = useState(false)
      /** Workbench preview passes onClose; the sidebar preview tab does not. */
      const onClose = typeof props.onClose === 'function' ? props.onClose : null

      const load = useCallback(async () => {
        if (!server || !path) { setError(t('files.viewerNoParams')); return }
        setLoading(true)
        setError('')
        setImageUrl('')
        try {
          const mime = FILES_IMAGE_TYPES[filesExtension(name)]
          if (mime) {
            const body = await post('/sftp/read', { ref: server, path, base64: true, maxBytes: 5 * 1024 * 1024 })
            const result = body.result || {}
            setMeta({ size: result.size, truncated: result.truncated === true })
            if (result.base64) {
              setImageUrl(`data:${mime};base64,${result.base64}`)
              setBinary(false)
              // SVG is text, so keep its source available for the source view;
              // raster payloads are never decoded into text.
              setContent(filesExtension(name) === 'svg' ? decodeBase64Text(result.base64) : '')
              setImageSource(false)
            } else { setBinary(true); setContent(''); setError(t('files.viewerBinary')) }
          } else {
            const body = await post('/sftp/read', { ref: server, path, maxBytes: 1024 * 1024 })
            const result = body.result || {}
            setMeta({ size: result.size, truncated: result.truncated === true })
            if (result.binary) { setBinary(true); setContent(''); setError(t('files.viewerBinary')) }
            else { setBinary(false); setContent(result.content || '') }
          }
        } catch (cause) {
          const message = messageOf(cause)
          // A directory (or a link to one) cannot be read as a file; say so in
          // plain language instead of surfacing the raw filesystem error.
          setError(/EISDIR|is a directory|illegal operation on a directory|not a regular file/i.test(message)
            ? t('files.viewerDirectory')
            : message)
        } finally {
          setLoading(false)
        }
      }, [server, path, name, t])

      useEffect(() => { void load() }, [load])

      const lines = content ? content.split('\n') : []
      const extension = filesExtension(name)
      const isMarkdown = FILES_MARKDOWN_EXTENSIONS.includes(extension)
      const tableSeparator = FILES_TABLE_TYPES[extension]
      const isTable = Boolean(tableSeparator) && !binary && Boolean(content)
      const table = isTable && !tableSource ? buildDelimitedTable(content, tableSeparator) : null
      const isTextImage = extension === 'svg'
      const showImage = Boolean(imageUrl) && !(isTextImage && imageSource)
      const byteTruncated = meta && meta.truncated === true
      const truncatedHint = byteTruncated
        ? tr('files.viewerTruncated', '文件较大，这里只显示开头一部分。')
        : ''
      /** A clipped bitmap/svg payload cannot be decoded, so say so instead of rendering a broken image. */
      const imageTruncated = showImage && byteTruncated
      const MarkdownText = primitives && primitives.MarkdownText
      const CodeBlock = primitives && primitives.CodeBlock
      const markdownLabels = {
        code: {
          copyLabel: t('files.copy'),
          copiedLabel: t('files.copied'),
          toolbarLabels: { codeLabel: t('files.code'), wrapLabel: t('files.wrap'), unwrapLabel: t('files.unwrap') },
        },
        footnotes: t('files.footnotes'),
      }
      const markdownParts = isMarkdown ? splitFrontmatter(content) : { body: content, source: undefined }
      const toolbar = (label, glyph, onClick) => h('button', {
        className: 'dsh-ssh-workbench-iconbtn',
        style: panelUi.iconButton,
        title: label,
        'aria-label': label,
        onClick,
      }, glyph)
      return h('div', {
        style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, fontSize: 'var(--dsh-content-font-size-secondary, 13px)', background: 'transparent' },
        'data-sdh-file-viewer': path,
      },
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', gap: 8, height: 38, flex: 'none', boxSizing: 'border-box',
            padding: '0 6px 0 16px', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
          },
        },
          h('span', { style: { flexShrink: 0, display: 'inline-flex' } }, nativeFileIcon(name)),
          h('span', {
            title: path,
            style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13 },
          }, name),
          meta && meta.size != null ? h('span', { style: { ...panelUi.fieldLabel, flexShrink: 0 } }, filesFormatBytes(meta.size)) : null,
          byteTruncated
            ? h('span', {
                title: truncatedHint,
                style: { ...panelUi.fieldLabel, flexShrink: 0, color: 'var(--dsw-alias-state-warning-primary, inherit)' },
              }, t('files.truncated'))
            : null,
          isMarkdown && !binary && !imageUrl && MarkdownText
            ? h('button', {
                className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, flexShrink: 0 },
                onClick: () => setMarkdownSource((value) => !value),
              }, markdownSource ? t('files.previewMode') : t('files.sourceMode'))
            : null,
          isTable
            ? h('button', {
                className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, flexShrink: 0 },
                onClick: () => setTableSource((value) => !value),
              }, tableSource ? t('files.tableMode') : t('files.sourceMode'))
            : null,
          isTextImage && imageUrl
            ? h('button', {
                className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, flexShrink: 0 },
                onClick: () => setImageSource((value) => !value),
              }, imageSource ? t('files.imageMode') : t('files.sourceMode'))
            : null,
          !isMarkdown && !binary && !showImage && !table ? toolbar(wrap ? t('files.unwrap') : t('files.wrap'), icon(12, [h('line', { x1: 3, y1: 6, x2: 21, y2: 6 }), h('line', { x1: 3, y1: 12, x2: 21, y2: 12 }), h('line', { x1: 3, y1: 18, x2: 15, y2: 18 })]), () => setWrap((value) => !value)) : null,
          toolbar(t('files.refresh'), refreshingIcon(), load),
          onClose
            ? toolbar(t('common.close'), icon(12, [h('path', { d: 'M18 6L6 18' }), h('path', { d: 'M6 6l12 12' })]), onClose)
            : null,
        ),
        h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto', background: 'transparent' } },
          loading ? h('div', { style: { padding: '24px 12px', color: 'var(--dsw-alias-label-tertiary, inherit)' } }, t('files.viewerLoading')) : null,
          error ? h('div', { role: 'alert', style: { padding: '18px 12px', color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
          imageTruncated
            ? h('div', { style: { padding: '18px 14px', color: 'var(--dsw-alias-label-secondary, inherit)' } }, tr('files.viewerImageTruncated', '图片超过预览上限，无法完整显示；请下载后查看。'))
            : showImage
              ? h('div', { style: { padding: 12, display: 'flex', justifyContent: 'center' } }, h('img', { src: imageUrl, alt: name, style: { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' } }))
              : null,
          !loading && !error && !imageTruncated && !showImage && !binary
            ? (table
                ? h('div', { style: { padding: 12, overflow: 'auto' }, 'data-sdh-table-preview': path },
                    h('table', {
                      style: {
                        borderCollapse: 'collapse', fontSize: 'var(--dsh-code-font-size, 12px)',
                        fontFamily: 'var(--ds-font-family-code)', width: '100%',
                      },
                    },
                      h('thead', null,
                        h('tr', null, table.header.map((cell, index) => h('th', {
                          key: index,
                          style: {
                            textAlign: 'left', fontWeight: 500, whiteSpace: 'nowrap', padding: '4px 10px',
                            borderBottom: '0.5px solid var(--dsw-alias-border-l2, #ddd)',
                            color: 'var(--dsw-alias-label-primary, inherit)',
                            position: 'sticky', top: 0, background: 'var(--dsw-specific-menu, transparent)',
                          },
                        }, cell))),
                      ),
                      h('tbody', null,
                        table.body.map((cells, rowIndex) => h('tr', { key: rowIndex },
                          cells.map((cell, cellIndex) => h('td', {
                            key: cellIndex,
                            style: {
                              padding: '3px 10px', whiteSpace: 'nowrap', maxWidth: 320, overflow: 'hidden',
                              textOverflow: 'ellipsis', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #eee)',
                              color: 'var(--dsw-alias-label-secondary, inherit)',
                            },
                          }, cell))),
                        ),
                      ),
                    ),
                    table.truncated
                      ? h('div', { style: { paddingTop: 8, ...panelUi.fieldLabel } },
                          table.rowsTruncated && table.columnsTruncated
                            ? tr('files.tableTruncatedBoth', '表格较大，只显示前 {rows} 行、前 {columns} 列。')
                                .replace('{rows}', String(FILES_TABLE_MAX_ROWS))
                                .replace('{columns}', String(FILES_TABLE_MAX_COLUMNS))
                            : table.rowsTruncated
                              ? tr('files.tableTruncatedRows', '表格较大，只显示前 {rows} 行。')
                                  .replace('{rows}', String(FILES_TABLE_MAX_ROWS))
                              : tr('files.tableTruncatedColumns', '表格较宽，只显示前 {columns} 列。')
                                  .replace('{columns}', String(FILES_TABLE_MAX_COLUMNS)))
                      : null,
                  )
                : isMarkdown && !markdownSource && MarkdownText != null
                ? h('div', {
                    style: { padding: '12px 16px', fontSize: 'var(--dsh-content-font-size, 14px)', lineHeight: 1.6, color: 'var(--dsw-alias-label-primary, inherit)' },
                    'data-sdh-markdown-preview': '',
                  },
                    markdownParts.source !== undefined
                      ? h('pre', {
                          style: {
                            margin: '0 0 12px', padding: 12, borderRadius: 'var(--dsw-radius-sm)', overflowX: 'auto',
                            background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06))',
                            border: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
                            fontSize: 'var(--dsh-code-font-size, 11px)', lineHeight: 1.6, whiteSpace: 'pre-wrap',
                          },
                        }, markdownParts.source)
                      : null,
                    h(MarkdownText, { text: markdownParts.body, streaming: false, labels: markdownLabels }),
                  )
                : typeof CodeBlock === 'function'
                  ? h(CodeBlock, {
                      code: content,
                      lang: filesLanguageOf(name),
                      streaming: false,
                      wrap,
                      lineNumbers: true,
                      copyLabel: t('files.copy'),
                      copiedLabel: t('files.copied'),
                      toolbarLabels: { codeLabel: t('files.code'), wrapLabel: t('files.wrap'), unwrapLabel: t('files.unwrap') },
                    })
                  : h('div', { style: { display: 'flex', fontFamily: 'var(--ds-font-family-code)', fontSize: 'var(--dsh-code-font-size, 11px)', lineHeight: '19px' } },
                      h('div', { style: { flexShrink: 0, padding: '6px 8px 6px 10px', textAlign: 'right', color: 'var(--dsw-alias-label-tertiary, inherit)', userSelect: 'none', borderRight: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)' } },
                        lines.map((_, index) => h('div', { key: index }, String(index + 1))),
                      ),
                      h('pre', { style: { margin: 0, padding: '6px 12px', flex: 1, minWidth: 0, whiteSpace: 'pre', color: 'var(--dsw-alias-label-primary, inherit)' } },
                        lines.map((line, index) => h('div', { key: index }, line)),
                      ),
                    ))
            : null,
        ),
        h('div', {
          style: {
            flex: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px',
            borderTop: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)', fontSize: 12, lineHeight: '18px',
            color: 'var(--dsw-alias-label-tertiary, inherit)',
          },
        },
          h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, path),
          // A clipped image has no meaningful line count, so the footer stays bare.
          imageTruncated
            ? null
            : h('span', { style: { flexShrink: 0 } }, table
              ? (byteTruncated
                  ? tr('files.tableRowsPartial', '前 {n} 行 · {columns} 列')
                      .replace('{n}', String(table.dataRowCount))
                      .replace('{columns}', String(table.columnCount))
                  : tr('files.tableRows', '{n} 行 · {columns} 列')
                      .replace('{n}', String(table.dataRowCount))
                      .replace('{columns}', String(table.columnCount)))
              : truncatedHint
                ? tr('files.linesPartial', '前 {n} 行').replace('{n}', String(lines.length))
                : tr('files.lines', '{n} 行').replace('{n}', String(lines.length))),
        ),
      )
    }

    function RemoteFileViewerTabBody(props) {
      const useTabInfo = props.useTabInfo
      if (typeof useTabInfo !== 'function') return h(RemoteFileViewer, { ...props, params: undefined })
      return h(RemoteFileViewerWithHooks, { ...props, useTabInfo })
    }

    function RemoteFileViewerWithHooks(props) {
      const info = props.useTabInfo()
      const params = tabParamsOf(info)
      return h(RemoteFileViewer, { ...props, params })
    }

    function RemoteFileTabTitle(props) {
      const useTabInfo = props.useTabInfo
      if (typeof useTabInfo !== 'function') return h('span', null, props.t ? props.t('files.viewerTitle') : '文件')
      return h(RemoteFileTabTitleLive, { ...props, useTabInfo })
    }

    function RemoteFileTabTitleLive(props) {
      const info = props.useTabInfo()
      const params = tabParamsOf(info) || {}
      const name = params.name || baseNameOf(params.path) || props.t('files.viewerTitle')
      return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
        nativeFileIcon(name),
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
      )
    }

    /** Server glyph for the @ menu: the same official link icon as the SSH card. */
    function SshServerMenuIcon(props) {
      const size = props?.size ?? 14
      const LinkIcon = primitives && primitives.IconLinkOutlineRegular
      return h('span', { style: { display: 'inline-flex', color: 'var(--dsw-alias-state-business-primary)' } },
        LinkIcon != null ? h(LinkIcon, { size }) : h(ServersTabArtwork, { size }),
      )
    }

    const iconArrowLeft = () => icon(14, [h('line', { x1: 19, y1: 12, x2: 5, y2: 12 }), h('polyline', { points: '12 5 5 12 12 19' })])
    const iconHome = () => icon(14, [h('path', { d: 'M4 10.5 12 4l8 6.5' }), h('path', { d: 'M6.5 9.5V20h11V9.5' })])
    const iconArrowUp16 = () => icon(16, [h('line', { x1: 12, y1: 19, x2: 12, y2: 5 }), h('polyline', { points: '5 12 12 5 19 12' })])
    const iconFolderOpen = () => icon(14, [
      h('path', { d: 'M3 7.4A1.7 1.7 0 0 1 4.7 5.7h3.9l1.8 2.1h7.9A1.7 1.7 0 0 1 20 9.5v7.8a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 17.3V7.4z' }),
    ])
    const iconRightUp = () => icon(14, [
      h('path', { d: 'M8 17 17 8' }),
      h('polyline', { points: '9.5 8 17 8 17 15.5' }),
    ])
    const iconMore = () => icon(14, [
      h('circle', { cx: 5, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
      h('circle', { cx: 12, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
      h('circle', { cx: 19, cy: 12, r: 1.4, fill: 'currentColor', stroke: 'none' }),
    ])
    const iconHistory = () => icon(14, [
      h('path', { d: 'M3.5 12a8.5 8.5 0 1 0 2.6-6.1' }),
      h('polyline', { points: '3 3.5 3 8 7.5 8' }),
      h('polyline', { points: '12 7.5 12 12.5 15.5 14.5' }),
    ])
    /** At-sign: "reference this entry in the conversation". */
    const iconAt = () => icon(14, [
      h('circle', { cx: 12, cy: 12, r: 4 }),
      h('path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8' }),
    ])
    /** Terminal window: "open an interactive session for this resource". */
    const iconTerminal = () => icon(14, [
      h('rect', { x: 2.5, y: 4, width: 19, height: 16, rx: 2 }),
      h('polyline', { points: '6.5 9 9.5 12 6.5 15' }),
      h('line', { x1: 12, y1: 15, x2: 17, y2: 15 }),
    ])
    /** Rows: the list layout. */
    const iconList = () => icon(15, [
      h('line', { x1: 8, y1: 6.5, x2: 20, y2: 6.5 }),
      h('line', { x1: 8, y1: 12, x2: 20, y2: 12 }),
      h('line', { x1: 8, y1: 17.5, x2: 20, y2: 17.5 }),
      h('line', { x1: 4, y1: 6.5, x2: 4.01, y2: 6.5 }),
      h('line', { x1: 4, y1: 12, x2: 4.01, y2: 12 }),
      h('line', { x1: 4, y1: 17.5, x2: 4.01, y2: 17.5 }),
    ])
    /** Four rounded cells: the grid layout. */
    const iconGrid = () => icon(15, [
      h('rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.6 }),
      h('rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.6 }),
      h('rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.6 }),
      h('rect', { x: 13.5, y: 13.5, width: 7, height: 7, rx: 1.6 }),
    ])

    function saveBytesAsFile(bytes, fileName, mime) {
      const blob = new Blob([bytes], { type: mime || 'application/octet-stream' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    }


    /**
     * Reveal one Host-local path in Finder/Explorer. Prefer DSH's native
     * `desktopFiles` service (it works for files and folders and picks the
     * platform's own file manager); fall back to the Host's `open-in-app`
     * catalog for older hosts. Only Host paths resolve here, so callers gate
     * this to local browsing.
     */
    async function revealHostPath(path) {
      if (typeof path !== 'string' || !path) return false
      const remote = desktopFilesRemote
      if (remote && typeof remote.open === 'function') {
        try {
          const result = await remote.open({ path, action: 'reveal' })
          if (result && result.ok === true) return true
        } catch { /* fall back to the directory catalog */ }
      }
      return launchHostApplication(defaultFileManagerId(), path)
    }

    /** Launch one catalog application for an absolute Host path. */
    async function launchHostApplication(appId, path) {
      if (typeof appId !== 'string' || !appId || typeof path !== 'string' || !path) return false
      try {
        const response = await fetch(apiPath('/open-in-app/open'), {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ app: appId, path }),
        })
        return response.ok
      } catch {
        return false
      }
    }

    /** File-manager id from a Host catalog, used only for the legacy reveal path. */
    function defaultFileManagerId() {
      const platform = typeof navigator !== 'undefined' ? String(navigator.platform || '') : ''
      return /win/i.test(platform) ? 'explorer' : FILE_MANAGER_APPS[0]
    }

    /**
     * OS file-association metadata for one Host path, or null when the native
     * `desktopFiles` service is unavailable. Entries are
     * `{ id, name, default, icon }` exactly as the native file rows use them.
     */
    async function loadHostFileApplications(path) {
      const remote = desktopFilesRemote
      if (!remote || typeof remote.applications !== 'function') return null
      try {
        const result = await remote.applications({ path })
        if (result && result.ok === true && Array.isArray(result.value)) {
          return result.value.filter((app) => app && typeof app.id === 'string' && typeof app.name === 'string')
        }
      } catch { /* unavailable carrier reads as no association list */ }
      return null
    }

    /**
     * Open (or reveal) one Host file through the OS association list. `id`
     * selects an explicit handler; without it the OS default handles the file.
     */
    async function openHostFile(path, options) {
      const remote = desktopFilesRemote
      if (!remote || typeof remote.open !== 'function') return false
      try {
        const request = options && options.reveal === true
          ? { path, action: 'reveal' }
          : { path, ...(options && options.id ? { application: options.id } : {}) }
        const result = await remote.open(request)
        return !!(result && result.ok === true)
      } catch {
        return false
      }
    }

    /**
     * The Host's installed application catalog, in Host order. DSH 0.3 serves
     * it from `/open-in-app/apps`; older hosts answered through the Session
     * Remote, which is still tried first so a downgrade keeps working.
     */
    async function loadHostApplications(t) {
      const session = sessionRemote
      if (session && typeof session.workspacePathApplications === 'function') {
        try {
          const result = await session.workspacePathApplications({ path: '/' })
          if (result && result.ok === true && Array.isArray(result.value)) {
            return result.value.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
          }
        } catch { /* fall through to the 0.3 route */ }
      }
      try {
        // The catalog lives at the Host root, not under this plugin's prefix,
        // so it bypasses apiPath(): the desktop carrier would prepend /api.
        const response = await fetch('/open-in-app/apps', { credentials: 'same-origin' })
        if (!response.ok) return []
        const body = await response.json()
        const ids = Array.isArray(body?.apps) ? body.apps : []
        // Keep the Host's order and its file manager entry: the first app is
        // the native control's default, which is Finder on macOS and Explorer
        // on Windows. Hiding Finder was what made the default VS Code.
        return ids
          .filter((id, index) => typeof id === 'string' && id && ids.indexOf(id) === index)
          .map((id) => ({
            id,
            name: hostApplicationName(id, t),
            icon: `/open-in-app/icon/${encodeURIComponent(id)}`,
          }))
          .map((app, index) => (index === 0 ? { ...app, default: true } : app))
      } catch {
        return []
      }
    }

    /**
     * Open one local directory with the catalog's default application. The
     * Host's open route validates the id; files use the OS association list
     * instead because that route accepts directories only.
     */
    async function openHostEntryInApp(entry) {
      if (entry && entry.type === 'file') {
        const apps = await loadHostFileApplications(entry.path)
        const preferred = apps ? (apps.find((app) => app.default === true) || apps[0]) : null
        if (preferred && await openHostFile(entry.path, { id: preferred.id })) return true
        return openHostFile(entry.path)
      }
      const list = await loadHostApplications(t)
      const target = list.find((app) => app.default === true) || list.find((app) => app.id === 'finder') || list[0]
      if (target && await launchHostApplication(target.id, entry.path)) return true
      return revealHostPath(entry.path)
    }

    /** Catalog ids that mean "show it in the file manager" rather than "open it". */
    const FILE_MANAGER_APPS = ['finder', 'explorer']

    /**
     * Display name for one catalog id. The Host's app list is ids only, so the
     * label comes from the caller's dictionary: passing `t` in keeps this
     * module-level helper free of component scope.
     */
    function hostApplicationName(id, t) {
      const label = (key, fallback) => (typeof t === 'function' ? t(key) : fallback)
      const known = {
        finder: label('files.appFinder', 'Finder'),
        explorer: label('files.appExplorer', 'File Explorer'),
        filemanager: label('files.appFileManager', 'File Manager'),
        terminal: label('files.appTerminal', 'Terminal'),
        vscode: 'VS Code',
        github: 'GitHub Desktop',
        iterm: 'iTerm',
        xcode: 'Xcode',
      }
      return known[id] ?? id
    }

    /**
     * Workspace-wide search backed by the Host's ripgrep pass. Matches are
     * `/`-joined paths relative to the session workspace root.
     */
    async function searchHostWorkspace(sessionId, request) {
      const files = workspaceFilesRemote
      if (!files || typeof files.search !== 'function') return null
      try {
        const result = await files.search(sessionId, request)
        if (!result || result.ok !== true) return null
        return result.value || null
      } catch {
        return null
      }
    }

    /**
     * Native file rows expose the official `contextMenu` target family, so the
     * DSH context menu service resolves our actions the same way it resolves
     * workspace and document-preview files. The captured value carries only
     * JSON-safe row facts plus the id of the live panel that owns the handlers.
     */
    const FILES_MENU_TARGET = `${NS}.file`
    let filesMenuSeq = 0
    /** Panel id → mutable box `{ menuActions }` filled on every render. */
    const filesMenuPanels = new Map()

    function filesMenuEntryOf(value) {
      if (value == null || typeof value !== 'object') return null
      const path = typeof value.path === 'string' ? value.path : ''
      if (!path) return null
      return {
        path,
        name: typeof value.name === 'string' ? value.name : baseNameOf(path),
        type: value.type === 'dir' ? 'dir' : 'file',
        size: Number.isFinite(value.size) ? value.size : 0,
      }
    }

    /** Build the menu actions for one captured row from its live panel. */
    async function resolveFilesMenuActions(value) {
      const panelId = value && typeof value.panel === 'string' ? value.panel : ''
      // The map stores the box itself, so the handlers sit directly on it.
      const box = panelId ? filesMenuPanels.get(panelId) : null
      if (!box || typeof box.menuActions !== 'function') return []
      try {
        return (await box.menuActions(value)) || []
      } catch {
        return []
      }
    }

    function RemoteFilesPanel(props) {
      // Hierarchical browser (Luminax `remote-file-tree` behaviour) rendered in
      // the native Files chrome: one directory per view, breadcrumb navigation,
      // back/home/up, upload/download/copy transfers, rename/delete/copy-path,
      // transfer history and upload resume.
      const t = props.t ?? ((key) => key)
      ensurePanelStyle()
      /** Workbench mode: the owner picks the resource and hides this picker. */
      const controlledServer = typeof props.controlledServer === 'string' ? props.controlledServer : undefined
      const hideServerPicker = props.hideServerPicker === true
      const localMode = props.localMode === true
      const initialPath = typeof props.initialPath === 'string' && props.initialPath ? props.initialPath : '/'
      const navRoot = typeof props.rootPath === 'string' && props.rootPath ? props.rootPath : '/'
      const rootLabel = typeof props.rootLabel === 'string' && props.rootLabel ? props.rootLabel : (navRoot === '/' ? '/' : navRoot)
      const lockRoot = props.lockRoot === true
      /**
       * Local hierarchy page: it browses the Host's own disk, so uploads, new
       * folders and the transfer log — which exist for slow remote copies —
       * only add noise. The page keeps navigation, refresh, hidden files and
       * gains "open in app" instead.
       */
      const localChrome = localMode && props.openNative === true
      /**
       * The hierarchy page asks the Host for the session workspace root. Local
       * file routes use this id to scope the browser to that workspace instead
       * of the workbench's localRoot (Windows workspaces may live elsewhere).
       */
      const localSession = localMode && typeof props.sessionId === 'string' && props.sessionId ? props.sessionId : undefined
      // Transfer handles take precedence over a workspace session id. Adding
      // the workspace session to chunk/close requests would make the Host
      // resolve a different local adapter than the one that opened the handle.
      const filesPost = (path, payload, options) => post(path, localSession && !Object.hasOwn(payload ?? {}, 'session') ? { session: localSession, ...payload } : payload, options)
      const withinRoot = (value) => isWithinFilePath(value, navRoot)
      const [servers, setServers] = useState([])
      const [server, setServer] = useState(localMode ? (controlledServer ?? LOCAL_REF) : (controlledServer ?? ''))
      const [dir, setDir] = useState(initialPath)
      const [backStack, setBackStack] = useState([])
      const [entries, setEntries] = useState([])
      const [loading, setLoading] = useState(false)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [editingPath, setEditingPath] = useState(false)
      const [pathDraft, setPathDraft] = useState('')
      const [menuOpen, setMenuOpen] = useState(false)
      const [dialog, setDialog] = useState(null)
      const [renameTarget, setRenameTarget] = useState(null)
      const [renameValue, setRenameValue] = useState('')
      /** Pending rename that hit an existing destination; awaiting overwrite confirmation. */
      const [renameOverwrite, setRenameOverwrite] = useState(null)
      const [deleteTarget, setDeleteTarget] = useState(null)
      const [rowMenuPath, setRowMenuPath] = useState('')
      const [conflict, setConflict] = useState(null)
      const [transfer, setTransfer] = useState(null)
      const [historyOpen, setHistoryOpen] = useState(false)
      const [records, setRecords] = useState(transferStore.read)
      const [volatileHistory, setVolatileHistory] = useState(false)
      useEffect(() => transferStore.subscribe((rows, volatile) => { setRecords(rows); setVolatileHistory(volatile) }), [])
      const [discardTarget, setDiscardTarget] = useState(null)
      const uploadInputRef = useRef(null)
      const uploadIntent = useRef(null)
      const resourceId = servers.find(row => row.id === server || row.name === server)?.id || server
      const target = { server: controlledServer ?? server, dir, session: localSession, resourceId }
      const currentTarget = useRef(target)
      currentTarget.current = target
      const [showHidden, setShowHidden] = useState(() => {
        try { return window.localStorage.getItem('dsh-ssh-workbench.files.showHidden') === '1' } catch { return false }
      })
      /** 'list' or 'grid'; shared by every mount, so the choice follows the user. */
      const [viewMode, setViewMode] = useState(() => {
        try { return window.localStorage.getItem('dsh-ssh-workbench.files.viewMode') === 'grid' ? 'grid' : 'list' } catch { return 'list' }
      })
      /** Grid thumbnails for the current directory: path -> {url} | {failed:true}. */
      const [thumbs, setThumbs] = useState({})
      const thumbsRef = useRef({})
      /** Bumped whenever the panel moves: queued or in-flight reads become stale. */
      const thumbSeqRef = useRef(0)
      const thumbPendingRef = useRef(new Set())
      const thumbActiveRef = useRef(0)
      const thumbQueueRef = useRef([])
      const thumbEntriesRef = useRef(new Map())
      const thumbObserverRef = useRef(null)
      const thumbGridRef = useRef(null)
      const enqueueThumbRef = useRef(null)

      const markThumb = (seq, filePath, value) => {
        if (seq !== thumbSeqRef.current) {
          if (value && typeof value.url === 'string') URL.revokeObjectURL(value.url)
          return
        }
        thumbsRef.current[filePath] = value
        setThumbs({ ...thumbsRef.current })
      }

      const loadThumb = async (job) => {
        const { entry, seq } = job
        const mime = FILES_IMAGE_TYPES[filesExtension(entry.name)]
        if (!mime) { markThumb(seq, entry.path, { failed: true }); return }
        try {
          const body = await filesPost('/sftp/read', { ref: server, path: entry.path, base64: true, maxBytes: FILES_THUMB_MAX_BYTES })
          const result = body && body.result
          if (seq !== thumbSeqRef.current) return
          // Truncated bytes cannot decode; oversize files keep their icon.
          if (!result || result.truncated === true || typeof result.base64 !== 'string' || !result.base64) {
            markThumb(seq, entry.path, { failed: true })
            return
          }
          const binary = atob(result.base64)
          const bytes = new Uint8Array(binary.length)
          for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
          markThumb(seq, entry.path, { url: URL.createObjectURL(new Blob([bytes], { type: mime })) })
        } catch {
          markThumb(seq, entry.path, { failed: true })
        }
      }

      const pumpThumbs = function pump() {
        while (thumbActiveRef.current < FILES_THUMB_CONCURRENCY && thumbQueueRef.current.length > 0) {
          const job = thumbQueueRef.current.shift()
          thumbPendingRef.current.delete(job.entry.path)
          if (job.seq !== thumbSeqRef.current || thumbsRef.current[job.entry.path] !== undefined) continue
          thumbActiveRef.current += 1
          void loadThumb(job).catch(() => {}).finally(() => {
            thumbActiveRef.current -= 1
            pump()
          })
        }
      }

      const enqueueThumb = (entry) => {
        const filePath = entry.path
        if (!filePath || thumbsRef.current[filePath] !== undefined) return
        // Listing data already carries the size, so oversize files never
        // start a download that would only end in a truncated fallback.
        if (Number.isFinite(entry.size) && entry.size > FILES_THUMB_MAX_BYTES) {
          thumbsRef.current[filePath] = { failed: true }
          setThumbs({ ...thumbsRef.current })
          return
        }
        if (thumbPendingRef.current.has(filePath)) return
        thumbPendingRef.current.add(filePath)
        thumbQueueRef.current.push({ entry, seq: thumbSeqRef.current })
        pumpThumbs()
      }

      const observeThumb = (node) => {
        if (node == null) return
        if (thumbObserverRef.current) thumbObserverRef.current.observe(node)
      }

      // Thumbnails belong to one directory: drop the blob URLs whenever the
      // panel moves, so memory stays bounded by what is on screen.
      useEffect(() => {
        const stale = thumbsRef.current
        thumbsRef.current = {}
        thumbSeqRef.current += 1
        thumbPendingRef.current = new Set()
        thumbQueueRef.current = []
        setThumbs({})
        return () => {
          for (const item of Object.values(stale)) {
            if (item && typeof item.url === 'string') URL.revokeObjectURL(item.url)
          }
        }
      }, [server, dir])

      useEffect(() => {
        const map = new Map()
        for (const entry of entries) map.set(entry.path, entry)
        thumbEntriesRef.current = map
      }, [entries])

      useEffect(() => { enqueueThumbRef.current = enqueueThumb })

      // Only grid tiles mount placeholders, so only they schedule reads; the
      // observer preloads a little beyond the viewport as the user scrolls.
      useEffect(() => {
        if (viewMode !== 'grid' || typeof IntersectionObserver === 'undefined') return undefined
        const observer = new IntersectionObserver((records, obs) => {
          for (const record of records) {
            if (!record.isIntersecting) continue
            const node = record.target
            obs.unobserve(node)
            const entry = thumbEntriesRef.current.get(node.getAttribute('data-sdh-thumb-path') || '')
            if (entry) enqueueThumbRef.current(entry)
          }
        }, { root: null, rootMargin: '120px' })
        thumbObserverRef.current = observer
        const root = thumbGridRef.current
        if (root) for (const node of root.querySelectorAll('[data-sdh-thumb-path]')) observer.observe(node)
        return () => { observer.disconnect(); thumbObserverRef.current = null }
      }, [viewMode])
      /** Local hierarchy page only: workspace-wide search driven by ripgrep on the Host. */
      const [searchOpen, setSearchOpen] = useState(false)
      const [query, setQuery] = useState('')
      const [searchState, setSearchState] = useState(null)
      const searchSeqRef = useRef(0)
      /** Local hierarchy page only: the Host's own app list for "open in app". */
      const [hostApps, setHostApps] = useState(null)
      const [appsOpen, setAppsOpen] = useState(false)
      const Menu = primitives && primitives.Menu
      const Toast = primitives && primitives.Toast
      const ChevronIcon = primitives && primitives.IconChevronDownOutlineRegular
      const RefreshIcon = primitives && primitives.IconRefreshOutlineRegular
      /** Newest directory request wins; older responses are discarded (M8/R2). */
      const loadSeqRef = useRef(0)
      const [listingFailed, setListingFailed] = useState(false)
      /**
       * The official context menu resolves rows by target value, so each panel
       * publishes its handlers under a stable id while it is mounted.
       */
      const panelIdRef = useRef('')
      if (!panelIdRef.current) panelIdRef.current = `files-${++filesMenuSeq}`
      const menuBoxRef = useRef({ menuActions: null })
      // Transient row confirmations render through the shell Toast when it is
      // available, so they never reflow the file list.
      const [toast, setToast] = useState(null)
      const toastSeqRef = useRef(0)
      // Publish during render so an already-open menu sees fresh handlers, and
      // re-publish from the effect because StrictMode unmounts once on mount.
      filesMenuPanels.set(panelIdRef.current, menuBoxRef.current)
      useEffect(() => {
        const id = panelIdRef.current
        filesMenuPanels.set(id, menuBoxRef.current)
        return () => { filesMenuPanels.delete(id) }
      }, [])

      useEffect(() => {
        if (localMode) {
          setServers([{ name: LOCAL_REF, id: LOCAL_REF, enabled: true }])
          setServer(LOCAL_REF)
          return
        }
        api('/servers')
          .then((body) => {
            const list = (body.servers || []).filter((entry) => entry.enabled !== false)
            setServers(list)
            // Never pick a server automatically: the header picker asks first.
          })
          .catch((cause) => setError(messageOf(cause)))
      }, [])

      // Workbench owns the resource selection; a change resets navigation so a
      // directory from the previous server never mixes with the new listing.
      useEffect(() => {
        if (controlledServer === undefined) return
        // Drop any response still in flight for the previous selection.
        loadSeqRef.current += 1
        setBackStack([])
        setDir(initialPath)
        setError('')
        setNotice('')
        setServer(controlledServer)
      }, [controlledServer, initialPath])

      const sortEntries = (list) => list.slice().sort((left, right) => {
        if (left.type !== right.type) return left.type === 'dir' ? -1 : 1
        return String(left.name).localeCompare(String(right.name))
      })

      // Directory requests can overlap when navigation outruns the network:
      // only the newest response may land, and only it may clear `loading`.
      const loadDir = useCallback(async (name, path, force = false) => {
        if (!name) return
        const seq = loadSeqRef.current + 1
        loadSeqRef.current = seq
        setListingFailed(false)
        setLoading(true)
        setError('')
        try {
          const body = await filesPost('/sftp/list', { ref: name, path, ...(force ? { refresh: true } : {}) })
          if (seq !== loadSeqRef.current) return
          setEntries(sortEntries(body.result || []))
        } catch (cause) {
          if (seq !== loadSeqRef.current) return
          setListingFailed(true)
          setError(messageOf(cause))
          setEntries([])
        } finally {
          if (seq === loadSeqRef.current) setLoading(false)
        }
      }, [])
      // A stale in-flight listing must not touch state after unmount either.
      useEffect(() => () => { loadSeqRef.current += 1 }, [])

      useEffect(() => {
        if (!server) { setEntries([]); return }
        // Warm the pooled connection while the directory listing is fetched.
        post('/server/warm', { ref: server }).catch(() => {})
        void loadDir(server, dir)
      }, [server, dir, loadDir])

      // Local hierarchy page: the Host's own app list, so "open in app" can
      // offer the same menu as DSH's native split button.
      useEffect(() => {
        if (!localChrome) return undefined
        let live = true
        void loadHostApplications(t).then((list) => { if (live) setHostApps(list) })
        return () => { live = false }
      }, [localChrome, dir])

      // Local hierarchy page: one workspace-wide search per settled query; a
      // newer query aborts the answer of the older one.
      useEffect(() => {
        if (!localChrome || !searchOpen) return undefined
        const text = String(query || '').trim()
        if (!text) {
          searchSeqRef.current += 1
          setSearchState(null)
          return undefined
        }
        if (typeof props.sessionId !== 'string' || !props.sessionId) return undefined
        const seq = searchSeqRef.current + 1
        searchSeqRef.current = seq
        setSearchState({ loading: true, matches: [], truncated: false, incomplete: false })
        const timer = setTimeout(() => {
          void searchHostWorkspace(props.sessionId, {
            query: text,
            excludedPaths: FILES_SEARCH_EXCLUDED,
            includeHidden: showHidden === true,
            respectGitignore: true,
          }).then((answer) => {
            if (seq !== searchSeqRef.current) return
            if (!answer) {
              setSearchState({ loading: false, failed: true, matches: [], truncated: false, incomplete: false })
              return
            }
            setSearchState({
              loading: false,
              failed: false,
              matches: Array.isArray(answer.matches) ? answer.matches : [],
              truncated: answer.truncated === true,
              incomplete: answer.incomplete === true,
            })
          })
        }, 180)
        return () => { clearTimeout(timer) }
      }, [localChrome, searchOpen, query, showHidden, props.sessionId])

      useEffect(() => () => { searchSeqRef.current += 1 }, [])

      const navigate = (next) => {
        const target = String(next || '/').trim() || '/'
        if (target === dir) return
        if (lockRoot && !withinRoot(target)) {
          setError(t('files.outsideRoot'))
          return
        }
        setBackStack((stack) => [...stack, dir])
        setDir(target)
        setNotice('')
      }
      const goBack = () => {
        if (backStack.length === 0) return
        setDir(backStack[backStack.length - 1])
        setBackStack(backStack.slice(0, -1))
      }
      const goUp = () => {
        if (!dir || dir === navRoot) return
        const parent = parentRemotePath(dir) || navRoot
        navigate(isWithinFilePath(parent, navRoot) ? parent : navRoot)
      }
      const goHome = () => navigate(navRoot)
      const beginPathEdit = () => {
        setPathDraft(dir)
        setEditingPath(true)
      }
      const submitPath = () => {
        const next = pathDraft.trim() || '/'
        setEditingPath(false)
        navigate(next)
      }
      const writeClipboard = async (value) => {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(value)
          return
        }
        const area = document.createElement('textarea')
        area.value = value
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        area.remove()
      }
      const copyPathValue = async (value) => {
        try {
          await writeClipboard(value)
          setNotice(t('files.copyPathDone', { path: value }))
        } catch (cause) {
          setError(messageOf(cause))
        }
      }
      const toggleHidden = () => {
        setShowHidden((value) => {
          const next = !value
          try { window.localStorage.setItem('dsh-ssh-workbench.files.showHidden', next ? '1' : '0') } catch { /* storage unavailable */ }
          return next
        })
      }
      const chooseView = (next) => {
        if (next !== 'grid' && next !== 'list') return
        setViewMode(next)
        try { window.localStorage.setItem('dsh-ssh-workbench.files.viewMode', next) } catch { /* storage unavailable */ }
      }
      const openFile = (entry) => {
        const actions = (props.tabInfo && props.tabInfo.tab && props.tabInfo.tab.actions) || props.actions
        // In the takeover of DSH's native files page, use the official
        // resource protocol with an absolute path. DSH 0.4's workspace files
        // authorization rejects workspace-relative paths in this address
        // (path must be absolute), even though the tab is session-scoped.
        if (props.openNative === true && actions && typeof actions.openResource === 'function' && typeof props.sessionId === 'string' && typeof props.rootPath === 'string') {
          const root = String(props.rootPath).replace(/[\\/]+$/, '')
          const full = String(entry.path)
          const rootLower = root.toLowerCase()
          const fullLower = full.toLowerCase()
          const withinRoot = root === ''
            ? /^[\\/]/.test(full)
            : fullLower.startsWith(`${rootLower}/`) || fullLower.startsWith(`${rootLower}\\`)
          if (withinRoot && full) {
            const absolute = full.replace(/\\/g, '/')
            const encoded = absolute.split('/').map((part) => encodeURIComponent(part).replace(/%3A/gi, ':')).join('/')
            const address = `dsh-resource://file/session/${encodeURIComponent(props.sessionId)}/${encoded}`
            const panel = props.tabInfo && props.tabInfo.panel
            if (panel && panel.isFloating !== true && panel.id) actions.openResource(address, { paneId: panel.id })
            else actions.openResource(address)
            return
          }
        }
        if (!actions || typeof actions.openTab !== 'function') {
          setError(t('files.openUnavailable'))
          return
        }
        // The workbench renders its own preview pane from these params; the
        // sidebar host opens a `sdh-file` tab from the same payload.
        actions.openTab('sdh-file', { params: { server, path: entry.path, name: entry.name, type: entry.type } })
      }

      // ── transfer records + progress state ───────────────────────────────
      const pushRecord = fields => {
        const record = filesNewTransferRecord({ targetServer: server, ...fields })
        transferStore.add(record)
        return record
      }
      const patchRecord = transferStore.patch
      const removeRecord = transferStore.remove
      const clearRecords = transferStore.clearCompleted
      const beginTransfer = fields => setTransfer({ startedAt: Date.now(), doneBytes: 0, totalBytes: 0, percent: 0, speed: 0, destination: `${server} · ${dir}`, ...fields })
      const patchTransfer = (patch) => setTransfer((current) => (current ? { ...current, ...patch } : current))
      const endTransfer = () => setTransfer(null)
      const cancelTransfer = () => {
        setTransfer((current) => {
          if (current && typeof current.cancel === 'function') {
            try { current.cancel() } catch { /* cancellation is best effort */ }
          }
          return current
        })
      }
      const transferProgress = (doneBytes, totalBytes, startedAt) => ({
        doneBytes,
        totalBytes,
        percent: filesTransferPercent(doneBytes, totalBytes),
        speed: doneBytes / Math.max(1, (Date.now() - startedAt) / 1000),
      })

      // ── upload conflict dialog bridge ───────────────────────────────────
      const conflictResolver = useRef(null)
      useEffect(() => () => {
        conflictResolver.current?.({ action: 'cancel' })
        conflictResolver.current = null
      }, [server])
      const askConflict = (request) => new Promise((resolve) => {
        conflictResolver.current = resolve
        setConflict({ ...request, applyAll: false, renameMode: false, renameValue: request.suggestedName || request.name })
      })
      const resolveConflict = (decision) => {
        const resolve = conflictResolver.current
        conflictResolver.current = null
        setConflict(null)
        if (typeof resolve === 'function') resolve(decision)
      }

      const stageRequest = async (action, payload) => (await filesPost('/sftp/stage', { ref: server, action, ...payload })).result
      const writeChunk = async (session, offset, chunk) => {
        const { result } = await filesPost('/sftp/write-chunk', { session, offset, contentBase64: filesBytesToBase64(chunk) })
        if (result.bytes !== chunk.byteLength) throw new Error(t('files.chunkIncomplete'))
      }
      const commitStage = async (stage, controller) => {
        let confirmation = {}
        while (!controller.signal.aborted) {
          const result = await stageRequest('commit', { stage, ...confirmation })
          if (result.committed) return
          if (!result.conflict) throw new Error(t('files.chunkIncomplete'))
          const choice = await askConflict({
            review: true, path: stage.targetPath, name: baseNameOf(stage.targetPath),
            existing: result.target, size: stage.size, server,
          })
          if (choice.action !== 'overwrite') { controller.abort(); break }
          confirmation = { confirmed: result.target }
        }
        throw new Error(t('files.transferStatusCancelled'))
      }

      const triggerUploadInput = (resume = null) => {
        const input = uploadInputRef.current
        if (!input || busy || transfer || server !== target.server) return
        uploadIntent.current = { ...target, resume }
        input.multiple = !resume
        input.value = ''
        input.click()
      }
      const discardPartial = async record => {
        if (!record?.stage?.part || record.targetServer !== server || busy || transfer) return
        setBusy('discard')
        try {
          const result = await stageRequest('discard', { stage: record.stage, saved: true })
          if (result.removed) removeRecord(record.id)
        } catch (cause) { setError(messageOf(cause)) }
        finally { setBusy(''); setDiscardTarget(null) }
      }

      // ── upload ──────────────────────────────────────────────────────────
      const uploadFiles = async (files) => {
        if (!server || busy || transfer || files.length === 0) return
        const controller = new AbortController()
        const startedAt = Date.now()
        const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
        const single = files.length === 1
        let doneBytes = 0
        let uploaded = 0
        let skipped = 0
        let failed = 0
        let cancelled = false
        let lastError = null
        let singlePart = null
        let conflictPolicy = 'ask'
        setBusy('upload')
        setError('')
        setNotice('')
        beginTransfer({
          kind: 'upload',
          label: t('files.transferUploading', { name: single ? files[0].name : tr('files.fileCount', '{n} 个文件').replace('{n}', String(files.length)) }),
          totalBytes,
          cancel: () => { controller.abort(); resolveConflict({ action: 'cancel' }) },
        })
        let listing = entries
        try {
          const body = await filesPost('/sftp/list', { ref: server, path: dir, refresh: true })
          listing = body.result || []
        } catch { /* keep the cached listing */ }
        const reserved = new Set(listing.map((entry) => entry.name))
        const existingDirs = new Set(listing.filter((entry) => entry.type === 'dir').map((entry) => entry.name))
        const resolveTarget = async (file) => {
          let candidate = file.name
          while (true) {
            const targetIsDirectory = existingDirs.has(candidate)
            if (!reserved.has(candidate)) return { name: candidate, overwrite: false }
            if (conflictPolicy === 'skip') return { skipped: true }
            if (conflictPolicy === 'overwrite' && !targetIsDirectory) return { name: candidate, overwrite: true }
            if (conflictPolicy === 'autoRename') {
              candidate = filesReserveAvailableName(candidate, reserved)
              return { name: candidate, overwrite: false }
            }
            const decision = await askConflict({
              name: candidate,
              path: joinRemotePath(dir, candidate),
              suggestedName: filesSuggestAvailableName(candidate, reserved),
              targetIsDirectory, server, size: file.size, existing: listing.find((item) => item.name === candidate),
            })
            if (decision.action === 'cancel') return { cancelled: true }
            if (decision.applyAll) {
              conflictPolicy = decision.action === 'skip' ? 'skip' : decision.action === 'overwrite' ? 'overwrite' : 'autoRename'
            }
            if (decision.action === 'skip') return { skipped: true }
            if (decision.action === 'overwrite') {
              if (targetIsDirectory) continue
              return { name: candidate, overwrite: true }
            }
            if (decision.action === 'rename') candidate = decision.name
          }
        }
        try {
          for (let index = 0; index < files.length; index += 1) {
            if (controller.signal.aborted) { cancelled = true; break }
            const file = files[index]
            let target
            try {
              target = await resolveTarget(file)
            } catch (cause) {
              lastError = cause
              failed += 1
              continue
            }
            if (target.cancelled) { cancelled = true; break }
            if (target.skipped) { skipped += 1; continue }
            const targetPath = joinRemotePath(dir, target.name)
            let stage = null
            let session = ''
            let sessionOpen = false
            let contiguous = 0
            let currentBytes = 0
            try {
              const opened = await stageRequest('create', { targetPath, size: file.size, overwrite: target.overwrite === true })
              stage = opened.stage
              session = opened.session
              sessionOpen = true
              let fileDone = 0
              const report = filesThrottle(() => {
                patchTransfer({
                  label: t('files.transferUploading', { name: target.name }),
                  ...transferProgress(doneBytes + fileDone, totalBytes, startedAt),
                })
              })
              const outcome = await filesRunChunkWindow({
                totalBytes: file.size,
                signal: controller.signal,
                loadChunk: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
                saveChunk: (offset, chunk) => writeChunk(session, offset, chunk),
                onChunkDone: (bytes) => { fileDone += bytes; currentBytes = fileDone; report() },
                onContiguousDone: (offset) => { contiguous = offset },
              })
              if (outcome.outcome === 'cancelled') throw new Error(t('files.transferStatusCancelled'))
              await filesPost('/sftp/close-write', { session })
              sessionOpen = false
              await commitStage(stage, controller)
              reserved.add(target.name)
              doneBytes += file.size
              uploaded += 1
              report(true)
            } catch (cause) {
              if (sessionOpen) {
                await filesPost('/sftp/close-write', { session, abort: true }).catch(() => {})
              }
              if (controller.signal.aborted) cancelled = true
              else { failed += 1; lastError = cause }
              if (stage && single) {
                const checkpoint = await stageRequest('checkpoint', { stage }).catch(() => stage)
                singlePart = { stage: checkpoint, partPath: stage.partPath, targetPath, contiguousBytes: contiguous, sourceMtimeMs: file.lastModified, transferredBytes: currentBytes }
              } else if (stage) {
                await stageRequest('discard', { stage }).catch(() => {})
              }
            }
            if (cancelled) break
          }
          const elapsed = Date.now() - startedAt
          const status = cancelled
            ? 'cancelled'
            : failed > 0
              ? (uploaded > 0 ? 'partial' : 'failed')
              : skipped > 0 && uploaded === 0
                ? 'completed'
                : uploaded === files.length ? 'completed' : 'partial'
          const record = pushRecord({
            direction: 'upload',
            name: single ? files[0].name : tr('files.fileCountMore', '{name} 等 {n} 个文件').replace('{name}', files[0].name).replace('{n}', String(files.length)),
            kind: single ? 'file' : 'folder',
            source: files.map((file) => file.name).slice(0, 3).join(tr('files.fileSeparator', '、')) + (files.length > 3 ? ' ' + tr('files.fileCount', '{n} 个文件').replace('{n}', String(files.length)) : ''),
            destination: dir,
            status,
            totalBytes,
            bytes: doneBytes,
            fileCount: files.length,
            failedCount: failed + skipped,
            averageSpeed: elapsed > 0 ? doneBytes / (elapsed / 1000) : 0,
            startedAt,
            finishedAt: Date.now(),
            targetServer: server,
            ...(singlePart ? { ...singlePart, bytes: singlePart.transferredBytes || 0 } : {}),
            ...(lastError ? { error: messageOf(lastError) } : {}),
          })
          if (lastError && status !== 'completed') setError(t('files.uploadFailed', { msg: messageOf(lastError) }))
          if (status === 'completed') setNotice(t('files.transferStatusCompleted'))
          await loadDir(server, dir)
        } finally {
          setBusy('')
          endTransfer()
        }
      }

      // A timestamp and size do not prove the prefix survived a disconnect. Compare
      // against the selected source in bounded chunks before writing any suffix.
      const verifyPrefix = async (stage, file, length, signal) => {
        if (length === 0) return
        const opened = await filesPost('/sftp/open-read', { ref: server, path: stage.partPath })
        const { session, size } = opened.result
        try {
          if (size < length) throw new Error(t('files.resumeMissing'))
          await filesRunChunkWindow({
            totalBytes: length, signal,
            loadChunk: async (offset, count) => {
              const body = await filesPost('/sftp/read-chunk', { session, offset, length: count }, { signal })
              return filesBase64ToBytes(body.result.base64)
            },
            saveChunk: async (offset, chunk) => {
              const original = new Uint8Array(await file.slice(offset, offset + chunk.length).arrayBuffer())
              if (chunk.some((byte, index) => byte !== original[index])) throw new Error(t('files.resumeMismatch'))
            },
          })
        } finally {
          await filesPost('/sftp/close-read', { session })
        }
      }

      const resumeUpload = async (record, file) => {
        if (!record || !file || busy || transfer) return
        const startOffset = record.contiguousBytes
        if (!record.stage || record.stage.partPath !== record.partPath || record.stage.targetPath !== record.targetPath ||
            !Number.isSafeInteger(startOffset) || startOffset < 0 || startOffset > file.size) {
          setError(t('files.resumeMissing'))
          return
        }
        if (record.targetServer !== server || record.name !== file.name || file.size !== record.totalBytes ||
            file.size !== record.stage.size || file.lastModified !== record.sourceMtimeMs) {
          setError(t('files.resumeMismatch'))
          return
        }
        const controller = new AbortController()
        const startedAt = Date.now()
        let contiguous = startOffset
        let stage = record.stage
        let session = ''
        setBusy('resume')
        setError('')
        setNotice('')
        beginTransfer({
          kind: 'upload', label: t('files.stageChecking', { name: file.name }),
          totalBytes: file.size, doneBytes: startOffset, percent: filesTransferPercent(startOffset, file.size),
          cancel: () => { controller.abort(); resolveConflict({ action: 'cancel' }) },
        })
        try {
          if (!stage.part) stage = await stageRequest('checkpoint', { stage })
          await verifyPrefix(stage, file, startOffset, controller.signal)
          if (controller.signal.aborted) throw new Error(t('files.transferStatusCancelled'))
          const opened = await stageRequest('resume', { stage, offset: startOffset })
          session = opened.session
          stage = opened.stage
          let done = startOffset
          const report = filesThrottle(() => {
            patchTransfer({ label: t('files.transferUploading', { name: file.name }), ...transferProgress(done, file.size, startedAt) })
          })
          const outcome = await filesRunChunkWindow({
            totalBytes: file.size, startOffset, signal: controller.signal,
            loadChunk: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
            saveChunk: (offset, chunk) => writeChunk(session, offset, chunk),
            onContiguousDone: (offset) => { contiguous = offset },
            onChunkDone: (bytes) => { done += bytes; report() },
          })
          if (outcome.outcome === 'cancelled') throw new Error(t('files.transferStatusCancelled'))
          await filesPost('/sftp/close-write', { session })
          session = ''
          await commitStage(stage, controller)
          patchRecord(record.id, { status: 'completed', bytes: file.size, contiguousBytes: file.size, finishedAt: Date.now(), error: '', stage: null })
          setNotice(t('files.transferStatusCompleted'))
          await loadDir(server, dir)
        } catch (cause) {
          if (session) {
            await filesPost('/sftp/close-write', { session, abort: true }).catch(() => {})
          }
          if (stage !== record.stage) {
            stage = await stageRequest('checkpoint', { stage }).catch(() => ({ ...stage, part: undefined }))
          }
          const cancelled = controller.signal.aborted
          patchRecord(record.id, { stage, status: cancelled ? 'cancelled' : 'partial', bytes: contiguous, contiguousBytes: contiguous, finishedAt: Date.now(), error: messageOf(cause) })
          if (cancelled) setNotice(t('files.transferStatusCancelled'))
          else setError(t('files.uploadFailed', { msg: messageOf(cause) }))
        } finally {
          setBusy('')
          endTransfer()
        }
      }

      const onPickedFiles = (event) => {
        const files = Array.from((event.target && event.target.files) || [])
        if (event.target) event.target.value = ''
        if (files.length === 0) return
        const intent = takeUploadSelection(uploadIntent, currentTarget.current)
        if (!intent || server !== target.server) { setError(t('files.targetChanged')); return }
        const resume = intent.resume
        if (resume) { void resumeUpload(resume, files[0]); return }
        void uploadFiles(files)
      }

      // ── download ────────────────────────────────────────────────────────
      /**
       * Large downloads do not fit the in-memory `Uint8Array` + Blob path:
       * holding a multi-GiB backup in the renderer, then copying it into a
       * Blob, doubled the memory and could crash the page. Ask Chromium for a
       * save handle and stream 2 MiB SFTP chunks straight into that file.
       */
      const downloadFileStreamed = async (entry, handle, destinationName) => {
        const controller = new AbortController()
        const startedAt = Date.now()
        setBusy('download')
        setError('')
        setNotice('')
        beginTransfer({ kind: 'download', label: t('files.transferDownloading', { name: entry.name }), totalBytes: entry.size, cancel: () => controller.abort() })
        let session = ''
        let received = 0
        let writable = null
        try {
          const opened = await filesPost('/sftp/open-read', { ref: server, path: entry.path })
          session = opened.result.session
          const size = opened.result.size ?? entry.size
          writable = await handle.createWritable()
          const report = filesThrottle(() => patchTransfer({ label: t('files.transferDownloading', { name: entry.name }), ...transferProgress(received, size, startedAt) }))
          const outcome = await filesRunChunkWindow({
            totalBytes: size,
            signal: controller.signal,
            loadChunk: async (offset, length) => {
              const body = await filesPost('/sftp/read-chunk', { session, offset, length }, { signal: controller.signal })
              return filesBase64ToBytes(body.result.base64)
            },
            saveChunk: async (offset, chunk) => {
              await writable.write({ type: 'write', position: offset, data: chunk })
            },
            onChunkDone: (bytes) => { received += bytes; report() },
          })
          if (outcome.outcome === 'cancelled') {
            try { await writable.abort() } catch { /* already closed */ }
            writable = null
            pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: destinationName, status: 'cancelled', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server })
            setNotice(t('files.transferStatusCancelled'))
            return
          }
          await writable.close()
          writable = null
          pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: destinationName, status: 'completed', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: received / Math.max(1, (Date.now() - startedAt) / 1000), startedAt, finishedAt: Date.now(), targetServer: server })
          setNotice(t('files.transferStatusCompleted'))
        } catch (cause) {
          if (writable) { try { await writable.abort() } catch { /* already closed */ } }
          setError(t('files.downloadFailed', { msg: messageOf(cause) }))
          pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: destinationName, status: controller.signal.aborted ? 'cancelled' : 'failed', totalBytes: entry.size, bytes: received, fileCount: 1, failedCount: 1, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server, error: messageOf(cause) })
        } finally {
          if (session) { try { await filesPost('/sftp/close-read', { session }) } catch { /* closed */ } }
          setBusy('')
          endTransfer()
        }
      }

      const downloadFile = async (entry) => {
        if (!server || !entry || entry.type === 'dir' || busy || transfer) return
        // Files above the memory budget (or with an unknown size) stream to
        // disk instead of being buffered whole. This is the normal path for
        // multi-GiB backups; there is no 256 MiB ceiling anymore.
        if (!(Number.isFinite(entry.size) && entry.size <= FILES_DOWNLOAD_LIMIT)) {
          if (typeof window.showSaveFilePicker !== 'function') {
            setError(t('files.downloadStreamUnsupported'))
            return
          }
          let handle = null
          try {
            handle = await window.showSaveFilePicker({ suggestedName: entry.name })
          } catch (cause) {
            if (!cause || cause.name !== 'AbortError') setError(t('files.downloadFailed', { msg: messageOf(cause) }))
            return
          }
          if (!handle || typeof handle.createWritable !== 'function') {
            setError(t('files.downloadStreamUnsupported'))
            return
          }
          await downloadFileStreamed(entry, handle, handle.name || entry.name)
          return
        }
        const controller = new AbortController()
        const startedAt = Date.now()
        setBusy('download')
        setError('')
        setNotice('')
        beginTransfer({ kind: 'download', label: t('files.transferDownloading', { name: entry.name }), totalBytes: entry.size, cancel: () => controller.abort() })
        let session = ''
        let received = 0
        try {
          const opened = await filesPost('/sftp/open-read', { ref: server, path: entry.path })
          session = opened.result.session
          const size = opened.result.size ?? entry.size
          const data = new Uint8Array(size)
          const report = filesThrottle(() => patchTransfer({ label: t('files.transferDownloading', { name: entry.name }), ...transferProgress(received, size, startedAt) }))
          const outcome = await filesRunChunkWindow({
            totalBytes: size,
            signal: controller.signal,
            loadChunk: async (offset, length) => {
              const body = await filesPost('/sftp/read-chunk', { session, offset, length })
              return filesBase64ToBytes(body.result.base64)
            },
            saveChunk: async (offset, chunk) => { data.set(chunk, offset) },
            onChunkDone: (bytes) => { received += bytes; report() },
          })
          if (outcome.outcome === 'cancelled') {
            pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: entry.name, status: 'cancelled', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server })
            setNotice(t('files.transferStatusCancelled'))
            return
          }
          saveBytesAsFile(data, entry.name, 'application/octet-stream')
          pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: entry.name, status: 'completed', totalBytes: size, bytes: received, fileCount: 1, failedCount: 0, averageSpeed: received / Math.max(1, (Date.now() - startedAt) / 1000), startedAt, finishedAt: Date.now(), targetServer: server })
          setNotice(t('files.transferStatusCompleted'))
        } catch (cause) {
          setError(t('files.downloadFailed', { msg: messageOf(cause) }))
          pushRecord({ direction: 'download', name: entry.name, kind: 'file', source: entry.path, destination: entry.name, status: controller.signal.aborted ? 'cancelled' : 'failed', totalBytes: entry.size, bytes: received, fileCount: 1, failedCount: 1, averageSpeed: 0, startedAt, finishedAt: Date.now(), targetServer: server, error: messageOf(cause) })
        } finally {
          if (session) { try { await filesPost('/sftp/close-read', { session }) } catch { /* closed */ } }
          setBusy('')
          endTransfer()
        }
      }

      // ── copy file (same directory, chunked) ────────────────────────────
      const copyFileEntry = async (entry) => {
        if (!server || !entry || entry.type === 'dir' || busy || transfer) return
        const reserved = new Set(entries.map((item) => item.name))
        const copyName = filesReserveAvailableName(filesCopyName(entry.name), reserved)
        const targetPath = joinRemotePath(dir, copyName)
        const controller = new AbortController()
        const startedAt = Date.now()
        setBusy('copy')
        setError('')
        setNotice('')
        beginTransfer({ kind: 'copy', label: t('files.copying', { name: entry.name }), totalBytes: entry.size, cancel: () => controller.abort() })
        let readSession = ''
        let writeSession = ''
        let copied = 0
        let stage = null
        let publishing = false
        try {
          const openedRead = await filesPost('/sftp/open-read', { ref: server, path: entry.path })
          readSession = openedRead.result.session
          const size = openedRead.result.size
          const openedWrite = await stageRequest('create', { targetPath, size, copy: true })
          stage = openedWrite.stage
          writeSession = openedWrite.session
          const report = filesThrottle(() => patchTransfer({ label: t('files.copying', { name: entry.name }), ...transferProgress(copied, size, startedAt) }))
          const outcome = await filesRunChunkWindow({
            totalBytes: size,
            signal: controller.signal,
            loadChunk: async (offset, length) => {
              const body = await filesPost('/sftp/read-chunk', { session: readSession, offset, length }, { signal: controller.signal })
              return filesBase64ToBytes(body.result.base64)
            },
            saveChunk: (offset, chunk) => writeChunk(writeSession, offset, chunk),
            onChunkDone: (bytes) => { copied += bytes; report() },
          })
          if (outcome.outcome === 'cancelled') {
            setNotice(t('files.transferStatusCancelled'))
            return
          }
          await filesPost('/sftp/close-write', { session: writeSession })
          writeSession = ''
          await filesPost('/sftp/close-read', { session: readSession })
          readSession = ''
          if (controller.signal.aborted) {
            setNotice(t('files.transferStatusCancelled'))
            return
          }
          publishing = true
          const result = await stageRequest('commit', { stage, copy: true })
          if (!result.committed) throw new Error(t('files.stageChanged'))
          stage = null
          setNotice(t('files.transferStatusCompleted'))
          await loadDir(server, dir)
        } catch (cause) {
          if (controller.signal.aborted && !publishing) setNotice(t('files.transferStatusCancelled'))
          else setError(t('files.copyFailed', { msg: messageOf(cause) }) + (stage && publishing ? ' ' + t('files.stagePreserved', { path: stage.partPath }) : ''))
          if (stage && publishing) {
            const checkpoint = await stageRequest('checkpoint', { stage }).catch(() => null)
            if (checkpoint) pushRecord({ direction: 'copy', name: copyName, kind: 'file', source: entry.path, destination: targetPath,
              stage: checkpoint, status: 'failed', bytes: copied, totalBytes: stage.size, startedAt, error: messageOf(cause) })
          }
        } finally {
          if (writeSession) { try { await filesPost('/sftp/close-write', { session: writeSession, abort: true }) } catch { /* closed */ } }
          if (readSession) { try { await filesPost('/sftp/close-read', { session: readSession }) } catch { /* closed */ } }
          if (stage && !publishing) await stageRequest('discard', { stage }).catch(() => {})
          setBusy('')
          endTransfer()
        }
      }

      // ── rename / delete / new folder ────────────────────────────────────
      const submitRename = async () => {
        const entry = renameTarget
        const value = renameValue.trim()
        if (!entry) return
        if (!value) { setError(t('files.conflictNameRequired')); return }
        if (value.includes('/') || value.includes('\\') || value === '.' || value === '..') {
          setError(t('files.conflictNameInvalid'))
          return
        }
        if (value === entry.name) { setRenameTarget(null); return }
        setBusy('rename')
        setError('')
        const targetPath = joinRemotePath(parentRemotePath(entry.path), value)
        try {
          await filesPost('/sftp/rename', { ref: server, path: entry.path, targetPath })
          setRenameTarget(null)
          setNotice(t('files.transferStatusCompleted'))
          await loadDir(server, dir)
        } catch (cause) {
          // The route pre-checks the destination: ask before replacing it.
          // A directory destination is never replaceable — keep that as an error.
          if (codeOf(cause) === 'TARGET_EXISTS' && cause.targetType !== 'dir') {
            setRenameOverwrite({ entry, targetPath })
          } else {
            setError(messageOf(cause))
          }
        } finally {
          setBusy('')
        }
      }

      const submitRenameOverwrite = async () => {
        const pending = renameOverwrite
        if (!pending) return
        setBusy('rename')
        setError('')
        try {
          await filesPost('/sftp/rename', { ref: server, path: pending.entry.path, targetPath: pending.targetPath, overwrite: true })
          setRenameOverwrite(null)
          setRenameTarget(null)
          setNotice(t('files.transferStatusCompleted'))
          await loadDir(server, dir)
        } catch (cause) {
          setError(messageOf(cause))
        } finally {
          setBusy('')
        }
      }

      const removeRecursive = async (path, isDir) => {
        if (!isDir) return await filesPost('/sftp/remove', { ref: server, path })
        try {
          return await filesPost('/sftp/remove', { ref: server, path, isDir: true })
        } catch (cause) {
          const body = await filesPost('/sftp/list', { ref: server, path })
          const children = body.result || []
          if (children.length === 0) throw cause
          for (const child of children) await removeRecursive(child.path, child.type === 'dir')
          return await filesPost('/sftp/remove', { ref: server, path, isDir: true })
        }
      }

      const confirmDelete = async () => {
        const entry = deleteTarget
        if (!entry) return
        setBusy('delete')
        setError('')
        setNotice('')
        try {
          await removeRecursive(entry.path, entry.type === 'dir')
          setDeleteTarget(null)
          setNotice(t('files.transferStatusCompleted'))
          await loadDir(server, dir)
        } catch (cause) {
          setError(messageOf(cause))
        } finally {
          setBusy('')
        }
      }

      const submitDialog = async () => {
        if (!dialog) return
        const value = String(dialog.value || '').trim()
        if (!value) return
        // Accept absolute paths in any platform's shape (`/x`, `C:\x`,
        // `\\host\share`); anything else is a child of the current directory.
        const targetPath = isAbsoluteFilePath(value) ? value : joinRemotePath(dir, value)
        if (lockRoot && !withinRoot(targetPath)) { setError(t('files.outsideRoot')); return }
        setBusy('mkdir')
        setError('')
        try {
          await filesPost('/sftp/mkdir', { ref: server, path: targetPath })
          setDialog(null)
          setNotice(t('files.created', { name: value }))
          navigate(targetPath)
          await loadDir(server, targetPath)
        } catch (cause) {
          setError(messageOf(cause))
        } finally {
          setBusy('')
        }
      }

      // ── row menu ────────────────────────────────────────────────────────
      /** Flash the inline notice line, then clear it. */
      const flashNotice = (text) => {
        setNotice(text)
        setTimeout(() => setNotice(''), 2600)
      }
      // Row-level confirmations (mention/copy) go through the shell Toast when
      // the host exposes it: the inline line sits inside the column, so showing
      // it would push the whole file list down for the duration of the flash.
      const flashToast = (text) => {
        if (Toast == null) { flashNotice(text); return }
        toastSeqRef.current += 1
        setToast({ seq: toastSeqRef.current, text })
      }
      /**
       * Turn one row into an `@` reference in the conversation composer. Goes
       * through the same session-scoped event the `@` menu uses, so the chip
       * renders natively; falls back to plain mention text.
       */
      const mentionEntry = (entry) => {
        const isDir = entry.type === 'dir'
        // Remote rows carry their target in the reference: a bare path would
        // force the model to probe every managed resource to find the file.
        const remoteServer = !localMode && server && server !== LOCAL_REF
          ? (servers.find((row) => row.id === server || row.name === server)?.name ?? server)
          : ''
        if (!localMode && !remoteServer) {
          flashToast(t('files.mentionNoServer'))
          return
        }
        const mention = fileMentionText(entry.path, isDir, remoteServer)
        const bridge = composerBridge
        if (!mention || !bridge || !bridge.actions) {
          flashToast(t('files.mentionFailed'))
          return
        }
        const displayName = remoteServer ? `${remoteServer}:${entry.name}` : entry.name
        const label = t('files.mentioned', { name: displayName })
        try {
          const sessionId = localSession || bridge.sessionId || activeConversationSessionId()
          if (sessionId && insertComposerReference(sessionId, fileReference(mention, entry.name, isDir, remoteServer))) {
            flashToast(label)
            return
          }
          // A quoted directory keeps its quote open for completion, so it ends
          // without a closing quote and needs no trailing space either.
          const open = mention.startsWith('@"') && !mention.endsWith('"')
          const span = bridge.actions.captureInsertion()
          if (bridge.actions.insertText(open ? mention : `${mention} `, span)) flashToast(label)
          else flashToast(t('files.mentionFailed'))
        } catch {
          flashToast(t('files.mentionFailed'))
        }
      }
      const handleRowAction = (entry, action) => {
        if (action === 'download') { void downloadFile(entry); return }
        if (action === 'copyFile') { void copyFileEntry(entry); return }
        if (action === 'openInApp') { void openHostEntryInApp(entry); return }
        if (action === 'revealInApp') { void revealHostPath(entry.path); return }
        if (action === 'copyPath') { void copyPathValue(entry.path); return }
        if (action === 'rename') { setRenameTarget(entry); setRenameValue(entry.name); return }
        if (action === 'delete') { setDeleteTarget(entry); return }
      }
      const rowMenuItems = (entry) => {
        const isDir = entry.type === 'dir'
        const items = []
        if (!isDir && !localChrome) items.push({ id: 'download', label: t('files.downloadFile') })
        if (!isDir && !localChrome) items.push({ id: 'copyFile', label: t('files.copyFile') })
        if (localChrome) {
          const apps = Array.isArray(hostApps) ? hostApps : []
          const defaultApp = apps.find((app) => app.default === true) || apps[0] || null
          if (!isDir) {
            // Files go through the OS association list, never the directory
            // catalog: opening a file is the native default-application action.
            items.push({ id: 'openInApp', label: t('files.openInDefaultApp') })
          } else if (apps.length > 0) {
            items.push({
              id: 'openWith',
              label: defaultApp
                ? t('files.openInAppWith', { app: defaultApp.name })
                : t('files.openInApp'),
              submenu: apps.map((app) => ({
                id: `app:${app.id}`,
                label: app.default === true
                  ? t('files.openInAppDefault', { app: app.name })
                  : app.name,
              })),
            })
          } else {
            items.push({ id: 'openInApp', label: t('files.openInApp') })
          }
          items.push({ id: 'revealInApp', label: t('files.revealInApp') })
        }
        items.push({ id: 'copyPath', label: t('files.copyPathEntry') })
        items.push({ id: 'rename', label: t('files.rename') })
        items.push({ id: 'delete', label: t('files.delete') })
        return items
      }
      /** Run one row action, turning a rejection into the inline error line. */
      const runRowAction = (entry, action) => {
        try {
          handleRowAction(entry, action)
        } catch (cause) {
          setError(t('files.actionFailed', { message: messageOf(cause) }))
        }
      }
      /**
       * Official `MenuAction[]` for one row. The context menu service resolves
       * these lazily, so labels are evaluated at open time and stay localized.
       */
      const rowMenuActions = async (entry) => {
        const isDir = entry.type === 'dir'
        const actions = []
        if (!isDir) {
          actions.push({
            id: 'open',
            label: t('files.openFile'),
            run: () => openFile(entry),
          })
        }
        if (!isDir && !localChrome) {
          actions.push({
            id: 'download',
            label: t('files.downloadFile'),
            separatorBefore: actions.length > 0,
            run: () => runRowAction(entry, 'download'),
          })
          actions.push({
            id: 'copyFile',
            label: t('files.copyFile'),
            run: () => runRowAction(entry, 'copyFile'),
          })
        }
        if (localChrome) {
          if (!isDir) {
            // Native file rows open through the OS association list: the
            // default handler opens the file and "Show in Finder" reveals it.
            // The directory catalog cannot open files (its Host route only
            // accepts existing directories).
            const apps = await loadHostFileApplications(entry.path)
            const preferred = apps ? (apps.find((app) => app.default === true) || apps[0] || null) : null
            actions.push({
              id: 'openDefault',
              label: preferred
                ? t('files.openInAppWith', { app: preferred.name })
                : t('files.openInDefaultApp'),
              separatorBefore: actions.length > 0,
              run: () => { void openHostFile(entry.path, preferred ? { id: preferred.id } : undefined) },
            })
          } else if (Array.isArray(hostApps) && hostApps.length > 0) {
            // Directories keep the native split button's catalog shape: one
            // "Open with" submenu listing every installed application (the
            // default carries its marker), then a separate reveal row.
            const apps = hostApps
            const defaultApp = apps.find((app) => app.default === true) || apps[0] || null
            actions.push({
              id: 'openWith',
              label: defaultApp
                ? t('files.openInAppWith', { app: defaultApp.name })
                : t('files.openInApp'),
              separatorBefore: actions.length > 0,
              children: apps.map((app) => ({
                id: `app:${app.id}`,
                label: app.default === true
                  ? t('files.openInAppDefault', { app: app.name })
                  : app.name,
                run: () => { void launchHostApplication(app.id, entry.path) },
              })),
            })
          } else {
            actions.push({
              id: 'openInApp',
              label: t('files.openInApp'),
              separatorBefore: actions.length > 0,
              run: () => runRowAction(entry, 'openInApp'),
            })
          }
          actions.push({
            id: 'revealInApp',
            label: t('files.revealInApp'),
            run: () => runRowAction(entry, 'revealInApp'),
          })
        }
        actions.push({
          id: 'copyPath',
          label: t('files.copyPathEntry'),
          separatorBefore: actions.length > 0,
          run: () => runRowAction(entry, 'copyPath'),
        })
        actions.push({
          id: 'rename',
          label: t('files.rename'),
          run: () => runRowAction(entry, 'rename'),
        })
        actions.push({
          id: 'delete',
          label: t('files.delete'),
          danger: true,
          separatorBefore: true,
          run: () => runRowAction(entry, 'delete'),
        })
        return actions
      }
      /** What the context menu service captures for one row. */
      const menuTargetOf = (entry) => ({
        kind: FILES_MENU_TARGET,
        value: {
          panel: panelIdRef.current,
          path: entry.path,
          name: entry.name,
          type: entry.type === 'dir' ? 'dir' : 'file',
          size: Number.isFinite(entry.size) ? entry.size : 0,
        },
      })
      const useContextMenu = props.useContextMenu
      const renderFactorySlot = props.renderFactorySlot
      const getTriggerProps = (() => {
        if (typeof useContextMenu !== 'function') return null
        try {
          const bindings = useContextMenu()
          return bindings && typeof bindings.getTriggerProps === 'function' ? bindings.getTriggerProps : null
        } catch {
          return null
        }
      })()
      /**
       * Publish row handlers for the context menu service. Reassigned on every
       * render so the closure always sees the latest directory and state.
       */
      menuBoxRef.current.menuActions = (value) => {
        const row = filesMenuEntryOf(value)
        return row ? rowMenuActions(row) : []
      }
      const renderRowMenu = (entry) => {
        const mentionButton = h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-row-mention',
          title: t('files.mention'),
          'aria-label': `${t('files.mention')} ${entry.name}`,
          onClick: (event) => {
            event.stopPropagation()
            setRowMenuPath('')
            mentionEntry(entry)
          },
        }, iconAt())
        const moreButton = h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-row-more',
          title: t('files.more'),
          'aria-label': `${t('files.more')} ${entry.name}`,
          onClick: (event) => {
            event.stopPropagation()
            setRowMenuPath((current) => (current === entry.path ? '' : entry.path))
          },
        }, iconMore())
        const menuTarget = menuTargetOf(entry)
        // Prefer the official ellipsis trigger so right-click, Shift+F10 and the
        // button share one menu surface; fall back to our own Menu when the
        // renderer does not expose the factory slot.
        if (typeof renderFactorySlot === 'function') {
          const official = renderFactorySlot('contextMenu.button', {
            target: menuTarget,
            label: t('files.more'),
            // `row` is the shipped list-row geometry (24px target, 14px glyph),
            // matching the @ button beside it; omitting it renders a bare
            // native button, which is what broke on the 0.3 upgrade.
            size: 'row',
            className: 'dsh-ssh-workbench-row-more',
          }, {
            fallback: h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton, moreButton),
          })
          if (official != null) {
            return h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton, official)
          }
        }
        if (Menu == null) return h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton)
        return h(Menu, {
          open: rowMenuPath === entry.path,
          autoFocus: true,
          portal: true,
          dense: true,
          align: 'end',
          onClose: () => setRowMenuPath(''),
          items: rowMenuItems(entry),
          onSelect: (id) => {
            setRowMenuPath('')
            if (id.startsWith('app:')) {
              void launchHostApplication(id.slice(4), entry.path)
              return
            }
            handleRowAction(entry, id)
          },
          anchor: h('span', { className: 'dsh-ssh-workbench-row-actions' }, mentionButton, moreButton),
        })
      }

      // ── render helpers ─────────────────────────────────────────────────
      // Dot-prefixed names are hidden on every POSIX system and are also what
      // remote Windows servers report through SFTP; a backend that can see a
      // native hidden flag (Windows hosts) may set `entry.hidden`.
      const isHiddenEntry = (entry) => entry?.hidden === true || String(entry?.name ?? '').startsWith('.')
      const visibleEntries = showHidden ? entries : entries.filter((entry) => !isHiddenEntry(entry))
      // Rows and tiles share the click/keyboard/context-menu wiring; only the
      // box around the icon and label differs between the two views.
      const entryTriggerProps = (entry) => {
        const isDir = entry.type === 'dir'
        const handlers = {
          onClick: () => { if (isDir) navigate(entry.path); else openFile(entry) },
          onKeyDown: (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            if (isDir) navigate(entry.path)
            else openFile(entry)
          },
        }
        // Official trigger adds onContextMenu + Shift+F10 and owns tabIndex;
        // keep the row a plain button otherwise.
        return getTriggerProps ? getTriggerProps(menuTargetOf(entry), handlers) : { ...handlers, tabIndex: 0 }
      }
      const renderListRow = (entry) => {
        const isDir = entry.type === 'dir'
        return h('div', {
          key: entry.path,
          className: 'dsh-ssh-workbench-files-row',
          'data-sdh-files-row': isDir ? 'dir' : 'file',
          'data-sdh-files-path': entry.path,
          role: 'button',
          ...entryTriggerProps(entry),
        },
          h('span', { style: { display: 'inline-flex', flexShrink: 0, color: isDir ? 'var(--dsw-alias-label-tertiary)' : undefined } }, isDir ? nativeFolderIcon(false) : nativeFileIcon(entry.name)),
          h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name),
          renderRowMenu(entry),
        )
      }
      const renderGridTile = (entry) => {
        const isDir = entry.type === 'dir'
        const isImage = !isDir && Boolean(FILES_IMAGE_TYPES[filesExtension(entry.name)])
        const thumb = isImage ? thumbs[entry.path] : undefined
        return h('div', {
          key: entry.path,
          className: 'dsh-ssh-workbench-files-tile',
          'data-sdh-files-row': isDir ? 'dir' : 'file',
          'data-sdh-files-path': entry.path,
          title: entry.name,
          role: 'button',
          ...entryTriggerProps(entry),
        },
          h('span', {
            className: 'dsh-ssh-workbench-files-tile-icon',
            style: { color: isDir ? 'var(--dsw-alias-label-tertiary)' : undefined, height: isImage ? 56 : undefined },
          },
            isDir
              ? nativeFolderIcon(false, 30)
              : thumb && thumb.url
                ? h('img', { className: 'dsh-ssh-workbench-files-tile-thumb', src: thumb.url, alt: '', draggable: false })
                : h('span', {
                    'data-sdh-thumb-path': isImage && !thumb ? entry.path : undefined,
                    ref: isImage && !thumb ? observeThumb : undefined,
                  }, nativeFileIcon(entry.name, 30)),
          ),
          h('span', { className: 'dsh-ssh-workbench-files-tile-name' }, entry.name),
          renderRowMenu(entry),
        )
      }
      const upRow = dir === navRoot ? null : h('div', {
        className: 'dsh-ssh-workbench-files-row', role: 'button', tabIndex: 0, title: t('files.up'),
        onClick: goUp,
        onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); goUp() } },
      },
        h('span', { style: { display: 'inline-flex', flexShrink: 0, color: 'var(--dsw-alias-label-tertiary)' } }, iconArrowUp16()),
        h('span', { style: { flex: 1, minWidth: 0, color: 'var(--dsw-alias-label-secondary)' } }, '..'),
      )
      const upTile = dir === navRoot ? null : h('div', {
        className: 'dsh-ssh-workbench-files-tile', role: 'button', tabIndex: 0, title: t('files.up'),
        onClick: goUp,
        onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); goUp() } },
      },
        h('span', { className: 'dsh-ssh-workbench-files-tile-icon' }, iconArrowUp16()),
        h('span', { className: 'dsh-ssh-workbench-files-tile-name' }, '..'),
      )
      const crumbs = (() => {
        const list = [{ label: rootLabel, path: navRoot }]
        const rootText = String(navRoot || '/')
        const dirText = String(dir || navRoot || '/')
        const sep = pathSeparatorFor(rootText)
        if (!dirText) return list
        // Segment-aware and separator-agnostic: `/a/bc` is not inside `/a/b`,
        // and `C:\work` matches a root written as `C:/work`.
        const relative = relativeToRoot(dirText, rootText)
        if (relative === null || relative === '') return list
        let accumulated = rootText === '/' ? '' : rootText
        for (const part of relative.split(/[\\/]+/).filter(Boolean)) {
          accumulated = accumulated === '' ? `${sep}${part}` : `${accumulated.replace(/[\\/]+$/, '')}${sep}${part}`
          list.push({ label: part, path: accumulated })
        }
        return list
      })()
      const pickerButton = h('button', {
        type: 'button',
        className: 'main',
        title: server || t('files.chooseServer'),
        'aria-label': t('files.chooseServer'),
        'aria-haspopup': 'menu',
        'aria-expanded': menuOpen,
        disabled: servers.length === 0,
        onClick: () => setMenuOpen((value) => !value),
      },
        h(ServersTabArtwork, { size: 14 }),
        h('span', { style: { maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, server || t('files.chooseServer')),
      )
      const pickerChevron = h('button', {
        type: 'button',
        className: 'chevron',
        title: t('files.serverMenu'),
        'aria-label': t('files.serverMenu'),
        'aria-haspopup': 'menu',
        'aria-expanded': menuOpen,
        disabled: servers.length === 0,
        onClick: () => setMenuOpen((value) => !value),
      }, ChevronIcon ? h(ChevronIcon, { size: 12 }) : icon(12, [h('polyline', { points: '6 9 12 15 18 9' })]))
      const pickerAnchor = h('div', { style: { display: 'inline-flex' } }, h('div', { className: 'dsh-ssh-workbench-files-split' }, pickerButton, pickerChevron))
      const picker = Menu != null
        ? h(Menu, {
            open: menuOpen,
            autoFocus: true,
            portal: true,
            dense: true,
            align: 'end',
            onClose: () => setMenuOpen(false),
            items: servers.map((entry) => ({
              id: entry.name,
              icon: h(ServersTabArtwork, { size: 14 }),
              label: entry.name,
            })),
            onSelect: (id) => {
              setMenuOpen(false)
              if (id === server) return
              setBackStack([])
              setDir('/')
              setError('')
              setNotice('')
              setServer(id)
            },
            anchor: pickerAnchor,
          })
        : h('div', { style: { width: 120, flexShrink: 0 } },
            h(Select, {
              className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
              style: { height: 28 },
              value: server,
              options: [{ value: '', label: t('files.chooseServer') }].concat(servers.map((entry) => ({ value: entry.name, label: entry.name }))),
              ariaLabel: t('files.chooseServer'),
              onChange: (next) => {
                setBackStack([])
                setDir('/')
                setServer(next)
              },
            }),
          )

      const tool = (label, glyph, onClick, disabled, extra = {}) => h('button', {
        className: 'dsh-ssh-workbench-files-tool',
        title: label,
        'aria-label': label,
        disabled: disabled === true,
        onClick,
        ...extra,
      }, glyph)

      // ── local hierarchy page: search + "open in app" split button ───────
      // DSH's native files page ships a reload, a search toggle and an
      // "open in app" split button; the takeover keeps the same footprint and
      // only adds the hierarchy navigation around it.
      const searchActive = localChrome && searchOpen
      const searchText = String(query || '').trim()
      const searchResults = searchActive && searchText ? searchState : null
      // List/grid switch: the hierarchy page's source list and the remote
      // browser both read the same persisted preference, so flipping it in one
      // mount is reflected in the other on the next render.
      const viewSwitch = h('div', {
        className: 'dsh-ssh-workbench-view-switch',
        role: 'group',
        'aria-label': t('files.viewList') + ' / ' + t('files.viewGrid'),
        'data-sdh-files-view-switch': '',
      },
        tool(t('files.viewList'), iconList(), () => chooseView('list'), !server, { 'aria-pressed': viewMode === 'list', 'data-sdh-files-view': 'list' }),
        tool(t('files.viewGrid'), iconGrid(), () => chooseView('grid'), !server, { 'aria-pressed': viewMode === 'grid', 'data-sdh-files-view': 'grid' }),
      )
      const searchToggle = localChrome
        ? tool(t('files.search'), iconSearch(), () => {
            setSearchOpen((value) => {
              const next = !value
              if (!next) setQuery('')
              return next
            })
          }, !server, { 'aria-pressed': searchOpen, 'data-sdh-files-search-toggle': '' })
        : null
      const searchBar = searchActive
        ? h('div', { 'data-sdh-files-search-bar': '', className: 'dsh-ssh-workbench-files-search' },
            h('div', { className: 'dsh-ssh-workbench-files-search-field' },
              h('span', { className: 'dsh-ssh-workbench-files-search-glyph' }, iconSearch()),
              h('input', {
                autoFocus: true,
                className: 'dsh-ssh-workbench-files-search-input',
                value: query,
                placeholder: t('files.searchPlaceholder'),
                'aria-label': t('files.search'),
                onChange: (event) => setQuery(event.target.value),
                onKeyDown: (event) => {
                  if (event.key !== 'Escape') return
                  event.preventDefault()
                  setSearchOpen(false)
                  setQuery('')
                },
              }),
              query
                ? h('button', {
                    type: 'button',
                    className: 'dsh-ssh-workbench-files-search-clear',
                    title: t('files.searchClear'),
                    'aria-label': t('files.searchClear'),
                    onClick: () => setQuery(''),
                  }, iconClose())
                : null,
            ),
          )
        : null
      const searchResultPath = (match) => {
        const relative = String(match.path || '').replace(/^[\\/]+/, '')
        if (!relative) return dir
        // Keep the separator the navigation root uses so Windows results stay
        // `C:\a\b` instead of mixing in forward slashes.
        const sep = pathSeparatorFor(navRoot)
        const root = String(navRoot || sep).replace(/[\\/]+$/, '')
        if (root === '' || root === '/' || root === '\\') return `${sep}${relative.replace(/[\\/]+/g, sep)}`
        return `${root}${sep}${relative.replace(/[\\/]+/g, sep)}`
      }
      const searchView = searchResults
        ? h('div', { 'data-sdh-files-search-results': '', style: { display: 'flex', flexDirection: 'column' } },
            searchResults.loading
              ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.searching'))
              : searchResults.failed
                ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.searchFailed'))
                : searchResults.matches.length === 0
                  ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.searchEmpty'))
                  : searchResults.matches.map((match) => {
                      const isDir = match.type === 'directory'
                      const full = searchResultPath(match)
                      const relative = String(match.path || '')
                      const depth = filePathDepth(relative)
                      const name = baseNameOf(relative) || relative
                      const entry = { path: full, name, type: isDir ? 'dir' : 'file' }
                      return h('div', {
                        key: relative,
                        className: 'dsh-ssh-workbench-files-row',
                        'data-sdh-files-search-row': isDir ? 'dir' : 'file',
                        'data-sdh-files-path': full,
                        role: 'button',
                        tabIndex: 0,
                        title: full,
                        style: { paddingLeft: 10 + depth * 18 },
                        onClick: () => { if (isDir) { setSearchOpen(false); setQuery(''); navigate(full) } else openFile(entry) },
                        onKeyDown: (event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return
                          event.preventDefault()
                          if (isDir) { setSearchOpen(false); setQuery(''); navigate(full) } else openFile(entry)
                        },
                      },
                        h('span', { style: { display: 'inline-flex', flexShrink: 0, color: isDir ? 'var(--dsw-alias-label-tertiary)' : undefined } }, isDir ? nativeFolderIcon(false) : nativeFileIcon(name)),
                        h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
                        h('span', { className: 'dsh-ssh-workbench-files-search-dir', title: full }, dirNameOf(relative)),
                      )
                    }),
            searchResults.matches.length > 0 && (searchResults.truncated || searchResults.incomplete)
              ? h('div', { className: 'dsh-ssh-workbench-files-search-note' }, searchResults.truncated ? t('files.searchTruncated') : t('files.searchIncomplete'))
              : null,
          )
        : null
      const appList = localChrome && Array.isArray(hostApps) ? hostApps : []
      const defaultApp = appList.find((app) => app.default === true) || appList[0] || null
      // Without a real handler the primary action reveals the directory, the
      // same fallback the native split control uses.
      const openInDefault = () => {
        const target = defaultApp && typeof defaultApp.id === 'string' ? defaultApp.id : null
        if (!target) { void revealHostPath(dir); return }
        void launchHostApplication(target, dir)
      }
      const appsAnchor = h('div', { style: { display: 'inline-flex' } },
        h('div', { className: 'dsh-ssh-workbench-files-split', 'data-sdh-open-in-app': '' },
          h('button', {
            type: 'button',
            className: 'main',
            title: defaultApp ? t('files.openInAppWith', { app: defaultApp.name }) : t('files.openInApp'),
            'aria-label': defaultApp ? t('files.openInAppWith', { app: defaultApp.name }) : t('files.openInApp'),
            disabled: !server,
            onClick: openInDefault,
          },
            defaultApp && defaultApp.icon
              ? h('img', { src: defaultApp.icon, alt: '', width: 14, height: 14, style: { display: 'block', flexShrink: 0 } })
              : iconRightUp(),
            h('span', { style: { maxWidth: 92, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
              defaultApp ? defaultApp.name : t('files.openInApp')),
          ),
          h('button', {
            type: 'button',
            className: 'chevron',
            title: t('files.openInAppMore'),
            'aria-label': t('files.openInAppMore'),
            'aria-haspopup': 'menu',
            'aria-expanded': appsOpen,
            disabled: !server,
            onClick: () => setAppsOpen((value) => !value),
          }, ChevronIcon ? h(ChevronIcon, { size: 12 }) : icon(12, [h('polyline', { points: '6 9 12 15 18 9' })])),
        ),
      )
      const appsMenu = Menu != null && appsAnchor && appList.length > 0
        ? h(Menu, {
            open: appsOpen,
            autoFocus: true,
            portal: true,
            dense: true,
            align: 'end',
            onClose: () => setAppsOpen(false),
            items: appList.map((app) => ({
              id: app.id,
              icon: app.icon ? h('img', { src: app.icon, alt: '', width: 16, height: 16, style: { display: 'block' } }) : undefined,
              label: app.default === true ? t('files.openInAppDefault', { app: app.name }) : app.name,
            })),
            onSelect: (id) => {
              setAppsOpen(false)
              void launchHostApplication(id, dir)
            },
            anchor: appsAnchor,
          })
        : null
      // `primitives.Menu` renders its own anchor, so hand it the split button
      // rather than rendering the anchor a second time next to the menu. With
      // no app list there is nothing to choose from, so fall back to a plain
      // "open in app" button that uses the system default.
      const appsControl = !localChrome
        ? null
        : appsMenu
          ? appsMenu
          : h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 2 } },
              tool(t('files.openInApp'), iconRightUp(), () => { void openHostEntryInApp({ path: dir }) }, !server),
              tool(t('files.revealInApp'), iconFolderOpen(), () => { void revealHostPath(dir) }, !server),
            )

      const transferBar = transfer
        ? h('div', {
            'data-sdh-transfer': transfer.kind,
            style: {
              display: 'flex', alignItems: 'center', gap: 8, margin: '6px 10px 0', padding: '6px 8px',
              borderRadius: 'var(--dsw-radius-sm)', background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06))',
              border: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)', fontSize: 12, lineHeight: '18px',
            },
          },
            h('span', { title: transfer.destination, style: { flexShrink: 0, maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, transfer.destination + ' · ' + transfer.label),
            h('div', { style: { flex: 1, minWidth: 40, height: 4, borderRadius: 2, background: 'var(--dsw-alias-border-l2, rgba(128,128,128,.2))', overflow: 'hidden' } },
              h('div', {
                className: 'dsh-ssh-workbench-progress-fill',
                style: { transform: `scaleX(${Math.max(0, Math.min(100, transfer.percent || 0)) / 100})` },
              }),
            ),
            h('span', { style: { flexShrink: 0, color: 'var(--dsw-alias-label-secondary, inherit)' } }, `${transfer.percent || 0}% · ${filesSpeed(transfer.speed || 0)}`),
            h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px', flexShrink: 0 }, onClick: cancelTransfer }, t('files.transferCancel')),
          )
        : null

      const submitConflictRename = () => {
        if (!conflict) return
        const value = String(conflict.renameValue || '').trim()
        if (!value) { setError(t('files.conflictNameRequired')); return }
        if (value.includes('/') || value.includes('\\') || value === '.' || value === '..') { setError(t('files.conflictNameInvalid')); return }
        setError('')
        resolveConflict({ action: 'rename', name: value, applyAll: conflict.applyAll })
      }
      const changeDetails = (existing, size, resource = server) => {
        const mtime = existing?.mtime
        const resourceLabel = servers.find((item) => item.id === resource || item.name === resource)?.name ?? resource
        return h('p', { style: { ...panelUi.fieldLabel, margin: 0, wordBreak: 'break-all' } }, t('files.stageDetails', {
          server: resourceLabel, oldSize: filesFormatBytes(existing?.size), size: filesFormatBytes(size),
          time: filesFormatTime(mtime > 1e12 ? mtime / 1000 : mtime),
        }))
      }
      const conflictCard = conflict
        ? h(Modal, {
            open: true,
            name: 'files-conflict',
            title: conflict.review ? t('files.overwriteTitle') : t('files.conflictTitle', { kind: conflict.targetIsDirectory ? t('files.conflictKindDir') : t('files.conflictKindFile') }),
            closeLabel: t('common.close'),
            width: 440,
            onClose: () => resolveConflict({ action: 'cancel' }),
            footer: h(React.Fragment, null,
              h(UiButton, { variant: 'outline', onClick: () => resolveConflict({ action: 'cancel' }) }, t('files.cancel')),
              conflict.review ? null : h(UiButton, { variant: 'outline', onClick: () => resolveConflict({ action: 'skip', applyAll: conflict.applyAll }) }, t('files.skip')),
              !conflict.targetIsDirectory
                ? h(UiButton, { variant: 'outline', style: { color: 'var(--dsw-alias-state-error-primary)' }, onClick: () => resolveConflict({ action: 'overwrite', applyAll: conflict.applyAll }) }, t(conflict.review && !conflict.existing ? 'files.stageContinue' : 'files.conflictOverwrite'))
                : null,
              conflict.review ? null : conflict.renameMode
                ? h(UiButton, { variant: 'primary', onClick: submitConflictRename }, t('files.confirm'))
                : h(UiButton, { variant: 'outline', onClick: () => setConflict({ ...conflict, renameMode: true, renameValue: conflict.suggestedName || conflict.name }) }, t('files.renameAction')),
            ),
          },
            h('div', { 'data-sdh-conflict': '', style: { display: 'flex', flexDirection: 'column', gap: 12 } },
              conflict.review ? h('p', { role: 'alert', style: { margin: 0 } }, t('files.stageChanged')) : null,
              h('p', { style: { margin: 0, wordBreak: 'break-all' } }, conflict.review ? conflict.path : t('files.conflictUploadPath', { path: conflict.path })),
              changeDetails(conflict.existing, conflict.size, conflict.server),
              error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
              conflict.renameMode
                ? h('input', {
                    autoFocus: true,
                    className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
                    style: { height: 28 },
                    value: conflict.renameValue,
                    onChange: (event) => setConflict({ ...conflict, renameValue: event.target.value }),
                    onKeyDown: (event) => {
                      if (event.key !== 'Enter') return
                      submitConflictRename()
                    },
                  })
                : null,
              conflict.review ? null : h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                h('button', {
                  type: 'button',
                  role: 'switch',
                  'aria-checked': conflict.applyAll ? 'true' : 'false',
                  'aria-label': t('files.applyAll'),
                  className: 'dsh-ssh-workbench-switch',
                  onClick: () => setConflict({ ...conflict, applyAll: !conflict.applyAll }),
                }, h('span', { className: 'dsh-ssh-workbench-switch-thumb' })),
                h('span', { style: panelUi.fieldLabel }, t('files.applyAll')),
              ),
            ),
          )
        : null

      const renameCard = renameTarget
        ? h(Modal, {
            open: true,
            name: 'files-rename',
            title: t('files.renameTitle'),
            closeLabel: t('common.close'),
            width: 380,
            onClose: () => { if (busy !== 'rename') setRenameTarget(null) },
            footer: h(React.Fragment, null,
              h(UiButton, { variant: 'outline', disabled: busy === 'rename', onClick: () => setRenameTarget(null) }, t('files.cancel')),
              h(UiButton, { variant: 'primary', disabled: busy === 'rename', onClick: submitRename }, t('files.confirm')),
            ),
          },
            error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
            h('input', {
              autoFocus: true,
              className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
              style: { height: 28 },
              value: renameValue,
              placeholder: t('files.name'),
              onChange: (event) => setRenameValue(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') submitRename() },
            }),
          )
        : null

      const renameOverwriteCard = renameOverwrite
        ? h(Modal, {
            open: true,
            name: 'files-rename-overwrite',
            title: t('files.overwriteTitle'),
            closeLabel: t('common.close'),
            width: 440,
            onClose: () => { if (busy !== 'rename') setRenameOverwrite(null) },
            footer: h(React.Fragment, null,
              h(UiButton, { variant: 'outline', disabled: busy === 'rename', onClick: () => setRenameOverwrite(null) }, t('files.cancel')),
              h(UiButton, { variant: 'primary', disabled: busy === 'rename', onClick: submitRenameOverwrite }, t('files.conflictOverwrite')),
            ),
          },
            error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
            h('p', { style: { margin: 0, wordBreak: 'break-all' } }, t('files.overwritePrompt', { path: renameOverwrite.targetPath })),
            changeDetails(entries.find((item) => item.path === renameOverwrite.targetPath), renameOverwrite.entry.size),
          )
        : null

      const deleteCard = deleteTarget
        ? h(Modal, {
            open: true,
            name: 'files-delete',
            title: t('files.deleteTitle'),
            closeLabel: t('common.close'),
            width: 440,
            onClose: () => { if (busy !== 'delete') setDeleteTarget(null) },
            footer: h(React.Fragment, null,
              h(UiButton, {
                variant: 'outline',
                autoFocus: true,
                disabled: busy === 'delete',
                onClick: () => setDeleteTarget(null),
              }, t('files.cancel')),
              h(UiButton, {
                variant: 'outline',
                style: { color: 'var(--dsw-alias-state-error-primary)' },
                disabled: busy === 'delete',
                onClick: confirmDelete,
              }, t('files.delete')),
            ),
          },
            error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
            h('p', { style: { margin: 0, wordBreak: 'break-all' } }, t('files.deleteConfirm', { name: deleteTarget.name })),
            deleteTarget.type === 'dir' ? h('p', { style: { margin: 0 } }, t('files.deleteDirHint')) : null,
          )
        : null

      const newFolderModal = dialog
        ? h(Modal, {
            open: true,
            name: 'files-new-folder',
            title: t('files.newFolderTitle'),
            closeLabel: t('common.close'),
            width: 380,
            onClose: () => { if (busy !== 'mkdir') setDialog(null) },
            footer: h(React.Fragment, null,
              h(UiButton, { variant: 'outline', disabled: busy === 'mkdir', onClick: () => setDialog(null) }, t('files.cancel')),
              h(UiButton, { variant: 'primary', disabled: busy === 'mkdir', onClick: submitDialog }, t('files.confirm')),
            ),
          },
            error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
            h('input', {
              autoFocus: true,
              className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
              style: { height: 28 },
              value: dialog.value,
              placeholder: t('files.name'),
              onChange: (event) => setDialog({ value: event.target.value }),
              onKeyDown: (event) => { if (event.key === 'Enter') submitDialog() },
            }),
          )
        : null

      const historyPanel = historyOpen
        ? h('div', { style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 8px 10px' }, 'data-sdh-transfer-history': '' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 } },
              h('strong', { style: { fontSize: 12, flex: 1 } }, t('files.history')),
              h('span', { style: { ...panelUi.fieldLabel, fontSize: 11 } }, t('files.transfersCount', { n: records.length })),
              h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' }, disabled: !records.some(row => row.status === 'completed'), onClick: clearRecords }, t('files.historyClear')),
              h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' }, onClick: () => setHistoryOpen(false) }, t('files.historyClose')),
            ),
            volatileHistory ? h('div', { role: 'alert' }, t('files.storageFailed')) : null,
            records.length === 0
              ? h('div', { className: 'dsh-ssh-workbench-files-note' }, t('files.historyEmpty'))
              : records.map((record) => {
                  const statusKey = record.status === 'completed' ? 'files.transferStatusCompleted'
                    : record.status === 'partial' ? 'files.transferStatusPartial'
                      : record.status === 'cancelled' ? 'files.transferStatusCancelled'
                        : 'files.transferStatusFailed'
                  const resumable = record.targetServer === server && record.stage && record.direction === 'upload' && record.kind === 'file' && Boolean(record.partPath) && Boolean(record.targetPath) && record.status !== 'completed'
                  return h('div', {
                    key: record.id,
                    'data-sdh-transfer-record': record.id,
                    'data-sdh-transfer-status': record.status,
                    'data-sdh-transfer-direction': record.direction,
                    style: { ...panelUi.card, marginBottom: 6, display: 'flex', gap: 8, alignItems: 'flex-start' },
                  },
                    h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
                      h('div', { style: { fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                        `${record.direction === 'download' ? t('files.transferDownload') : t('files.transferUpload')} · ${record.name}`),
                      h('div', { style: { ...panelUi.fieldLabel, fontSize: 11 } },
                        `${t(statusKey)} · ${filesFormatBytes(record.bytes || 0)} / ${filesFormatBytes(record.totalBytes || 0)} · ${filesSpeed(record.averageSpeed || 0)} · ${filesFormatTime(Math.floor((record.finishedAt || record.startedAt || Date.now()) / 1000))}`),
                      h('div', { style: { ...panelUi.fieldLabel, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: `${record.source} → ${record.destination}` },
                        `${record.source} → ${record.destination}`),
                      record.error ? h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-state-error-primary)', wordBreak: 'break-all' } }, record.error) : null,
                    ),
                    h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 } },
                      resumable
                        ? h('button', {
                            className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' },
                            onClick: () => {
                              setHistoryOpen(false)
                              setNotice(t('files.resumeSelect'))
                              triggerUploadInput(record)
                            },
                          }, t('files.historyResume'))
                        : null,
                      record.stage?.part && record.targetServer === server ? h(UiButton, { size: 'sm', variant: 'outline', disabled: !!busy || !!transfer, onClick: () => setDiscardTarget(record) }, t('files.discardPart')) : null,
                      h('button', { className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, padding: '2px 8px' }, onClick: () => removeRecord(record.id) }, t('files.historyDelete')),
                    ),
                  )
                }),
          )
        : null

      // Portal the row confirmation out of the column so the list never
      // reflows while it is visible.
      const filesToastNode = toast && Toast
        ? h(Toast, {
            key: toast.seq,
            text: toast.text,
            onDone: () => setToast((current) => (current && current.seq === toast.seq ? null : current)),
          })
        : null

      return h('div', {
        'data-sdh-files-root': '',
        style: {
          display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, boxSizing: 'border-box',
          fontSize: 'var(--dsh-content-font-size-secondary, 13px)', lineHeight: 1.5,
          color: 'var(--dsw-alias-label-primary, inherit)', background: 'transparent',
        },
      },
        props.resourceHeader?.(!!busy || !!transfer),
        h('div', {
          'data-sdh-files-header': '',
          className: 'dsh-ssh-workbench-files-header',
          style: {
            boxSizing: 'border-box', height: 38, flex: 'none', display: 'flex', alignItems: 'center', gap: 4,
            padding: '0 6px 0 16px', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
            overflowX: 'auto', overflowY: 'hidden',
          },
        },
          tool(t('files.back'), iconArrowLeft(), goBack, !server || backStack.length === 0),
          tool(t('files.home'), iconHome(), goHome, !server || dir === navRoot),
          editingPath
            ? h('input', {
                autoFocus: true,
                className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
                style: { flex: 1, minWidth: 40, height: 28, fontFamily: 'var(--ds-font-family-code)' },
                value: pathDraft,
                placeholder: t('files.enterPath'),
                onChange: (event) => setPathDraft(event.target.value),
                onFocus: (event) => { try { event.target.select() } catch { /* best effort */ } },
                onBlur: () => setEditingPath(false),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') submitPath()
                  else if (event.key === 'Escape') setEditingPath(false)
                },
              })
            : h('div', {
                role: 'button', tabIndex: 0, title: dir,
                onClick: beginPathEdit,
                onKeyDown: (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  beginPathEdit()
                },
                style: { display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0, overflowX: 'auto', overflowY: 'hidden', cursor: 'text', paddingLeft: 2 },
              },
                server
                  ? crumbs.map((crumb, index) => {
                      const isLast = index === crumbs.length - 1
                      return h('span', { key: crumb.path, style: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 } },
                        index > 1 ? h('span', { style: { color: 'var(--dsw-alias-label-tertiary, inherit)', padding: '0 1px' } }, pathSeparatorFor(navRoot)) : null,
                        h('button', {
                          type: 'button',
                          className: 'dsh-ssh-workbench-files-crumb',
                          title: crumb.path,
                          style: {
                            border: 0, background: '0 0', cursor: isLast ? 'text' : 'pointer', padding: '1px 3px', borderRadius: 'var(--dsw-radius-xs)',
                            fontSize: 13, fontFamily: 'inherit',
                            color: isLast ? 'var(--dsw-alias-label-primary, inherit)' : 'var(--dsw-alias-label-secondary, inherit)',
                          },
                          onClick: (event) => {
                            event.stopPropagation()
                            if (isLast) beginPathEdit()
                            else navigate(crumb.path)
                          },
                        }, crumb.label),
                      )
                    })
                  : null,
              ),
          localChrome
            ? null
            : h('input', {
                ref: uploadInputRef,
                type: 'file',
                multiple: true,
                style: { display: 'none' },
                onChange: onPickedFiles,
              }),
          localChrome
            ? null
            : tool(t('files.upload'), iconUpload(), () => triggerUploadInput(), !server || transfer != null),
          localChrome
            ? null
            : tool(t('files.newFolder'), iconFolderPlus(), () => setDialog({ value: '' }), !server || transfer != null),
          tool(showHidden ? t('files.hideHidden') : t('files.showHidden'), iconEye(showHidden), toggleHidden, !server, { 'aria-pressed': showHidden }),
          tool(t('files.refresh'), RefreshIcon ? h(RefreshIcon, { size: 15 }) : refreshingIcon(), () => loadDir(server, dir, true), !server),
          searchToggle,
          localChrome
            ? null
            : tool(t('files.history'), iconHistory(), () => setHistoryOpen((value) => !value), !server),
          viewSwitch,
          hideServerPicker ? null : picker,
          appsControl,
        ),
        searchBar,
        error ? h('div', { role: 'alert', style: { padding: '6px 10px 0', color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, lineHeight: '18px', wordBreak: 'break-all' } }, error) : null,
        error && listingFailed && props.resourceHeader && !busy && !transfer
          ? h(UiButton, { size: 'sm', variant: 'outline', style: { alignSelf: 'flex-start', margin: '4px 10px' }, disabled: loading, onClick: () => loadDir(server, dir, true) }, t('panel.retry'))
          : null,
        notice && Toast == null ? h('div', { role: 'status', style: { padding: '6px 10px 0', color: 'var(--dsw-alias-label-secondary, inherit)', fontSize: 12, lineHeight: '18px' } }, notice) : null,
        filesToastNode,
        transferBar,
        conflictCard,
        discardTarget ? h(Modal, { name: 'discard-part', open: true, width: 420, title: t('files.discardPart'), closeLabel: t('common.close'),
          onClose: () => setDiscardTarget(null), footer: h(React.Fragment, null,
            h(UiButton, { variant: 'outline', onClick: () => setDiscardTarget(null) }, t('files.cancel')),
            h(UiButton, { disabled: !!busy || !!transfer || discardTarget.targetServer !== server, onClick: () => discardPartial(discardTarget) }, t('files.discardPart'))),
        }, t('files.discardConfirm'), h('p', { style: { overflowWrap: 'anywhere' } }, discardTarget.targetServer + ' · ' + discardTarget.stage.partPath)) : null,
        renameCard,
        renameOverwriteCard,
        deleteCard,
        newFolderModal,
        !server
          ? h('div', { className: 'dsh-ssh-workbench-files-status' },
              h('p', null, servers.length === 0 ? t('files.noServers') : t('files.pickServerHint')),
            )
          : historyOpen
            ? historyPanel
            : searchView
              ? h('div', { style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '4px 0 8px', scrollbarGutter: 'stable' } }, searchView)
              : viewMode === 'grid'
                ? h('div', { ref: thumbGridRef, className: 'dsh-ssh-workbench-files-grid', 'data-sdh-files-layout': 'grid', style: { flex: 1, minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable' } },
                    upTile,
                    loading
                      ? h('div', { className: 'dsh-ssh-workbench-empty', style: { gridColumn: '1 / -1' } }, t('files.loading'))
                      : visibleEntries.length === 0
                        ? h('div', { className: 'dsh-ssh-workbench-empty', style: { gridColumn: '1 / -1' } }, t('files.empty'))
                        : visibleEntries.map(renderGridTile),
                  )
                : h('div', { 'data-sdh-files-layout': 'list', style: { flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 0 8px 8px', scrollbarGutter: 'stable' } },
                    h('div', { style: { display: 'flex', flexDirection: 'column' } },
                      upRow,
                      loading
                        ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.loading'))
                        : visibleEntries.length === 0
                          ? h('div', { className: 'dsh-ssh-workbench-empty' }, t('files.empty'))
                          : visibleEntries.map(renderListRow),
                    ),
                  ),
      )
    }

    const XTERM_CSS = "/**\n * Copyright (c) 2014 The xterm.js authors. All rights reserved.\n * Copyright (c) 2012-2013, Christopher Jeffrey (MIT License)\n * https://github.com/chjj/term.js\n * @license MIT\n *\n * Permission is hereby granted, free of charge, to any person obtaining a copy\n * of this software and associated documentation files (the \"Software\"), to deal\n * in the Software without restriction, including without limitation the rights\n * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell\n * copies of the Software, and to permit persons to whom the Software is\n * furnished to do so, subject to the following conditions:\n *\n * The above copyright notice and this permission notice shall be included in\n * all copies or substantial portions of the Software.\n *\n * THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\n * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\n * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\n * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\n * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\n * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN\n * THE SOFTWARE.\n *\n * Originally forked from (with the author's permission):\n *   Fabrice Bellard's javascript vt100 for jslinux:\n *   http://bellard.org/jslinux/\n *   Copyright (c) 2011 Fabrice Bellard\n *   The original design remains. The terminal itself\n *   has been extended to include xterm CSI codes, among\n *   other features.\n */\n\n/**\n *  Default styles for xterm.js\n */\n\n.xterm {\n    cursor: text;\n    position: relative;\n    user-select: none;\n    -ms-user-select: none;\n    -webkit-user-select: none;\n}\n\n.xterm.focus,\n.xterm:focus {\n    outline: none;\n}\n\n.xterm .xterm-helpers {\n    position: absolute;\n    top: 0;\n    /**\n     * The z-index of the helpers must be higher than the canvases in order for\n     * IMEs to appear on top.\n     */\n    z-index: 5;\n}\n\n.xterm .xterm-helper-textarea {\n    padding: 0;\n    border: 0;\n    margin: 0;\n    /* Move textarea out of the screen to the far left, so that the cursor is not visible */\n    position: absolute;\n    opacity: 0;\n    left: -9999em;\n    top: 0;\n    width: 0;\n    height: 0;\n    z-index: -5;\n    /** Prevent wrapping so the IME appears against the textarea at the correct position */\n    white-space: nowrap;\n    overflow: hidden;\n    resize: none;\n}\n\n.xterm .composition-view {\n    /* TODO: Composition position got messed up somewhere */\n    background: #000;\n    color: #FFF;\n    display: none;\n    position: absolute;\n    white-space: nowrap;\n    z-index: 1;\n}\n\n.xterm .composition-view.active {\n    display: block;\n}\n\n.xterm .xterm-viewport {\n    /* On OS X this is required in order for the scroll bar to appear fully opaque */\n    background-color: #000;\n    overflow-y: scroll;\n    cursor: default;\n    position: absolute;\n    right: 0;\n    left: 0;\n    top: 0;\n    bottom: 0;\n}\n\n.xterm .xterm-screen {\n    position: relative;\n}\n\n.xterm .xterm-screen canvas {\n    position: absolute;\n    left: 0;\n    top: 0;\n}\n\n.xterm-char-measure-element {\n    display: inline-block;\n    visibility: hidden;\n    position: absolute;\n    top: 0;\n    left: -9999em;\n    line-height: normal;\n}\n\n.xterm.enable-mouse-events {\n    /* When mouse events are enabled (eg. tmux), revert to the standard pointer cursor */\n    cursor: default;\n}\n\n.xterm.xterm-cursor-pointer,\n.xterm .xterm-cursor-pointer {\n    cursor: pointer;\n}\n\n.xterm.column-select.focus {\n    /* Column selection mode */\n    cursor: crosshair;\n}\n\n.xterm .xterm-accessibility:not(.debug),\n.xterm .xterm-message {\n    position: absolute;\n    left: 0;\n    top: 0;\n    bottom: 0;\n    right: 0;\n    z-index: 10;\n    color: transparent;\n    pointer-events: none;\n}\n\n.xterm .xterm-accessibility-tree:not(.debug) *::selection {\n  color: transparent;\n}\n\n.xterm .xterm-accessibility-tree {\n  font-family: monospace;\n  user-select: text;\n  white-space: pre;\n}\n\n.xterm .xterm-accessibility-tree > div {\n  transform-origin: left;\n  width: fit-content;\n}\n\n.xterm .live-region {\n    position: absolute;\n    left: -9999px;\n    width: 1px;\n    height: 1px;\n    overflow: hidden;\n}\n\n.xterm-dim {\n    /* Dim should not apply to background, so the opacity of the foreground color is applied\n     * explicitly in the generated class and reset to 1 here */\n    opacity: 1 !important;\n}\n\n.xterm-underline-1 { text-decoration: underline; }\n.xterm-underline-2 { text-decoration: double underline; }\n.xterm-underline-3 { text-decoration: wavy underline; }\n.xterm-underline-4 { text-decoration: dotted underline; }\n.xterm-underline-5 { text-decoration: dashed underline; }\n\n.xterm-overline {\n    text-decoration: overline;\n}\n\n.xterm-overline.xterm-underline-1 { text-decoration: overline underline; }\n.xterm-overline.xterm-underline-2 { text-decoration: overline double underline; }\n.xterm-overline.xterm-underline-3 { text-decoration: overline wavy underline; }\n.xterm-overline.xterm-underline-4 { text-decoration: overline dotted underline; }\n.xterm-overline.xterm-underline-5 { text-decoration: overline dashed underline; }\n\n.xterm-strikethrough {\n    text-decoration: line-through;\n}\n\n.xterm-screen .xterm-decoration-container .xterm-decoration {\n\tz-index: 6;\n\tposition: absolute;\n}\n\n.xterm-screen .xterm-decoration-container .xterm-decoration.xterm-decoration-top-layer {\n\tz-index: 7;\n}\n\n.xterm-decoration-overview-ruler {\n    z-index: 8;\n    position: absolute;\n    top: 0;\n    right: 0;\n    pointer-events: none;\n}\n\n.xterm-decoration-top {\n    z-index: 2;\n    position: relative;\n}\n\n\n\n/* Derived from vs/base/browser/ui/scrollbar/media/scrollbar.css */\n\n/* xterm.js customization: Override xterm's cursor style */\n.xterm .xterm-scrollable-element > .scrollbar {\n    cursor: default;\n}\n\n/* Arrows */\n.xterm .xterm-scrollable-element > .scrollbar > .scra {\n\tcursor: pointer;\n\tfont-size: 11px !important;\n}\n\n.xterm .xterm-scrollable-element > .visible {\n\topacity: 1;\n\n\t/* Background rule added for IE9 - to allow clicks on dom node */\n\tbackground:rgba(0,0,0,0);\n\n\ttransition: opacity 100ms linear;\n\t/* In front of peek view */\n\tz-index: 11;\n}\n.xterm .xterm-scrollable-element > .invisible {\n\topacity: 0;\n\tpointer-events: none;\n}\n.xterm .xterm-scrollable-element > .invisible.fade {\n\ttransition: opacity 800ms linear;\n}\n\n/* Scrollable Content Inset Shadow */\n.xterm .xterm-scrollable-element > .shadow {\n\tposition: absolute;\n\tdisplay: none;\n}\n.xterm .xterm-scrollable-element > .shadow.top {\n\tdisplay: block;\n\ttop: 0;\n\tleft: 3px;\n\theight: 3px;\n\twidth: 100%;\n\tbox-shadow: var(--vscode-scrollbar-shadow, #000) 0 6px 6px -6px inset;\n}\n.xterm .xterm-scrollable-element > .shadow.left {\n\tdisplay: block;\n\ttop: 3px;\n\tleft: 0;\n\theight: 100%;\n\twidth: 3px;\n\tbox-shadow: var(--vscode-scrollbar-shadow, #000) 6px 0 6px -6px inset;\n}\n.xterm .xterm-scrollable-element > .shadow.top-left-corner {\n\tdisplay: block;\n\ttop: 0;\n\tleft: 0;\n\theight: 3px;\n\twidth: 3px;\n}\n.xterm .xterm-scrollable-element > .shadow.top.left {\n\tbox-shadow: var(--vscode-scrollbar-shadow, #000) 6px 0 6px -6px inset;\n}\n"

    // ── SSH Workbench: left-rail page with a terminal and a file browser ──
    // The page lives in the layout's main panel (opened by the left sidebar
    // row); terminal sessions are hosted by the plugin and rendered with a
    // vendored xterm chunk, so the transport stays on the authenticated routes.
    const WORKBENCH_PANEL_ID = 'dsh-ssh-workbench/workbench'
    const WORKBENCH_THEME_KEY = 'dsh-ssh-workbench.workbench.theme'
    const WORKBENCH_RATIO_KEY = 'dsh-ssh-workbench.workbench.ratio'
    const WORKBENCH_FILES_COLLAPSED_KEY = 'dsh-ssh-workbench.workbench.filesCollapsed'
    const WORKBENCH_DARK_TERM_THEME = Object.freeze({
      background: '#1e1e1e',
      foreground: '#d4d4d4',
      cursor: '#d4d4d4',
      selectionBackground: 'rgba(255,255,255,.20)',
    })
    const WORKBENCH_LIGHT_TERM_THEME = Object.freeze({
      background: '#ffffff',
      foreground: '#1f2328',
      cursor: '#1f2328',
      selectionBackground: 'rgba(0,0,0,.12)',
    })
    // Opening a remote terminal connects before the route answers, so the click
    // used to sit silent for the whole ssh2 handshake (15s by default). The
    // client now shows a pending row immediately and gives up slightly later
    // than the transport, so a slow-but-alive host still wins over this timer.
    const WORKBENCH_OPEN_TIMEOUT_MS = 20000
    // A failed login-home probe is retried instead of pinning the pane to '/'
    // for the rest of the session. The cooldown keeps a sleeping host from
    // costing an SSH handshake on every single tab switch.
    const WORKBENCH_HOME_RETRY_MS = 2000
    // Upper bound on a single home probe, so a hung fetch cannot keep the
    // resource marked "in flight" and quietly block every later retry.
    const WORKBENCH_HOME_PROBE_TIMEOUT_MS = 20000
    // While a pane stays on an unreachable resource the probe backs off up to
    // this cap, so a host that comes back is picked up without a tab switch
    // while a dead one is not handshaked on a tight loop.
    const WORKBENCH_HOME_MAX_RETRY_MS = 60000

    /**
     * Exponential backoff for a pane parked on a resource that will not answer:
     * 2s, 4s, 8s … capped at a minute. Extracted so it can be unit-tested
     * without mounting the whole workbench.
     */
    function homeRetryDelay(failures) {
      const count = Number.isFinite(failures) && failures > 0 ? Math.min(Math.floor(failures), 10) : 1
      return Math.min(WORKBENCH_HOME_RETRY_MS * 2 ** (count - 1), WORKBENCH_HOME_MAX_RETRY_MS)
    }
    const SIDEBAR_PREF_CACHE_KEY = 'dsh-ssh-workbench.sidebar.enabled'
    const SIDEBAR_PREF_SOURCE = 'dsh-ssh-workbench-sidebar-pref'

    function readSidebarPrefCache() {
      try {
        const stored = window.localStorage.getItem(SIDEBAR_PREF_CACHE_KEY)
        return stored == null ? true : stored === '1'
      } catch {
        return true
      }
    }

    function writeSidebarPrefCache(enabled) {
      try { window.localStorage.setItem(SIDEBAR_PREF_CACHE_KEY, enabled ? '1' : '0') } catch { /* storage unavailable */ }
    }

    let xtermLoadPromise = null
    let xtermStyleInstalled = false
    function installXtermStyle() {
      if (xtermStyleInstalled || typeof document === 'undefined') return
      xtermStyleInstalled = true
      const style = document.createElement('style')
      style.setAttribute('data-sdh-xterm', '')
      style.textContent = XTERM_CSS + '\n.dsh-ssh-workbench-wb-term .xterm{height:100%;padding:0 2px}\n.dsh-ssh-workbench-wb-term .xterm-viewport{background:transparent !important}\n'
      document.head.appendChild(style)
    }
    // The renderer is vendored into this bundle instead of loaded from a
    // dynamic <script>: the shell's CSP may not allow an injected script URL,
    // and the Desktop carrier has no HTTP route at all.
    function installXtermVendor() {
"use strict";(()=>{var xr=Object.defineProperty,Dn=Object.getOwnPropertyDescriptor,Bn=(e,t)=>{for(var i in t)xr(e,i,{get:t[i],enumerable:!0})},q=(e,t,i,s)=>{for(var r=s>1?void 0:s?Dn(t,i):t,n=e.length-1,o;n>=0;n--)(o=e[n])&&(r=(s?o(t,i,r):o(r))||r);return s&&r&&xr(t,i,r),r},y=(e,t)=>(i,s)=>t(i,s,e),ys="Terminal input",Bi={get:()=>ys,set:e=>ys=e},Cs="Too much output to announce, navigate to rows manually to read",Ri={get:()=>Cs,set:e=>Cs=e};function Rn(e){return e.replace(/\r?\n/g,"\r")}function Ln(e,t){return t?"\x1B[200~"+e+"\x1B[201~":e}function Mn(e,t){e.clipboardData&&e.clipboardData.setData("text/plain",t.selectionText),e.preventDefault()}function Pn(e,t,i,s){if(e.stopPropagation(),e.clipboardData){let r=e.clipboardData.getData("text/plain");Er(r,t,i,s)}}function Er(e,t,i,s){e=Rn(e),e=Ln(e,i.decPrivateModes.bracketedPasteMode&&s.rawOptions.ignoreBracketedPasteMode!==!0),i.triggerDataEvent(e,!0),t.value=""}function Dr(e,t,i){let s=i.getBoundingClientRect(),r=e.clientX-s.left-10,n=e.clientY-s.top-10;t.style.width="20px",t.style.height="20px",t.style.left=`${r}px`,t.style.top=`${n}px`,t.style.zIndex="1000",t.focus()}function ks(e,t,i,s,r){Dr(e,t,i),r&&s.rightClickSelect(e),t.value=s.selectionText,t.select()}function Ue(e){return e>65535?(e-=65536,String.fromCharCode((e>>10)+55296)+String.fromCharCode(e%1024+56320)):String.fromCharCode(e)}function ri(e,t=0,i=e.length){let s="";for(let r=t;r<i;++r){let n=e[r];n>65535?(n-=65536,s+=String.fromCharCode((n>>10)+55296)+String.fromCharCode(n%1024+56320)):s+=String.fromCharCode(n)}return s}var Tn=class{constructor(){this._interim=0}clear(){this._interim=0}decode(e,t){let i=e.length;if(!i)return 0;let s=0,r=0;if(this._interim){let n=e.charCodeAt(r++);56320<=n&&n<=57343?t[s++]=(this._interim-55296)*1024+n-56320+65536:(t[s++]=this._interim,t[s++]=n),this._interim=0}for(let n=r;n<i;++n){let o=e.charCodeAt(n);if(55296<=o&&o<=56319){if(++n>=i)return this._interim=o,s;let a=e.charCodeAt(n);56320<=a&&a<=57343?t[s++]=(o-55296)*1024+a-56320+65536:(t[s++]=o,t[s++]=a);continue}o!==65279&&(t[s++]=o)}return s}},An=class{constructor(){this.interim=new Uint8Array(3)}clear(){this.interim.fill(0)}decode(e,t){let i=e.length;if(!i)return 0;let s=0,r,n,o,a,l=0,h=0;if(this.interim[0]){let u=!1,f=this.interim[0];f&=(f&224)===192?31:(f&240)===224?15:7;let _=0,p;for(;(p=this.interim[++_]&63)&&_<4;)f<<=6,f|=p;let C=(this.interim[0]&224)===192?2:(this.interim[0]&240)===224?3:4,D=C-_;for(;h<D;){if(h>=i)return 0;if(p=e[h++],(p&192)!==128){h--,u=!0;break}else this.interim[_++]=p,f<<=6,f|=p&63}u||(C===2?f<128?h--:t[s++]=f:C===3?f<2048||f>=55296&&f<=57343||f===65279||(t[s++]=f):f<65536||f>1114111||(t[s++]=f)),this.interim.fill(0)}let d=i-4,c=h;for(;c<i;){for(;c<d&&!((r=e[c])&128)&&!((n=e[c+1])&128)&&!((o=e[c+2])&128)&&!((a=e[c+3])&128);)t[s++]=r,t[s++]=n,t[s++]=o,t[s++]=a,c+=4;if(r=e[c++],r<128)t[s++]=r;else if((r&224)===192){if(c>=i)return this.interim[0]=r,s;if(n=e[c++],(n&192)!==128){c--;continue}if(l=(r&31)<<6|n&63,l<128){c--;continue}t[s++]=l}else if((r&240)===224){if(c>=i)return this.interim[0]=r,s;if(n=e[c++],(n&192)!==128){c--;continue}if(c>=i)return this.interim[0]=r,this.interim[1]=n,s;if(o=e[c++],(o&192)!==128){c--;continue}if(l=(r&15)<<12|(n&63)<<6|o&63,l<2048||l>=55296&&l<=57343||l===65279)continue;t[s++]=l}else if((r&248)===240){if(c>=i)return this.interim[0]=r,s;if(n=e[c++],(n&192)!==128){c--;continue}if(c>=i)return this.interim[0]=r,this.interim[1]=n,s;if(o=e[c++],(o&192)!==128){c--;continue}if(c>=i)return this.interim[0]=r,this.interim[1]=n,this.interim[2]=o,s;if(a=e[c++],(a&192)!==128){c--;continue}if(l=(r&7)<<18|(n&63)<<12|(o&63)<<6|a&63,l<65536||l>1114111)continue;t[s++]=l}}return s}},Br="",qe=" ",Bt=class Rr{constructor(){this.fg=0,this.bg=0,this.extended=new jt}static toColorRGB(t){return[t>>>16&255,t>>>8&255,t&255]}static fromColorRGB(t){return(t[0]&255)<<16|(t[1]&255)<<8|t[2]&255}clone(){let t=new Rr;return t.fg=this.fg,t.bg=this.bg,t.extended=this.extended.clone(),t}isInverse(){return this.fg&67108864}isBold(){return this.fg&134217728}isUnderline(){return this.hasExtendedAttrs()&&this.extended.underlineStyle!==0?1:this.fg&268435456}isBlink(){return this.fg&536870912}isInvisible(){return this.fg&1073741824}isItalic(){return this.bg&67108864}isDim(){return this.bg&134217728}isStrikethrough(){return this.fg&2147483648}isProtected(){return this.bg&536870912}isOverline(){return this.bg&1073741824}getFgColorMode(){return this.fg&50331648}getBgColorMode(){return this.bg&50331648}isFgRGB(){return(this.fg&50331648)===50331648}isBgRGB(){return(this.bg&50331648)===50331648}isFgPalette(){return(this.fg&50331648)===16777216||(this.fg&50331648)===33554432}isBgPalette(){return(this.bg&50331648)===16777216||(this.bg&50331648)===33554432}isFgDefault(){return(this.fg&50331648)===0}isBgDefault(){return(this.bg&50331648)===0}isAttributeDefault(){return this.fg===0&&this.bg===0}getFgColor(){switch(this.fg&50331648){case 16777216:case 33554432:return this.fg&255;case 50331648:return this.fg&16777215;default:return-1}}getBgColor(){switch(this.bg&50331648){case 16777216:case 33554432:return this.bg&255;case 50331648:return this.bg&16777215;default:return-1}}hasExtendedAttrs(){return this.bg&268435456}updateExtended(){this.extended.isEmpty()?this.bg&=-268435457:this.bg|=268435456}getUnderlineColor(){if(this.bg&268435456&&~this.extended.underlineColor)switch(this.extended.underlineColor&50331648){case 16777216:case 33554432:return this.extended.underlineColor&255;case 50331648:return this.extended.underlineColor&16777215;default:return this.getFgColor()}return this.getFgColor()}getUnderlineColorMode(){return this.bg&268435456&&~this.extended.underlineColor?this.extended.underlineColor&50331648:this.getFgColorMode()}isUnderlineColorRGB(){return this.bg&268435456&&~this.extended.underlineColor?(this.extended.underlineColor&50331648)===50331648:this.isFgRGB()}isUnderlineColorPalette(){return this.bg&268435456&&~this.extended.underlineColor?(this.extended.underlineColor&50331648)===16777216||(this.extended.underlineColor&50331648)===33554432:this.isFgPalette()}isUnderlineColorDefault(){return this.bg&268435456&&~this.extended.underlineColor?(this.extended.underlineColor&50331648)===0:this.isFgDefault()}getUnderlineStyle(){return this.fg&268435456?this.bg&268435456?this.extended.underlineStyle:1:0}getUnderlineVariantOffset(){return this.extended.underlineVariantOffset}},jt=class Lr{constructor(t=0,i=0){this._ext=0,this._urlId=0,this._ext=t,this._urlId=i}get ext(){return this._urlId?this._ext&-469762049|this.underlineStyle<<26:this._ext}set ext(t){this._ext=t}get underlineStyle(){return this._urlId?5:(this._ext&469762048)>>26}set underlineStyle(t){this._ext&=-469762049,this._ext|=t<<26&469762048}get underlineColor(){return this._ext&67108863}set underlineColor(t){this._ext&=-67108864,this._ext|=t&67108863}get urlId(){return this._urlId}set urlId(t){this._urlId=t}get underlineVariantOffset(){let t=(this._ext&3758096384)>>29;return t<0?t^4294967288:t}set underlineVariantOffset(t){this._ext&=536870911,this._ext|=t<<29&3758096384}clone(){return new Lr(this._ext,this._urlId)}isEmpty(){return this.underlineStyle===0&&this._urlId===0}},we=class Mr extends Bt{constructor(){super(...arguments),this.content=0,this.fg=0,this.bg=0,this.extended=new jt,this.combinedData=""}static fromCharData(t){let i=new Mr;return i.setFromCharData(t),i}isCombined(){return this.content&2097152}getWidth(){return this.content>>22}getChars(){return this.content&2097152?this.combinedData:this.content&2097151?Ue(this.content&2097151):""}getCode(){return this.isCombined()?this.combinedData.charCodeAt(this.combinedData.length-1):this.content&2097151}setFromCharData(t){this.fg=t[0],this.bg=0;let i=!1;if(t[1].length>2)i=!0;else if(t[1].length===2){let s=t[1].charCodeAt(0);if(55296<=s&&s<=56319){let r=t[1].charCodeAt(1);56320<=r&&r<=57343?this.content=(s-55296)*1024+r-56320+65536|t[2]<<22:i=!0}else i=!0}else this.content=t[1].charCodeAt(0)|t[2]<<22;i&&(this.combinedData=t[1],this.content=2097152|t[2]<<22)}getAsCharData(){return[this.fg,this.getChars(),this.getWidth(),this.getCode()]}},xs="di$target",Li="di$dependencies",_i=new Map;function On(e){return e[Li]||[]}function se(e){if(_i.has(e))return _i.get(e);let t=function(i,s,r){if(arguments.length!==3)throw new Error("@IServiceName-decorator can only be used to decorate a parameter");In(t,i,r)};return t._id=e,_i.set(e,t),t}function In(e,t,i){t[xs]===t?t[Li].push({id:e,index:i}):(t[Li]=[{id:e,index:i}],t[xs]=t)}var ce=se("BufferService"),Pr=se("CoreMouseService"),tt=se("CoreService"),Nn=se("CharsetService"),_s=se("InstantiationService"),Tr=se("LogService"),de=se("OptionsService"),Ar=se("OscLinkService"),Hn=se("UnicodeService"),Rt=se("DecorationService"),Mi=class{constructor(e,t,i){this._bufferService=e,this._optionsService=t,this._oscLinkService=i}provideLinks(e,t){let i=this._bufferService.buffer.lines.get(e-1);if(!i){t(void 0);return}let s=[],r=this._optionsService.rawOptions.linkHandler,n=new we,o=i.getTrimmedLength(),a=-1,l=-1,h=!1;for(let d=0;d<o;d++)if(!(l===-1&&!i.hasContent(d))){if(i.loadCell(d,n),n.hasExtendedAttrs()&&n.extended.urlId)if(l===-1){l=d,a=n.extended.urlId;continue}else h=n.extended.urlId!==a;else l!==-1&&(h=!0);if(h||l!==-1&&d===o-1){let c=this._oscLinkService.getLinkData(a)?.uri;if(c){let u={start:{x:l+1,y:e},end:{x:d+(!h&&d===o-1?1:0),y:e}},f=!1;if(!r?.allowNonHttpProtocols)try{let _=new URL(c);["http:","https:"].includes(_.protocol)||(f=!0)}catch{f=!0}f||s.push({text:c,range:u,activate:(_,p)=>r?r.activate(_,p,u):Wn(_,p),hover:(_,p)=>r?.hover?.(_,p,u),leave:(_,p)=>r?.leave?.(_,p,u)})}h=!1,n.hasExtendedAttrs()&&n.extended.urlId?(l=d,a=n.extended.urlId):(l=-1,a=-1)}}t(s)}};Mi=q([y(0,ce),y(1,de),y(2,Ar)],Mi);function Wn(e,t){if(confirm(`Do you want to navigate to ${t}?

WARNING: This link could potentially be dangerous`)){let i=window.open();if(i){try{i.opener=null}catch{}i.location.href=t}else console.warn("Opening link blocked as opener could not be cleared")}}var ni=se("CharSizeService"),Oe=se("CoreBrowserService"),us=se("MouseService"),Ie=se("RenderService"),zn=se("SelectionService"),Or=se("CharacterJoinerService"),nt=se("ThemeService"),Ir=se("LinkProviderService"),Fn=class{constructor(){this.listeners=[],this.unexpectedErrorHandler=function(e){setTimeout(()=>{throw e.stack?Es.isErrorNoTelemetry(e)?new Es(e.message+`

`+e.stack):new Error(e.message+`

`+e.stack):e},0)}}addListener(e){return this.listeners.push(e),()=>{this._removeListener(e)}}emit(e){this.listeners.forEach(t=>{t(e)})}_removeListener(e){this.listeners.splice(this.listeners.indexOf(e),1)}setUnexpectedErrorHandler(e){this.unexpectedErrorHandler=e}getUnexpectedErrorHandler(){return this.unexpectedErrorHandler}onUnexpectedError(e){this.unexpectedErrorHandler(e),this.emit(e)}onUnexpectedExternalError(e){this.unexpectedErrorHandler(e)}},$n=new Fn;function Wt(e){Kn(e)||$n.onUnexpectedError(e)}var Pi="Canceled";function Kn(e){return e instanceof Un?!0:e instanceof Error&&e.name===Pi&&e.message===Pi}var Un=class extends Error{constructor(){super(Pi),this.name=this.message}};function qn(e){return e?new Error(`Illegal argument: ${e}`):new Error("Illegal argument")}var Es=class Ti extends Error{constructor(t){super(t),this.name="CodeExpectedError"}static fromError(t){if(t instanceof Ti)return t;let i=new Ti;return i.message=t.message,i.stack=t.stack,i}static isErrorNoTelemetry(t){return t.name==="CodeExpectedError"}},Ai=class Nr extends Error{constructor(t){super(t||"An unexpected bug occurred."),Object.setPrototypeOf(this,Nr.prototype)}};function Vn(e,t,i=0,s=e.length){let r=i,n=s;for(;r<n;){let o=Math.floor((r+n)/2);t(e[o])?r=o+1:n=o}return r-1}var Yn=class Hr{constructor(t){this._array=t,this._findLastMonotonousLastIdx=0}findLastMonotonous(t){if(Hr.assertInvariants){if(this._prevFindLastPredicate){for(let s of this._array)if(this._prevFindLastPredicate(s)&&!t(s))throw new Error("MonotonousArray: current predicate must be weaker than (or equal to) the previous predicate.")}this._prevFindLastPredicate=t}let i=Vn(this._array,t,this._findLastMonotonousLastIdx);return this._findLastMonotonousLastIdx=i+1,i===-1?void 0:this._array[i]}};Yn.assertInvariants=!1;function ue(e,t=0){return e[e.length-(1+t)]}var Wr;(e=>{function t(n){return n<0}e.isLessThan=t;function i(n){return n<=0}e.isLessThanOrEqual=i;function s(n){return n>0}e.isGreaterThan=s;function r(n){return n===0}e.isNeitherLessOrGreaterThan=r,e.greaterThan=1,e.lessThan=-1,e.neitherLessOrGreaterThan=0})(Wr||={});function Xn(e,t){return(i,s)=>t(e(i),e(s))}var jn=(e,t)=>e-t,Ds=class Oi{constructor(t){this.iterate=t}forEach(t){this.iterate(i=>(t(i),!0))}toArray(){let t=[];return this.iterate(i=>(t.push(i),!0)),t}filter(t){return new Oi(i=>this.iterate(s=>t(s)?i(s):!0))}map(t){return new Oi(i=>this.iterate(s=>i(t(s))))}some(t){let i=!1;return this.iterate(s=>(i=t(s),!i)),i}findFirst(t){let i;return this.iterate(s=>t(s)?(i=s,!1):!0),i}findLast(t){let i;return this.iterate(s=>(t(s)&&(i=s),!0)),i}findLastMaxBy(t){let i,s=!0;return this.iterate(r=>((s||Wr.isGreaterThan(t(r,i)))&&(s=!1,i=r),!0)),i}};Ds.empty=new Ds(e=>{});function Gn(e,t){let i=Object.create(null);for(let s of e){let r=t(s),n=i[r];n||(n=i[r]=[]),n.push(s)}return i}var Bs,Rs,_l=class{constructor(e,t){this.toKey=t,this._map=new Map,this[Bs]="SetWithKey";for(let i of e)this.add(i)}get size(){return this._map.size}add(e){let t=this.toKey(e);return this._map.set(t,e),this}delete(e){return this._map.delete(this.toKey(e))}has(e){return this._map.has(this.toKey(e))}*entries(){for(let e of this._map.values())yield[e,e]}keys(){return this.values()}*values(){for(let e of this._map.values())yield e}clear(){this._map.clear()}forEach(e,t){this._map.forEach(i=>e.call(t,i,i,this))}[(Rs=Symbol.iterator,Bs=Symbol.toStringTag,Rs)](){return this.values()}},Jn=class{constructor(){this.map=new Map}add(e,t){let i=this.map.get(e);i||(i=new Set,this.map.set(e,i)),i.add(t)}delete(e,t){let i=this.map.get(e);i&&(i.delete(t),i.size===0&&this.map.delete(e))}forEach(e,t){let i=this.map.get(e);i&&i.forEach(t)}get(e){return this.map.get(e)||new Set}};function Zn(e,t){let i=this,s=!1,r;return function(){if(s)return r;if(s=!0,t)try{r=e.apply(i,arguments)}finally{t()}else r=e.apply(i,arguments);return r}}var zr;(e=>{function t(E){return E&&typeof E=="object"&&typeof E[Symbol.iterator]=="function"}e.is=t;let i=Object.freeze([]);function s(){return i}e.empty=s;function*r(E){yield E}e.single=r;function n(E){return t(E)?E:r(E)}e.wrap=n;function o(E){return E||i}e.from=o;function*a(E){for(let T=E.length-1;T>=0;T--)yield E[T]}e.reverse=a;function l(E){return!E||E[Symbol.iterator]().next().done===!0}e.isEmpty=l;function h(E){return E[Symbol.iterator]().next().value}e.first=h;function d(E,T){let A=0;for(let re of E)if(T(re,A++))return!0;return!1}e.some=d;function c(E,T){for(let A of E)if(T(A))return A}e.find=c;function*u(E,T){for(let A of E)T(A)&&(yield A)}e.filter=u;function*f(E,T){let A=0;for(let re of E)yield T(re,A++)}e.map=f;function*_(E,T){let A=0;for(let re of E)yield*T(re,A++)}e.flatMap=_;function*p(...E){for(let T of E)yield*T}e.concat=p;function C(E,T,A){let re=A;for(let be of E)re=T(re,be);return re}e.reduce=C;function*D(E,T,A=E.length){for(T<0&&(T+=E.length),A<0?A+=E.length:A>E.length&&(A=E.length);T<A;T++)yield E[T]}e.slice=D;function I(E,T=Number.POSITIVE_INFINITY){let A=[];if(T===0)return[A,E];let re=E[Symbol.iterator]();for(let be=0;be<T;be++){let Ce=re.next();if(Ce.done)return[A,e.empty()];A.push(Ce.value)}return[A,{[Symbol.iterator](){return re}}]}e.consume=I;async function M(E){let T=[];for await(let A of E)T.push(A);return Promise.resolve(T)}e.asyncToArray=M})(zr||={});var Qn=!1,Ze=null,eo=class Fr{constructor(){this.livingDisposables=new Map}getDisposableData(t){let i=this.livingDisposables.get(t);return i||(i={parent:null,source:null,isSingleton:!1,value:t,idx:Fr.idx++},this.livingDisposables.set(t,i)),i}trackDisposable(t){let i=this.getDisposableData(t);i.source||(i.source=new Error().stack)}setParent(t,i){let s=this.getDisposableData(t);s.parent=i}markAsDisposed(t){this.livingDisposables.delete(t)}markAsSingleton(t){this.getDisposableData(t).isSingleton=!0}getRootParent(t,i){let s=i.get(t);if(s)return s;let r=t.parent?this.getRootParent(this.getDisposableData(t.parent),i):t;return i.set(t,r),r}getTrackedDisposables(){let t=new Map;return[...this.livingDisposables.entries()].filter(([,i])=>i.source!==null&&!this.getRootParent(i,t).isSingleton).flatMap(([i])=>i)}computeLeakingDisposables(t=10,i){let s;if(i)s=i;else{let l=new Map,h=[...this.livingDisposables.values()].filter(c=>c.source!==null&&!this.getRootParent(c,l).isSingleton);if(h.length===0)return;let d=new Set(h.map(c=>c.value));if(s=h.filter(c=>!(c.parent&&d.has(c.parent))),s.length===0)throw new Error("There are cyclic diposable chains!")}if(!s)return;function r(l){function h(c,u){for(;c.length>0&&u.some(f=>typeof f=="string"?f===c[0]:c[0].match(f));)c.shift()}let d=l.source.split(`
`).map(c=>c.trim().replace("at ","")).filter(c=>c!=="");return h(d,["Error",/^trackDisposable \(.*\)$/,/^DisposableTracker.trackDisposable \(.*\)$/]),d.reverse()}let n=new Jn;for(let l of s){let h=r(l);for(let d=0;d<=h.length;d++)n.add(h.slice(0,d).join(`
`),l)}s.sort(Xn(l=>l.idx,jn));let o="",a=0;for(let l of s.slice(0,t)){a++;let h=r(l),d=[];for(let c=0;c<h.length;c++){let u=h[c];u=`(shared with ${n.get(h.slice(0,c+1).join(`
`)).size}/${s.length} leaks) at ${u}`;let f=n.get(h.slice(0,c).join(`
`)),_=Gn([...f].map(p=>r(p)[c]),p=>p);delete _[h[c]];for(let[p,C]of Object.entries(_))d.unshift(`    - stacktraces of ${C.length} other leaks continue with ${p}`);d.unshift(u)}o+=`


==================== Leaking disposable ${a}/${s.length}: ${l.value.constructor.name} ====================
${d.join(`
`)}
============================================================

`}return s.length>t&&(o+=`


... and ${s.length-t} more leaking disposables

`),{leaks:s,details:o}}};eo.idx=0;function to(e){Ze=e}if(Qn){let e="__is_disposable_tracked__";to(new class{trackDisposable(t){let i=new Error("Potentially leaked disposable").stack;setTimeout(()=>{t[e]||console.log(i)},3e3)}setParent(t,i){if(t&&t!==R.None)try{t[e]=!0}catch{}}markAsDisposed(t){if(t&&t!==R.None)try{t[e]=!0}catch{}}markAsSingleton(t){}})}function oi(e){return Ze?.trackDisposable(e),e}function hi(e){Ze?.markAsDisposed(e)}function kt(e,t){Ze?.setParent(e,t)}function io(e,t){if(Ze)for(let i of e)Ze.setParent(i,t)}function Ls(e){return Ze?.markAsSingleton(e),e}function Qe(e){if(zr.is(e)){let t=[];for(let i of e)if(i)try{i.dispose()}catch(s){t.push(s)}if(t.length===1)throw t[0];if(t.length>1)throw new AggregateError(t,"Encountered errors while disposing of store");return Array.isArray(e)?[]:e}else if(e)return e.dispose(),e}function so(...e){let t=W(()=>Qe(e));return io(e,t),t}function W(e){let t=oi({dispose:Zn(()=>{hi(t),e()})});return t}var $r=class Kr{constructor(){this._toDispose=new Set,this._isDisposed=!1,oi(this)}dispose(){this._isDisposed||(hi(this),this._isDisposed=!0,this.clear())}get isDisposed(){return this._isDisposed}clear(){if(this._toDispose.size!==0)try{Qe(this._toDispose)}finally{this._toDispose.clear()}}add(t){if(!t)return t;if(t===this)throw new Error("Cannot register a disposable on itself!");return kt(t,this),this._isDisposed?Kr.DISABLE_DISPOSED_WARNING||console.warn(new Error("Trying to add a disposable to a DisposableStore that has already been disposed of. The added object will be leaked!").stack):this._toDispose.add(t),t}delete(t){if(t){if(t===this)throw new Error("Cannot dispose a disposable on itself!");this._toDispose.delete(t),t.dispose()}}deleteAndLeak(t){t&&this._toDispose.has(t)&&(this._toDispose.delete(t),kt(t,null))}};$r.DISABLE_DISPOSED_WARNING=!1;var Ve=$r,R=class{constructor(){this._store=new Ve,oi(this),kt(this._store,this)}dispose(){hi(this),this._store.dispose()}_register(e){if(e===this)throw new Error("Cannot register a disposable on itself!");return this._store.add(e)}};R.None=Object.freeze({dispose(){}});var rt=class{constructor(){this._isDisposed=!1,oi(this)}get value(){return this._isDisposed?void 0:this._value}set value(e){this._isDisposed||e===this._value||(this._value?.dispose(),e&&kt(e,this),this._value=e)}clear(){this.value=void 0}dispose(){this._isDisposed=!0,hi(this),this._value?.dispose(),this._value=void 0}clearAndLeak(){let e=this._value;return this._value=void 0,e&&kt(e,null),e}},ge=typeof window=="object"?window:globalThis,Ii=class Ni{constructor(t){this.element=t,this.next=Ni.Undefined,this.prev=Ni.Undefined}};Ii.Undefined=new Ii(void 0);var $=Ii,Ms=class{constructor(){this._first=$.Undefined,this._last=$.Undefined,this._size=0}get size(){return this._size}isEmpty(){return this._first===$.Undefined}clear(){let e=this._first;for(;e!==$.Undefined;){let t=e.next;e.prev=$.Undefined,e.next=$.Undefined,e=t}this._first=$.Undefined,this._last=$.Undefined,this._size=0}unshift(e){return this._insert(e,!1)}push(e){return this._insert(e,!0)}_insert(e,t){let i=new $(e);if(this._first===$.Undefined)this._first=i,this._last=i;else if(t){let r=this._last;this._last=i,i.prev=r,r.next=i}else{let r=this._first;this._first=i,i.next=r,r.prev=i}this._size+=1;let s=!1;return()=>{s||(s=!0,this._remove(i))}}shift(){if(this._first!==$.Undefined){let e=this._first.element;return this._remove(this._first),e}}pop(){if(this._last!==$.Undefined){let e=this._last.element;return this._remove(this._last),e}}_remove(e){if(e.prev!==$.Undefined&&e.next!==$.Undefined){let t=e.prev;t.next=e.next,e.next.prev=t}else e.prev===$.Undefined&&e.next===$.Undefined?(this._first=$.Undefined,this._last=$.Undefined):e.next===$.Undefined?(this._last=this._last.prev,this._last.next=$.Undefined):e.prev===$.Undefined&&(this._first=this._first.next,this._first.prev=$.Undefined);this._size-=1}*[Symbol.iterator](){let e=this._first;for(;e!==$.Undefined;)yield e.element,e=e.next}},ro=globalThis.performance&&typeof globalThis.performance.now=="function",no=class Ur{static create(t){return new Ur(t)}constructor(t){this._now=ro&&t===!1?Date.now:globalThis.performance.now.bind(globalThis.performance),this._startTime=this._now(),this._stopTime=-1}stop(){this._stopTime=this._now()}reset(){this._startTime=this._now(),this._stopTime=-1}elapsed(){return this._stopTime!==-1?this._stopTime-this._startTime:this._now()-this._startTime}},oo=!1,Ps=!1,ho=!1,oe;(e=>{e.None=()=>R.None;function t(w){if(ho){let{onDidAddListener:m}=w,k=zi.create(),b=0;w.onDidAddListener=()=>{++b===2&&(console.warn("snapshotted emitter LIKELY used public and SHOULD HAVE BEEN created with DisposableStore. snapshotted here"),k.print()),m?.()}}}function i(w,m){return u(w,()=>{},0,void 0,!0,void 0,m)}e.defer=i;function s(w){return(m,k=null,b)=>{let x=!1,S;return S=w(P=>{if(!x)return S?S.dispose():x=!0,m.call(k,P)},null,b),x&&S.dispose(),S}}e.once=s;function r(w,m,k){return d((b,x=null,S)=>w(P=>b.call(x,m(P)),null,S),k)}e.map=r;function n(w,m,k){return d((b,x=null,S)=>w(P=>{m(P),b.call(x,P)},null,S),k)}e.forEach=n;function o(w,m,k){return d((b,x=null,S)=>w(P=>m(P)&&b.call(x,P),null,S),k)}e.filter=o;function a(w){return w}e.signal=a;function l(...w){return(m,k=null,b)=>{let x=so(...w.map(S=>S(P=>m.call(k,P))));return c(x,b)}}e.any=l;function h(w,m,k,b){let x=k;return r(w,S=>(x=m(x,S),x),b)}e.reduce=h;function d(w,m){let k,b={onWillAddFirstListener(){k=w(x.fire,x)},onDidRemoveLastListener(){k?.dispose()}};m||t(b);let x=new v(b);return m?.add(x),x.event}function c(w,m){return m instanceof Array?m.push(w):m&&m.add(w),w}function u(w,m,k=100,b=!1,x=!1,S,P){let F,ne,ke,Le=0,Z,Ne={leakWarningThreshold:S,onWillAddFirstListener(){F=w(Ye=>{Le++,ne=m(ne,Ye),b&&!ke&&(ae.fire(ne),ne=void 0),Z=()=>{let ht=ne;ne=void 0,ke=void 0,(!b||Le>1)&&ae.fire(ht),Le=0},typeof k=="number"?(clearTimeout(ke),ke=setTimeout(Z,k)):ke===void 0&&(ke=0,queueMicrotask(Z))})},onWillRemoveListener(){x&&Le>0&&Z?.()},onDidRemoveLastListener(){Z=void 0,F.dispose()}};P||t(Ne);let ae=new v(Ne);return P?.add(ae),ae.event}e.debounce=u;function f(w,m=0,k){return e.debounce(w,(b,x)=>b?(b.push(x),b):[x],m,void 0,!0,void 0,k)}e.accumulate=f;function _(w,m=(b,x)=>b===x,k){let b=!0,x;return o(w,S=>{let P=b||!m(S,x);return b=!1,x=S,P},k)}e.latch=_;function p(w,m,k){return[e.filter(w,m,k),e.filter(w,b=>!m(b),k)]}e.split=p;function C(w,m=!1,k=[],b){let x=k.slice(),S=w(ne=>{x?x.push(ne):F.fire(ne)});b&&b.add(S);let P=()=>{x?.forEach(ne=>F.fire(ne)),x=null},F=new v({onWillAddFirstListener(){S||(S=w(ne=>F.fire(ne)),b&&b.add(S))},onDidAddFirstListener(){x&&(m?setTimeout(P):P())},onDidRemoveLastListener(){S&&S.dispose(),S=null}});return b&&b.add(F),F.event}e.buffer=C;function D(w,m){return(k,b,x)=>{let S=m(new M);return w(function(P){let F=S.evaluate(P);F!==I&&k.call(b,F)},void 0,x)}}e.chain=D;let I=Symbol("HaltChainable");class M{constructor(){this.steps=[]}map(m){return this.steps.push(m),this}forEach(m){return this.steps.push(k=>(m(k),k)),this}filter(m){return this.steps.push(k=>m(k)?k:I),this}reduce(m,k){let b=k;return this.steps.push(x=>(b=m(b,x),b)),this}latch(m=(k,b)=>k===b){let k=!0,b;return this.steps.push(x=>{let S=k||!m(x,b);return k=!1,b=x,S?x:I}),this}evaluate(m){for(let k of this.steps)if(m=k(m),m===I)break;return m}}function E(w,m,k=b=>b){let b=(...F)=>P.fire(k(...F)),x=()=>w.on(m,b),S=()=>w.removeListener(m,b),P=new v({onWillAddFirstListener:x,onDidRemoveLastListener:S});return P.event}e.fromNodeEventEmitter=E;function T(w,m,k=b=>b){let b=(...F)=>P.fire(k(...F)),x=()=>w.addEventListener(m,b),S=()=>w.removeEventListener(m,b),P=new v({onWillAddFirstListener:x,onDidRemoveLastListener:S});return P.event}e.fromDOMEventEmitter=T;function A(w){return new Promise(m=>s(w)(m))}e.toPromise=A;function re(w){let m=new v;return w.then(k=>{m.fire(k)},()=>{m.fire(void 0)}).finally(()=>{m.dispose()}),m.event}e.fromPromise=re;function be(w,m){return w(k=>m.fire(k))}e.forward=be;function Ce(w,m,k){return m(k),w(b=>m(b))}e.runAndSubscribe=Ce;class Pt{constructor(m,k){this._observable=m,this._counter=0,this._hasChanged=!1;let b={onWillAddFirstListener:()=>{m.addObserver(this)},onDidRemoveLastListener:()=>{m.removeObserver(this)}};k||t(b),this.emitter=new v(b),k&&k.add(this.emitter)}beginUpdate(m){this._counter++}handlePossibleChange(m){}handleChange(m,k){this._hasChanged=!0}endUpdate(m){this._counter--,this._counter===0&&(this._observable.reportChanges(),this._hasChanged&&(this._hasChanged=!1,this.emitter.fire(this._observable.get())))}}function z(w,m){return new Pt(w,m).emitter.event}e.fromObservable=z;function ci(w){return(m,k,b)=>{let x=0,S=!1,P={beginUpdate(){x++},endUpdate(){x--,x===0&&(w.reportChanges(),S&&(S=!1,m.call(k)))},handlePossibleChange(){},handleChange(){S=!0}};w.addObserver(P),w.reportChanges();let F={dispose(){w.removeObserver(P)}};return b instanceof Ve?b.add(F):Array.isArray(b)&&b.push(F),F}}e.fromObservableLight=ci})(oe||={});var Hi=class Wi{constructor(t){this.listenerCount=0,this.invocationCount=0,this.elapsedOverall=0,this.durations=[],this.name=`${t}_${Wi._idPool++}`,Wi.all.add(this)}start(t){this._stopWatch=new no,this.listenerCount=t}stop(){if(this._stopWatch){let t=this._stopWatch.elapsed();this.durations.push(t),this.elapsedOverall+=t,this.invocationCount+=1,this._stopWatch=void 0}}};Hi.all=new Set,Hi._idPool=0;var ao=Hi,Ts=-1,qr=class Vr{constructor(t,i,s=(Vr._idPool++).toString(16).padStart(3,"0")){this._errorHandler=t,this.threshold=i,this.name=s,this._warnCountdown=0}dispose(){this._stacks?.clear()}check(t,i){let s=this.threshold;if(s<=0||i<s)return;this._stacks||(this._stacks=new Map);let r=this._stacks.get(t.value)||0;if(this._stacks.set(t.value,r+1),this._warnCountdown-=1,this._warnCountdown<=0){this._warnCountdown=s*.5;let[n,o]=this.getMostFrequentStack(),a=`[${this.name}] potential listener LEAK detected, having ${i} listeners already. MOST frequent listener (${o}):`;console.warn(a),console.warn(n);let l=new co(a,n);this._errorHandler(l)}return()=>{let n=this._stacks.get(t.value)||0;this._stacks.set(t.value,n-1)}}getMostFrequentStack(){if(!this._stacks)return;let t,i=0;for(let[s,r]of this._stacks)(!t||i<r)&&(t=[s,r],i=r);return t}};qr._idPool=1;var lo=qr,zi=class Yr{constructor(t){this.value=t}static create(){let t=new Error;return new Yr(t.stack??"")}print(){console.warn(this.value.split(`
`).slice(2).join(`
`))}},co=class extends Error{constructor(e,t){super(e),this.name="ListenerLeakError",this.stack=t}},_o=class extends Error{constructor(e,t){super(e),this.name="ListenerRefusalError",this.stack=t}},uo=0,zt=class{constructor(e){this.value=e,this.id=uo++}},fo=2,po=(e,t)=>{if(e instanceof zt)t(e);else for(let i=0;i<e.length;i++){let s=e[i];s&&t(s)}},Ft;if(oo){let e=[];setInterval(()=>{e.length!==0&&(console.warn("[LEAKING LISTENERS] GC'ed these listeners that were NOT yet disposed:"),console.warn(e.join(`
`)),e.length=0)},3e3),Ft=new FinalizationRegistry(t=>{typeof t=="string"&&e.push(t)})}var v=class{constructor(e){this._size=0,this._options=e,this._leakageMon=Ts>0||this._options?.leakWarningThreshold?new lo(e?.onListenerError??Wt,this._options?.leakWarningThreshold??Ts):void 0,this._perfMon=this._options?._profName?new ao(this._options._profName):void 0,this._deliveryQueue=this._options?.deliveryQueue}dispose(){if(!this._disposed){if(this._disposed=!0,this._deliveryQueue?.current===this&&this._deliveryQueue.reset(),this._listeners){if(Ps){let e=this._listeners;queueMicrotask(()=>{po(e,t=>t.stack?.print())})}this._listeners=void 0,this._size=0}this._options?.onDidRemoveLastListener?.(),this._leakageMon?.dispose()}}get event(){return this._event??=(e,t,i)=>{if(this._leakageMon&&this._size>this._leakageMon.threshold**2){let a=`[${this._leakageMon.name}] REFUSES to accept new listeners because it exceeded its threshold by far (${this._size} vs ${this._leakageMon.threshold})`;console.warn(a);let l=this._leakageMon.getMostFrequentStack()??["UNKNOWN stack",-1],h=new _o(`${a}. HINT: Stack shows most frequent listener (${l[1]}-times)`,l[0]);return(this._options?.onListenerError||Wt)(h),R.None}if(this._disposed)return R.None;t&&(e=e.bind(t));let s=new zt(e),r,n;this._leakageMon&&this._size>=Math.ceil(this._leakageMon.threshold*.2)&&(s.stack=zi.create(),r=this._leakageMon.check(s.stack,this._size+1)),Ps&&(s.stack=n??zi.create()),this._listeners?this._listeners instanceof zt?(this._deliveryQueue??=new go,this._listeners=[this._listeners,s]):this._listeners.push(s):(this._options?.onWillAddFirstListener?.(this),this._listeners=s,this._options?.onDidAddFirstListener?.(this)),this._size++;let o=W(()=>{Ft?.unregister(o),r?.(),this._removeListener(s)});if(i instanceof Ve?i.add(o):Array.isArray(i)&&i.push(o),Ft){let a=new Error().stack.split(`
`).slice(2,3).join(`
`).trim(),l=/(file:|vscode-file:\/\/vscode-app)?(\/[^:]*:\d+:\d+)/.exec(a);Ft.register(o,l?.[2]??a,o)}return o},this._event}_removeListener(e){if(this._options?.onWillRemoveListener?.(this),!this._listeners)return;if(this._size===1){this._listeners=void 0,this._options?.onDidRemoveLastListener?.(this),this._size=0;return}let t=this._listeners,i=t.indexOf(e);if(i===-1)throw console.log("disposed?",this._disposed),console.log("size?",this._size),console.log("arr?",JSON.stringify(this._listeners)),new Error("Attempted to dispose unknown listener");this._size--,t[i]=void 0;let s=this._deliveryQueue.current===this;if(this._size*fo<=t.length){let r=0;for(let n=0;n<t.length;n++)t[n]?t[r++]=t[n]:s&&(this._deliveryQueue.end--,r<this._deliveryQueue.i&&this._deliveryQueue.i--);t.length=r}}_deliver(e,t){if(!e)return;let i=this._options?.onListenerError||Wt;if(!i){e.value(t);return}try{e.value(t)}catch(s){i(s)}}_deliverQueue(e){let t=e.current._listeners;for(;e.i<e.end;)this._deliver(t[e.i++],e.value);e.reset()}fire(e){if(this._deliveryQueue?.current&&(this._deliverQueue(this._deliveryQueue),this._perfMon?.stop()),this._perfMon?.start(this._size),this._listeners)if(this._listeners instanceof zt)this._deliver(this._listeners,e);else{let t=this._deliveryQueue;t.enqueue(this,e,this._listeners.length),this._deliverQueue(t)}this._perfMon?.stop()}hasListeners(){return this._size>0}},go=class{constructor(){this.i=-1,this.end=0}enqueue(e,t,i){this.i=0,this.end=i,this.current=e,this.value=t}reset(){this.i=this.end,this.current=void 0,this.value=void 0}},Fi=class{constructor(){this.mapWindowIdToZoomLevel=new Map,this._onDidChangeZoomLevel=new v,this.onDidChangeZoomLevel=this._onDidChangeZoomLevel.event,this.mapWindowIdToZoomFactor=new Map,this._onDidChangeFullscreen=new v,this.onDidChangeFullscreen=this._onDidChangeFullscreen.event,this.mapWindowIdToFullScreen=new Map}getZoomLevel(t){return this.mapWindowIdToZoomLevel.get(this.getWindowId(t))??0}setZoomLevel(t,i){if(this.getZoomLevel(i)===t)return;let s=this.getWindowId(i);this.mapWindowIdToZoomLevel.set(s,t),this._onDidChangeZoomLevel.fire(s)}getZoomFactor(t){return this.mapWindowIdToZoomFactor.get(this.getWindowId(t))??1}setZoomFactor(t,i){this.mapWindowIdToZoomFactor.set(this.getWindowId(i),t)}setFullscreen(t,i){if(this.isFullscreen(i)===t)return;let s=this.getWindowId(i);this.mapWindowIdToFullScreen.set(s,t),this._onDidChangeFullscreen.fire(s)}isFullscreen(t){return!!this.mapWindowIdToFullScreen.get(this.getWindowId(t))}getWindowId(t){return t.vscodeWindowId}};Fi.INSTANCE=new Fi;var fs=Fi;function vo(e,t,i){typeof t=="string"&&(t=e.matchMedia(t)),t.addEventListener("change",i)}var fl=fs.INSTANCE.onDidChangeZoomLevel;function mo(e){return fs.INSTANCE.getZoomFactor(e)}var pl=fs.INSTANCE.onDidChangeFullscreen,ot=typeof navigator=="object"?navigator.userAgent:"",$i=ot.indexOf("Firefox")>=0,$t=ot.indexOf("AppleWebKit")>=0,ps=ot.indexOf("Chrome")>=0,Xr=!ps&&ot.indexOf("Safari")>=0,gl=ot.indexOf("Electron/")>=0,vl=ot.indexOf("Android")>=0,Kt=!1;if(typeof ge.matchMedia=="function"){let e=ge.matchMedia("(display-mode: standalone) or (display-mode: window-controls-overlay)"),t=ge.matchMedia("(display-mode: fullscreen)");Kt=e.matches,vo(ge,e,({matches:i})=>{Kt&&t.matches||(Kt=i)})}function So(){return Kt}var st="en",Gt=!1,Jt=!1,yt=!1,wo=!1,jr=!1,Gr=!1,bo=!1,yo=!1,Co=!1,ko=!1,At,Ut=st,As=st,xo,Pe,Ae=globalThis,pe;typeof Ae.vscode<"u"&&typeof Ae.vscode.process<"u"?pe=Ae.vscode.process:typeof process<"u"&&typeof process?.versions?.node=="string"&&(pe=process);var Jr=typeof pe?.versions?.electron=="string",Eo=Jr&&pe?.type==="renderer";if(typeof pe=="object"){Gt=pe.platform==="win32",Jt=pe.platform==="darwin",yt=pe.platform==="linux",wo=yt&&!!pe.env.SNAP&&!!pe.env.SNAP_REVISION,bo=Jr,Co=!!pe.env.CI||!!pe.env.BUILD_ARTIFACTSTAGINGDIRECTORY,At=st,Ut=st;let e=pe.env.VSCODE_NLS_CONFIG;if(e)try{let t=JSON.parse(e);At=t.userLocale,As=t.osLocale,Ut=t.resolvedLanguage||st,xo=t.languagePack?.translationsConfigFile}catch{}jr=!0}else typeof navigator=="object"&&!Eo?(Pe=navigator.userAgent,Gt=Pe.indexOf("Windows")>=0,Jt=Pe.indexOf("Macintosh")>=0,yo=(Pe.indexOf("Macintosh")>=0||Pe.indexOf("iPad")>=0||Pe.indexOf("iPhone")>=0)&&!!navigator.maxTouchPoints&&navigator.maxTouchPoints>0,yt=Pe.indexOf("Linux")>=0,ko=Pe?.indexOf("Mobi")>=0,Gr=!0,Ut=globalThis._VSCODE_NLS_LANGUAGE||st,At=navigator.language.toLowerCase(),As=At):console.error("Unable to resolve platform.");var ui=0;Jt?ui=1:Gt?ui=3:yt&&(ui=2);var Zr=Gt,Be=Jt,Do=yt,fi=jr,Bo=Gr&&typeof Ae.importScripts=="function",ml=Bo?Ae.origin:void 0,Re=Pe,ze=Ut,Ro;(e=>{function t(){return ze}e.value=t;function i(){return ze.length===2?ze==="en":ze.length>=3?ze[0]==="e"&&ze[1]==="n"&&ze[2]==="-":!1}e.isDefaultVariant=i;function s(){return ze==="en"}e.isDefault=s})(Ro||={});var Lo=typeof Ae.postMessage=="function"&&!Ae.importScripts,Mo=(()=>{if(Lo){let e=[];Ae.addEventListener("message",i=>{if(i.data&&i.data.vscodeScheduleAsyncWork)for(let s=0,r=e.length;s<r;s++){let n=e[s];if(n.id===i.data.vscodeScheduleAsyncWork){e.splice(s,1),n.callback();return}}});let t=0;return i=>{let s=++t;e.push({id:s,callback:i}),Ae.postMessage({vscodeScheduleAsyncWork:s},"*")}}return e=>setTimeout(e)})(),Po=!!(Re&&Re.indexOf("Chrome")>=0),Sl=!!(Re&&Re.indexOf("Firefox")>=0),wl=!!(!Po&&Re&&Re.indexOf("Safari")>=0),bl=!!(Re&&Re.indexOf("Edg/")>=0),yl=!!(Re&&Re.indexOf("Android")>=0),Fe=typeof navigator=="object"?navigator:{},Cl={clipboard:{writeText:fi||document.queryCommandSupported&&document.queryCommandSupported("copy")||!!(Fe&&Fe.clipboard&&Fe.clipboard.writeText),readText:fi||!!(Fe&&Fe.clipboard&&Fe.clipboard.readText)},keyboard:fi||So()?0:Fe.keyboard||Xr?1:2,touch:"ontouchstart"in ge||Fe.maxTouchPoints>0,pointerEvents:ge.PointerEvent&&("ontouchstart"in ge||navigator.maxTouchPoints>0)},gs=class{constructor(){this._keyCodeToStr=[],this._strToKeyCode=Object.create(null)}define(e,t){this._keyCodeToStr[e]=t,this._strToKeyCode[t.toLowerCase()]=e}keyCodeToStr(e){return this._keyCodeToStr[e]}strToKeyCode(e){return this._strToKeyCode[e.toLowerCase()]||0}},pi=new gs,Os=new gs,Is=new gs,To=new Array(230),Qr;(e=>{function t(a){return pi.keyCodeToStr(a)}e.toString=t;function i(a){return pi.strToKeyCode(a)}e.fromString=i;function s(a){return Os.keyCodeToStr(a)}e.toUserSettingsUS=s;function r(a){return Is.keyCodeToStr(a)}e.toUserSettingsGeneral=r;function n(a){return Os.strToKeyCode(a)||Is.strToKeyCode(a)}e.fromUserSettings=n;function o(a){if(a>=98&&a<=113)return null;switch(a){case 16:return"Up";case 18:return"Down";case 15:return"Left";case 17:return"Right"}return pi.keyCodeToStr(a)}e.toElectronAccelerator=o})(Qr||={});var Ao=class en{constructor(t,i,s,r,n){this.ctrlKey=t,this.shiftKey=i,this.altKey=s,this.metaKey=r,this.keyCode=n}equals(t){return t instanceof en&&this.ctrlKey===t.ctrlKey&&this.shiftKey===t.shiftKey&&this.altKey===t.altKey&&this.metaKey===t.metaKey&&this.keyCode===t.keyCode}getHashCode(){let t=this.ctrlKey?"1":"0",i=this.shiftKey?"1":"0",s=this.altKey?"1":"0",r=this.metaKey?"1":"0";return`K${t}${i}${s}${r}${this.keyCode}`}isModifierKey(){return this.keyCode===0||this.keyCode===5||this.keyCode===57||this.keyCode===6||this.keyCode===4}toKeybinding(){return new Oo([this])}isDuplicateModifierCase(){return this.ctrlKey&&this.keyCode===5||this.shiftKey&&this.keyCode===4||this.altKey&&this.keyCode===6||this.metaKey&&this.keyCode===57}},Oo=class{constructor(e){if(e.length===0)throw qn("chords");this.chords=e}getHashCode(){let e="";for(let t=0,i=this.chords.length;t<i;t++)t!==0&&(e+=";"),e+=this.chords[t].getHashCode();return e}equals(e){if(e===null||this.chords.length!==e.chords.length)return!1;for(let t=0;t<this.chords.length;t++)if(!this.chords[t].equals(e.chords[t]))return!1;return!0}};function Io(e){if(e.charCode){let i=String.fromCharCode(e.charCode).toUpperCase();return Qr.fromString(i)}let t=e.keyCode;if(t===3)return 7;if($i)switch(t){case 59:return 85;case 60:if(Do)return 97;break;case 61:return 86;case 107:return 109;case 109:return 111;case 173:return 88;case 224:if(Be)return 57;break}else if($t&&(Be&&t===93||!Be&&t===92))return 57;return To[t]||0}var No=Be?256:2048,Ho=512,Wo=1024,zo=Be?2048:256,Ki=class{constructor(e){this._standardKeyboardEventBrand=!0;let t=e;this.browserEvent=t,this.target=t.target,this.ctrlKey=t.ctrlKey,this.shiftKey=t.shiftKey,this.altKey=t.altKey,this.metaKey=t.metaKey,this.altGraphKey=t.getModifierState?.("AltGraph"),this.keyCode=Io(t),this.code=t.code,this.ctrlKey=this.ctrlKey||this.keyCode===5,this.altKey=this.altKey||this.keyCode===6,this.shiftKey=this.shiftKey||this.keyCode===4,this.metaKey=this.metaKey||this.keyCode===57,this._asKeybinding=this._computeKeybinding(),this._asKeyCodeChord=this._computeKeyCodeChord()}preventDefault(){this.browserEvent&&this.browserEvent.preventDefault&&this.browserEvent.preventDefault()}stopPropagation(){this.browserEvent&&this.browserEvent.stopPropagation&&this.browserEvent.stopPropagation()}toKeyCodeChord(){return this._asKeyCodeChord}equals(e){return this._asKeybinding===e}_computeKeybinding(){let e=0;this.keyCode!==5&&this.keyCode!==4&&this.keyCode!==6&&this.keyCode!==57&&(e=this.keyCode);let t=0;return this.ctrlKey&&(t|=No),this.altKey&&(t|=Ho),this.shiftKey&&(t|=Wo),this.metaKey&&(t|=zo),t|=e,t}_computeKeyCodeChord(){let e=0;return this.keyCode!==5&&this.keyCode!==4&&this.keyCode!==6&&this.keyCode!==57&&(e=this.keyCode),new Ao(this.ctrlKey,this.shiftKey,this.altKey,this.metaKey,e)}},Ns=new WeakMap;function Fo(e){if(!e.parent||e.parent===e)return null;try{let t=e.location,i=e.parent.location;if(t.origin!=="null"&&i.origin!=="null"&&t.origin!==i.origin)return null}catch{return null}return e.parent}var $o=class{static getSameOriginWindowChain(e){let t=Ns.get(e);if(!t){t=[],Ns.set(e,t);let i=e,s;do s=Fo(i),s?t.push({window:new WeakRef(i),iframeElement:i.frameElement||null}):t.push({window:new WeakRef(i),iframeElement:null}),i=s;while(i)}return t.slice(0)}static getPositionOfChildWindowRelativeToAncestorWindow(e,t){if(!t||e===t)return{top:0,left:0};let i=0,s=0,r=this.getSameOriginWindowChain(e);for(let n of r){let o=n.window.deref();if(i+=o?.scrollY??0,s+=o?.scrollX??0,o===t||!n.iframeElement)break;let a=n.iframeElement.getBoundingClientRect();i+=a.top,s+=a.left}return{top:i,left:s}}},gt=class{constructor(e,t){this.timestamp=Date.now(),this.browserEvent=t,this.leftButton=t.button===0,this.middleButton=t.button===1,this.rightButton=t.button===2,this.buttons=t.buttons,this.target=t.target,this.detail=t.detail||1,t.type==="dblclick"&&(this.detail=2),this.ctrlKey=t.ctrlKey,this.shiftKey=t.shiftKey,this.altKey=t.altKey,this.metaKey=t.metaKey,typeof t.pageX=="number"?(this.posx=t.pageX,this.posy=t.pageY):(this.posx=t.clientX+this.target.ownerDocument.body.scrollLeft+this.target.ownerDocument.documentElement.scrollLeft,this.posy=t.clientY+this.target.ownerDocument.body.scrollTop+this.target.ownerDocument.documentElement.scrollTop);let i=$o.getPositionOfChildWindowRelativeToAncestorWindow(e,t.view);this.posx-=i.left,this.posy-=i.top}preventDefault(){this.browserEvent.preventDefault()}stopPropagation(){this.browserEvent.stopPropagation()}},Hs=class{constructor(e,t=0,i=0){this.browserEvent=e||null,this.target=e?e.target||e.targetNode||e.srcElement:null,this.deltaY=i,this.deltaX=t;let s=!1;if(ps){let r=navigator.userAgent.match(/Chrome\/(\d+)/);s=(r?parseInt(r[1]):123)<=122}if(e){let r=e,n=e,o=e.view?.devicePixelRatio||1;if(typeof r.wheelDeltaY<"u")s?this.deltaY=r.wheelDeltaY/(120*o):this.deltaY=r.wheelDeltaY/120;else if(typeof n.VERTICAL_AXIS<"u"&&n.axis===n.VERTICAL_AXIS)this.deltaY=-n.detail/3;else if(e.type==="wheel"){let a=e;a.deltaMode===a.DOM_DELTA_LINE?$i&&!Be?this.deltaY=-e.deltaY/3:this.deltaY=-e.deltaY:this.deltaY=-e.deltaY/40}if(typeof r.wheelDeltaX<"u")Xr&&Zr?this.deltaX=-(r.wheelDeltaX/120):s?this.deltaX=r.wheelDeltaX/(120*o):this.deltaX=r.wheelDeltaX/120;else if(typeof n.HORIZONTAL_AXIS<"u"&&n.axis===n.HORIZONTAL_AXIS)this.deltaX=-e.detail/3;else if(e.type==="wheel"){let a=e;a.deltaMode===a.DOM_DELTA_LINE?$i&&!Be?this.deltaX=-e.deltaX/3:this.deltaX=-e.deltaX:this.deltaX=-e.deltaX/40}this.deltaY===0&&this.deltaX===0&&e.wheelDelta&&(s?this.deltaY=e.wheelDelta/(120*o):this.deltaY=e.wheelDelta/120)}}preventDefault(){this.browserEvent?.preventDefault()}stopPropagation(){this.browserEvent?.stopPropagation()}},tn=Object.freeze(function(e,t){let i=setTimeout(e.bind(t),0);return{dispose(){clearTimeout(i)}}}),Ko;(e=>{function t(i){return i===e.None||i===e.Cancelled||i instanceof Uo?!0:!i||typeof i!="object"?!1:typeof i.isCancellationRequested=="boolean"&&typeof i.onCancellationRequested=="function"}e.isCancellationToken=t,e.None=Object.freeze({isCancellationRequested:!1,onCancellationRequested:oe.None}),e.Cancelled=Object.freeze({isCancellationRequested:!0,onCancellationRequested:tn})})(Ko||={});var Uo=class{constructor(){this._isCancelled=!1,this._emitter=null}cancel(){this._isCancelled||(this._isCancelled=!0,this._emitter&&(this._emitter.fire(void 0),this.dispose()))}get isCancellationRequested(){return this._isCancelled}get onCancellationRequested(){return this._isCancelled?tn:(this._emitter||(this._emitter=new v),this._emitter.event)}dispose(){this._emitter&&(this._emitter.dispose(),this._emitter=null)}};var vs=class{constructor(e,t){this._isDisposed=!1,this._token=-1,typeof e=="function"&&typeof t=="number"&&this.setIfNotSet(e,t)}dispose(){this.cancel(),this._isDisposed=!0}cancel(){this._token!==-1&&(clearTimeout(this._token),this._token=-1)}cancelAndSet(e,t){if(this._isDisposed)throw new Ai("Calling 'cancelAndSet' on a disposed TimeoutTimer");this.cancel(),this._token=setTimeout(()=>{this._token=-1,e()},t)}setIfNotSet(e,t){if(this._isDisposed)throw new Ai("Calling 'setIfNotSet' on a disposed TimeoutTimer");this._token===-1&&(this._token=setTimeout(()=>{this._token=-1,e()},t))}},qo=class{constructor(){this.disposable=void 0,this.isDisposed=!1}cancel(){this.disposable?.dispose(),this.disposable=void 0}cancelAndSet(e,t,i=globalThis){if(this.isDisposed)throw new Ai("Calling 'cancelAndSet' on a disposed IntervalTimer");this.cancel();let s=i.setInterval(()=>{e()},t);this.disposable=W(()=>{i.clearInterval(s),this.disposable=void 0})}dispose(){this.cancel(),this.isDisposed=!0}},Vo,gi;(function(){typeof globalThis.requestIdleCallback!="function"||typeof globalThis.cancelIdleCallback!="function"?gi=(e,t)=>{Mo(()=>{if(i)return;let s=Date.now()+15;t(Object.freeze({didTimeout:!0,timeRemaining(){return Math.max(0,s-Date.now())}}))});let i=!1;return{dispose(){i||(i=!0)}}}:gi=(e,t,i)=>{let s=e.requestIdleCallback(t,typeof i=="number"?{timeout:i}:void 0),r=!1;return{dispose(){r||(r=!0,e.cancelIdleCallback(s))}}},Vo=e=>gi(globalThis,e)})();var Yo;(e=>{async function t(s){let r,n=await Promise.all(s.map(o=>o.then(a=>a,a=>{r||(r=a)})));if(typeof r<"u")throw r;return n}e.settled=t;function i(s){return new Promise(async(r,n)=>{try{await s(r,n)}catch(o){n(o)}})}e.withAsyncBody=i})(Yo||={});var Ws=class me{static fromArray(t){return new me(i=>{i.emitMany(t)})}static fromPromise(t){return new me(async i=>{i.emitMany(await t)})}static fromPromises(t){return new me(async i=>{await Promise.all(t.map(async s=>i.emitOne(await s)))})}static merge(t){return new me(async i=>{await Promise.all(t.map(async s=>{for await(let r of s)i.emitOne(r)}))})}constructor(t,i){this._state=0,this._results=[],this._error=null,this._onReturn=i,this._onStateChanged=new v,queueMicrotask(async()=>{let s={emitOne:r=>this.emitOne(r),emitMany:r=>this.emitMany(r),reject:r=>this.reject(r)};try{await Promise.resolve(t(s)),this.resolve()}catch(r){this.reject(r)}finally{s.emitOne=void 0,s.emitMany=void 0,s.reject=void 0}})}[Symbol.asyncIterator](){let t=0;return{next:async()=>{do{if(this._state===2)throw this._error;if(t<this._results.length)return{done:!1,value:this._results[t++]};if(this._state===1)return{done:!0,value:void 0};await oe.toPromise(this._onStateChanged.event)}while(!0)},return:async()=>(this._onReturn?.(),{done:!0,value:void 0})}}static map(t,i){return new me(async s=>{for await(let r of t)s.emitOne(i(r))})}map(t){return me.map(this,t)}static filter(t,i){return new me(async s=>{for await(let r of t)i(r)&&s.emitOne(r)})}filter(t){return me.filter(this,t)}static coalesce(t){return me.filter(t,i=>!!i)}coalesce(){return me.coalesce(this)}static async toPromise(t){let i=[];for await(let s of t)i.push(s);return i}toPromise(){return me.toPromise(this)}emitOne(t){this._state===0&&(this._results.push(t),this._onStateChanged.fire())}emitMany(t){this._state===0&&(this._results=this._results.concat(t),this._onStateChanged.fire())}resolve(){this._state===0&&(this._state=1,this._onStateChanged.fire())}reject(t){this._state===0&&(this._state=2,this._error=t,this._onStateChanged.fire())}};Ws.EMPTY=Ws.fromArray([]);function Xo(e){return 55296<=e&&e<=56319}function zs(e){return 56320<=e&&e<=57343}function jo(e,t){return(e-55296<<10)+(t-56320)+65536}function Go(e){return ms(e,0)}function ms(e,t){switch(typeof e){case"object":return e===null?Te(349,t):Array.isArray(e)?Zo(e,t):Qo(e,t);case"string":return sn(e,t);case"boolean":return Jo(e,t);case"number":return Te(e,t);case"undefined":return Te(937,t);default:return Te(617,t)}}function Te(e,t){return(t<<5)-t+e|0}function Jo(e,t){return Te(e?433:863,t)}function sn(e,t){t=Te(149417,t);for(let i=0,s=e.length;i<s;i++)t=Te(e.charCodeAt(i),t);return t}function Zo(e,t){return t=Te(104579,t),e.reduce((i,s)=>ms(s,i),t)}function Qo(e,t){return t=Te(181387,t),Object.keys(e).sort().reduce((i,s)=>(i=sn(s,i),ms(e[s],i)),t)}function vi(e,t,i=32){let s=i-t,r=~((1<<s)-1);return(e<<t|(r&e)>>>s)>>>0}function Fs(e,t=0,i=e.byteLength,s=0){for(let r=0;r<i;r++)e[t+r]=s}function eh(e,t,i="0"){for(;e.length<t;)e=i+e;return e}function lt(e,t=32){return e instanceof ArrayBuffer?Array.from(new Uint8Array(e)).map(i=>i.toString(16).padStart(2,"0")).join(""):eh((e>>>0).toString(16),t/4)}var th=class rn{constructor(){this._h0=1732584193,this._h1=4023233417,this._h2=2562383102,this._h3=271733878,this._h4=3285377520,this._buff=new Uint8Array(67),this._buffDV=new DataView(this._buff.buffer),this._buffLen=0,this._totalLen=0,this._leftoverHighSurrogate=0,this._finished=!1}update(t){let i=t.length;if(i===0)return;let s=this._buff,r=this._buffLen,n=this._leftoverHighSurrogate,o,a;for(n!==0?(o=n,a=-1,n=0):(o=t.charCodeAt(0),a=0);;){let l=o;if(Xo(o))if(a+1<i){let h=t.charCodeAt(a+1);zs(h)?(a++,l=jo(o,h)):l=65533}else{n=o;break}else zs(o)&&(l=65533);if(r=this._push(s,r,l),a++,a<i)o=t.charCodeAt(a);else break}this._buffLen=r,this._leftoverHighSurrogate=n}_push(t,i,s){return s<128?t[i++]=s:s<2048?(t[i++]=192|(s&1984)>>>6,t[i++]=128|(s&63)>>>0):s<65536?(t[i++]=224|(s&61440)>>>12,t[i++]=128|(s&4032)>>>6,t[i++]=128|(s&63)>>>0):(t[i++]=240|(s&1835008)>>>18,t[i++]=128|(s&258048)>>>12,t[i++]=128|(s&4032)>>>6,t[i++]=128|(s&63)>>>0),i>=64&&(this._step(),i-=64,this._totalLen+=64,t[0]=t[64],t[1]=t[65],t[2]=t[66]),i}digest(){return this._finished||(this._finished=!0,this._leftoverHighSurrogate&&(this._leftoverHighSurrogate=0,this._buffLen=this._push(this._buff,this._buffLen,65533)),this._totalLen+=this._buffLen,this._wrapUp()),lt(this._h0)+lt(this._h1)+lt(this._h2)+lt(this._h3)+lt(this._h4)}_wrapUp(){this._buff[this._buffLen++]=128,Fs(this._buff,this._buffLen),this._buffLen>56&&(this._step(),Fs(this._buff));let t=8*this._totalLen;this._buffDV.setUint32(56,Math.floor(t/4294967296),!1),this._buffDV.setUint32(60,t%4294967296,!1),this._step()}_step(){let t=rn._bigBlock32,i=this._buffDV;for(let c=0;c<64;c+=4)t.setUint32(c,i.getUint32(c,!1),!1);for(let c=64;c<320;c+=4)t.setUint32(c,vi(t.getUint32(c-12,!1)^t.getUint32(c-32,!1)^t.getUint32(c-56,!1)^t.getUint32(c-64,!1),1),!1);let s=this._h0,r=this._h1,n=this._h2,o=this._h3,a=this._h4,l,h,d;for(let c=0;c<80;c++)c<20?(l=r&n|~r&o,h=1518500249):c<40?(l=r^n^o,h=1859775393):c<60?(l=r&n|r&o|n&o,h=2400959708):(l=r^n^o,h=3395469782),d=vi(s,5)+l+a+h+t.getUint32(c*4,!1)&4294967295,a=o,o=n,n=vi(r,30),r=s,s=d;this._h0=this._h0+s&4294967295,this._h1=this._h1+r&4294967295,this._h2=this._h2+n&4294967295,this._h3=this._h3+o&4294967295,this._h4=this._h4+a&4294967295}};th._bigBlock32=new DataView(new ArrayBuffer(320));var{registerWindow:kl,getWindow:ye,getDocument:xl,getWindows:El,getWindowsCount:Dl,getWindowId:$s,getWindowById:Bl,hasWindow:Rl,onDidRegisterWindow:ih,onWillUnregisterWindow:Ll,onDidUnregisterWindow:Ml}=(function(){let e=new Map,t={window:ge,disposables:new Ve};e.set(ge.vscodeWindowId,t);let i=new v,s=new v,r=new v;function n(o,a){return(typeof o=="number"?e.get(o):void 0)??(a?t:void 0)}return{onDidRegisterWindow:i.event,onWillUnregisterWindow:r.event,onDidUnregisterWindow:s.event,registerWindow(o){if(e.has(o.vscodeWindowId))return R.None;let a=new Ve,l={window:o,disposables:a.add(new Ve)};return e.set(o.vscodeWindowId,l),a.add(W(()=>{e.delete(o.vscodeWindowId),s.fire(o)})),a.add(B(o,Q.BEFORE_UNLOAD,()=>{r.fire(o)})),i.fire(l),a},getWindows(){return e.values()},getWindowsCount(){return e.size},getWindowId(o){return o.vscodeWindowId},hasWindow(o){return e.has(o)},getWindowById:n,getWindow(o){let a=o;if(a?.ownerDocument?.defaultView)return a.ownerDocument.defaultView.window;let l=o;return l?.view?l.view.window:ge},getDocument(o){return ye(o).document}}})(),sh=class{constructor(e,t,i,s){this._node=e,this._type=t,this._handler=i,this._options=s||!1,this._node.addEventListener(this._type,this._handler,this._options)}dispose(){this._handler&&(this._node.removeEventListener(this._type,this._handler,this._options),this._node=null,this._handler=null)}};function B(e,t,i,s){return new sh(e,t,i,s)}function rh(e,t){return function(i){return t(new gt(e,i))}}function nh(e){return function(t){return e(new Ki(t))}}var Ks=function(e,t,i,s){let r=i;return t==="click"||t==="mousedown"||t==="contextmenu"?r=rh(ye(e),i):(t==="keydown"||t==="keypress"||t==="keyup")&&(r=nh(i)),B(e,t,r,s)},oh,Zt,hh=class extends qo{constructor(e){super(),this.defaultTarget=e&&ye(e)}cancelAndSet(e,t,i){return super.cancelAndSet(e,t,i??this.defaultTarget)}},mi=class{constructor(e,t=0){this._runner=e,this.priority=t,this._canceled=!1}dispose(){this._canceled=!0}execute(){if(!this._canceled)try{this._runner()}catch(e){Wt(e)}}static sort(e,t){return t.priority-e.priority}};(function(){let e=new Map,t=new Map,i=new Map,s=new Map,r=n=>{i.set(n,!1);let o=e.get(n)??[];for(t.set(n,o),e.set(n,[]),s.set(n,!0);o.length>0;)o.sort(mi.sort),o.shift().execute();s.set(n,!1)};Zt=(n,o,a=0)=>{let l=$s(n),h=new mi(o,a),d=e.get(l);return d||(d=[],e.set(l,d)),d.push(h),i.get(l)||(i.set(l,!0),n.requestAnimationFrame(()=>r(l))),h},oh=(n,o,a)=>{let l=$s(n);if(s.get(l)){let h=new mi(o,a),d=t.get(l);return d||(d=[],t.set(l,d)),d.push(h),h}else return Zt(n,o,a)}})();var Us=class qt{constructor(t,i){this.width=t,this.height=i}with(t=this.width,i=this.height){return t!==this.width||i!==this.height?new qt(t,i):this}static is(t){return typeof t=="object"&&typeof t.height=="number"&&typeof t.width=="number"}static lift(t){return t instanceof qt?t:new qt(t.width,t.height)}static equals(t,i){return t===i?!0:!t||!i?!1:t.width===i.width&&t.height===i.height}};Us.None=new Us(0,0);function ah(e){let t=e.getBoundingClientRect(),i=ye(e);return{left:t.left+i.scrollX,top:t.top+i.scrollY,width:t.width,height:t.height}}var Pl=new class{constructor(){this.mutationObservers=new Map}observe(e,t,i){let s=this.mutationObservers.get(e);s||(s=new Map,this.mutationObservers.set(e,s));let r=Go(i),n=s.get(r);if(n)n.users+=1;else{let o=new v,a=new MutationObserver(h=>o.fire(h));a.observe(e,i);let l=n={users:1,observer:a,onDidMutate:o.event};t.add(W(()=>{l.users-=1,l.users===0&&(o.dispose(),a.disconnect(),s?.delete(r),s?.size===0&&this.mutationObservers.delete(e))})),s.set(r,n)}return n.onDidMutate}},Q={CLICK:"click",AUXCLICK:"auxclick",DBLCLICK:"dblclick",MOUSE_UP:"mouseup",MOUSE_DOWN:"mousedown",MOUSE_OVER:"mouseover",MOUSE_MOVE:"mousemove",MOUSE_OUT:"mouseout",MOUSE_ENTER:"mouseenter",MOUSE_LEAVE:"mouseleave",MOUSE_WHEEL:"wheel",POINTER_UP:"pointerup",POINTER_DOWN:"pointerdown",POINTER_MOVE:"pointermove",POINTER_LEAVE:"pointerleave",CONTEXT_MENU:"contextmenu",WHEEL:"wheel",KEY_DOWN:"keydown",KEY_PRESS:"keypress",KEY_UP:"keyup",LOAD:"load",BEFORE_UNLOAD:"beforeunload",UNLOAD:"unload",PAGE_SHOW:"pageshow",PAGE_HIDE:"pagehide",PASTE:"paste",ABORT:"abort",ERROR:"error",RESIZE:"resize",SCROLL:"scroll",FULLSCREEN_CHANGE:"fullscreenchange",WK_FULLSCREEN_CHANGE:"webkitfullscreenchange",SELECT:"select",CHANGE:"change",SUBMIT:"submit",RESET:"reset",FOCUS:"focus",FOCUS_IN:"focusin",FOCUS_OUT:"focusout",BLUR:"blur",INPUT:"input",STORAGE:"storage",DRAG_START:"dragstart",DRAG:"drag",DRAG_ENTER:"dragenter",DRAG_LEAVE:"dragleave",DRAG_OVER:"dragover",DROP:"drop",DRAG_END:"dragend",ANIMATION_START:$t?"webkitAnimationStart":"animationstart",ANIMATION_END:$t?"webkitAnimationEnd":"animationend",ANIMATION_ITERATION:$t?"webkitAnimationIteration":"animationiteration"},lh=/([\w\-]+)?(#([\w\-]+))?((\.([\w\-]+))*)/;function nn(e,t,i,...s){let r=lh.exec(t);if(!r)throw new Error("Bad use of emmet");let n=r[1]||"div",o;return e!=="http://www.w3.org/1999/xhtml"?o=document.createElementNS(e,n):o=document.createElement(n),r[3]&&(o.id=r[3]),r[4]&&(o.className=r[4].replace(/\./g," ").trim()),i&&Object.entries(i).forEach(([a,l])=>{typeof l>"u"||(/^on\w+$/.test(a)?o[a]=l:a==="selected"?l&&o.setAttribute(a,"true"):o.setAttribute(a,l))}),o.append(...s),o}function ch(e,t,...i){return nn("http://www.w3.org/1999/xhtml",e,t,...i)}ch.SVG=function(e,t,...i){return nn("http://www.w3.org/2000/svg",e,t,...i)};var dh=class{constructor(e){this.domNode=e,this._maxWidth="",this._width="",this._height="",this._top="",this._left="",this._bottom="",this._right="",this._paddingTop="",this._paddingLeft="",this._paddingBottom="",this._paddingRight="",this._fontFamily="",this._fontWeight="",this._fontSize="",this._fontStyle="",this._fontFeatureSettings="",this._fontVariationSettings="",this._textDecoration="",this._lineHeight="",this._letterSpacing="",this._className="",this._display="",this._position="",this._visibility="",this._color="",this._backgroundColor="",this._layerHint=!1,this._contain="none",this._boxShadow=""}setMaxWidth(e){let t=_e(e);this._maxWidth!==t&&(this._maxWidth=t,this.domNode.style.maxWidth=this._maxWidth)}setWidth(e){let t=_e(e);this._width!==t&&(this._width=t,this.domNode.style.width=this._width)}setHeight(e){let t=_e(e);this._height!==t&&(this._height=t,this.domNode.style.height=this._height)}setTop(e){let t=_e(e);this._top!==t&&(this._top=t,this.domNode.style.top=this._top)}setLeft(e){let t=_e(e);this._left!==t&&(this._left=t,this.domNode.style.left=this._left)}setBottom(e){let t=_e(e);this._bottom!==t&&(this._bottom=t,this.domNode.style.bottom=this._bottom)}setRight(e){let t=_e(e);this._right!==t&&(this._right=t,this.domNode.style.right=this._right)}setPaddingTop(e){let t=_e(e);this._paddingTop!==t&&(this._paddingTop=t,this.domNode.style.paddingTop=this._paddingTop)}setPaddingLeft(e){let t=_e(e);this._paddingLeft!==t&&(this._paddingLeft=t,this.domNode.style.paddingLeft=this._paddingLeft)}setPaddingBottom(e){let t=_e(e);this._paddingBottom!==t&&(this._paddingBottom=t,this.domNode.style.paddingBottom=this._paddingBottom)}setPaddingRight(e){let t=_e(e);this._paddingRight!==t&&(this._paddingRight=t,this.domNode.style.paddingRight=this._paddingRight)}setFontFamily(e){this._fontFamily!==e&&(this._fontFamily=e,this.domNode.style.fontFamily=this._fontFamily)}setFontWeight(e){this._fontWeight!==e&&(this._fontWeight=e,this.domNode.style.fontWeight=this._fontWeight)}setFontSize(e){let t=_e(e);this._fontSize!==t&&(this._fontSize=t,this.domNode.style.fontSize=this._fontSize)}setFontStyle(e){this._fontStyle!==e&&(this._fontStyle=e,this.domNode.style.fontStyle=this._fontStyle)}setFontFeatureSettings(e){this._fontFeatureSettings!==e&&(this._fontFeatureSettings=e,this.domNode.style.fontFeatureSettings=this._fontFeatureSettings)}setFontVariationSettings(e){this._fontVariationSettings!==e&&(this._fontVariationSettings=e,this.domNode.style.fontVariationSettings=this._fontVariationSettings)}setTextDecoration(e){this._textDecoration!==e&&(this._textDecoration=e,this.domNode.style.textDecoration=this._textDecoration)}setLineHeight(e){let t=_e(e);this._lineHeight!==t&&(this._lineHeight=t,this.domNode.style.lineHeight=this._lineHeight)}setLetterSpacing(e){let t=_e(e);this._letterSpacing!==t&&(this._letterSpacing=t,this.domNode.style.letterSpacing=this._letterSpacing)}setClassName(e){this._className!==e&&(this._className=e,this.domNode.className=this._className)}toggleClassName(e,t){this.domNode.classList.toggle(e,t),this._className=this.domNode.className}setDisplay(e){this._display!==e&&(this._display=e,this.domNode.style.display=this._display)}setPosition(e){this._position!==e&&(this._position=e,this.domNode.style.position=this._position)}setVisibility(e){this._visibility!==e&&(this._visibility=e,this.domNode.style.visibility=this._visibility)}setColor(e){this._color!==e&&(this._color=e,this.domNode.style.color=this._color)}setBackgroundColor(e){this._backgroundColor!==e&&(this._backgroundColor=e,this.domNode.style.backgroundColor=this._backgroundColor)}setLayerHinting(e){this._layerHint!==e&&(this._layerHint=e,this.domNode.style.transform=this._layerHint?"translate3d(0px, 0px, 0px)":"")}setBoxShadow(e){this._boxShadow!==e&&(this._boxShadow=e,this.domNode.style.boxShadow=e)}setContain(e){this._contain!==e&&(this._contain=e,this.domNode.style.contain=this._contain)}setAttribute(e,t){this.domNode.setAttribute(e,t)}removeAttribute(e){this.domNode.removeAttribute(e)}appendChild(e){this.domNode.appendChild(e.domNode)}removeChild(e){this.domNode.removeChild(e.domNode)}};function _e(e){return typeof e=="number"?`${e}px`:e}function Ct(e){return new dh(e)}var on=class{constructor(){this._hooks=new Ve,this._pointerMoveCallback=null,this._onStopCallback=null}dispose(){this.stopMonitoring(!1),this._hooks.dispose()}stopMonitoring(e,t){if(!this.isMonitoring())return;this._hooks.clear(),this._pointerMoveCallback=null;let i=this._onStopCallback;this._onStopCallback=null,e&&i&&i(t)}isMonitoring(){return!!this._pointerMoveCallback}startMonitoring(e,t,i,s,r){this.isMonitoring()&&this.stopMonitoring(!1),this._pointerMoveCallback=s,this._onStopCallback=r;let n=e;try{e.setPointerCapture(t),this._hooks.add(W(()=>{try{e.releasePointerCapture(t)}catch{}}))}catch{n=ye(e)}this._hooks.add(B(n,Q.POINTER_MOVE,o=>{if(o.buttons!==i){this.stopMonitoring(!0);return}o.preventDefault(),this._pointerMoveCallback(o)})),this._hooks.add(B(n,Q.POINTER_UP,o=>this.stopMonitoring(!0)))}};function _h(e,t,i){let s=null,r=null;if(typeof i.value=="function"?(s="value",r=i.value,r.length!==0&&console.warn("Memoize should only be used in functions with zero parameters")):typeof i.get=="function"&&(s="get",r=i.get),!r)throw new Error("not supported");let n=`$memoize$${t}`;i[s]=function(...o){return this.hasOwnProperty(n)||Object.defineProperty(this,n,{configurable:!1,enumerable:!1,writable:!1,value:r.apply(this,o)}),this[n]}}var De;(e=>(e.Tap="-xterm-gesturetap",e.Change="-xterm-gesturechange",e.Start="-xterm-gesturestart",e.End="-xterm-gesturesend",e.Contextmenu="-xterm-gesturecontextmenu"))(De||={});var vt=class he extends R{constructor(){super(),this.dispatched=!1,this.targets=new Ms,this.ignoreTargets=new Ms,this.activeTouches={},this.handle=null,this._lastSetTapCountTime=0,this._register(oe.runAndSubscribe(ih,({window:t,disposables:i})=>{i.add(B(t.document,"touchstart",s=>this.onTouchStart(s),{passive:!1})),i.add(B(t.document,"touchend",s=>this.onTouchEnd(t,s))),i.add(B(t.document,"touchmove",s=>this.onTouchMove(s),{passive:!1}))},{window:ge,disposables:this._store}))}static addTarget(t){if(!he.isTouchDevice())return R.None;he.INSTANCE||(he.INSTANCE=Ls(new he));let i=he.INSTANCE.targets.push(t);return W(i)}static ignoreTarget(t){if(!he.isTouchDevice())return R.None;he.INSTANCE||(he.INSTANCE=Ls(new he));let i=he.INSTANCE.ignoreTargets.push(t);return W(i)}static isTouchDevice(){return"ontouchstart"in ge||navigator.maxTouchPoints>0}dispose(){this.handle&&(this.handle.dispose(),this.handle=null),super.dispose()}onTouchStart(t){let i=Date.now();this.handle&&(this.handle.dispose(),this.handle=null);for(let s=0,r=t.targetTouches.length;s<r;s++){let n=t.targetTouches.item(s);this.activeTouches[n.identifier]={id:n.identifier,initialTarget:n.target,initialTimeStamp:i,initialPageX:n.pageX,initialPageY:n.pageY,rollingTimestamps:[i],rollingPageX:[n.pageX],rollingPageY:[n.pageY]};let o=this.newGestureEvent(De.Start,n.target);o.pageX=n.pageX,o.pageY=n.pageY,this.dispatchEvent(o)}this.dispatched&&(t.preventDefault(),t.stopPropagation(),this.dispatched=!1)}onTouchEnd(t,i){let s=Date.now(),r=Object.keys(this.activeTouches).length;for(let n=0,o=i.changedTouches.length;n<o;n++){let a=i.changedTouches.item(n);if(!this.activeTouches.hasOwnProperty(String(a.identifier))){console.warn("move of an UNKNOWN touch",a);continue}let l=this.activeTouches[a.identifier],h=Date.now()-l.initialTimeStamp;if(h<he.HOLD_DELAY&&Math.abs(l.initialPageX-ue(l.rollingPageX))<30&&Math.abs(l.initialPageY-ue(l.rollingPageY))<30){let d=this.newGestureEvent(De.Tap,l.initialTarget);d.pageX=ue(l.rollingPageX),d.pageY=ue(l.rollingPageY),this.dispatchEvent(d)}else if(h>=he.HOLD_DELAY&&Math.abs(l.initialPageX-ue(l.rollingPageX))<30&&Math.abs(l.initialPageY-ue(l.rollingPageY))<30){let d=this.newGestureEvent(De.Contextmenu,l.initialTarget);d.pageX=ue(l.rollingPageX),d.pageY=ue(l.rollingPageY),this.dispatchEvent(d)}else if(r===1){let d=ue(l.rollingPageX),c=ue(l.rollingPageY),u=ue(l.rollingTimestamps)-l.rollingTimestamps[0],f=d-l.rollingPageX[0],_=c-l.rollingPageY[0],p=[...this.targets].filter(C=>l.initialTarget instanceof Node&&C.contains(l.initialTarget));this.inertia(t,p,s,Math.abs(f)/u,f>0?1:-1,d,Math.abs(_)/u,_>0?1:-1,c)}this.dispatchEvent(this.newGestureEvent(De.End,l.initialTarget)),delete this.activeTouches[a.identifier]}this.dispatched&&(i.preventDefault(),i.stopPropagation(),this.dispatched=!1)}newGestureEvent(t,i){let s=document.createEvent("CustomEvent");return s.initEvent(t,!1,!0),s.initialTarget=i,s.tapCount=0,s}dispatchEvent(t){if(t.type===De.Tap){let i=new Date().getTime(),s=0;i-this._lastSetTapCountTime>he.CLEAR_TAP_COUNT_TIME?s=1:s=2,this._lastSetTapCountTime=i,t.tapCount=s}else(t.type===De.Change||t.type===De.Contextmenu)&&(this._lastSetTapCountTime=0);if(t.initialTarget instanceof Node){for(let s of this.ignoreTargets)if(s.contains(t.initialTarget))return;let i=[];for(let s of this.targets)if(s.contains(t.initialTarget)){let r=0,n=t.initialTarget;for(;n&&n!==s;)r++,n=n.parentElement;i.push([r,s])}i.sort((s,r)=>s[0]-r[0]);for(let[s,r]of i)r.dispatchEvent(t),this.dispatched=!0}}inertia(t,i,s,r,n,o,a,l,h){this.handle=Zt(t,()=>{let d=Date.now(),c=d-s,u=0,f=0,_=!0;r+=he.SCROLL_FRICTION*c,a+=he.SCROLL_FRICTION*c,r>0&&(_=!1,u=n*r*c),a>0&&(_=!1,f=l*a*c);let p=this.newGestureEvent(De.Change);p.translationX=u,p.translationY=f,i.forEach(C=>C.dispatchEvent(p)),_||this.inertia(t,i,d,r,n,o+u,a,l,h+f)})}onTouchMove(t){let i=Date.now();for(let s=0,r=t.changedTouches.length;s<r;s++){let n=t.changedTouches.item(s);if(!this.activeTouches.hasOwnProperty(String(n.identifier))){console.warn("end of an UNKNOWN touch",n);continue}let o=this.activeTouches[n.identifier],a=this.newGestureEvent(De.Change,o.initialTarget);a.translationX=n.pageX-ue(o.rollingPageX),a.translationY=n.pageY-ue(o.rollingPageY),a.pageX=n.pageX,a.pageY=n.pageY,this.dispatchEvent(a),o.rollingPageX.length>3&&(o.rollingPageX.shift(),o.rollingPageY.shift(),o.rollingTimestamps.shift()),o.rollingPageX.push(n.pageX),o.rollingPageY.push(n.pageY),o.rollingTimestamps.push(i)}this.dispatched&&(t.preventDefault(),t.stopPropagation(),this.dispatched=!1)}};vt.SCROLL_FRICTION=-.005,vt.HOLD_DELAY=700,vt.CLEAR_TAP_COUNT_TIME=400,q([_h],vt,"isTouchDevice",1);var uh=vt,Ss=class extends R{onclick(e,t){this._register(B(e,Q.CLICK,i=>t(new gt(ye(e),i))))}onmousedown(e,t){this._register(B(e,Q.MOUSE_DOWN,i=>t(new gt(ye(e),i))))}onmouseover(e,t){this._register(B(e,Q.MOUSE_OVER,i=>t(new gt(ye(e),i))))}onmouseleave(e,t){this._register(B(e,Q.MOUSE_LEAVE,i=>t(new gt(ye(e),i))))}onkeydown(e,t){this._register(B(e,Q.KEY_DOWN,i=>t(new Ki(i))))}onkeyup(e,t){this._register(B(e,Q.KEY_UP,i=>t(new Ki(i))))}oninput(e,t){this._register(B(e,Q.INPUT,t))}onblur(e,t){this._register(B(e,Q.BLUR,t))}onfocus(e,t){this._register(B(e,Q.FOCUS,t))}onchange(e,t){this._register(B(e,Q.CHANGE,t))}ignoreGesture(e){return uh.ignoreTarget(e)}},qs=11,fh=class extends Ss{constructor(e){super(),this._onActivate=e.onActivate,this.bgDomNode=document.createElement("div"),this.bgDomNode.className="arrow-background",this.bgDomNode.style.position="absolute",this.bgDomNode.style.width=e.bgWidth+"px",this.bgDomNode.style.height=e.bgHeight+"px",typeof e.top<"u"&&(this.bgDomNode.style.top="0px"),typeof e.left<"u"&&(this.bgDomNode.style.left="0px"),typeof e.bottom<"u"&&(this.bgDomNode.style.bottom="0px"),typeof e.right<"u"&&(this.bgDomNode.style.right="0px"),this.domNode=document.createElement("div"),this.domNode.className=e.className,this.domNode.style.position="absolute",this.domNode.style.width=qs+"px",this.domNode.style.height=qs+"px",typeof e.top<"u"&&(this.domNode.style.top=e.top+"px"),typeof e.left<"u"&&(this.domNode.style.left=e.left+"px"),typeof e.bottom<"u"&&(this.domNode.style.bottom=e.bottom+"px"),typeof e.right<"u"&&(this.domNode.style.right=e.right+"px"),this._pointerMoveMonitor=this._register(new on),this._register(Ks(this.bgDomNode,Q.POINTER_DOWN,t=>this._arrowPointerDown(t))),this._register(Ks(this.domNode,Q.POINTER_DOWN,t=>this._arrowPointerDown(t))),this._pointerdownRepeatTimer=this._register(new hh),this._pointerdownScheduleRepeatTimer=this._register(new vs)}_arrowPointerDown(e){if(!e.target||!(e.target instanceof Element))return;let t=()=>{this._pointerdownRepeatTimer.cancelAndSet(()=>this._onActivate(),1e3/24,ye(e))};this._onActivate(),this._pointerdownRepeatTimer.cancel(),this._pointerdownScheduleRepeatTimer.cancelAndSet(t,200),this._pointerMoveMonitor.startMonitoring(e.target,e.pointerId,e.buttons,i=>{},()=>{this._pointerdownRepeatTimer.cancel(),this._pointerdownScheduleRepeatTimer.cancel()}),e.preventDefault()}},ph=class Ui{constructor(t,i,s,r,n,o,a){this._forceIntegerValues=t,this._scrollStateBrand=void 0,this._forceIntegerValues&&(i=i|0,s=s|0,r=r|0,n=n|0,o=o|0,a=a|0),this.rawScrollLeft=r,this.rawScrollTop=a,i<0&&(i=0),r+i>s&&(r=s-i),r<0&&(r=0),n<0&&(n=0),a+n>o&&(a=o-n),a<0&&(a=0),this.width=i,this.scrollWidth=s,this.scrollLeft=r,this.height=n,this.scrollHeight=o,this.scrollTop=a}equals(t){return this.rawScrollLeft===t.rawScrollLeft&&this.rawScrollTop===t.rawScrollTop&&this.width===t.width&&this.scrollWidth===t.scrollWidth&&this.scrollLeft===t.scrollLeft&&this.height===t.height&&this.scrollHeight===t.scrollHeight&&this.scrollTop===t.scrollTop}withScrollDimensions(t,i){return new Ui(this._forceIntegerValues,typeof t.width<"u"?t.width:this.width,typeof t.scrollWidth<"u"?t.scrollWidth:this.scrollWidth,i?this.rawScrollLeft:this.scrollLeft,typeof t.height<"u"?t.height:this.height,typeof t.scrollHeight<"u"?t.scrollHeight:this.scrollHeight,i?this.rawScrollTop:this.scrollTop)}withScrollPosition(t){return new Ui(this._forceIntegerValues,this.width,this.scrollWidth,typeof t.scrollLeft<"u"?t.scrollLeft:this.rawScrollLeft,this.height,this.scrollHeight,typeof t.scrollTop<"u"?t.scrollTop:this.rawScrollTop)}createScrollEvent(t,i){let s=this.width!==t.width,r=this.scrollWidth!==t.scrollWidth,n=this.scrollLeft!==t.scrollLeft,o=this.height!==t.height,a=this.scrollHeight!==t.scrollHeight,l=this.scrollTop!==t.scrollTop;return{inSmoothScrolling:i,oldWidth:t.width,oldScrollWidth:t.scrollWidth,oldScrollLeft:t.scrollLeft,width:this.width,scrollWidth:this.scrollWidth,scrollLeft:this.scrollLeft,oldHeight:t.height,oldScrollHeight:t.scrollHeight,oldScrollTop:t.scrollTop,height:this.height,scrollHeight:this.scrollHeight,scrollTop:this.scrollTop,widthChanged:s,scrollWidthChanged:r,scrollLeftChanged:n,heightChanged:o,scrollHeightChanged:a,scrollTopChanged:l}}},gh=class extends R{constructor(e){super(),this._scrollableBrand=void 0,this._onScroll=this._register(new v),this.onScroll=this._onScroll.event,this._smoothScrollDuration=e.smoothScrollDuration,this._scheduleAtNextAnimationFrame=e.scheduleAtNextAnimationFrame,this._state=new ph(e.forceIntegerValues,0,0,0,0,0,0),this._smoothScrolling=null}dispose(){this._smoothScrolling&&(this._smoothScrolling.dispose(),this._smoothScrolling=null),super.dispose()}setSmoothScrollDuration(e){this._smoothScrollDuration=e}validateScrollPosition(e){return this._state.withScrollPosition(e)}getScrollDimensions(){return this._state}setScrollDimensions(e,t){let i=this._state.withScrollDimensions(e,t);this._setState(i,!!this._smoothScrolling),this._smoothScrolling?.acceptScrollDimensions(this._state)}getFutureScrollPosition(){return this._smoothScrolling?this._smoothScrolling.to:this._state}getCurrentScrollPosition(){return this._state}setScrollPositionNow(e){let t=this._state.withScrollPosition(e);this._smoothScrolling&&(this._smoothScrolling.dispose(),this._smoothScrolling=null),this._setState(t,!1)}setScrollPositionSmooth(e,t){if(this._smoothScrollDuration===0)return this.setScrollPositionNow(e);if(this._smoothScrolling){e={scrollLeft:typeof e.scrollLeft>"u"?this._smoothScrolling.to.scrollLeft:e.scrollLeft,scrollTop:typeof e.scrollTop>"u"?this._smoothScrolling.to.scrollTop:e.scrollTop};let i=this._state.withScrollPosition(e);if(this._smoothScrolling.to.scrollLeft===i.scrollLeft&&this._smoothScrolling.to.scrollTop===i.scrollTop)return;let s;t?s=new Ys(this._smoothScrolling.from,i,this._smoothScrolling.startTime,this._smoothScrolling.duration):s=this._smoothScrolling.combine(this._state,i,this._smoothScrollDuration),this._smoothScrolling.dispose(),this._smoothScrolling=s}else{let i=this._state.withScrollPosition(e);this._smoothScrolling=Ys.start(this._state,i,this._smoothScrollDuration)}this._smoothScrolling.animationFrameDisposable=this._scheduleAtNextAnimationFrame(()=>{this._smoothScrolling&&(this._smoothScrolling.animationFrameDisposable=null,this._performSmoothScrolling())})}hasPendingScrollAnimation(){return!!this._smoothScrolling}_performSmoothScrolling(){if(!this._smoothScrolling)return;let e=this._smoothScrolling.tick(),t=this._state.withScrollPosition(e);if(this._setState(t,!0),!!this._smoothScrolling){if(e.isDone){this._smoothScrolling.dispose(),this._smoothScrolling=null;return}this._smoothScrolling.animationFrameDisposable=this._scheduleAtNextAnimationFrame(()=>{this._smoothScrolling&&(this._smoothScrolling.animationFrameDisposable=null,this._performSmoothScrolling())})}}_setState(e,t){let i=this._state;i.equals(e)||(this._state=e,this._onScroll.fire(this._state.createScrollEvent(i,t)))}},Vs=class{constructor(e,t,i){this.scrollLeft=e,this.scrollTop=t,this.isDone=i}};function Si(e,t){let i=t-e;return function(s){return e+i*Sh(s)}}function vh(e,t,i){return function(s){return s<i?e(s/i):t((s-i)/(1-i))}}var Ys=class qi{constructor(t,i,s,r){this.from=t,this.to=i,this.duration=r,this.startTime=s,this.animationFrameDisposable=null,this._initAnimations()}_initAnimations(){this.scrollLeft=this._initAnimation(this.from.scrollLeft,this.to.scrollLeft,this.to.width),this.scrollTop=this._initAnimation(this.from.scrollTop,this.to.scrollTop,this.to.height)}_initAnimation(t,i,s){if(Math.abs(t-i)>2.5*s){let r,n;return t<i?(r=t+.75*s,n=i-.75*s):(r=t-.75*s,n=i+.75*s),vh(Si(t,r),Si(n,i),.33)}return Si(t,i)}dispose(){this.animationFrameDisposable!==null&&(this.animationFrameDisposable.dispose(),this.animationFrameDisposable=null)}acceptScrollDimensions(t){this.to=t.withScrollPosition(this.to),this._initAnimations()}tick(){return this._tick(Date.now())}_tick(t){let i=(t-this.startTime)/this.duration;if(i<1){let s=this.scrollLeft(i),r=this.scrollTop(i);return new Vs(s,r,!1)}return new Vs(this.to.scrollLeft,this.to.scrollTop,!0)}combine(t,i,s){return qi.start(t,i,s)}static start(t,i,s){s=s+10;let r=Date.now()-10;return new qi(t,i,r,s)}};function mh(e){return Math.pow(e,3)}function Sh(e){return 1-mh(1-e)}var wh=class extends R{constructor(e,t,i){super(),this._visibility=e,this._visibleClassName=t,this._invisibleClassName=i,this._domNode=null,this._isVisible=!1,this._isNeeded=!1,this._rawShouldBeVisible=!1,this._shouldBeVisible=!1,this._revealTimer=this._register(new vs)}setVisibility(e){this._visibility!==e&&(this._visibility=e,this._updateShouldBeVisible())}setShouldBeVisible(e){this._rawShouldBeVisible=e,this._updateShouldBeVisible()}_applyVisibilitySetting(){return this._visibility===2?!1:this._visibility===3?!0:this._rawShouldBeVisible}_updateShouldBeVisible(){let e=this._applyVisibilitySetting();this._shouldBeVisible!==e&&(this._shouldBeVisible=e,this.ensureVisibility())}setIsNeeded(e){this._isNeeded!==e&&(this._isNeeded=e,this.ensureVisibility())}setDomNode(e){this._domNode=e,this._domNode.setClassName(this._invisibleClassName),this.setShouldBeVisible(!1)}ensureVisibility(){if(!this._isNeeded){this._hide(!1);return}this._shouldBeVisible?this._reveal():this._hide(!0)}_reveal(){this._isVisible||(this._isVisible=!0,this._revealTimer.setIfNotSet(()=>{this._domNode?.setClassName(this._visibleClassName)},0))}_hide(e){this._revealTimer.cancel(),this._isVisible&&(this._isVisible=!1,this._domNode?.setClassName(this._invisibleClassName+(e?" fade":"")))}},bh=140,hn=class extends Ss{constructor(e){super(),this._lazyRender=e.lazyRender,this._host=e.host,this._scrollable=e.scrollable,this._scrollByPage=e.scrollByPage,this._scrollbarState=e.scrollbarState,this._visibilityController=this._register(new wh(e.visibility,"visible scrollbar "+e.extraScrollbarClassName,"invisible scrollbar "+e.extraScrollbarClassName)),this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()),this._pointerMoveMonitor=this._register(new on),this._shouldRender=!0,this.domNode=Ct(document.createElement("div")),this.domNode.setAttribute("role","presentation"),this.domNode.setAttribute("aria-hidden","true"),this._visibilityController.setDomNode(this.domNode),this.domNode.setPosition("absolute"),this._register(B(this.domNode.domNode,Q.POINTER_DOWN,t=>this._domNodePointerDown(t)))}_createArrow(e){let t=this._register(new fh(e));this.domNode.domNode.appendChild(t.bgDomNode),this.domNode.domNode.appendChild(t.domNode)}_createSlider(e,t,i,s){this.slider=Ct(document.createElement("div")),this.slider.setClassName("slider"),this.slider.setPosition("absolute"),this.slider.setTop(e),this.slider.setLeft(t),typeof i=="number"&&this.slider.setWidth(i),typeof s=="number"&&this.slider.setHeight(s),this.slider.setLayerHinting(!0),this.slider.setContain("strict"),this.domNode.domNode.appendChild(this.slider.domNode),this._register(B(this.slider.domNode,Q.POINTER_DOWN,r=>{r.button===0&&(r.preventDefault(),this._sliderPointerDown(r))})),this.onclick(this.slider.domNode,r=>{r.leftButton&&r.stopPropagation()})}_onElementSize(e){return this._scrollbarState.setVisibleSize(e)&&(this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()),this._shouldRender=!0,this._lazyRender||this.render()),this._shouldRender}_onElementScrollSize(e){return this._scrollbarState.setScrollSize(e)&&(this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()),this._shouldRender=!0,this._lazyRender||this.render()),this._shouldRender}_onElementScrollPosition(e){return this._scrollbarState.setScrollPosition(e)&&(this._visibilityController.setIsNeeded(this._scrollbarState.isNeeded()),this._shouldRender=!0,this._lazyRender||this.render()),this._shouldRender}beginReveal(){this._visibilityController.setShouldBeVisible(!0)}beginHide(){this._visibilityController.setShouldBeVisible(!1)}render(){this._shouldRender&&(this._shouldRender=!1,this._renderDomNode(this._scrollbarState.getRectangleLargeSize(),this._scrollbarState.getRectangleSmallSize()),this._updateSlider(this._scrollbarState.getSliderSize(),this._scrollbarState.getArrowSize()+this._scrollbarState.getSliderPosition()))}_domNodePointerDown(e){e.target===this.domNode.domNode&&this._onPointerDown(e)}delegatePointerDown(e){let t=this.domNode.domNode.getClientRects()[0].top,i=t+this._scrollbarState.getSliderPosition(),s=t+this._scrollbarState.getSliderPosition()+this._scrollbarState.getSliderSize(),r=this._sliderPointerPosition(e);i<=r&&r<=s?e.button===0&&(e.preventDefault(),this._sliderPointerDown(e)):this._onPointerDown(e)}_onPointerDown(e){let t,i;if(e.target===this.domNode.domNode&&typeof e.offsetX=="number"&&typeof e.offsetY=="number")t=e.offsetX,i=e.offsetY;else{let r=ah(this.domNode.domNode);t=e.pageX-r.left,i=e.pageY-r.top}let s=this._pointerDownRelativePosition(t,i);this._setDesiredScrollPositionNow(this._scrollByPage?this._scrollbarState.getDesiredScrollPositionFromOffsetPaged(s):this._scrollbarState.getDesiredScrollPositionFromOffset(s)),e.button===0&&(e.preventDefault(),this._sliderPointerDown(e))}_sliderPointerDown(e){if(!e.target||!(e.target instanceof Element))return;let t=this._sliderPointerPosition(e),i=this._sliderOrthogonalPointerPosition(e),s=this._scrollbarState.clone();this.slider.toggleClassName("active",!0),this._pointerMoveMonitor.startMonitoring(e.target,e.pointerId,e.buttons,r=>{let n=this._sliderOrthogonalPointerPosition(r),o=Math.abs(n-i);if(Zr&&o>bh){this._setDesiredScrollPositionNow(s.getScrollPosition());return}let a=this._sliderPointerPosition(r)-t;this._setDesiredScrollPositionNow(s.getDesiredScrollPositionFromDelta(a))},()=>{this.slider.toggleClassName("active",!1),this._host.onDragEnd()}),this._host.onDragStart()}_setDesiredScrollPositionNow(e){let t={};this.writeScrollPosition(t,e),this._scrollable.setScrollPositionNow(t)}updateScrollbarSize(e){this._updateScrollbarSize(e),this._scrollbarState.setScrollbarSize(e),this._shouldRender=!0,this._lazyRender||this.render()}isNeeded(){return this._scrollbarState.isNeeded()}},an=class Vi{constructor(t,i,s,r,n,o){this._scrollbarSize=Math.round(i),this._oppositeScrollbarSize=Math.round(s),this._arrowSize=Math.round(t),this._visibleSize=r,this._scrollSize=n,this._scrollPosition=o,this._computedAvailableSize=0,this._computedIsNeeded=!1,this._computedSliderSize=0,this._computedSliderRatio=0,this._computedSliderPosition=0,this._refreshComputedValues()}clone(){return new Vi(this._arrowSize,this._scrollbarSize,this._oppositeScrollbarSize,this._visibleSize,this._scrollSize,this._scrollPosition)}setVisibleSize(t){let i=Math.round(t);return this._visibleSize!==i?(this._visibleSize=i,this._refreshComputedValues(),!0):!1}setScrollSize(t){let i=Math.round(t);return this._scrollSize!==i?(this._scrollSize=i,this._refreshComputedValues(),!0):!1}setScrollPosition(t){let i=Math.round(t);return this._scrollPosition!==i?(this._scrollPosition=i,this._refreshComputedValues(),!0):!1}setScrollbarSize(t){this._scrollbarSize=Math.round(t)}setOppositeScrollbarSize(t){this._oppositeScrollbarSize=Math.round(t)}static _computeValues(t,i,s,r,n){let o=Math.max(0,s-t),a=Math.max(0,o-2*i),l=r>0&&r>s;if(!l)return{computedAvailableSize:Math.round(o),computedIsNeeded:l,computedSliderSize:Math.round(a),computedSliderRatio:0,computedSliderPosition:0};let h=Math.round(Math.max(20,Math.floor(s*a/r))),d=(a-h)/(r-s),c=n*d;return{computedAvailableSize:Math.round(o),computedIsNeeded:l,computedSliderSize:Math.round(h),computedSliderRatio:d,computedSliderPosition:Math.round(c)}}_refreshComputedValues(){let t=Vi._computeValues(this._oppositeScrollbarSize,this._arrowSize,this._visibleSize,this._scrollSize,this._scrollPosition);this._computedAvailableSize=t.computedAvailableSize,this._computedIsNeeded=t.computedIsNeeded,this._computedSliderSize=t.computedSliderSize,this._computedSliderRatio=t.computedSliderRatio,this._computedSliderPosition=t.computedSliderPosition}getArrowSize(){return this._arrowSize}getScrollPosition(){return this._scrollPosition}getRectangleLargeSize(){return this._computedAvailableSize}getRectangleSmallSize(){return this._scrollbarSize}isNeeded(){return this._computedIsNeeded}getSliderSize(){return this._computedSliderSize}getSliderPosition(){return this._computedSliderPosition}getDesiredScrollPositionFromOffset(t){if(!this._computedIsNeeded)return 0;let i=t-this._arrowSize-this._computedSliderSize/2;return Math.round(i/this._computedSliderRatio)}getDesiredScrollPositionFromOffsetPaged(t){if(!this._computedIsNeeded)return 0;let i=t-this._arrowSize,s=this._scrollPosition;return i<this._computedSliderPosition?s-=this._visibleSize:s+=this._visibleSize,s}getDesiredScrollPositionFromDelta(t){if(!this._computedIsNeeded)return 0;let i=this._computedSliderPosition+t;return Math.round(i/this._computedSliderRatio)}},yh=class extends hn{constructor(e,t,i){let s=e.getScrollDimensions(),r=e.getCurrentScrollPosition();if(super({lazyRender:t.lazyRender,host:i,scrollbarState:new an(t.horizontalHasArrows?t.arrowSize:0,t.horizontal===2?0:t.horizontalScrollbarSize,t.vertical===2?0:t.verticalScrollbarSize,s.width,s.scrollWidth,r.scrollLeft),visibility:t.horizontal,extraScrollbarClassName:"horizontal",scrollable:e,scrollByPage:t.scrollByPage}),t.horizontalHasArrows)throw new Error("horizontalHasArrows is not supported in xterm.js");this._createSlider(Math.floor((t.horizontalScrollbarSize-t.horizontalSliderSize)/2),0,void 0,t.horizontalSliderSize)}_updateSlider(e,t){this.slider.setWidth(e),this.slider.setLeft(t)}_renderDomNode(e,t){this.domNode.setWidth(e),this.domNode.setHeight(t),this.domNode.setLeft(0),this.domNode.setBottom(0)}onDidScroll(e){return this._shouldRender=this._onElementScrollSize(e.scrollWidth)||this._shouldRender,this._shouldRender=this._onElementScrollPosition(e.scrollLeft)||this._shouldRender,this._shouldRender=this._onElementSize(e.width)||this._shouldRender,this._shouldRender}_pointerDownRelativePosition(e,t){return e}_sliderPointerPosition(e){return e.pageX}_sliderOrthogonalPointerPosition(e){return e.pageY}_updateScrollbarSize(e){this.slider.setHeight(e)}writeScrollPosition(e,t){e.scrollLeft=t}updateOptions(e){this.updateScrollbarSize(e.horizontal===2?0:e.horizontalScrollbarSize),this._scrollbarState.setOppositeScrollbarSize(e.vertical===2?0:e.verticalScrollbarSize),this._visibilityController.setVisibility(e.horizontal),this._scrollByPage=e.scrollByPage}},Ch=class extends hn{constructor(e,t,i){let s=e.getScrollDimensions(),r=e.getCurrentScrollPosition();if(super({lazyRender:t.lazyRender,host:i,scrollbarState:new an(t.verticalHasArrows?t.arrowSize:0,t.vertical===2?0:t.verticalScrollbarSize,0,s.height,s.scrollHeight,r.scrollTop),visibility:t.vertical,extraScrollbarClassName:"vertical",scrollable:e,scrollByPage:t.scrollByPage}),t.verticalHasArrows)throw new Error("horizontalHasArrows is not supported in xterm.js");this._createSlider(0,Math.floor((t.verticalScrollbarSize-t.verticalSliderSize)/2),t.verticalSliderSize,void 0)}_updateSlider(e,t){this.slider.setHeight(e),this.slider.setTop(t)}_renderDomNode(e,t){this.domNode.setWidth(t),this.domNode.setHeight(e),this.domNode.setRight(0),this.domNode.setTop(0)}onDidScroll(e){return this._shouldRender=this._onElementScrollSize(e.scrollHeight)||this._shouldRender,this._shouldRender=this._onElementScrollPosition(e.scrollTop)||this._shouldRender,this._shouldRender=this._onElementSize(e.height)||this._shouldRender,this._shouldRender}_pointerDownRelativePosition(e,t){return t}_sliderPointerPosition(e){return e.pageY}_sliderOrthogonalPointerPosition(e){return e.pageX}_updateScrollbarSize(e){this.slider.setWidth(e)}writeScrollPosition(e,t){e.scrollTop=t}updateOptions(e){this.updateScrollbarSize(e.vertical===2?0:e.verticalScrollbarSize),this._scrollbarState.setOppositeScrollbarSize(0),this._visibilityController.setVisibility(e.vertical),this._scrollByPage=e.scrollByPage}},kh=500,Xs=50,js=!0,xh=class{constructor(e,t,i){this.timestamp=e,this.deltaX=t,this.deltaY=i,this.score=0}},Yi=class{constructor(){this._capacity=5,this._memory=[],this._front=-1,this._rear=-1}isPhysicalMouseWheel(){if(this._front===-1&&this._rear===-1)return!1;let t=1,i=0,s=1,r=this._rear;do{let n=r===this._front?t:Math.pow(2,-s);if(t-=n,i+=this._memory[r].score*n,r===this._front)break;r=(this._capacity+r-1)%this._capacity,s++}while(!0);return i<=.5}acceptStandardWheelEvent(t){if(ps){let i=ye(t.browserEvent),s=mo(i);this.accept(Date.now(),t.deltaX*s,t.deltaY*s)}else this.accept(Date.now(),t.deltaX,t.deltaY)}accept(t,i,s){let r=null,n=new xh(t,i,s);this._front===-1&&this._rear===-1?(this._memory[0]=n,this._front=0,this._rear=0):(r=this._memory[this._rear],this._rear=(this._rear+1)%this._capacity,this._rear===this._front&&(this._front=(this._front+1)%this._capacity),this._memory[this._rear]=n),n.score=this._computeScore(n,r)}_computeScore(t,i){if(Math.abs(t.deltaX)>0&&Math.abs(t.deltaY)>0)return 1;let s=.5;if((!this._isAlmostInt(t.deltaX)||!this._isAlmostInt(t.deltaY))&&(s+=.25),i){let r=Math.abs(t.deltaX),n=Math.abs(t.deltaY),o=Math.abs(i.deltaX),a=Math.abs(i.deltaY),l=Math.max(Math.min(r,o),1),h=Math.max(Math.min(n,a),1),d=Math.max(r,o),c=Math.max(n,a);d%l===0&&c%h===0&&(s-=.5)}return Math.min(Math.max(s,0),1)}_isAlmostInt(t){return Math.abs(Math.round(t)-t)<.01}};Yi.INSTANCE=new Yi;var Eh=Yi,Dh=class extends Ss{constructor(e,t,i){super(),this._onScroll=this._register(new v),this.onScroll=this._onScroll.event,this._onWillScroll=this._register(new v),this.onWillScroll=this._onWillScroll.event,this._options=Rh(t),this._scrollable=i,this._register(this._scrollable.onScroll(r=>{this._onWillScroll.fire(r),this._onDidScroll(r),this._onScroll.fire(r)}));let s={onMouseWheel:r=>this._onMouseWheel(r),onDragStart:()=>this._onDragStart(),onDragEnd:()=>this._onDragEnd()};this._verticalScrollbar=this._register(new Ch(this._scrollable,this._options,s)),this._horizontalScrollbar=this._register(new yh(this._scrollable,this._options,s)),this._domNode=document.createElement("div"),this._domNode.className="xterm-scrollable-element "+this._options.className,this._domNode.setAttribute("role","presentation"),this._domNode.style.position="relative",this._domNode.appendChild(e),this._domNode.appendChild(this._horizontalScrollbar.domNode.domNode),this._domNode.appendChild(this._verticalScrollbar.domNode.domNode),this._options.useShadows?(this._leftShadowDomNode=Ct(document.createElement("div")),this._leftShadowDomNode.setClassName("shadow"),this._domNode.appendChild(this._leftShadowDomNode.domNode),this._topShadowDomNode=Ct(document.createElement("div")),this._topShadowDomNode.setClassName("shadow"),this._domNode.appendChild(this._topShadowDomNode.domNode),this._topLeftShadowDomNode=Ct(document.createElement("div")),this._topLeftShadowDomNode.setClassName("shadow"),this._domNode.appendChild(this._topLeftShadowDomNode.domNode)):(this._leftShadowDomNode=null,this._topShadowDomNode=null,this._topLeftShadowDomNode=null),this._listenOnDomNode=this._options.listenOnDomNode||this._domNode,this._mouseWheelToDispose=[],this._setListeningToMouseWheel(this._options.handleMouseWheel),this.onmouseover(this._listenOnDomNode,r=>this._onMouseOver(r)),this.onmouseleave(this._listenOnDomNode,r=>this._onMouseLeave(r)),this._hideTimeout=this._register(new vs),this._isDragging=!1,this._mouseIsOver=!1,this._shouldRender=!0,this._revealOnScroll=!0}get options(){return this._options}dispose(){this._mouseWheelToDispose=Qe(this._mouseWheelToDispose),super.dispose()}getDomNode(){return this._domNode}getOverviewRulerLayoutInfo(){return{parent:this._domNode,insertBefore:this._verticalScrollbar.domNode.domNode}}delegateVerticalScrollbarPointerDown(e){this._verticalScrollbar.delegatePointerDown(e)}getScrollDimensions(){return this._scrollable.getScrollDimensions()}setScrollDimensions(e){this._scrollable.setScrollDimensions(e,!1)}updateClassName(e){this._options.className=e,Be&&(this._options.className+=" mac"),this._domNode.className="xterm-scrollable-element "+this._options.className}updateOptions(e){typeof e.handleMouseWheel<"u"&&(this._options.handleMouseWheel=e.handleMouseWheel,this._setListeningToMouseWheel(this._options.handleMouseWheel)),typeof e.mouseWheelScrollSensitivity<"u"&&(this._options.mouseWheelScrollSensitivity=e.mouseWheelScrollSensitivity),typeof e.fastScrollSensitivity<"u"&&(this._options.fastScrollSensitivity=e.fastScrollSensitivity),typeof e.scrollPredominantAxis<"u"&&(this._options.scrollPredominantAxis=e.scrollPredominantAxis),typeof e.horizontal<"u"&&(this._options.horizontal=e.horizontal),typeof e.vertical<"u"&&(this._options.vertical=e.vertical),typeof e.horizontalScrollbarSize<"u"&&(this._options.horizontalScrollbarSize=e.horizontalScrollbarSize),typeof e.verticalScrollbarSize<"u"&&(this._options.verticalScrollbarSize=e.verticalScrollbarSize),typeof e.scrollByPage<"u"&&(this._options.scrollByPage=e.scrollByPage),this._horizontalScrollbar.updateOptions(this._options),this._verticalScrollbar.updateOptions(this._options),this._options.lazyRender||this._render()}setRevealOnScroll(e){this._revealOnScroll=e}delegateScrollFromMouseWheelEvent(e){this._onMouseWheel(new Hs(e))}_setListeningToMouseWheel(e){if(this._mouseWheelToDispose.length>0!==e&&(this._mouseWheelToDispose=Qe(this._mouseWheelToDispose),e)){let t=i=>{this._onMouseWheel(new Hs(i))};this._mouseWheelToDispose.push(B(this._listenOnDomNode,Q.MOUSE_WHEEL,t,{passive:!1}))}}_onMouseWheel(e){if(e.browserEvent?.defaultPrevented)return;let t=Eh.INSTANCE;js&&t.acceptStandardWheelEvent(e);let i=!1;if(e.deltaY||e.deltaX){let r=e.deltaY*this._options.mouseWheelScrollSensitivity,n=e.deltaX*this._options.mouseWheelScrollSensitivity;this._options.scrollPredominantAxis&&(this._options.scrollYToX&&n+r===0?n=r=0:Math.abs(r)>=Math.abs(n)?n=0:r=0),this._options.flipAxes&&([r,n]=[n,r]);let o=!Be&&e.browserEvent&&e.browserEvent.shiftKey;(this._options.scrollYToX||o)&&!n&&(n=r,r=0),e.browserEvent&&e.browserEvent.altKey&&(n=n*this._options.fastScrollSensitivity,r=r*this._options.fastScrollSensitivity);let a=this._scrollable.getFutureScrollPosition(),l={};if(r){let h=Xs*r,d=a.scrollTop-(h<0?Math.floor(h):Math.ceil(h));this._verticalScrollbar.writeScrollPosition(l,d)}if(n){let h=Xs*n,d=a.scrollLeft-(h<0?Math.floor(h):Math.ceil(h));this._horizontalScrollbar.writeScrollPosition(l,d)}l=this._scrollable.validateScrollPosition(l),(a.scrollLeft!==l.scrollLeft||a.scrollTop!==l.scrollTop)&&(js&&this._options.mouseWheelSmoothScroll&&t.isPhysicalMouseWheel()?this._scrollable.setScrollPositionSmooth(l):this._scrollable.setScrollPositionNow(l),i=!0)}let s=i;!s&&this._options.alwaysConsumeMouseWheel&&(s=!0),!s&&this._options.consumeMouseWheelIfScrollbarIsNeeded&&(this._verticalScrollbar.isNeeded()||this._horizontalScrollbar.isNeeded())&&(s=!0),s&&(e.preventDefault(),e.stopPropagation())}_onDidScroll(e){this._shouldRender=this._horizontalScrollbar.onDidScroll(e)||this._shouldRender,this._shouldRender=this._verticalScrollbar.onDidScroll(e)||this._shouldRender,this._options.useShadows&&(this._shouldRender=!0),this._revealOnScroll&&this._reveal(),this._options.lazyRender||this._render()}renderNow(){if(!this._options.lazyRender)throw new Error("Please use `lazyRender` together with `renderNow`!");this._render()}_render(){if(this._shouldRender&&(this._shouldRender=!1,this._horizontalScrollbar.render(),this._verticalScrollbar.render(),this._options.useShadows)){let e=this._scrollable.getCurrentScrollPosition(),t=e.scrollTop>0,i=e.scrollLeft>0,s=i?" left":"",r=t?" top":"",n=i||t?" top-left-corner":"";this._leftShadowDomNode.setClassName(`shadow${s}`),this._topShadowDomNode.setClassName(`shadow${r}`),this._topLeftShadowDomNode.setClassName(`shadow${n}${r}${s}`)}}_onDragStart(){this._isDragging=!0,this._reveal()}_onDragEnd(){this._isDragging=!1,this._hide()}_onMouseLeave(e){this._mouseIsOver=!1,this._hide()}_onMouseOver(e){this._mouseIsOver=!0,this._reveal()}_reveal(){this._verticalScrollbar.beginReveal(),this._horizontalScrollbar.beginReveal(),this._scheduleHide()}_hide(){!this._mouseIsOver&&!this._isDragging&&(this._verticalScrollbar.beginHide(),this._horizontalScrollbar.beginHide())}_scheduleHide(){!this._mouseIsOver&&!this._isDragging&&this._hideTimeout.cancelAndSet(()=>this._hide(),kh)}},Bh=class extends Dh{constructor(e,t,i){super(e,t,i)}setScrollPosition(e){e.reuseAnimation?this._scrollable.setScrollPositionSmooth(e,e.reuseAnimation):this._scrollable.setScrollPositionNow(e)}getScrollPosition(){return this._scrollable.getCurrentScrollPosition()}};function Rh(e){let t={lazyRender:typeof e.lazyRender<"u"?e.lazyRender:!1,className:typeof e.className<"u"?e.className:"",useShadows:typeof e.useShadows<"u"?e.useShadows:!0,handleMouseWheel:typeof e.handleMouseWheel<"u"?e.handleMouseWheel:!0,flipAxes:typeof e.flipAxes<"u"?e.flipAxes:!1,consumeMouseWheelIfScrollbarIsNeeded:typeof e.consumeMouseWheelIfScrollbarIsNeeded<"u"?e.consumeMouseWheelIfScrollbarIsNeeded:!1,alwaysConsumeMouseWheel:typeof e.alwaysConsumeMouseWheel<"u"?e.alwaysConsumeMouseWheel:!1,scrollYToX:typeof e.scrollYToX<"u"?e.scrollYToX:!1,mouseWheelScrollSensitivity:typeof e.mouseWheelScrollSensitivity<"u"?e.mouseWheelScrollSensitivity:1,fastScrollSensitivity:typeof e.fastScrollSensitivity<"u"?e.fastScrollSensitivity:5,scrollPredominantAxis:typeof e.scrollPredominantAxis<"u"?e.scrollPredominantAxis:!0,mouseWheelSmoothScroll:typeof e.mouseWheelSmoothScroll<"u"?e.mouseWheelSmoothScroll:!0,arrowSize:typeof e.arrowSize<"u"?e.arrowSize:11,listenOnDomNode:typeof e.listenOnDomNode<"u"?e.listenOnDomNode:null,horizontal:typeof e.horizontal<"u"?e.horizontal:1,horizontalScrollbarSize:typeof e.horizontalScrollbarSize<"u"?e.horizontalScrollbarSize:10,horizontalSliderSize:typeof e.horizontalSliderSize<"u"?e.horizontalSliderSize:0,horizontalHasArrows:typeof e.horizontalHasArrows<"u"?e.horizontalHasArrows:!1,vertical:typeof e.vertical<"u"?e.vertical:1,verticalScrollbarSize:typeof e.verticalScrollbarSize<"u"?e.verticalScrollbarSize:10,verticalHasArrows:typeof e.verticalHasArrows<"u"?e.verticalHasArrows:!1,verticalSliderSize:typeof e.verticalSliderSize<"u"?e.verticalSliderSize:0,scrollByPage:typeof e.scrollByPage<"u"?e.scrollByPage:!1};return t.horizontalSliderSize=typeof e.horizontalSliderSize<"u"?e.horizontalSliderSize:t.horizontalScrollbarSize,t.verticalSliderSize=typeof e.verticalSliderSize<"u"?e.verticalSliderSize:t.verticalScrollbarSize,Be&&(t.className+=" mac"),t}var Xi=class extends R{constructor(e,t,i,s,r,n,o,a){super(),this._bufferService=i,this._optionsService=o,this._renderService=a,this._onRequestScrollLines=this._register(new v),this.onRequestScrollLines=this._onRequestScrollLines.event,this._isSyncing=!1,this._isHandlingScroll=!1,this._suppressOnScrollHandler=!1;let l=this._register(new gh({forceIntegerValues:!1,smoothScrollDuration:this._optionsService.rawOptions.smoothScrollDuration,scheduleAtNextAnimationFrame:h=>Zt(s.window,h)}));this._register(this._optionsService.onSpecificOptionChange("smoothScrollDuration",()=>{l.setSmoothScrollDuration(this._optionsService.rawOptions.smoothScrollDuration)})),this._scrollableElement=this._register(new Bh(t,{vertical:1,horizontal:2,useShadows:!1,mouseWheelSmoothScroll:!0,...this._getChangeOptions()},l)),this._register(this._optionsService.onMultipleOptionChange(["scrollSensitivity","fastScrollSensitivity","overviewRuler"],()=>this._scrollableElement.updateOptions(this._getChangeOptions()))),this._register(r.onProtocolChange(h=>{this._scrollableElement.updateOptions({handleMouseWheel:!(h&16)})})),this._scrollableElement.setScrollDimensions({height:0,scrollHeight:0}),this._register(oe.runAndSubscribe(n.onChangeColors,()=>{this._scrollableElement.getDomNode().style.backgroundColor=n.colors.background.css})),e.appendChild(this._scrollableElement.getDomNode()),this._register(W(()=>this._scrollableElement.getDomNode().remove())),this._styleElement=s.mainDocument.createElement("style"),t.appendChild(this._styleElement),this._register(W(()=>this._styleElement.remove())),this._register(oe.runAndSubscribe(n.onChangeColors,()=>{this._styleElement.textContent=[".xterm .xterm-scrollable-element > .scrollbar > .slider {",`  background: ${n.colors.scrollbarSliderBackground.css};`,"}",".xterm .xterm-scrollable-element > .scrollbar > .slider:hover {",`  background: ${n.colors.scrollbarSliderHoverBackground.css};`,"}",".xterm .xterm-scrollable-element > .scrollbar > .slider.active {",`  background: ${n.colors.scrollbarSliderActiveBackground.css};`,"}"].join(`
`)})),this._register(this._bufferService.onResize(()=>this.queueSync())),this._register(this._bufferService.buffers.onBufferActivate(()=>{this._latestYDisp=void 0,this.queueSync()})),this._register(this._bufferService.onScroll(()=>this._sync())),this._register(this._scrollableElement.onScroll(h=>this._handleScroll(h)))}scrollLines(e){let t=this._scrollableElement.getScrollPosition();this._scrollableElement.setScrollPosition({reuseAnimation:!0,scrollTop:t.scrollTop+e*this._renderService.dimensions.css.cell.height})}scrollToLine(e,t){t&&(this._latestYDisp=e),this._scrollableElement.setScrollPosition({reuseAnimation:!t,scrollTop:e*this._renderService.dimensions.css.cell.height})}_getChangeOptions(){return{mouseWheelScrollSensitivity:this._optionsService.rawOptions.scrollSensitivity,fastScrollSensitivity:this._optionsService.rawOptions.fastScrollSensitivity,verticalScrollbarSize:this._optionsService.rawOptions.overviewRuler?.width||14}}queueSync(e){e!==void 0&&(this._latestYDisp=e),this._queuedAnimationFrame===void 0&&(this._queuedAnimationFrame=this._renderService.addRefreshCallback(()=>{this._queuedAnimationFrame=void 0,this._sync(this._latestYDisp)}))}_sync(e=this._bufferService.buffer.ydisp){!this._renderService||this._isSyncing||(this._isSyncing=!0,this._suppressOnScrollHandler=!0,this._scrollableElement.setScrollDimensions({height:this._renderService.dimensions.css.canvas.height,scrollHeight:this._renderService.dimensions.css.cell.height*this._bufferService.buffer.lines.length}),this._suppressOnScrollHandler=!1,e!==this._latestYDisp&&this._scrollableElement.setScrollPosition({scrollTop:e*this._renderService.dimensions.css.cell.height}),this._isSyncing=!1)}_handleScroll(e){if(!this._renderService||this._isHandlingScroll||this._suppressOnScrollHandler)return;this._isHandlingScroll=!0;let t=Math.round(e.scrollTop/this._renderService.dimensions.css.cell.height),i=t-this._bufferService.buffer.ydisp;i!==0&&(this._latestYDisp=t,this._onRequestScrollLines.fire(i)),this._isHandlingScroll=!1}};Xi=q([y(2,ce),y(3,Oe),y(4,Pr),y(5,nt),y(6,de),y(7,Ie)],Xi);var ji=class extends R{constructor(e,t,i,s,r){super(),this._screenElement=e,this._bufferService=t,this._coreBrowserService=i,this._decorationService=s,this._renderService=r,this._decorationElements=new Map,this._altBufferIsActive=!1,this._dimensionsChanged=!1,this._container=document.createElement("div"),this._container.classList.add("xterm-decoration-container"),this._screenElement.appendChild(this._container),this._register(this._renderService.onRenderedViewportChange(()=>this._doRefreshDecorations())),this._register(this._renderService.onDimensionsChange(()=>{this._dimensionsChanged=!0,this._queueRefresh()})),this._register(this._coreBrowserService.onDprChange(()=>this._queueRefresh())),this._register(this._bufferService.buffers.onBufferActivate(()=>{this._altBufferIsActive=this._bufferService.buffer===this._bufferService.buffers.alt})),this._register(this._decorationService.onDecorationRegistered(()=>this._queueRefresh())),this._register(this._decorationService.onDecorationRemoved(n=>this._removeDecoration(n))),this._register(W(()=>{this._container.remove(),this._decorationElements.clear()}))}_queueRefresh(){this._animationFrame===void 0&&(this._animationFrame=this._renderService.addRefreshCallback(()=>{this._doRefreshDecorations(),this._animationFrame=void 0}))}_doRefreshDecorations(){for(let e of this._decorationService.decorations)this._renderDecoration(e);this._dimensionsChanged=!1}_renderDecoration(e){this._refreshStyle(e),this._dimensionsChanged&&this._refreshXPosition(e)}_createElement(e){let t=this._coreBrowserService.mainDocument.createElement("div");t.classList.add("xterm-decoration"),t.classList.toggle("xterm-decoration-top-layer",e?.options?.layer==="top"),t.style.width=`${Math.round((e.options.width||1)*this._renderService.dimensions.css.cell.width)}px`,t.style.height=`${(e.options.height||1)*this._renderService.dimensions.css.cell.height}px`,t.style.top=`${(e.marker.line-this._bufferService.buffers.active.ydisp)*this._renderService.dimensions.css.cell.height}px`,t.style.lineHeight=`${this._renderService.dimensions.css.cell.height}px`;let i=e.options.x??0;return i&&i>this._bufferService.cols&&(t.style.display="none"),this._refreshXPosition(e,t),t}_refreshStyle(e){let t=e.marker.line-this._bufferService.buffers.active.ydisp;if(t<0||t>=this._bufferService.rows)e.element&&(e.element.style.display="none",e.onRenderEmitter.fire(e.element));else{let i=this._decorationElements.get(e);i||(i=this._createElement(e),e.element=i,this._decorationElements.set(e,i),this._container.appendChild(i),e.onDispose(()=>{this._decorationElements.delete(e),i.remove()})),i.style.display=this._altBufferIsActive?"none":"block",this._altBufferIsActive||(i.style.width=`${Math.round((e.options.width||1)*this._renderService.dimensions.css.cell.width)}px`,i.style.height=`${(e.options.height||1)*this._renderService.dimensions.css.cell.height}px`,i.style.top=`${t*this._renderService.dimensions.css.cell.height}px`,i.style.lineHeight=`${this._renderService.dimensions.css.cell.height}px`),e.onRenderEmitter.fire(i)}}_refreshXPosition(e,t=e.element){if(!t)return;let i=e.options.x??0;(e.options.anchor||"left")==="right"?t.style.right=i?`${i*this._renderService.dimensions.css.cell.width}px`:"":t.style.left=i?`${i*this._renderService.dimensions.css.cell.width}px`:""}_removeDecoration(e){this._decorationElements.get(e)?.remove(),this._decorationElements.delete(e),e.dispose()}};ji=q([y(1,ce),y(2,Oe),y(3,Rt),y(4,Ie)],ji);var Lh=class{constructor(){this._zones=[],this._zonePool=[],this._zonePoolIndex=0,this._linePadding={full:0,left:0,center:0,right:0}}get zones(){return this._zonePool.length=Math.min(this._zonePool.length,this._zones.length),this._zones}clear(){this._zones.length=0,this._zonePoolIndex=0}addDecoration(e){if(e.options.overviewRulerOptions){for(let t of this._zones)if(t.color===e.options.overviewRulerOptions.color&&t.position===e.options.overviewRulerOptions.position){if(this._lineIntersectsZone(t,e.marker.line))return;if(this._lineAdjacentToZone(t,e.marker.line,e.options.overviewRulerOptions.position)){this._addLineToZone(t,e.marker.line);return}}if(this._zonePoolIndex<this._zonePool.length){this._zonePool[this._zonePoolIndex].color=e.options.overviewRulerOptions.color,this._zonePool[this._zonePoolIndex].position=e.options.overviewRulerOptions.position,this._zonePool[this._zonePoolIndex].startBufferLine=e.marker.line,this._zonePool[this._zonePoolIndex].endBufferLine=e.marker.line,this._zones.push(this._zonePool[this._zonePoolIndex++]);return}this._zones.push({color:e.options.overviewRulerOptions.color,position:e.options.overviewRulerOptions.position,startBufferLine:e.marker.line,endBufferLine:e.marker.line}),this._zonePool.push(this._zones[this._zones.length-1]),this._zonePoolIndex++}}setPadding(e){this._linePadding=e}_lineIntersectsZone(e,t){return t>=e.startBufferLine&&t<=e.endBufferLine}_lineAdjacentToZone(e,t,i){return t>=e.startBufferLine-this._linePadding[i||"full"]&&t<=e.endBufferLine+this._linePadding[i||"full"]}_addLineToZone(e,t){e.startBufferLine=Math.min(e.startBufferLine,t),e.endBufferLine=Math.max(e.endBufferLine,t)}},xe={full:0,left:0,center:0,right:0},$e={full:0,left:0,center:0,right:0},ct={full:0,left:0,center:0,right:0},Qt=class extends R{constructor(e,t,i,s,r,n,o,a){super(),this._viewportElement=e,this._screenElement=t,this._bufferService=i,this._decorationService=s,this._renderService=r,this._optionsService=n,this._themeService=o,this._coreBrowserService=a,this._colorZoneStore=new Lh,this._shouldUpdateDimensions=!0,this._shouldUpdateAnchor=!0,this._lastKnownBufferLength=0,this._canvas=this._coreBrowserService.mainDocument.createElement("canvas"),this._canvas.classList.add("xterm-decoration-overview-ruler"),this._refreshCanvasDimensions(),this._viewportElement.parentElement?.insertBefore(this._canvas,this._viewportElement),this._register(W(()=>this._canvas?.remove()));let l=this._canvas.getContext("2d");if(l)this._ctx=l;else throw new Error("Ctx cannot be null");this._register(this._decorationService.onDecorationRegistered(()=>this._queueRefresh(void 0,!0))),this._register(this._decorationService.onDecorationRemoved(()=>this._queueRefresh(void 0,!0))),this._register(this._renderService.onRenderedViewportChange(()=>this._queueRefresh())),this._register(this._bufferService.buffers.onBufferActivate(()=>{this._canvas.style.display=this._bufferService.buffer===this._bufferService.buffers.alt?"none":"block"})),this._register(this._bufferService.onScroll(()=>{this._lastKnownBufferLength!==this._bufferService.buffers.normal.lines.length&&(this._refreshDrawHeightConstants(),this._refreshColorZonePadding())})),this._register(this._renderService.onRender(()=>{(!this._containerHeight||this._containerHeight!==this._screenElement.clientHeight)&&(this._queueRefresh(!0),this._containerHeight=this._screenElement.clientHeight)})),this._register(this._coreBrowserService.onDprChange(()=>this._queueRefresh(!0))),this._register(this._optionsService.onSpecificOptionChange("overviewRuler",()=>this._queueRefresh(!0))),this._register(this._themeService.onChangeColors(()=>this._queueRefresh())),this._queueRefresh(!0)}get _width(){return this._optionsService.options.overviewRuler?.width||0}_refreshDrawConstants(){let e=Math.floor((this._canvas.width-1)/3),t=Math.ceil((this._canvas.width-1)/3);$e.full=this._canvas.width,$e.left=e,$e.center=t,$e.right=e,this._refreshDrawHeightConstants(),ct.full=1,ct.left=1,ct.center=1+$e.left,ct.right=1+$e.left+$e.center}_refreshDrawHeightConstants(){xe.full=Math.round(2*this._coreBrowserService.dpr);let e=this._canvas.height/this._bufferService.buffer.lines.length,t=Math.round(Math.max(Math.min(e,12),6)*this._coreBrowserService.dpr);xe.left=t,xe.center=t,xe.right=t}_refreshColorZonePadding(){this._colorZoneStore.setPadding({full:Math.floor(this._bufferService.buffers.active.lines.length/(this._canvas.height-1)*xe.full),left:Math.floor(this._bufferService.buffers.active.lines.length/(this._canvas.height-1)*xe.left),center:Math.floor(this._bufferService.buffers.active.lines.length/(this._canvas.height-1)*xe.center),right:Math.floor(this._bufferService.buffers.active.lines.length/(this._canvas.height-1)*xe.right)}),this._lastKnownBufferLength=this._bufferService.buffers.normal.lines.length}_refreshCanvasDimensions(){this._canvas.style.width=`${this._width}px`,this._canvas.width=Math.round(this._width*this._coreBrowserService.dpr),this._canvas.style.height=`${this._screenElement.clientHeight}px`,this._canvas.height=Math.round(this._screenElement.clientHeight*this._coreBrowserService.dpr),this._refreshDrawConstants(),this._refreshColorZonePadding()}_refreshDecorations(){this._shouldUpdateDimensions&&this._refreshCanvasDimensions(),this._ctx.clearRect(0,0,this._canvas.width,this._canvas.height),this._colorZoneStore.clear();for(let t of this._decorationService.decorations)this._colorZoneStore.addDecoration(t);this._ctx.lineWidth=1,this._renderRulerOutline();let e=this._colorZoneStore.zones;for(let t of e)t.position!=="full"&&this._renderColorZone(t);for(let t of e)t.position==="full"&&this._renderColorZone(t);this._shouldUpdateDimensions=!1,this._shouldUpdateAnchor=!1}_renderRulerOutline(){this._ctx.fillStyle=this._themeService.colors.overviewRulerBorder.css,this._ctx.fillRect(0,0,1,this._canvas.height),this._optionsService.rawOptions.overviewRuler.showTopBorder&&this._ctx.fillRect(1,0,this._canvas.width-1,1),this._optionsService.rawOptions.overviewRuler.showBottomBorder&&this._ctx.fillRect(1,this._canvas.height-1,this._canvas.width-1,this._canvas.height)}_renderColorZone(e){this._ctx.fillStyle=e.color,this._ctx.fillRect(ct[e.position||"full"],Math.round((this._canvas.height-1)*(e.startBufferLine/this._bufferService.buffers.active.lines.length)-xe[e.position||"full"]/2),$e[e.position||"full"],Math.round((this._canvas.height-1)*((e.endBufferLine-e.startBufferLine)/this._bufferService.buffers.active.lines.length)+xe[e.position||"full"]))}_queueRefresh(e,t){this._shouldUpdateDimensions=e||this._shouldUpdateDimensions,this._shouldUpdateAnchor=t||this._shouldUpdateAnchor,this._animationFrame===void 0&&(this._animationFrame=this._coreBrowserService.window.requestAnimationFrame(()=>{this._refreshDecorations(),this._animationFrame=void 0}))}};Qt=q([y(2,ce),y(3,Rt),y(4,Ie),y(5,de),y(6,nt),y(7,Oe)],Qt);var g;(e=>(e.NUL="\0",e.SOH="",e.STX="",e.ETX="",e.EOT="",e.ENQ="",e.ACK="",e.BEL="\x07",e.BS="\b",e.HT="	",e.LF=`
`,e.VT="\v",e.FF="\f",e.CR="\r",e.SO="",e.SI="",e.DLE="",e.DC1="",e.DC2="",e.DC3="",e.DC4="",e.NAK="",e.SYN="",e.ETB="",e.CAN="",e.EM="",e.SUB="",e.ESC="\x1B",e.FS="",e.GS="",e.RS="",e.US="",e.SP=" ",e.DEL="\x7F"))(g||={});var Vt;(e=>(e.PAD="\x80",e.HOP="\x81",e.BPH="\x82",e.NBH="\x83",e.IND="\x84",e.NEL="\x85",e.SSA="\x86",e.ESA="\x87",e.HTS="\x88",e.HTJ="\x89",e.VTS="\x8A",e.PLD="\x8B",e.PLU="\x8C",e.RI="\x8D",e.SS2="\x8E",e.SS3="\x8F",e.DCS="\x90",e.PU1="\x91",e.PU2="\x92",e.STS="\x93",e.CCH="\x94",e.MW="\x95",e.SPA="\x96",e.EPA="\x97",e.SOS="\x98",e.SGCI="\x99",e.SCI="\x9A",e.CSI="\x9B",e.ST="\x9C",e.OSC="\x9D",e.PM="\x9E",e.APC="\x9F"))(Vt||={});var ln;(e=>e.ST=`${g.ESC}\\`)(ln||={});var Gi=class{constructor(e,t,i,s,r,n){this._textarea=e,this._compositionView=t,this._bufferService=i,this._optionsService=s,this._coreService=r,this._renderService=n,this._isComposing=!1,this._isSendingComposition=!1,this._compositionPosition={start:0,end:0},this._dataAlreadySent=""}get isComposing(){return this._isComposing}compositionstart(){this._isComposing=!0,this._compositionPosition.start=this._textarea.value.length,this._compositionView.textContent="",this._dataAlreadySent="",this._compositionView.classList.add("active")}compositionupdate(e){this._compositionView.textContent=e.data,this.updateCompositionElements(),setTimeout(()=>{this._compositionPosition.end=this._textarea.value.length},0)}compositionend(){this._finalizeComposition(!0)}keydown(e){if(this._isComposing||this._isSendingComposition){if(e.keyCode===20||e.keyCode===229||e.keyCode===16||e.keyCode===17||e.keyCode===18)return!1;this._finalizeComposition(!1)}return e.keyCode===229?(this._handleAnyTextareaChanges(),!1):!0}_finalizeComposition(e){if(this._compositionView.classList.remove("active"),this._isComposing=!1,e){let t={start:this._compositionPosition.start,end:this._compositionPosition.end};this._isSendingComposition=!0,setTimeout(()=>{if(this._isSendingComposition){this._isSendingComposition=!1;let i;t.start+=this._dataAlreadySent.length,this._isComposing?i=this._textarea.value.substring(t.start,this._compositionPosition.start):i=this._textarea.value.substring(t.start),i.length>0&&this._coreService.triggerDataEvent(i,!0)}},0)}else{this._isSendingComposition=!1;let t=this._textarea.value.substring(this._compositionPosition.start,this._compositionPosition.end);this._coreService.triggerDataEvent(t,!0)}}_handleAnyTextareaChanges(){let e=this._textarea.value;setTimeout(()=>{if(!this._isComposing){let t=this._textarea.value,i=t.replace(e,"");this._dataAlreadySent=i,t.length>e.length?this._coreService.triggerDataEvent(i,!0):t.length<e.length?this._coreService.triggerDataEvent(`${g.DEL}`,!0):t.length===e.length&&t!==e&&this._coreService.triggerDataEvent(t,!0)}},0)}updateCompositionElements(e){if(this._isComposing){if(this._bufferService.buffer.isCursorInViewport){let t=Math.min(this._bufferService.buffer.x,this._bufferService.cols-1),i=this._renderService.dimensions.css.cell.height,s=this._bufferService.buffer.y*this._renderService.dimensions.css.cell.height,r=t*this._renderService.dimensions.css.cell.width;this._compositionView.style.left=r+"px",this._compositionView.style.top=s+"px",this._compositionView.style.height=i+"px",this._compositionView.style.lineHeight=i+"px",this._compositionView.style.fontFamily=this._optionsService.rawOptions.fontFamily,this._compositionView.style.fontSize=this._optionsService.rawOptions.fontSize+"px";let n=this._compositionView.getBoundingClientRect();this._textarea.style.left=r+"px",this._textarea.style.top=s+"px",this._textarea.style.width=Math.max(n.width,1)+"px",this._textarea.style.height=Math.max(n.height,1)+"px",this._textarea.style.lineHeight=n.height+"px"}e||setTimeout(()=>this.updateCompositionElements(!0),0)}}};Gi=q([y(2,ce),y(3,de),y(4,tt),y(5,Ie)],Gi);var ee=0,te=0,ie=0,U=0,Gs={css:"#00000000",rgba:0},X;(e=>{function t(r,n,o,a){return a!==void 0?`#${Xe(r)}${Xe(n)}${Xe(o)}${Xe(a)}`:`#${Xe(r)}${Xe(n)}${Xe(o)}`}e.toCss=t;function i(r,n,o,a=255){return(r<<24|n<<16|o<<8|a)>>>0}e.toRgba=i;function s(r,n,o,a){return{css:e.toCss(r,n,o,a),rgba:e.toRgba(r,n,o,a)}}e.toColor=s})(X||={});var H;(e=>{function t(l,h){if(U=(h.rgba&255)/255,U===1)return{css:h.css,rgba:h.rgba};let d=h.rgba>>24&255,c=h.rgba>>16&255,u=h.rgba>>8&255,f=l.rgba>>24&255,_=l.rgba>>16&255,p=l.rgba>>8&255;ee=f+Math.round((d-f)*U),te=_+Math.round((c-_)*U),ie=p+Math.round((u-p)*U);let C=X.toCss(ee,te,ie),D=X.toRgba(ee,te,ie);return{css:C,rgba:D}}e.blend=t;function i(l){return(l.rgba&255)===255}e.isOpaque=i;function s(l,h,d){let c=Yt.ensureContrastRatio(l.rgba,h.rgba,d);if(c)return X.toColor(c>>24&255,c>>16&255,c>>8&255)}e.ensureContrastRatio=s;function r(l){let h=(l.rgba|255)>>>0;return[ee,te,ie]=Yt.toChannels(h),{css:X.toCss(ee,te,ie),rgba:h}}e.opaque=r;function n(l,h){return U=Math.round(h*255),[ee,te,ie]=Yt.toChannels(l.rgba),{css:X.toCss(ee,te,ie,U),rgba:X.toRgba(ee,te,ie,U)}}e.opacity=n;function o(l,h){return U=l.rgba&255,n(l,U*h/255)}e.multiplyOpacity=o;function a(l){return[l.rgba>>24&255,l.rgba>>16&255,l.rgba>>8&255]}e.toColorRGB=a})(H||={});var K;(e=>{let t,i;try{let r=document.createElement("canvas");r.width=1,r.height=1;let n=r.getContext("2d",{willReadFrequently:!0});n&&(t=n,t.globalCompositeOperation="copy",i=t.createLinearGradient(0,0,1,1))}catch{}function s(r){if(r.match(/#[\da-f]{3,8}/i))switch(r.length){case 4:return ee=parseInt(r.slice(1,2).repeat(2),16),te=parseInt(r.slice(2,3).repeat(2),16),ie=parseInt(r.slice(3,4).repeat(2),16),X.toColor(ee,te,ie);case 5:return ee=parseInt(r.slice(1,2).repeat(2),16),te=parseInt(r.slice(2,3).repeat(2),16),ie=parseInt(r.slice(3,4).repeat(2),16),U=parseInt(r.slice(4,5).repeat(2),16),X.toColor(ee,te,ie,U);case 7:return{css:r,rgba:(parseInt(r.slice(1),16)<<8|255)>>>0};case 9:return{css:r,rgba:parseInt(r.slice(1),16)>>>0}}let n=r.match(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*(0|1|\d?\.(\d+))\s*)?\)/);if(n)return ee=parseInt(n[1]),te=parseInt(n[2]),ie=parseInt(n[3]),U=Math.round((n[5]===void 0?1:parseFloat(n[5]))*255),X.toColor(ee,te,ie,U);if(!t||!i)throw new Error("css.toColor: Unsupported css format");if(t.fillStyle=i,t.fillStyle=r,typeof t.fillStyle!="string")throw new Error("css.toColor: Unsupported css format");if(t.fillRect(0,0,1,1),[ee,te,ie,U]=t.getImageData(0,0,1,1).data,U!==255)throw new Error("css.toColor: Unsupported css format");return{rgba:X.toRgba(ee,te,ie,U),css:r}}e.toColor=s})(K||={});var le;(e=>{function t(s){return i(s>>16&255,s>>8&255,s&255)}e.relativeLuminance=t;function i(s,r,n){let o=s/255,a=r/255,l=n/255,h=o<=.03928?o/12.92:Math.pow((o+.055)/1.055,2.4),d=a<=.03928?a/12.92:Math.pow((a+.055)/1.055,2.4),c=l<=.03928?l/12.92:Math.pow((l+.055)/1.055,2.4);return h*.2126+d*.7152+c*.0722}e.relativeLuminance2=i})(le||={});var Yt;(e=>{function t(o,a){if(U=(a&255)/255,U===1)return a;let l=a>>24&255,h=a>>16&255,d=a>>8&255,c=o>>24&255,u=o>>16&255,f=o>>8&255;return ee=c+Math.round((l-c)*U),te=u+Math.round((h-u)*U),ie=f+Math.round((d-f)*U),X.toRgba(ee,te,ie)}e.blend=t;function i(o,a,l){let h=le.relativeLuminance(o>>8),d=le.relativeLuminance(a>>8);if(Me(h,d)<l){if(d<h){let f=s(o,a,l),_=Me(h,le.relativeLuminance(f>>8));if(_<l){let p=r(o,a,l),C=Me(h,le.relativeLuminance(p>>8));return _>C?f:p}return f}let c=r(o,a,l),u=Me(h,le.relativeLuminance(c>>8));if(u<l){let f=s(o,a,l),_=Me(h,le.relativeLuminance(f>>8));return u>_?c:f}return c}}e.ensureContrastRatio=i;function s(o,a,l){let h=o>>24&255,d=o>>16&255,c=o>>8&255,u=a>>24&255,f=a>>16&255,_=a>>8&255,p=Me(le.relativeLuminance2(u,f,_),le.relativeLuminance2(h,d,c));for(;p<l&&(u>0||f>0||_>0);)u-=Math.max(0,Math.ceil(u*.1)),f-=Math.max(0,Math.ceil(f*.1)),_-=Math.max(0,Math.ceil(_*.1)),p=Me(le.relativeLuminance2(u,f,_),le.relativeLuminance2(h,d,c));return(u<<24|f<<16|_<<8|255)>>>0}e.reduceLuminance=s;function r(o,a,l){let h=o>>24&255,d=o>>16&255,c=o>>8&255,u=a>>24&255,f=a>>16&255,_=a>>8&255,p=Me(le.relativeLuminance2(u,f,_),le.relativeLuminance2(h,d,c));for(;p<l&&(u<255||f<255||_<255);)u=Math.min(255,u+Math.ceil((255-u)*.1)),f=Math.min(255,f+Math.ceil((255-f)*.1)),_=Math.min(255,_+Math.ceil((255-_)*.1)),p=Me(le.relativeLuminance2(u,f,_),le.relativeLuminance2(h,d,c));return(u<<24|f<<16|_<<8|255)>>>0}e.increaseLuminance=r;function n(o){return[o>>24&255,o>>16&255,o>>8&255,o&255]}e.toChannels=n})(Yt||={});function Xe(e){let t=e.toString(16);return t.length<2?"0"+t:t}function Me(e,t){return e<t?(t+.05)/(e+.05):(e+.05)/(t+.05)}var Mh=class extends Bt{constructor(e,t,i){super(),this.content=0,this.combinedData="",this.fg=e.fg,this.bg=e.bg,this.combinedData=t,this._width=i}isCombined(){return 2097152}getWidth(){return this._width}getChars(){return this.combinedData}getCode(){return 2097151}setFromCharData(e){throw new Error("not implemented")}getAsCharData(){return[this.fg,this.getChars(),this.getWidth(),this.getCode()]}},ei=class{constructor(e){this._bufferService=e,this._characterJoiners=[],this._nextCharacterJoinerId=0,this._workCell=new we}register(e){let t={id:this._nextCharacterJoinerId++,handler:e};return this._characterJoiners.push(t),t.id}deregister(e){for(let t=0;t<this._characterJoiners.length;t++)if(this._characterJoiners[t].id===e)return this._characterJoiners.splice(t,1),!0;return!1}getJoinedCharacters(e){if(this._characterJoiners.length===0)return[];let t=this._bufferService.buffer.lines.get(e);if(!t||t.length===0)return[];let i=[],s=t.translateToString(!0),r=0,n=0,o=0,a=t.getFg(0),l=t.getBg(0);for(let h=0;h<t.getTrimmedLength();h++)if(t.loadCell(h,this._workCell),this._workCell.getWidth()!==0){if(this._workCell.fg!==a||this._workCell.bg!==l){if(h-r>1){let d=this._getJoinedRanges(s,o,n,t,r);for(let c=0;c<d.length;c++)i.push(d[c])}r=h,o=n,a=this._workCell.fg,l=this._workCell.bg}n+=this._workCell.getChars().length||qe.length}if(this._bufferService.cols-r>1){let h=this._getJoinedRanges(s,o,n,t,r);for(let d=0;d<h.length;d++)i.push(h[d])}return i}_getJoinedRanges(e,t,i,s,r){let n=e.substring(t,i),o=[];try{o=this._characterJoiners[0].handler(n)}catch(a){console.error(a)}for(let a=1;a<this._characterJoiners.length;a++)try{let l=this._characterJoiners[a].handler(n);for(let h=0;h<l.length;h++)ei._mergeRanges(o,l[h])}catch(l){console.error(l)}return this._stringRangesToCellRanges(o,s,r),o}_stringRangesToCellRanges(e,t,i){let s=0,r=!1,n=0,o=e[s];if(o){for(let a=i;a<this._bufferService.cols;a++){let l=t.getWidth(a),h=t.getString(a).length||qe.length;if(l!==0){if(!r&&o[0]<=n&&(o[0]=a,r=!0),o[1]<=n){if(o[1]=a,o=e[++s],!o)break;o[0]<=n?(o[0]=a,r=!0):r=!1}n+=h}}o&&(o[1]=this._bufferService.cols)}}static _mergeRanges(e,t){let i=!1;for(let s=0;s<e.length;s++){let r=e[s];if(i){if(t[1]<=r[0])return e[s-1][1]=t[1],e;if(t[1]<=r[1])return e[s-1][1]=Math.max(t[1],r[1]),e.splice(s,1),e;e.splice(s,1),s--}else{if(t[1]<=r[0])return e.splice(s,0,t),e;if(t[1]<=r[1])return r[0]=Math.min(t[0],r[0]),e;t[0]<r[1]&&(r[0]=Math.min(t[0],r[0]),i=!0);continue}}return i?e[e.length-1][1]=t[1]:e.push(t),e}};ei=q([y(0,ce)],ei);function Ph(e){return 57508<=e&&e<=57558}function Th(e){return 9472<=e&&e<=9631}function Ah(e){return Ph(e)||Th(e)}function Oh(){return{css:{canvas:Ot(),cell:Ot()},device:{canvas:Ot(),cell:Ot(),char:{width:0,height:0,left:0,top:0}}}}function Ot(){return{width:0,height:0}}var Ji=class{constructor(e,t,i,s,r,n,o){this._document=e,this._characterJoinerService=t,this._optionsService=i,this._coreBrowserService=s,this._coreService=r,this._decorationService=n,this._themeService=o,this._workCell=new we,this._columnSelectMode=!1,this.defaultSpacing=0}handleSelectionChanged(e,t,i){this._selectionStart=e,this._selectionEnd=t,this._columnSelectMode=i}createRow(e,t,i,s,r,n,o,a,l,h,d){let c=[],u=this._characterJoinerService.getJoinedCharacters(t),f=this._themeService.colors,_=e.getNoBgTrimmedLength();i&&_<n+1&&(_=n+1);let p,C=0,D="",I=0,M=0,E=0,T=0,A=!1,re=0,be=!1,Ce=0,Pt=0,z=[],ci=h!==-1&&d!==-1;for(let w=0;w<_;w++){e.loadCell(w,this._workCell);let m=this._workCell.getWidth();if(m===0)continue;let k=!1,b=w>=Pt,x=w,S=this._workCell;if(u.length>0&&w===u[0][0]&&b){let O=u.shift(),di=this._isCellInSelection(O[0],t);for(I=O[0]+1;I<O[1];I++)b&&=di===this._isCellInSelection(I,t);b&&=!i||n<O[0]||n>=O[1],b?(k=!0,S=new Mh(this._workCell,e.translateToString(!0,O[0],O[1]),O[1]-O[0]),x=O[1]-1,m=S.getWidth()):Pt=O[1]}let P=this._isCellInSelection(w,t),F=i&&w===n,ne=ci&&w>=h&&w<=d,ke=!1;this._decorationService.forEachDecorationAtCell(w,t,void 0,O=>{ke=!0});let Le=S.getChars()||qe;if(Le===" "&&(S.isUnderline()||S.isOverline())&&(Le="\xA0"),Ce=m*a-l.get(Le,S.isBold(),S.isItalic()),!p)p=this._document.createElement("span");else if(C&&(P&&be||!P&&!be&&S.bg===M)&&(P&&be&&f.selectionForeground||S.fg===E)&&S.extended.ext===T&&ne===A&&Ce===re&&!F&&!k&&!ke&&b){S.isInvisible()?D+=qe:D+=Le,C++;continue}else C&&(p.textContent=D),p=this._document.createElement("span"),C=0,D="";if(M=S.bg,E=S.fg,T=S.extended.ext,A=ne,re=Ce,be=P,k&&n>=w&&n<=x&&(n=w),!this._coreService.isCursorHidden&&F&&this._coreService.isCursorInitialized){if(z.push("xterm-cursor"),this._coreBrowserService.isFocused)o&&z.push("xterm-cursor-blink"),z.push(s==="bar"?"xterm-cursor-bar":s==="underline"?"xterm-cursor-underline":"xterm-cursor-block");else if(r)switch(r){case"outline":z.push("xterm-cursor-outline");break;case"block":z.push("xterm-cursor-block");break;case"bar":z.push("xterm-cursor-bar");break;case"underline":z.push("xterm-cursor-underline");break;default:break}}if(S.isBold()&&z.push("xterm-bold"),S.isItalic()&&z.push("xterm-italic"),S.isDim()&&z.push("xterm-dim"),S.isInvisible()?D=qe:D=S.getChars()||qe,S.isUnderline()&&(z.push(`xterm-underline-${S.extended.underlineStyle}`),D===" "&&(D="\xA0"),!S.isUnderlineColorDefault()))if(S.isUnderlineColorRGB())p.style.textDecorationColor=`rgb(${Bt.toColorRGB(S.getUnderlineColor()).join(",")})`;else{let O=S.getUnderlineColor();this._optionsService.rawOptions.drawBoldTextInBrightColors&&S.isBold()&&O<8&&(O+=8),p.style.textDecorationColor=f.ansi[O].css}S.isOverline()&&(z.push("xterm-overline"),D===" "&&(D="\xA0")),S.isStrikethrough()&&z.push("xterm-strikethrough"),ne&&(p.style.textDecoration="underline");let Z=S.getFgColor(),Ne=S.getFgColorMode(),ae=S.getBgColor(),Ye=S.getBgColorMode(),ht=!!S.isInverse();if(ht){let O=Z;Z=ae,ae=O;let di=Ne;Ne=Ye,Ye=di}let He,Tt,at=!1;this._decorationService.forEachDecorationAtCell(w,t,void 0,O=>{O.options.layer!=="top"&&at||(O.backgroundColorRGB&&(Ye=50331648,ae=O.backgroundColorRGB.rgba>>8&16777215,He=O.backgroundColorRGB),O.foregroundColorRGB&&(Ne=50331648,Z=O.foregroundColorRGB.rgba>>8&16777215,Tt=O.foregroundColorRGB),at=O.options.layer==="top")}),!at&&P&&(He=this._coreBrowserService.isFocused?f.selectionBackgroundOpaque:f.selectionInactiveBackgroundOpaque,ae=He.rgba>>8&16777215,Ye=50331648,at=!0,f.selectionForeground&&(Ne=50331648,Z=f.selectionForeground.rgba>>8&16777215,Tt=f.selectionForeground)),at&&z.push("xterm-decoration-top");let We;switch(Ye){case 16777216:case 33554432:We=f.ansi[ae],z.push(`xterm-bg-${ae}`);break;case 50331648:We=X.toColor(ae>>16,ae>>8&255,ae&255),this._addStyle(p,`background-color:#${Js((ae>>>0).toString(16),"0",6)}`);break;default:ht?(We=f.foreground,z.push("xterm-bg-257")):We=f.background}switch(He||S.isDim()&&(He=H.multiplyOpacity(We,.5)),Ne){case 16777216:case 33554432:S.isBold()&&Z<8&&this._optionsService.rawOptions.drawBoldTextInBrightColors&&(Z+=8),this._applyMinimumContrast(p,We,f.ansi[Z],S,He,void 0)||z.push(`xterm-fg-${Z}`);break;case 50331648:let O=X.toColor(Z>>16&255,Z>>8&255,Z&255);this._applyMinimumContrast(p,We,O,S,He,Tt)||this._addStyle(p,`color:#${Js(Z.toString(16),"0",6)}`);break;default:this._applyMinimumContrast(p,We,f.foreground,S,He,Tt)||ht&&z.push("xterm-fg-257")}z.length&&(p.className=z.join(" "),z.length=0),!F&&!k&&!ke&&b?C++:p.textContent=D,Ce!==this.defaultSpacing&&(p.style.letterSpacing=`${Ce}px`),c.push(p),w=x}return p&&C&&(p.textContent=D),c}_applyMinimumContrast(e,t,i,s,r,n){if(this._optionsService.rawOptions.minimumContrastRatio===1||Ah(s.getCode()))return!1;let o=this._getContrastCache(s),a;if(!r&&!n&&(a=o.getColor(t.rgba,i.rgba)),a===void 0){let l=this._optionsService.rawOptions.minimumContrastRatio/(s.isDim()?2:1);a=H.ensureContrastRatio(r||t,n||i,l),o.setColor((r||t).rgba,(n||i).rgba,a??null)}return a?(this._addStyle(e,`color:${a.css}`),!0):!1}_getContrastCache(e){return e.isDim()?this._themeService.colors.halfContrastCache:this._themeService.colors.contrastCache}_addStyle(e,t){e.setAttribute("style",`${e.getAttribute("style")||""}${t};`)}_isCellInSelection(e,t){let i=this._selectionStart,s=this._selectionEnd;return!i||!s?!1:this._columnSelectMode?i[0]<=s[0]?e>=i[0]&&t>=i[1]&&e<s[0]&&t<=s[1]:e<i[0]&&t>=i[1]&&e>=s[0]&&t<=s[1]:t>i[1]&&t<s[1]||i[1]===s[1]&&t===i[1]&&e>=i[0]&&e<s[0]||i[1]<s[1]&&t===s[1]&&e<s[0]||i[1]<s[1]&&t===i[1]&&e>=i[0]}};Ji=q([y(1,Or),y(2,de),y(3,Oe),y(4,tt),y(5,Rt),y(6,nt)],Ji);function Js(e,t,i){for(;e.length<i;)e=t+e;return e}var Ih=class{constructor(e,t){this._flat=new Float32Array(256),this._font="",this._fontSize=0,this._weight="normal",this._weightBold="bold",this._measureElements=[],this._container=e.createElement("div"),this._container.classList.add("xterm-width-cache-measure-container"),this._container.setAttribute("aria-hidden","true"),this._container.style.whiteSpace="pre",this._container.style.fontKerning="none";let i=e.createElement("span");i.classList.add("xterm-char-measure-element");let s=e.createElement("span");s.classList.add("xterm-char-measure-element"),s.style.fontWeight="bold";let r=e.createElement("span");r.classList.add("xterm-char-measure-element"),r.style.fontStyle="italic";let n=e.createElement("span");n.classList.add("xterm-char-measure-element"),n.style.fontWeight="bold",n.style.fontStyle="italic",this._measureElements=[i,s,r,n],this._container.appendChild(i),this._container.appendChild(s),this._container.appendChild(r),this._container.appendChild(n),t.appendChild(this._container),this.clear()}dispose(){this._container.remove(),this._measureElements.length=0,this._holey=void 0}clear(){this._flat.fill(-9999),this._holey=new Map}setFont(e,t,i,s){e===this._font&&t===this._fontSize&&i===this._weight&&s===this._weightBold||(this._font=e,this._fontSize=t,this._weight=i,this._weightBold=s,this._container.style.fontFamily=this._font,this._container.style.fontSize=`${this._fontSize}px`,this._measureElements[0].style.fontWeight=`${i}`,this._measureElements[1].style.fontWeight=`${s}`,this._measureElements[2].style.fontWeight=`${i}`,this._measureElements[3].style.fontWeight=`${s}`,this.clear())}get(e,t,i){let s=0;if(!t&&!i&&e.length===1&&(s=e.charCodeAt(0))<256){if(this._flat[s]!==-9999)return this._flat[s];let o=this._measure(e,0);return o>0&&(this._flat[s]=o),o}let r=e;t&&(r+="B"),i&&(r+="I");let n=this._holey.get(r);if(n===void 0){let o=0;t&&(o|=1),i&&(o|=2),n=this._measure(e,o),n>0&&this._holey.set(r,n)}return n}_measure(e,t){let i=this._measureElements[t];return i.textContent=e.repeat(32),i.offsetWidth/32}},Nh=class{constructor(){this.clear()}clear(){this.hasSelection=!1,this.columnSelectMode=!1,this.viewportStartRow=0,this.viewportEndRow=0,this.viewportCappedStartRow=0,this.viewportCappedEndRow=0,this.startCol=0,this.endCol=0,this.selectionStart=void 0,this.selectionEnd=void 0}update(e,t,i,s=!1){if(this.selectionStart=t,this.selectionEnd=i,!t||!i||t[0]===i[0]&&t[1]===i[1]){this.clear();return}let r=e.buffers.active.ydisp,n=t[1]-r,o=i[1]-r,a=Math.max(n,0),l=Math.min(o,e.rows-1);if(a>=e.rows||l<0){this.clear();return}this.hasSelection=!0,this.columnSelectMode=s,this.viewportStartRow=n,this.viewportEndRow=o,this.viewportCappedStartRow=a,this.viewportCappedEndRow=l,this.startCol=t[0],this.endCol=i[0]}isCellSelected(e,t,i){return this.hasSelection?(i-=e.buffer.active.viewportY,this.columnSelectMode?this.startCol<=this.endCol?t>=this.startCol&&i>=this.viewportCappedStartRow&&t<this.endCol&&i<=this.viewportCappedEndRow:t<this.startCol&&i>=this.viewportCappedStartRow&&t>=this.endCol&&i<=this.viewportCappedEndRow:i>this.viewportStartRow&&i<this.viewportEndRow||this.viewportStartRow===this.viewportEndRow&&i===this.viewportStartRow&&t>=this.startCol&&t<this.endCol||this.viewportStartRow<this.viewportEndRow&&i===this.viewportEndRow&&t<this.endCol||this.viewportStartRow<this.viewportEndRow&&i===this.viewportStartRow&&t>=this.startCol):!1}};function Hh(){return new Nh}var wi="xterm-dom-renderer-owner-",ve="xterm-rows",It="xterm-fg-",Zs="xterm-bg-",dt="xterm-focus",Nt="xterm-selection",Wh=1,Zi=class extends R{constructor(e,t,i,s,r,n,o,a,l,h,d,c,u,f){super(),this._terminal=e,this._document=t,this._element=i,this._screenElement=s,this._viewportElement=r,this._helperContainer=n,this._linkifier2=o,this._charSizeService=l,this._optionsService=h,this._bufferService=d,this._coreService=c,this._coreBrowserService=u,this._themeService=f,this._terminalClass=Wh++,this._rowElements=[],this._selectionRenderModel=Hh(),this.onRequestRedraw=this._register(new v).event,this._rowContainer=this._document.createElement("div"),this._rowContainer.classList.add(ve),this._rowContainer.style.lineHeight="normal",this._rowContainer.setAttribute("aria-hidden","true"),this._refreshRowElements(this._bufferService.cols,this._bufferService.rows),this._selectionContainer=this._document.createElement("div"),this._selectionContainer.classList.add(Nt),this._selectionContainer.setAttribute("aria-hidden","true"),this.dimensions=Oh(),this._updateDimensions(),this._register(this._optionsService.onOptionChange(()=>this._handleOptionsChanged())),this._register(this._themeService.onChangeColors(_=>this._injectCss(_))),this._injectCss(this._themeService.colors),this._rowFactory=a.createInstance(Ji,document),this._element.classList.add(wi+this._terminalClass),this._screenElement.appendChild(this._rowContainer),this._screenElement.appendChild(this._selectionContainer),this._register(this._linkifier2.onShowLinkUnderline(_=>this._handleLinkHover(_))),this._register(this._linkifier2.onHideLinkUnderline(_=>this._handleLinkLeave(_))),this._register(W(()=>{this._element.classList.remove(wi+this._terminalClass),this._rowContainer.remove(),this._selectionContainer.remove(),this._widthCache.dispose(),this._themeStyleElement.remove(),this._dimensionsStyleElement.remove()})),this._widthCache=new Ih(this._document,this._helperContainer),this._widthCache.setFont(this._optionsService.rawOptions.fontFamily,this._optionsService.rawOptions.fontSize,this._optionsService.rawOptions.fontWeight,this._optionsService.rawOptions.fontWeightBold),this._setDefaultSpacing()}_updateDimensions(){let e=this._coreBrowserService.dpr;this.dimensions.device.char.width=this._charSizeService.width*e,this.dimensions.device.char.height=Math.ceil(this._charSizeService.height*e),this.dimensions.device.cell.width=this.dimensions.device.char.width+Math.round(this._optionsService.rawOptions.letterSpacing),this.dimensions.device.cell.height=Math.floor(this.dimensions.device.char.height*this._optionsService.rawOptions.lineHeight),this.dimensions.device.char.left=0,this.dimensions.device.char.top=0,this.dimensions.device.canvas.width=this.dimensions.device.cell.width*this._bufferService.cols,this.dimensions.device.canvas.height=this.dimensions.device.cell.height*this._bufferService.rows,this.dimensions.css.canvas.width=Math.round(this.dimensions.device.canvas.width/e),this.dimensions.css.canvas.height=Math.round(this.dimensions.device.canvas.height/e),this.dimensions.css.cell.width=this.dimensions.css.canvas.width/this._bufferService.cols,this.dimensions.css.cell.height=this.dimensions.css.canvas.height/this._bufferService.rows;for(let i of this._rowElements)i.style.width=`${this.dimensions.css.canvas.width}px`,i.style.height=`${this.dimensions.css.cell.height}px`,i.style.lineHeight=`${this.dimensions.css.cell.height}px`,i.style.overflow="hidden";this._dimensionsStyleElement||(this._dimensionsStyleElement=this._document.createElement("style"),this._screenElement.appendChild(this._dimensionsStyleElement));let t=`${this._terminalSelector} .${ve} span { display: inline-block; height: 100%; vertical-align: top;}`;this._dimensionsStyleElement.textContent=t,this._selectionContainer.style.height=this._viewportElement.style.height,this._screenElement.style.width=`${this.dimensions.css.canvas.width}px`,this._screenElement.style.height=`${this.dimensions.css.canvas.height}px`}_injectCss(e){this._themeStyleElement||(this._themeStyleElement=this._document.createElement("style"),this._screenElement.appendChild(this._themeStyleElement));let t=`${this._terminalSelector} .${ve} { pointer-events: none; color: ${e.foreground.css}; font-family: ${this._optionsService.rawOptions.fontFamily}; font-size: ${this._optionsService.rawOptions.fontSize}px; font-kerning: none; white-space: pre}`;t+=`${this._terminalSelector} .${ve} .xterm-dim { color: ${H.multiplyOpacity(e.foreground,.5).css};}`,t+=`${this._terminalSelector} span:not(.xterm-bold) { font-weight: ${this._optionsService.rawOptions.fontWeight};}${this._terminalSelector} span.xterm-bold { font-weight: ${this._optionsService.rawOptions.fontWeightBold};}${this._terminalSelector} span.xterm-italic { font-style: italic;}`;let i=`blink_underline_${this._terminalClass}`,s=`blink_bar_${this._terminalClass}`,r=`blink_block_${this._terminalClass}`;t+=`@keyframes ${i} { 50% {  border-bottom-style: hidden; }}`,t+=`@keyframes ${s} { 50% {  box-shadow: none; }}`,t+=`@keyframes ${r} { 0% {  background-color: ${e.cursor.css};  color: ${e.cursorAccent.css}; } 50% {  background-color: inherit;  color: ${e.cursor.css}; }}`,t+=`${this._terminalSelector} .${ve}.${dt} .xterm-cursor.xterm-cursor-blink.xterm-cursor-underline { animation: ${i} 1s step-end infinite;}${this._terminalSelector} .${ve}.${dt} .xterm-cursor.xterm-cursor-blink.xterm-cursor-bar { animation: ${s} 1s step-end infinite;}${this._terminalSelector} .${ve}.${dt} .xterm-cursor.xterm-cursor-blink.xterm-cursor-block { animation: ${r} 1s step-end infinite;}${this._terminalSelector} .${ve} .xterm-cursor.xterm-cursor-block { background-color: ${e.cursor.css}; color: ${e.cursorAccent.css};}${this._terminalSelector} .${ve} .xterm-cursor.xterm-cursor-block:not(.xterm-cursor-blink) { background-color: ${e.cursor.css} !important; color: ${e.cursorAccent.css} !important;}${this._terminalSelector} .${ve} .xterm-cursor.xterm-cursor-outline { outline: 1px solid ${e.cursor.css}; outline-offset: -1px;}${this._terminalSelector} .${ve} .xterm-cursor.xterm-cursor-bar { box-shadow: ${this._optionsService.rawOptions.cursorWidth}px 0 0 ${e.cursor.css} inset;}${this._terminalSelector} .${ve} .xterm-cursor.xterm-cursor-underline { border-bottom: 1px ${e.cursor.css}; border-bottom-style: solid; height: calc(100% - 1px);}`,t+=`${this._terminalSelector} .${Nt} { position: absolute; top: 0; left: 0; z-index: 1; pointer-events: none;}${this._terminalSelector}.focus .${Nt} div { position: absolute; background-color: ${e.selectionBackgroundOpaque.css};}${this._terminalSelector} .${Nt} div { position: absolute; background-color: ${e.selectionInactiveBackgroundOpaque.css};}`;for(let[n,o]of e.ansi.entries())t+=`${this._terminalSelector} .${It}${n} { color: ${o.css}; }${this._terminalSelector} .${It}${n}.xterm-dim { color: ${H.multiplyOpacity(o,.5).css}; }${this._terminalSelector} .${Zs}${n} { background-color: ${o.css}; }`;t+=`${this._terminalSelector} .${It}257 { color: ${H.opaque(e.background).css}; }${this._terminalSelector} .${It}257.xterm-dim { color: ${H.multiplyOpacity(H.opaque(e.background),.5).css}; }${this._terminalSelector} .${Zs}257 { background-color: ${e.foreground.css}; }`,this._themeStyleElement.textContent=t}_setDefaultSpacing(){let e=this.dimensions.css.cell.width-this._widthCache.get("W",!1,!1);this._rowContainer.style.letterSpacing=`${e}px`,this._rowFactory.defaultSpacing=e}handleDevicePixelRatioChange(){this._updateDimensions(),this._widthCache.clear(),this._setDefaultSpacing()}_refreshRowElements(e,t){for(let i=this._rowElements.length;i<=t;i++){let s=this._document.createElement("div");this._rowContainer.appendChild(s),this._rowElements.push(s)}for(;this._rowElements.length>t;)this._rowContainer.removeChild(this._rowElements.pop())}handleResize(e,t){this._refreshRowElements(e,t),this._updateDimensions(),this.handleSelectionChanged(this._selectionRenderModel.selectionStart,this._selectionRenderModel.selectionEnd,this._selectionRenderModel.columnSelectMode)}handleCharSizeChanged(){this._updateDimensions(),this._widthCache.clear(),this._setDefaultSpacing()}handleBlur(){this._rowContainer.classList.remove(dt),this.renderRows(0,this._bufferService.rows-1)}handleFocus(){this._rowContainer.classList.add(dt),this.renderRows(this._bufferService.buffer.y,this._bufferService.buffer.y)}handleSelectionChanged(e,t,i){if(this._selectionContainer.replaceChildren(),this._rowFactory.handleSelectionChanged(e,t,i),this.renderRows(0,this._bufferService.rows-1),!e||!t||(this._selectionRenderModel.update(this._terminal,e,t,i),!this._selectionRenderModel.hasSelection))return;let s=this._selectionRenderModel.viewportStartRow,r=this._selectionRenderModel.viewportEndRow,n=this._selectionRenderModel.viewportCappedStartRow,o=this._selectionRenderModel.viewportCappedEndRow,a=this._document.createDocumentFragment();if(i){let l=e[0]>t[0];a.appendChild(this._createSelectionElement(n,l?t[0]:e[0],l?e[0]:t[0],o-n+1))}else{let l=s===n?e[0]:0,h=n===r?t[0]:this._bufferService.cols;a.appendChild(this._createSelectionElement(n,l,h));let d=o-n-1;if(a.appendChild(this._createSelectionElement(n+1,0,this._bufferService.cols,d)),n!==o){let c=r===o?t[0]:this._bufferService.cols;a.appendChild(this._createSelectionElement(o,0,c))}}this._selectionContainer.appendChild(a)}_createSelectionElement(e,t,i,s=1){let r=this._document.createElement("div"),n=t*this.dimensions.css.cell.width,o=this.dimensions.css.cell.width*(i-t);return n+o>this.dimensions.css.canvas.width&&(o=this.dimensions.css.canvas.width-n),r.style.height=`${s*this.dimensions.css.cell.height}px`,r.style.top=`${e*this.dimensions.css.cell.height}px`,r.style.left=`${n}px`,r.style.width=`${o}px`,r}handleCursorMove(){}_handleOptionsChanged(){this._updateDimensions(),this._injectCss(this._themeService.colors),this._widthCache.setFont(this._optionsService.rawOptions.fontFamily,this._optionsService.rawOptions.fontSize,this._optionsService.rawOptions.fontWeight,this._optionsService.rawOptions.fontWeightBold),this._setDefaultSpacing()}clear(){for(let e of this._rowElements)e.replaceChildren()}renderRows(e,t){let i=this._bufferService.buffer,s=i.ybase+i.y,r=Math.min(i.x,this._bufferService.cols-1),n=this._coreService.decPrivateModes.cursorBlink??this._optionsService.rawOptions.cursorBlink,o=this._coreService.decPrivateModes.cursorStyle??this._optionsService.rawOptions.cursorStyle,a=this._optionsService.rawOptions.cursorInactiveStyle;for(let l=e;l<=t;l++){let h=l+i.ydisp,d=this._rowElements[l],c=i.lines.get(h);if(!d||!c)break;d.replaceChildren(...this._rowFactory.createRow(c,h,h===s,o,a,r,n,this.dimensions.css.cell.width,this._widthCache,-1,-1))}}get _terminalSelector(){return`.${wi}${this._terminalClass}`}_handleLinkHover(e){this._setCellUnderline(e.x1,e.x2,e.y1,e.y2,e.cols,!0)}_handleLinkLeave(e){this._setCellUnderline(e.x1,e.x2,e.y1,e.y2,e.cols,!1)}_setCellUnderline(e,t,i,s,r,n){i<0&&(e=0),s<0&&(t=0);let o=this._bufferService.rows-1;i=Math.max(Math.min(i,o),0),s=Math.max(Math.min(s,o),0),r=Math.min(r,this._bufferService.cols);let a=this._bufferService.buffer,l=a.ybase+a.y,h=Math.min(a.x,r-1),d=this._optionsService.rawOptions.cursorBlink,c=this._optionsService.rawOptions.cursorStyle,u=this._optionsService.rawOptions.cursorInactiveStyle;for(let f=i;f<=s;++f){let _=f+a.ydisp,p=this._rowElements[f],C=a.lines.get(_);if(!p||!C)break;p.replaceChildren(...this._rowFactory.createRow(C,_,_===l,c,u,h,d,this.dimensions.css.cell.width,this._widthCache,n?f===i?e:0:-1,n?(f===s?t:r)-1:-1))}}};Zi=q([y(7,_s),y(8,ni),y(9,de),y(10,ce),y(11,tt),y(12,Oe),y(13,nt)],Zi);var Qi=class extends R{constructor(e,t,i){super(),this._optionsService=i,this.width=0,this.height=0,this._onCharSizeChange=this._register(new v),this.onCharSizeChange=this._onCharSizeChange.event;try{this._measureStrategy=this._register(new Fh(this._optionsService))}catch{this._measureStrategy=this._register(new zh(e,t,this._optionsService))}this._register(this._optionsService.onMultipleOptionChange(["fontFamily","fontSize"],()=>this.measure()))}get hasValidSize(){return this.width>0&&this.height>0}measure(){let e=this._measureStrategy.measure();(e.width!==this.width||e.height!==this.height)&&(this.width=e.width,this.height=e.height,this._onCharSizeChange.fire())}};Qi=q([y(2,de)],Qi);var cn=class extends R{constructor(){super(...arguments),this._result={width:0,height:0}}_validateAndSet(e,t){e!==void 0&&e>0&&t!==void 0&&t>0&&(this._result.width=e,this._result.height=t)}},zh=class extends cn{constructor(e,t,i){super(),this._document=e,this._parentElement=t,this._optionsService=i,this._measureElement=this._document.createElement("span"),this._measureElement.classList.add("xterm-char-measure-element"),this._measureElement.textContent="W".repeat(32),this._measureElement.setAttribute("aria-hidden","true"),this._measureElement.style.whiteSpace="pre",this._measureElement.style.fontKerning="none",this._parentElement.appendChild(this._measureElement)}measure(){return this._measureElement.style.fontFamily=this._optionsService.rawOptions.fontFamily,this._measureElement.style.fontSize=`${this._optionsService.rawOptions.fontSize}px`,this._validateAndSet(Number(this._measureElement.offsetWidth)/32,Number(this._measureElement.offsetHeight)),this._result}},Fh=class extends cn{constructor(e){super(),this._optionsService=e,this._canvas=new OffscreenCanvas(100,100),this._ctx=this._canvas.getContext("2d");let t=this._ctx.measureText("W");if(!("width"in t&&"fontBoundingBoxAscent"in t&&"fontBoundingBoxDescent"in t))throw new Error("Required font metrics not supported")}measure(){this._ctx.font=`${this._optionsService.rawOptions.fontSize}px ${this._optionsService.rawOptions.fontFamily}`;let e=this._ctx.measureText("W");return this._validateAndSet(e.width,e.fontBoundingBoxAscent+e.fontBoundingBoxDescent),this._result}},$h=class extends R{constructor(e,t,i){super(),this._textarea=e,this._window=t,this.mainDocument=i,this._isFocused=!1,this._cachedIsFocused=void 0,this._screenDprMonitor=this._register(new Kh(this._window)),this._onDprChange=this._register(new v),this.onDprChange=this._onDprChange.event,this._onWindowChange=this._register(new v),this.onWindowChange=this._onWindowChange.event,this._register(this.onWindowChange(s=>this._screenDprMonitor.setWindow(s))),this._register(oe.forward(this._screenDprMonitor.onDprChange,this._onDprChange)),this._register(B(this._textarea,"focus",()=>this._isFocused=!0)),this._register(B(this._textarea,"blur",()=>this._isFocused=!1))}get window(){return this._window}set window(e){this._window!==e&&(this._window=e,this._onWindowChange.fire(this._window))}get dpr(){return this.window.devicePixelRatio}get isFocused(){return this._cachedIsFocused===void 0&&(this._cachedIsFocused=this._isFocused&&this._textarea.ownerDocument.hasFocus(),queueMicrotask(()=>this._cachedIsFocused=void 0)),this._cachedIsFocused}},Kh=class extends R{constructor(e){super(),this._parentWindow=e,this._windowResizeListener=this._register(new rt),this._onDprChange=this._register(new v),this.onDprChange=this._onDprChange.event,this._outerListener=()=>this._setDprAndFireIfDiffers(),this._currentDevicePixelRatio=this._parentWindow.devicePixelRatio,this._updateDpr(),this._setWindowResizeListener(),this._register(W(()=>this.clearListener()))}setWindow(e){this._parentWindow=e,this._setWindowResizeListener(),this._setDprAndFireIfDiffers()}_setWindowResizeListener(){this._windowResizeListener.value=B(this._parentWindow,"resize",()=>this._setDprAndFireIfDiffers())}_setDprAndFireIfDiffers(){this._parentWindow.devicePixelRatio!==this._currentDevicePixelRatio&&this._onDprChange.fire(this._parentWindow.devicePixelRatio),this._updateDpr()}_updateDpr(){this._outerListener&&(this._resolutionMediaMatchList?.removeListener(this._outerListener),this._currentDevicePixelRatio=this._parentWindow.devicePixelRatio,this._resolutionMediaMatchList=this._parentWindow.matchMedia(`screen and (resolution: ${this._parentWindow.devicePixelRatio}dppx)`),this._resolutionMediaMatchList.addListener(this._outerListener))}clearListener(){!this._resolutionMediaMatchList||!this._outerListener||(this._resolutionMediaMatchList.removeListener(this._outerListener),this._resolutionMediaMatchList=void 0,this._outerListener=void 0)}},Uh=class extends R{constructor(){super(),this.linkProviders=[],this._register(W(()=>this.linkProviders.length=0))}registerLinkProvider(e){return this.linkProviders.push(e),{dispose:()=>{let t=this.linkProviders.indexOf(e);t!==-1&&this.linkProviders.splice(t,1)}}}};function ws(e,t,i){let s=i.getBoundingClientRect(),r=e.getComputedStyle(i),n=parseInt(r.getPropertyValue("padding-left")),o=parseInt(r.getPropertyValue("padding-top"));return[t.clientX-s.left-n,t.clientY-s.top-o]}function qh(e,t,i,s,r,n,o,a,l){if(!n)return;let h=ws(e,t,i);if(h)return h[0]=Math.ceil((h[0]+(l?o/2:0))/o),h[1]=Math.ceil(h[1]/a),h[0]=Math.min(Math.max(h[0],1),s+(l?1:0)),h[1]=Math.min(Math.max(h[1],1),r),h}var es=class{constructor(e,t){this._renderService=e,this._charSizeService=t}getCoords(e,t,i,s,r){return qh(window,e,t,i,s,this._charSizeService.hasValidSize,this._renderService.dimensions.css.cell.width,this._renderService.dimensions.css.cell.height,r)}getMouseReportCoords(e,t){let i=ws(window,e,t);if(this._charSizeService.hasValidSize)return i[0]=Math.min(Math.max(i[0],0),this._renderService.dimensions.css.canvas.width-1),i[1]=Math.min(Math.max(i[1],0),this._renderService.dimensions.css.canvas.height-1),{col:Math.floor(i[0]/this._renderService.dimensions.css.cell.width),row:Math.floor(i[1]/this._renderService.dimensions.css.cell.height),x:Math.floor(i[0]),y:Math.floor(i[1])}}};es=q([y(0,Ie),y(1,ni)],es);var Vh=class{constructor(e,t){this._renderCallback=e,this._coreBrowserService=t,this._refreshCallbacks=[]}dispose(){this._animationFrame&&(this._coreBrowserService.window.cancelAnimationFrame(this._animationFrame),this._animationFrame=void 0)}addRefreshCallback(e){return this._refreshCallbacks.push(e),this._animationFrame||(this._animationFrame=this._coreBrowserService.window.requestAnimationFrame(()=>this._innerRefresh())),this._animationFrame}refresh(e,t,i){this._rowCount=i,e=e!==void 0?e:0,t=t!==void 0?t:this._rowCount-1,this._rowStart=this._rowStart!==void 0?Math.min(this._rowStart,e):e,this._rowEnd=this._rowEnd!==void 0?Math.max(this._rowEnd,t):t,!this._animationFrame&&(this._animationFrame=this._coreBrowserService.window.requestAnimationFrame(()=>this._innerRefresh()))}_innerRefresh(){if(this._animationFrame=void 0,this._rowStart===void 0||this._rowEnd===void 0||this._rowCount===void 0){this._runRefreshCallbacks();return}let e=Math.max(this._rowStart,0),t=Math.min(this._rowEnd,this._rowCount-1);this._rowStart=void 0,this._rowEnd=void 0,this._renderCallback(e,t),this._runRefreshCallbacks()}_runRefreshCallbacks(){for(let e of this._refreshCallbacks)e(0);this._refreshCallbacks=[]}},dn={};Bn(dn,{getSafariVersion:()=>Xh,isChromeOS:()=>pn,isFirefox:()=>_n,isIpad:()=>jh,isIphone:()=>Gh,isLegacyEdge:()=>Yh,isLinux:()=>bs,isMac:()=>ti,isNode:()=>ai,isSafari:()=>un,isWindows:()=>fn});var ai=typeof process<"u"&&"title"in process,Lt=ai?"node":navigator.userAgent,Mt=ai?"node":navigator.platform,_n=Lt.includes("Firefox"),Yh=Lt.includes("Edge"),un=/^((?!chrome|android).)*safari/i.test(Lt);function Xh(){if(!un)return 0;let e=Lt.match(/Version\/(\d+)/);return e===null||e.length<2?0:parseInt(e[1])}var ti=["Macintosh","MacIntel","MacPPC","Mac68K"].includes(Mt),jh=Mt==="iPad",Gh=Mt==="iPhone",fn=["Windows","Win16","Win32","WinCE"].includes(Mt),bs=Mt.indexOf("Linux")>=0,pn=/\bCrOS\b/.test(Lt),gn=class{constructor(){this._tasks=[],this._i=0}enqueue(e){this._tasks.push(e),this._start()}flush(){for(;this._i<this._tasks.length;)this._tasks[this._i]()||this._i++;this.clear()}clear(){this._idleCallback&&(this._cancelCallback(this._idleCallback),this._idleCallback=void 0),this._i=0,this._tasks.length=0}_start(){this._idleCallback||(this._idleCallback=this._requestCallback(this._process.bind(this)))}_process(e){this._idleCallback=void 0;let t=0,i=0,s=e.timeRemaining(),r=0;for(;this._i<this._tasks.length;){if(t=performance.now(),this._tasks[this._i]()||this._i++,t=Math.max(1,performance.now()-t),i=Math.max(t,i),r=e.timeRemaining(),i*1.5>r){s-t<-20&&console.warn(`task queue exceeded allotted deadline by ${Math.abs(Math.round(s-t))}ms`),this._start();return}s=r}this.clear()}},Jh=class extends gn{_requestCallback(e){return setTimeout(()=>e(this._createDeadline(16)))}_cancelCallback(e){clearTimeout(e)}_createDeadline(e){let t=performance.now()+e;return{timeRemaining:()=>Math.max(0,t-performance.now())}}},Zh=class extends gn{_requestCallback(e){return requestIdleCallback(e)}_cancelCallback(e){cancelIdleCallback(e)}},ii=!ai&&"requestIdleCallback"in window?Zh:Jh,Qh=class{constructor(){this._queue=new ii}set(e){this._queue.clear(),this._queue.enqueue(e)}flush(){this._queue.flush()}},ts=class extends R{constructor(e,t,i,s,r,n,o,a,l){super(),this._rowCount=e,this._optionsService=i,this._charSizeService=s,this._coreService=r,this._coreBrowserService=a,this._renderer=this._register(new rt),this._pausedResizeTask=new Qh,this._observerDisposable=this._register(new rt),this._isPaused=!1,this._needsFullRefresh=!1,this._isNextRenderRedrawOnly=!0,this._needsSelectionRefresh=!1,this._canvasWidth=0,this._canvasHeight=0,this._selectionState={start:void 0,end:void 0,columnSelectMode:!1},this._onDimensionsChange=this._register(new v),this.onDimensionsChange=this._onDimensionsChange.event,this._onRenderedViewportChange=this._register(new v),this.onRenderedViewportChange=this._onRenderedViewportChange.event,this._onRender=this._register(new v),this.onRender=this._onRender.event,this._onRefreshRequest=this._register(new v),this.onRefreshRequest=this._onRefreshRequest.event,this._renderDebouncer=new Vh((h,d)=>this._renderRows(h,d),this._coreBrowserService),this._register(this._renderDebouncer),this._syncOutputHandler=new ea(this._coreBrowserService,this._coreService,()=>this._fullRefresh()),this._register(W(()=>this._syncOutputHandler.dispose())),this._register(this._coreBrowserService.onDprChange(()=>this.handleDevicePixelRatioChange())),this._register(o.onResize(()=>this._fullRefresh())),this._register(o.buffers.onBufferActivate(()=>this._renderer.value?.clear())),this._register(this._optionsService.onOptionChange(()=>this._handleOptionsChanged())),this._register(this._charSizeService.onCharSizeChange(()=>this.handleCharSizeChanged())),this._register(n.onDecorationRegistered(()=>this._fullRefresh())),this._register(n.onDecorationRemoved(()=>this._fullRefresh())),this._register(this._optionsService.onMultipleOptionChange(["customGlyphs","drawBoldTextInBrightColors","letterSpacing","lineHeight","fontFamily","fontSize","fontWeight","fontWeightBold","minimumContrastRatio","rescaleOverlappingGlyphs"],()=>{this.clear(),this.handleResize(o.cols,o.rows),this._fullRefresh()})),this._register(this._optionsService.onMultipleOptionChange(["cursorBlink","cursorStyle"],()=>this.refreshRows(o.buffer.y,o.buffer.y,!0))),this._register(l.onChangeColors(()=>this._fullRefresh())),this._registerIntersectionObserver(this._coreBrowserService.window,t),this._register(this._coreBrowserService.onWindowChange(h=>this._registerIntersectionObserver(h,t)))}get dimensions(){return this._renderer.value.dimensions}_registerIntersectionObserver(e,t){if("IntersectionObserver"in e){let i=new e.IntersectionObserver(s=>this._handleIntersectionChange(s[s.length-1]),{threshold:0});i.observe(t),this._observerDisposable.value=W(()=>i.disconnect())}}_handleIntersectionChange(e){this._isPaused=e.isIntersecting===void 0?e.intersectionRatio===0:!e.isIntersecting,!this._isPaused&&!this._charSizeService.hasValidSize&&this._charSizeService.measure(),!this._isPaused&&this._needsFullRefresh&&(this._pausedResizeTask.flush(),this.refreshRows(0,this._rowCount-1),this._needsFullRefresh=!1)}refreshRows(e,t,i=!1){if(this._isPaused){this._needsFullRefresh=!0;return}if(this._coreService.decPrivateModes.synchronizedOutput){this._syncOutputHandler.bufferRows(e,t);return}let s=this._syncOutputHandler.flush();s&&(e=Math.min(e,s.start),t=Math.max(t,s.end)),i||(this._isNextRenderRedrawOnly=!1),this._renderDebouncer.refresh(e,t,this._rowCount)}_renderRows(e,t){if(this._renderer.value){if(this._coreService.decPrivateModes.synchronizedOutput){this._syncOutputHandler.bufferRows(e,t);return}e=Math.min(e,this._rowCount-1),t=Math.min(t,this._rowCount-1),this._renderer.value.renderRows(e,t),this._needsSelectionRefresh&&(this._renderer.value.handleSelectionChanged(this._selectionState.start,this._selectionState.end,this._selectionState.columnSelectMode),this._needsSelectionRefresh=!1),this._isNextRenderRedrawOnly||this._onRenderedViewportChange.fire({start:e,end:t}),this._onRender.fire({start:e,end:t}),this._isNextRenderRedrawOnly=!0}}resize(e,t){this._rowCount=t,this._fireOnCanvasResize()}_handleOptionsChanged(){this._renderer.value&&(this.refreshRows(0,this._rowCount-1),this._fireOnCanvasResize())}_fireOnCanvasResize(){this._renderer.value&&(this._renderer.value.dimensions.css.canvas.width===this._canvasWidth&&this._renderer.value.dimensions.css.canvas.height===this._canvasHeight||this._onDimensionsChange.fire(this._renderer.value.dimensions))}hasRenderer(){return!!this._renderer.value}setRenderer(e){this._renderer.value=e,this._renderer.value&&(this._renderer.value.onRequestRedraw(t=>this.refreshRows(t.start,t.end,!0)),this._needsSelectionRefresh=!0,this._fullRefresh())}addRefreshCallback(e){return this._renderDebouncer.addRefreshCallback(e)}_fullRefresh(){this._isPaused?this._needsFullRefresh=!0:this.refreshRows(0,this._rowCount-1)}clearTextureAtlas(){this._renderer.value&&(this._renderer.value.clearTextureAtlas?.(),this._fullRefresh())}handleDevicePixelRatioChange(){this._charSizeService.measure(),this._renderer.value&&(this._renderer.value.handleDevicePixelRatioChange(),this.refreshRows(0,this._rowCount-1))}handleResize(e,t){this._renderer.value&&(this._isPaused?this._pausedResizeTask.set(()=>this._renderer.value?.handleResize(e,t)):this._renderer.value.handleResize(e,t),this._fullRefresh())}handleCharSizeChanged(){this._renderer.value?.handleCharSizeChanged()}handleBlur(){this._renderer.value?.handleBlur()}handleFocus(){this._renderer.value?.handleFocus()}handleSelectionChanged(e,t,i){this._selectionState.start=e,this._selectionState.end=t,this._selectionState.columnSelectMode=i,this._renderer.value?.handleSelectionChanged(e,t,i)}handleCursorMove(){this._renderer.value?.handleCursorMove()}clear(){this._renderer.value?.clear()}};ts=q([y(2,de),y(3,ni),y(4,tt),y(5,Rt),y(6,ce),y(7,Oe),y(8,nt)],ts);var ea=class{constructor(e,t,i){this._coreBrowserService=e,this._coreService=t,this._onTimeout=i,this._start=0,this._end=0,this._isBuffering=!1}bufferRows(e,t){this._isBuffering?(this._start=Math.min(this._start,e),this._end=Math.max(this._end,t)):(this._start=e,this._end=t,this._isBuffering=!0),this._timeout===void 0&&(this._timeout=this._coreBrowserService.window.setTimeout(()=>{this._timeout=void 0,this._coreService.decPrivateModes.synchronizedOutput=!1,this._onTimeout()},1e3))}flush(){if(this._timeout!==void 0&&(this._coreBrowserService.window.clearTimeout(this._timeout),this._timeout=void 0),!this._isBuffering)return;let e={start:this._start,end:this._end};return this._isBuffering=!1,e}dispose(){this._timeout!==void 0&&(this._coreBrowserService.window.clearTimeout(this._timeout),this._timeout=void 0)}};function ta(e,t,i,s){let r=i.buffer.x,n=i.buffer.y;if(!i.buffer.hasScrollback)return ra(r,n,e,t,i,s)+li(n,t,i,s)+na(r,n,e,t,i,s);let o;if(n===t)return o=r>e?"D":"C",Et(Math.abs(r-e),xt(o,s));o=n>t?"D":"C";let a=Math.abs(n-t),l=sa(n>t?e:r,i)+(a-1)*i.cols+1+ia(n>t?r:e,i);return Et(l,xt(o,s))}function ia(e,t){return e-1}function sa(e,t){return t.cols-e}function ra(e,t,i,s,r,n){return li(t,s,r,n).length===0?"":Et(mn(e,t,e,t-et(t,r),!1,r).length,xt("D",n))}function li(e,t,i,s){let r=e-et(e,i),n=t-et(t,i),o=Math.abs(r-n)-oa(e,t,i);return Et(o,xt(vn(e,t),s))}function na(e,t,i,s,r,n){let o;li(t,s,r,n).length>0?o=s-et(s,r):o=t;let a=s,l=ha(e,t,i,s,r,n);return Et(mn(e,o,i,a,l==="C",r).length,xt(l,n))}function oa(e,t,i){let s=0,r=e-et(e,i),n=t-et(t,i);for(let o=0;o<Math.abs(r-n);o++){let a=vn(e,t)==="A"?-1:1;i.buffer.lines.get(r+a*o)?.isWrapped&&s++}return s}function et(e,t){let i=0,s=t.buffer.lines.get(e),r=s?.isWrapped;for(;r&&e>=0&&e<t.rows;)i++,s=t.buffer.lines.get(--e),r=s?.isWrapped;return i}function ha(e,t,i,s,r,n){let o;return li(i,s,r,n).length>0?o=s-et(s,r):o=t,e<i&&o<=s||e>=i&&o<s?"C":"D"}function vn(e,t){return e>t?"A":"B"}function mn(e,t,i,s,r,n){let o=e,a=t,l="";for(;(o!==i||a!==s)&&a>=0&&a<n.buffer.lines.length;)o+=r?1:-1,r&&o>n.cols-1?(l+=n.buffer.translateBufferLineToString(a,!1,e,o),o=0,e=0,a++):!r&&o<0&&(l+=n.buffer.translateBufferLineToString(a,!1,0,e+1),o=n.cols-1,e=o,a--);return l+n.buffer.translateBufferLineToString(a,!1,e,o)}function xt(e,t){let i=t?"O":"[";return g.ESC+i+e}function Et(e,t){e=Math.floor(e);let i="";for(let s=0;s<e;s++)i+=t;return i}var aa=class{constructor(e){this._bufferService=e,this.isSelectAllActive=!1,this.selectionStartLength=0}clearSelection(){this.selectionStart=void 0,this.selectionEnd=void 0,this.isSelectAllActive=!1,this.selectionStartLength=0}get finalSelectionStart(){return this.isSelectAllActive?[0,0]:!this.selectionEnd||!this.selectionStart?this.selectionStart:this.areSelectionValuesReversed()?this.selectionEnd:this.selectionStart}get finalSelectionEnd(){if(this.isSelectAllActive)return[this._bufferService.cols,this._bufferService.buffer.ybase+this._bufferService.rows-1];if(this.selectionStart){if(!this.selectionEnd||this.areSelectionValuesReversed()){let e=this.selectionStart[0]+this.selectionStartLength;return e>this._bufferService.cols?e%this._bufferService.cols===0?[this._bufferService.cols,this.selectionStart[1]+Math.floor(e/this._bufferService.cols)-1]:[e%this._bufferService.cols,this.selectionStart[1]+Math.floor(e/this._bufferService.cols)]:[e,this.selectionStart[1]]}if(this.selectionStartLength&&this.selectionEnd[1]===this.selectionStart[1]){let e=this.selectionStart[0]+this.selectionStartLength;return e>this._bufferService.cols?[e%this._bufferService.cols,this.selectionStart[1]+Math.floor(e/this._bufferService.cols)]:[Math.max(e,this.selectionEnd[0]),this.selectionEnd[1]]}return this.selectionEnd}}areSelectionValuesReversed(){let e=this.selectionStart,t=this.selectionEnd;return!e||!t?!1:e[1]>t[1]||e[1]===t[1]&&e[0]>t[0]}handleTrim(e){return this.selectionStart&&(this.selectionStart[1]-=e),this.selectionEnd&&(this.selectionEnd[1]-=e),this.selectionEnd&&this.selectionEnd[1]<0?(this.clearSelection(),!0):(this.selectionStart&&this.selectionStart[1]<0&&(this.selectionStart[1]=0),!1)}};function Qs(e,t){if(e.start.y>e.end.y)throw new Error(`Buffer range end (${e.end.x}, ${e.end.y}) cannot be before start (${e.start.x}, ${e.start.y})`);return t*(e.end.y-e.start.y)+(e.end.x-e.start.x+1)}var bi=50,la=15,ca=50,da=500,_a="\xA0",ua=new RegExp(_a,"g"),is=class extends R{constructor(e,t,i,s,r,n,o,a,l){super(),this._element=e,this._screenElement=t,this._linkifier=i,this._bufferService=s,this._coreService=r,this._mouseService=n,this._optionsService=o,this._renderService=a,this._coreBrowserService=l,this._dragScrollAmount=0,this._enabled=!0,this._workCell=new we,this._mouseDownTimeStamp=0,this._oldHasSelection=!1,this._oldSelectionStart=void 0,this._oldSelectionEnd=void 0,this._onLinuxMouseSelection=this._register(new v),this.onLinuxMouseSelection=this._onLinuxMouseSelection.event,this._onRedrawRequest=this._register(new v),this.onRequestRedraw=this._onRedrawRequest.event,this._onSelectionChange=this._register(new v),this.onSelectionChange=this._onSelectionChange.event,this._onRequestScrollLines=this._register(new v),this.onRequestScrollLines=this._onRequestScrollLines.event,this._mouseMoveListener=h=>this._handleMouseMove(h),this._mouseUpListener=h=>this._handleMouseUp(h),this._coreService.onUserInput(()=>{this.hasSelection&&this.clearSelection()}),this._trimListener=this._bufferService.buffer.lines.onTrim(h=>this._handleTrim(h)),this._register(this._bufferService.buffers.onBufferActivate(h=>this._handleBufferActivate(h))),this.enable(),this._model=new aa(this._bufferService),this._activeSelectionMode=0,this._register(W(()=>{this._removeMouseDownListeners()})),this._register(this._bufferService.onResize(h=>{h.rowsChanged&&this.clearSelection()}))}reset(){this.clearSelection()}disable(){this.clearSelection(),this._enabled=!1}enable(){this._enabled=!0}get selectionStart(){return this._model.finalSelectionStart}get selectionEnd(){return this._model.finalSelectionEnd}get hasSelection(){let e=this._model.finalSelectionStart,t=this._model.finalSelectionEnd;return!e||!t?!1:e[0]!==t[0]||e[1]!==t[1]}get selectionText(){let e=this._model.finalSelectionStart,t=this._model.finalSelectionEnd;if(!e||!t)return"";let i=this._bufferService.buffer,s=[];if(this._activeSelectionMode===3){if(e[0]===t[0])return"";let r=e[0]<t[0]?e[0]:t[0],n=e[0]<t[0]?t[0]:e[0];for(let o=e[1];o<=t[1];o++){let a=i.translateBufferLineToString(o,!0,r,n);s.push(a)}}else{let r=e[1]===t[1]?t[0]:void 0;s.push(i.translateBufferLineToString(e[1],!0,e[0],r));for(let n=e[1]+1;n<=t[1]-1;n++){let o=i.lines.get(n),a=i.translateBufferLineToString(n,!0);o?.isWrapped?s[s.length-1]+=a:s.push(a)}if(e[1]!==t[1]){let n=i.lines.get(t[1]),o=i.translateBufferLineToString(t[1],!0,0,t[0]);n&&n.isWrapped?s[s.length-1]+=o:s.push(o)}}return s.map(r=>r.replace(ua," ")).join(fn?`\r
`:`
`)}clearSelection(){this._model.clearSelection(),this._removeMouseDownListeners(),this.refresh(),this._onSelectionChange.fire()}refresh(e){this._refreshAnimationFrame||(this._refreshAnimationFrame=this._coreBrowserService.window.requestAnimationFrame(()=>this._refresh())),bs&&e&&this.selectionText.length&&this._onLinuxMouseSelection.fire(this.selectionText)}_refresh(){this._refreshAnimationFrame=void 0,this._onRedrawRequest.fire({start:this._model.finalSelectionStart,end:this._model.finalSelectionEnd,columnSelectMode:this._activeSelectionMode===3})}_isClickInSelection(e){let t=this._getMouseBufferCoords(e),i=this._model.finalSelectionStart,s=this._model.finalSelectionEnd;return!i||!s||!t?!1:this._areCoordsInSelection(t,i,s)}isCellInSelection(e,t){let i=this._model.finalSelectionStart,s=this._model.finalSelectionEnd;return!i||!s?!1:this._areCoordsInSelection([e,t],i,s)}_areCoordsInSelection(e,t,i){return e[1]>t[1]&&e[1]<i[1]||t[1]===i[1]&&e[1]===t[1]&&e[0]>=t[0]&&e[0]<i[0]||t[1]<i[1]&&e[1]===i[1]&&e[0]<i[0]||t[1]<i[1]&&e[1]===t[1]&&e[0]>=t[0]}_selectWordAtCursor(e,t){let i=this._linkifier.currentLink?.link?.range;if(i)return this._model.selectionStart=[i.start.x-1,i.start.y-1],this._model.selectionStartLength=Qs(i,this._bufferService.cols),this._model.selectionEnd=void 0,!0;let s=this._getMouseBufferCoords(e);return s?(this._selectWordAt(s,t),this._model.selectionEnd=void 0,!0):!1}selectAll(){this._model.isSelectAllActive=!0,this.refresh(),this._onSelectionChange.fire()}selectLines(e,t){this._model.clearSelection(),e=Math.max(e,0),t=Math.min(t,this._bufferService.buffer.lines.length-1),this._model.selectionStart=[0,e],this._model.selectionEnd=[this._bufferService.cols,t],this.refresh(),this._onSelectionChange.fire()}_handleTrim(e){this._model.handleTrim(e)&&this.refresh()}_getMouseBufferCoords(e){let t=this._mouseService.getCoords(e,this._screenElement,this._bufferService.cols,this._bufferService.rows,!0);if(t)return t[0]--,t[1]--,t[1]+=this._bufferService.buffer.ydisp,t}_getMouseEventScrollAmount(e){let t=ws(this._coreBrowserService.window,e,this._screenElement)[1],i=this._renderService.dimensions.css.canvas.height;return t>=0&&t<=i?0:(t>i&&(t-=i),t=Math.min(Math.max(t,-bi),bi),t/=bi,t/Math.abs(t)+Math.round(t*(la-1)))}shouldForceSelection(e){return ti?e.altKey&&this._optionsService.rawOptions.macOptionClickForcesSelection:e.shiftKey}handleMouseDown(e){if(this._mouseDownTimeStamp=e.timeStamp,!(e.button===2&&this.hasSelection)&&e.button===0){if(!this._enabled){if(!this.shouldForceSelection(e))return;e.stopPropagation()}e.preventDefault(),this._dragScrollAmount=0,this._enabled&&e.shiftKey?this._handleIncrementalClick(e):e.detail===1?this._handleSingleClick(e):e.detail===2?this._handleDoubleClick(e):e.detail===3&&this._handleTripleClick(e),this._addMouseDownListeners(),this.refresh(!0)}}_addMouseDownListeners(){this._screenElement.ownerDocument&&(this._screenElement.ownerDocument.addEventListener("mousemove",this._mouseMoveListener),this._screenElement.ownerDocument.addEventListener("mouseup",this._mouseUpListener)),this._dragScrollIntervalTimer=this._coreBrowserService.window.setInterval(()=>this._dragScroll(),ca)}_removeMouseDownListeners(){this._screenElement.ownerDocument&&(this._screenElement.ownerDocument.removeEventListener("mousemove",this._mouseMoveListener),this._screenElement.ownerDocument.removeEventListener("mouseup",this._mouseUpListener)),this._coreBrowserService.window.clearInterval(this._dragScrollIntervalTimer),this._dragScrollIntervalTimer=void 0}_handleIncrementalClick(e){this._model.selectionStart&&(this._model.selectionEnd=this._getMouseBufferCoords(e))}_handleSingleClick(e){if(this._model.selectionStartLength=0,this._model.isSelectAllActive=!1,this._activeSelectionMode=this.shouldColumnSelect(e)?3:0,this._model.selectionStart=this._getMouseBufferCoords(e),!this._model.selectionStart)return;this._model.selectionEnd=void 0;let t=this._bufferService.buffer.lines.get(this._model.selectionStart[1]);t&&t.length!==this._model.selectionStart[0]&&t.hasWidth(this._model.selectionStart[0])===0&&this._model.selectionStart[0]++}_handleDoubleClick(e){this._selectWordAtCursor(e,!0)&&(this._activeSelectionMode=1)}_handleTripleClick(e){let t=this._getMouseBufferCoords(e);t&&(this._activeSelectionMode=2,this._selectLineAt(t[1]))}shouldColumnSelect(e){return e.altKey&&!(ti&&this._optionsService.rawOptions.macOptionClickForcesSelection)}_handleMouseMove(e){if(e.stopImmediatePropagation(),!this._model.selectionStart)return;let t=this._model.selectionEnd?[this._model.selectionEnd[0],this._model.selectionEnd[1]]:null;if(this._model.selectionEnd=this._getMouseBufferCoords(e),!this._model.selectionEnd){this.refresh(!0);return}this._activeSelectionMode===2?this._model.selectionEnd[1]<this._model.selectionStart[1]?this._model.selectionEnd[0]=0:this._model.selectionEnd[0]=this._bufferService.cols:this._activeSelectionMode===1&&this._selectToWordAt(this._model.selectionEnd),this._dragScrollAmount=this._getMouseEventScrollAmount(e),this._activeSelectionMode!==3&&(this._dragScrollAmount>0?this._model.selectionEnd[0]=this._bufferService.cols:this._dragScrollAmount<0&&(this._model.selectionEnd[0]=0));let i=this._bufferService.buffer;if(this._model.selectionEnd[1]<i.lines.length){let s=i.lines.get(this._model.selectionEnd[1]);s&&s.hasWidth(this._model.selectionEnd[0])===0&&this._model.selectionEnd[0]<this._bufferService.cols&&this._model.selectionEnd[0]++}(!t||t[0]!==this._model.selectionEnd[0]||t[1]!==this._model.selectionEnd[1])&&this.refresh(!0)}_dragScroll(){if(!(!this._model.selectionEnd||!this._model.selectionStart)&&this._dragScrollAmount){this._onRequestScrollLines.fire({amount:this._dragScrollAmount,suppressScrollEvent:!1});let e=this._bufferService.buffer;this._dragScrollAmount>0?(this._activeSelectionMode!==3&&(this._model.selectionEnd[0]=this._bufferService.cols),this._model.selectionEnd[1]=Math.min(e.ydisp+this._bufferService.rows,e.lines.length-1)):(this._activeSelectionMode!==3&&(this._model.selectionEnd[0]=0),this._model.selectionEnd[1]=e.ydisp),this.refresh()}}_handleMouseUp(e){let t=e.timeStamp-this._mouseDownTimeStamp;if(this._removeMouseDownListeners(),this.selectionText.length<=1&&t<da&&e.altKey&&this._optionsService.rawOptions.altClickMovesCursor){if(this._bufferService.buffer.ybase===this._bufferService.buffer.ydisp){let i=this._mouseService.getCoords(e,this._element,this._bufferService.cols,this._bufferService.rows,!1);if(i&&i[0]!==void 0&&i[1]!==void 0){let s=ta(i[0]-1,i[1]-1,this._bufferService,this._coreService.decPrivateModes.applicationCursorKeys);this._coreService.triggerDataEvent(s,!0)}}}else this._fireEventIfSelectionChanged()}_fireEventIfSelectionChanged(){let e=this._model.finalSelectionStart,t=this._model.finalSelectionEnd,i=!!e&&!!t&&(e[0]!==t[0]||e[1]!==t[1]);if(!i){this._oldHasSelection&&this._fireOnSelectionChange(e,t,i);return}!e||!t||(!this._oldSelectionStart||!this._oldSelectionEnd||e[0]!==this._oldSelectionStart[0]||e[1]!==this._oldSelectionStart[1]||t[0]!==this._oldSelectionEnd[0]||t[1]!==this._oldSelectionEnd[1])&&this._fireOnSelectionChange(e,t,i)}_fireOnSelectionChange(e,t,i){this._oldSelectionStart=e,this._oldSelectionEnd=t,this._oldHasSelection=i,this._onSelectionChange.fire()}_handleBufferActivate(e){this.clearSelection(),this._trimListener.dispose(),this._trimListener=e.activeBuffer.lines.onTrim(t=>this._handleTrim(t))}_convertViewportColToCharacterIndex(e,t){let i=t;for(let s=0;t>=s;s++){let r=e.loadCell(s,this._workCell).getChars().length;this._workCell.getWidth()===0?i--:r>1&&t!==s&&(i+=r-1)}return i}setSelection(e,t,i){this._model.clearSelection(),this._removeMouseDownListeners(),this._model.selectionStart=[e,t],this._model.selectionStartLength=i,this.refresh(),this._fireEventIfSelectionChanged()}rightClickSelect(e){this._isClickInSelection(e)||(this._selectWordAtCursor(e,!1)&&this.refresh(!0),this._fireEventIfSelectionChanged())}_getWordAt(e,t,i=!0,s=!0){if(e[0]>=this._bufferService.cols)return;let r=this._bufferService.buffer,n=r.lines.get(e[1]);if(!n)return;let o=r.translateBufferLineToString(e[1],!1),a=this._convertViewportColToCharacterIndex(n,e[0]),l=a,h=e[0]-a,d=0,c=0,u=0,f=0;if(o.charAt(a)===" "){for(;a>0&&o.charAt(a-1)===" ";)a--;for(;l<o.length&&o.charAt(l+1)===" ";)l++}else{let C=e[0],D=e[0];n.getWidth(C)===0&&(d++,C--),n.getWidth(D)===2&&(c++,D++);let I=n.getString(D).length;for(I>1&&(f+=I-1,l+=I-1);C>0&&a>0&&!this._isCharWordSeparator(n.loadCell(C-1,this._workCell));){n.loadCell(C-1,this._workCell);let M=this._workCell.getChars().length;this._workCell.getWidth()===0?(d++,C--):M>1&&(u+=M-1,a-=M-1),a--,C--}for(;D<n.length&&l+1<o.length&&!this._isCharWordSeparator(n.loadCell(D+1,this._workCell));){n.loadCell(D+1,this._workCell);let M=this._workCell.getChars().length;this._workCell.getWidth()===2?(c++,D++):M>1&&(f+=M-1,l+=M-1),l++,D++}}l++;let _=a+h-d+u,p=Math.min(this._bufferService.cols,l-a+d+c-u-f);if(!(!t&&o.slice(a,l).trim()==="")){if(i&&_===0&&n.getCodePoint(0)!==32){let C=r.lines.get(e[1]-1);if(C&&n.isWrapped&&C.getCodePoint(this._bufferService.cols-1)!==32){let D=this._getWordAt([this._bufferService.cols-1,e[1]-1],!1,!0,!1);if(D){let I=this._bufferService.cols-D.start;_-=I,p+=I}}}if(s&&_+p===this._bufferService.cols&&n.getCodePoint(this._bufferService.cols-1)!==32){let C=r.lines.get(e[1]+1);if(C?.isWrapped&&C.getCodePoint(0)!==32){let D=this._getWordAt([0,e[1]+1],!1,!1,!0);D&&(p+=D.length)}}return{start:_,length:p}}}_selectWordAt(e,t){let i=this._getWordAt(e,t);if(i){for(;i.start<0;)i.start+=this._bufferService.cols,e[1]--;this._model.selectionStart=[i.start,e[1]],this._model.selectionStartLength=i.length}}_selectToWordAt(e){let t=this._getWordAt(e,!0);if(t){let i=e[1];for(;t.start<0;)t.start+=this._bufferService.cols,i--;if(!this._model.areSelectionValuesReversed())for(;t.start+t.length>this._bufferService.cols;)t.length-=this._bufferService.cols,i++;this._model.selectionEnd=[this._model.areSelectionValuesReversed()?t.start:t.start+t.length,i]}}_isCharWordSeparator(e){return e.getWidth()===0?!1:this._optionsService.rawOptions.wordSeparator.indexOf(e.getChars())>=0}_selectLineAt(e){let t=this._bufferService.buffer.getWrappedRangeForLine(e),i={start:{x:0,y:t.first},end:{x:this._bufferService.cols-1,y:t.last}};this._model.selectionStart=[0,t.first],this._model.selectionEnd=void 0,this._model.selectionStartLength=Qs(i,this._bufferService.cols)}};is=q([y(3,ce),y(4,tt),y(5,us),y(6,de),y(7,Ie),y(8,Oe)],is);var er=class{constructor(){this._data={}}set(e,t,i){this._data[e]||(this._data[e]={}),this._data[e][t]=i}get(e,t){return this._data[e]?this._data[e][t]:void 0}clear(){this._data={}}},tr=class{constructor(){this._color=new er,this._css=new er}setCss(e,t,i){this._css.set(e,t,i)}getCss(e,t){return this._css.get(e,t)}setColor(e,t,i){this._color.set(e,t,i)}getColor(e,t){return this._color.get(e,t)}clear(){this._color.clear(),this._css.clear()}},j=Object.freeze((()=>{let e=[K.toColor("#2e3436"),K.toColor("#cc0000"),K.toColor("#4e9a06"),K.toColor("#c4a000"),K.toColor("#3465a4"),K.toColor("#75507b"),K.toColor("#06989a"),K.toColor("#d3d7cf"),K.toColor("#555753"),K.toColor("#ef2929"),K.toColor("#8ae234"),K.toColor("#fce94f"),K.toColor("#729fcf"),K.toColor("#ad7fa8"),K.toColor("#34e2e2"),K.toColor("#eeeeec")],t=[0,95,135,175,215,255];for(let i=0;i<216;i++){let s=t[i/36%6|0],r=t[i/6%6|0],n=t[i%6];e.push({css:X.toCss(s,r,n),rgba:X.toRgba(s,r,n)})}for(let i=0;i<24;i++){let s=8+i*10;e.push({css:X.toCss(s,s,s),rgba:X.toRgba(s,s,s)})}return e})()),je=K.toColor("#ffffff"),mt=K.toColor("#000000"),ir=K.toColor("#ffffff"),sr=mt,_t={css:"rgba(255, 255, 255, 0.3)",rgba:4294967117},fa=je,ss=class extends R{constructor(e){super(),this._optionsService=e,this._contrastCache=new tr,this._halfContrastCache=new tr,this._onChangeColors=this._register(new v),this.onChangeColors=this._onChangeColors.event,this._colors={foreground:je,background:mt,cursor:ir,cursorAccent:sr,selectionForeground:void 0,selectionBackgroundTransparent:_t,selectionBackgroundOpaque:H.blend(mt,_t),selectionInactiveBackgroundTransparent:_t,selectionInactiveBackgroundOpaque:H.blend(mt,_t),scrollbarSliderBackground:H.opacity(je,.2),scrollbarSliderHoverBackground:H.opacity(je,.4),scrollbarSliderActiveBackground:H.opacity(je,.5),overviewRulerBorder:je,ansi:j.slice(),contrastCache:this._contrastCache,halfContrastCache:this._halfContrastCache},this._updateRestoreColors(),this._setTheme(this._optionsService.rawOptions.theme),this._register(this._optionsService.onSpecificOptionChange("minimumContrastRatio",()=>this._contrastCache.clear())),this._register(this._optionsService.onSpecificOptionChange("theme",()=>this._setTheme(this._optionsService.rawOptions.theme)))}get colors(){return this._colors}_setTheme(e={}){let t=this._colors;if(t.foreground=N(e.foreground,je),t.background=N(e.background,mt),t.cursor=H.blend(t.background,N(e.cursor,ir)),t.cursorAccent=H.blend(t.background,N(e.cursorAccent,sr)),t.selectionBackgroundTransparent=N(e.selectionBackground,_t),t.selectionBackgroundOpaque=H.blend(t.background,t.selectionBackgroundTransparent),t.selectionInactiveBackgroundTransparent=N(e.selectionInactiveBackground,t.selectionBackgroundTransparent),t.selectionInactiveBackgroundOpaque=H.blend(t.background,t.selectionInactiveBackgroundTransparent),t.selectionForeground=e.selectionForeground?N(e.selectionForeground,Gs):void 0,t.selectionForeground===Gs&&(t.selectionForeground=void 0),H.isOpaque(t.selectionBackgroundTransparent)&&(t.selectionBackgroundTransparent=H.opacity(t.selectionBackgroundTransparent,.3)),H.isOpaque(t.selectionInactiveBackgroundTransparent)&&(t.selectionInactiveBackgroundTransparent=H.opacity(t.selectionInactiveBackgroundTransparent,.3)),t.scrollbarSliderBackground=N(e.scrollbarSliderBackground,H.opacity(t.foreground,.2)),t.scrollbarSliderHoverBackground=N(e.scrollbarSliderHoverBackground,H.opacity(t.foreground,.4)),t.scrollbarSliderActiveBackground=N(e.scrollbarSliderActiveBackground,H.opacity(t.foreground,.5)),t.overviewRulerBorder=N(e.overviewRulerBorder,fa),t.ansi=j.slice(),t.ansi[0]=N(e.black,j[0]),t.ansi[1]=N(e.red,j[1]),t.ansi[2]=N(e.green,j[2]),t.ansi[3]=N(e.yellow,j[3]),t.ansi[4]=N(e.blue,j[4]),t.ansi[5]=N(e.magenta,j[5]),t.ansi[6]=N(e.cyan,j[6]),t.ansi[7]=N(e.white,j[7]),t.ansi[8]=N(e.brightBlack,j[8]),t.ansi[9]=N(e.brightRed,j[9]),t.ansi[10]=N(e.brightGreen,j[10]),t.ansi[11]=N(e.brightYellow,j[11]),t.ansi[12]=N(e.brightBlue,j[12]),t.ansi[13]=N(e.brightMagenta,j[13]),t.ansi[14]=N(e.brightCyan,j[14]),t.ansi[15]=N(e.brightWhite,j[15]),e.extendedAnsi){let i=Math.min(t.ansi.length-16,e.extendedAnsi.length);for(let s=0;s<i;s++)t.ansi[s+16]=N(e.extendedAnsi[s],j[s+16])}this._contrastCache.clear(),this._halfContrastCache.clear(),this._updateRestoreColors(),this._onChangeColors.fire(this.colors)}restoreColor(e){this._restoreColor(e),this._onChangeColors.fire(this.colors)}_restoreColor(e){if(e===void 0){for(let t=0;t<this._restoreColors.ansi.length;++t)this._colors.ansi[t]=this._restoreColors.ansi[t];return}switch(e){case 256:this._colors.foreground=this._restoreColors.foreground;break;case 257:this._colors.background=this._restoreColors.background;break;case 258:this._colors.cursor=this._restoreColors.cursor;break;default:this._colors.ansi[e]=this._restoreColors.ansi[e]}}modifyColors(e){e(this._colors),this._onChangeColors.fire(this.colors)}_updateRestoreColors(){this._restoreColors={foreground:this._colors.foreground,background:this._colors.background,cursor:this._colors.cursor,ansi:this._colors.ansi.slice()}}};ss=q([y(0,de)],ss);function N(e,t){if(e!==void 0)try{return K.toColor(e)}catch{}return t}var pa=class{constructor(...e){this._entries=new Map;for(let[t,i]of e)this.set(t,i)}set(e,t){let i=this._entries.get(e);return this._entries.set(e,t),i}forEach(e){for(let[t,i]of this._entries.entries())e(t,i)}has(e){return this._entries.has(e)}get(e){return this._entries.get(e)}},ga=class{constructor(){this._services=new pa,this._services.set(_s,this)}setService(e,t){this._services.set(e,t)}getService(e){return this._services.get(e)}createInstance(e,...t){let i=On(e).sort((n,o)=>n.index-o.index),s=[];for(let n of i){let o=this._services.get(n.id);if(!o)throw new Error(`[createInstance] ${e.name} depends on UNKNOWN service ${n.id._id}.`);s.push(o)}let r=i.length>0?i[0].index:t.length;if(t.length!==r)throw new Error(`[createInstance] First service dependency of ${e.name} at position ${r+1} conflicts with ${t.length} static arguments`);return new e(...t,...s)}},va={trace:0,debug:1,info:2,warn:3,error:4,off:5},ma="xterm.js: ",rs=class extends R{constructor(e){super(),this._optionsService=e,this._logLevel=5,this._updateLogLevel(),this._register(this._optionsService.onSpecificOptionChange("logLevel",()=>this._updateLogLevel())),Sa=this}get logLevel(){return this._logLevel}_updateLogLevel(){this._logLevel=va[this._optionsService.rawOptions.logLevel]}_evalLazyOptionalParams(e){for(let t=0;t<e.length;t++)typeof e[t]=="function"&&(e[t]=e[t]())}_log(e,t,i){this._evalLazyOptionalParams(i),e.call(console,(this._optionsService.options.logger?"":ma)+t,...i)}trace(e,...t){this._logLevel<=0&&this._log(this._optionsService.options.logger?.trace.bind(this._optionsService.options.logger)??console.log,e,t)}debug(e,...t){this._logLevel<=1&&this._log(this._optionsService.options.logger?.debug.bind(this._optionsService.options.logger)??console.log,e,t)}info(e,...t){this._logLevel<=2&&this._log(this._optionsService.options.logger?.info.bind(this._optionsService.options.logger)??console.info,e,t)}warn(e,...t){this._logLevel<=3&&this._log(this._optionsService.options.logger?.warn.bind(this._optionsService.options.logger)??console.warn,e,t)}error(e,...t){this._logLevel<=4&&this._log(this._optionsService.options.logger?.error.bind(this._optionsService.options.logger)??console.error,e,t)}};rs=q([y(0,de)],rs);var Sa,rr=class extends R{constructor(e){super(),this._maxLength=e,this.onDeleteEmitter=this._register(new v),this.onDelete=this.onDeleteEmitter.event,this.onInsertEmitter=this._register(new v),this.onInsert=this.onInsertEmitter.event,this.onTrimEmitter=this._register(new v),this.onTrim=this.onTrimEmitter.event,this._array=new Array(this._maxLength),this._startIndex=0,this._length=0}get maxLength(){return this._maxLength}set maxLength(e){if(this._maxLength===e)return;let t=new Array(e);for(let i=0;i<Math.min(e,this.length);i++)t[i]=this._array[this._getCyclicIndex(i)];this._array=t,this._maxLength=e,this._startIndex=0}get length(){return this._length}set length(e){if(e>this._length)for(let t=this._length;t<e;t++)this._array[t]=void 0;this._length=e}get(e){return this._array[this._getCyclicIndex(e)]}set(e,t){this._array[this._getCyclicIndex(e)]=t}push(e){this._array[this._getCyclicIndex(this._length)]=e,this._length===this._maxLength?(this._startIndex=++this._startIndex%this._maxLength,this.onTrimEmitter.fire(1)):this._length++}recycle(){if(this._length!==this._maxLength)throw new Error("Can only recycle when the buffer is full");return this._startIndex=++this._startIndex%this._maxLength,this.onTrimEmitter.fire(1),this._array[this._getCyclicIndex(this._length-1)]}get isFull(){return this._length===this._maxLength}pop(){return this._array[this._getCyclicIndex(this._length---1)]}splice(e,t,...i){if(t){for(let s=e;s<this._length-t;s++)this._array[this._getCyclicIndex(s)]=this._array[this._getCyclicIndex(s+t)];this._length-=t,this.onDeleteEmitter.fire({index:e,amount:t})}for(let s=this._length-1;s>=e;s--)this._array[this._getCyclicIndex(s+i.length)]=this._array[this._getCyclicIndex(s)];for(let s=0;s<i.length;s++)this._array[this._getCyclicIndex(e+s)]=i[s];if(i.length&&this.onInsertEmitter.fire({index:e,amount:i.length}),this._length+i.length>this._maxLength){let s=this._length+i.length-this._maxLength;this._startIndex+=s,this._length=this._maxLength,this.onTrimEmitter.fire(s)}else this._length+=i.length}trimStart(e){e>this._length&&(e=this._length),this._startIndex+=e,this._length-=e,this.onTrimEmitter.fire(e)}shiftElements(e,t,i){if(!(t<=0)){if(e<0||e>=this._length)throw new Error("start argument out of range");if(e+i<0)throw new Error("Cannot shift elements in list beyond index 0");if(i>0){for(let r=t-1;r>=0;r--)this.set(e+r+i,this.get(e+r));let s=e+t+i-this._length;if(s>0)for(this._length+=s;this._length>this._maxLength;)this._length--,this._startIndex++,this.onTrimEmitter.fire(1)}else for(let s=0;s<t;s++)this.set(e+s+i,this.get(e+s))}}_getCyclicIndex(e){return(this._startIndex+e)%this._maxLength}},L=3,Y=Object.freeze(new Bt),Ht=0,yi=2,St=class Sn{constructor(t,i,s=!1){this.isWrapped=s,this._combined={},this._extendedAttrs={},this._data=new Uint32Array(t*L);let r=i||we.fromCharData([0,Br,1,0]);for(let n=0;n<t;++n)this.setCell(n,r);this.length=t}get(t){let i=this._data[t*L+0],s=i&2097151;return[this._data[t*L+1],i&2097152?this._combined[t]:s?Ue(s):"",i>>22,i&2097152?this._combined[t].charCodeAt(this._combined[t].length-1):s]}set(t,i){this._data[t*L+1]=i[0],i[1].length>1?(this._combined[t]=i[1],this._data[t*L+0]=t|2097152|i[2]<<22):this._data[t*L+0]=i[1].charCodeAt(0)|i[2]<<22}getWidth(t){return this._data[t*L+0]>>22}hasWidth(t){return this._data[t*L+0]&12582912}getFg(t){return this._data[t*L+1]}getBg(t){return this._data[t*L+2]}hasContent(t){return this._data[t*L+0]&4194303}getCodePoint(t){let i=this._data[t*L+0];return i&2097152?this._combined[t].charCodeAt(this._combined[t].length-1):i&2097151}isCombined(t){return this._data[t*L+0]&2097152}getString(t){let i=this._data[t*L+0];return i&2097152?this._combined[t]:i&2097151?Ue(i&2097151):""}isProtected(t){return this._data[t*L+2]&536870912}loadCell(t,i){return Ht=t*L,i.content=this._data[Ht+0],i.fg=this._data[Ht+1],i.bg=this._data[Ht+2],i.content&2097152&&(i.combinedData=this._combined[t]),i.bg&268435456&&(i.extended=this._extendedAttrs[t]),i}setCell(t,i){i.content&2097152&&(this._combined[t]=i.combinedData),i.bg&268435456&&(this._extendedAttrs[t]=i.extended),this._data[t*L+0]=i.content,this._data[t*L+1]=i.fg,this._data[t*L+2]=i.bg}setCellFromCodepoint(t,i,s,r){r.bg&268435456&&(this._extendedAttrs[t]=r.extended),this._data[t*L+0]=i|s<<22,this._data[t*L+1]=r.fg,this._data[t*L+2]=r.bg}addCodepointToCell(t,i,s){let r=this._data[t*L+0];r&2097152?this._combined[t]+=Ue(i):r&2097151?(this._combined[t]=Ue(r&2097151)+Ue(i),r&=-2097152,r|=2097152):r=i|1<<22,s&&(r&=-12582913,r|=s<<22),this._data[t*L+0]=r}insertCells(t,i,s){if(t%=this.length,t&&this.getWidth(t-1)===2&&this.setCellFromCodepoint(t-1,0,1,s),i<this.length-t){let r=new we;for(let n=this.length-t-i-1;n>=0;--n)this.setCell(t+i+n,this.loadCell(t+n,r));for(let n=0;n<i;++n)this.setCell(t+n,s)}else for(let r=t;r<this.length;++r)this.setCell(r,s);this.getWidth(this.length-1)===2&&this.setCellFromCodepoint(this.length-1,0,1,s)}deleteCells(t,i,s){if(t%=this.length,i<this.length-t){let r=new we;for(let n=0;n<this.length-t-i;++n)this.setCell(t+n,this.loadCell(t+i+n,r));for(let n=this.length-i;n<this.length;++n)this.setCell(n,s)}else for(let r=t;r<this.length;++r)this.setCell(r,s);t&&this.getWidth(t-1)===2&&this.setCellFromCodepoint(t-1,0,1,s),this.getWidth(t)===0&&!this.hasContent(t)&&this.setCellFromCodepoint(t,0,1,s)}replaceCells(t,i,s,r=!1){if(r){for(t&&this.getWidth(t-1)===2&&!this.isProtected(t-1)&&this.setCellFromCodepoint(t-1,0,1,s),i<this.length&&this.getWidth(i-1)===2&&!this.isProtected(i)&&this.setCellFromCodepoint(i,0,1,s);t<i&&t<this.length;)this.isProtected(t)||this.setCell(t,s),t++;return}for(t&&this.getWidth(t-1)===2&&this.setCellFromCodepoint(t-1,0,1,s),i<this.length&&this.getWidth(i-1)===2&&this.setCellFromCodepoint(i,0,1,s);t<i&&t<this.length;)this.setCell(t++,s)}resize(t,i){if(t===this.length)return this._data.length*4*yi<this._data.buffer.byteLength;let s=t*L;if(t>this.length){if(this._data.buffer.byteLength>=s*4)this._data=new Uint32Array(this._data.buffer,0,s);else{let r=new Uint32Array(s);r.set(this._data),this._data=r}for(let r=this.length;r<t;++r)this.setCell(r,i)}else{this._data=this._data.subarray(0,s);let r=Object.keys(this._combined);for(let o=0;o<r.length;o++){let a=parseInt(r[o],10);a>=t&&delete this._combined[a]}let n=Object.keys(this._extendedAttrs);for(let o=0;o<n.length;o++){let a=parseInt(n[o],10);a>=t&&delete this._extendedAttrs[a]}}return this.length=t,s*4*yi<this._data.buffer.byteLength}cleanupMemory(){if(this._data.length*4*yi<this._data.buffer.byteLength){let t=new Uint32Array(this._data.length);return t.set(this._data),this._data=t,1}return 0}fill(t,i=!1){if(i){for(let s=0;s<this.length;++s)this.isProtected(s)||this.setCell(s,t);return}this._combined={},this._extendedAttrs={};for(let s=0;s<this.length;++s)this.setCell(s,t)}copyFrom(t){this.length!==t.length?this._data=new Uint32Array(t._data):this._data.set(t._data),this.length=t.length,this._combined={};for(let i in t._combined)this._combined[i]=t._combined[i];this._extendedAttrs={};for(let i in t._extendedAttrs)this._extendedAttrs[i]=t._extendedAttrs[i];this.isWrapped=t.isWrapped}clone(){let t=new Sn(0);t._data=new Uint32Array(this._data),t.length=this.length;for(let i in this._combined)t._combined[i]=this._combined[i];for(let i in this._extendedAttrs)t._extendedAttrs[i]=this._extendedAttrs[i];return t.isWrapped=this.isWrapped,t}getTrimmedLength(){for(let t=this.length-1;t>=0;--t)if(this._data[t*L+0]&4194303)return t+(this._data[t*L+0]>>22);return 0}getNoBgTrimmedLength(){for(let t=this.length-1;t>=0;--t)if(this._data[t*L+0]&4194303||this._data[t*L+2]&50331648)return t+(this._data[t*L+0]>>22);return 0}copyCellsFrom(t,i,s,r,n){let o=t._data;if(n)for(let l=r-1;l>=0;l--){for(let h=0;h<L;h++)this._data[(s+l)*L+h]=o[(i+l)*L+h];o[(i+l)*L+2]&268435456&&(this._extendedAttrs[s+l]=t._extendedAttrs[i+l])}else for(let l=0;l<r;l++){for(let h=0;h<L;h++)this._data[(s+l)*L+h]=o[(i+l)*L+h];o[(i+l)*L+2]&268435456&&(this._extendedAttrs[s+l]=t._extendedAttrs[i+l])}let a=Object.keys(t._combined);for(let l=0;l<a.length;l++){let h=parseInt(a[l],10);h>=i&&(this._combined[h-i+s]=t._combined[h])}}translateToString(t,i,s,r){i=i??0,s=s??this.length,t&&(s=Math.min(s,this.getTrimmedLength())),r&&(r.length=0);let n="";for(;i<s;){let o=this._data[i*L+0],a=o&2097151,l=o&2097152?this._combined[i]:a?Ue(a):qe;if(n+=l,r)for(let h=0;h<l.length;++h)r.push(i);i+=o>>22||1}return r&&r.push(i),n}};function wa(e,t,i,s,r,n){let o=[];for(let a=0;a<e.length-1;a++){let l=a,h=e.get(++l);if(!h.isWrapped)continue;let d=[e.get(a)];for(;l<e.length&&h.isWrapped;)d.push(h),h=e.get(++l);if(!n&&s>=a&&s<l){a+=d.length-1;continue}let c=0,u=Dt(d,c,t),f=1,_=0;for(;f<d.length;){let C=Dt(d,f,t),D=C-_,I=i-u,M=Math.min(D,I);d[c].copyCellsFrom(d[f],_,u,M,!1),u+=M,u===i&&(c++,u=0),_+=M,_===C&&(f++,_=0),u===0&&c!==0&&d[c-1].getWidth(i-1)===2&&(d[c].copyCellsFrom(d[c-1],i-1,u++,1,!1),d[c-1].setCell(i-1,r))}d[c].replaceCells(u,i,r);let p=0;for(let C=d.length-1;C>0&&(C>c||d[C].getTrimmedLength()===0);C--)p++;p>0&&(o.push(a+d.length-p),o.push(p)),a+=d.length-1}return o}function ba(e,t){let i=[],s=0,r=t[s],n=0;for(let o=0;o<e.length;o++)if(r===o){let a=t[++s];e.onDeleteEmitter.fire({index:o-n,amount:a}),o+=a-1,n+=a,r=t[++s]}else i.push(o);return{layout:i,countRemoved:n}}function ya(e,t){let i=[];for(let s=0;s<t.length;s++)i.push(e.get(t[s]));for(let s=0;s<i.length;s++)e.set(s,i[s]);e.length=t.length}function Ca(e,t,i){let s=[],r=e.map((l,h)=>Dt(e,h,t)).reduce((l,h)=>l+h),n=0,o=0,a=0;for(;a<r;){if(r-a<i){s.push(r-a);break}n+=i;let l=Dt(e,o,t);n>l&&(n-=l,o++);let h=e[o].getWidth(n-1)===2;h&&n--;let d=h?i-1:i;s.push(d),a+=d}return s}function Dt(e,t,i){if(t===e.length-1)return e[t].getTrimmedLength();let s=!e[t].hasContent(i-1)&&e[t].getWidth(i-1)===1,r=e[t+1].getWidth(0)===2;return s&&r?i-1:i}var wn=class bn{constructor(t){this.line=t,this.isDisposed=!1,this._disposables=[],this._id=bn._nextId++,this._onDispose=this.register(new v),this.onDispose=this._onDispose.event}get id(){return this._id}dispose(){this.isDisposed||(this.isDisposed=!0,this.line=-1,this._onDispose.fire(),Qe(this._disposables),this._disposables.length=0)}register(t){return this._disposables.push(t),t}};wn._nextId=1;var ka=wn,J={},Ge=J.B;J[0]={"`":"\u25C6",a:"\u2592",b:"\u2409",c:"\u240C",d:"\u240D",e:"\u240A",f:"\xB0",g:"\xB1",h:"\u2424",i:"\u240B",j:"\u2518",k:"\u2510",l:"\u250C",m:"\u2514",n:"\u253C",o:"\u23BA",p:"\u23BB",q:"\u2500",r:"\u23BC",s:"\u23BD",t:"\u251C",u:"\u2524",v:"\u2534",w:"\u252C",x:"\u2502",y:"\u2264",z:"\u2265","{":"\u03C0","|":"\u2260","}":"\xA3","~":"\xB7"};J.A={"#":"\xA3"};J.B=void 0;J[4]={"#":"\xA3","@":"\xBE","[":"ij","\\":"\xBD","]":"|","{":"\xA8","|":"f","}":"\xBC","~":"\xB4"};J.C=J[5]={"[":"\xC4","\\":"\xD6","]":"\xC5","^":"\xDC","`":"\xE9","{":"\xE4","|":"\xF6","}":"\xE5","~":"\xFC"};J.R={"#":"\xA3","@":"\xE0","[":"\xB0","\\":"\xE7","]":"\xA7","{":"\xE9","|":"\xF9","}":"\xE8","~":"\xA8"};J.Q={"@":"\xE0","[":"\xE2","\\":"\xE7","]":"\xEA","^":"\xEE","`":"\xF4","{":"\xE9","|":"\xF9","}":"\xE8","~":"\xFB"};J.K={"@":"\xA7","[":"\xC4","\\":"\xD6","]":"\xDC","{":"\xE4","|":"\xF6","}":"\xFC","~":"\xDF"};J.Y={"#":"\xA3","@":"\xA7","[":"\xB0","\\":"\xE7","]":"\xE9","`":"\xF9","{":"\xE0","|":"\xF2","}":"\xE8","~":"\xEC"};J.E=J[6]={"@":"\xC4","[":"\xC6","\\":"\xD8","]":"\xC5","^":"\xDC","`":"\xE4","{":"\xE6","|":"\xF8","}":"\xE5","~":"\xFC"};J.Z={"#":"\xA3","@":"\xA7","[":"\xA1","\\":"\xD1","]":"\xBF","{":"\xB0","|":"\xF1","}":"\xE7"};J.H=J[7]={"@":"\xC9","[":"\xC4","\\":"\xD6","]":"\xC5","^":"\xDC","`":"\xE9","{":"\xE4","|":"\xF6","}":"\xE5","~":"\xFC"};J["="]={"#":"\xF9","@":"\xE0","[":"\xE9","\\":"\xE7","]":"\xEA","^":"\xEE",_:"\xE8","`":"\xF4","{":"\xE4","|":"\xF6","}":"\xFC","~":"\xFB"};var nr=4294967295,or=class{constructor(e,t,i){this._hasScrollback=e,this._optionsService=t,this._bufferService=i,this.ydisp=0,this.ybase=0,this.y=0,this.x=0,this.tabs={},this.savedY=0,this.savedX=0,this.savedCurAttrData=Y.clone(),this.savedCharset=Ge,this.markers=[],this._nullCell=we.fromCharData([0,Br,1,0]),this._whitespaceCell=we.fromCharData([0,qe,1,32]),this._isClearing=!1,this._memoryCleanupQueue=new ii,this._memoryCleanupPosition=0,this._cols=this._bufferService.cols,this._rows=this._bufferService.rows,this.lines=new rr(this._getCorrectBufferLength(this._rows)),this.scrollTop=0,this.scrollBottom=this._rows-1,this.setupTabStops()}getNullCell(e){return e?(this._nullCell.fg=e.fg,this._nullCell.bg=e.bg,this._nullCell.extended=e.extended):(this._nullCell.fg=0,this._nullCell.bg=0,this._nullCell.extended=new jt),this._nullCell}getWhitespaceCell(e){return e?(this._whitespaceCell.fg=e.fg,this._whitespaceCell.bg=e.bg,this._whitespaceCell.extended=e.extended):(this._whitespaceCell.fg=0,this._whitespaceCell.bg=0,this._whitespaceCell.extended=new jt),this._whitespaceCell}getBlankLine(e,t){return new St(this._bufferService.cols,this.getNullCell(e),t)}get hasScrollback(){return this._hasScrollback&&this.lines.maxLength>this._rows}get isCursorInViewport(){let e=this.ybase+this.y-this.ydisp;return e>=0&&e<this._rows}_getCorrectBufferLength(e){if(!this._hasScrollback)return e;let t=e+this._optionsService.rawOptions.scrollback;return t>nr?nr:t}fillViewportRows(e){if(this.lines.length===0){e===void 0&&(e=Y);let t=this._rows;for(;t--;)this.lines.push(this.getBlankLine(e))}}clear(){this.ydisp=0,this.ybase=0,this.y=0,this.x=0,this.lines=new rr(this._getCorrectBufferLength(this._rows)),this.scrollTop=0,this.scrollBottom=this._rows-1,this.setupTabStops()}resize(e,t){let i=this.getNullCell(Y),s=0,r=this._getCorrectBufferLength(t);if(r>this.lines.maxLength&&(this.lines.maxLength=r),this.lines.length>0){if(this._cols<e)for(let o=0;o<this.lines.length;o++)s+=+this.lines.get(o).resize(e,i);let n=0;if(this._rows<t)for(let o=this._rows;o<t;o++)this.lines.length<t+this.ybase&&(this._optionsService.rawOptions.windowsMode||this._optionsService.rawOptions.windowsPty.backend!==void 0||this._optionsService.rawOptions.windowsPty.buildNumber!==void 0?this.lines.push(new St(e,i)):this.ybase>0&&this.lines.length<=this.ybase+this.y+n+1?(this.ybase--,n++,this.ydisp>0&&this.ydisp--):this.lines.push(new St(e,i)));else for(let o=this._rows;o>t;o--)this.lines.length>t+this.ybase&&(this.lines.length>this.ybase+this.y+1?this.lines.pop():(this.ybase++,this.ydisp++));if(r<this.lines.maxLength){let o=this.lines.length-r;o>0&&(this.lines.trimStart(o),this.ybase=Math.max(this.ybase-o,0),this.ydisp=Math.max(this.ydisp-o,0),this.savedY=Math.max(this.savedY-o,0)),this.lines.maxLength=r}this.x=Math.min(this.x,e-1),this.y=Math.min(this.y,t-1),n&&(this.y+=n),this.savedX=Math.min(this.savedX,e-1),this.scrollTop=0}if(this.scrollBottom=t-1,this._isReflowEnabled&&(this._reflow(e,t),this._cols>e))for(let n=0;n<this.lines.length;n++)s+=+this.lines.get(n).resize(e,i);this._cols=e,this._rows=t,this._memoryCleanupQueue.clear(),s>.1*this.lines.length&&(this._memoryCleanupPosition=0,this._memoryCleanupQueue.enqueue(()=>this._batchedMemoryCleanup()))}_batchedMemoryCleanup(){let e=!0;this._memoryCleanupPosition>=this.lines.length&&(this._memoryCleanupPosition=0,e=!1);let t=0;for(;this._memoryCleanupPosition<this.lines.length;)if(t+=this.lines.get(this._memoryCleanupPosition++).cleanupMemory(),t>100)return!0;return e}get _isReflowEnabled(){let e=this._optionsService.rawOptions.windowsPty;return e&&e.buildNumber?this._hasScrollback&&e.backend==="conpty"&&e.buildNumber>=21376:this._hasScrollback&&!this._optionsService.rawOptions.windowsMode}_reflow(e,t){this._cols!==e&&(e>this._cols?this._reflowLarger(e,t):this._reflowSmaller(e,t))}_reflowLarger(e,t){let i=this._optionsService.rawOptions.reflowCursorLine,s=wa(this.lines,this._cols,e,this.ybase+this.y,this.getNullCell(Y),i);if(s.length>0){let r=ba(this.lines,s);ya(this.lines,r.layout),this._reflowLargerAdjustViewport(e,t,r.countRemoved)}}_reflowLargerAdjustViewport(e,t,i){let s=this.getNullCell(Y),r=i;for(;r-- >0;)this.ybase===0?(this.y>0&&this.y--,this.lines.length<t&&this.lines.push(new St(e,s))):(this.ydisp===this.ybase&&this.ydisp--,this.ybase--);this.savedY=Math.max(this.savedY-i,0)}_reflowSmaller(e,t){let i=this._optionsService.rawOptions.reflowCursorLine,s=this.getNullCell(Y),r=[],n=0;for(let o=this.lines.length-1;o>=0;o--){let a=this.lines.get(o);if(!a||!a.isWrapped&&a.getTrimmedLength()<=e)continue;let l=[a];for(;a.isWrapped&&o>0;)a=this.lines.get(--o),l.unshift(a);if(!i){let M=this.ybase+this.y;if(M>=o&&M<o+l.length)continue}let h=l[l.length-1].getTrimmedLength(),d=Ca(l,this._cols,e),c=d.length-l.length,u;this.ybase===0&&this.y!==this.lines.length-1?u=Math.max(0,this.y-this.lines.maxLength+c):u=Math.max(0,this.lines.length-this.lines.maxLength+c);let f=[];for(let M=0;M<c;M++){let E=this.getBlankLine(Y,!0);f.push(E)}f.length>0&&(r.push({start:o+l.length+n,newLines:f}),n+=f.length),l.push(...f);let _=d.length-1,p=d[_];p===0&&(_--,p=d[_]);let C=l.length-c-1,D=h;for(;C>=0;){let M=Math.min(D,p);if(l[_]===void 0)break;if(l[_].copyCellsFrom(l[C],D-M,p-M,M,!0),p-=M,p===0&&(_--,p=d[_]),D-=M,D===0){C--;let E=Math.max(C,0);D=Dt(l,E,this._cols)}}for(let M=0;M<l.length;M++)d[M]<e&&l[M].setCell(d[M],s);let I=c-u;for(;I-- >0;)this.ybase===0?this.y<t-1?(this.y++,this.lines.pop()):(this.ybase++,this.ydisp++):this.ybase<Math.min(this.lines.maxLength,this.lines.length+n)-t&&(this.ybase===this.ydisp&&this.ydisp++,this.ybase++);this.savedY=Math.min(this.savedY+c,this.ybase+t-1)}if(r.length>0){let o=[],a=[];for(let p=0;p<this.lines.length;p++)a.push(this.lines.get(p));let l=this.lines.length,h=l-1,d=0,c=r[d];this.lines.length=Math.min(this.lines.maxLength,this.lines.length+n);let u=0;for(let p=Math.min(this.lines.maxLength-1,l+n-1);p>=0;p--)if(c&&c.start>h+u){for(let C=c.newLines.length-1;C>=0;C--)this.lines.set(p--,c.newLines[C]);p++,o.push({index:h+1,amount:c.newLines.length}),u+=c.newLines.length,c=r[++d]}else this.lines.set(p,a[h--]);let f=0;for(let p=o.length-1;p>=0;p--)o[p].index+=f,this.lines.onInsertEmitter.fire(o[p]),f+=o[p].amount;let _=Math.max(0,l+n-this.lines.maxLength);_>0&&this.lines.onTrimEmitter.fire(_)}}translateBufferLineToString(e,t,i=0,s){let r=this.lines.get(e);return r?r.translateToString(t,i,s):""}getWrappedRangeForLine(e){let t=e,i=e;for(;t>0&&this.lines.get(t).isWrapped;)t--;for(;i+1<this.lines.length&&this.lines.get(i+1).isWrapped;)i++;return{first:t,last:i}}setupTabStops(e){for(e!=null?this.tabs[e]||(e=this.prevStop(e)):(this.tabs={},e=0);e<this._cols;e+=this._optionsService.rawOptions.tabStopWidth)this.tabs[e]=!0}prevStop(e){for(e==null&&(e=this.x);!this.tabs[--e]&&e>0;);return e>=this._cols?this._cols-1:e<0?0:e}nextStop(e){for(e==null&&(e=this.x);!this.tabs[++e]&&e<this._cols;);return e>=this._cols?this._cols-1:e<0?0:e}clearMarkers(e){this._isClearing=!0;for(let t=0;t<this.markers.length;t++)this.markers[t].line===e&&(this.markers[t].dispose(),this.markers.splice(t--,1));this._isClearing=!1}clearAllMarkers(){this._isClearing=!0;for(let e=0;e<this.markers.length;e++)this.markers[e].dispose();this.markers.length=0,this._isClearing=!1}addMarker(e){let t=new ka(e);return this.markers.push(t),t.register(this.lines.onTrim(i=>{t.line-=i,t.line<0&&t.dispose()})),t.register(this.lines.onInsert(i=>{t.line>=i.index&&(t.line+=i.amount)})),t.register(this.lines.onDelete(i=>{t.line>=i.index&&t.line<i.index+i.amount&&t.dispose(),t.line>i.index&&(t.line-=i.amount)})),t.register(t.onDispose(()=>this._removeMarker(t))),t}_removeMarker(e){this._isClearing||this.markers.splice(this.markers.indexOf(e),1)}},xa=class extends R{constructor(e,t){super(),this._optionsService=e,this._bufferService=t,this._onBufferActivate=this._register(new v),this.onBufferActivate=this._onBufferActivate.event,this.reset(),this._register(this._optionsService.onSpecificOptionChange("scrollback",()=>this.resize(this._bufferService.cols,this._bufferService.rows))),this._register(this._optionsService.onSpecificOptionChange("tabStopWidth",()=>this.setupTabStops()))}reset(){this._normal=new or(!0,this._optionsService,this._bufferService),this._normal.fillViewportRows(),this._alt=new or(!1,this._optionsService,this._bufferService),this._activeBuffer=this._normal,this._onBufferActivate.fire({activeBuffer:this._normal,inactiveBuffer:this._alt}),this.setupTabStops()}get alt(){return this._alt}get active(){return this._activeBuffer}get normal(){return this._normal}activateNormalBuffer(){this._activeBuffer!==this._normal&&(this._normal.x=this._alt.x,this._normal.y=this._alt.y,this._alt.clearAllMarkers(),this._alt.clear(),this._activeBuffer=this._normal,this._onBufferActivate.fire({activeBuffer:this._normal,inactiveBuffer:this._alt}))}activateAltBuffer(e){this._activeBuffer!==this._alt&&(this._alt.fillViewportRows(e),this._alt.x=this._normal.x,this._alt.y=this._normal.y,this._activeBuffer=this._alt,this._onBufferActivate.fire({activeBuffer:this._alt,inactiveBuffer:this._normal}))}resize(e,t){this._normal.resize(e,t),this._alt.resize(e,t),this.setupTabStops(e)}setupTabStops(e){this._normal.setupTabStops(e),this._alt.setupTabStops(e)}},yn=2,Cn=1,ns=class extends R{constructor(e){super(),this.isUserScrolling=!1,this._onResize=this._register(new v),this.onResize=this._onResize.event,this._onScroll=this._register(new v),this.onScroll=this._onScroll.event,this.cols=Math.max(e.rawOptions.cols||0,yn),this.rows=Math.max(e.rawOptions.rows||0,Cn),this.buffers=this._register(new xa(e,this)),this._register(this.buffers.onBufferActivate(t=>{this._onScroll.fire(t.activeBuffer.ydisp)}))}get buffer(){return this.buffers.active}resize(e,t){let i=this.cols!==e,s=this.rows!==t;this.cols=e,this.rows=t,this.buffers.resize(e,t),this._onResize.fire({cols:e,rows:t,colsChanged:i,rowsChanged:s})}reset(){this.buffers.reset(),this.isUserScrolling=!1}scroll(e,t=!1){let i=this.buffer,s;s=this._cachedBlankLine,(!s||s.length!==this.cols||s.getFg(0)!==e.fg||s.getBg(0)!==e.bg)&&(s=i.getBlankLine(e,t),this._cachedBlankLine=s),s.isWrapped=t;let r=i.ybase+i.scrollTop,n=i.ybase+i.scrollBottom;if(i.scrollTop===0){let o=i.lines.isFull;n===i.lines.length-1?o?i.lines.recycle().copyFrom(s):i.lines.push(s.clone()):i.lines.splice(n+1,0,s.clone()),o?this.isUserScrolling&&(i.ydisp=Math.max(i.ydisp-1,0)):(i.ybase++,this.isUserScrolling||i.ydisp++)}else{let o=n-r+1;i.lines.shiftElements(r+1,o-1,-1),i.lines.set(n,s.clone())}this.isUserScrolling||(i.ydisp=i.ybase),this._onScroll.fire(i.ydisp)}scrollLines(e,t){let i=this.buffer;if(e<0){if(i.ydisp===0)return;this.isUserScrolling=!0}else e+i.ydisp>=i.ybase&&(this.isUserScrolling=!1);let s=i.ydisp;i.ydisp=Math.max(Math.min(i.ydisp+e,i.ybase),0),s!==i.ydisp&&(t||this._onScroll.fire(i.ydisp))}};ns=q([y(0,de)],ns);var it={cols:80,rows:24,cursorBlink:!1,cursorStyle:"block",cursorWidth:1,cursorInactiveStyle:"outline",customGlyphs:!0,drawBoldTextInBrightColors:!0,documentOverride:null,fastScrollModifier:"alt",fastScrollSensitivity:5,fontFamily:"monospace",fontSize:15,fontWeight:"normal",fontWeightBold:"bold",ignoreBracketedPasteMode:!1,lineHeight:1,letterSpacing:0,linkHandler:null,logLevel:"info",logger:null,scrollback:1e3,scrollOnEraseInDisplay:!1,scrollOnUserInput:!0,scrollSensitivity:1,screenReaderMode:!1,smoothScrollDuration:0,macOptionIsMeta:!1,macOptionClickForcesSelection:!1,minimumContrastRatio:1,disableStdin:!1,allowProposedApi:!1,allowTransparency:!1,tabStopWidth:8,theme:{},reflowCursorLine:!1,rescaleOverlappingGlyphs:!1,rightClickSelectsWord:ti,windowOptions:{},windowsMode:!1,windowsPty:{},wordSeparator:" ()[]{}',\"`",altClickMovesCursor:!0,convertEol:!1,termName:"xterm",cancelEvents:!1,overviewRuler:{}},Ea=["normal","bold","100","200","300","400","500","600","700","800","900"],Da=class extends R{constructor(e){super(),this._onOptionChange=this._register(new v),this.onOptionChange=this._onOptionChange.event;let t={...it};for(let i in e)if(i in t)try{let s=e[i];t[i]=this._sanitizeAndValidateOption(i,s)}catch(s){console.error(s)}this.rawOptions=t,this.options={...t},this._setupOptions(),this._register(W(()=>{this.rawOptions.linkHandler=null,this.rawOptions.documentOverride=null}))}onSpecificOptionChange(e,t){return this.onOptionChange(i=>{i===e&&t(this.rawOptions[e])})}onMultipleOptionChange(e,t){return this.onOptionChange(i=>{e.indexOf(i)!==-1&&t()})}_setupOptions(){let e=i=>{if(!(i in it))throw new Error(`No option with key "${i}"`);return this.rawOptions[i]},t=(i,s)=>{if(!(i in it))throw new Error(`No option with key "${i}"`);s=this._sanitizeAndValidateOption(i,s),this.rawOptions[i]!==s&&(this.rawOptions[i]=s,this._onOptionChange.fire(i))};for(let i in this.rawOptions){let s={get:e.bind(this,i),set:t.bind(this,i)};Object.defineProperty(this.options,i,s)}}_sanitizeAndValidateOption(e,t){switch(e){case"cursorStyle":if(t||(t=it[e]),!Ba(t))throw new Error(`"${t}" is not a valid value for ${e}`);break;case"wordSeparator":t||(t=it[e]);break;case"fontWeight":case"fontWeightBold":if(typeof t=="number"&&1<=t&&t<=1e3)break;t=Ea.includes(t)?t:it[e];break;case"cursorWidth":t=Math.floor(t);case"lineHeight":case"tabStopWidth":if(t<1)throw new Error(`${e} cannot be less than 1, value: ${t}`);break;case"minimumContrastRatio":t=Math.max(1,Math.min(21,Math.round(t*10)/10));break;case"scrollback":if(t=Math.min(t,4294967295),t<0)throw new Error(`${e} cannot be less than 0, value: ${t}`);break;case"fastScrollSensitivity":case"scrollSensitivity":if(t<=0)throw new Error(`${e} cannot be less than or equal to 0, value: ${t}`);break;case"rows":case"cols":if(!t&&t!==0)throw new Error(`${e} must be numeric, value: ${t}`);break;case"windowsPty":t=t??{};break}return t}};function Ba(e){return e==="block"||e==="underline"||e==="bar"}function wt(e,t=5){if(typeof e!="object")return e;let i=Array.isArray(e)?[]:{};for(let s in e)i[s]=t<=1?e[s]:e[s]&&wt(e[s],t-1);return i}var hr=Object.freeze({insertMode:!1}),ar=Object.freeze({applicationCursorKeys:!1,applicationKeypad:!1,bracketedPasteMode:!1,cursorBlink:void 0,cursorStyle:void 0,origin:!1,reverseWraparound:!1,sendFocus:!1,synchronizedOutput:!1,wraparound:!0}),os=class extends R{constructor(e,t,i){super(),this._bufferService=e,this._logService=t,this._optionsService=i,this.isCursorInitialized=!1,this.isCursorHidden=!1,this._onData=this._register(new v),this.onData=this._onData.event,this._onUserInput=this._register(new v),this.onUserInput=this._onUserInput.event,this._onBinary=this._register(new v),this.onBinary=this._onBinary.event,this._onRequestScrollToBottom=this._register(new v),this.onRequestScrollToBottom=this._onRequestScrollToBottom.event,this.modes=wt(hr),this.decPrivateModes=wt(ar)}reset(){this.modes=wt(hr),this.decPrivateModes=wt(ar)}triggerDataEvent(e,t=!1){if(this._optionsService.rawOptions.disableStdin)return;let i=this._bufferService.buffer;t&&this._optionsService.rawOptions.scrollOnUserInput&&i.ybase!==i.ydisp&&this._onRequestScrollToBottom.fire(),t&&this._onUserInput.fire(),this._logService.debug(`sending data "${e}"`),this._logService.trace("sending data (codes)",()=>e.split("").map(s=>s.charCodeAt(0))),this._onData.fire(e)}triggerBinaryEvent(e){this._optionsService.rawOptions.disableStdin||(this._logService.debug(`sending binary "${e}"`),this._logService.trace("sending binary (codes)",()=>e.split("").map(t=>t.charCodeAt(0))),this._onBinary.fire(e))}};os=q([y(0,ce),y(1,Tr),y(2,de)],os);var lr={NONE:{events:0,restrict:()=>!1},X10:{events:1,restrict:e=>e.button===4||e.action!==1?!1:(e.ctrl=!1,e.alt=!1,e.shift=!1,!0)},VT200:{events:19,restrict:e=>e.action!==32},DRAG:{events:23,restrict:e=>!(e.action===32&&e.button===3)},ANY:{events:31,restrict:e=>!0}};function Ci(e,t){let i=(e.ctrl?16:0)|(e.shift?4:0)|(e.alt?8:0);return e.button===4?(i|=64,i|=e.action):(i|=e.button&3,e.button&4&&(i|=64),e.button&8&&(i|=128),e.action===32?i|=32:e.action===0&&!t&&(i|=3)),i}var ki=String.fromCharCode,cr={DEFAULT:e=>{let t=[Ci(e,!1)+32,e.col+32,e.row+32];return t[0]>255||t[1]>255||t[2]>255?"":`\x1B[M${ki(t[0])}${ki(t[1])}${ki(t[2])}`},SGR:e=>{let t=e.action===0&&e.button!==4?"m":"M";return`\x1B[<${Ci(e,!0)};${e.col};${e.row}${t}`},SGR_PIXELS:e=>{let t=e.action===0&&e.button!==4?"m":"M";return`\x1B[<${Ci(e,!0)};${e.x};${e.y}${t}`}},hs=class extends R{constructor(e,t,i){super(),this._bufferService=e,this._coreService=t,this._optionsService=i,this._protocols={},this._encodings={},this._activeProtocol="",this._activeEncoding="",this._lastEvent=null,this._wheelPartialScroll=0,this._onProtocolChange=this._register(new v),this.onProtocolChange=this._onProtocolChange.event;for(let s of Object.keys(lr))this.addProtocol(s,lr[s]);for(let s of Object.keys(cr))this.addEncoding(s,cr[s]);this.reset()}addProtocol(e,t){this._protocols[e]=t}addEncoding(e,t){this._encodings[e]=t}get activeProtocol(){return this._activeProtocol}get areMouseEventsActive(){return this._protocols[this._activeProtocol].events!==0}set activeProtocol(e){if(!this._protocols[e])throw new Error(`unknown protocol "${e}"`);this._activeProtocol=e,this._onProtocolChange.fire(this._protocols[e].events)}get activeEncoding(){return this._activeEncoding}set activeEncoding(e){if(!this._encodings[e])throw new Error(`unknown encoding "${e}"`);this._activeEncoding=e}reset(){this.activeProtocol="NONE",this.activeEncoding="DEFAULT",this._lastEvent=null,this._wheelPartialScroll=0}consumeWheelEvent(e,t,i){if(e.deltaY===0||e.shiftKey||t===void 0||i===void 0)return 0;let s=t/i,r=this._applyScrollModifier(e.deltaY,e);return e.deltaMode===WheelEvent.DOM_DELTA_PIXEL?(r/=s+0,Math.abs(e.deltaY)<50&&(r*=.3),this._wheelPartialScroll+=r,r=Math.floor(Math.abs(this._wheelPartialScroll))*(this._wheelPartialScroll>0?1:-1),this._wheelPartialScroll%=1):e.deltaMode===WheelEvent.DOM_DELTA_PAGE&&(r*=this._bufferService.rows),r}_applyScrollModifier(e,t){return t.altKey||t.ctrlKey||t.shiftKey?e*this._optionsService.rawOptions.fastScrollSensitivity*this._optionsService.rawOptions.scrollSensitivity:e*this._optionsService.rawOptions.scrollSensitivity}triggerMouseEvent(e){if(e.col<0||e.col>=this._bufferService.cols||e.row<0||e.row>=this._bufferService.rows||e.button===4&&e.action===32||e.button===3&&e.action!==32||e.button!==4&&(e.action===2||e.action===3)||(e.col++,e.row++,e.action===32&&this._lastEvent&&this._equalEvents(this._lastEvent,e,this._activeEncoding==="SGR_PIXELS"))||!this._protocols[this._activeProtocol].restrict(e))return!1;let t=this._encodings[this._activeEncoding](e);return t&&(this._activeEncoding==="DEFAULT"?this._coreService.triggerBinaryEvent(t):this._coreService.triggerDataEvent(t,!0)),this._lastEvent=e,!0}explainEvents(e){return{down:!!(e&1),up:!!(e&2),drag:!!(e&4),move:!!(e&8),wheel:!!(e&16)}}_equalEvents(e,t,i){if(i){if(e.x!==t.x||e.y!==t.y)return!1}else if(e.col!==t.col||e.row!==t.row)return!1;return!(e.button!==t.button||e.action!==t.action||e.ctrl!==t.ctrl||e.alt!==t.alt||e.shift!==t.shift)}};hs=q([y(0,ce),y(1,tt),y(2,de)],hs);var xi=[[768,879],[1155,1158],[1160,1161],[1425,1469],[1471,1471],[1473,1474],[1476,1477],[1479,1479],[1536,1539],[1552,1557],[1611,1630],[1648,1648],[1750,1764],[1767,1768],[1770,1773],[1807,1807],[1809,1809],[1840,1866],[1958,1968],[2027,2035],[2305,2306],[2364,2364],[2369,2376],[2381,2381],[2385,2388],[2402,2403],[2433,2433],[2492,2492],[2497,2500],[2509,2509],[2530,2531],[2561,2562],[2620,2620],[2625,2626],[2631,2632],[2635,2637],[2672,2673],[2689,2690],[2748,2748],[2753,2757],[2759,2760],[2765,2765],[2786,2787],[2817,2817],[2876,2876],[2879,2879],[2881,2883],[2893,2893],[2902,2902],[2946,2946],[3008,3008],[3021,3021],[3134,3136],[3142,3144],[3146,3149],[3157,3158],[3260,3260],[3263,3263],[3270,3270],[3276,3277],[3298,3299],[3393,3395],[3405,3405],[3530,3530],[3538,3540],[3542,3542],[3633,3633],[3636,3642],[3655,3662],[3761,3761],[3764,3769],[3771,3772],[3784,3789],[3864,3865],[3893,3893],[3895,3895],[3897,3897],[3953,3966],[3968,3972],[3974,3975],[3984,3991],[3993,4028],[4038,4038],[4141,4144],[4146,4146],[4150,4151],[4153,4153],[4184,4185],[4448,4607],[4959,4959],[5906,5908],[5938,5940],[5970,5971],[6002,6003],[6068,6069],[6071,6077],[6086,6086],[6089,6099],[6109,6109],[6155,6157],[6313,6313],[6432,6434],[6439,6440],[6450,6450],[6457,6459],[6679,6680],[6912,6915],[6964,6964],[6966,6970],[6972,6972],[6978,6978],[7019,7027],[7616,7626],[7678,7679],[8203,8207],[8234,8238],[8288,8291],[8298,8303],[8400,8431],[12330,12335],[12441,12442],[43014,43014],[43019,43019],[43045,43046],[64286,64286],[65024,65039],[65056,65059],[65279,65279],[65529,65531]],Ra=[[68097,68099],[68101,68102],[68108,68111],[68152,68154],[68159,68159],[119143,119145],[119155,119170],[119173,119179],[119210,119213],[119362,119364],[917505,917505],[917536,917631],[917760,917999]],G;function La(e,t){let i=0,s=t.length-1,r;if(e<t[0][0]||e>t[s][1])return!1;for(;s>=i;)if(r=i+s>>1,e>t[r][1])i=r+1;else if(e<t[r][0])s=r-1;else return!0;return!1}var Ma=class{constructor(){if(this.version="6",!G){G=new Uint8Array(65536),G.fill(1),G[0]=0,G.fill(0,1,32),G.fill(0,127,160),G.fill(2,4352,4448),G[9001]=2,G[9002]=2,G.fill(2,11904,42192),G[12351]=1,G.fill(2,44032,55204),G.fill(2,63744,64256),G.fill(2,65040,65050),G.fill(2,65072,65136),G.fill(2,65280,65377),G.fill(2,65504,65511);for(let e=0;e<xi.length;++e)G.fill(0,xi[e][0],xi[e][1]+1)}}wcwidth(e){return e<32?0:e<127?1:e<65536?G[e]:La(e,Ra)?0:e>=131072&&e<=196605||e>=196608&&e<=262141?2:1}charProperties(e,t){let i=this.wcwidth(e),s=i===0&&t!==0;if(s){let r=Je.extractWidth(t);r===0?s=!1:r>i&&(i=r)}return Je.createPropertyValue(0,i,s)}},Je=class Xt{constructor(){this._providers=Object.create(null),this._active="",this._onChange=new v,this.onChange=this._onChange.event;let t=new Ma;this.register(t),this._active=t.version,this._activeProvider=t}static extractShouldJoin(t){return(t&1)!==0}static extractWidth(t){return t>>1&3}static extractCharKind(t){return t>>3}static createPropertyValue(t,i,s=!1){return(t&16777215)<<3|(i&3)<<1|(s?1:0)}dispose(){this._onChange.dispose()}get versions(){return Object.keys(this._providers)}get activeVersion(){return this._active}set activeVersion(t){if(!this._providers[t])throw new Error(`unknown Unicode version "${t}"`);this._active=t,this._activeProvider=this._providers[t],this._onChange.fire(t)}register(t){this._providers[t.version]=t}wcwidth(t){return this._activeProvider.wcwidth(t)}getStringCellWidth(t){let i=0,s=0,r=t.length;for(let n=0;n<r;++n){let o=t.charCodeAt(n);if(55296<=o&&o<=56319){if(++n>=r)return i+this.wcwidth(o);let h=t.charCodeAt(n);56320<=h&&h<=57343?o=(o-55296)*1024+h-56320+65536:i+=this.wcwidth(h)}let a=this.charProperties(o,s),l=Xt.extractWidth(a);Xt.extractShouldJoin(a)&&(l-=Xt.extractWidth(s)),i+=l,s=a}return i}charProperties(t,i){return this._activeProvider.charProperties(t,i)}},Pa=class{constructor(){this.glevel=0,this._charsets=[]}reset(){this.charset=void 0,this._charsets=[],this.glevel=0}setgLevel(e){this.glevel=e,this.charset=this._charsets[e]}setgCharset(e,t){this._charsets[e]=t,this.glevel===e&&(this.charset=t)}};function dr(e){let t=e.buffer.lines.get(e.buffer.ybase+e.buffer.y-1)?.get(e.cols-1),i=e.buffer.lines.get(e.buffer.ybase+e.buffer.y);i&&t&&(i.isWrapped=t[3]!==0&&t[3]!==32)}var ut=2147483647,Ta=256,kn=class as{constructor(t=32,i=32){if(this.maxLength=t,this.maxSubParamsLength=i,i>Ta)throw new Error("maxSubParamsLength must not be greater than 256");this.params=new Int32Array(t),this.length=0,this._subParams=new Int32Array(i),this._subParamsLength=0,this._subParamsIdx=new Uint16Array(t),this._rejectDigits=!1,this._rejectSubDigits=!1,this._digitIsSub=!1}static fromArray(t){let i=new as;if(!t.length)return i;for(let s=Array.isArray(t[0])?1:0;s<t.length;++s){let r=t[s];if(Array.isArray(r))for(let n=0;n<r.length;++n)i.addSubParam(r[n]);else i.addParam(r)}return i}clone(){let t=new as(this.maxLength,this.maxSubParamsLength);return t.params.set(this.params),t.length=this.length,t._subParams.set(this._subParams),t._subParamsLength=this._subParamsLength,t._subParamsIdx.set(this._subParamsIdx),t._rejectDigits=this._rejectDigits,t._rejectSubDigits=this._rejectSubDigits,t._digitIsSub=this._digitIsSub,t}toArray(){let t=[];for(let i=0;i<this.length;++i){t.push(this.params[i]);let s=this._subParamsIdx[i]>>8,r=this._subParamsIdx[i]&255;r-s>0&&t.push(Array.prototype.slice.call(this._subParams,s,r))}return t}reset(){this.length=0,this._subParamsLength=0,this._rejectDigits=!1,this._rejectSubDigits=!1,this._digitIsSub=!1}addParam(t){if(this._digitIsSub=!1,this.length>=this.maxLength){this._rejectDigits=!0;return}if(t<-1)throw new Error("values lesser than -1 are not allowed");this._subParamsIdx[this.length]=this._subParamsLength<<8|this._subParamsLength,this.params[this.length++]=t>ut?ut:t}addSubParam(t){if(this._digitIsSub=!0,!!this.length){if(this._rejectDigits||this._subParamsLength>=this.maxSubParamsLength){this._rejectSubDigits=!0;return}if(t<-1)throw new Error("values lesser than -1 are not allowed");this._subParams[this._subParamsLength++]=t>ut?ut:t,this._subParamsIdx[this.length-1]++}}hasSubParams(t){return(this._subParamsIdx[t]&255)-(this._subParamsIdx[t]>>8)>0}getSubParams(t){let i=this._subParamsIdx[t]>>8,s=this._subParamsIdx[t]&255;return s-i>0?this._subParams.subarray(i,s):null}getSubParamsAll(){let t={};for(let i=0;i<this.length;++i){let s=this._subParamsIdx[i]>>8,r=this._subParamsIdx[i]&255;r-s>0&&(t[i]=this._subParams.slice(s,r))}return t}addDigit(t){let i;if(this._rejectDigits||!(i=this._digitIsSub?this._subParamsLength:this.length)||this._digitIsSub&&this._rejectSubDigits)return;let s=this._digitIsSub?this._subParams:this.params,r=s[i-1];s[i-1]=~r?Math.min(r*10+t,ut):t}},ft=[],Aa=class{constructor(){this._state=0,this._active=ft,this._id=-1,this._handlers=Object.create(null),this._handlerFb=()=>{},this._stack={paused:!1,loopPosition:0,fallThrough:!1}}registerHandler(e,t){this._handlers[e]===void 0&&(this._handlers[e]=[]);let i=this._handlers[e];return i.push(t),{dispose:()=>{let s=i.indexOf(t);s!==-1&&i.splice(s,1)}}}clearHandler(e){this._handlers[e]&&delete this._handlers[e]}setHandlerFallback(e){this._handlerFb=e}dispose(){this._handlers=Object.create(null),this._handlerFb=()=>{},this._active=ft}reset(){if(this._state===2)for(let e=this._stack.paused?this._stack.loopPosition-1:this._active.length-1;e>=0;--e)this._active[e].end(!1);this._stack.paused=!1,this._active=ft,this._id=-1,this._state=0}_start(){if(this._active=this._handlers[this._id]||ft,!this._active.length)this._handlerFb(this._id,"START");else for(let e=this._active.length-1;e>=0;e--)this._active[e].start()}_put(e,t,i){if(!this._active.length)this._handlerFb(this._id,"PUT",ri(e,t,i));else for(let s=this._active.length-1;s>=0;s--)this._active[s].put(e,t,i)}start(){this.reset(),this._state=1}put(e,t,i){if(this._state!==3){if(this._state===1)for(;t<i;){let s=e[t++];if(s===59){this._state=2,this._start();break}if(s<48||57<s){this._state=3;return}this._id===-1&&(this._id=0),this._id=this._id*10+s-48}this._state===2&&i-t>0&&this._put(e,t,i)}}end(e,t=!0){if(this._state!==0){if(this._state!==3)if(this._state===1&&this._start(),!this._active.length)this._handlerFb(this._id,"END",e);else{let i=!1,s=this._active.length-1,r=!1;if(this._stack.paused&&(s=this._stack.loopPosition-1,i=t,r=this._stack.fallThrough,this._stack.paused=!1),!r&&i===!1){for(;s>=0&&(i=this._active[s].end(e),i!==!0);s--)if(i instanceof Promise)return this._stack.paused=!0,this._stack.loopPosition=s,this._stack.fallThrough=!1,i;s--}for(;s>=0;s--)if(i=this._active[s].end(!1),i instanceof Promise)return this._stack.paused=!0,this._stack.loopPosition=s,this._stack.fallThrough=!0,i}this._active=ft,this._id=-1,this._state=0}}},fe=class{constructor(e){this._handler=e,this._data="",this._hitLimit=!1}start(){this._data="",this._hitLimit=!1}put(e,t,i){this._hitLimit||(this._data+=ri(e,t,i),this._data.length>1e7&&(this._data="",this._hitLimit=!0))}end(e){let t=!1;if(this._hitLimit)t=!1;else if(e&&(t=this._handler(this._data),t instanceof Promise))return t.then(i=>(this._data="",this._hitLimit=!1,i));return this._data="",this._hitLimit=!1,t}},pt=[],Oa=class{constructor(){this._handlers=Object.create(null),this._active=pt,this._ident=0,this._handlerFb=()=>{},this._stack={paused:!1,loopPosition:0,fallThrough:!1}}dispose(){this._handlers=Object.create(null),this._handlerFb=()=>{},this._active=pt}registerHandler(e,t){this._handlers[e]===void 0&&(this._handlers[e]=[]);let i=this._handlers[e];return i.push(t),{dispose:()=>{let s=i.indexOf(t);s!==-1&&i.splice(s,1)}}}clearHandler(e){this._handlers[e]&&delete this._handlers[e]}setHandlerFallback(e){this._handlerFb=e}reset(){if(this._active.length)for(let e=this._stack.paused?this._stack.loopPosition-1:this._active.length-1;e>=0;--e)this._active[e].unhook(!1);this._stack.paused=!1,this._active=pt,this._ident=0}hook(e,t){if(this.reset(),this._ident=e,this._active=this._handlers[e]||pt,!this._active.length)this._handlerFb(this._ident,"HOOK",t);else for(let i=this._active.length-1;i>=0;i--)this._active[i].hook(t)}put(e,t,i){if(!this._active.length)this._handlerFb(this._ident,"PUT",ri(e,t,i));else for(let s=this._active.length-1;s>=0;s--)this._active[s].put(e,t,i)}unhook(e,t=!0){if(!this._active.length)this._handlerFb(this._ident,"UNHOOK",e);else{let i=!1,s=this._active.length-1,r=!1;if(this._stack.paused&&(s=this._stack.loopPosition-1,i=t,r=this._stack.fallThrough,this._stack.paused=!1),!r&&i===!1){for(;s>=0&&(i=this._active[s].unhook(e),i!==!0);s--)if(i instanceof Promise)return this._stack.paused=!0,this._stack.loopPosition=s,this._stack.fallThrough=!1,i;s--}for(;s>=0;s--)if(i=this._active[s].unhook(!1),i instanceof Promise)return this._stack.paused=!0,this._stack.loopPosition=s,this._stack.fallThrough=!0,i}this._active=pt,this._ident=0}},bt=new kn;bt.addParam(0);var _r=class{constructor(e){this._handler=e,this._data="",this._params=bt,this._hitLimit=!1}hook(e){this._params=e.length>1||e.params[0]?e.clone():bt,this._data="",this._hitLimit=!1}put(e,t,i){this._hitLimit||(this._data+=ri(e,t,i),this._data.length>1e7&&(this._data="",this._hitLimit=!0))}unhook(e){let t=!1;if(this._hitLimit)t=!1;else if(e&&(t=this._handler(this._data,this._params),t instanceof Promise))return t.then(i=>(this._params=bt,this._data="",this._hitLimit=!1,i));return this._params=bt,this._data="",this._hitLimit=!1,t}},Ia=class{constructor(e){this.table=new Uint8Array(e)}setDefault(e,t){this.table.fill(e<<4|t)}add(e,t,i,s){this.table[t<<8|e]=i<<4|s}addMany(e,t,i,s){for(let r=0;r<e.length;r++)this.table[t<<8|e[r]]=i<<4|s}},Se=160,Na=(function(){let e=new Ia(4095),t=Array.apply(null,Array(256)).map((a,l)=>l),i=(a,l)=>t.slice(a,l),s=i(32,127),r=i(0,24);r.push(25),r.push.apply(r,i(28,32));let n=i(0,14),o;e.setDefault(1,0),e.addMany(s,0,2,0);for(o in n)e.addMany([24,26,153,154],o,3,0),e.addMany(i(128,144),o,3,0),e.addMany(i(144,152),o,3,0),e.add(156,o,0,0),e.add(27,o,11,1),e.add(157,o,4,8),e.addMany([152,158,159],o,0,7),e.add(155,o,11,3),e.add(144,o,11,9);return e.addMany(r,0,3,0),e.addMany(r,1,3,1),e.add(127,1,0,1),e.addMany(r,8,0,8),e.addMany(r,3,3,3),e.add(127,3,0,3),e.addMany(r,4,3,4),e.add(127,4,0,4),e.addMany(r,6,3,6),e.addMany(r,5,3,5),e.add(127,5,0,5),e.addMany(r,2,3,2),e.add(127,2,0,2),e.add(93,1,4,8),e.addMany(s,8,5,8),e.add(127,8,5,8),e.addMany([156,27,24,26,7],8,6,0),e.addMany(i(28,32),8,0,8),e.addMany([88,94,95],1,0,7),e.addMany(s,7,0,7),e.addMany(r,7,0,7),e.add(156,7,0,0),e.add(127,7,0,7),e.add(91,1,11,3),e.addMany(i(64,127),3,7,0),e.addMany(i(48,60),3,8,4),e.addMany([60,61,62,63],3,9,4),e.addMany(i(48,60),4,8,4),e.addMany(i(64,127),4,7,0),e.addMany([60,61,62,63],4,0,6),e.addMany(i(32,64),6,0,6),e.add(127,6,0,6),e.addMany(i(64,127),6,0,0),e.addMany(i(32,48),3,9,5),e.addMany(i(32,48),5,9,5),e.addMany(i(48,64),5,0,6),e.addMany(i(64,127),5,7,0),e.addMany(i(32,48),4,9,5),e.addMany(i(32,48),1,9,2),e.addMany(i(32,48),2,9,2),e.addMany(i(48,127),2,10,0),e.addMany(i(48,80),1,10,0),e.addMany(i(81,88),1,10,0),e.addMany([89,90,92],1,10,0),e.addMany(i(96,127),1,10,0),e.add(80,1,11,9),e.addMany(r,9,0,9),e.add(127,9,0,9),e.addMany(i(28,32),9,0,9),e.addMany(i(32,48),9,9,12),e.addMany(i(48,60),9,8,10),e.addMany([60,61,62,63],9,9,10),e.addMany(r,11,0,11),e.addMany(i(32,128),11,0,11),e.addMany(i(28,32),11,0,11),e.addMany(r,10,0,10),e.add(127,10,0,10),e.addMany(i(28,32),10,0,10),e.addMany(i(48,60),10,8,10),e.addMany([60,61,62,63],10,0,11),e.addMany(i(32,48),10,9,12),e.addMany(r,12,0,12),e.add(127,12,0,12),e.addMany(i(28,32),12,0,12),e.addMany(i(32,48),12,9,12),e.addMany(i(48,64),12,0,11),e.addMany(i(64,127),12,12,13),e.addMany(i(64,127),10,12,13),e.addMany(i(64,127),9,12,13),e.addMany(r,13,13,13),e.addMany(s,13,13,13),e.add(127,13,0,13),e.addMany([27,156,24,26],13,14,0),e.add(Se,0,2,0),e.add(Se,8,5,8),e.add(Se,6,0,6),e.add(Se,11,0,11),e.add(Se,13,13,13),e})(),Ha=class extends R{constructor(e=Na){super(),this._transitions=e,this._parseStack={state:0,handlers:[],handlerPos:0,transition:0,chunkPos:0},this.initialState=0,this.currentState=this.initialState,this._params=new kn,this._params.addParam(0),this._collect=0,this.precedingJoinState=0,this._printHandlerFb=(t,i,s)=>{},this._executeHandlerFb=t=>{},this._csiHandlerFb=(t,i)=>{},this._escHandlerFb=t=>{},this._errorHandlerFb=t=>t,this._printHandler=this._printHandlerFb,this._executeHandlers=Object.create(null),this._csiHandlers=Object.create(null),this._escHandlers=Object.create(null),this._register(W(()=>{this._csiHandlers=Object.create(null),this._executeHandlers=Object.create(null),this._escHandlers=Object.create(null)})),this._oscParser=this._register(new Aa),this._dcsParser=this._register(new Oa),this._errorHandler=this._errorHandlerFb,this.registerEscHandler({final:"\\"},()=>!0)}_identifier(e,t=[64,126]){let i=0;if(e.prefix){if(e.prefix.length>1)throw new Error("only one byte as prefix supported");if(i=e.prefix.charCodeAt(0),i&&60>i||i>63)throw new Error("prefix must be in range 0x3c .. 0x3f")}if(e.intermediates){if(e.intermediates.length>2)throw new Error("only two bytes as intermediates are supported");for(let r=0;r<e.intermediates.length;++r){let n=e.intermediates.charCodeAt(r);if(32>n||n>47)throw new Error("intermediate must be in range 0x20 .. 0x2f");i<<=8,i|=n}}if(e.final.length!==1)throw new Error("final must be a single byte");let s=e.final.charCodeAt(0);if(t[0]>s||s>t[1])throw new Error(`final must be in range ${t[0]} .. ${t[1]}`);return i<<=8,i|=s,i}identToString(e){let t=[];for(;e;)t.push(String.fromCharCode(e&255)),e>>=8;return t.reverse().join("")}setPrintHandler(e){this._printHandler=e}clearPrintHandler(){this._printHandler=this._printHandlerFb}registerEscHandler(e,t){let i=this._identifier(e,[48,126]);this._escHandlers[i]===void 0&&(this._escHandlers[i]=[]);let s=this._escHandlers[i];return s.push(t),{dispose:()=>{let r=s.indexOf(t);r!==-1&&s.splice(r,1)}}}clearEscHandler(e){this._escHandlers[this._identifier(e,[48,126])]&&delete this._escHandlers[this._identifier(e,[48,126])]}setEscHandlerFallback(e){this._escHandlerFb=e}setExecuteHandler(e,t){this._executeHandlers[e.charCodeAt(0)]=t}clearExecuteHandler(e){this._executeHandlers[e.charCodeAt(0)]&&delete this._executeHandlers[e.charCodeAt(0)]}setExecuteHandlerFallback(e){this._executeHandlerFb=e}registerCsiHandler(e,t){let i=this._identifier(e);this._csiHandlers[i]===void 0&&(this._csiHandlers[i]=[]);let s=this._csiHandlers[i];return s.push(t),{dispose:()=>{let r=s.indexOf(t);r!==-1&&s.splice(r,1)}}}clearCsiHandler(e){this._csiHandlers[this._identifier(e)]&&delete this._csiHandlers[this._identifier(e)]}setCsiHandlerFallback(e){this._csiHandlerFb=e}registerDcsHandler(e,t){return this._dcsParser.registerHandler(this._identifier(e),t)}clearDcsHandler(e){this._dcsParser.clearHandler(this._identifier(e))}setDcsHandlerFallback(e){this._dcsParser.setHandlerFallback(e)}registerOscHandler(e,t){return this._oscParser.registerHandler(e,t)}clearOscHandler(e){this._oscParser.clearHandler(e)}setOscHandlerFallback(e){this._oscParser.setHandlerFallback(e)}setErrorHandler(e){this._errorHandler=e}clearErrorHandler(){this._errorHandler=this._errorHandlerFb}reset(){this.currentState=this.initialState,this._oscParser.reset(),this._dcsParser.reset(),this._params.reset(),this._params.addParam(0),this._collect=0,this.precedingJoinState=0,this._parseStack.state!==0&&(this._parseStack.state=2,this._parseStack.handlers=[])}_preserveStack(e,t,i,s,r){this._parseStack.state=e,this._parseStack.handlers=t,this._parseStack.handlerPos=i,this._parseStack.transition=s,this._parseStack.chunkPos=r}parse(e,t,i){let s=0,r=0,n=0,o;if(this._parseStack.state)if(this._parseStack.state===2)this._parseStack.state=0,n=this._parseStack.chunkPos+1;else{if(i===void 0||this._parseStack.state===1)throw this._parseStack.state=1,new Error("improper continuation due to previous async handler, giving up parsing");let a=this._parseStack.handlers,l=this._parseStack.handlerPos-1;switch(this._parseStack.state){case 3:if(i===!1&&l>-1){for(;l>=0&&(o=a[l](this._params),o!==!0);l--)if(o instanceof Promise)return this._parseStack.handlerPos=l,o}this._parseStack.handlers=[];break;case 4:if(i===!1&&l>-1){for(;l>=0&&(o=a[l](),o!==!0);l--)if(o instanceof Promise)return this._parseStack.handlerPos=l,o}this._parseStack.handlers=[];break;case 6:if(s=e[this._parseStack.chunkPos],o=this._dcsParser.unhook(s!==24&&s!==26,i),o)return o;s===27&&(this._parseStack.transition|=1),this._params.reset(),this._params.addParam(0),this._collect=0;break;case 5:if(s=e[this._parseStack.chunkPos],o=this._oscParser.end(s!==24&&s!==26,i),o)return o;s===27&&(this._parseStack.transition|=1),this._params.reset(),this._params.addParam(0),this._collect=0;break}this._parseStack.state=0,n=this._parseStack.chunkPos+1,this.precedingJoinState=0,this.currentState=this._parseStack.transition&15}for(let a=n;a<t;++a){switch(s=e[a],r=this._transitions.table[this.currentState<<8|(s<160?s:Se)],r>>4){case 2:for(let u=a+1;;++u){if(u>=t||(s=e[u])<32||s>126&&s<Se){this._printHandler(e,a,u),a=u-1;break}if(++u>=t||(s=e[u])<32||s>126&&s<Se){this._printHandler(e,a,u),a=u-1;break}if(++u>=t||(s=e[u])<32||s>126&&s<Se){this._printHandler(e,a,u),a=u-1;break}if(++u>=t||(s=e[u])<32||s>126&&s<Se){this._printHandler(e,a,u),a=u-1;break}}break;case 3:this._executeHandlers[s]?this._executeHandlers[s]():this._executeHandlerFb(s),this.precedingJoinState=0;break;case 0:break;case 1:if(this._errorHandler({position:a,code:s,currentState:this.currentState,collect:this._collect,params:this._params,abort:!1}).abort)return;break;case 7:let l=this._csiHandlers[this._collect<<8|s],h=l?l.length-1:-1;for(;h>=0&&(o=l[h](this._params),o!==!0);h--)if(o instanceof Promise)return this._preserveStack(3,l,h,r,a),o;h<0&&this._csiHandlerFb(this._collect<<8|s,this._params),this.precedingJoinState=0;break;case 8:do switch(s){case 59:this._params.addParam(0);break;case 58:this._params.addSubParam(-1);break;default:this._params.addDigit(s-48)}while(++a<t&&(s=e[a])>47&&s<60);a--;break;case 9:this._collect<<=8,this._collect|=s;break;case 10:let d=this._escHandlers[this._collect<<8|s],c=d?d.length-1:-1;for(;c>=0&&(o=d[c](),o!==!0);c--)if(o instanceof Promise)return this._preserveStack(4,d,c,r,a),o;c<0&&this._escHandlerFb(this._collect<<8|s),this.precedingJoinState=0;break;case 11:this._params.reset(),this._params.addParam(0),this._collect=0;break;case 12:this._dcsParser.hook(this._collect<<8|s,this._params);break;case 13:for(let u=a+1;;++u)if(u>=t||(s=e[u])===24||s===26||s===27||s>127&&s<Se){this._dcsParser.put(e,a,u),a=u-1;break}break;case 14:if(o=this._dcsParser.unhook(s!==24&&s!==26),o)return this._preserveStack(6,[],0,r,a),o;s===27&&(r|=1),this._params.reset(),this._params.addParam(0),this._collect=0,this.precedingJoinState=0;break;case 4:this._oscParser.start();break;case 5:for(let u=a+1;;u++)if(u>=t||(s=e[u])<32||s>127&&s<Se){this._oscParser.put(e,a,u),a=u-1;break}break;case 6:if(o=this._oscParser.end(s!==24&&s!==26),o)return this._preserveStack(5,[],0,r,a),o;s===27&&(r|=1),this._params.reset(),this._params.addParam(0),this._collect=0,this.precedingJoinState=0;break}this.currentState=r&15}}},Wa=/^([\da-f])\/([\da-f])\/([\da-f])$|^([\da-f]{2})\/([\da-f]{2})\/([\da-f]{2})$|^([\da-f]{3})\/([\da-f]{3})\/([\da-f]{3})$|^([\da-f]{4})\/([\da-f]{4})\/([\da-f]{4})$/,za=/^[\da-f]+$/;function ur(e){if(!e)return;let t=e.toLowerCase();if(t.indexOf("rgb:")===0){t=t.slice(4);let i=Wa.exec(t);if(i){let s=i[1]?15:i[4]?255:i[7]?4095:65535;return[Math.round(parseInt(i[1]||i[4]||i[7]||i[10],16)/s*255),Math.round(parseInt(i[2]||i[5]||i[8]||i[11],16)/s*255),Math.round(parseInt(i[3]||i[6]||i[9]||i[12],16)/s*255)]}}else if(t.indexOf("#")===0&&(t=t.slice(1),za.exec(t)&&[3,6,9,12].includes(t.length))){let i=t.length/3,s=[0,0,0];for(let r=0;r<3;++r){let n=parseInt(t.slice(i*r,i*r+i),16);s[r]=i===1?n<<4:i===2?n:i===3?n>>4:n>>8}return s}}function Ei(e,t){let i=e.toString(16),s=i.length<2?"0"+i:i;switch(t){case 4:return i[0];case 8:return s;case 12:return(s+s).slice(0,3);default:return s+s}}function Fa(e,t=16){let[i,s,r]=e;return`rgb:${Ei(i,t)}/${Ei(s,t)}/${Ei(r,t)}`}var $a={"(":0,")":1,"*":2,"+":3,"-":1,".":2},Ke=131072,fr=10;function pr(e,t){if(e>24)return t.setWinLines||!1;switch(e){case 1:return!!t.restoreWin;case 2:return!!t.minimizeWin;case 3:return!!t.setWinPosition;case 4:return!!t.setWinSizePixels;case 5:return!!t.raiseWin;case 6:return!!t.lowerWin;case 7:return!!t.refreshWin;case 8:return!!t.setWinSizeChars;case 9:return!!t.maximizeWin;case 10:return!!t.fullscreenWin;case 11:return!!t.getWinState;case 13:return!!t.getWinPosition;case 14:return!!t.getWinSizePixels;case 15:return!!t.getScreenSizePixels;case 16:return!!t.getCellSizePixels;case 18:return!!t.getWinSizeChars;case 19:return!!t.getScreenSizeChars;case 20:return!!t.getIconTitle;case 21:return!!t.getWinTitle;case 22:return!!t.pushTitle;case 23:return!!t.popTitle;case 24:return!!t.setWinLines}return!1}var gr=5e3,vr=0,Ka=class extends R{constructor(e,t,i,s,r,n,o,a,l=new Ha){super(),this._bufferService=e,this._charsetService=t,this._coreService=i,this._logService=s,this._optionsService=r,this._oscLinkService=n,this._coreMouseService=o,this._unicodeService=a,this._parser=l,this._parseBuffer=new Uint32Array(4096),this._stringDecoder=new Tn,this._utf8Decoder=new An,this._windowTitle="",this._iconName="",this._windowTitleStack=[],this._iconNameStack=[],this._curAttrData=Y.clone(),this._eraseAttrDataInternal=Y.clone(),this._onRequestBell=this._register(new v),this.onRequestBell=this._onRequestBell.event,this._onRequestRefreshRows=this._register(new v),this.onRequestRefreshRows=this._onRequestRefreshRows.event,this._onRequestReset=this._register(new v),this.onRequestReset=this._onRequestReset.event,this._onRequestSendFocus=this._register(new v),this.onRequestSendFocus=this._onRequestSendFocus.event,this._onRequestSyncScrollBar=this._register(new v),this.onRequestSyncScrollBar=this._onRequestSyncScrollBar.event,this._onRequestWindowsOptionsReport=this._register(new v),this.onRequestWindowsOptionsReport=this._onRequestWindowsOptionsReport.event,this._onA11yChar=this._register(new v),this.onA11yChar=this._onA11yChar.event,this._onA11yTab=this._register(new v),this.onA11yTab=this._onA11yTab.event,this._onCursorMove=this._register(new v),this.onCursorMove=this._onCursorMove.event,this._onLineFeed=this._register(new v),this.onLineFeed=this._onLineFeed.event,this._onScroll=this._register(new v),this.onScroll=this._onScroll.event,this._onTitleChange=this._register(new v),this.onTitleChange=this._onTitleChange.event,this._onColor=this._register(new v),this.onColor=this._onColor.event,this._parseStack={paused:!1,cursorStartX:0,cursorStartY:0,decodedLength:0,position:0},this._specialColors=[256,257,258],this._register(this._parser),this._dirtyRowTracker=new ls(this._bufferService),this._activeBuffer=this._bufferService.buffer,this._register(this._bufferService.buffers.onBufferActivate(h=>this._activeBuffer=h.activeBuffer)),this._parser.setCsiHandlerFallback((h,d)=>{this._logService.debug("Unknown CSI code: ",{identifier:this._parser.identToString(h),params:d.toArray()})}),this._parser.setEscHandlerFallback(h=>{this._logService.debug("Unknown ESC code: ",{identifier:this._parser.identToString(h)})}),this._parser.setExecuteHandlerFallback(h=>{this._logService.debug("Unknown EXECUTE code: ",{code:h})}),this._parser.setOscHandlerFallback((h,d,c)=>{this._logService.debug("Unknown OSC code: ",{identifier:h,action:d,data:c})}),this._parser.setDcsHandlerFallback((h,d,c)=>{d==="HOOK"&&(c=c.toArray()),this._logService.debug("Unknown DCS code: ",{identifier:this._parser.identToString(h),action:d,payload:c})}),this._parser.setPrintHandler((h,d,c)=>this.print(h,d,c)),this._parser.registerCsiHandler({final:"@"},h=>this.insertChars(h)),this._parser.registerCsiHandler({intermediates:" ",final:"@"},h=>this.scrollLeft(h)),this._parser.registerCsiHandler({final:"A"},h=>this.cursorUp(h)),this._parser.registerCsiHandler({intermediates:" ",final:"A"},h=>this.scrollRight(h)),this._parser.registerCsiHandler({final:"B"},h=>this.cursorDown(h)),this._parser.registerCsiHandler({final:"C"},h=>this.cursorForward(h)),this._parser.registerCsiHandler({final:"D"},h=>this.cursorBackward(h)),this._parser.registerCsiHandler({final:"E"},h=>this.cursorNextLine(h)),this._parser.registerCsiHandler({final:"F"},h=>this.cursorPrecedingLine(h)),this._parser.registerCsiHandler({final:"G"},h=>this.cursorCharAbsolute(h)),this._parser.registerCsiHandler({final:"H"},h=>this.cursorPosition(h)),this._parser.registerCsiHandler({final:"I"},h=>this.cursorForwardTab(h)),this._parser.registerCsiHandler({final:"J"},h=>this.eraseInDisplay(h,!1)),this._parser.registerCsiHandler({prefix:"?",final:"J"},h=>this.eraseInDisplay(h,!0)),this._parser.registerCsiHandler({final:"K"},h=>this.eraseInLine(h,!1)),this._parser.registerCsiHandler({prefix:"?",final:"K"},h=>this.eraseInLine(h,!0)),this._parser.registerCsiHandler({final:"L"},h=>this.insertLines(h)),this._parser.registerCsiHandler({final:"M"},h=>this.deleteLines(h)),this._parser.registerCsiHandler({final:"P"},h=>this.deleteChars(h)),this._parser.registerCsiHandler({final:"S"},h=>this.scrollUp(h)),this._parser.registerCsiHandler({final:"T"},h=>this.scrollDown(h)),this._parser.registerCsiHandler({final:"X"},h=>this.eraseChars(h)),this._parser.registerCsiHandler({final:"Z"},h=>this.cursorBackwardTab(h)),this._parser.registerCsiHandler({final:"`"},h=>this.charPosAbsolute(h)),this._parser.registerCsiHandler({final:"a"},h=>this.hPositionRelative(h)),this._parser.registerCsiHandler({final:"b"},h=>this.repeatPrecedingCharacter(h)),this._parser.registerCsiHandler({final:"c"},h=>this.sendDeviceAttributesPrimary(h)),this._parser.registerCsiHandler({prefix:">",final:"c"},h=>this.sendDeviceAttributesSecondary(h)),this._parser.registerCsiHandler({final:"d"},h=>this.linePosAbsolute(h)),this._parser.registerCsiHandler({final:"e"},h=>this.vPositionRelative(h)),this._parser.registerCsiHandler({final:"f"},h=>this.hVPosition(h)),this._parser.registerCsiHandler({final:"g"},h=>this.tabClear(h)),this._parser.registerCsiHandler({final:"h"},h=>this.setMode(h)),this._parser.registerCsiHandler({prefix:"?",final:"h"},h=>this.setModePrivate(h)),this._parser.registerCsiHandler({final:"l"},h=>this.resetMode(h)),this._parser.registerCsiHandler({prefix:"?",final:"l"},h=>this.resetModePrivate(h)),this._parser.registerCsiHandler({final:"m"},h=>this.charAttributes(h)),this._parser.registerCsiHandler({final:"n"},h=>this.deviceStatus(h)),this._parser.registerCsiHandler({prefix:"?",final:"n"},h=>this.deviceStatusPrivate(h)),this._parser.registerCsiHandler({intermediates:"!",final:"p"},h=>this.softReset(h)),this._parser.registerCsiHandler({intermediates:" ",final:"q"},h=>this.setCursorStyle(h)),this._parser.registerCsiHandler({final:"r"},h=>this.setScrollRegion(h)),this._parser.registerCsiHandler({final:"s"},h=>this.saveCursor(h)),this._parser.registerCsiHandler({final:"t"},h=>this.windowOptions(h)),this._parser.registerCsiHandler({final:"u"},h=>this.restoreCursor(h)),this._parser.registerCsiHandler({intermediates:"'",final:"}"},h=>this.insertColumns(h)),this._parser.registerCsiHandler({intermediates:"'",final:"~"},h=>this.deleteColumns(h)),this._parser.registerCsiHandler({intermediates:'"',final:"q"},h=>this.selectProtected(h)),this._parser.registerCsiHandler({intermediates:"$",final:"p"},h=>this.requestMode(h,!0)),this._parser.registerCsiHandler({prefix:"?",intermediates:"$",final:"p"},h=>this.requestMode(h,!1)),this._parser.setExecuteHandler(g.BEL,()=>this.bell()),this._parser.setExecuteHandler(g.LF,()=>this.lineFeed()),this._parser.setExecuteHandler(g.VT,()=>this.lineFeed()),this._parser.setExecuteHandler(g.FF,()=>this.lineFeed()),this._parser.setExecuteHandler(g.CR,()=>this.carriageReturn()),this._parser.setExecuteHandler(g.BS,()=>this.backspace()),this._parser.setExecuteHandler(g.HT,()=>this.tab()),this._parser.setExecuteHandler(g.SO,()=>this.shiftOut()),this._parser.setExecuteHandler(g.SI,()=>this.shiftIn()),this._parser.setExecuteHandler(Vt.IND,()=>this.index()),this._parser.setExecuteHandler(Vt.NEL,()=>this.nextLine()),this._parser.setExecuteHandler(Vt.HTS,()=>this.tabSet()),this._parser.registerOscHandler(0,new fe(h=>(this.setTitle(h),this.setIconName(h),!0))),this._parser.registerOscHandler(1,new fe(h=>this.setIconName(h))),this._parser.registerOscHandler(2,new fe(h=>this.setTitle(h))),this._parser.registerOscHandler(4,new fe(h=>this.setOrReportIndexedColor(h))),this._parser.registerOscHandler(8,new fe(h=>this.setHyperlink(h))),this._parser.registerOscHandler(10,new fe(h=>this.setOrReportFgColor(h))),this._parser.registerOscHandler(11,new fe(h=>this.setOrReportBgColor(h))),this._parser.registerOscHandler(12,new fe(h=>this.setOrReportCursorColor(h))),this._parser.registerOscHandler(104,new fe(h=>this.restoreIndexedColor(h))),this._parser.registerOscHandler(110,new fe(h=>this.restoreFgColor(h))),this._parser.registerOscHandler(111,new fe(h=>this.restoreBgColor(h))),this._parser.registerOscHandler(112,new fe(h=>this.restoreCursorColor(h))),this._parser.registerEscHandler({final:"7"},()=>this.saveCursor()),this._parser.registerEscHandler({final:"8"},()=>this.restoreCursor()),this._parser.registerEscHandler({final:"D"},()=>this.index()),this._parser.registerEscHandler({final:"E"},()=>this.nextLine()),this._parser.registerEscHandler({final:"H"},()=>this.tabSet()),this._parser.registerEscHandler({final:"M"},()=>this.reverseIndex()),this._parser.registerEscHandler({final:"="},()=>this.keypadApplicationMode()),this._parser.registerEscHandler({final:">"},()=>this.keypadNumericMode()),this._parser.registerEscHandler({final:"c"},()=>this.fullReset()),this._parser.registerEscHandler({final:"n"},()=>this.setgLevel(2)),this._parser.registerEscHandler({final:"o"},()=>this.setgLevel(3)),this._parser.registerEscHandler({final:"|"},()=>this.setgLevel(3)),this._parser.registerEscHandler({final:"}"},()=>this.setgLevel(2)),this._parser.registerEscHandler({final:"~"},()=>this.setgLevel(1)),this._parser.registerEscHandler({intermediates:"%",final:"@"},()=>this.selectDefaultCharset()),this._parser.registerEscHandler({intermediates:"%",final:"G"},()=>this.selectDefaultCharset());for(let h in J)this._parser.registerEscHandler({intermediates:"(",final:h},()=>this.selectCharset("("+h)),this._parser.registerEscHandler({intermediates:")",final:h},()=>this.selectCharset(")"+h)),this._parser.registerEscHandler({intermediates:"*",final:h},()=>this.selectCharset("*"+h)),this._parser.registerEscHandler({intermediates:"+",final:h},()=>this.selectCharset("+"+h)),this._parser.registerEscHandler({intermediates:"-",final:h},()=>this.selectCharset("-"+h)),this._parser.registerEscHandler({intermediates:".",final:h},()=>this.selectCharset("."+h)),this._parser.registerEscHandler({intermediates:"/",final:h},()=>this.selectCharset("/"+h));this._parser.registerEscHandler({intermediates:"#",final:"8"},()=>this.screenAlignmentPattern()),this._parser.setErrorHandler(h=>(this._logService.error("Parsing error: ",h),h)),this._parser.registerDcsHandler({intermediates:"$",final:"q"},new _r((h,d)=>this.requestStatusString(h,d)))}getAttrData(){return this._curAttrData}_preserveStack(e,t,i,s){this._parseStack.paused=!0,this._parseStack.cursorStartX=e,this._parseStack.cursorStartY=t,this._parseStack.decodedLength=i,this._parseStack.position=s}_logSlowResolvingAsync(e){this._logService.logLevel<=3&&Promise.race([e,new Promise((t,i)=>setTimeout(()=>i("#SLOW_TIMEOUT"),gr))]).catch(t=>{if(t!=="#SLOW_TIMEOUT")throw t;console.warn(`async parser handler taking longer than ${gr} ms`)})}_getCurrentLinkId(){return this._curAttrData.extended.urlId}parse(e,t){let i,s=this._activeBuffer.x,r=this._activeBuffer.y,n=0,o=this._parseStack.paused;if(o){if(i=this._parser.parse(this._parseBuffer,this._parseStack.decodedLength,t))return this._logSlowResolvingAsync(i),i;s=this._parseStack.cursorStartX,r=this._parseStack.cursorStartY,this._parseStack.paused=!1,e.length>Ke&&(n=this._parseStack.position+Ke)}if(this._logService.logLevel<=1&&this._logService.debug(`parsing data ${typeof e=="string"?` "${e}"`:` "${Array.prototype.map.call(e,h=>String.fromCharCode(h)).join("")}"`}`),this._logService.logLevel===0&&this._logService.trace("parsing data (codes)",typeof e=="string"?e.split("").map(h=>h.charCodeAt(0)):e),this._parseBuffer.length<e.length&&this._parseBuffer.length<Ke&&(this._parseBuffer=new Uint32Array(Math.min(e.length,Ke))),o||this._dirtyRowTracker.clearRange(),e.length>Ke)for(let h=n;h<e.length;h+=Ke){let d=h+Ke<e.length?h+Ke:e.length,c=typeof e=="string"?this._stringDecoder.decode(e.substring(h,d),this._parseBuffer):this._utf8Decoder.decode(e.subarray(h,d),this._parseBuffer);if(i=this._parser.parse(this._parseBuffer,c))return this._preserveStack(s,r,c,h),this._logSlowResolvingAsync(i),i}else if(!o){let h=typeof e=="string"?this._stringDecoder.decode(e,this._parseBuffer):this._utf8Decoder.decode(e,this._parseBuffer);if(i=this._parser.parse(this._parseBuffer,h))return this._preserveStack(s,r,h,0),this._logSlowResolvingAsync(i),i}(this._activeBuffer.x!==s||this._activeBuffer.y!==r)&&this._onCursorMove.fire();let a=this._dirtyRowTracker.end+(this._bufferService.buffer.ybase-this._bufferService.buffer.ydisp),l=this._dirtyRowTracker.start+(this._bufferService.buffer.ybase-this._bufferService.buffer.ydisp);l<this._bufferService.rows&&this._onRequestRefreshRows.fire({start:Math.min(l,this._bufferService.rows-1),end:Math.min(a,this._bufferService.rows-1)})}print(e,t,i){let s,r,n=this._charsetService.charset,o=this._optionsService.rawOptions.screenReaderMode,a=this._bufferService.cols,l=this._coreService.decPrivateModes.wraparound,h=this._coreService.modes.insertMode,d=this._curAttrData,c=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y);this._dirtyRowTracker.markDirty(this._activeBuffer.y),this._activeBuffer.x&&i-t>0&&c.getWidth(this._activeBuffer.x-1)===2&&c.setCellFromCodepoint(this._activeBuffer.x-1,0,1,d);let u=this._parser.precedingJoinState;for(let f=t;f<i;++f){if(s=e[f],s<127&&n){let D=n[String.fromCharCode(s)];D&&(s=D.charCodeAt(0))}let _=this._unicodeService.charProperties(s,u);r=Je.extractWidth(_);let p=Je.extractShouldJoin(_),C=p?Je.extractWidth(u):0;if(u=_,o&&this._onA11yChar.fire(Ue(s)),this._getCurrentLinkId()&&this._oscLinkService.addLineToLink(this._getCurrentLinkId(),this._activeBuffer.ybase+this._activeBuffer.y),this._activeBuffer.x+r-C>a){if(l){let D=c,I=this._activeBuffer.x-C;for(this._activeBuffer.x=C,this._activeBuffer.y++,this._activeBuffer.y===this._activeBuffer.scrollBottom+1?(this._activeBuffer.y--,this._bufferService.scroll(this._eraseAttrData(),!0)):(this._activeBuffer.y>=this._bufferService.rows&&(this._activeBuffer.y=this._bufferService.rows-1),this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y).isWrapped=!0),c=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y),C>0&&c instanceof St&&c.copyCellsFrom(D,I,0,C,!1);I<a;)D.setCellFromCodepoint(I++,0,1,d)}else if(this._activeBuffer.x=a-1,r===2)continue}if(p&&this._activeBuffer.x){let D=c.getWidth(this._activeBuffer.x-1)?1:2;c.addCodepointToCell(this._activeBuffer.x-D,s,r);for(let I=r-C;--I>=0;)c.setCellFromCodepoint(this._activeBuffer.x++,0,0,d);continue}if(h&&(c.insertCells(this._activeBuffer.x,r-C,this._activeBuffer.getNullCell(d)),c.getWidth(a-1)===2&&c.setCellFromCodepoint(a-1,0,1,d)),c.setCellFromCodepoint(this._activeBuffer.x++,s,r,d),r>0)for(;--r;)c.setCellFromCodepoint(this._activeBuffer.x++,0,0,d)}this._parser.precedingJoinState=u,this._activeBuffer.x<a&&i-t>0&&c.getWidth(this._activeBuffer.x)===0&&!c.hasContent(this._activeBuffer.x)&&c.setCellFromCodepoint(this._activeBuffer.x,0,1,d),this._dirtyRowTracker.markDirty(this._activeBuffer.y)}registerCsiHandler(e,t){return e.final==="t"&&!e.prefix&&!e.intermediates?this._parser.registerCsiHandler(e,i=>pr(i.params[0],this._optionsService.rawOptions.windowOptions)?t(i):!0):this._parser.registerCsiHandler(e,t)}registerDcsHandler(e,t){return this._parser.registerDcsHandler(e,new _r(t))}registerEscHandler(e,t){return this._parser.registerEscHandler(e,t)}registerOscHandler(e,t){return this._parser.registerOscHandler(e,new fe(t))}bell(){return this._onRequestBell.fire(),!0}lineFeed(){return this._dirtyRowTracker.markDirty(this._activeBuffer.y),this._optionsService.rawOptions.convertEol&&(this._activeBuffer.x=0),this._activeBuffer.y++,this._activeBuffer.y===this._activeBuffer.scrollBottom+1?(this._activeBuffer.y--,this._bufferService.scroll(this._eraseAttrData())):this._activeBuffer.y>=this._bufferService.rows?this._activeBuffer.y=this._bufferService.rows-1:this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y).isWrapped=!1,this._activeBuffer.x>=this._bufferService.cols&&this._activeBuffer.x--,this._dirtyRowTracker.markDirty(this._activeBuffer.y),this._onLineFeed.fire(),!0}carriageReturn(){return this._activeBuffer.x=0,!0}backspace(){if(!this._coreService.decPrivateModes.reverseWraparound)return this._restrictCursor(),this._activeBuffer.x>0&&this._activeBuffer.x--,!0;if(this._restrictCursor(this._bufferService.cols),this._activeBuffer.x>0)this._activeBuffer.x--;else if(this._activeBuffer.x===0&&this._activeBuffer.y>this._activeBuffer.scrollTop&&this._activeBuffer.y<=this._activeBuffer.scrollBottom&&this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y)?.isWrapped){this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y).isWrapped=!1,this._activeBuffer.y--,this._activeBuffer.x=this._bufferService.cols-1;let e=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y);e.hasWidth(this._activeBuffer.x)&&!e.hasContent(this._activeBuffer.x)&&this._activeBuffer.x--}return this._restrictCursor(),!0}tab(){if(this._activeBuffer.x>=this._bufferService.cols)return!0;let e=this._activeBuffer.x;return this._activeBuffer.x=this._activeBuffer.nextStop(),this._optionsService.rawOptions.screenReaderMode&&this._onA11yTab.fire(this._activeBuffer.x-e),!0}shiftOut(){return this._charsetService.setgLevel(1),!0}shiftIn(){return this._charsetService.setgLevel(0),!0}_restrictCursor(e=this._bufferService.cols-1){this._activeBuffer.x=Math.min(e,Math.max(0,this._activeBuffer.x)),this._activeBuffer.y=this._coreService.decPrivateModes.origin?Math.min(this._activeBuffer.scrollBottom,Math.max(this._activeBuffer.scrollTop,this._activeBuffer.y)):Math.min(this._bufferService.rows-1,Math.max(0,this._activeBuffer.y)),this._dirtyRowTracker.markDirty(this._activeBuffer.y)}_setCursor(e,t){this._dirtyRowTracker.markDirty(this._activeBuffer.y),this._coreService.decPrivateModes.origin?(this._activeBuffer.x=e,this._activeBuffer.y=this._activeBuffer.scrollTop+t):(this._activeBuffer.x=e,this._activeBuffer.y=t),this._restrictCursor(),this._dirtyRowTracker.markDirty(this._activeBuffer.y)}_moveCursor(e,t){this._restrictCursor(),this._setCursor(this._activeBuffer.x+e,this._activeBuffer.y+t)}cursorUp(e){let t=this._activeBuffer.y-this._activeBuffer.scrollTop;return t>=0?this._moveCursor(0,-Math.min(t,e.params[0]||1)):this._moveCursor(0,-(e.params[0]||1)),!0}cursorDown(e){let t=this._activeBuffer.scrollBottom-this._activeBuffer.y;return t>=0?this._moveCursor(0,Math.min(t,e.params[0]||1)):this._moveCursor(0,e.params[0]||1),!0}cursorForward(e){return this._moveCursor(e.params[0]||1,0),!0}cursorBackward(e){return this._moveCursor(-(e.params[0]||1),0),!0}cursorNextLine(e){return this.cursorDown(e),this._activeBuffer.x=0,!0}cursorPrecedingLine(e){return this.cursorUp(e),this._activeBuffer.x=0,!0}cursorCharAbsolute(e){return this._setCursor((e.params[0]||1)-1,this._activeBuffer.y),!0}cursorPosition(e){return this._setCursor(e.length>=2?(e.params[1]||1)-1:0,(e.params[0]||1)-1),!0}charPosAbsolute(e){return this._setCursor((e.params[0]||1)-1,this._activeBuffer.y),!0}hPositionRelative(e){return this._moveCursor(e.params[0]||1,0),!0}linePosAbsolute(e){return this._setCursor(this._activeBuffer.x,(e.params[0]||1)-1),!0}vPositionRelative(e){return this._moveCursor(0,e.params[0]||1),!0}hVPosition(e){return this.cursorPosition(e),!0}tabClear(e){let t=e.params[0];return t===0?delete this._activeBuffer.tabs[this._activeBuffer.x]:t===3&&(this._activeBuffer.tabs={}),!0}cursorForwardTab(e){if(this._activeBuffer.x>=this._bufferService.cols)return!0;let t=e.params[0]||1;for(;t--;)this._activeBuffer.x=this._activeBuffer.nextStop();return!0}cursorBackwardTab(e){if(this._activeBuffer.x>=this._bufferService.cols)return!0;let t=e.params[0]||1;for(;t--;)this._activeBuffer.x=this._activeBuffer.prevStop();return!0}selectProtected(e){let t=e.params[0];return t===1&&(this._curAttrData.bg|=536870912),(t===2||t===0)&&(this._curAttrData.bg&=-536870913),!0}_eraseInBufferLine(e,t,i,s=!1,r=!1){let n=this._activeBuffer.lines.get(this._activeBuffer.ybase+e);n.replaceCells(t,i,this._activeBuffer.getNullCell(this._eraseAttrData()),r),s&&(n.isWrapped=!1)}_resetBufferLine(e,t=!1){let i=this._activeBuffer.lines.get(this._activeBuffer.ybase+e);i&&(i.fill(this._activeBuffer.getNullCell(this._eraseAttrData()),t),this._bufferService.buffer.clearMarkers(this._activeBuffer.ybase+e),i.isWrapped=!1)}eraseInDisplay(e,t=!1){this._restrictCursor(this._bufferService.cols);let i;switch(e.params[0]){case 0:for(i=this._activeBuffer.y,this._dirtyRowTracker.markDirty(i),this._eraseInBufferLine(i++,this._activeBuffer.x,this._bufferService.cols,this._activeBuffer.x===0,t);i<this._bufferService.rows;i++)this._resetBufferLine(i,t);this._dirtyRowTracker.markDirty(i);break;case 1:for(i=this._activeBuffer.y,this._dirtyRowTracker.markDirty(i),this._eraseInBufferLine(i,0,this._activeBuffer.x+1,!0,t),this._activeBuffer.x+1>=this._bufferService.cols&&(this._activeBuffer.lines.get(i+1).isWrapped=!1);i--;)this._resetBufferLine(i,t);this._dirtyRowTracker.markDirty(0);break;case 2:if(this._optionsService.rawOptions.scrollOnEraseInDisplay){for(i=this._bufferService.rows,this._dirtyRowTracker.markRangeDirty(0,i-1);i--&&!this._activeBuffer.lines.get(this._activeBuffer.ybase+i)?.getTrimmedLength(););for(;i>=0;i--)this._bufferService.scroll(this._eraseAttrData())}else{for(i=this._bufferService.rows,this._dirtyRowTracker.markDirty(i-1);i--;)this._resetBufferLine(i,t);this._dirtyRowTracker.markDirty(0)}break;case 3:let s=this._activeBuffer.lines.length-this._bufferService.rows;s>0&&(this._activeBuffer.lines.trimStart(s),this._activeBuffer.ybase=Math.max(this._activeBuffer.ybase-s,0),this._activeBuffer.ydisp=Math.max(this._activeBuffer.ydisp-s,0),this._onScroll.fire(0));break}return!0}eraseInLine(e,t=!1){switch(this._restrictCursor(this._bufferService.cols),e.params[0]){case 0:this._eraseInBufferLine(this._activeBuffer.y,this._activeBuffer.x,this._bufferService.cols,this._activeBuffer.x===0,t);break;case 1:this._eraseInBufferLine(this._activeBuffer.y,0,this._activeBuffer.x+1,!1,t);break;case 2:this._eraseInBufferLine(this._activeBuffer.y,0,this._bufferService.cols,!0,t);break}return this._dirtyRowTracker.markDirty(this._activeBuffer.y),!0}insertLines(e){this._restrictCursor();let t=e.params[0]||1;if(this._activeBuffer.y>this._activeBuffer.scrollBottom||this._activeBuffer.y<this._activeBuffer.scrollTop)return!0;let i=this._activeBuffer.ybase+this._activeBuffer.y,s=this._bufferService.rows-1-this._activeBuffer.scrollBottom,r=this._bufferService.rows-1+this._activeBuffer.ybase-s+1;for(;t--;)this._activeBuffer.lines.splice(r-1,1),this._activeBuffer.lines.splice(i,0,this._activeBuffer.getBlankLine(this._eraseAttrData()));return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.y,this._activeBuffer.scrollBottom),this._activeBuffer.x=0,!0}deleteLines(e){this._restrictCursor();let t=e.params[0]||1;if(this._activeBuffer.y>this._activeBuffer.scrollBottom||this._activeBuffer.y<this._activeBuffer.scrollTop)return!0;let i=this._activeBuffer.ybase+this._activeBuffer.y,s;for(s=this._bufferService.rows-1-this._activeBuffer.scrollBottom,s=this._bufferService.rows-1+this._activeBuffer.ybase-s;t--;)this._activeBuffer.lines.splice(i,1),this._activeBuffer.lines.splice(s,0,this._activeBuffer.getBlankLine(this._eraseAttrData()));return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.y,this._activeBuffer.scrollBottom),this._activeBuffer.x=0,!0}insertChars(e){this._restrictCursor();let t=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y);return t&&(t.insertCells(this._activeBuffer.x,e.params[0]||1,this._activeBuffer.getNullCell(this._eraseAttrData())),this._dirtyRowTracker.markDirty(this._activeBuffer.y)),!0}deleteChars(e){this._restrictCursor();let t=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y);return t&&(t.deleteCells(this._activeBuffer.x,e.params[0]||1,this._activeBuffer.getNullCell(this._eraseAttrData())),this._dirtyRowTracker.markDirty(this._activeBuffer.y)),!0}scrollUp(e){let t=e.params[0]||1;for(;t--;)this._activeBuffer.lines.splice(this._activeBuffer.ybase+this._activeBuffer.scrollTop,1),this._activeBuffer.lines.splice(this._activeBuffer.ybase+this._activeBuffer.scrollBottom,0,this._activeBuffer.getBlankLine(this._eraseAttrData()));return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom),!0}scrollDown(e){let t=e.params[0]||1;for(;t--;)this._activeBuffer.lines.splice(this._activeBuffer.ybase+this._activeBuffer.scrollBottom,1),this._activeBuffer.lines.splice(this._activeBuffer.ybase+this._activeBuffer.scrollTop,0,this._activeBuffer.getBlankLine(Y));return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom),!0}scrollLeft(e){if(this._activeBuffer.y>this._activeBuffer.scrollBottom||this._activeBuffer.y<this._activeBuffer.scrollTop)return!0;let t=e.params[0]||1;for(let i=this._activeBuffer.scrollTop;i<=this._activeBuffer.scrollBottom;++i){let s=this._activeBuffer.lines.get(this._activeBuffer.ybase+i);s.deleteCells(0,t,this._activeBuffer.getNullCell(this._eraseAttrData())),s.isWrapped=!1}return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom),!0}scrollRight(e){if(this._activeBuffer.y>this._activeBuffer.scrollBottom||this._activeBuffer.y<this._activeBuffer.scrollTop)return!0;let t=e.params[0]||1;for(let i=this._activeBuffer.scrollTop;i<=this._activeBuffer.scrollBottom;++i){let s=this._activeBuffer.lines.get(this._activeBuffer.ybase+i);s.insertCells(0,t,this._activeBuffer.getNullCell(this._eraseAttrData())),s.isWrapped=!1}return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom),!0}insertColumns(e){if(this._activeBuffer.y>this._activeBuffer.scrollBottom||this._activeBuffer.y<this._activeBuffer.scrollTop)return!0;let t=e.params[0]||1;for(let i=this._activeBuffer.scrollTop;i<=this._activeBuffer.scrollBottom;++i){let s=this._activeBuffer.lines.get(this._activeBuffer.ybase+i);s.insertCells(this._activeBuffer.x,t,this._activeBuffer.getNullCell(this._eraseAttrData())),s.isWrapped=!1}return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom),!0}deleteColumns(e){if(this._activeBuffer.y>this._activeBuffer.scrollBottom||this._activeBuffer.y<this._activeBuffer.scrollTop)return!0;let t=e.params[0]||1;for(let i=this._activeBuffer.scrollTop;i<=this._activeBuffer.scrollBottom;++i){let s=this._activeBuffer.lines.get(this._activeBuffer.ybase+i);s.deleteCells(this._activeBuffer.x,t,this._activeBuffer.getNullCell(this._eraseAttrData())),s.isWrapped=!1}return this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom),!0}eraseChars(e){this._restrictCursor();let t=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y);return t&&(t.replaceCells(this._activeBuffer.x,this._activeBuffer.x+(e.params[0]||1),this._activeBuffer.getNullCell(this._eraseAttrData())),this._dirtyRowTracker.markDirty(this._activeBuffer.y)),!0}repeatPrecedingCharacter(e){let t=this._parser.precedingJoinState;if(!t)return!0;let i=e.params[0]||1,s=Je.extractWidth(t),r=this._activeBuffer.x-s,n=this._activeBuffer.lines.get(this._activeBuffer.ybase+this._activeBuffer.y).getString(r),o=new Uint32Array(n.length*i),a=0;for(let h=0;h<n.length;){let d=n.codePointAt(h)||0;o[a++]=d,h+=d>65535?2:1}let l=a;for(let h=1;h<i;++h)o.copyWithin(l,0,a),l+=a;return this.print(o,0,l),!0}sendDeviceAttributesPrimary(e){return e.params[0]>0||(this._is("xterm")||this._is("rxvt-unicode")||this._is("screen")?this._coreService.triggerDataEvent(g.ESC+"[?1;2c"):this._is("linux")&&this._coreService.triggerDataEvent(g.ESC+"[?6c")),!0}sendDeviceAttributesSecondary(e){return e.params[0]>0||(this._is("xterm")?this._coreService.triggerDataEvent(g.ESC+"[>0;276;0c"):this._is("rxvt-unicode")?this._coreService.triggerDataEvent(g.ESC+"[>85;95;0c"):this._is("linux")?this._coreService.triggerDataEvent(e.params[0]+"c"):this._is("screen")&&this._coreService.triggerDataEvent(g.ESC+"[>83;40003;0c")),!0}_is(e){return(this._optionsService.rawOptions.termName+"").indexOf(e)===0}setMode(e){for(let t=0;t<e.length;t++)switch(e.params[t]){case 4:this._coreService.modes.insertMode=!0;break;case 20:this._optionsService.options.convertEol=!0;break}return!0}setModePrivate(e){for(let t=0;t<e.length;t++)switch(e.params[t]){case 1:this._coreService.decPrivateModes.applicationCursorKeys=!0;break;case 2:this._charsetService.setgCharset(0,Ge),this._charsetService.setgCharset(1,Ge),this._charsetService.setgCharset(2,Ge),this._charsetService.setgCharset(3,Ge);break;case 3:this._optionsService.rawOptions.windowOptions.setWinLines&&(this._bufferService.resize(132,this._bufferService.rows),this._onRequestReset.fire());break;case 6:this._coreService.decPrivateModes.origin=!0,this._setCursor(0,0);break;case 7:this._coreService.decPrivateModes.wraparound=!0;break;case 12:this._optionsService.options.cursorBlink=!0;break;case 45:this._coreService.decPrivateModes.reverseWraparound=!0;break;case 66:this._logService.debug("Serial port requested application keypad."),this._coreService.decPrivateModes.applicationKeypad=!0,this._onRequestSyncScrollBar.fire();break;case 9:this._coreMouseService.activeProtocol="X10";break;case 1e3:this._coreMouseService.activeProtocol="VT200";break;case 1002:this._coreMouseService.activeProtocol="DRAG";break;case 1003:this._coreMouseService.activeProtocol="ANY";break;case 1004:this._coreService.decPrivateModes.sendFocus=!0,this._onRequestSendFocus.fire();break;case 1005:this._logService.debug("DECSET 1005 not supported (see #2507)");break;case 1006:this._coreMouseService.activeEncoding="SGR";break;case 1015:this._logService.debug("DECSET 1015 not supported (see #2507)");break;case 1016:this._coreMouseService.activeEncoding="SGR_PIXELS";break;case 25:this._coreService.isCursorHidden=!1;break;case 1048:this.saveCursor();break;case 1049:this.saveCursor();case 47:case 1047:this._bufferService.buffers.activateAltBuffer(this._eraseAttrData()),this._coreService.isCursorInitialized=!0,this._onRequestRefreshRows.fire(void 0),this._onRequestSyncScrollBar.fire();break;case 2004:this._coreService.decPrivateModes.bracketedPasteMode=!0;break;case 2026:this._coreService.decPrivateModes.synchronizedOutput=!0;break}return!0}resetMode(e){for(let t=0;t<e.length;t++)switch(e.params[t]){case 4:this._coreService.modes.insertMode=!1;break;case 20:this._optionsService.options.convertEol=!1;break}return!0}resetModePrivate(e){for(let t=0;t<e.length;t++)switch(e.params[t]){case 1:this._coreService.decPrivateModes.applicationCursorKeys=!1;break;case 3:this._optionsService.rawOptions.windowOptions.setWinLines&&(this._bufferService.resize(80,this._bufferService.rows),this._onRequestReset.fire());break;case 6:this._coreService.decPrivateModes.origin=!1,this._setCursor(0,0);break;case 7:this._coreService.decPrivateModes.wraparound=!1;break;case 12:this._optionsService.options.cursorBlink=!1;break;case 45:this._coreService.decPrivateModes.reverseWraparound=!1;break;case 66:this._logService.debug("Switching back to normal keypad."),this._coreService.decPrivateModes.applicationKeypad=!1,this._onRequestSyncScrollBar.fire();break;case 9:case 1e3:case 1002:case 1003:this._coreMouseService.activeProtocol="NONE";break;case 1004:this._coreService.decPrivateModes.sendFocus=!1;break;case 1005:this._logService.debug("DECRST 1005 not supported (see #2507)");break;case 1006:this._coreMouseService.activeEncoding="DEFAULT";break;case 1015:this._logService.debug("DECRST 1015 not supported (see #2507)");break;case 1016:this._coreMouseService.activeEncoding="DEFAULT";break;case 25:this._coreService.isCursorHidden=!0;break;case 1048:this.restoreCursor();break;case 1049:case 47:case 1047:this._bufferService.buffers.activateNormalBuffer(),e.params[t]===1049&&this.restoreCursor(),this._coreService.isCursorInitialized=!0,this._onRequestRefreshRows.fire(void 0),this._onRequestSyncScrollBar.fire();break;case 2004:this._coreService.decPrivateModes.bracketedPasteMode=!1;break;case 2026:this._coreService.decPrivateModes.synchronizedOutput=!1,this._onRequestRefreshRows.fire(void 0);break}return!0}requestMode(e,t){let i;(p=>(p[p.NOT_RECOGNIZED=0]="NOT_RECOGNIZED",p[p.SET=1]="SET",p[p.RESET=2]="RESET",p[p.PERMANENTLY_SET=3]="PERMANENTLY_SET",p[p.PERMANENTLY_RESET=4]="PERMANENTLY_RESET"))(i||={});let s=this._coreService.decPrivateModes,{activeProtocol:r,activeEncoding:n}=this._coreMouseService,o=this._coreService,{buffers:a,cols:l}=this._bufferService,{active:h,alt:d}=a,c=this._optionsService.rawOptions,u=(p,C)=>(o.triggerDataEvent(`${g.ESC}[${t?"":"?"}${p};${C}$y`),!0),f=p=>p?1:2,_=e.params[0];return t?_===2?u(_,4):_===4?u(_,f(o.modes.insertMode)):_===12?u(_,3):_===20?u(_,f(c.convertEol)):u(_,0):_===1?u(_,f(s.applicationCursorKeys)):_===3?u(_,c.windowOptions.setWinLines?l===80?2:l===132?1:0:0):_===6?u(_,f(s.origin)):_===7?u(_,f(s.wraparound)):_===8?u(_,3):_===9?u(_,f(r==="X10")):_===12?u(_,f(c.cursorBlink)):_===25?u(_,f(!o.isCursorHidden)):_===45?u(_,f(s.reverseWraparound)):_===66?u(_,f(s.applicationKeypad)):_===67?u(_,4):_===1e3?u(_,f(r==="VT200")):_===1002?u(_,f(r==="DRAG")):_===1003?u(_,f(r==="ANY")):_===1004?u(_,f(s.sendFocus)):_===1005?u(_,4):_===1006?u(_,f(n==="SGR")):_===1015?u(_,4):_===1016?u(_,f(n==="SGR_PIXELS")):_===1048?u(_,1):_===47||_===1047||_===1049?u(_,f(h===d)):_===2004?u(_,f(s.bracketedPasteMode)):_===2026?u(_,f(s.synchronizedOutput)):u(_,0)}_updateAttrColor(e,t,i,s,r){return t===2?(e|=50331648,e&=-16777216,e|=Bt.fromColorRGB([i,s,r])):t===5&&(e&=-50331904,e|=33554432|i&255),e}_extractColor(e,t,i){let s=[0,0,-1,0,0,0],r=0,n=0;do{if(s[n+r]=e.params[t+n],e.hasSubParams(t+n)){let o=e.getSubParams(t+n),a=0;do s[1]===5&&(r=1),s[n+a+1+r]=o[a];while(++a<o.length&&a+n+1+r<s.length);break}if(s[1]===5&&n+r>=2||s[1]===2&&n+r>=5)break;s[1]&&(r=1)}while(++n+t<e.length&&n+r<s.length);for(let o=2;o<s.length;++o)s[o]===-1&&(s[o]=0);switch(s[0]){case 38:i.fg=this._updateAttrColor(i.fg,s[1],s[3],s[4],s[5]);break;case 48:i.bg=this._updateAttrColor(i.bg,s[1],s[3],s[4],s[5]);break;case 58:i.extended=i.extended.clone(),i.extended.underlineColor=this._updateAttrColor(i.extended.underlineColor,s[1],s[3],s[4],s[5])}return n}_processUnderline(e,t){t.extended=t.extended.clone(),(!~e||e>5)&&(e=1),t.extended.underlineStyle=e,t.fg|=268435456,e===0&&(t.fg&=-268435457),t.updateExtended()}_processSGR0(e){e.fg=Y.fg,e.bg=Y.bg,e.extended=e.extended.clone(),e.extended.underlineStyle=0,e.extended.underlineColor&=-67108864,e.updateExtended()}charAttributes(e){if(e.length===1&&e.params[0]===0)return this._processSGR0(this._curAttrData),!0;let t=e.length,i,s=this._curAttrData;for(let r=0;r<t;r++)i=e.params[r],i>=30&&i<=37?(s.fg&=-50331904,s.fg|=16777216|i-30):i>=40&&i<=47?(s.bg&=-50331904,s.bg|=16777216|i-40):i>=90&&i<=97?(s.fg&=-50331904,s.fg|=16777216|i-90|8):i>=100&&i<=107?(s.bg&=-50331904,s.bg|=16777216|i-100|8):i===0?this._processSGR0(s):i===1?s.fg|=134217728:i===3?s.bg|=67108864:i===4?(s.fg|=268435456,this._processUnderline(e.hasSubParams(r)?e.getSubParams(r)[0]:1,s)):i===5?s.fg|=536870912:i===7?s.fg|=67108864:i===8?s.fg|=1073741824:i===9?s.fg|=2147483648:i===2?s.bg|=134217728:i===21?this._processUnderline(2,s):i===22?(s.fg&=-134217729,s.bg&=-134217729):i===23?s.bg&=-67108865:i===24?(s.fg&=-268435457,this._processUnderline(0,s)):i===25?s.fg&=-536870913:i===27?s.fg&=-67108865:i===28?s.fg&=-1073741825:i===29?s.fg&=2147483647:i===39?(s.fg&=-67108864,s.fg|=Y.fg&16777215):i===49?(s.bg&=-67108864,s.bg|=Y.bg&16777215):i===38||i===48||i===58?r+=this._extractColor(e,r,s):i===53?s.bg|=1073741824:i===55?s.bg&=-1073741825:i===59?(s.extended=s.extended.clone(),s.extended.underlineColor=-1,s.updateExtended()):i===100?(s.fg&=-67108864,s.fg|=Y.fg&16777215,s.bg&=-67108864,s.bg|=Y.bg&16777215):this._logService.debug("Unknown SGR attribute: %d.",i);return!0}deviceStatus(e){switch(e.params[0]){case 5:this._coreService.triggerDataEvent(`${g.ESC}[0n`);break;case 6:let t=this._activeBuffer.y+1,i=this._activeBuffer.x+1;this._coreService.triggerDataEvent(`${g.ESC}[${t};${i}R`);break}return!0}deviceStatusPrivate(e){switch(e.params[0]){case 6:let t=this._activeBuffer.y+1,i=this._activeBuffer.x+1;this._coreService.triggerDataEvent(`${g.ESC}[?${t};${i}R`);break;case 15:break;case 25:break;case 26:break;case 53:break}return!0}softReset(e){return this._coreService.isCursorHidden=!1,this._onRequestSyncScrollBar.fire(),this._activeBuffer.scrollTop=0,this._activeBuffer.scrollBottom=this._bufferService.rows-1,this._curAttrData=Y.clone(),this._coreService.reset(),this._charsetService.reset(),this._activeBuffer.savedX=0,this._activeBuffer.savedY=this._activeBuffer.ybase,this._activeBuffer.savedCurAttrData.fg=this._curAttrData.fg,this._activeBuffer.savedCurAttrData.bg=this._curAttrData.bg,this._activeBuffer.savedCharset=this._charsetService.charset,this._coreService.decPrivateModes.origin=!1,!0}setCursorStyle(e){let t=e.length===0?1:e.params[0];if(t===0)this._coreService.decPrivateModes.cursorStyle=void 0,this._coreService.decPrivateModes.cursorBlink=void 0;else{switch(t){case 1:case 2:this._coreService.decPrivateModes.cursorStyle="block";break;case 3:case 4:this._coreService.decPrivateModes.cursorStyle="underline";break;case 5:case 6:this._coreService.decPrivateModes.cursorStyle="bar";break}let i=t%2===1;this._coreService.decPrivateModes.cursorBlink=i}return!0}setScrollRegion(e){let t=e.params[0]||1,i;return(e.length<2||(i=e.params[1])>this._bufferService.rows||i===0)&&(i=this._bufferService.rows),i>t&&(this._activeBuffer.scrollTop=t-1,this._activeBuffer.scrollBottom=i-1,this._setCursor(0,0)),!0}windowOptions(e){if(!pr(e.params[0],this._optionsService.rawOptions.windowOptions))return!0;let t=e.length>1?e.params[1]:0;switch(e.params[0]){case 14:t!==2&&this._onRequestWindowsOptionsReport.fire(0);break;case 16:this._onRequestWindowsOptionsReport.fire(1);break;case 18:this._bufferService&&this._coreService.triggerDataEvent(`${g.ESC}[8;${this._bufferService.rows};${this._bufferService.cols}t`);break;case 22:(t===0||t===2)&&(this._windowTitleStack.push(this._windowTitle),this._windowTitleStack.length>fr&&this._windowTitleStack.shift()),(t===0||t===1)&&(this._iconNameStack.push(this._iconName),this._iconNameStack.length>fr&&this._iconNameStack.shift());break;case 23:(t===0||t===2)&&this._windowTitleStack.length&&this.setTitle(this._windowTitleStack.pop()),(t===0||t===1)&&this._iconNameStack.length&&this.setIconName(this._iconNameStack.pop());break}return!0}saveCursor(e){return this._activeBuffer.savedX=this._activeBuffer.x,this._activeBuffer.savedY=this._activeBuffer.ybase+this._activeBuffer.y,this._activeBuffer.savedCurAttrData.fg=this._curAttrData.fg,this._activeBuffer.savedCurAttrData.bg=this._curAttrData.bg,this._activeBuffer.savedCharset=this._charsetService.charset,!0}restoreCursor(e){return this._activeBuffer.x=this._activeBuffer.savedX||0,this._activeBuffer.y=Math.max(this._activeBuffer.savedY-this._activeBuffer.ybase,0),this._curAttrData.fg=this._activeBuffer.savedCurAttrData.fg,this._curAttrData.bg=this._activeBuffer.savedCurAttrData.bg,this._charsetService.charset=this._savedCharset,this._activeBuffer.savedCharset&&(this._charsetService.charset=this._activeBuffer.savedCharset),this._restrictCursor(),!0}setTitle(e){return this._windowTitle=e,this._onTitleChange.fire(e),!0}setIconName(e){return this._iconName=e,!0}setOrReportIndexedColor(e){let t=[],i=e.split(";");for(;i.length>1;){let s=i.shift(),r=i.shift();if(/^\d+$/.exec(s)){let n=parseInt(s);if(mr(n))if(r==="?")t.push({type:0,index:n});else{let o=ur(r);o&&t.push({type:1,index:n,color:o})}}}return t.length&&this._onColor.fire(t),!0}setHyperlink(e){let t=e.indexOf(";");if(t===-1)return!0;let i=e.slice(0,t).trim(),s=e.slice(t+1);return s?this._createHyperlink(i,s):i.trim()?!1:this._finishHyperlink()}_createHyperlink(e,t){this._getCurrentLinkId()&&this._finishHyperlink();let i=e.split(":"),s,r=i.findIndex(n=>n.startsWith("id="));return r!==-1&&(s=i[r].slice(3)||void 0),this._curAttrData.extended=this._curAttrData.extended.clone(),this._curAttrData.extended.urlId=this._oscLinkService.registerLink({id:s,uri:t}),this._curAttrData.updateExtended(),!0}_finishHyperlink(){return this._curAttrData.extended=this._curAttrData.extended.clone(),this._curAttrData.extended.urlId=0,this._curAttrData.updateExtended(),!0}_setOrReportSpecialColor(e,t){let i=e.split(";");for(let s=0;s<i.length&&!(t>=this._specialColors.length);++s,++t)if(i[s]==="?")this._onColor.fire([{type:0,index:this._specialColors[t]}]);else{let r=ur(i[s]);r&&this._onColor.fire([{type:1,index:this._specialColors[t],color:r}])}return!0}setOrReportFgColor(e){return this._setOrReportSpecialColor(e,0)}setOrReportBgColor(e){return this._setOrReportSpecialColor(e,1)}setOrReportCursorColor(e){return this._setOrReportSpecialColor(e,2)}restoreIndexedColor(e){if(!e)return this._onColor.fire([{type:2}]),!0;let t=[],i=e.split(";");for(let s=0;s<i.length;++s)if(/^\d+$/.exec(i[s])){let r=parseInt(i[s]);mr(r)&&t.push({type:2,index:r})}return t.length&&this._onColor.fire(t),!0}restoreFgColor(e){return this._onColor.fire([{type:2,index:256}]),!0}restoreBgColor(e){return this._onColor.fire([{type:2,index:257}]),!0}restoreCursorColor(e){return this._onColor.fire([{type:2,index:258}]),!0}nextLine(){return this._activeBuffer.x=0,this.index(),!0}keypadApplicationMode(){return this._logService.debug("Serial port requested application keypad."),this._coreService.decPrivateModes.applicationKeypad=!0,this._onRequestSyncScrollBar.fire(),!0}keypadNumericMode(){return this._logService.debug("Switching back to normal keypad."),this._coreService.decPrivateModes.applicationKeypad=!1,this._onRequestSyncScrollBar.fire(),!0}selectDefaultCharset(){return this._charsetService.setgLevel(0),this._charsetService.setgCharset(0,Ge),!0}selectCharset(e){return e.length!==2?(this.selectDefaultCharset(),!0):(e[0]==="/"||this._charsetService.setgCharset($a[e[0]],J[e[1]]||Ge),!0)}index(){return this._restrictCursor(),this._activeBuffer.y++,this._activeBuffer.y===this._activeBuffer.scrollBottom+1?(this._activeBuffer.y--,this._bufferService.scroll(this._eraseAttrData())):this._activeBuffer.y>=this._bufferService.rows&&(this._activeBuffer.y=this._bufferService.rows-1),this._restrictCursor(),!0}tabSet(){return this._activeBuffer.tabs[this._activeBuffer.x]=!0,!0}reverseIndex(){if(this._restrictCursor(),this._activeBuffer.y===this._activeBuffer.scrollTop){let e=this._activeBuffer.scrollBottom-this._activeBuffer.scrollTop;this._activeBuffer.lines.shiftElements(this._activeBuffer.ybase+this._activeBuffer.y,e,1),this._activeBuffer.lines.set(this._activeBuffer.ybase+this._activeBuffer.y,this._activeBuffer.getBlankLine(this._eraseAttrData())),this._dirtyRowTracker.markRangeDirty(this._activeBuffer.scrollTop,this._activeBuffer.scrollBottom)}else this._activeBuffer.y--,this._restrictCursor();return!0}fullReset(){return this._parser.reset(),this._onRequestReset.fire(),!0}reset(){this._curAttrData=Y.clone(),this._eraseAttrDataInternal=Y.clone()}_eraseAttrData(){return this._eraseAttrDataInternal.bg&=-67108864,this._eraseAttrDataInternal.bg|=this._curAttrData.bg&67108863,this._eraseAttrDataInternal}setgLevel(e){return this._charsetService.setgLevel(e),!0}screenAlignmentPattern(){let e=new we;e.content=1<<22|69,e.fg=this._curAttrData.fg,e.bg=this._curAttrData.bg,this._setCursor(0,0);for(let t=0;t<this._bufferService.rows;++t){let i=this._activeBuffer.ybase+this._activeBuffer.y+t,s=this._activeBuffer.lines.get(i);s&&(s.fill(e),s.isWrapped=!1)}return this._dirtyRowTracker.markAllDirty(),this._setCursor(0,0),!0}requestStatusString(e,t){let i=o=>(this._coreService.triggerDataEvent(`${g.ESC}${o}${g.ESC}\\`),!0),s=this._bufferService.buffer,r=this._optionsService.rawOptions;return i(e==='"q'?`P1$r${this._curAttrData.isProtected()?1:0}"q`:e==='"p'?'P1$r61;1"p':e==="r"?`P1$r${s.scrollTop+1};${s.scrollBottom+1}r`:e==="m"?"P1$r0m":e===" q"?`P1$r${{block:2,underline:4,bar:6}[r.cursorStyle]-(r.cursorBlink?1:0)} q`:"P0$r")}markRangeDirty(e,t){this._dirtyRowTracker.markRangeDirty(e,t)}},ls=class{constructor(e){this._bufferService=e,this.clearRange()}clearRange(){this.start=this._bufferService.buffer.y,this.end=this._bufferService.buffer.y}markDirty(e){e<this.start?this.start=e:e>this.end&&(this.end=e)}markRangeDirty(e,t){e>t&&(vr=e,e=t,t=vr),e<this.start&&(this.start=e),t>this.end&&(this.end=t)}markAllDirty(){this.markRangeDirty(0,this._bufferService.rows-1)}};ls=q([y(0,ce)],ls);function mr(e){return 0<=e&&e<256}var Ua=5e7,Sr=12,qa=50,Va=class extends R{constructor(e){super(),this._action=e,this._writeBuffer=[],this._callbacks=[],this._pendingData=0,this._bufferOffset=0,this._isSyncWriting=!1,this._syncCalls=0,this._didUserInput=!1,this._onWriteParsed=this._register(new v),this.onWriteParsed=this._onWriteParsed.event}handleUserInput(){this._didUserInput=!0}writeSync(e,t){if(t!==void 0&&this._syncCalls>t){this._syncCalls=0;return}if(this._pendingData+=e.length,this._writeBuffer.push(e),this._callbacks.push(void 0),this._syncCalls++,this._isSyncWriting)return;this._isSyncWriting=!0;let i;for(;i=this._writeBuffer.shift();){this._action(i);let s=this._callbacks.shift();s&&s()}this._pendingData=0,this._bufferOffset=2147483647,this._isSyncWriting=!1,this._syncCalls=0}write(e,t){if(this._pendingData>Ua)throw new Error("write data discarded, use flow control to avoid losing data");if(!this._writeBuffer.length){if(this._bufferOffset=0,this._didUserInput){this._didUserInput=!1,this._pendingData+=e.length,this._writeBuffer.push(e),this._callbacks.push(t),this._innerWrite();return}setTimeout(()=>this._innerWrite())}this._pendingData+=e.length,this._writeBuffer.push(e),this._callbacks.push(t)}_innerWrite(e=0,t=!0){let i=e||performance.now();for(;this._writeBuffer.length>this._bufferOffset;){let s=this._writeBuffer[this._bufferOffset],r=this._action(s,t);if(r){let o=a=>performance.now()-i>=Sr?setTimeout(()=>this._innerWrite(0,a)):this._innerWrite(i,a);r.catch(a=>(queueMicrotask(()=>{throw a}),Promise.resolve(!1))).then(o);return}let n=this._callbacks[this._bufferOffset];if(n&&n(),this._bufferOffset++,this._pendingData-=s.length,performance.now()-i>=Sr)break}this._writeBuffer.length>this._bufferOffset?(this._bufferOffset>qa&&(this._writeBuffer=this._writeBuffer.slice(this._bufferOffset),this._callbacks=this._callbacks.slice(this._bufferOffset),this._bufferOffset=0),setTimeout(()=>this._innerWrite())):(this._writeBuffer.length=0,this._callbacks.length=0,this._pendingData=0,this._bufferOffset=0),this._onWriteParsed.fire()}},cs=class{constructor(e){this._bufferService=e,this._nextId=1,this._entriesWithId=new Map,this._dataByLinkId=new Map}registerLink(e){let t=this._bufferService.buffer;if(e.id===void 0){let a=t.addMarker(t.ybase+t.y),l={data:e,id:this._nextId++,lines:[a]};return a.onDispose(()=>this._removeMarkerFromLink(l,a)),this._dataByLinkId.set(l.id,l),l.id}let i=e,s=this._getEntryIdKey(i),r=this._entriesWithId.get(s);if(r)return this.addLineToLink(r.id,t.ybase+t.y),r.id;let n=t.addMarker(t.ybase+t.y),o={id:this._nextId++,key:this._getEntryIdKey(i),data:i,lines:[n]};return n.onDispose(()=>this._removeMarkerFromLink(o,n)),this._entriesWithId.set(o.key,o),this._dataByLinkId.set(o.id,o),o.id}addLineToLink(e,t){let i=this._dataByLinkId.get(e);if(i&&i.lines.every(s=>s.line!==t)){let s=this._bufferService.buffer.addMarker(t);i.lines.push(s),s.onDispose(()=>this._removeMarkerFromLink(i,s))}}getLinkData(e){return this._dataByLinkId.get(e)?.data}_getEntryIdKey(e){return`${e.id};;${e.uri}`}_removeMarkerFromLink(e,t){let i=e.lines.indexOf(t);i!==-1&&(e.lines.splice(i,1),e.lines.length===0&&(e.data.id!==void 0&&this._entriesWithId.delete(e.key),this._dataByLinkId.delete(e.id)))}};cs=q([y(0,ce)],cs);var wr=!1,Ya=class extends R{constructor(e){super(),this._windowsWrappingHeuristics=this._register(new rt),this._onBinary=this._register(new v),this.onBinary=this._onBinary.event,this._onData=this._register(new v),this.onData=this._onData.event,this._onLineFeed=this._register(new v),this.onLineFeed=this._onLineFeed.event,this._onResize=this._register(new v),this.onResize=this._onResize.event,this._onWriteParsed=this._register(new v),this.onWriteParsed=this._onWriteParsed.event,this._onScroll=this._register(new v),this._instantiationService=new ga,this.optionsService=this._register(new Da(e)),this._instantiationService.setService(de,this.optionsService),this._bufferService=this._register(this._instantiationService.createInstance(ns)),this._instantiationService.setService(ce,this._bufferService),this._logService=this._register(this._instantiationService.createInstance(rs)),this._instantiationService.setService(Tr,this._logService),this.coreService=this._register(this._instantiationService.createInstance(os)),this._instantiationService.setService(tt,this.coreService),this.coreMouseService=this._register(this._instantiationService.createInstance(hs)),this._instantiationService.setService(Pr,this.coreMouseService),this.unicodeService=this._register(this._instantiationService.createInstance(Je)),this._instantiationService.setService(Hn,this.unicodeService),this._charsetService=this._instantiationService.createInstance(Pa),this._instantiationService.setService(Nn,this._charsetService),this._oscLinkService=this._instantiationService.createInstance(cs),this._instantiationService.setService(Ar,this._oscLinkService),this._inputHandler=this._register(new Ka(this._bufferService,this._charsetService,this.coreService,this._logService,this.optionsService,this._oscLinkService,this.coreMouseService,this.unicodeService)),this._register(oe.forward(this._inputHandler.onLineFeed,this._onLineFeed)),this._register(this._inputHandler),this._register(oe.forward(this._bufferService.onResize,this._onResize)),this._register(oe.forward(this.coreService.onData,this._onData)),this._register(oe.forward(this.coreService.onBinary,this._onBinary)),this._register(this.coreService.onRequestScrollToBottom(()=>this.scrollToBottom(!0))),this._register(this.coreService.onUserInput(()=>this._writeBuffer.handleUserInput())),this._register(this.optionsService.onMultipleOptionChange(["windowsMode","windowsPty"],()=>this._handleWindowsPtyOptionChange())),this._register(this._bufferService.onScroll(()=>{this._onScroll.fire({position:this._bufferService.buffer.ydisp}),this._inputHandler.markRangeDirty(this._bufferService.buffer.scrollTop,this._bufferService.buffer.scrollBottom)})),this._writeBuffer=this._register(new Va((t,i)=>this._inputHandler.parse(t,i))),this._register(oe.forward(this._writeBuffer.onWriteParsed,this._onWriteParsed))}get onScroll(){return this._onScrollApi||(this._onScrollApi=this._register(new v),this._onScroll.event(e=>{this._onScrollApi?.fire(e.position)})),this._onScrollApi.event}get cols(){return this._bufferService.cols}get rows(){return this._bufferService.rows}get buffers(){return this._bufferService.buffers}get options(){return this.optionsService.options}set options(e){for(let t in e)this.optionsService.options[t]=e[t]}write(e,t){this._writeBuffer.write(e,t)}writeSync(e,t){this._logService.logLevel<=3&&!wr&&(this._logService.warn("writeSync is unreliable and will be removed soon."),wr=!0),this._writeBuffer.writeSync(e,t)}input(e,t=!0){this.coreService.triggerDataEvent(e,t)}resize(e,t){isNaN(e)||isNaN(t)||(e=Math.max(e,yn),t=Math.max(t,Cn),this._bufferService.resize(e,t))}scroll(e,t=!1){this._bufferService.scroll(e,t)}scrollLines(e,t){this._bufferService.scrollLines(e,t)}scrollPages(e){this.scrollLines(e*(this.rows-1))}scrollToTop(){this.scrollLines(-this._bufferService.buffer.ydisp)}scrollToBottom(e){this.scrollLines(this._bufferService.buffer.ybase-this._bufferService.buffer.ydisp)}scrollToLine(e){let t=e-this._bufferService.buffer.ydisp;t!==0&&this.scrollLines(t)}registerEscHandler(e,t){return this._inputHandler.registerEscHandler(e,t)}registerDcsHandler(e,t){return this._inputHandler.registerDcsHandler(e,t)}registerCsiHandler(e,t){return this._inputHandler.registerCsiHandler(e,t)}registerOscHandler(e,t){return this._inputHandler.registerOscHandler(e,t)}_setup(){this._handleWindowsPtyOptionChange()}reset(){this._inputHandler.reset(),this._bufferService.reset(),this._charsetService.reset(),this.coreService.reset(),this.coreMouseService.reset()}_handleWindowsPtyOptionChange(){let e=!1,t=this.optionsService.rawOptions.windowsPty;t&&t.buildNumber!==void 0&&t.buildNumber!==void 0?e=t.backend==="conpty"&&t.buildNumber<21376:this.optionsService.rawOptions.windowsMode&&(e=!0),e?this._enableWindowsWrappingHeuristics():this._windowsWrappingHeuristics.clear()}_enableWindowsWrappingHeuristics(){if(!this._windowsWrappingHeuristics.value){let e=[];e.push(this.onLineFeed(dr.bind(null,this._bufferService))),e.push(this.registerCsiHandler({final:"H"},()=>(dr(this._bufferService),!1))),this._windowsWrappingHeuristics.value=W(()=>{for(let t of e)t.dispose()})}}},Xa={48:["0",")"],49:["1","!"],50:["2","@"],51:["3","#"],52:["4","$"],53:["5","%"],54:["6","^"],55:["7","&"],56:["8","*"],57:["9","("],186:[";",":"],187:["=","+"],188:[",","<"],189:["-","_"],190:[".",">"],191:["/","?"],192:["`","~"],219:["[","{"],220:["\\","|"],221:["]","}"],222:["'",'"']};function ja(e,t,i,s){let r={type:0,cancel:!1,key:void 0},n=(e.shiftKey?1:0)|(e.altKey?2:0)|(e.ctrlKey?4:0)|(e.metaKey?8:0);switch(e.keyCode){case 0:e.key==="UIKeyInputUpArrow"?t?r.key=g.ESC+"OA":r.key=g.ESC+"[A":e.key==="UIKeyInputLeftArrow"?t?r.key=g.ESC+"OD":r.key=g.ESC+"[D":e.key==="UIKeyInputRightArrow"?t?r.key=g.ESC+"OC":r.key=g.ESC+"[C":e.key==="UIKeyInputDownArrow"&&(t?r.key=g.ESC+"OB":r.key=g.ESC+"[B");break;case 8:r.key=e.ctrlKey?"\b":g.DEL,e.altKey&&(r.key=g.ESC+r.key);break;case 9:if(e.shiftKey){r.key=g.ESC+"[Z";break}r.key=g.HT,r.cancel=!0;break;case 13:r.key=e.altKey?g.ESC+g.CR:g.CR,r.cancel=!0;break;case 27:r.key=g.ESC,e.altKey&&(r.key=g.ESC+g.ESC),r.cancel=!0;break;case 37:if(e.metaKey)break;n?r.key=g.ESC+"[1;"+(n+1)+"D":t?r.key=g.ESC+"OD":r.key=g.ESC+"[D";break;case 39:if(e.metaKey)break;n?r.key=g.ESC+"[1;"+(n+1)+"C":t?r.key=g.ESC+"OC":r.key=g.ESC+"[C";break;case 38:if(e.metaKey)break;n?r.key=g.ESC+"[1;"+(n+1)+"A":t?r.key=g.ESC+"OA":r.key=g.ESC+"[A";break;case 40:if(e.metaKey)break;n?r.key=g.ESC+"[1;"+(n+1)+"B":t?r.key=g.ESC+"OB":r.key=g.ESC+"[B";break;case 45:!e.shiftKey&&!e.ctrlKey&&(r.key=g.ESC+"[2~");break;case 46:n?r.key=g.ESC+"[3;"+(n+1)+"~":r.key=g.ESC+"[3~";break;case 36:n?r.key=g.ESC+"[1;"+(n+1)+"H":t?r.key=g.ESC+"OH":r.key=g.ESC+"[H";break;case 35:n?r.key=g.ESC+"[1;"+(n+1)+"F":t?r.key=g.ESC+"OF":r.key=g.ESC+"[F";break;case 33:e.shiftKey?r.type=2:e.ctrlKey?r.key=g.ESC+"[5;"+(n+1)+"~":r.key=g.ESC+"[5~";break;case 34:e.shiftKey?r.type=3:e.ctrlKey?r.key=g.ESC+"[6;"+(n+1)+"~":r.key=g.ESC+"[6~";break;case 112:n?r.key=g.ESC+"[1;"+(n+1)+"P":r.key=g.ESC+"OP";break;case 113:n?r.key=g.ESC+"[1;"+(n+1)+"Q":r.key=g.ESC+"OQ";break;case 114:n?r.key=g.ESC+"[1;"+(n+1)+"R":r.key=g.ESC+"OR";break;case 115:n?r.key=g.ESC+"[1;"+(n+1)+"S":r.key=g.ESC+"OS";break;case 116:n?r.key=g.ESC+"[15;"+(n+1)+"~":r.key=g.ESC+"[15~";break;case 117:n?r.key=g.ESC+"[17;"+(n+1)+"~":r.key=g.ESC+"[17~";break;case 118:n?r.key=g.ESC+"[18;"+(n+1)+"~":r.key=g.ESC+"[18~";break;case 119:n?r.key=g.ESC+"[19;"+(n+1)+"~":r.key=g.ESC+"[19~";break;case 120:n?r.key=g.ESC+"[20;"+(n+1)+"~":r.key=g.ESC+"[20~";break;case 121:n?r.key=g.ESC+"[21;"+(n+1)+"~":r.key=g.ESC+"[21~";break;case 122:n?r.key=g.ESC+"[23;"+(n+1)+"~":r.key=g.ESC+"[23~";break;case 123:n?r.key=g.ESC+"[24;"+(n+1)+"~":r.key=g.ESC+"[24~";break;default:if(e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.metaKey)e.keyCode>=65&&e.keyCode<=90?r.key=String.fromCharCode(e.keyCode-64):e.keyCode===32?r.key=g.NUL:e.keyCode>=51&&e.keyCode<=55?r.key=String.fromCharCode(e.keyCode-51+27):e.keyCode===56?r.key=g.DEL:e.keyCode===219?r.key=g.ESC:e.keyCode===220?r.key=g.FS:e.keyCode===221&&(r.key=g.GS);else if((!i||s)&&e.altKey&&!e.metaKey){let o=Xa[e.keyCode]?.[e.shiftKey?1:0];if(o)r.key=g.ESC+o;else if(e.keyCode>=65&&e.keyCode<=90){let a=e.ctrlKey?e.keyCode-64:e.keyCode+32,l=String.fromCharCode(a);e.shiftKey&&(l=l.toUpperCase()),r.key=g.ESC+l}else if(e.keyCode===32)r.key=g.ESC+(e.ctrlKey?g.NUL:" ");else if(e.key==="Dead"&&e.code.startsWith("Key")){let a=e.code.slice(3,4);e.shiftKey||(a=a.toLowerCase()),r.key=g.ESC+a,r.cancel=!0}}else i&&!e.altKey&&!e.ctrlKey&&!e.shiftKey&&e.metaKey?e.keyCode===65&&(r.type=1):e.key&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.keyCode>=48&&e.key.length===1?r.key=e.key:e.key&&e.ctrlKey&&(e.key==="_"&&(r.key=g.US),e.key==="@"&&(r.key=g.NUL));break}return r}var V=0,Ga=class{constructor(e){this._getKey=e,this._array=[],this._insertedValues=[],this._flushInsertedTask=new ii,this._isFlushingInserted=!1,this._deletedIndices=[],this._flushDeletedTask=new ii,this._isFlushingDeleted=!1}clear(){this._array.length=0,this._insertedValues.length=0,this._flushInsertedTask.clear(),this._isFlushingInserted=!1,this._deletedIndices.length=0,this._flushDeletedTask.clear(),this._isFlushingDeleted=!1}insert(e){this._flushCleanupDeleted(),this._insertedValues.length===0&&this._flushInsertedTask.enqueue(()=>this._flushInserted()),this._insertedValues.push(e)}_flushInserted(){let e=this._insertedValues.sort((r,n)=>this._getKey(r)-this._getKey(n)),t=0,i=0,s=new Array(this._array.length+this._insertedValues.length);for(let r=0;r<s.length;r++)i>=this._array.length||this._getKey(e[t])<=this._getKey(this._array[i])?(s[r]=e[t],t++):s[r]=this._array[i++];this._array=s,this._insertedValues.length=0}_flushCleanupInserted(){!this._isFlushingInserted&&this._insertedValues.length>0&&this._flushInsertedTask.flush()}delete(e){if(this._flushCleanupInserted(),this._array.length===0)return!1;let t=this._getKey(e);if(t===void 0||(V=this._search(t),V===-1)||this._getKey(this._array[V])!==t)return!1;do if(this._array[V]===e)return this._deletedIndices.length===0&&this._flushDeletedTask.enqueue(()=>this._flushDeleted()),this._deletedIndices.push(V),!0;while(++V<this._array.length&&this._getKey(this._array[V])===t);return!1}_flushDeleted(){this._isFlushingDeleted=!0;let e=this._deletedIndices.sort((r,n)=>r-n),t=0,i=new Array(this._array.length-e.length),s=0;for(let r=0;r<this._array.length;r++)e[t]===r?t++:i[s++]=this._array[r];this._array=i,this._deletedIndices.length=0,this._isFlushingDeleted=!1}_flushCleanupDeleted(){!this._isFlushingDeleted&&this._deletedIndices.length>0&&this._flushDeletedTask.flush()}*getKeyIterator(e){if(this._flushCleanupInserted(),this._flushCleanupDeleted(),this._array.length!==0&&(V=this._search(e),!(V<0||V>=this._array.length)&&this._getKey(this._array[V])===e))do yield this._array[V];while(++V<this._array.length&&this._getKey(this._array[V])===e)}forEachByKey(e,t){if(this._flushCleanupInserted(),this._flushCleanupDeleted(),this._array.length!==0&&(V=this._search(e),!(V<0||V>=this._array.length)&&this._getKey(this._array[V])===e))do t(this._array[V]);while(++V<this._array.length&&this._getKey(this._array[V])===e)}values(){return this._flushCleanupInserted(),this._flushCleanupDeleted(),[...this._array].values()}_search(e){let t=0,i=this._array.length-1;for(;i>=t;){let s=t+i>>1,r=this._getKey(this._array[s]);if(r>e)i=s-1;else if(r<e)t=s+1;else{for(;s>0&&this._getKey(this._array[s-1])===e;)s--;return s}}return t}},Di=0,br=0,Ja=class extends R{constructor(){super(),this._decorations=new Ga(e=>e?.marker.line),this._onDecorationRegistered=this._register(new v),this.onDecorationRegistered=this._onDecorationRegistered.event,this._onDecorationRemoved=this._register(new v),this.onDecorationRemoved=this._onDecorationRemoved.event,this._register(W(()=>this.reset()))}get decorations(){return this._decorations.values()}registerDecoration(e){if(e.marker.isDisposed)return;let t=new Za(e);if(t){let i=t.marker.onDispose(()=>t.dispose()),s=t.onDispose(()=>{s.dispose(),t&&(this._decorations.delete(t)&&this._onDecorationRemoved.fire(t),i.dispose())});this._decorations.insert(t),this._onDecorationRegistered.fire(t)}return t}reset(){for(let e of this._decorations.values())e.dispose();this._decorations.clear()}*getDecorationsAtCell(e,t,i){let s=0,r=0;for(let n of this._decorations.getKeyIterator(t))s=n.options.x??0,r=s+(n.options.width??1),e>=s&&e<r&&(!i||(n.options.layer??"bottom")===i)&&(yield n)}forEachDecorationAtCell(e,t,i,s){this._decorations.forEachByKey(t,r=>{Di=r.options.x??0,br=Di+(r.options.width??1),e>=Di&&e<br&&(!i||(r.options.layer??"bottom")===i)&&s(r)})}},Za=class extends Ve{constructor(e){super(),this.options=e,this.onRenderEmitter=this.add(new v),this.onRender=this.onRenderEmitter.event,this._onDispose=this.add(new v),this.onDispose=this._onDispose.event,this._cachedBg=null,this._cachedFg=null,this.marker=e.marker,this.options.overviewRulerOptions&&!this.options.overviewRulerOptions.position&&(this.options.overviewRulerOptions.position="full")}get backgroundColorRGB(){return this._cachedBg===null&&(this.options.backgroundColor?this._cachedBg=K.toColor(this.options.backgroundColor):this._cachedBg=void 0),this._cachedBg}get foregroundColorRGB(){return this._cachedFg===null&&(this.options.foregroundColor?this._cachedFg=K.toColor(this.options.foregroundColor):this._cachedFg=void 0),this._cachedFg}dispose(){this._onDispose.fire(),super.dispose()}},Qa=1e3,el=class{constructor(e,t=Qa){this._renderCallback=e,this._debounceThresholdMS=t,this._lastRefreshMs=0,this._additionalRefreshRequested=!1}dispose(){this._refreshTimeoutID&&clearTimeout(this._refreshTimeoutID)}refresh(e,t,i){this._rowCount=i,e=e!==void 0?e:0,t=t!==void 0?t:this._rowCount-1,this._rowStart=this._rowStart!==void 0?Math.min(this._rowStart,e):e,this._rowEnd=this._rowEnd!==void 0?Math.max(this._rowEnd,t):t;let s=performance.now();if(s-this._lastRefreshMs>=this._debounceThresholdMS)this._lastRefreshMs=s,this._innerRefresh();else if(!this._additionalRefreshRequested){let r=s-this._lastRefreshMs,n=this._debounceThresholdMS-r;this._additionalRefreshRequested=!0,this._refreshTimeoutID=window.setTimeout(()=>{this._lastRefreshMs=performance.now(),this._innerRefresh(),this._additionalRefreshRequested=!1,this._refreshTimeoutID=void 0},n)}}_innerRefresh(){if(this._rowStart===void 0||this._rowEnd===void 0||this._rowCount===void 0)return;let e=Math.max(this._rowStart,0),t=Math.min(this._rowEnd,this._rowCount-1);this._rowStart=void 0,this._rowEnd=void 0,this._renderCallback(e,t)}},yr=20,Cr=!1,si=class extends R{constructor(e,t,i,s){super(),this._terminal=e,this._coreBrowserService=i,this._renderService=s,this._rowColumns=new WeakMap,this._liveRegionLineCount=0,this._charsToConsume=[],this._charsToAnnounce="";let r=this._coreBrowserService.mainDocument;this._accessibilityContainer=r.createElement("div"),this._accessibilityContainer.classList.add("xterm-accessibility"),this._rowContainer=r.createElement("div"),this._rowContainer.setAttribute("role","list"),this._rowContainer.classList.add("xterm-accessibility-tree"),this._rowElements=[];for(let n=0;n<this._terminal.rows;n++)this._rowElements[n]=this._createAccessibilityTreeNode(),this._rowContainer.appendChild(this._rowElements[n]);if(this._topBoundaryFocusListener=n=>this._handleBoundaryFocus(n,0),this._bottomBoundaryFocusListener=n=>this._handleBoundaryFocus(n,1),this._rowElements[0].addEventListener("focus",this._topBoundaryFocusListener),this._rowElements[this._rowElements.length-1].addEventListener("focus",this._bottomBoundaryFocusListener),this._accessibilityContainer.appendChild(this._rowContainer),this._liveRegion=r.createElement("div"),this._liveRegion.classList.add("live-region"),this._liveRegion.setAttribute("aria-live","assertive"),this._accessibilityContainer.appendChild(this._liveRegion),this._liveRegionDebouncer=this._register(new el(this._renderRows.bind(this))),!this._terminal.element)throw new Error("Cannot enable accessibility before Terminal.open");Cr?(this._accessibilityContainer.classList.add("debug"),this._rowContainer.classList.add("debug"),this._debugRootContainer=r.createElement("div"),this._debugRootContainer.classList.add("xterm"),this._debugRootContainer.appendChild(r.createTextNode("------start a11y------")),this._debugRootContainer.appendChild(this._accessibilityContainer),this._debugRootContainer.appendChild(r.createTextNode("------end a11y------")),this._terminal.element.insertAdjacentElement("afterend",this._debugRootContainer)):this._terminal.element.insertAdjacentElement("afterbegin",this._accessibilityContainer),this._register(this._terminal.onResize(n=>this._handleResize(n.rows))),this._register(this._terminal.onRender(n=>this._refreshRows(n.start,n.end))),this._register(this._terminal.onScroll(()=>this._refreshRows())),this._register(this._terminal.onA11yChar(n=>this._handleChar(n))),this._register(this._terminal.onLineFeed(()=>this._handleChar(`
`))),this._register(this._terminal.onA11yTab(n=>this._handleTab(n))),this._register(this._terminal.onKey(n=>this._handleKey(n.key))),this._register(this._terminal.onBlur(()=>this._clearLiveRegion())),this._register(this._renderService.onDimensionsChange(()=>this._refreshRowsDimensions())),this._register(B(r,"selectionchange",()=>this._handleSelectionChange())),this._register(this._coreBrowserService.onDprChange(()=>this._refreshRowsDimensions())),this._refreshRowsDimensions(),this._refreshRows(),this._register(W(()=>{Cr?this._debugRootContainer.remove():this._accessibilityContainer.remove(),this._rowElements.length=0}))}_handleTab(e){for(let t=0;t<e;t++)this._handleChar(" ")}_handleChar(e){this._liveRegionLineCount<yr+1&&(this._charsToConsume.length>0?this._charsToConsume.shift()!==e&&(this._charsToAnnounce+=e):this._charsToAnnounce+=e,e===`
`&&(this._liveRegionLineCount++,this._liveRegionLineCount===yr+1&&(this._liveRegion.textContent+=Ri.get())))}_clearLiveRegion(){this._liveRegion.textContent="",this._liveRegionLineCount=0}_handleKey(e){this._clearLiveRegion(),/\p{Control}/u.test(e)||this._charsToConsume.push(e)}_refreshRows(e,t){this._liveRegionDebouncer.refresh(e,t,this._terminal.rows)}_renderRows(e,t){let i=this._terminal.buffer,s=i.lines.length.toString();for(let r=e;r<=t;r++){let n=i.lines.get(i.ydisp+r),o=[],a=n?.translateToString(!0,void 0,void 0,o)||"",l=(i.ydisp+r+1).toString(),h=this._rowElements[r];h&&(a.length===0?(h.textContent="\xA0",this._rowColumns.set(h,[0,1])):(h.textContent=a,this._rowColumns.set(h,o)),h.setAttribute("aria-posinset",l),h.setAttribute("aria-setsize",s),this._alignRowWidth(h))}this._announceCharacters()}_announceCharacters(){this._charsToAnnounce.length!==0&&(this._liveRegion.textContent+=this._charsToAnnounce,this._charsToAnnounce="")}_handleBoundaryFocus(e,t){let i=e.target,s=this._rowElements[t===0?1:this._rowElements.length-2],r=i.getAttribute("aria-posinset"),n=t===0?"1":`${this._terminal.buffer.lines.length}`;if(r===n||e.relatedTarget!==s)return;let o,a;if(t===0?(o=i,a=this._rowElements.pop(),this._rowContainer.removeChild(a)):(o=this._rowElements.shift(),a=i,this._rowContainer.removeChild(o)),o.removeEventListener("focus",this._topBoundaryFocusListener),a.removeEventListener("focus",this._bottomBoundaryFocusListener),t===0){let l=this._createAccessibilityTreeNode();this._rowElements.unshift(l),this._rowContainer.insertAdjacentElement("afterbegin",l)}else{let l=this._createAccessibilityTreeNode();this._rowElements.push(l),this._rowContainer.appendChild(l)}this._rowElements[0].addEventListener("focus",this._topBoundaryFocusListener),this._rowElements[this._rowElements.length-1].addEventListener("focus",this._bottomBoundaryFocusListener),this._terminal.scrollLines(t===0?-1:1),this._rowElements[t===0?1:this._rowElements.length-2].focus(),e.preventDefault(),e.stopImmediatePropagation()}_handleSelectionChange(){if(this._rowElements.length===0)return;let e=this._coreBrowserService.mainDocument.getSelection();if(!e)return;if(e.isCollapsed){this._rowContainer.contains(e.anchorNode)&&this._terminal.clearSelection();return}if(!e.anchorNode||!e.focusNode){console.error("anchorNode and/or focusNode are null");return}let t={node:e.anchorNode,offset:e.anchorOffset},i={node:e.focusNode,offset:e.focusOffset};if((t.node.compareDocumentPosition(i.node)&Node.DOCUMENT_POSITION_PRECEDING||t.node===i.node&&t.offset>i.offset)&&([t,i]=[i,t]),t.node.compareDocumentPosition(this._rowElements[0])&(Node.DOCUMENT_POSITION_CONTAINED_BY|Node.DOCUMENT_POSITION_FOLLOWING)&&(t={node:this._rowElements[0].childNodes[0],offset:0}),!this._rowContainer.contains(t.node))return;let s=this._rowElements.slice(-1)[0];if(i.node.compareDocumentPosition(s)&(Node.DOCUMENT_POSITION_CONTAINED_BY|Node.DOCUMENT_POSITION_PRECEDING)&&(i={node:s,offset:s.textContent?.length??0}),!this._rowContainer.contains(i.node))return;let r=({node:a,offset:l})=>{let h=a instanceof Text?a.parentNode:a,d=parseInt(h?.getAttribute("aria-posinset"),10)-1;if(isNaN(d))return console.warn("row is invalid. Race condition?"),null;let c=this._rowColumns.get(h);if(!c)return console.warn("columns is null. Race condition?"),null;let u=l<c.length?c[l]:c.slice(-1)[0]+1;return u>=this._terminal.cols&&(++d,u=0),{row:d,column:u}},n=r(t),o=r(i);if(!(!n||!o)){if(n.row>o.row||n.row===o.row&&n.column>=o.column)throw new Error("invalid range");this._terminal.select(n.column,n.row,(o.row-n.row)*this._terminal.cols-n.column+o.column)}}_handleResize(e){this._rowElements[this._rowElements.length-1].removeEventListener("focus",this._bottomBoundaryFocusListener);for(let t=this._rowContainer.children.length;t<this._terminal.rows;t++)this._rowElements[t]=this._createAccessibilityTreeNode(),this._rowContainer.appendChild(this._rowElements[t]);for(;this._rowElements.length>e;)this._rowContainer.removeChild(this._rowElements.pop());this._rowElements[this._rowElements.length-1].addEventListener("focus",this._bottomBoundaryFocusListener),this._refreshRowsDimensions()}_createAccessibilityTreeNode(){let e=this._coreBrowserService.mainDocument.createElement("div");return e.setAttribute("role","listitem"),e.tabIndex=-1,this._refreshRowDimensions(e),e}_refreshRowsDimensions(){if(this._renderService.dimensions.css.cell.height){Object.assign(this._accessibilityContainer.style,{width:`${this._renderService.dimensions.css.canvas.width}px`,fontSize:`${this._terminal.options.fontSize}px`}),this._rowElements.length!==this._terminal.rows&&this._handleResize(this._terminal.rows);for(let e=0;e<this._terminal.rows;e++)this._refreshRowDimensions(this._rowElements[e]),this._alignRowWidth(this._rowElements[e])}}_refreshRowDimensions(e){e.style.height=`${this._renderService.dimensions.css.cell.height}px`}_alignRowWidth(e){e.style.transform="";let t=e.getBoundingClientRect().width,i=this._rowColumns.get(e)?.slice(-1)?.[0];if(!i)return;let s=i*this._renderService.dimensions.css.cell.width;e.style.transform=`scaleX(${s/t})`}};si=q([y(1,_s),y(2,Oe),y(3,Ie)],si);var ds=class extends R{constructor(e,t,i,s,r){super(),this._element=e,this._mouseService=t,this._renderService=i,this._bufferService=s,this._linkProviderService=r,this._linkCacheDisposables=[],this._isMouseOut=!0,this._wasResized=!1,this._activeLine=-1,this._onShowLinkUnderline=this._register(new v),this.onShowLinkUnderline=this._onShowLinkUnderline.event,this._onHideLinkUnderline=this._register(new v),this.onHideLinkUnderline=this._onHideLinkUnderline.event,this._register(W(()=>{Qe(this._linkCacheDisposables),this._linkCacheDisposables.length=0,this._lastMouseEvent=void 0,this._activeProviderReplies?.clear()})),this._register(this._bufferService.onResize(()=>{this._clearCurrentLink(),this._wasResized=!0})),this._register(B(this._element,"mouseleave",()=>{this._isMouseOut=!0,this._clearCurrentLink()})),this._register(B(this._element,"mousemove",this._handleMouseMove.bind(this))),this._register(B(this._element,"mousedown",this._handleMouseDown.bind(this))),this._register(B(this._element,"mouseup",this._handleMouseUp.bind(this)))}get currentLink(){return this._currentLink}_handleMouseMove(e){this._lastMouseEvent=e;let t=this._positionFromMouseEvent(e,this._element,this._mouseService);if(!t)return;this._isMouseOut=!1;let i=e.composedPath();for(let s=0;s<i.length;s++){let r=i[s];if(r.classList.contains("xterm"))break;if(r.classList.contains("xterm-hover"))return}(!this._lastBufferCell||t.x!==this._lastBufferCell.x||t.y!==this._lastBufferCell.y)&&(this._handleHover(t),this._lastBufferCell=t)}_handleHover(e){if(this._activeLine!==e.y||this._wasResized){this._clearCurrentLink(),this._askForLink(e,!1),this._wasResized=!1;return}this._currentLink&&this._linkAtPosition(this._currentLink.link,e)||(this._clearCurrentLink(),this._askForLink(e,!0))}_askForLink(e,t){(!this._activeProviderReplies||!t)&&(this._activeProviderReplies?.forEach(s=>{s?.forEach(r=>{r.link.dispose&&r.link.dispose()})}),this._activeProviderReplies=new Map,this._activeLine=e.y);let i=!1;for(let[s,r]of this._linkProviderService.linkProviders.entries())t?this._activeProviderReplies?.get(s)&&(i=this._checkLinkProviderResult(s,e,i)):r.provideLinks(e.y,n=>{if(this._isMouseOut)return;let o=n?.map(a=>({link:a}));this._activeProviderReplies?.set(s,o),i=this._checkLinkProviderResult(s,e,i),this._activeProviderReplies?.size===this._linkProviderService.linkProviders.length&&this._removeIntersectingLinks(e.y,this._activeProviderReplies)})}_removeIntersectingLinks(e,t){let i=new Set;for(let s=0;s<t.size;s++){let r=t.get(s);if(r)for(let n=0;n<r.length;n++){let o=r[n],a=o.link.range.start.y<e?0:o.link.range.start.x,l=o.link.range.end.y>e?this._bufferService.cols:o.link.range.end.x;for(let h=a;h<=l;h++){if(i.has(h)){r.splice(n--,1);break}i.add(h)}}}}_checkLinkProviderResult(e,t,i){if(!this._activeProviderReplies)return i;let s=this._activeProviderReplies.get(e),r=!1;for(let n=0;n<e;n++)(!this._activeProviderReplies.has(n)||this._activeProviderReplies.get(n))&&(r=!0);if(!r&&s){let n=s.find(o=>this._linkAtPosition(o.link,t));n&&(i=!0,this._handleNewLink(n))}if(this._activeProviderReplies.size===this._linkProviderService.linkProviders.length&&!i)for(let n=0;n<this._activeProviderReplies.size;n++){let o=this._activeProviderReplies.get(n)?.find(a=>this._linkAtPosition(a.link,t));if(o){i=!0,this._handleNewLink(o);break}}return i}_handleMouseDown(){this._mouseDownLink=this._currentLink}_handleMouseUp(e){if(!this._currentLink)return;let t=this._positionFromMouseEvent(e,this._element,this._mouseService);t&&this._mouseDownLink&&tl(this._mouseDownLink.link,this._currentLink.link)&&this._linkAtPosition(this._currentLink.link,t)&&this._currentLink.link.activate(e,this._currentLink.link.text)}_clearCurrentLink(e,t){!this._currentLink||!this._lastMouseEvent||(!e||!t||this._currentLink.link.range.start.y>=e&&this._currentLink.link.range.end.y<=t)&&(this._linkLeave(this._element,this._currentLink.link,this._lastMouseEvent),this._currentLink=void 0,Qe(this._linkCacheDisposables),this._linkCacheDisposables.length=0)}_handleNewLink(e){if(!this._lastMouseEvent)return;let t=this._positionFromMouseEvent(this._lastMouseEvent,this._element,this._mouseService);t&&this._linkAtPosition(e.link,t)&&(this._currentLink=e,this._currentLink.state={decorations:{underline:e.link.decorations===void 0?!0:e.link.decorations.underline,pointerCursor:e.link.decorations===void 0?!0:e.link.decorations.pointerCursor},isHovered:!0},this._linkHover(this._element,e.link,this._lastMouseEvent),e.link.decorations={},Object.defineProperties(e.link.decorations,{pointerCursor:{get:()=>this._currentLink?.state?.decorations.pointerCursor,set:i=>{this._currentLink?.state&&this._currentLink.state.decorations.pointerCursor!==i&&(this._currentLink.state.decorations.pointerCursor=i,this._currentLink.state.isHovered&&this._element.classList.toggle("xterm-cursor-pointer",i))}},underline:{get:()=>this._currentLink?.state?.decorations.underline,set:i=>{this._currentLink?.state&&this._currentLink?.state?.decorations.underline!==i&&(this._currentLink.state.decorations.underline=i,this._currentLink.state.isHovered&&this._fireUnderlineEvent(e.link,i))}}}),this._linkCacheDisposables.push(this._renderService.onRenderedViewportChange(i=>{if(!this._currentLink)return;let s=i.start===0?0:i.start+1+this._bufferService.buffer.ydisp,r=this._bufferService.buffer.ydisp+1+i.end;if(this._currentLink.link.range.start.y>=s&&this._currentLink.link.range.end.y<=r&&(this._clearCurrentLink(s,r),this._lastMouseEvent)){let n=this._positionFromMouseEvent(this._lastMouseEvent,this._element,this._mouseService);n&&this._askForLink(n,!1)}})))}_linkHover(e,t,i){this._currentLink?.state&&(this._currentLink.state.isHovered=!0,this._currentLink.state.decorations.underline&&this._fireUnderlineEvent(t,!0),this._currentLink.state.decorations.pointerCursor&&e.classList.add("xterm-cursor-pointer")),t.hover&&t.hover(i,t.text)}_fireUnderlineEvent(e,t){let i=e.range,s=this._bufferService.buffer.ydisp,r=this._createLinkUnderlineEvent(i.start.x-1,i.start.y-s-1,i.end.x,i.end.y-s-1,void 0);(t?this._onShowLinkUnderline:this._onHideLinkUnderline).fire(r)}_linkLeave(e,t,i){this._currentLink?.state&&(this._currentLink.state.isHovered=!1,this._currentLink.state.decorations.underline&&this._fireUnderlineEvent(t,!1),this._currentLink.state.decorations.pointerCursor&&e.classList.remove("xterm-cursor-pointer")),t.leave&&t.leave(i,t.text)}_linkAtPosition(e,t){let i=e.range.start.y*this._bufferService.cols+e.range.start.x,s=e.range.end.y*this._bufferService.cols+e.range.end.x,r=t.y*this._bufferService.cols+t.x;return i<=r&&r<=s}_positionFromMouseEvent(e,t,i){let s=i.getCoords(e,t,this._bufferService.cols,this._bufferService.rows);if(s)return{x:s[0],y:s[1]+this._bufferService.buffer.ydisp}}_createLinkUnderlineEvent(e,t,i,s,r){return{x1:e,y1:t,x2:i,y2:s,cols:this._bufferService.cols,fg:r}}};ds=q([y(1,us),y(2,Ie),y(3,ce),y(4,Ir)],ds);function tl(e,t){return e.text===t.text&&e.range.start.x===t.range.start.x&&e.range.start.y===t.range.start.y&&e.range.end.x===t.range.end.x&&e.range.end.y===t.range.end.y}var il=class extends Ya{constructor(e={}){super(e),this._linkifier=this._register(new rt),this.browser=dn,this._keyDownHandled=!1,this._keyDownSeen=!1,this._keyPressHandled=!1,this._unprocessedDeadKey=!1,this._accessibilityManager=this._register(new rt),this._onCursorMove=this._register(new v),this.onCursorMove=this._onCursorMove.event,this._onKey=this._register(new v),this.onKey=this._onKey.event,this._onRender=this._register(new v),this.onRender=this._onRender.event,this._onSelectionChange=this._register(new v),this.onSelectionChange=this._onSelectionChange.event,this._onTitleChange=this._register(new v),this.onTitleChange=this._onTitleChange.event,this._onBell=this._register(new v),this.onBell=this._onBell.event,this._onFocus=this._register(new v),this._onBlur=this._register(new v),this._onA11yCharEmitter=this._register(new v),this._onA11yTabEmitter=this._register(new v),this._onWillOpen=this._register(new v),this._setup(),this._decorationService=this._instantiationService.createInstance(Ja),this._instantiationService.setService(Rt,this._decorationService),this._linkProviderService=this._instantiationService.createInstance(Uh),this._instantiationService.setService(Ir,this._linkProviderService),this._linkProviderService.registerLinkProvider(this._instantiationService.createInstance(Mi)),this._register(this._inputHandler.onRequestBell(()=>this._onBell.fire())),this._register(this._inputHandler.onRequestRefreshRows(t=>this.refresh(t?.start??0,t?.end??this.rows-1))),this._register(this._inputHandler.onRequestSendFocus(()=>this._reportFocus())),this._register(this._inputHandler.onRequestReset(()=>this.reset())),this._register(this._inputHandler.onRequestWindowsOptionsReport(t=>this._reportWindowsOptions(t))),this._register(this._inputHandler.onColor(t=>this._handleColorEvent(t))),this._register(oe.forward(this._inputHandler.onCursorMove,this._onCursorMove)),this._register(oe.forward(this._inputHandler.onTitleChange,this._onTitleChange)),this._register(oe.forward(this._inputHandler.onA11yChar,this._onA11yCharEmitter)),this._register(oe.forward(this._inputHandler.onA11yTab,this._onA11yTabEmitter)),this._register(this._bufferService.onResize(t=>this._afterResize(t.cols,t.rows))),this._register(W(()=>{this._customKeyEventHandler=void 0,this.element?.parentNode?.removeChild(this.element)}))}get linkifier(){return this._linkifier.value}get onFocus(){return this._onFocus.event}get onBlur(){return this._onBlur.event}get onA11yChar(){return this._onA11yCharEmitter.event}get onA11yTab(){return this._onA11yTabEmitter.event}get onWillOpen(){return this._onWillOpen.event}_handleColorEvent(e){if(this._themeService)for(let t of e){let i,s="";switch(t.index){case 256:i="foreground",s="10";break;case 257:i="background",s="11";break;case 258:i="cursor",s="12";break;default:i="ansi",s="4;"+t.index}switch(t.type){case 0:let r=H.toColorRGB(i==="ansi"?this._themeService.colors.ansi[t.index]:this._themeService.colors[i]);this.coreService.triggerDataEvent(`${g.ESC}]${s};${Fa(r)}${ln.ST}`);break;case 1:if(i==="ansi")this._themeService.modifyColors(n=>n.ansi[t.index]=X.toColor(...t.color));else{let n=i;this._themeService.modifyColors(o=>o[n]=X.toColor(...t.color))}break;case 2:this._themeService.restoreColor(t.index);break}}}_setup(){super._setup(),this._customKeyEventHandler=void 0}get buffer(){return this.buffers.active}focus(){this.textarea&&this.textarea.focus({preventScroll:!0})}_handleScreenReaderModeOptionChange(e){e?!this._accessibilityManager.value&&this._renderService&&(this._accessibilityManager.value=this._instantiationService.createInstance(si,this)):this._accessibilityManager.clear()}_handleTextAreaFocus(e){this.coreService.decPrivateModes.sendFocus&&this.coreService.triggerDataEvent(g.ESC+"[I"),this.element.classList.add("focus"),this._showCursor(),this._onFocus.fire()}blur(){return this.textarea?.blur()}_handleTextAreaBlur(){this.textarea.value="",this.refresh(this.buffer.y,this.buffer.y),this.coreService.decPrivateModes.sendFocus&&this.coreService.triggerDataEvent(g.ESC+"[O"),this.element.classList.remove("focus"),this._onBlur.fire()}_syncTextArea(){if(!this.textarea||!this.buffer.isCursorInViewport||this._compositionHelper.isComposing||!this._renderService)return;let e=this.buffer.ybase+this.buffer.y,t=this.buffer.lines.get(e);if(!t)return;let i=Math.min(this.buffer.x,this.cols-1),s=this._renderService.dimensions.css.cell.height,r=t.getWidth(i),n=this._renderService.dimensions.css.cell.width*r,o=this.buffer.y*this._renderService.dimensions.css.cell.height,a=i*this._renderService.dimensions.css.cell.width;this.textarea.style.left=a+"px",this.textarea.style.top=o+"px",this.textarea.style.width=n+"px",this.textarea.style.height=s+"px",this.textarea.style.lineHeight=s+"px",this.textarea.style.zIndex="-5"}_initGlobal(){this._bindKeys(),this._register(B(this.element,"copy",t=>{this.hasSelection()&&Mn(t,this._selectionService)}));let e=t=>Pn(t,this.textarea,this.coreService,this.optionsService);this._register(B(this.textarea,"paste",e)),this._register(B(this.element,"paste",e)),_n?this._register(B(this.element,"mousedown",t=>{t.button===2&&ks(t,this.textarea,this.screenElement,this._selectionService,this.options.rightClickSelectsWord)})):this._register(B(this.element,"contextmenu",t=>{ks(t,this.textarea,this.screenElement,this._selectionService,this.options.rightClickSelectsWord)})),bs&&this._register(B(this.element,"auxclick",t=>{t.button===1&&Dr(t,this.textarea,this.screenElement)}))}_bindKeys(){this._register(B(this.textarea,"keyup",e=>this._keyUp(e),!0)),this._register(B(this.textarea,"keydown",e=>this._keyDown(e),!0)),this._register(B(this.textarea,"keypress",e=>this._keyPress(e),!0)),this._register(B(this.textarea,"compositionstart",()=>this._compositionHelper.compositionstart())),this._register(B(this.textarea,"compositionupdate",e=>this._compositionHelper.compositionupdate(e))),this._register(B(this.textarea,"compositionend",()=>this._compositionHelper.compositionend())),this._register(B(this.textarea,"input",e=>this._inputEvent(e),!0)),this._register(this.onRender(()=>this._compositionHelper.updateCompositionElements()))}open(e){if(!e)throw new Error("Terminal requires a parent element.");if(e.isConnected||this._logService.debug("Terminal.open was called on an element that was not attached to the DOM"),this.element?.ownerDocument.defaultView&&this._coreBrowserService){this.element.ownerDocument.defaultView!==this._coreBrowserService.window&&(this._coreBrowserService.window=this.element.ownerDocument.defaultView);return}this._document=e.ownerDocument,this.options.documentOverride&&this.options.documentOverride instanceof Document&&(this._document=this.optionsService.rawOptions.documentOverride),this.element=this._document.createElement("div"),this.element.dir="ltr",this.element.classList.add("terminal"),this.element.classList.add("xterm"),e.appendChild(this.element);let t=this._document.createDocumentFragment();this._viewportElement=this._document.createElement("div"),this._viewportElement.classList.add("xterm-viewport"),t.appendChild(this._viewportElement),this.screenElement=this._document.createElement("div"),this.screenElement.classList.add("xterm-screen"),this._register(B(this.screenElement,"mousemove",r=>this.updateCursorStyle(r))),this._helperContainer=this._document.createElement("div"),this._helperContainer.classList.add("xterm-helpers"),this.screenElement.appendChild(this._helperContainer),t.appendChild(this.screenElement);let i=this.textarea=this._document.createElement("textarea");this.textarea.classList.add("xterm-helper-textarea"),this.textarea.setAttribute("aria-label",Bi.get()),pn||this.textarea.setAttribute("aria-multiline","false"),this.textarea.setAttribute("autocorrect","off"),this.textarea.setAttribute("autocapitalize","off"),this.textarea.setAttribute("spellcheck","false"),this.textarea.tabIndex=0,this._register(this.optionsService.onSpecificOptionChange("disableStdin",()=>i.readOnly=this.optionsService.rawOptions.disableStdin)),this.textarea.readOnly=this.optionsService.rawOptions.disableStdin,this._coreBrowserService=this._register(this._instantiationService.createInstance($h,this.textarea,e.ownerDocument.defaultView??window,this._document??typeof window<"u"?window.document:null)),this._instantiationService.setService(Oe,this._coreBrowserService),this._register(B(this.textarea,"focus",r=>this._handleTextAreaFocus(r))),this._register(B(this.textarea,"blur",()=>this._handleTextAreaBlur())),this._helperContainer.appendChild(this.textarea),this._charSizeService=this._instantiationService.createInstance(Qi,this._document,this._helperContainer),this._instantiationService.setService(ni,this._charSizeService),this._themeService=this._instantiationService.createInstance(ss),this._instantiationService.setService(nt,this._themeService),this._characterJoinerService=this._instantiationService.createInstance(ei),this._instantiationService.setService(Or,this._characterJoinerService),this._renderService=this._register(this._instantiationService.createInstance(ts,this.rows,this.screenElement)),this._instantiationService.setService(Ie,this._renderService),this._register(this._renderService.onRenderedViewportChange(r=>this._onRender.fire(r))),this.onResize(r=>this._renderService.resize(r.cols,r.rows)),this._compositionView=this._document.createElement("div"),this._compositionView.classList.add("composition-view"),this._compositionHelper=this._instantiationService.createInstance(Gi,this.textarea,this._compositionView),this._helperContainer.appendChild(this._compositionView),this._mouseService=this._instantiationService.createInstance(es),this._instantiationService.setService(us,this._mouseService);let s=this._linkifier.value=this._register(this._instantiationService.createInstance(ds,this.screenElement));this.element.appendChild(t);try{this._onWillOpen.fire(this.element)}catch{}this._renderService.hasRenderer()||this._renderService.setRenderer(this._createRenderer()),this._register(this.onCursorMove(()=>{this._renderService.handleCursorMove(),this._syncTextArea()})),this._register(this.onResize(()=>this._renderService.handleResize(this.cols,this.rows))),this._register(this.onBlur(()=>this._renderService.handleBlur())),this._register(this.onFocus(()=>this._renderService.handleFocus())),this._viewport=this._register(this._instantiationService.createInstance(Xi,this.element,this.screenElement)),this._register(this._viewport.onRequestScrollLines(r=>{super.scrollLines(r,!1),this.refresh(0,this.rows-1)})),this._selectionService=this._register(this._instantiationService.createInstance(is,this.element,this.screenElement,s)),this._instantiationService.setService(zn,this._selectionService),this._register(this._selectionService.onRequestScrollLines(r=>this.scrollLines(r.amount,r.suppressScrollEvent))),this._register(this._selectionService.onSelectionChange(()=>this._onSelectionChange.fire())),this._register(this._selectionService.onRequestRedraw(r=>this._renderService.handleSelectionChanged(r.start,r.end,r.columnSelectMode))),this._register(this._selectionService.onLinuxMouseSelection(r=>{this.textarea.value=r,this.textarea.focus(),this.textarea.select()})),this._register(oe.any(this._onScroll.event,this._inputHandler.onScroll)(()=>{this._selectionService.refresh(),this._viewport?.queueSync()})),this._register(this._instantiationService.createInstance(ji,this.screenElement)),this._register(B(this.element,"mousedown",r=>this._selectionService.handleMouseDown(r))),this.coreMouseService.areMouseEventsActive?(this._selectionService.disable(),this.element.classList.add("enable-mouse-events")):this._selectionService.enable(),this.options.screenReaderMode&&(this._accessibilityManager.value=this._instantiationService.createInstance(si,this)),this._register(this.optionsService.onSpecificOptionChange("screenReaderMode",r=>this._handleScreenReaderModeOptionChange(r))),this.options.overviewRuler.width&&(this._overviewRulerRenderer=this._register(this._instantiationService.createInstance(Qt,this._viewportElement,this.screenElement))),this.optionsService.onSpecificOptionChange("overviewRuler",r=>{!this._overviewRulerRenderer&&r&&this._viewportElement&&this.screenElement&&(this._overviewRulerRenderer=this._register(this._instantiationService.createInstance(Qt,this._viewportElement,this.screenElement)))}),this._charSizeService.measure(),this.refresh(0,this.rows-1),this._initGlobal(),this.bindMouse()}_createRenderer(){return this._instantiationService.createInstance(Zi,this,this._document,this.element,this.screenElement,this._viewportElement,this._helperContainer,this.linkifier)}bindMouse(){let e=this,t=this.element;function i(n){let o=e._mouseService.getMouseReportCoords(n,e.screenElement);if(!o)return!1;let a,l;switch(n.overrideType||n.type){case"mousemove":l=32,n.buttons===void 0?(a=3,n.button!==void 0&&(a=n.button<3?n.button:3)):a=n.buttons&1?0:n.buttons&4?1:n.buttons&2?2:3;break;case"mouseup":l=0,a=n.button<3?n.button:3;break;case"mousedown":l=1,a=n.button<3?n.button:3;break;case"wheel":if(e._customWheelEventHandler&&e._customWheelEventHandler(n)===!1)return!1;let h=n.deltaY;if(h===0||e.coreMouseService.consumeWheelEvent(n,e._renderService?.dimensions?.device?.cell?.height,e._coreBrowserService?.dpr)===0)return!1;l=h<0?0:1,a=4;break;default:return!1}return l===void 0||a===void 0||a>4?!1:e.coreMouseService.triggerMouseEvent({col:o.col,row:o.row,x:o.x,y:o.y,button:a,action:l,ctrl:n.ctrlKey,alt:n.altKey,shift:n.shiftKey})}let s={mouseup:null,wheel:null,mousedrag:null,mousemove:null},r={mouseup:n=>(i(n),n.buttons||(this._document.removeEventListener("mouseup",s.mouseup),s.mousedrag&&this._document.removeEventListener("mousemove",s.mousedrag)),this.cancel(n)),wheel:n=>(i(n),this.cancel(n,!0)),mousedrag:n=>{n.buttons&&i(n)},mousemove:n=>{n.buttons||i(n)}};this._register(this.coreMouseService.onProtocolChange(n=>{n?(this.optionsService.rawOptions.logLevel==="debug"&&this._logService.debug("Binding to mouse events:",this.coreMouseService.explainEvents(n)),this.element.classList.add("enable-mouse-events"),this._selectionService.disable()):(this._logService.debug("Unbinding from mouse events."),this.element.classList.remove("enable-mouse-events"),this._selectionService.enable()),n&8?s.mousemove||(t.addEventListener("mousemove",r.mousemove),s.mousemove=r.mousemove):(t.removeEventListener("mousemove",s.mousemove),s.mousemove=null),n&16?s.wheel||(t.addEventListener("wheel",r.wheel,{passive:!1}),s.wheel=r.wheel):(t.removeEventListener("wheel",s.wheel),s.wheel=null),n&2?s.mouseup||(s.mouseup=r.mouseup):(this._document.removeEventListener("mouseup",s.mouseup),s.mouseup=null),n&4?s.mousedrag||(s.mousedrag=r.mousedrag):(this._document.removeEventListener("mousemove",s.mousedrag),s.mousedrag=null)})),this.coreMouseService.activeProtocol=this.coreMouseService.activeProtocol,this._register(B(t,"mousedown",n=>{if(n.preventDefault(),this.focus(),!(!this.coreMouseService.areMouseEventsActive||this._selectionService.shouldForceSelection(n)))return i(n),s.mouseup&&this._document.addEventListener("mouseup",s.mouseup),s.mousedrag&&this._document.addEventListener("mousemove",s.mousedrag),this.cancel(n)})),this._register(B(t,"wheel",n=>{if(!s.wheel){if(this._customWheelEventHandler&&this._customWheelEventHandler(n)===!1)return!1;if(!this.buffer.hasScrollback){if(n.deltaY===0)return!1;if(e.coreMouseService.consumeWheelEvent(n,e._renderService?.dimensions?.device?.cell?.height,e._coreBrowserService?.dpr)===0)return this.cancel(n,!0);let o=g.ESC+(this.coreService.decPrivateModes.applicationCursorKeys?"O":"[")+(n.deltaY<0?"A":"B");return this.coreService.triggerDataEvent(o,!0),this.cancel(n,!0)}}},{passive:!1}))}refresh(e,t){this._renderService?.refreshRows(e,t)}updateCursorStyle(e){this._selectionService?.shouldColumnSelect(e)?this.element.classList.add("column-select"):this.element.classList.remove("column-select")}_showCursor(){this.coreService.isCursorInitialized||(this.coreService.isCursorInitialized=!0,this.refresh(this.buffer.y,this.buffer.y))}scrollLines(e,t){this._viewport?this._viewport.scrollLines(e):super.scrollLines(e,t),this.refresh(0,this.rows-1)}scrollPages(e){this.scrollLines(e*(this.rows-1))}scrollToTop(){this.scrollLines(-this._bufferService.buffer.ydisp)}scrollToBottom(e){e&&this._viewport?this._viewport.scrollToLine(this.buffer.ybase,!0):this.scrollLines(this._bufferService.buffer.ybase-this._bufferService.buffer.ydisp)}scrollToLine(e){let t=e-this._bufferService.buffer.ydisp;t!==0&&this.scrollLines(t)}paste(e){Er(e,this.textarea,this.coreService,this.optionsService)}attachCustomKeyEventHandler(e){this._customKeyEventHandler=e}attachCustomWheelEventHandler(e){this._customWheelEventHandler=e}registerLinkProvider(e){return this._linkProviderService.registerLinkProvider(e)}registerCharacterJoiner(e){if(!this._characterJoinerService)throw new Error("Terminal must be opened first");let t=this._characterJoinerService.register(e);return this.refresh(0,this.rows-1),t}deregisterCharacterJoiner(e){if(!this._characterJoinerService)throw new Error("Terminal must be opened first");this._characterJoinerService.deregister(e)&&this.refresh(0,this.rows-1)}get markers(){return this.buffer.markers}registerMarker(e){return this.buffer.addMarker(this.buffer.ybase+this.buffer.y+e)}registerDecoration(e){return this._decorationService.registerDecoration(e)}hasSelection(){return this._selectionService?this._selectionService.hasSelection:!1}select(e,t,i){this._selectionService.setSelection(e,t,i)}getSelection(){return this._selectionService?this._selectionService.selectionText:""}getSelectionPosition(){if(!(!this._selectionService||!this._selectionService.hasSelection))return{start:{x:this._selectionService.selectionStart[0],y:this._selectionService.selectionStart[1]},end:{x:this._selectionService.selectionEnd[0],y:this._selectionService.selectionEnd[1]}}}clearSelection(){this._selectionService?.clearSelection()}selectAll(){this._selectionService?.selectAll()}selectLines(e,t){this._selectionService?.selectLines(e,t)}_keyDown(e){if(this._keyDownHandled=!1,this._keyDownSeen=!0,this._customKeyEventHandler&&this._customKeyEventHandler(e)===!1)return!1;let t=this.browser.isMac&&this.options.macOptionIsMeta&&e.altKey;if(!t&&!this._compositionHelper.keydown(e))return this.options.scrollOnUserInput&&this.buffer.ybase!==this.buffer.ydisp&&this.scrollToBottom(!0),!1;!t&&(e.key==="Dead"||e.key==="AltGraph")&&(this._unprocessedDeadKey=!0);let i=ja(e,this.coreService.decPrivateModes.applicationCursorKeys,this.browser.isMac,this.options.macOptionIsMeta);if(this.updateCursorStyle(e),i.type===3||i.type===2){let s=this.rows-1;return this.scrollLines(i.type===2?-s:s),this.cancel(e,!0)}if(i.type===1&&this.selectAll(),this._isThirdLevelShift(this.browser,e)||(i.cancel&&this.cancel(e,!0),!i.key)||e.key&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key.length===1&&e.key.charCodeAt(0)>=65&&e.key.charCodeAt(0)<=90)return!0;if(this._unprocessedDeadKey)return this._unprocessedDeadKey=!1,!0;if((i.key===g.ETX||i.key===g.CR)&&(this.textarea.value=""),this._onKey.fire({key:i.key,domEvent:e}),this._showCursor(),this.coreService.triggerDataEvent(i.key,!0),!this.optionsService.rawOptions.screenReaderMode||e.altKey||e.ctrlKey)return this.cancel(e,!0);this._keyDownHandled=!0}_isThirdLevelShift(e,t){let i=e.isMac&&!this.options.macOptionIsMeta&&t.altKey&&!t.ctrlKey&&!t.metaKey||e.isWindows&&t.altKey&&t.ctrlKey&&!t.metaKey||e.isWindows&&t.getModifierState("AltGraph");return t.type==="keypress"?i:i&&(!t.keyCode||t.keyCode>47)}_keyUp(e){this._keyDownSeen=!1,!(this._customKeyEventHandler&&this._customKeyEventHandler(e)===!1)&&(sl(e)||this.focus(),this.updateCursorStyle(e),this._keyPressHandled=!1)}_keyPress(e){let t;if(this._keyPressHandled=!1,this._keyDownHandled||this._customKeyEventHandler&&this._customKeyEventHandler(e)===!1)return!1;if(this.cancel(e),e.charCode)t=e.charCode;else if(e.which===null||e.which===void 0)t=e.keyCode;else if(e.which!==0&&e.charCode!==0)t=e.which;else return!1;return!t||(e.altKey||e.ctrlKey||e.metaKey)&&!this._isThirdLevelShift(this.browser,e)?!1:(t=String.fromCharCode(t),this._onKey.fire({key:t,domEvent:e}),this._showCursor(),this.coreService.triggerDataEvent(t,!0),this._keyPressHandled=!0,this._unprocessedDeadKey=!1,!0)}_inputEvent(e){if(e.data&&e.inputType==="insertText"&&(!e.composed||!this._keyDownSeen)&&!this.optionsService.rawOptions.screenReaderMode){if(this._keyPressHandled)return!1;this._unprocessedDeadKey=!1;let t=e.data;return this.coreService.triggerDataEvent(t,!0),this.cancel(e),!0}return!1}resize(e,t){if(e===this.cols&&t===this.rows){this._charSizeService&&!this._charSizeService.hasValidSize&&this._charSizeService.measure();return}super.resize(e,t)}_afterResize(e,t){this._charSizeService?.measure()}clear(){if(!(this.buffer.ybase===0&&this.buffer.y===0)){this.buffer.clearAllMarkers(),this.buffer.lines.set(0,this.buffer.lines.get(this.buffer.ybase+this.buffer.y)),this.buffer.lines.length=1,this.buffer.ydisp=0,this.buffer.ybase=0,this.buffer.y=0;for(let e=1;e<this.rows;e++)this.buffer.lines.push(this.buffer.getBlankLine(Y));this._onScroll.fire({position:this.buffer.ydisp}),this.refresh(0,this.rows-1)}}reset(){this.options.rows=this.rows,this.options.cols=this.cols;let e=this._customKeyEventHandler;this._setup(),super.reset(),this._selectionService?.reset(),this._decorationService.reset(),this._customKeyEventHandler=e,this.refresh(0,this.rows-1)}clearTextureAtlas(){this._renderService?.clearTextureAtlas()}_reportFocus(){this.element?.classList.contains("focus")?this.coreService.triggerDataEvent(g.ESC+"[I"):this.coreService.triggerDataEvent(g.ESC+"[O")}_reportWindowsOptions(e){if(this._renderService)switch(e){case 0:let t=this._renderService.dimensions.css.canvas.width.toFixed(0),i=this._renderService.dimensions.css.canvas.height.toFixed(0);this.coreService.triggerDataEvent(`${g.ESC}[4;${i};${t}t`);break;case 1:let s=this._renderService.dimensions.css.cell.width.toFixed(0),r=this._renderService.dimensions.css.cell.height.toFixed(0);this.coreService.triggerDataEvent(`${g.ESC}[6;${r};${s}t`);break}}cancel(e,t){if(!(!this.options.cancelEvents&&!t))return e.preventDefault(),e.stopPropagation(),!1}};function sl(e){return e.keyCode===16||e.keyCode===17||e.keyCode===18}var rl=class{constructor(){this._addons=[]}dispose(){for(let e=this._addons.length-1;e>=0;e--)this._addons[e].instance.dispose()}loadAddon(e,t){let i={instance:t,dispose:t.dispose,isDisposed:!1};this._addons.push(i),t.dispose=()=>this._wrappedAddonDispose(i),t.activate(e)}_wrappedAddonDispose(e){if(e.isDisposed)return;let t=-1;for(let i=0;i<this._addons.length;i++)if(this._addons[i]===e){t=i;break}if(t===-1)throw new Error("Could not dispose an addon that has not been loaded");e.isDisposed=!0,e.dispose.apply(e.instance),this._addons.splice(t,1)}},nl=class{constructor(e){this._line=e}get isWrapped(){return this._line.isWrapped}get length(){return this._line.length}getCell(e,t){if(!(e<0||e>=this._line.length))return t?(this._line.loadCell(e,t),t):this._line.loadCell(e,new we)}translateToString(e,t,i){return this._line.translateToString(e,t,i)}},kr=class{constructor(e,t){this._buffer=e,this.type=t}init(e){return this._buffer=e,this}get cursorY(){return this._buffer.y}get cursorX(){return this._buffer.x}get viewportY(){return this._buffer.ydisp}get baseY(){return this._buffer.ybase}get length(){return this._buffer.lines.length}getLine(e){let t=this._buffer.lines.get(e);if(t)return new nl(t)}getNullCell(){return new we}},ol=class extends R{constructor(e){super(),this._core=e,this._onBufferChange=this._register(new v),this.onBufferChange=this._onBufferChange.event,this._normal=new kr(this._core.buffers.normal,"normal"),this._alternate=new kr(this._core.buffers.alt,"alternate"),this._core.buffers.onBufferActivate(()=>this._onBufferChange.fire(this.active))}get active(){if(this._core.buffers.active===this._core.buffers.normal)return this.normal;if(this._core.buffers.active===this._core.buffers.alt)return this.alternate;throw new Error("Active buffer is neither normal nor alternate")}get normal(){return this._normal.init(this._core.buffers.normal)}get alternate(){return this._alternate.init(this._core.buffers.alt)}},hl=class{constructor(e){this._core=e}registerCsiHandler(e,t){return this._core.registerCsiHandler(e,i=>t(i.toArray()))}addCsiHandler(e,t){return this.registerCsiHandler(e,t)}registerDcsHandler(e,t){return this._core.registerDcsHandler(e,(i,s)=>t(i,s.toArray()))}addDcsHandler(e,t){return this.registerDcsHandler(e,t)}registerEscHandler(e,t){return this._core.registerEscHandler(e,t)}addEscHandler(e,t){return this.registerEscHandler(e,t)}registerOscHandler(e,t){return this._core.registerOscHandler(e,t)}addOscHandler(e,t){return this.registerOscHandler(e,t)}},al=class{constructor(e){this._core=e}register(e){this._core.unicodeService.register(e)}get versions(){return this._core.unicodeService.versions}get activeVersion(){return this._core.unicodeService.activeVersion}set activeVersion(e){this._core.unicodeService.activeVersion=e}},ll=["cols","rows"],Ee=0,xn=class extends R{constructor(e){super(),this._core=this._register(new il(e)),this._addonManager=this._register(new rl),this._publicOptions={...this._core.options};let t=s=>this._core.options[s],i=(s,r)=>{this._checkReadonlyOptions(s),this._core.options[s]=r};for(let s in this._core.options){let r={get:t.bind(this,s),set:i.bind(this,s)};Object.defineProperty(this._publicOptions,s,r)}}_checkReadonlyOptions(e){if(ll.includes(e))throw new Error(`Option "${e}" can only be set in the constructor`)}_checkProposedApi(){if(!this._core.optionsService.rawOptions.allowProposedApi)throw new Error("You must set the allowProposedApi option to true to use proposed API")}get onBell(){return this._core.onBell}get onBinary(){return this._core.onBinary}get onCursorMove(){return this._core.onCursorMove}get onData(){return this._core.onData}get onKey(){return this._core.onKey}get onLineFeed(){return this._core.onLineFeed}get onRender(){return this._core.onRender}get onResize(){return this._core.onResize}get onScroll(){return this._core.onScroll}get onSelectionChange(){return this._core.onSelectionChange}get onTitleChange(){return this._core.onTitleChange}get onWriteParsed(){return this._core.onWriteParsed}get element(){return this._core.element}get parser(){return this._parser||(this._parser=new hl(this._core)),this._parser}get unicode(){return this._checkProposedApi(),new al(this._core)}get textarea(){return this._core.textarea}get rows(){return this._core.rows}get cols(){return this._core.cols}get buffer(){return this._buffer||(this._buffer=this._register(new ol(this._core))),this._buffer}get markers(){return this._checkProposedApi(),this._core.markers}get modes(){let e=this._core.coreService.decPrivateModes,t="none";switch(this._core.coreMouseService.activeProtocol){case"X10":t="x10";break;case"VT200":t="vt200";break;case"DRAG":t="drag";break;case"ANY":t="any";break}return{applicationCursorKeysMode:e.applicationCursorKeys,applicationKeypadMode:e.applicationKeypad,bracketedPasteMode:e.bracketedPasteMode,insertMode:this._core.coreService.modes.insertMode,mouseTrackingMode:t,originMode:e.origin,reverseWraparoundMode:e.reverseWraparound,sendFocusMode:e.sendFocus,synchronizedOutputMode:e.synchronizedOutput,wraparoundMode:e.wraparound}}get options(){return this._publicOptions}set options(e){for(let t in e)this._publicOptions[t]=e[t]}blur(){this._core.blur()}focus(){this._core.focus()}input(e,t=!0){this._core.input(e,t)}resize(e,t){this._verifyIntegers(e,t),this._core.resize(e,t)}open(e){this._core.open(e)}attachCustomKeyEventHandler(e){this._core.attachCustomKeyEventHandler(e)}attachCustomWheelEventHandler(e){this._core.attachCustomWheelEventHandler(e)}registerLinkProvider(e){return this._core.registerLinkProvider(e)}registerCharacterJoiner(e){return this._checkProposedApi(),this._core.registerCharacterJoiner(e)}deregisterCharacterJoiner(e){this._checkProposedApi(),this._core.deregisterCharacterJoiner(e)}registerMarker(e=0){return this._verifyIntegers(e),this._core.registerMarker(e)}registerDecoration(e){return this._checkProposedApi(),this._verifyPositiveIntegers(e.x??0,e.width??0,e.height??0),this._core.registerDecoration(e)}hasSelection(){return this._core.hasSelection()}select(e,t,i){this._verifyIntegers(e,t,i),this._core.select(e,t,i)}getSelection(){return this._core.getSelection()}getSelectionPosition(){return this._core.getSelectionPosition()}clearSelection(){this._core.clearSelection()}selectAll(){this._core.selectAll()}selectLines(e,t){this._verifyIntegers(e,t),this._core.selectLines(e,t)}dispose(){super.dispose()}scrollLines(e){this._verifyIntegers(e),this._core.scrollLines(e)}scrollPages(e){this._verifyIntegers(e),this._core.scrollPages(e)}scrollToTop(){this._core.scrollToTop()}scrollToBottom(){this._core.scrollToBottom()}scrollToLine(e){this._verifyIntegers(e),this._core.scrollToLine(e)}clear(){this._core.clear()}write(e,t){this._core.write(e,t)}writeln(e,t){this._core.write(e),this._core.write(`\r
`,t)}paste(e){this._core.paste(e)}refresh(e,t){this._verifyIntegers(e,t),this._core.refresh(e,t)}reset(){this._core.reset()}clearTextureAtlas(){this._core.clearTextureAtlas()}loadAddon(e){this._addonManager.loadAddon(this,e)}static get strings(){return{get promptLabel(){return Bi.get()},set promptLabel(e){Bi.set(e)},get tooMuchOutput(){return Ri.get()},set tooMuchOutput(e){Ri.set(e)}}}_verifyIntegers(...e){for(Ee of e)if(Ee===1/0||isNaN(Ee)||Ee%1!==0)throw new Error("This API only accepts integers")}_verifyPositiveIntegers(...e){for(Ee of e)if(Ee&&(Ee===1/0||isNaN(Ee)||Ee%1!==0||Ee<0))throw new Error("This API only accepts positive integers")}};var cl=2,dl=1,En=class{activate(e){this._terminal=e}dispose(){}fit(){let e=this.proposeDimensions();if(!e||!this._terminal||isNaN(e.cols)||isNaN(e.rows))return;let t=this._terminal._core;(this._terminal.rows!==e.rows||this._terminal.cols!==e.cols)&&(t._renderService.clear(),this._terminal.resize(e.cols,e.rows))}proposeDimensions(){if(!this._terminal||!this._terminal.element||!this._terminal.element.parentElement)return;let e=this._terminal._core._renderService.dimensions;if(e.css.cell.width===0||e.css.cell.height===0)return;let t=this._terminal.options.scrollback===0?0:this._terminal.options.overviewRuler?.width||14,i=window.getComputedStyle(this._terminal.element.parentElement),s=parseInt(i.getPropertyValue("height")),r=Math.max(0,parseInt(i.getPropertyValue("width"))),n=window.getComputedStyle(this._terminal.element),o={top:parseInt(n.getPropertyValue("padding-top")),bottom:parseInt(n.getPropertyValue("padding-bottom")),right:parseInt(n.getPropertyValue("padding-right")),left:parseInt(n.getPropertyValue("padding-left"))},a=o.top+o.bottom,l=o.right+o.left,h=s-a,d=r-l-t;return{cols:Math.max(cl,Math.floor(d/e.css.cell.width)),rows:Math.max(dl,Math.floor(h/e.css.cell.height))}}};window.__SdhXterm={Terminal:xn,FitAddon:En};})();
/*! Bundled license information:

@xterm/xterm/lib/xterm.mjs:
@xterm/addon-fit/lib/addon-fit.mjs:
  (**
   * Copyright (c) 2014-2024 The xterm.js authors. All rights reserved.
   * @license MIT
   *
   * Copyright (c) 2012-2013, Christopher Jeffrey (MIT License)
   * @license MIT
   *
   * Originally forked from (with the author's permission):
   *   Fabrice Bellard's javascript vt100 for jslinux:
   *   http://bellard.org/jslinux/
   *   Copyright (c) 2011 Fabrice Bellard
   *)
*/

    }
    function ensureXterm() {
      if (typeof window !== 'undefined' && window.__SdhXterm) {
        installXtermStyle()
        return Promise.resolve(window.__SdhXterm)
      }
      if (!xtermLoadPromise) {
        xtermLoadPromise = Promise.resolve().then(() => {
          try {
            if (typeof window === 'undefined') throw new Error('no window')
            if (!window.__SdhXterm) installXtermVendor()
            if (!window.__SdhXterm) throw new Error('xterm module did not register')
            installXtermStyle()
            return window.__SdhXterm
          } catch (error) {
            xtermLoadPromise = null
            throw error
          }
        })
      }
      return xtermLoadPromise
    }

    /** Map backend terminal-open failures to actionable localized copy (E1). */
    function workbenchTerminalOpenError(t, message) {
      const text = String(message || '')
      if (/too many terminals/i.test(text)) return t('workbench.errTooManyTerminals')
      if (/unknown (resource|server)/i.test(text)) return t('workbench.errUnknownResource')
      if (/is disabled/i.test(text)) return t('workbench.errDisabledResource')
      if (/terminals are unavailable/i.test(text)) return t('workbench.errTerminalsUnavailable')
      // The transport reports an unreachable host as "Timed out while waiting
      // for handshake" (ssh2's own wording), which used to reach the Chinese UI
      // untranslated; match the handshake phrasing too, not just "timeout".
      if (/connect (ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ENETDOWN|EPIPE)|getaddrinfo (?:ENOTFOUND|EAI_AGAIN)|connect timed out|timed out while (?:connecting|waiting for (?:the )?handshake)|handshake (?:timeout|timed out)/i.test(text)) {
        return t('workbench.errConnect', { msg: text })
      }
      return text
    }

    /** One xterm screen connected to one Host terminal session. */
    function WorkbenchTerminal(props) {
      const t = props.t ?? ((key) => key)
      const hostRef = useRef(null)
      const termRef = useRef(null)
      const fitRef = useRef(null)
      // Refs carry the *latest* values into the async initializer: the mount
      // closure would otherwise freeze the theme (L4) and the active-tab state
      // that gates output polling (P1).
      const activeRef = useRef(props.active !== false)
      const darkRef = useRef(props.dark !== false)
      const suspendResizeRef = useRef(props.suspendResize === true)
      const resizeRef = useRef(null)
      const resumePollRef = useRef(null)
      const pausePollRef = useRef(null)
      const [status, setStatus] = useState('loading')
      const [error, setError] = useState('')

      useEffect(() => {
        const host = hostRef.current
        if (!host || !props.sessionId) return undefined
        let disposed = false
        let term = null
        let fit = null
        let observer = null
        let timer = null
        let pollAbort = null
        let resizeFrame = 0
        let resizeFrameIsRaf = false
        let resizeTimer = 0
        let lastSentCols = -1
        let lastSentRows = -1
        let cursor = 0
        let exited = false
        let ready = false
        let failures = 0
        let resizeListener = null
        let inputQueue = []
        let inputBusy = false
        let inputFailures = 0

        // ── keyboard input: one POST in flight, strictly ordered (R1) ─────
        const flushInput = async () => {
          if (inputBusy || disposed) return
          inputBusy = true
          try {
            while (!disposed && inputQueue.length > 0) {
              const data = inputQueue.join('')
              inputQueue = []
              if (!data) continue
              try {
                await post('/terminal/input', { session: props.sessionId, data })
                inputFailures = 0
              } catch {
                // A failed delivery must not block later keystrokes; keep count.
                inputFailures += 1
              }
            }
          } finally {
            inputBusy = false
          }
        }
        const postInput = (data) => {
          if (disposed || typeof data !== 'string' || data.length === 0) return
          inputQueue.push(data)
          void flushInput()
        }

        // ── output: long-poll only while this tab is active (P1) ──────────
        const schedulePoll = (delay) => {
          if (disposed || exited || !ready || !activeRef.current) return
          if (timer) clearTimeout(timer)
          timer = setTimeout(() => { timer = null; void pollOnce() }, delay)
        }
        const pausePolling = () => {
          if (timer) { clearTimeout(timer); timer = null }
          if (pollAbort) {
            try { pollAbort.abort() } catch { /* already settled */ }
            pollAbort = null
          }
        }
        const markExited = () => {
          exited = true
          pausePolling()
          try { term.write(`\r\n\x1b[2m[${t('workbench.terminalExited')}]\x1b[0m\r\n`) } catch { /* disposed */ }
        }
        const pollOnce = async () => {
          if (disposed || exited || !ready || !activeRef.current) return
          const controller = typeof AbortController === 'function' ? new AbortController() : null
          pollAbort = controller
          try {
            const body = await api(
              `/terminal/read?session=${encodeURIComponent(props.sessionId)}&cursor=${cursor}&wait=12000`,
              controller ? { signal: controller.signal } : undefined,
            )
            pollAbort = null
            if (disposed) return
            failures = 0
            const result = body.result || {}
            if (result.reset) { try { term.reset() } catch { /* disposed */ } }
            if (result.data) term.write(result.data)
            cursor = Number.isInteger(result.cursor) ? result.cursor : cursor
            if (result.exited) { markExited(); return }
          } catch (cause) {
            pollAbort = null
            if (disposed || exited) return
            if (cause && (cause.name === 'AbortError' || cause.name === 'TimeoutError')) return
            if (!activeRef.current) return
            const message = messageOf(cause)
            if (/terminal session not found|no such (terminal )?session|session (is )?(closed|missing)/i.test(message)) {
              markExited()
              return
            }
            // A transient route failure must not kill an interactive session,
            // but repeated failures should back off instead of hammering.
            failures += 1
            schedulePoll(Math.min(3000, 300 * (2 ** Math.min(failures, 4))))
            return
          }
          if (!disposed && !exited) schedulePoll(30)
        }
        // Reactivating flushes from the saved cursor; the pending request of a
        // tab that just went inactive is aborted to free its connection.
        resumePollRef.current = () => {
          if (disposed || exited || !ready || !activeRef.current) return
          pausePolling()
          schedulePoll(0)
        }
        pausePollRef.current = pausePolling

        ;(async () => {
          try {
            const X = await ensureXterm()
            if (disposed) return
            term = new X.Terminal({
              cursorBlink: true,
              fontFamily: '"SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
              fontSize: 13,
              scrollback: 4000,
              // darkRef always holds the newest toggle value (L4).
              theme: darkRef.current ? WORKBENCH_DARK_TERM_THEME : WORKBENCH_LIGHT_TERM_THEME,
            })
            fit = new X.FitAddon()
            term.loadAddon(fit)
            term.open(host)
            try { fit.fit() } catch { /* a hidden pane has no measurable size yet */ }
            termRef.current = term
            fitRef.current = fit
            ready = true
            setStatus('ready')
            // The screen may be created after a theme click; apply the live
            // value once here even if the theme effect already ran (L4).
            try { term.options.theme = darkRef.current ? WORKBENCH_DARK_TERM_THEME : WORKBENCH_LIGHT_TERM_THEME } catch { /* disposed */ }
            term.onData(postInput)
            const sendResize = () => {
              // Hidden tabs report a 0×0 box; resizing the PTY to it would
              // garble the remote shell. The active tab always sends its size.
              if (disposed || !activeRef.current || resizeFrame || suspendResizeRef.current) return
              const run = () => {
                resizeFrame = 0
                resizeFrameIsRaf = false
                if (disposed || !activeRef.current) return
                try { fit.fit() } catch { return }
                // Fit the local screen every frame, but tell the remote PTY
                // once after the drag settles: per-pixel window-change
                // requests made dragging choppy and caused terminal redraws.
                if (resizeTimer) clearTimeout(resizeTimer)
                resizeTimer = setTimeout(() => {
                  resizeTimer = 0
                  if (disposed || !activeRef.current) return
                  if (term.cols === lastSentCols && term.rows === lastSentRows) return
                  lastSentCols = term.cols
                  lastSentRows = term.rows
                  post('/terminal/resize', { session: props.sessionId, cols: term.cols, rows: term.rows }).catch(() => {})
                }, 90)
              }
              if (typeof window.requestAnimationFrame === 'function') {
                resizeFrameIsRaf = true
                resizeFrame = window.requestAnimationFrame(run)
              } else {
                resizeFrame = window.setTimeout(run, 16)
              }
            }
            resizeListener = sendResize
            resizeRef.current = sendResize
            window.addEventListener('resize', sendResize)
            if (typeof ResizeObserver === 'function') {
              observer = new ResizeObserver(sendResize)
              observer.observe(host)
            }
            sendResize()
            // New or reactivated tab: typing must work without clicking first.
            const focusTerm = () => {
              if (disposed || !activeRef.current) return
              try { termRef.current?.focus() } catch { /* hidden or disposed */ }
            }
            setTimeout(focusTerm, 0)
            if (activeRef.current) schedulePoll(0)
          } catch (cause) {
            if (!disposed) {
              setStatus('failed')
              setError(messageOf(cause))
            }
          }
        })()
        return () => {
          disposed = true
          pausePolling()
          if (resizeFrame) {
            if (resizeFrameIsRaf) window.cancelAnimationFrame(resizeFrame)
            else window.clearTimeout(resizeFrame)
            resizeFrame = 0
          }
          if (resizeTimer) clearTimeout(resizeTimer)
          if (observer) observer.disconnect()
          if (resizeListener) window.removeEventListener('resize', resizeListener)
          resizeRef.current = null
          termRef.current = null
          fitRef.current = null
          resumePollRef.current = null
          pausePollRef.current = null
          if (term) { try { term.dispose() } catch { /* disposed */ } }
        }
      }, [props.sessionId])

      // While the conversation dock is being dragged, skip the expensive xterm
      // fit on every height change; fit once when the drag settles.
      useEffect(() => {
        suspendResizeRef.current = props.suspendResize === true
        if (!suspendResizeRef.current) resizeRef.current?.()
      }, [props.suspendResize])

      // Terminal light/dark switch: update the existing screen in place. `status`
      // is a dependency so the first screen also receives the newest theme.
      useEffect(() => {
        const dark = props.dark !== false
        darkRef.current = dark
        const term = termRef.current
        if (!term) return
        try { term.options.theme = dark ? WORKBENCH_DARK_TERM_THEME : WORKBENCH_LIGHT_TERM_THEME } catch { /* disposed */ }
      }, [props.dark, status])

      // Active tab: resume the long poll from the saved cursor and take focus.
      // Inactive tabs pause polling so ≥6 tabs no longer starve the connection
      // pool (P1); switching back flushes immediately without losing output.
      useEffect(() => {
        const active = props.active !== false
        activeRef.current = active
        if (!active) {
          pausePollRef.current?.()
          return undefined
        }
        const handle = setTimeout(() => {
          let term = null
          try { fitRef.current?.fit() } catch { /* hidden or disposed */ }
          try { term = termRef.current; term?.focus() } catch { /* hidden or disposed */ }
          // Hidden tabs skip resize notifications; send the real size once on
          // activation so the remote PTY matches the newly visible pane.
          if (term) post('/terminal/resize', { session: props.sessionId, cols: term.cols, rows: term.rows }).catch(() => {})
        }, 0)
        resumePollRef.current?.()
        return () => clearTimeout(handle)
      }, [props.active])

      return h('div', {
        className: 'dsh-ssh-workbench-wb-term',
        style: {
          position: 'relative', flex: 1, minHeight: 0, width: '100%',
          background: props.dark === false ? WORKBENCH_LIGHT_TERM_THEME.background : WORKBENCH_DARK_TERM_THEME.background,
        },
      },
        h('div', { ref: hostRef, style: { position: 'absolute', inset: 0, padding: '4px 6px' } }),
        status === 'loading'
          ? h('div', { className: 'dsh-ssh-workbench-wb-term-note' }, t('workbench.terminalLoading'))
          : null,
        status === 'failed'
          ? h('div', { className: 'dsh-ssh-workbench-wb-term-note dsh-ssh-workbench-wb-term-error' }, t('workbench.terminalFailed', { msg: error }))
          : null,
      )
    }

    /**
     * Last-resort close for a terminal session. A normal fetch is cancelled when
     * the document unloads, which used to leak server sessions across reloads
     * (S4); `navigator.sendBeacon` survives the unload. Hosts without it are
     * allowed to swallow the attempt.
     */
    function workbenchBeaconClose(session) {
      const id = String(session || '')
      if (!id) return false
      try {
        const nav = typeof navigator !== 'undefined' ? navigator : null
        if (!nav || typeof nav.sendBeacon !== 'function') return false
        const url = apiPath(`${BASE}/terminal/close`)
        return nav.sendBeacon(url, new Blob([JSON.stringify({ session: id })], { type: 'application/json' }))
      } catch {
        return false
      }
    }

    /** Close one session now; fall back to the beacon if the fetch is cut off. */
    function workbenchCloseSession(session) {
      const id = String(session || '')
      if (!id) return
      post('/terminal/close', { session: id }).catch(() => { workbenchBeaconClose(id) })
    }

    /** Full-page SSH Workbench: terminal tabs on the left, files on the right. */
    function WorkbenchPage(props) {
      const t = props.t ?? ((key) => key)
      ensurePanelStyle()
      const [tabs, setTabs] = useState([])
      const [activeId, setActiveId] = useState('')
      const [servers, setServers] = useState([])
      const [menuOpen, setMenuOpen] = useState(false)
      const [error, setError] = useState('')
      /** Pending open shown next to the tab strip: `{ label }` or null. */
      const [opening, setOpening] = useState(null)
      const [failedOpen, setFailedOpen] = useState(null)
      const [repairTarget, setRepairTarget] = useState(null)
      const [ratio, setRatio] = useState(() => {
        try {
          const stored = Number.parseFloat(window.localStorage.getItem(WORKBENCH_RATIO_KEY) || '')
          if (Number.isFinite(stored) && stored >= 0.3 && stored <= 0.8) return stored
        } catch { /* storage unavailable */ }
        return 0.58
      })
      const [filesCollapsed, setFilesCollapsed] = useState(() => {
        try { return window.localStorage.getItem(WORKBENCH_FILES_COLLAPSED_KEY) === '1' } catch { return false }
      })
      const toggleFilesPane = () => {
        setFilesCollapsed((current) => {
          const next = !current
          try { window.localStorage.setItem(WORKBENCH_FILES_COLLAPSED_KEY, next ? '1' : '0') } catch { /* storage unavailable */ }
          return next
        })
      }
      const [localRoot, setLocalRoot] = useState('')
      /** In-pane file preview: the clicked file replaces the right-side list. */
      const [preview, setPreview] = useState(null)
      /**
       * Remote resource → `{ home }` or `{ failed: true }`; absent while
       * asking. A failure is not final: the effect retries it the next time the
       * tab becomes active, so a resource that was asleep for a moment is not
       * pinned to '/' for the rest of the session.
       */
      const [remoteHomes, setRemoteHomes] = useState({})
      /** Bumped to re-probe the login home without a tab switch (see below). */
      const [homeTick, setHomeTick] = useState(0)
      const [termTheme, setTermTheme] = useState(() => {
        try { return window.localStorage.getItem(WORKBENCH_THEME_KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
      })
      useEffect(() => {
        try { window.localStorage.setItem(WORKBENCH_THEME_KEY, termTheme) } catch { /* storage unavailable */ }
      }, [termTheme])
      const tabsRef = useRef([])
      const splitRef = useRef(null)
      const ratioRef = useRef(ratio)
      const dragCleanupRef = useRef(null)
      /** False once this page unmounted; async opens must not build tabs then. */
      const mountedRef = useRef(true)
      /** Opens that have not resolved yet (S4 orphan-session protection). */
      const pendingOpensRef = useRef(new Set())
      /** Monotonic counter so a stale open cannot clear a newer pending row. */
      const openSeqRef = useRef(0)
      /** Last `openRequest.seq` the docked workbench already handled. */
      const handledOpenSeqRef = useRef(0)
      /** Resource → when its last login-home probe started (ms), for the retry cooldown. */
      const homeProbeAtRef = useRef({})
      /**
       * Resource → how many login-home probes failed in a row, used to back off
       * the retry wait while a pane sits on a host that stays unreachable.
       */
      const homeFailuresRef = useRef({})
      /** Resources whose home probe is still in flight, so reruns do not stack requests. */
      const homeProbesRef = useRef(new Set())
      useEffect(() => { tabsRef.current = tabs }, [tabs])

      // Switching tabs (or closing one) drops a preview that belonged to the
      // previous terminal's file panel.
      useEffect(() => { setPreview(null) }, [activeId])

      // Default the remote file pane to the resource's login home. The route is
      // newer than this client: when it is absent (404) or fails/times out the
      // pane falls back to '/'. Wait for that answer so the pane never flashes
      // a wrong (or unreadable) root directory first (U5).
      //
      // A resolved home is final, but a failure is only a snapshot of that
      // moment: hosts sleep, VPNs drop. A failed probe is therefore retried on
      // a backoff while the pane stays put, and immediately-ish when the tab is
      // activated again. An in-flight marker keeps the two paths from stacking
      // handshakes, and the delay grows so a host that stays down costs at most
      // one attempt per minute instead of a busy loop.
      useEffect(() => {
        const tab = tabs.find((entry) => entry.id === activeId)
        const ref = tab && tab.kind === 'remote' ? tab.server : ''
        if (!ref) return undefined
        const known = remoteHomes[ref]
        if (known && !known.failed) return undefined
        if (homeProbesRef.current.has(ref)) return undefined
        const failures = homeFailuresRef.current[ref] || 0
        if (known && Date.now() - (homeProbeAtRef.current[ref] || 0) < homeRetryDelay(failures)) return undefined
        let alive = true
        let retryTimer = 0
        /** Last answer this probe produced, so `finish` knows whether to back off. */
        let outcome = ''
        homeProbesRef.current.add(ref)
        const settle = (info) => {
          outcome = info && info.failed ? 'failed' : 'home'
          if (!alive) return
          if (outcome === 'home') delete homeFailuresRef.current[ref]
          setRemoteHomes((current) => {
            const prior = current[ref]
            // A success always wins; a failure must never clobber a home that
            // arrived after our own 5s client-side deadline (U5).
            if (prior && !prior.failed) return current
            return { ...current, [ref]: info }
          })
        }
        // The in-flight marker is released when the request settles, not when
        // the 5s UI deadline fires: a probe that is still handshaking must not
        // be joined by a second one just because the user flipped tabs again.
        // The watchdog keeps a never-settling fetch from disabling retries.
        let finished = false
        const finish = () => {
          if (finished) return
          finished = true
          homeProbesRef.current.delete(ref)
          homeProbeAtRef.current[ref] = Date.now()
          if (outcome !== 'failed') return
          homeFailuresRef.current[ref] = (homeFailuresRef.current[ref] || 0) + 1
          // Park the pane on a resource that keeps failing: come back on our
          // own after the backoff, so a host that recovers lands on its home
          // without a tab switch. A success clears the counter above.
          const missed = homeFailuresRef.current[ref]
          if (!alive) return
          retryTimer = setTimeout(() => { if (alive) setHomeTick((count) => count + 1) }, homeRetryDelay(missed) + 250)
        }
        const timer = setTimeout(() => settle({ failed: true }), 5000)
        // A fetch that never settles still counts as a failed probe, otherwise
        // the watchdog would only free the marker and leave the pane parked on
        // '/' with no retry scheduled at all.
        const watchdog = setTimeout(() => {
          if (!outcome) outcome = 'failed'
          finish()
        }, WORKBENCH_HOME_PROBE_TIMEOUT_MS)
        // Warm the pooled connection first: the home probe and the directory
        // listing then share one SSH/SFTP connection.
        post('/server/warm', { ref }).catch(() => {})
        post('/sftp/home', { ref })
          .then((body) => {
            const home = body?.result?.home
            // POSIX homes arrive as `/home/x`, Windows homes as `C:/Users/x`
            // or `C:\Users\x`; both are absolute and usable roots.
            if (typeof home === 'string' && isAbsoluteFilePath(home)) settle({ home })
            else settle({ failed: true })
          })
          .catch(() => settle({ failed: true }))
          .finally(() => { clearTimeout(watchdog); finish() })
        // The watchdog deliberately survives this cleanup: the request is still
        // in flight after a tab switch, and its marker must be released even if
        // the fetch never settles. `finish` only touches refs, so it is safe on
        // an unmounted page, and it is idempotent.
        return () => { alive = false; clearTimeout(timer); clearTimeout(retryTimer) }
      }, [activeId, tabs, homeTick])

      useEffect(() => {
        let alive = true
        api('/servers')
          .then((body) => { if (alive) setServers((body.servers || []).filter((entry) => entry.enabled !== false)) })
          .catch(() => {})
        api('/localfs/root')
          .then((body) => { if (alive && body?.result?.root) setLocalRoot(body.result.root) })
          .catch(() => {})
        return () => { alive = false }
      }, [])

      useEffect(() => {
        if (!menuOpen) return undefined
        const close = (event) => {
          if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-sdh-wb-menu]')) return
          setMenuOpen(false)
        }
        document.addEventListener('mousedown', close, true)
        return () => document.removeEventListener('mousedown', close, true)
      }, [menuOpen])

      const openTab = async (kind, server) => {
        setError('')
        setFailedOpen(null)
        setMenuOpen(false)
        if (kind === 'remote') server = availableResource(servers, server) || server
        const label = kind === 'remote' && server ? server.name : ''
        const seq = openSeqRef.current += 1
        // The route only answers once the SSH handshake finished, so a dead
        // resource used to leave the click silent for the whole connect
        // timeout. Announce the attempt immediately instead.
        setOpening({ seq, label })
        // Track the in-flight open: if this page unmounts before it resolves,
        // close the new server session instead of leaking it (S4).
        const pending = { kind }
        pendingOpensRef.current.add(pending)
        // Race the request with a local timer rather than aborting it: the
        // server may still create a session after this page gave up, so the
        // request keeps running and any late session is closed below.
        let timedOut = false
        let timer = 0
        const deadline = new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            timedOut = true
            const error = new Error('terminal open timed out')
            error.code = 'WORKBENCH_OPEN_TIMEOUT'
            reject(error)
          }, WORKBENCH_OPEN_TIMEOUT_MS)
        })
        try {
          const request = post('/terminal/open', kind === 'remote'
            ? { kind: 'remote', ref: server.id || server.name, cols: 100, rows: 28 }
            : { kind: 'local', cols: 100, rows: 28 })
          request.then((late) => {
            const lateResult = (late && late.result) || {}
            const lateSession = typeof lateResult.session === 'string' ? lateResult.session : ''
            if (timedOut && lateSession) workbenchCloseSession(lateSession)
          }, () => {})
          const body = await Promise.race([request, deadline])
          const result = body.result || {}
          const session = typeof result.session === 'string' ? result.session : ''
          if (!session) throw new Error(t('workbench.errTerminalsUnavailable'))
          if (!mountedRef.current) {
            workbenchCloseSession(session)
            return
          }
          const tab = {
            id: session,
            kind,
            title: kind === 'local' ? t('workbench.local') : server.name,
            server: kind === 'remote' ? (server.id || server.name) : null,
          }
          setTabs((current) => (current.some((entry) => entry.id === tab.id) ? current : [...current, tab]))
          setActiveId(tab.id)
        } catch (cause) {
          if (!mountedRef.current || seq !== openSeqRef.current) return
          setFailedOpen({ kind, server })
          if (cause && cause.code === 'WORKBENCH_OPEN_TIMEOUT') {
            setError(t('workbench.errConnectTimeout', {
              name: label || t('workbench.local'),
              seconds: Math.round(WORKBENCH_OPEN_TIMEOUT_MS / 1000),
            }))
          } else {
            setError(workbenchTerminalOpenError(t, messageOf(cause)))
          }
        } finally {
          clearTimeout(timer)
          pendingOpensRef.current.delete(pending)
          if (mountedRef.current) setOpening((current) => (current && current.seq === seq ? null : current))
        }
      }

      const failedResource = failedOpen?.kind === 'remote'
        ? availableResource(servers, failedOpen.server)
        : null
      const finishRepair = () => {
        setRepairTarget(null)
        // Refresh after edits, including renames. A removed id must never fall
        // back to a different resource with the same display name.
        const id = repairTarget.id
        setFailedOpen((current) => current ? { ...current, server: { ...current.server, id } } : null)
        api('/servers').then((body) => {
          if (mountedRef.current) setServers((body.servers || []).filter((entry) => entry.enabled !== false))
        }).catch(() => {})
      }

      // The bottom workbench dock asks this page to open a resource terminal.
      // Reusing the same page keeps every workbench affordance (extra tabs,
      // local terminal, files) instead of maintaining a second terminal UI.
      useEffect(() => {
        const request = props.openRequest
        if (!request || !Number.isInteger(request.seq)) return
        if (request.seq <= handledOpenSeqRef.current) return
        handledOpenSeqRef.current = request.seq
        const serverName = typeof request.server === 'string' ? request.server : ''
        if (!serverName) return
        const selected = availableResource(servers, { name: serverName })
        const existing = tabsRef.current.find((tab) => tab.kind === 'remote' && (tab.server === serverName || tab.server === selected?.id))
        if (existing) {
          setActiveId(existing.id)
          return
        }
        void openTab('remote', { name: serverName })
      }, [props.openRequest])

      const closeTab = async (tab) => {
        // Focus/selection moves to the neighbour on the right, then the left
        // (L1); this also hands keyboard focus to that tab's terminal (U3).
        const current = tabsRef.current
        const index = current.findIndex((entry) => entry.id === tab.id)
        const next = index >= 0 ? (current[index + 1] || current[index - 1] || null) : null
        setTabs((list) => list.filter((entry) => entry.id !== tab.id))
        if (next) setActiveId(next.id)
        else setActiveId((value) => (value === tab.id ? '' : value))
        try { await post('/terminal/close', { session: tab.id }) } catch { workbenchBeaconClose(tab.id) }
      }

      // Keep the active tab valid after a close or a failed open.
      useEffect(() => {
        if (tabs.length === 0) {
          if (activeId) setActiveId('')
          return
        }
        if (!tabs.some((tab) => tab.id === activeId)) setActiveId(tabs[tabs.length - 1].id)
      }, [tabs, activeId])

      // Session lifecycle: closing the workbench closes every terminal, and a
      // pagehide/refresh gets a sendBeacon fallback because unload cancels the
      // cleanup fetch (S4). No terminal is auto-opened on mount (U2): the empty
      // state and the + menu are the only entries.
      useEffect(() => {
        mountedRef.current = true
        let listening = false
        let beaconed = false
        const onPageHide = () => {
          // pagehide + beforeunload can both fire; one beacon pass is enough.
          if (beaconed) return
          beaconed = true
          for (const tab of tabsRef.current) workbenchBeaconClose(tab.id)
        }
        try {
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('pagehide', onPageHide)
            window.addEventListener('beforeunload', onPageHide)
            listening = true
          }
        } catch { /* host without DOM events */ }
        return () => {
          mountedRef.current = false
          if (listening) {
            try {
              window.removeEventListener('pagehide', onPageHide)
              window.removeEventListener('beforeunload', onPageHide)
            } catch { /* best effort */ }
          }
          for (const tab of tabsRef.current) workbenchCloseSession(tab.id)
          pendingOpensRef.current.clear()
        }
      }, [])

      const startDrag = (event) => {
        event.preventDefault()
        const container = splitRef.current
        if (!container) return
        const cleanup = () => {
          document.removeEventListener('mousemove', move)
          document.removeEventListener('mouseup', up)
          if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null
        }
        const move = (moveEvent) => {
          const bounds = container.getBoundingClientRect()
          if (bounds.width <= 0) return
          const next = Math.min(Math.max((moveEvent.clientX - bounds.left) / bounds.width, 0.3), 0.8)
          ratioRef.current = next
          setRatio(next)
        }
        const up = () => {
          cleanup()
          try { window.localStorage.setItem(WORKBENCH_RATIO_KEY, String(ratioRef.current)) } catch { /* storage unavailable */ }
        }
        if (dragCleanupRef.current) {
          try { dragCleanupRef.current() } catch { /* stale listener */ }
          dragCleanupRef.current = null
        }
        dragCleanupRef.current = cleanup
        document.addEventListener('mousemove', move)
        document.addEventListener('mouseup', up)
      }
      // A drag interrupted by unmount must not keep document listeners alive (L5).
      useEffect(() => () => {
        if (dragCleanupRef.current) {
          try { dragCleanupRef.current() } catch { /* stale listener */ }
          dragCleanupRef.current = null
        }
      }, [])

      const activeTab = tabs.find((tab) => tab.id === activeId) || tabs[0] || null
      const activeRemoteRef = activeTab && activeTab.kind === 'remote' && activeTab.server ? activeTab.server : ''
      const activeRemoteHomeInfo = activeRemoteRef ? remoteHomes[activeRemoteRef] : undefined
      const activeRemoteHome = activeRemoteHomeInfo && activeRemoteHomeInfo.home ? activeRemoteHomeInfo.home : ''
      const remoteHomePending = activeRemoteRef !== '' && activeRemoteHomeInfo === undefined
      /** Files-panel open channel: the clicked file renders in the right pane. */
      const fileActions = {
        openTab: (kind, payload) => {
          const params = payload && payload.params ? payload.params : payload
          if (!params || typeof params.path !== 'string' || !params.path) {
            setError(t('files.viewerNoParams'))
            return
          }
          if (params.type === 'dir') {
            setError(t('workbench.previewUnsupported'))
            return
          }
          setError('')
          setPreview({
            server: params.server || (activeTab && activeTab.server) || LOCAL_REF,
            path: params.path,
            name: params.name,
          })
        },
      }
      const themeIcon = termTheme === 'dark'
        ? icon(16, [
            h('circle', { cx: 12, cy: 12, r: 4 }),
            h('line', { x1: 12, y1: 2.5, x2: 12, y2: 5 }),
            h('line', { x1: 12, y1: 19, x2: 12, y2: 21.5 }),
            h('line', { x1: 2.5, y1: 12, x2: 5, y2: 12 }),
            h('line', { x1: 19, y1: 12, x2: 21.5, y2: 12 }),
            h('line', { x1: 5.6, y1: 5.6, x2: 7.4, y2: 7.4 }),
            h('line', { x1: 16.6, y1: 16.6, x2: 18.4, y2: 18.4 }),
            h('line', { x1: 5.6, y1: 18.4, x2: 7.4, y2: 16.6 }),
            h('line', { x1: 16.6, y1: 7.4, x2: 18.4, y2: 5.6 }),
          ])
        : icon(16, [h('path', { d: 'M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7z' })])
      // Match the official right-sidebar collapse glyph: DSH's native
      // panel-left icon, mirrored so its divider sits on the right.
      const DshPanelLeftIcon = primitives && primitives.IconPanelLeftOutlineRegular
      const filesPaneGlyph = DshPanelLeftIcon
        ? h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', transform: 'scaleX(-1)' } }, h(DshPanelLeftIcon, { size: 16 }))
        : h('svg', {
            width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1,
            'aria-hidden': 'true', style: { transform: 'scaleX(-1)' },
          }, h('rect', { x: 1.5, y: 1.5, width: 13, height: 13, rx: 1 }), h('path', { d: 'M5.5 1.5v13' }))
      const tabBar = h('div', {
        'data-sdh-workbench-bar': '',
        className: 'dsh-ssh-workbench-wb-strip',
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flex: 'none' } },
          h('button', {
            type: 'button',
            title: t('workbench.themeToggle'),
            'aria-label': t('workbench.themeToggle'),
            className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-add',
            onClick: () => setTermTheme((value) => (value === 'dark' ? 'light' : 'dark')),
          }, themeIcon),
          h('div', { 'data-sdh-wb-menu': '', style: { position: 'relative', flex: 'none', display: 'flex', alignItems: 'center' } },
            h('button', {
              type: 'button',
              title: t('workbench.newTab'),
              'aria-label': t('workbench.newTab'),
              'aria-haspopup': 'menu',
              'aria-expanded': menuOpen ? 'true' : 'false',
              className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-add',
              onClick: () => setMenuOpen((value) => !value),
            }, icon(16, [h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('line', { x1: 5, y1: 12, x2: 19, y2: 12 })])),
            menuOpen
              ? h('div', { className: 'dsh-ssh-workbench-select-menu', role: 'menu', style: { position: 'absolute', top: 38, right: 'auto', left: 0, width: 180 } },
                  h('button', { type: 'button', role: 'menuitem', className: 'dsh-ssh-workbench-select-item', onClick: () => { void openTab('local') } }, t('workbench.newLocal')),
                  servers.length > 0
                    ? h('div', { style: { padding: '4px 8px 2px', fontSize: 11, color: 'var(--dsw-alias-label-tertiary)' } }, t('workbench.chooseServer'))
                    : null,
                  servers.map((server) => h('button', {
                    key: server.name,
                    type: 'button',
                    role: 'menuitem',
                    className: 'dsh-ssh-workbench-select-item',
                    onClick: () => { void openTab('remote', server) },
                  }, server.name)),
                )
              : null,
          ),
        ),
        h('div', { className: 'dsh-ssh-workbench-wb-scroll' },
          tabs.map((tab) => h('div', {
            key: tab.id,
            role: 'tab',
            'aria-selected': tab.id === activeId ? 'true' : 'false',
            className: 'dsh-ssh-workbench-wb-tab' + (tab.id === activeId ? ' is-active' : ''),
            onClick: () => setActiveId(tab.id),
          },
            h(WorkbenchTabArtwork, { size: 13 }),
            h('span', { className: 'dsh-ssh-workbench-wb-tab-title' }, tab.title),
            h('button', {
              type: 'button',
              title: t('workbench.close'),
              'aria-label': t('workbench.close'),
              className: 'dsh-ssh-workbench-wb-close',
              onClick: (event) => { event.stopPropagation(); void closeTab(tab) },
            }, icon(10, [h('path', { d: 'M18 6L6 18' }), h('path', { d: 'M6 6l12 12' })])),
          )),
          opening
            ? h('div', {
                'data-sdh-wb-opening': '',
                role: 'status',
                'aria-live': 'polite',
                className: 'dsh-ssh-workbench-wb-opening',
              },
                spinner(12),
                h('span', { className: 'dsh-ssh-workbench-wb-opening-text' },
                  opening.label
                    ? t('workbench.connecting', { name: opening.label })
                    : t('workbench.connectingLocal')),
              )
            : null,
        ),
        h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-files-toggle',
          title: t(filesCollapsed ? 'workbench.showFiles' : 'workbench.hideFiles'),
          'aria-label': t(filesCollapsed ? 'workbench.showFiles' : 'workbench.hideFiles'),
          'aria-expanded': filesCollapsed ? 'false' : 'true',
          'aria-controls': 'dsh-ssh-workbench-wb-files',
          'data-sdh-workbench-files-toggle': filesCollapsed ? 'collapsed' : 'expanded',
          onClick: toggleFilesPane,
        }, filesPaneGlyph),
        typeof props.onClose === 'function'
          ? h('button', {
              type: 'button',
              className: 'dsh-ssh-workbench-iconbtn dsh-ssh-workbench-wb-dock-close',
              title: t('workbench.closeDock'),
              'aria-label': t('workbench.closeDock'),
              onClick: props.onClose,
            }, iconClose())
          : null,
      )

      return h('div', {
        'data-sdh-workbench-page': '',
        ...(typeof props.onClose === 'function' ? { className: 'dsh-ssh-workbench-wb-dock' } : {}),
        style: {
          boxSizing: 'border-box', display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0,
          background: 'var(--dsw-alias-bg-base)',
        },
      },
        tabBar,
        repairTarget ? h(ServersManager, { t, repairTarget, onRepairClose: finishRepair }) : null,
        error ? h('div', { role: 'alert', style: { padding: '6px 12px 0', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, color: 'var(--dsw-alias-state-error-primary)', fontSize: 'var(--dsh-content-font-size-secondary)' } },
          h('span', { style: { overflowWrap: 'anywhere' } }, failedResource ? `${failedResource.name} · ${error}` : error),
          failedOpen && (failedOpen.kind === 'local' || failedResource)
            ? h(UiButton, { size: 'sm', variant: 'outline', onClick: () => openTab(failedOpen.kind, failedResource) }, t('panel.retry'))
            : null,
          failedResource ? h(UiButton, { size: 'sm', variant: 'outline', onClick: () => setRepairTarget(failedResource) }, t('settings.edit')) : null,
        ) : null,
        h('div', { ref: splitRef, style: { flex: 1, minHeight: 0, display: 'flex' } },
          h('div', { style: { width: filesCollapsed ? '100%' : `${ratio * 100}%`, minWidth: 0, display: 'flex', flexDirection: 'column' } },
            tabs.length === 0
              ? h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('workbench.empty'))
              : tabs.map((tab) => h('div', {
                  key: tab.id,
                  style: { flex: 1, minHeight: 0, display: tab.id === activeId ? 'flex' : 'none', flexDirection: 'column' },
                }, h(WorkbenchTerminal, { t, sessionId: tab.id, active: tab.id === activeId, dark: termTheme !== 'light', suspendResize: props.suspendResize === true }))),
          ),
          filesCollapsed ? null : h('div', {
            role: 'separator',
            'aria-label': t('workbench.split'),
            title: t('workbench.split'),
            className: 'dsh-ssh-workbench-wb-split',
            style: { flex: 'none', width: 5, cursor: 'col-resize' },
            onMouseDown: startDrag,
          }),
          h('div', {
            id: 'dsh-ssh-workbench-wb-files',
            'data-sdh-workbench-files-pane': filesCollapsed ? 'collapsed' : 'expanded',
            style: { flex: 1, minWidth: 0, display: filesCollapsed ? 'none' : 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden' },
          },
            activeTab && activeTab.kind === 'remote' && activeTab.server
              ? remoteHomePending
                ? h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('panel.loading'))
                : h(RemoteFilesPanel, {
                    t,
                    useContextMenu: props.useContextMenu,
                    renderFactorySlot: props.renderFactorySlot,
                    controlledServer: activeTab.server,
                    hideServerPicker: true,
                    initialPath: activeRemoteHome || '/',
                    rootPath: '/',
                    actions: fileActions,
                  })
              : activeTab && activeTab.kind === 'local'
                ? localRoot
                  ? h(RemoteFilesPanel, {
                      t,
                      useContextMenu: props.useContextMenu,
                      renderFactorySlot: props.renderFactorySlot,
                      localMode: true,
                      controlledServer: LOCAL_REF,
                      initialPath: localRoot,
                      rootPath: localRoot,
                      rootLabel: localRoot,
                      hideServerPicker: true,
                      actions: fileActions,
                    })
                  : h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('panel.loading'))
                : opening
                  ? h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('panel.loading'))
                  : h('div', { className: 'dsh-ssh-workbench-empty', style: { flex: 1 } }, t('workbench.filesNeedTab')),
            // The preview overlays the list instead of replacing it, so closing
            // it returns to the same directory the user was browsing (U1).
            preview
              ? h('div', {
                  'data-sdh-workbench-preview': '',
                  style: {
                    position: 'absolute', inset: 0, zIndex: 2, display: 'flex', flexDirection: 'column',
                    background: 'var(--dsw-alias-bg-base)',
                  },
                }, h(RemoteFileViewer, { t, params: preview, onClose: () => setPreview(null) }))
              : null,
          ),
        ),
      )
    }

    /**
     * Bottom workbench panel: the full workbench (terminal tabs + file pane)
     * docked in the center column's bottom row, directly below the
     * conversation; the drag handle resizes the terminal/files split, not the
     * panel height.
     */
    const WORKBENCH_DOCK_HEIGHT_KEY = 'dsh-ssh-workbench.dockHeight'

    function WorkbenchDockPanel(props) {
      const t = props.t ?? ((key) => key)
      ensurePanelStyle()
      const [height, setHeight] = useState(() => {
        const viewport = typeof window !== 'undefined' ? window.innerHeight : 800
        try {
          const stored = Number(window.localStorage.getItem(WORKBENCH_DOCK_HEIGHT_KEY))
          if (Number.isFinite(stored) && stored >= 200) return Math.min(stored, Math.max(240, viewport - 180))
        } catch { /* storage unavailable */ }
        return Math.max(240, Math.min(480, Math.round(viewport * 0.46)))
      })
      const heightRef = useRef(height)
      const dockRef = useRef(null)
      const resizeCleanupRef = useRef(null)
      const [resizing, setResizing] = useState(false)
      useEffect(() => { heightRef.current = height }, [height])
      const startResize = (event) => {
        if (typeof event.button === 'number' && event.button !== 0) return
        event.preventDefault()
        const dock = dockRef.current
        if (!dock) return
        setResizing(true)
        const startY = event.clientY
        const startHeight = heightRef.current
        const main = document.querySelector('[data-slot="main"]')
        const center = main && typeof main.closest === 'function' ? main.closest('[class*="centerCol"]') : null
        const max = Math.max(240, (center ? center.getBoundingClientRect().height : window.innerHeight) - 180)
        let latest = startHeight
        let frame = 0
        let frameIsRaf = false
        // Paint the new height straight onto the dock once per animation frame.
        // React state is only committed on mouseup, so dragging never re-renders
        // WorkbenchPage (terminal screen, file panel, every tab) per pixel.
        const paint = () => {
          frame = 0
          frameIsRaf = false
          dock.style.height = `${latest}px`
        }
        const move = (moveEvent) => {
          latest = Math.min(Math.max(startHeight - (moveEvent.clientY - startY), 200), max)
          heightRef.current = latest
          if (frame) return
          if (typeof window.requestAnimationFrame === 'function') {
            frame = window.requestAnimationFrame(paint)
            frameIsRaf = true
          } else {
            frame = window.setTimeout(paint, 16)
          }
        }
        const cleanup = () => {
          if (frame) {
            if (frameIsRaf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(frame)
            else window.clearTimeout(frame)
          }
          frame = 0
          document.removeEventListener('mousemove', move)
          document.removeEventListener('mouseup', up)
          window.removeEventListener('blur', up)
          if (resizeCleanupRef.current === cleanup) resizeCleanupRef.current = null
        }
        const up = () => {
          cleanup()
          paint()
          setHeight(latest)
          setResizing(false)
          try { window.localStorage.setItem(WORKBENCH_DOCK_HEIGHT_KEY, String(latest)) } catch { /* storage unavailable */ }
        }
        if (resizeCleanupRef.current) {
          try { resizeCleanupRef.current() } catch { /* stale listener */ }
          resizeCleanupRef.current = null
        }
        resizeCleanupRef.current = cleanup
        document.addEventListener('mousemove', move)
        document.addEventListener('mouseup', up)
        window.addEventListener('blur', up)
      }
      useEffect(() => () => {
        if (resizeCleanupRef.current) {
          try { resizeCleanupRef.current() } catch { /* stale listener */ }
          resizeCleanupRef.current = null
        }
      }, [])
      return h('div', {
        'data-sdh-workbench-dock': '',
        'data-sdh-workbench-resizing': resizing ? 'true' : undefined,
        ref: dockRef,
        style: {
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: `${height}px`,
          minHeight: 200,
          background: 'var(--dsw-alias-bg-base)',
          overflow: 'hidden',
          contain: 'layout paint',
          userSelect: resizing ? 'none' : undefined,
        },
      },
        h('div', {
          'data-sdh-workbench-dock-split': '',
          className: 'dsh-ssh-workbench-dock-split',
          role: 'separator',
          'aria-label': t('workbench.dockSplit'),
          title: t('workbench.dockSplit'),
          onMouseDown: startResize,
        }),
        h('div', { style: { flex: 1, minHeight: 0, display: 'flex', pointerEvents: resizing ? 'none' : undefined } },
          h(WorkbenchPage, {
            t,
            openRequest: props.openRequest,
            onClose: closeWorkbenchDock,
            suspendResize: resizing,
            useContextMenu: props.useContextMenu,
            renderFactorySlot: props.renderFactorySlot,
          }),
        ),
      )
    }

    /**
     * Host for the bottom panel. `shell.bottom` is frame-level, so the host
     * portals the panel into a `PIRFFq_bottomRow`-classed sibling appended to
     * the center column, directly below `mainPanel`. Conversation and terminal
     * then share the center column, while the right sidebar keeps its full
     * height and no geometry needs to be measured.
     */
    function WorkbenchBottomHost(props) {
      const t = props.t ?? ((key) => key)
      const state = useWorkbenchDock()
      const [host, setHost] = useState(null)
      useEffect(() => {
        const main = document.querySelector('[data-slot="main"]')
        const center = main && typeof main.closest === 'function'
          ? main.closest('[class*="centerCol"]')
          : null
        if (!center) return undefined
        const host = document.createElement('div')
        const official = document.querySelector('[data-shell-bottom]')
        // Reuse the shell's own bottom-row class for theme/layout CSS, but as a
        // child of the center column instead of the frame grid.
        if (official && official.className) host.className = official.className
        host.setAttribute('data-sdh-workbench-bottom-row', '')
        host.style.cssText = 'display:flex;flex-direction:column;flex:0 0 auto;width:100%;min-height:0'
        center.appendChild(host)
        setHost(host)
        return () => {
          setHost(null)
          if (host.parentNode) host.parentNode.removeChild(host)
        }
      }, [])
      // Leaving the conversation (another main panel, another project or a
      // different session) ends the docked terminal instead of leaving it on
      // top of an unrelated page.
      useEffect(() => {
        if (!state.open) return undefined
        const initial = activeConversationSessionId() || ''
        let misses = 0
        const timer = setInterval(() => {
          const current = activeConversationSessionId() || ''
          if (!current) {
            misses += 1
            if (misses >= 2) closeWorkbenchDock()
            return
          }
          misses = 0
          if (initial && current !== initial) closeWorkbenchDock()
        }, 400)
        return () => clearInterval(timer)
      }, [state.open])
      if (!host || !ReactDOM || typeof ReactDOM.createPortal !== 'function') return null
      const panel = state.open
        ? h(WorkbenchDockPanel, {
            t,
            openRequest: state.request,
            useContextMenu: props.useContextMenu,
            renderFactorySlot: props.renderFactorySlot,
          })
        : null
      return ReactDOM.createPortal(panel, host)
    }

    /** Plugin-manager bundle configuration: sidebar entry + remote write switch. */
    function SidebarSettingsForm(props) {
      const t = props.t ?? ((key) => key)
      ensurePanelStyle()
      const [enabled, setEnabled] = useState(null)
      const [writeEnabled, setWriteEnabled] = useState(null)
      const [logMetadataOnly, setLogMetadataOnly] = useState(null)
      const [hierarchyEnabled, setHierarchyEnabled] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      useEffect(() => {
        let alive = true
        Promise.all([api('/prefs'), api('/state')])
          .then(([prefsBody, stateBody]) => {
            if (!alive) return
            setEnabled(prefsBody?.prefs?.sidebar !== false)
            setLogMetadataOnly(prefsBody?.prefs?.logMetadataOnly === true)
            setWriteEnabled(stateBody?.config?.remoteFileWrite === true)
            setHierarchyEnabled(stateBody?.config?.systemFileHierarchy === true)
          })
          .catch((cause) => { if (alive) setError(t('workbench.sidebarLoadFailed', { msg: messageOf(cause) })) })
        return () => { alive = false }
      }, [])

      /**
       * Apply one switch immediately: the flip is already visible, so the Host
       * write runs right away and only the effective value comes back. There is
       * no Save button — a settings switch that needs a second click to take
       * effect reads as broken.
       */
      const commit = async (patch) => {
        if (busy) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const prefsBody = await post('/prefs', patch)
          const value = prefsBody?.prefs?.sidebar !== false
          setEnabled(value)
          setLogMetadataOnly(prefsBody?.prefs?.logMetadataOnly === true)
          let effective = prefsBody?.config?.remoteFileWrite
          if (typeof effective !== 'boolean') {
            // Older Hosts answer with prefs only: read the effective value back
            // so the switch never reports a state the backend did not take.
            try {
              const stateBody = await api('/state')
              effective = stateBody?.config?.remoteFileWrite
            } catch {
              effective = undefined
            }
          }
          if (typeof effective === 'boolean') setWriteEnabled(effective)
          let hierarchyEffective = prefsBody?.config?.systemFileHierarchy
          if (typeof hierarchyEffective !== 'boolean') {
            try {
              const stateBody = await api('/state')
              hierarchyEffective = stateBody?.config?.systemFileHierarchy
            } catch {
              hierarchyEffective = undefined
            }
          }
          if (typeof hierarchyEffective === 'boolean') {
            setHierarchyEnabled(hierarchyEffective)
            if (typeof systemFilesSync === 'function') systemFilesSync(hierarchyEffective === true)
          }
          if (typeof props.onApply === 'function') props.onApply(value)
          // An older Host silently ignores a field it does not know. Only claim
          // success when the effective value confirms the flip.
          let applied = true
          if ('logMetadataOnly' in patch) applied = prefsBody?.prefs?.logMetadataOnly === patch.logMetadataOnly
          if ('remoteFileWrite' in patch) {
            applied = applied && typeof effective === 'boolean' && effective === (patch.remoteFileWrite === true)
          }
          if ('systemFileHierarchy' in patch) {
            applied = applied && typeof hierarchyEffective === 'boolean' && hierarchyEffective === (patch.systemFileHierarchy === true)
          }
          setNotice(applied ? t('workbench.saved') : t('workbench.writeNeedRestart'))
        } catch (cause) {
          // A Host built before this switch existed rejects the new field with a
          // schema error instead of ignoring it. That is a restart, not a bug.
          if (/prefs\.(sidebar|remoteFileWrite|systemFileHierarchy|logMetadataOnly) must be a boolean/.test(messageOf(cause) || '')) {
            setNotice(t('workbench.writeNeedRestart'))
          } else {
            setError(t('workbench.sidebarSaveFailed', { msg: messageOf(cause) }))
          }
        } finally {
          setBusy(false)
        }
      }

      const switchRow = (options) => h('div', {
        style: { display: 'flex', alignItems: 'center', gap: 12, padding: options.first ? '0' : '16px 0 0' },
      },
        h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 } },
          h('strong', { style: { fontSize: 14, fontWeight: 500, lineHeight: '20px', color: 'var(--dsw-alias-label-primary, inherit)' } }, options.title),
          h('span', { style: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary, inherit)' } }, options.hint),
        ),
        h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': options.checked === true ? 'true' : 'false',
          'aria-label': options.title,
          'data-sdh-switch': options.key,
          className: 'dsh-ssh-workbench-switch',
          disabled: options.disabled,
          onClick: options.onToggle,
        }, h('span', { className: 'dsh-ssh-workbench-switch-thumb' })),
      )

      if (props.view === 'summary') {
        const parts = []
        if (enabled !== null) parts.push(`${t('workbench.sidebarTitle')} ${enabled ? t('workbench.enabled') : t('workbench.disabled')}`)
        if (writeEnabled !== null) parts.push(`${t('workbench.writeTitle')} ${writeEnabled ? t('workbench.writeOn') : t('workbench.writeOff')}`)
        if (hierarchyEnabled !== null) parts.push(`${t('workbench.hierarchyTitle')} ${hierarchyEnabled ? t('workbench.hierarchyOn') : t('workbench.hierarchyOff')}`)
        return h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary, inherit)' } },
          h('span', null, parts.join(' · ')),
        )
      }

      return h('div', {
        'data-sdh-sidebar-pref': '',
        style: { display: 'flex', flexDirection: 'column', gap: 12, width: '100%', padding: '16px 0' },
      },
        switchRow({
          key: 'sidebar',
          first: true,
          title: t('workbench.sidebarTitle'),
          hint: t('workbench.sidebarHint'),
          checked: enabled === true,
          disabled: enabled === null || busy,
          onToggle: () => {
            const next = !(enabled === true)
            setEnabled(next)
            commit({ sidebar: next })
          },
        }),
        switchRow({
          key: 'remoteFileWrite',
          first: false,
          title: t('workbench.writeTitle'),
          hint: t('workbench.writeHint'),
          checked: writeEnabled === true,
          disabled: writeEnabled === null || busy,
          onToggle: () => {
            const next = !(writeEnabled === true)
            setWriteEnabled(next)
            setNotice('')
            commit({ remoteFileWrite: next })
          },
        }),
        switchRow({
          key: 'logMetadataOnly',
          first: false,
          title: t('workbench.logTitle'),
          hint: t('workbench.logHint'),
          checked: logMetadataOnly === true,
          disabled: logMetadataOnly === null || busy,
          onToggle: () => commit({ logMetadataOnly: !logMetadataOnly }),
        }),
        switchRow({
          key: 'systemFileHierarchy',
          first: false,
          title: t('workbench.hierarchyTitle'),
          hint: t('workbench.hierarchyHint'),
          checked: hierarchyEnabled === true,
          disabled: hierarchyEnabled === null || busy,
          onToggle: () => {
            const next = !(hierarchyEnabled === true)
            setHierarchyEnabled(next)
            if (typeof systemFilesSync === 'function') systemFilesSync(next)
            setNotice('')
            commit({ systemFileHierarchy: next })
          },
        }),
        error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
        notice
          ? h('div', { role: 'status', style: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary, inherit)' } }, notice)
          : null,
      )
    }

    function apply(ctx) {
      clientCtx = ctx
      const locale = ctx.get('locale')
      let t = (key, vars) => {
        if (vars && typeof vars === 'object') {
          return Object.entries(vars).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), key)
        }
        return key
      }
      if (locale && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, { zh, en }), 'dsh-ssh-workbench: locale')
      }
      if (locale && typeof locale.bind === 'function') {
        const bound = locale.bind(NS)
        if (typeof bound === 'function') {
          t = bound
          translate = bound
        }
      }

      const slots = ctx.get('slots')
      let layoutService = null
      if (typeof ctx.inject === 'function') {
        ctx.inject(['layout'], (inner) => { layoutService = inner.get('layout') ?? null })
        // The gateway exposes Host-local file actions (open in an app / reveal in
        // Finder) through `remote.session`. Only Host paths resolve, so the
        // hierarchy page (session cwd) uses it and remote SFTP pages never do.
        // The gateway exposes Host-local file actions through its namespace
        // service. Inject the namespace itself: reading `ctx.remote.session`
        // from outside an inject throws.
        ctx.inject(['remote.session'], (inner) => { sessionRemote = inner.get('remote.session') ?? null })
        // Workspace search for the local hierarchy page comes from the same
        // gateway namespace the native files page uses (packaged ripgrep).
        ctx.inject(['remote.workspaceFiles'], (inner) => { workspaceFilesRemote = inner.get('remote.workspaceFiles') ?? null })
        // Native OS file associations: default application per file type, plus
        // reveal in the platform's file manager. Used by local-file row menus.
        ctx.inject(['remote.desktopFiles'], (inner) => { desktopFilesRemote = inner.get('remote.desktopFiles') ?? null })
        // Native file rows reuse the official context menu: right-click and
        // Shift+F10 come from its trigger bindings, and the actions below are
        // resolved when the menu opens.
        ctx.inject(['contextMenus'], (inner) => {
          const menus = inner.get('contextMenus')
          if (!menus || typeof menus.register !== 'function') return
          const register = () => menus.register({
            id: `${NS}.files`,
            target: FILES_MENU_TARGET,
            order: 100,
            resolve: (value) => resolveFilesMenuActions(value),
          })
          if (typeof inner.effect === 'function') {
            inner.effect(register, 'dsh-ssh-workbench: files context menu')
          } else {
            register()
          }
        })
      }
      // The left-rail workbench entry is the one sidebar surface the plugin
      // manager switch controls. Registration is a pair: the `main` page the
      // row selects plus the `sidebar.panellist` row itself.
      let workbenchEnabled = readSidebarPrefCache()
      let workbenchInstalled = false
      const workbenchDisposers = []
      function installWorkbenchEntry() {
        if (workbenchInstalled || !slots || typeof slots.inject !== 'function') return
        workbenchInstalled = true
        const own = (dispose) => { if (typeof dispose === 'function') workbenchDisposers.push(dispose) }
        own(slots.inject('main', () =>
          slots.register(
            { name: 'main', key: WORKBENCH_PANEL_ID, locale: NS, inject: () => ({ t }) },
            function SdhSshOpsWorkbenchPage(props) {
              return h(WorkbenchPage, {
                t,
                // The official file context menu is wired through slot props;
                // pass them down so the explorer rows can use it.
                useContextMenu: props.useContextMenu,
                renderFactorySlot: props.renderFactorySlot,
                onBack: () => {
                  try { layoutService?.selectPanel?.(null) } catch { /* navigation is best effort */ }
                },
              })
            },
          )))
        own(slots.inject('sidebar.panellist', () =>
          slots.register(
            { name: 'sidebar.panellist', id: WORKBENCH_PANEL_ID, order: 60, label: () => t('workbench.title'), locale: NS },
            function SdhSshOpsWorkbenchRail(owner) {
              return h(WorkbenchTabArtwork, { size: owner?.size ?? 16 })
            },
          )))
      }
      function uninstallWorkbenchEntry() {
        if (!workbenchInstalled) return
        workbenchInstalled = false
        try {
          const activePanelId = layoutService?.panelInfo?.getSnapshot?.()?.activePanelId
          if (activePanelId === WORKBENCH_PANEL_ID && typeof layoutService.selectPanel === 'function') layoutService.selectPanel(null)
        } catch { /* leaving a stale selection is worse, but never fatal */ }
        workbenchDisposers.splice(0).forEach((dispose) => {
          try { dispose() } catch { /* best effort */ }
        })
      }
      function syncWorkbenchEntry() {
        if (workbenchEnabled) installWorkbenchEntry()
        else uninstallWorkbenchEntry()
      }
      function applyWorkbenchEnabled(next) {
        const value = next !== false
        if (value === workbenchEnabled) return
        workbenchEnabled = value
        writeSidebarPrefCache(value)
        syncWorkbenchEntry()
      }
      /** Set once the native right-sidebar tab registry activated. */
      let nativeSidebarTabs = false
      if (slots && typeof slots.inject === 'function') {
        slots.inject('settings.section', () =>
          slots.register(
            { name: 'settings.section', id: 'dsh-ssh-workbench', order: 120, label: () => t('settings.title') },
            function SdhSshOpsSettings(props) {
              return h(ServersSettingsPage, { t, onApply: applyWorkbenchEnabled, close: props?.close })
            },
          ),
        )
        // The tab strip dispatches its title through this keyed seat; without an
        // occupant it falls back to the plain captured title (no glyph).
        slots.inject('sidebar.right.tab.guide.entry', () =>
          slots.register(
            { name: 'sidebar.right.tab.guide.entry', key: 'dsh-ssh-workbench/servers', locale: NS },
            function SdhSshOpsGuideEntry(props) {
              return h(SshGuideEntry, { t, ...props })
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab.title', () =>
          slots.register(
            { name: 'sidebar.right.pane.tab.title', key: 'dsh-ssh-workbench/servers', locale: NS },
            function SdhSshOpsServersTitle() {
              return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                h(ServersTabArtwork, { size: 14 }),
                h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, t('panel.title')),
              )
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab.title', () =>
          slots.register(
            { name: 'sidebar.right.pane.tab.title', key: 'dsh-ssh-workbench/files', locale: NS },
            function SdhSshOpsFilesTitle() {
              return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                h(FilesTabArtwork, { size: 14 }),
                h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, t('files.title')),
              )
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab', () =>
          slots.register(
            { name: 'sidebar.right.pane.tab', key: 'dsh-ssh-workbench/servers' },
            function SdhSshOpsPanelBody(props) {
              return h(ServersManager, { t, ...props })
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab', () =>
          slots.register(
            {
              name: 'sidebar.right.pane.tab',
              key: 'dsh-ssh-workbench/files',
              // The seat hands every page its tab actions; the explorer uses
              // openTab to put a clicked file into its own preview page.
              inject: (sessionId, actions) => ({ actions }),
            },
            function SdhSshOpsFilesBody(props) {
              const useTabInfo = props.useTabInfo
              const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null
              return h(RemoteFilesPanel, { t, ...props, tabInfo })
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab.title', () =>
          slots.register(
            { name: 'sidebar.right.pane.tab.title', key: 'dsh-ssh-workbench/system-files', locale: NS },
            function SdhSshOpsSystemFilesTitle() {
              // Match DSH's own files tab title: the folder glyph from
              // `FileTypeIcon` followed by the label, no extra chrome.
              const FileTypeIcon = primitives && primitives.FileTypeIcon
              return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                typeof FileTypeIcon === 'function'
                  ? h(FileTypeIcon, { kind: 'folder', size: 16, style: { flexShrink: 0 } })
                  : h(FilesTabArtwork, { size: 14 }),
                h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, t('files.systemTitle')),
              )
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab', () =>
          slots.register(
            {
              name: 'sidebar.right.pane.tab',
              key: 'dsh-ssh-workbench/system-files',
              inject: (sessionId, actions) => ({ actions }),
            },
            function SdhSshOpsSystemFilesBody(props) {
              const useTabInfo = props.useTabInfo
              const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null
              const useSessions = props.useSessions
              // The session workspace is the only root the takeover may show;
              // the panel locks navigation to it so this page cannot escape the
              // same boundary as DSH's native files page.
              const cwd = typeof useSessions === 'function'
                ? useSessions((sessions) => {
                    const row = sessions && sessions.byId && sessions.byId[props.sessionId]
                    return row && typeof row.cwd === 'string' && row.cwd ? row.cwd : undefined
                  })
                : undefined
              if (!cwd) {
                return h('div', {
                  style: { padding: 16, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary, inherit)' },
                }, t('files.noSessionDir'))
              }
              return h(RemoteFilesPanel, {
                t,
                ...props,
                localMode: true,
                controlledServer: LOCAL_REF,
                rootPath: cwd,
                initialPath: cwd,
                rootLabel: cwd,
                lockRoot: true,
                openNative: true,
                hideServerPicker: true,
                tabInfo,
              })
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab', () =>
          slots.register(
            { name: 'sidebar.right.pane.tab', key: 'dsh-ssh-workbench/file' },
            function SdhSshOpsFileTabBody(props) {
              return h(RemoteFileViewerTabBody, { t, ...props })
            },
          ),
        )
        slots.inject('sidebar.right.pane.tab.title', () =>
          slots.register(
            { name: 'sidebar.right.pane.tab.title', key: 'dsh-ssh-workbench/file', locale: NS },
            function SdhSshOpsFileTabTitle(props) {
              return h(RemoteFileTabTitle, { t, ...props })
            },
          ),
        )
        // Composer bridge: the sidebar Reference button needs the session's
        // inputActions (captureInsertion/insertText), delivered to composer slots.
        slots.inject('conversation.input.activity', () =>
          slots.register(
            { name: 'conversation.input.activity', id: 'dsh-ssh-workbench-composer-bridge', order: 90, locale: NS },
            ComposerBridge,
          ),
        )
        // Current target belongs in the parameter row below the composer, not
        // in the composer tool row; order keeps it beside the shipped counters.
        slots.inject('conversation.composer.dock', () =>
          slots.register(
            { name: 'conversation.composer.dock', id: 'dsh-ssh-workbench-target', order: 100 },
            TargetDock,
          ),
        )
        // Full-width bottom panel below all three columns: the workbench is a
        // shell-level sibling of the conversation, not a child of the chat.
        slots.inject('shell.bottom', () =>
          slots.register(
            { name: 'shell.bottom', id: 'dsh-ssh-workbench-bottom', order: 80, locale: NS },
            function SdhSshWorkbenchBottom(props) {
              return h(WorkbenchBottomHost, { t, ...props })
            },
          ),
        )
      }

      // Native right sidebar: a page type opened by kind, plus a guide entry.
      // The registry service may be created after this plugin activates, so wait
      // for it instead of reading it once at apply time.
      ctx.inject(['sidebarRightTabs'], (inner) => {
        const tabs = inner.get('sidebarRightTabs')
        if (!tabs || typeof tabs.register !== 'function') return
        nativeSidebarTabs = true
        inner.effect(() => tabs.register({
          id: 'dsh-ssh-workbench/servers',
          kind: 'sdh-servers',
          title: () => t('panel.title'),
          guide: [{
            id: 'ssh',
            order: 60,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
            icon: ServersTabArtwork,
          }],
        }), 'dsh-ssh-workbench: sidebar tab')
        inner.effect(() => tabs.register({
          id: 'dsh-ssh-workbench/file',
          kind: 'sdh-file',
          multiple: true,
          title: () => t('files.viewerTitle'),
          guide: [],
        }), 'dsh-ssh-workbench: file viewer tab')
        inner.effect(() => tabs.register({
          id: 'dsh-ssh-workbench/files',
          kind: 'sdh-files',
          keepMounted: true,
          title: () => t('files.title'),
          guide: [],
        }), 'dsh-ssh-workbench: files tab')

        // Take over the native `files` kind only when the setting is on. The
        // extension definition outranks the builtin one, so the official page
        // is shadowed without being unregistered; toggling off restores it.
        let systemFilesDisposer = null
        const syncSystemFiles = (enabled) => {
          if (enabled === true && !systemFilesDisposer) {
            systemFilesDisposer = tabs.register({
              id: 'dsh-ssh-workbench/system-files',
              kind: 'files',
              keepMounted: true,
              title: () => t('files.systemTitle'),
              /**
               * Reuse DSH's guide entry verbatim (`workspace` / `workspace.files`
               * / order 10 / its artwork) so the entry keeps its original slot on
               * the guide page instead of dropping to the bottom.
               */
              guide: [{
                id: 'workspace',
                commandId: 'workspace.files',
                order: 10,
                title: () => t('files.systemTitle'),
                description: () => t('files.systemDescription'),
                ...(primitives && primitives.GuideArtworkFiles ? { icon: primitives.GuideArtworkFiles } : {}),
              }],
            })
          } else if (enabled !== true && systemFilesDisposer) {
            systemFilesDisposer()
            systemFilesDisposer = null
          }
        }
        systemFilesSync = syncSystemFiles
        inner.effect(() => () => {
          if (systemFilesDisposer) {
            systemFilesDisposer()
            systemFilesDisposer = null
          }
          if (systemFilesSync === syncSystemFiles) systemFilesSync = null
        }, 'dsh-ssh-workbench: system files tab')
        api('/state')
          .then((body) => syncSystemFiles(body?.config?.systemFileHierarchy === true))
          .catch(() => {})
      })

      // Session-scoped contexts (composer reference events) come from this service.
      ctx.inject(['uiWorkspace'], (inner) => {
        const navigation = inner.get('uiWorkspace')
        workspaceNavigation = navigation
        if (navigation && typeof inner.effect === 'function') {
          inner.effect(() => () => { if (workspaceNavigation === navigation) workspaceNavigation = null }, 'dsh-ssh-workbench: task navigation')
        }
      })
      ctx.inject(['sessions'], (inner) => {
        sessionsService = inner.get('sessions') ?? null
      })

      // @ completion: managed servers appear next to files/sessions, and a
      // picked server is inserted as a native reference chip.
      ctx.inject(['inputTriggers'], (inner) => {
        const triggers = inner.get('inputTriggers')
        if (!triggers || typeof triggers.registerSource !== 'function') return
        inner.effect(() => triggers.registerSource(sshServerSource), 'dsh-ssh-workbench: @ source')
      })

      // Inline chip rendering for `@server` mentions in sent user text
      // (the same UserText matcher + node seat the file references use).
      ctx.inject(['uiConversation'], (inner) => {
        const uiConversation = inner.get('uiConversation')
        if (!uiConversation || typeof uiConversation.userText?.register !== 'function') return
        inner.effect(() => uiConversation.userText.register(sshServerRule), 'dsh-ssh-workbench: userText rule')
        if (slots && typeof slots.inject === 'function') {
          slots.inject('conversation.user.text.node', function* () {
            yield slots.register(
              { name: 'conversation.user.text.node', key: 'ssh-server', priority: 100, locale: NS },
              SshServerChip,
            )
          })
        }
      })

      refreshServerCache()

      // better-sidebar replacement: register the panel as its own tab only when
      // the native right-sidebar tab registry is unavailable. better-sidebar
      // mirrors every registered tab type into the native guide page, so doing
      // both in one composition would duplicate the "远程工作台" capsule without a
      // glyph (the native registration above already carries the artwork).
      ctx.inject(['betterSidebar'], (inner) => {
        const sidebar = inner.get('betterSidebar')
        if (!sidebar || typeof sidebar.registerTab !== 'function') return
        inner.effect(() => {
          let dispose
          // Defer one tick: the native registry may activate after this
          // callback, and better-sidebar mirrors every registered type into the
          // native guide (duplicate "远程工作台" capsule) — native wins when present.
          const timer = setTimeout(() => {
            if (nativeSidebarTabs) return
            dispose = sidebar.registerTab({
              id: 'dsh-ssh-workbench/servers',
              title: () => t('panel.title'),
              description: () => t('guide.description'),
              icon: (size) => h(ServersTabArtwork, { size }),
              order: 40,
            })
          }, 80)
          return () => {
            clearTimeout(timer)
            if (typeof dispose === 'function') dispose()
          }
        }, 'dsh-ssh-workbench: better-sidebar tab')
      })

      syncWorkbenchEntry()
      // Reconcile the Host preference: the local cache only bridges the boot
      // window before this answer arrives. A failed read keeps the cache.
      api('/prefs')
        .then((body) => {
          const hostEnabled = body?.prefs?.sidebar !== false
          if (hostEnabled !== workbenchEnabled) applyWorkbenchEnabled(hostEnabled)
        })
        .catch(() => {})

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        const onStorage = (event) => {
          if (!event || event.key !== SIDEBAR_PREF_CACHE_KEY) return
          applyWorkbenchEnabled(event.newValue === '1')
        }
        window.addEventListener('storage', onStorage)
        ctx.effect(() => () => window.removeEventListener('storage', onStorage), 'dsh-ssh-workbench: workbench pref sync')
      }
      ctx.effect(() => () => {
        workbenchDisposers.splice(0).forEach((dispose) => {
          try { dispose() } catch { /* best effort */ }
        })
      }, 'dsh-ssh-workbench: workbench surface')
    }

    exports.name = NS
    exports.inject = ['slots', 'locale']
    exports.apply = apply
    return module.exports
  },
})
