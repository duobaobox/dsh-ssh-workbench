import { services } from './state/services.js'
import { LOCAL_REF, NS, h, primitives } from './platform.js'
import { zh } from './locale/zh.js'
import { en } from './locale/en.js'
import { FILES_MENU_TARGET, resolveFilesMenuActions } from './files/menu.js'
import { SIDEBAR_PREF_CACHE_KEY, WORKBENCH_PANEL_ID, readSidebarPrefCache, writeSidebarPrefCache } from './terminal/theme.js'
import { WorkbenchPage } from './terminal/WorkbenchPage.js'
import { FilesTabArtwork, ServersTabArtwork, SshGuideEntry, WorkbenchTabArtwork } from './inventory/guide.js'
import { ServersManager } from './inventory/ServersManager.js'
import { RemoteFilesPanel } from './files/RemoteFilesPanel.js'
import { RemoteFileTabTitle, RemoteFileViewerTabBody } from './files/preview.js'
import { ComposerBridge, TargetDock } from './composer/bridge.js'
import { WorkbenchBottomHost } from './terminal/dock.js'
import { api } from './api.js'
import { SshServerChip, refreshServerCache, sshServerRule, sshServerSource } from './composer/mentions.js'

function apply(ctx) {
  services.clientCtx = ctx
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
      services.translate = bound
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
    ctx.inject(['remote.session'], (inner) => { services.sessionRemote = inner.get('remote.session') ?? null })
    // Workspace search for the local hierarchy page comes from the same
    // gateway namespace the native files page uses (packaged ripgrep).
    ctx.inject(['remote.workspaceFiles'], (inner) => { services.workspaceFilesRemote = inner.get('remote.workspaceFiles') ?? null })
    // Native OS file associations: default application per file type, plus
    // reveal in the platform's file manager. Used by local-file row menus.
    ctx.inject(['remote.desktopFiles'], (inner) => { services.desktopFilesRemote = inner.get('remote.desktopFiles') ?? null })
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
              return h(ServersManager, { t, mode: 'settings', onApply: applyWorkbenchEnabled, close: props?.close })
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
    services.systemFilesSync = syncSystemFiles
    inner.effect(() => () => {
      if (systemFilesDisposer) {
        systemFilesDisposer()
        systemFilesDisposer = null
      }
      if (services.systemFilesSync === syncSystemFiles) services.systemFilesSync = null
    }, 'dsh-ssh-workbench: system files tab')
    api('/state')
      .then((body) => syncSystemFiles(body?.config?.systemFileHierarchy === true))
      .catch(() => {})
  })

  // Session-scoped contexts (composer reference events) come from this service.
  ctx.inject(['uiWorkspace'], (inner) => {
    const navigation = inner.get('uiWorkspace')
    services.workspaceNavigation = navigation
    if (navigation && typeof inner.effect === 'function') {
      inner.effect(() => () => { if (services.workspaceNavigation === navigation) services.workspaceNavigation = null }, 'dsh-ssh-workbench: task navigation')
    }
  })
  ctx.inject(['sessions'], (inner) => {
    services.sessionsService = inner.get('sessions') ?? null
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
