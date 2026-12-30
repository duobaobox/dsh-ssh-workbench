import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const bundleSource = source

function loadBundle(options = {}) {
  let registration
  const storage = new Map()
  for (const [key, value] of Object.entries(options.localStorage ?? {})) storage.set(key, String(value))
  const window = {
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => { storage.set(key, String(value)) },
      removeItem: (key) => { storage.delete(key) },
    },
    __ModuleLoader__: {
      load(entry) {
        registration = entry
      },
    },
  }
  // The bundle is a classic script: evaluate it with a fake window and inspect
  // the registration it makes, exactly like the browser bundle loader does.
  const run = new Function('window', source)
  run(window)
  assert.ok(registration, 'bundle did not register through window.__ModuleLoader__')
  assert.equal(registration.id, 'dsh-ssh-workbench')
  assert.equal(typeof registration.factory, 'function')
  return registration
}

function makeClientContext() {
  const registered = []
  const effects = []
  const services = {
    slots: {
      inject(slot, callback) {
        // Contributions may be a generator that yields registrations.
        const outcome = callback()
        if (outcome && typeof outcome.next === 'function') {
          let step = outcome.next()
          while (!step.done) step = outcome.next(step.value)
        }
      },
      register(options, component) {
        registered.push({ slot: options.name, options, component })
        return () => {}
      },
    },
    locale: {
      register() {},
      bind() {
        return (key) => key
      },
    },
    sidebarRightTabs: {
      register(definition) {
        registered.push({ slot: 'sidebarRightTabs', definition })
        return () => {}
      },
    },
    inputTriggers: {
      registerSource(source) {
        registered.push({ slot: '@source', source })
        return () => {}
      },
    },
    uiConversation: {
      userText: {
        register(rule) {
          registered.push({ slot: 'userText', rule })
          return () => {}
        },
      },
    },
    contextMenus: {
      register(contribution) {
        registered.push({ slot: '@contextMenu', contribution })
        return () => {}
      },
    },
  }
  const ctx = {
    get(name) {
      return services[name]
    },
    effect(fn) {
      const dispose = fn()
      effects.push(dispose)
      return () => {}
    },
    inject(names, callback) {
      const inner = {
        get(name) {
          return services[name]
        },
        effect(fn) {
          const dispose = fn()
          effects.push(dispose)
          return () => {}
        },
      }
      // betterSidebar is optional; only invoke the callback when it exists.
      if (names.includes('betterSidebar') && !services.betterSidebar) return
      callback(inner)
    },
  }
  return { ctx, registered }
}

function makeRequire() {
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (initial) => [initial, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
    useRef: (initial) => ({ current: initial }),
  }
  return (specifier) => {
    if (specifier === 'react') return React
    throw new Error(`unexpected require: ${specifier}`)
  }
}

test('client bundle registers the cordis contract', () => {
  const registration = loadBundle()
  const exports = registration.factory(makeRequire())
  assert.equal(exports.name, 'dsh-ssh-workbench')
  assert.deepEqual(exports.inject, ['slots', 'locale'])
  assert.equal(typeof exports.apply, 'function')
})

test('file rows reuse the official context menu instead of a private popup', () => {
  const { ctx, registered } = makeClientContext()
  const exports = loadBundle().factory(makeRequire())
  exports.apply(ctx)
  const menu = registered.find((entry) => entry.slot === '@contextMenu')
  assert.ok(menu, 'client should register a contextMenus contribution')
  assert.equal(menu.contribution.id, 'dsh-ssh-workbench.files')
  assert.equal(menu.contribution.target, 'dsh-ssh-workbench.file')
  assert.equal(typeof menu.contribution.resolve, 'function')
  // Actions are resolved lazily and are localized at open time.
  assert.match(bundleSource, /const FILES_MENU_TARGET = `\$\{NS\}\.file`/)
  assert.match(bundleSource, /function resolveFilesMenuActions\(value\)/)
  assert.match(bundleSource, /filesMenuPanels\.set\(panelIdRef\.current, menuBoxRef\.current\)/)
  assert.match(bundleSource, /getTriggerProps\(menuTargetOf\(entry\), handlers\)/)
  assert.match(bundleSource, /renderFactorySlot\('contextMenu\.button'/)
  assert.match(bundleSource, /id: 'delete',\s*\n\s*label: t\('files\.delete'\),\s*\n\s*danger: true/)
})

test('client apply registers settings, right-panel body and sidebar tab type', () => {
  const { ctx, registered } = makeClientContext()
  const exports = loadBundle({ localStorage: { 'dsh-ssh-workbench.guide.lastView': 'files' } }).factory(makeRequire())
  exports.apply(ctx)
  const slots = registered.map((entry) => entry.slot)
  assert.ok(slots.includes('settings.section'), 'missing settings.section')
  assert.ok(!slots.includes('plugins.bundle.config'), 'plugin-manager switches moved into the settings page')
  const settingsEntry = registered.find((entry) => entry.slot === 'settings.section')
  const settingsElement = settingsEntry.component({ t: (key) => key })
  assert.equal(settingsElement.props.mode, 'settings')
  const settingsTree = settingsElement.type({ ...settingsElement.props, t: (key) => key })
  const settingsJson = JSON.stringify(settingsTree)
  assert.match(settingsJson, /settings\.title/)
  // Settings keeps edit/delete but not the composer Reference action.
  assert.doesNotMatch(settingsJson, /panel\.quote/)
  assert.ok(slots.includes('sidebar.right.pane.tab'), 'missing sidebar.right.pane.tab body')
  assert.ok(slots.includes('sidebarRightTabs'), 'missing sidebarRightTabs registration')
  const tabs = registered.filter((entry) => entry.slot === 'sidebarRightTabs')
  assert.deepEqual(tabs.map((entry) => entry.definition.kind).sort(), ['sdh-file', 'sdh-files', 'sdh-servers'])
  const serversTab = tabs.find((entry) => entry.definition.kind === 'sdh-servers')
  assert.equal(serversTab.definition.id, 'dsh-ssh-workbench/servers')
  const filesTab = tabs.find((entry) => entry.definition.kind === 'sdh-files')
  // Keep existing file tabs restorable, but offer only the resource list.
  assert.equal(serversTab.definition.guide.length, 1)
  assert.equal(serversTab.definition.guide[0].id, 'ssh')
  assert.equal(typeof serversTab.definition.guide[0].icon, 'function')
  assert.equal(filesTab.definition.guide.length, 0)
  const guideEntries = registered.filter((entry) => entry.slot === 'sidebar.right.tab.guide.entry')
  assert.deepEqual(guideEntries.map((entry) => entry.options.key), ['dsh-ssh-workbench/servers'])
  const opened = []
  const useTabInfo = () => ({ tab: { actions: { openTab: (...args) => opened.push(args) } } })
  const guideElement = guideEntries[0].component({ useTabInfo, t: (key) => key, title: 'SSH', description: 'Servers and remote files' })
  const guideTree = guideElement.type(guideElement.props)
  const guideJson = JSON.stringify(guideTree)
  assert.match(guideJson, /SSH/)
  assert.match(guideJson, /Servers and remote files/)
  assert.doesNotMatch(guideJson, /guide-chevron|aria-haspopup|sdh-files/)
  guideTree.children[0].props.onClick()
  assert.equal(JSON.stringify(opened), JSON.stringify([['sdh-servers', { replaceTab: true }]]))
  const header = bundleSource.split('function ResourceFiles(')[1].split('if (!home)')[0]
  assert.match(header, /boxSizing: 'border-box'.*height: 38.*borderBottom:/)
  assert.match(header, /onClick: onBack/)
  assert.doesNotMatch(header, /onTest|onEdit|panel\.test|settings\.edit/)
  // The host suppresses guide descriptions for long lists; the card must too.
  const bareElement = guideEntries[0].component({ t: (key) => key, title: 'SSH' })
  const bareTree = bareElement.type(bareElement.props)
  assert.doesNotMatch(JSON.stringify(bareTree), /guide\.description/)
  const titles = registered.filter((entry) => entry.slot === 'sidebar.right.pane.tab.title')
  assert.deepEqual(titles.map((entry) => entry.options.key).sort(), ['dsh-ssh-workbench/file', 'dsh-ssh-workbench/files', 'dsh-ssh-workbench/servers', 'dsh-ssh-workbench/system-files'])
  const viewerTabs = tabs.filter((entry) => entry.definition.kind === 'sdh-file')
  assert.equal(viewerTabs.length, 1)
  assert.equal(viewerTabs[0].definition.multiple, true)
  const serversTitle = titles.find((entry) => entry.options.key === 'dsh-ssh-workbench/servers')
  const titleTree = serversTitle.component({})
  assert.equal(titleTree.type, 'span')
  assert.equal(titleTree.children.length, 2)
  assert.equal(typeof titleTree.children[0].type, 'function')
  assert.equal(titleTree.children[1].type, 'span')
  // Components must be renderable functions.
  for (const entry of registered.filter((item) => ['settings.section', 'sidebar.right.pane.tab'].includes(item.slot))) {
    assert.equal(typeof entry.component, 'function')
  }
  assert.equal(registered.filter((entry) => entry.slot === 'sidebar.right.pane.tab').length, 4)
  // The right-sidebar servers panel is a Luminax-style managed-resources view;
  // it must render (with the mocked React hooks) and expose search/add rows.
  const panel = registered.find((entry) => entry.slot === 'sidebar.right.pane.tab' && entry.options.key === 'dsh-ssh-workbench/servers')
  assert.ok(panel, 'missing servers panel body')
  const panelElement = panel.component({ t: (key) => key })
  const panelTree = panelElement.type({ t: (key) => key, ...panelElement.props })
  assert.equal(panelTree.type, 'div')
  const panelJson = JSON.stringify(panelTree)
  assert.match(panelJson, /panel\.search/)
  assert.match(panelJson, /panel\.loading/)
  // Left-rail workbench entry: the panel row plus the main page it selects.
  const panelRow = registered.find((entry) => entry.slot === 'sidebar.panellist')
  assert.ok(panelRow, 'missing sidebar.panellist workbench row')
  assert.equal(panelRow.options.id, 'dsh-ssh-workbench/workbench')
  assert.equal(typeof panelRow.component, 'function')
  const mainPage = registered.find((entry) => entry.slot === 'main')
  assert.ok(mainPage, 'missing workbench main page')
  assert.equal(mainPage.options.key, 'dsh-ssh-workbench/workbench')
  const pageElement = mainPage.component({})
  const pageTree = pageElement.type(pageElement.props)
  const pageJson = JSON.stringify(pageTree)
  assert.match(pageJson, /data-sdh-workbench-page/)
  assert.match(pageJson, /data-sdh-workbench-bar/)
  assert.match(pageJson, /workbench\.new/)
  // The strip vertically centers its 28px controls in the 38px bar (no top-only
  // padding), and the "+" menu hangs under the button instead of using viewport
  // fixed coordinates, which used to drop it over the left rail.
  assert.match(bundleSource, /dsh-ssh-workbench-wb-strip\{box-sizing:border-box;display:flex;align-items:center;gap:8px;height:38px;flex:none;padding:0 6px 0 var\(--dsh-dockkit-strip-inline-start,10px\)/)
  assert.match(bundleSource, /role: 'menu', style: \{ position: 'absolute', top: 38/)
  assert.doesNotMatch(bundleSource, /role: 'menu', style: \{ top: 32/)
  // The terminal surface uses the active terminal palette so the strip and the
  // screen meet without a light band in dark mode.
  assert.match(bundleSource, /props\.dark === false \? WORKBENCH_LIGHT_TERM_THEME\.background : WORKBENCH_DARK_TERM_THEME\.background/)
  // The split gutter is one centered hairline, not a bordered 5px band (which
  // read as two stray vertical lines next to a light terminal).
  assert.match(bundleSource, /dsh-ssh-workbench-wb-split\{position:relative;flex:none;width:5px;cursor:col-resize\}/)
  assert.match(fs.readFileSync(new URL('../src/client/ui/panel.css', import.meta.url), 'utf8'), /dsh-ssh-workbench-wb-split::after\{content:"";position:absolute;top:0;bottom:0;left:2px;width:\.5px;background:var\(--dsw-alias-border-l3\)\}/)
  assert.doesNotMatch(bundleSource, /borderLeft: '0\.5px solid var\(--dsw-alias-border-l3\)', borderRight/)
  // Composer bridge registration powers the "Reference" action.
  assert.ok(slots.includes('conversation.input.activity'), 'missing composer bridge')
  // @server mentions in sent messages use the same inline reference-chip spec as @file.
  const serverChip = registered.find((entry) => entry.slot === 'conversation.user.text.node')
  assert.ok(serverChip, 'missing @server user-text chip')
  const chipJson = JSON.stringify(serverChip.component({ node: { data: { name: 'web-2' } }, raw: '@web-2' }))
  assert.match(chipJson, /web-2/)
  assert.match(chipJson, /business-primary/)
  const source = registered.find((entry) => entry.slot === '@source')
  assert.ok(source, 'missing @ source registration')
  assert.equal(source.source.trigger, '@')
  assert.equal(typeof source.source.candidates, 'function')
  assert.equal(typeof source.source.onPick, 'function')
  const picked = source.source.onPick({ candidate: { value: JSON.stringify({ name: 'web-1' }) } })
  // Picking a server inserts a native reference chip (same path as @file),
  // serialized back to '@web-1' for the model by the source codec.
  assert.deepEqual(picked, { insert: { source: 'ssh-workbench', ref: '@web-1', label: 'web-1', clipboardText: '@web-1' } })
  assert.equal(source.source.codec.serialize('@web-1') instanceof Promise, true)
  const rule = registered.find((entry) => entry.slot === 'userText')
  assert.ok(rule, 'missing userText matcher')
  assert.equal(rule.rule.id, 'ssh-server')
  assert.equal(typeof rule.rule.match, 'function')

  const toolViews = registered.filter((entry) => entry.slot === 'tool.call.toolview')
  assert.deepEqual(toolViews.map((entry) => entry.options.key), [], 'v2 has no target-selector tool')
})

test('the bundle config form exposes the system file hierarchy switch', () => {
  assert.match(bundleSource, /workbench\.hierarchyTitle/)
  // Flipping a switch commits that one field straight away; the page has no
  // Save button, so the patch must be built from the new value itself.
  assert.match(bundleSource, /commit\(\{ systemFileHierarchy: next \}\)/)
  assert.match(bundleSource, /prefsBody\?\.config\?\.systemFileHierarchy/)
  assert.match(bundleSource, /'data-sdh-switch': options\.key/)
})

test('the hierarchical system files page takes over the native files kind', () => {
  assert.match(bundleSource, /id: 'dsh-ssh-workbench\/system-files'\s*,\s*\n\s*kind: 'files'/, 'registers an extension for the native files kind')
  assert.match(bundleSource, /kind: 'files'\s*,\s*\n\s*keepMounted: true/)
  assert.match(bundleSource, /lockRoot: true/)
  assert.match(bundleSource, /openNative: true/)
  assert.match(bundleSource, /dsh-resource:\/\/file\/session\/\$\{encodeURIComponent\(props\.sessionId\)\}/)
  // DSH 0.4 workspace files authorization requires the absolute path; never
  // strip the workspace root into a relative resource address.
  assert.ok(bundleSource.includes("const absolute = full.replace(/\\\\/g, '/')"))
  assert.match(bundleSource, /const encoded = absolute\.split\('\/'\)\.map\(\(part\) => encodeURIComponent\(part\)\.replace\(\/%3A\/gi, ':'\)\)\.join\('\/'\)/)
  assert.match(bundleSource, /dsh-resource:\/\/file\/session\/\$\{encodeURIComponent\(props\.sessionId\)\}\/\$\{encoded\}/)
  assert.doesNotMatch(bundleSource, /const relative = full\.slice\(root\.length\)/)
  assert.match(bundleSource, /withinRoot\(target\)/)
  assert.match(bundleSource, /files\.outsideRoot/)
  // The guide entry must reuse DSH's own slot and artwork so the tab keeps its
  // original position on the guide page and reads like the native one.
  assert.match(bundleSource, /id: 'workspace'\s*,\s*\n\s*commandId: 'workspace\.files'/)
  assert.match(bundleSource, /order: 10\s*,\s*\n\s*title: \(\) => t\('files\.systemTitle'\)/)
  assert.match(bundleSource, /primitives\.GuideArtworkFiles/)
  // The tab title uses the official folder glyph rather than bespoke artwork.
  assert.match(bundleSource, /h\(FileTypeIcon, \{ kind: 'folder', size: 16/)
})

test('the bundle config form exposes both the sidebar and remote-write switches', () => {
  assert.match(bundleSource, /workbench\.writeTitle/)
  assert.match(bundleSource, /workbench\.writeHint/)
  assert.match(bundleSource, /'data-sdh-switch': options\.key/)
  assert.match(bundleSource, /commit\(\{ remoteFileWrite: next \}\)/)
  assert.match(bundleSource, /prefsBody\?\.config\?\.remoteFileWrite/)
  assert.match(bundleSource, /workbench\.writeNeedRestart/)
  assert.ok(bundleSource.includes('must be a boolean'), 'legacy prefs schema errors map to the restart hint')
  // The form is fixed by switches alone; no explicit save button remains.
  assert.doesNotMatch(bundleSource, /disabled: busy \|\| !loaded/)
  assert.match(bundleSource, /localChrome/)
  assert.match(bundleSource, /files\.openInApp/)
})

test('the local files page keeps search and the open-in-app split button', () => {
  // Search reuses the Host workspace search, the same one the native page calls.
  assert.match(bundleSource, /ctx\.inject\(\['remote\.workspaceFiles'\]/)
  assert.match(bundleSource, /files\.search\(sessionId, request\)/)
  assert.match(bundleSource, /data-sdh-files-search-toggle/)
  assert.match(bundleSource, /data-sdh-files-search-bar/)
  assert.match(bundleSource, /data-sdh-files-search-results/)
  assert.match(bundleSource, /data-sdh-files-search-row/)
  assert.match(bundleSource, /String\(query \|\| ''\)\.trim\(\)/)
  assert.match(bundleSource, /respectGitignore: true/)
  assert.match(bundleSource, /includeHidden: showHidden === true/)
  assert.match(bundleSource, /FILES_SEARCH_EXCLUDED/)
  // "Open in app" mirrors the native split button: default app plus a menu,
  // served by the Host's own open-in-app routes (0.3 dropped the Session
  // openWorkspacePath Remote).
  assert.match(bundleSource, /data-sdh-open-in-app/)
  // The catalog and the open route live at the Host root: apiPath() would
  // prepend /api on the desktop carrier and 404.
  assert.match(bundleSource, /fetch\('\/open-in-app\/apps', \{ credentials: 'same-origin' \}\)/)
  assert.match(bundleSource, /fetch\(apiPath\('\/open-in-app\/open'\)/)
  assert.match(bundleSource, /hostApplicationName\(id, t\)/)
  // The first catalog entry is the default (Finder/Explorer), exactly like the
  // native split button — the file manager must stay in the list.
  assert.match(bundleSource, /index === 0 \? \{ \.\.\.app, default: true \} : app/)
  assert.match(bundleSource, /const FILE_MANAGER_APPS = \['finder', 'explorer'\]/)
  // Files use the native OS association service instead of the directory route.
  assert.match(bundleSource, /ctx\.inject\(\['remote\.desktopFiles'\]/)
  assert.match(bundleSource, /remote\.applications\(\{ path \}\)/)
  assert.match(bundleSource, /action: 'reveal'/)
  assert.match(bundleSource, /files\.openInDefaultApp/)
  assert.match(bundleSource, /files\.revealInApp/)
  assert.match(bundleSource, /files\.openInAppWith/)
  assert.match(bundleSource, /files\.openInAppMore/)
  assert.match(bundleSource, /files\.openInAppDefault/)
  assert.match(bundleSource, /dsh-ssh-workbench-files-search-field/)
})

test('the sidebar switch removes the workbench rail entry but keeps the rest', () => {
  const { ctx, registered } = makeClientContext()
  const exports = loadBundle({ localStorage: { 'dsh-ssh-workbench.sidebar.enabled': '0' } }).factory(makeRequire())
  exports.apply(ctx)
  const slots = registered.map((entry) => entry.slot)
  assert.ok(slots.includes('settings.section'), 'settings section stays available')
  assert.ok(!slots.includes('plugins.bundle.config'), 'the moved switches live in settings.section')
  assert.ok(slots.includes('conversation.input.activity'), 'composer bridge is not a sidebar surface')
  assert.ok(!slots.includes('sidebar.panellist'), 'no left rail row while the switch is off')
  assert.ok(!slots.includes('main'), 'no workbench page while the switch is off')
  assert.ok(slots.includes('sidebarRightTabs'), 'the right sidebar is not controlled by this switch')
})

test('resource categories, plaintext password view and the settings tab are wired', () => {
  // Category tabs: the ordered Host category list drives a filterable bar.
  assert.match(bundleSource, /'panel\.group': '分类'/)
  assert.match(bundleSource, /'settings\.tabSettings': '设置'/)
  assert.match(bundleSource, /data-sdh-group-tabs/)
  assert.match(bundleSource, /data-sdh-group-tab/)
  assert.match(bundleSource, /panel\.groupFilterLabel/)
  assert.match(bundleSource, /const groupTabs = \[\]/)
  assert.match(bundleSource, /const CATEGORY_TAB_ALL = '@all'/)
  assert.match(bundleSource, /for \(const token of Array\.isArray\(categoryTabOrder\) \? categoryTabOrder : \[\]\) addTabToken\(token\)/)
  assert.match(bundleSource, /group: form\.group\.trim\(\)/)
  assert.match(bundleSource, /data-sdh-settings-tab/)
  // A saved secret is not an editable draft: only explicit reveal may fetch it.
  const openEdit = bundleSource.slice(bundleSource.indexOf('const openEdit = (server)'), bundleSource.indexOf('const revealSavedPassword = async'))
  assert.match(openEdit, /setEditing/)
  assert.doesNotMatch(openEdit, /credential\/reveal/)
  assert.equal(bundleSource.split("post('/server/credential/reveal'").length - 1, 1)
  assert.match(bundleSource, /onClick: revealSavedPassword/)
  assert.match(bundleSource, /setRevealedPassword\(body\.password\)/)
  assert.doesNotMatch(bundleSource, /password: body\.password/)
  assert.match(bundleSource, /if \(passwordRequestSeq\.current !== requestSeq\) return/)
  assert.match(bundleSource, /const closeForm = \(\) => \{\s+resetPassword\(\)/)
  assert.match(bundleSource, /const openEdit = \(server\) => \{\s+resetPassword\(\)/)
  assert.match(bundleSource, /const \[showPassword, setShowPassword\] = useState\(false\)/)
  assert.match(bundleSource, /setShowPassword\(false\)/)
  assert.doesNotMatch(bundleSource, /setShowPassword\(true\)/)
  assert.match(bundleSource, /type: showPassword \? 'text' : 'password'/)
  assert.match(bundleSource, /onClick: \(\) => setShowPassword\(\(value\) => !value\)/)
  assert.match(bundleSource, /settings\.passwordLoadFailed/)
  // Categories are managed in one dialog: create, rename, remove and reorder.
  assert.match(bundleSource, /'settings\.manageCategories': '管理分类'/)
  assert.match(bundleSource, /data-sdh-category-row/)
  assert.match(bundleSource, /data-sdh-category-input/)
  assert.match(bundleSource, /post\('\/categories\/create'/)
  assert.match(bundleSource, /post\('\/categories\/rename'/)
  assert.match(bundleSource, /post\('\/categories\/remove'/)
  assert.match(bundleSource, /post\('\/categories\/reorder'/)
  assert.match(bundleSource, /const moveTab = async \(token, direction\) =>/)
  assert.match(bundleSource, /post\('\/categories\/reorder', \{ tabs: next \}\)/)
  assert.match(bundleSource, /\.\.\.groupTabs\.map\(\(tab, index\) =>/)
  assert.match(bundleSource, /const special = tab\.special === true/)
  assert.match(bundleSource, /: \[\.\.\.moveButtons, \.\.\.editButtons\]/)
  // The resource form picks an existing category instead of typing a new one.
  assert.doesNotMatch(bundleSource, /inputFor\('group'/)
  assert.match(bundleSource, /\.\.\.groupNames\.map\(\(name\) => \(\{ value: name, label: name \}\)\)/)
  // Resource order controls write the complete inventory order back to the Host.
  assert.match(bundleSource, /post\('\/server\/reorder'/)
  assert.match(bundleSource, /const moveServer = async \(server, direction\) =>/)
  assert.match(bundleSource, /settings\.moveUp/)
  assert.match(bundleSource, /iconMoveUp\(\)/)
  // The card no longer repeats the category chip, and trust is a compact icon.
  assert.doesNotMatch(bundleSource, /groupNameOf\(server\)\s*\n\s*\? h\('span', \{ style: \{ \.\.\.panelUi\.chip/)
  assert.match(bundleSource, /data-sdh-trust/)
  assert.match(bundleSource, /iconTrust\(isKnown\)/)
  // The three switches now live inside the settings page, not plugin manager.
  assert.match(bundleSource, /h\(SidebarSettingsForm, \{ t, onApply: props\.onApply \}\)/)
  assert.doesNotMatch(bundleSource, /slots\.inject\('plugins\.bundle\.config'/)
  // Settings navigation scans the portal dialog, not the page behind it.
  assert.match(bundleSource, /const dialog = \(\) => Array\.from\(document\.querySelectorAll\('\[role="dialog"\]\[aria-modal="true"\]'\)\)/)
  assert.match(bundleSource, /dlg\.querySelectorAll\('button, \[role="tab"\], \[role="menuitem"\], a'\)/)
})

test('activity log adds local date grouping, type filters, search and clear confirmation', () => {
  assert.match(bundleSource, /'overview\.activityFilterTasks': '执行任务'/)
  assert.match(bundleSource, /'overview\.activitySearchPlaceholder': '搜索资源、操作或结果'/)
  assert.match(bundleSource, /const activityGroupCounts = \{ all: activityRows\.length/)
  assert.match(bundleSource, /const activityFilteredRows = activityRows\.filter/)
  assert.match(bundleSource, /const activityDayGroups = \[\]/)
  assert.match(bundleSource, /const activityTimeText = \(value\) =>/)
  assert.doesNotMatch(bundleSource, /entry\.at\.slice\(11, 19\)/)
  assert.match(bundleSource, /data-sdh-activity-kind/)
  assert.match(bundleSource, /data-sdh-activity-search/)
  assert.match(bundleSource, /data-sdh-activity-more/)
  assert.match(bundleSource, /data-sdh-activity-clear-confirm/)
  assert.match(bundleSource, /t\('overview\.activityClearConfirm'/)
  assert.match(bundleSource, /activityOutcomeTone\(rawOutcome\)/)
  assert.match(bundleSource, /activityDurationText\(entry\.durationMs\)/)
  assert.match(bundleSource, /onClick: \(\) => setActivityClearOpen\(true\)/)
  assert.match(bundleSource, /'overview\.activityExportSummary': '导出摘要'/)
  assert.match(bundleSource, /'overview\.activityExportDetails': '导出明细'/)
  assert.match(bundleSource, /data-sdh-activity-export/)
  assert.match(bundleSource, /data-sdh-activity-toggle/)
  assert.match(bundleSource, /data-sdh-activity-detail/)
  assert.match(bundleSource, /data-sdh-activity-summary/)
  assert.match(bundleSource, /const activityCsv = \(rows, includeDetails = false\) =>/)
  assert.match(bundleSource, /text\/csv;charset=utf-8/)
  assert.match(bundleSource, /return '\\uFEFF' \+ lines\.join\('\\r\\n'\) \+ '\\r\\n'/)
  assert.match(bundleSource, /const activityCsvCell = \(value\) =>/)
  assert.match(bundleSource, /const activitySummaryText = \(entry\) =>/)
  assert.match(bundleSource, /const detail = \[target, rowSummary\]\.filter\(Boolean\)\.join/)
  assert.match(bundleSource, /const activityHasDetails = activityFilteredRows\.some/)
  assert.match(bundleSource, /'data-sdh-activity-export': 'summary'/)
  assert.match(bundleSource, /'data-sdh-activity-export': 'details'/)
  assert.match(bundleSource, /'data-sdh-activity-copy': ''/)
  assert.match(bundleSource, /'overview\.activityDetailUnavailable'/)
  assert.match(bundleSource, /activityDetailItem\(t\('overview\.activityDetailCwd'\), cwd\)/)
  assert.match(bundleSource, /activityFullText\(entry\)/)
  assert.match(bundleSource, /entry\.command/)
  assert.match(bundleSource, /anchor\.download = /)
})

// Regression guards for the workbench defects fixed in the v1.3.7 QA round. The
// UI itself is hard to drive with the mocked hooks, so these pin the structural
// contracts that the fixes rely on.
test('workbench client fixes: preview, focus, active-tab polling, cleanup', () => {
  // U1: the workbench wires its own preview instead of reporting "unsupported".
  assert.match(bundleSource, /const fileActions = \{/)
  assert.match(bundleSource, /actions: fileActions/)
  assert.match(bundleSource, /onClose: \(\) => setPreview\(null\)/)
  assert.match(bundleSource, /h\(RemoteFileViewer, \{ t, params: preview, onClose: \(\) => setPreview\(null\) \}\)/)
  assert.match(bundleSource, /data-sdh-workbench-preview/)
  // The file panel hands over the row type so links/dirs fall back gracefully.
  assert.match(bundleSource, /type: entry\.type/)
  // U2: no local terminal is auto-opened on mount; the empty state owns entry.
  assert.doesNotMatch(bundleSource, /let opened = false/)
  assert.doesNotMatch(bundleSource, /^\s*void openTab\('local'\)\s*$/m)
  assert.match(bundleSource, /t\('workbench\.empty'\)/)
  // U3: the xterm screen takes focus when it becomes active.
  assert.match(bundleSource, /termRef\.current\?\.focus\(\)/)
  assert.match(bundleSource, /resumePollRef/)
  // P1: non-active tabs pause the long poll and abort their pending request.
  assert.match(bundleSource, /activeRef\.current/)
  assert.match(bundleSource, /pollAbort/)
  assert.match(bundleSource, /typeof AbortController === 'function'/)
  // R1: keyboard input drains through a single ordered queue.
  assert.match(bundleSource, /const flushInput = async \(\) =>/)
  assert.match(bundleSource, /inputQueue\.push\(data\)/)
  // R2: stale directory responses are discarded by sequence number.
  assert.match(bundleSource, /const loadSeqRef = useRef\(0\)/)
  assert.match(bundleSource, /seq !== loadSeqRef\.current/)
  // L4: the newest theme value is read from a ref when xterm is constructed.
  assert.match(bundleSource, /darkRef\.current \? WORKBENCH_DARK_TERM_THEME/)
  // L5: drag listeners are cleaned up and the split ratio is persisted.
  assert.match(bundleSource, /dragCleanupRef/)
  assert.match(bundleSource, /WORKBENCH_RATIO_KEY/)
  // S4: unload-safe close plus orphan-open tracking.
  assert.match(bundleSource, /navigator\.sendBeacon|nav\.sendBeacon/)
  assert.match(bundleSource, /'pagehide'/)
  assert.match(bundleSource, /'beforeunload'/)
  assert.match(bundleSource, /mountedRef\.current/)
  assert.match(bundleSource, /pendingOpensRef/)
  // E1: known open errors map to localized copy, unknown errors stay raw.
  assert.match(bundleSource, /workbench\.errTooManyTerminals/)
  assert.match(bundleSource, /workbench\.errConnect/)
  assert.match(bundleSource, /return text\s*\n\s*\}/)
  // U4: the local file pane labels its root with the real path.
  assert.match(bundleSource, /rootLabel: localRoot/)
  // macOS desktop chrome: the workbench strip occupies the window top band
  // and pads past the traffic lights / leading controls.
  assert.match(bundleSource, /\[data-platform=darwin\] \.dsh-ssh-workbench-wb-strip/)
  assert.match(bundleSource, /--dsh-frame-top-clearance/)
  assert.match(bundleSource, /--dsh-frame-leading-clearance/)
  // Host-key changes are surfaced instead of silently overwriting the trust.
  assert.match(bundleSource, /panel\.trustChangedTitle/)
  assert.match(bundleSource, /panel\.trustChangedButton/)
  assert.match(bundleSource, /knownPrints/)
  assert.match(bundleSource, /trusting\.changed/)
  // Host-key trust copy is a plain TOFU confirmation, not an instruction
  // requiring out-of-band verification.
  assert.match(bundleSource, /'panel\.trustTitle': '是否信任该服务器的主机密钥？'/)
  assert.match(bundleSource, /'panel\.trustButton': '信任'/)
  assert.doesNotMatch(bundleSource, /已核对，信任该指纹/)
  // U5: the remote pane asks for the login home and falls back to '/'.
  assert.match(bundleSource, /post\('\/sftp\/home', \{ ref \}\)/)
  assert.match(bundleSource, /activeRemoteHome \|\| '\/'/)
  // A failed probe is not final: it is retried on a backoff while the pane
  // stays put, and again when the tab is activated, so a host that recovers
  // lands on its login home without a tab switch.
  assert.match(bundleSource, /const WORKBENCH_HOME_RETRY_MS = 2000/)
  assert.match(bundleSource, /const WORKBENCH_HOME_PROBE_TIMEOUT_MS = 20000/)
  assert.match(bundleSource, /const WORKBENCH_HOME_MAX_RETRY_MS = 60000/)
  assert.match(bundleSource, /function homeRetryDelay\(failures\)/)
  assert.match(bundleSource, /Math\.min\(WORKBENCH_HOME_RETRY_MS \* 2 \*\* \(count - 1\), WORKBENCH_HOME_MAX_RETRY_MS\)/)
  assert.match(bundleSource, /const \[homeTick, setHomeTick\] = useState\(0\)/)
  assert.match(bundleSource, /const homeFailuresRef = useRef\(\{\}\)/)
  assert.match(bundleSource, /const known = remoteHomes\[ref\]/)
  assert.match(bundleSource, /if \(known && !known\.failed\) return undefined/)
  assert.match(bundleSource, /if \(homeProbesRef\.current\.has\(ref\)\) return undefined/)
  assert.match(bundleSource, /< homeRetryDelay\(failures\)\) return undefined/)
  // The open backoff only advances for a real failure, and a success clears it.
  assert.match(bundleSource, /if \(outcome !== 'failed'\) return/)
  assert.match(bundleSource, /homeFailuresRef\.current\[ref\] = \(homeFailuresRef\.current\[ref\] \|\| 0\) \+ 1/)
  assert.match(bundleSource, /if \(outcome === 'home'\) delete homeFailuresRef\.current\[ref\]/)
  assert.match(bundleSource, /setHomeTick\(\(count\) => count \+ 1\)/)
  // A late success replaces the 5s client-side failure snapshot, never the
  // other way around.
  assert.match(bundleSource, /if \(prior && !prior\.failed\) return current/)
  // The retry timer belongs to the pane that scheduled it.
  assert.match(bundleSource, /alive = false; clearTimeout\(timer\); clearTimeout\(retryTimer\)/)
  // A probe that never settles still counts as a failure, so the watchdog does
  // not leave the pane parked on '/' without a retry scheduled.
  assert.match(bundleSource, /const watchdog = setTimeout\(\(\) => \{\s*\n\s*if \(!outcome\) outcome = 'failed';?\s*\n\s*finish\(\)/)
  assert.match(bundleSource, /\}, \[activeId, tabs, homeTick\]\)/)
})


test('opening a terminal announces the attempt and bounds the wait', () => {
  // The route answers only after the SSH handshake, so a dead resource left the
  // click silent for the full connect timeout. The page now shows a pending row
  // straight away and races the request against its own deadline.
  assert.match(bundleSource, /const \[opening, setOpening\] = useState\(null\)/)
  assert.match(bundleSource, /const WORKBENCH_OPEN_TIMEOUT_MS = 20000/)
  assert.match(bundleSource, /setOpening\(\{ seq, label \}\)/)
  assert.match(bundleSource, /const seq = openSeqRef\.current \+= 1/)
  assert.match(bundleSource, /Promise\.race\(\[request, deadline\]\)/)
  assert.match(bundleSource, /error\.code = 'WORKBENCH_OPEN_TIMEOUT'/)
  // A session that lands after the page gave up must not leak a PTY slot.
  assert.match(bundleSource, /if \(timedOut && lateSession\) workbenchCloseSession\(lateSession\)/)
  // Localized copy plus the busy row itself.
  assert.match(bundleSource, /'workbench\.connecting': '正在连接 \{name\}…'/)
  assert.match(bundleSource, /'workbench\.connectingLocal': '正在打开本地终端…'/)
  assert.match(bundleSource, /'workbench\.errConnectTimeout': '连接 \{name\} 超时（\{seconds\} 秒），请检查网络或资源是否在线'/)
  assert.match(bundleSource, /'data-sdh-wb-opening': ''/)
  assert.match(bundleSource, /t\('workbench\.connecting', \{ name: opening\.label \}\)/)
  assert.match(bundleSource, /\.dsh-ssh-workbench-wb-opening\{/)
})

test('Windows local paths keep their separator in breadcrumbs and preview names', () => {
  // One path vocabulary for POSIX and Windows: detect the separator from the
  // root instead of assuming '/'.
  assert.match(bundleSource, /function pathSeparatorFor\(value\)/)
  assert.match(bundleSource, /function baseNameOf\(value\)/)
  assert.match(bundleSource, /relative\.split\(\/\[\\\\\/\]\+\/\)/)
  assert.match(bundleSource, /baseNameOf\(params\.path\)/)
  assert.doesNotMatch(bundleSource, /path\.split\('\/'\)\.pop\(\)/)
  // Resource cards keep the hostname but no redundant OS chip; long display
  // names collapse after ten characters.
  assert.match(bundleSource, /const shortServerName = \(name\) =>/)
  assert.match(bundleSource, /chars\.length > 10 \? chars\.slice\(0, 10\)\.join\(''\) \+ '…'/)
  assert.doesNotMatch(bundleSource, /const systemLabel = \(server\) =>/)
  assert.match(bundleSource, /hostnameOf\(server\)/)
})

test('failed connection tests surface through the DSH shell Toast', () => {
  // DSH owns transient notices: use its Toast primitive instead of painting a
  // plugin-local banner, so placement, timing and theming match the shell.
  assert.match(bundleSource, /const \[toast, setToast\] = useState\(null\)/)
  assert.match(bundleSource, /const showToast = useCallback\(\(text\) =>/)
  assert.match(bundleSource, /const Toast = primitives && primitives\.Toast/)
  assert.match(bundleSource, /onDone: \(\) => dismissToast\(toast\.seq\)/)
  assert.match(bundleSource, /showToast\(t\('panel\.testFailed', \{ msg: result\.message \|\| result\.errorCode \|\| 'failed' \}\)\)/)
  assert.match(bundleSource, /showToast\(t\('panel\.testFailed', \{ msg: messageOf\(cause\) \}\)\)/)
  // The toast host is present on both the sidebar panel and the settings page.
  assert.match(bundleSource, /const toastNode = toast/)
  assert.equal((bundleSource.match(/^\s*toastNode,$/gm) ?? []).length, 2)
})

test('the composer execution dock mirrors the usage card', () => {
  assert.match(bundleSource, /'target\.execChip'/)
  assert.match(bundleSource, /'target\.runningOne'/)
  assert.match(bundleSource, /'target\.runningMany'/)
  assert.match(bundleSource, /'target\.execTitle'/)
  assert.match(bundleSource, /'target\.popTitle'/)
  assert.match(bundleSource, /'target\.rowCount'/)
  assert.match(bundleSource, /'aria-haspopup': 'dialog'/)
  assert.match(bundleSource, /data-sdh-target-dock/)
  // The panel is portaled to body so a composer stacking context cannot hide it.
  assert.match(bundleSource, /ReactDOM\.createPortal\(panel, document\.body\)/)
  assert.match(bundleSource, /panelRef\.current\.contains/)
  // Same anatomy as the shipped token-usage card: title + total, hairline, label/value grid.
  assert.match(bundleSource, /dsh-ssh-workbench-target-title\{display:flex;justify-content:space-between;gap:16px;margin-bottom:8px/)
  assert.match(bundleSource, /dsh-ssh-workbench-target-rule\{border-top:\.5px solid var\(--dsw-alias-border-l2\);margin-bottom:10px\}/)
  assert.match(bundleSource, /dsh-ssh-workbench-target-details\{display:grid;grid-template-columns:minmax\(76px,auto\) minmax\(0,1fr\);gap:6px 16px/)
  // Read-only projection of the execution ledger: no active target, no switch.
  assert.doesNotMatch(bundleSource, /post\('\/target'/)
  assert.doesNotMatch(bundleSource, /Historical stats/)
  assert.doesNotMatch(bundleSource, /target-row-check/)
  assert.doesNotMatch(bundleSource, /target-badge/)
  const dockStart = bundleSource.indexOf('function TargetDock')
  const dockEnd = bundleSource.indexOf('Insert one native reference chip', dockStart)
  assert.ok(dockStart >= 0 && dockEnd > dockStart)
  const dockSource = bundleSource.slice(dockStart, dockEnd)
  assert.match(dockSource, /const rows = statsServers\.filter/)
  assert.match(dockSource, /runningNames\.length === 0/)
  assert.match(dockSource, /setInterval\(load, 1500\)/)
  assert.match(dockSource, /target\.runningLabel/)
  assert.doesNotMatch(dockSource, /api\('\/servers'/)
})

test('the file preview renders tables, raster and svg, and admits truncation', () => {
  // CSV/TSV are parsed into a header row plus bounded body instead of raw text.
  assert.match(bundleSource, /const FILES_TABLE_TYPES = \{ csv: ',', tsv: '\\t' \}/)
  assert.match(bundleSource, /function parseDelimitedTable\(source, separator\)/)
  assert.match(bundleSource, /if \(char === '"' && cell === ''\) \{ quoted = true/)
  assert.match(bundleSource, /function buildDelimitedTable\(source, separator\)/)
  assert.match(bundleSource, /data-sdh-table-preview/)
  assert.match(bundleSource, /'files\.tableMode'/)
  assert.match(bundleSource, /'files\.tableRows'/)
  assert.match(bundleSource, /'files\.tableTruncatedRows'/)
  assert.match(bundleSource, /'files\.tableTruncatedColumns'/)
  assert.match(bundleSource, /'files\.tableTruncatedBoth'/)
  // SVG is an image type but keeps its source available, so both views exist.
  assert.match(bundleSource, /ico: 'image\/x-icon', svg: 'image\/svg\+xml'/)
  assert.match(bundleSource, /function decodeBase64Text\(base64\)/)
  assert.match(bundleSource, /'files\.imageMode'/)
  assert.match(bundleSource, /const showImage = Boolean\(imageUrl\) && !\(isTextImage && imageSource\)/)
  // A truncated read no longer passes silently: header badge, footer hint and
  // an honest "first N lines" counter.
  assert.match(bundleSource, /'files\.truncated'/)
  assert.match(bundleSource, /'files\.viewerTruncated'/)
  assert.match(bundleSource, /'files\.linesPartial'/)
  assert.match(bundleSource, /const byteTruncated = meta && meta\.truncated === true/)
  // A clipped image payload cannot be decoded, so it says so instead of
  // rendering a broken picture, and clipped tables count "first N rows".
  assert.match(bundleSource, /'files\.viewerImageTruncated'/)
  assert.match(bundleSource, /const imageTruncated = showImage && byteTruncated/)
  assert.match(bundleSource, /'files\.tableRowsPartial'/)
})

test('the hierarchy page scopes local file requests to the session workspace', () => {
  // Windows workspaces can sit outside the local-pane root, so every local
  // file request from the hierarchy page carries the session id.
  assert.match(bundleSource, /const localSession = localMode && typeof props\.sessionId === 'string' && props\.sessionId \? props\.sessionId : undefined/)
  assert.match(bundleSource, /const filesPost = \(path, payload, options\) => post\(path, localSession && !Object\.hasOwn\(payload \?\? \{\}, 'session'\) \? \{ session: localSession, \.\.\.payload \} : payload, options\)/)
  assert.match(bundleSource, /filesPost\('\/sftp\/list'/)
  assert.match(bundleSource, /filesPost\('\/sftp\/open-read'/)
  // The full workspace path is shown, with the Windows separator between
  // breadcrumb segments.
  assert.match(bundleSource, /rootLabel: cwd/)
  assert.match(bundleSource, /pathSeparatorFor\(navRoot\)/)
  // Root containment is segment-aware and separator-agnostic, so `/a/bc` is
  // never treated as living inside `/a/b`.
  assert.match(bundleSource, /const withinRoot = \(value\) => isWithinFilePath\(value, navRoot\)/)
  assert.match(bundleSource, /function isWithinFilePath\(value, root\)/)
  assert.match(bundleSource, /function relativeToRoot\(value, root\)/)
  // The hierarchy page already shows the full workspace path with breadcrumbs,
  // so it has no directory picker: the session root is the only root.
  assert.doesNotMatch(bundleSource, /uiWorkspaceService/)
  assert.doesNotMatch(bundleSource, /pickDirectory/)
  assert.doesNotMatch(bundleSource, /files\.pickDirectory/)
})

test('destructive file dialogs use the DSH Button primitive', () => {
  const start = bundleSource.indexOf('const deleteCard = deleteTarget')
  const end = bundleSource.indexOf('const newFolderModal = dialog', start)
  assert.ok(start >= 0 && end > start)
  const deleteCard = bundleSource.slice(start, end)
  // The shell's own Modal supplies the footer row; each action is the official
  // Button primitive (outline) instead of a locally styled <button>.
  assert.match(deleteCard, /h\(UiButton, \{/)
  assert.match(deleteCard, /variant: 'outline'/)
  assert.match(deleteCard, /autoFocus: true/)
  assert.match(deleteCard, /color: 'var\(--dsw-alias-state-error-primary\)'/)
  assert.doesNotMatch(deleteCard, /dsh-ssh-workbench-button-ghost/)
  assert.doesNotMatch(deleteCard, /dsh-ssh-workbench-button-danger/)
})

test('the file row mentions its path into the conversation composer', () => {
  const start = bundleSource.indexOf('const renderRowMenu = (entry) => {')
  const end = bundleSource.indexOf('= createFileEntries(', start)
  assert.ok(start >= 0 && end > start)
  const rowMenu = bundleSource.slice(start, end)
  // The mention button sits inside the shared row-actions span, before the
  // ellipsis, so hover reveal and keyboard order both stay left-to-right.
  assert.match(rowMenu, /className: 'dsh-ssh-workbench-row-mention'/)
  assert.match(rowMenu, /iconAt\(\)/)
  assert.match(rowMenu, /mentionEntry\(entry\)/)
  assert.ok(
    rowMenu.indexOf('mentionButton') < rowMenu.indexOf('moreButton'),
    'the mention button must come before the ellipsis',
  )
  assert.match(rowMenu, /className: 'dsh-ssh-workbench-row-actions' \}, mentionButton, moreButton\)/)
  assert.match(rowMenu, /className: 'dsh-ssh-workbench-row-actions' \}, mentionButton, official\)/)
  assert.doesNotMatch(rowMenu, /return null/)

  // The insertion reuses the session-scoped reference event and falls back to
  // plain mention text, exactly like the sidebar Reference action.
  const mentionStart = bundleSource.indexOf('const mentionEntry = (entry) => {')
  const mentionEnd = bundleSource.indexOf('const handleRowAction', mentionStart)
  assert.ok(mentionStart >= 0 && mentionEnd > mentionStart)
  const mention = bundleSource.slice(mentionStart, mentionEnd)
  assert.match(mention, /insertComposerReference\(sessionId, fileReference\(mention, entry\.name, isDir, remoteServer\)\)/)
  assert.match(mention, /bridge\.actions\.insertText/)
  assert.match(mention, /t\('files\.mentionFailed'\)/)
  // Remote rows must carry their target: the reference is server-qualified and
  // a remote row without a chosen resource refuses instead of inserting a bare
  // path the model would have to hunt for.
  assert.match(mention, /const remoteServer = !localMode && server && server !== LOCAL_REF/)
  assert.match(mention, /fileMentionText\(entry\.path, isDir, remoteServer\)/)
  assert.match(mention, /t\('files\.mentionNoServer'\)/)
  assert.match(bundleSource, /\$\{remoteName\}:\$\{path\}/)
  assert.match(bundleSource, /label: remoteName \? `\$\{remoteName\}:\$\{label\}` : label/)
  // Confirmations go through the shell Toast so the file list never reflows.
  assert.match(bundleSource, /const flashToast = \(text\) => \{\n\s*if \(Toast == null\) \{ flashNotice\(text\); return \}/)
  assert.match(mention, /flashToast\(label\)/)
  assert.doesNotMatch(mention, /flashNotice\(label\)/)
  assert.match(bundleSource, /const filesToastNode = toast && Toast/)
  assert.match(bundleSource, /notice && Toast == null \? h\('div'/)

  // Reference objects mirror the official file-reference contract: the chip
  // label is the entry name, the clipboard payload is the @ path.
  assert.match(bundleSource, /function fileReference\(mention, label, isDir, server\)/)
  assert.match(bundleSource, /appearance: isDir \? 'folder' : 'file'/)
  assert.match(bundleSource, /clipboardText: mention/)
  assert.match(bundleSource, /function fileMentionText\(value, isDir, server\)/)
  assert.match(bundleSource, /return isDir && !remoteName \? `@"\$\{target}` : `@"\$\{target\}"`/)
})

test('the row action buttons share one geometry and the official factory size', () => {
  // Both buttons are 24px boxes: @ is drawn by the plugin, the ellipsis comes
  // from DSH's own contextMenu.button factory.
  assert.match(bundleSource, /\.dsh-ssh-workbench-row-more,\.dsh-ssh-workbench-row-mention\{box-sizing:border-box;width:24px;height:24px/)
  assert.match(bundleSource, /\.dsh-ssh-workbench-row-mention:hover\{/)
  // The factory renders a bare native button unless the caller picks a size,
  // so the row size must be requested explicitly.
  assert.match(bundleSource, /renderFactorySlot\('contextMenu\.button', \{[\s\S]{0,400}?size: 'row'/)
  assert.match(bundleSource, /'files\.mention': '引用到对话'/)
  assert.match(bundleSource, /'files\.mention': 'Reference in chat'/)
})

test('the file pane can switch between list and grid views', () => {
  // Persisted preference, defaulting to the list view.
  assert.match(bundleSource, /const \[viewMode, setViewMode\] = useState\(\(\) => \{/)
  assert.match(bundleSource, /getItem\('dsh-ssh-workbench\.files\.viewMode'\) === 'grid' \? 'grid' : 'list'/)
  assert.match(bundleSource, /setItem\('dsh-ssh-workbench\.files\.viewMode', next\)/)
  // A segmented control in the toolbar, pressed state per view.
  assert.match(bundleSource, /const viewSwitch = h\('div', \{/)
  assert.match(bundleSource, /'data-sdh-files-view-switch': ''/)
  assert.match(bundleSource, /'aria-pressed': viewMode === 'list', 'data-sdh-files-view': 'list'/)
  assert.match(bundleSource, /'aria-pressed': viewMode === 'grid', 'data-sdh-files-view': 'grid'/)
  // The switch sits right after the transfer-history tool in the header; the
  // history tool is absent on the local chrome, so the switch then follows the
  // search toggle directly.
  assert.match(
    bundleSource,
    /: tool\(t\('files\.history'\), iconHistory\(\), \(\) => setHistoryOpen\(\(value\) => !value\), !server\),\s*\n\s*viewSwitch,/,
  )
  // Rows and tiles share one trigger wiring and differ only in markup.
  assert.match(bundleSource, /const entryTriggerProps = \(entry\) => \{/)
  assert.match(bundleSource, /const renderListRow = \(entry\) => \{/)
  assert.match(bundleSource, /const renderGridTile = \(entry\) => \{/)
  assert.match(bundleSource, /className: 'dsh-ssh-workbench-files-grid', 'data-sdh-files-layout': 'grid'/)
  // The container marker is distinct from the per-button view marker.
  assert.match(bundleSource, /'data-sdh-files-layout': 'list'/)
  assert.match(bundleSource, /className: 'dsh-ssh-workbench-files-tile'/)
  assert.match(bundleSource, /isDir\s*\n\s*\? nativeFolderIcon\(false, 30\)/)
  // Grid tiles keep the hover-only @/… actions.
  assert.match(bundleSource, /\.dsh-ssh-workbench-files-tile:hover \.dsh-ssh-workbench-row-actions/)
  assert.match(bundleSource, /'files\.viewGrid': '网格视图'/)
  assert.match(bundleSource, /'files\.viewGrid': 'Grid view'/)
  assert.match(bundleSource, /'files\.viewList': '列表视图'/)
  assert.match(bundleSource, /'files\.viewList': 'List view'/)
})

test('grid tiles lazily load real image thumbnails', () => {
  // Budget and pool: 2 MiB per image, three reads in flight at most.
  assert.match(bundleSource, /const FILES_THUMB_MAX_BYTES = 2 \* 1024 \* 1024/)
  assert.match(bundleSource, /const FILES_THUMB_CONCURRENCY = 3/)
  // Only recognized image extensions ask for bytes.
  assert.match(bundleSource, /const isImage = !isDir && Boolean\(FILES_IMAGE_TYPES\[filesExtension\(entry\.name\)\]\)/)
  // Reads reuse the same /sftp/read channel as the preview, base64 payload.
  assert.match(bundleSource, /filesPost\('\/sftp\/read', \{ ref: server, path: entry\.path, base64: true, maxBytes: FILES_THUMB_MAX_BYTES \}\)/)
  // Truncated or unreadable results fall back to the icon, never a partial decode.
  assert.match(bundleSource, /result\.truncated === true/)
  assert.match(bundleSource, /markThumb\(seq, entry\.path, \{ failed: true \}\)/)
  // Bytes become a blob URL that is revoked when the directory changes.
  assert.match(bundleSource, /URL\.createObjectURL\(new Blob\(\[bytes\], \{ type: mime \}\)\)/)
  assert.match(bundleSource, /URL\.revokeObjectURL/)
  assert.match(bundleSource, /thumbSeqRef\.current \+= 1/)
  // Oversize files skip the download entirely using the listing's size.
  assert.match(bundleSource, /Number\.isFinite\(entry\.size\) && entry\.size > FILES_THUMB_MAX_BYTES/)
  // Lazy loading: placeholders are observed, not eagerly fetched.
  assert.match(bundleSource, /new IntersectionObserver\(/)
  assert.match(bundleSource, /data-sdh-thumb-path/)
  assert.match(bundleSource, /const observeThumb = \(node\) => \{/)
  // Loaded thumbnails render as cover-fit images inside a taller icon well.
  assert.match(bundleSource, /h\('img', \{ className: 'dsh-ssh-workbench-files-tile-thumb', src: thumb\.url, alt: '', draggable: false \}\)/)
  assert.match(bundleSource, /\.dsh-ssh-workbench-files-tile-icon>img\.dsh-ssh-workbench-files-tile-thumb\{width:100%;height:56px;object-fit:cover;border-radius:var\(--dsw-radius-sm\);background:var\(--dsw-alias-bg-module-platform\)\}/)
  // The list view never mounts placeholders, so it never schedules reads.
  const listRow = bundleSource.match(/const renderListRow = \(entry\) => \{[\s\S]*?(?=const renderGridTile)/)
  assert.ok(listRow, 'renderListRow snippet found')
  assert.doesNotMatch(listRow[0], /data-sdh-thumb-path|tile-thumb/)
})

test('large downloads stream through a save handle instead of buffering in memory', () => {
  assert.match(bundleSource, /const downloadFileStreamed = async \(entry, handle, destinationName\) =>/)
  assert.match(bundleSource, /window\.showSaveFilePicker\(\{ suggestedName: entry\.name \}\)/)
  assert.match(bundleSource, /handle\.createWritable\(\)/)
  assert.match(bundleSource, /writable\.write\(\{ type: 'write', position: offset, data: chunk \}\)/)
  assert.match(bundleSource, /await writable\.close\(\)/)
  assert.match(bundleSource, /await writable\.abort\(\)/)
  assert.match(bundleSource, /filesPost\('\/sftp\/read-chunk', \{ session, offset, length \}, \{ signal: controller\.signal \}\)/)
  assert.match(bundleSource, /Number\.isFinite\(entry\.size\) && entry\.size <= FILES_DOWNLOAD_LIMIT/)
  assert.doesNotMatch(bundleSource, /files\.downloadTooLarge/)
  assert.match(bundleSource, /files\.downloadStreamUnsupported/)
  // The buffered path remains only for files inside the memory budget.
  assert.match(bundleSource, /saveBytesAsFile\(data, entry\.name, 'application\/octet-stream'\)/)
})

test('copy, upload and resume only publish verified stages and never remove the destination on error', () => {
  const flow = bundleSource.slice(bundleSource.indexOf('const uploadFiles = async'), bundleSource.indexOf('const submitRename = async'))
  assert.ok(flow.includes("stageRequest('create', { targetPath, size, copy: true })"))
  assert.ok(flow.includes("stageRequest('commit', { stage, copy: true })"))
  assert.equal(flow.match(/await commitStage\(stage, controller\)/g)?.length, 2)
  assert.ok(flow.includes('await verifyPrefix(stage, file, startOffset, controller.signal)'))
  assert.ok(flow.includes("stageRequest('resume', { stage, offset: startOffset })"))
  assert.doesNotMatch(flow, /filesPost\('\/sftp\/(rename|remove|open-write)'/)
})

test('rename collisions ask before overwriting, and api errors carry codes', () => {
  // api() surfaces the route's structured error fields.
  assert.match(bundleSource, /if \(body\.code\) error\.code = body\.code/)
  assert.match(bundleSource, /function codeOf\(error\)/)
  // A rename onto an existing file stops for confirmation instead of
  // relying on server-specific rename semantics.
  const start = bundleSource.indexOf('const submitRename = async () => {')
  const end = bundleSource.indexOf('const removeRecursive = async', start)
  assert.ok(start >= 0 && end > start)
  const renameFlow = bundleSource.slice(start, end)
  assert.match(renameFlow, /codeOf\(cause\) === 'TARGET_EXISTS' && cause\.targetType !== 'dir'/)
  assert.match(renameFlow, /setRenameOverwrite\(\{ entry, targetPath \}\)/)
  assert.match(renameFlow, /targetPath: pending\.targetPath, overwrite: true/)
  // The confirmation modal reuses the conflict-overwrite button copy.
  assert.match(bundleSource, /name: 'files-rename-overwrite'/)
  assert.match(bundleSource, /onClick: submitRenameOverwrite/)
  assert.match(bundleSource, /'files\.overwritePrompt':/)
})

test('the terminal button opens a workbench bottom row in the conversation column', () => {
  // The resource card terminal button opens a shell-bottom mount that portals
  // the panel into a bottom row inside the center column, below the
  // conversation and beside the full-height right sidebar.
  assert.match(bundleSource, /openWorkbenchDock\(server\.name\)/)
  assert.match(bundleSource, /function openWorkbenchDock\(serverName\)/)
  assert.match(bundleSource, /slots\.inject\('shell\.bottom'/)
  assert.match(bundleSource, /name: 'shell\.bottom', id: 'dsh-ssh-workbench-bottom'/)
  assert.match(bundleSource, /function WorkbenchBottomHost\(props\)/)
  assert.match(bundleSource, /data-sdh-workbench-bottom-row/)
  assert.match(bundleSource, /main\.closest\('\[class\*="centerCol"\]'\)/)
  assert.match(bundleSource, /createPortal\(panel, host\)/)
  assert.match(bundleSource, /data-sdh-workbench-dock-split/)
  assert.match(bundleSource, /dsh-ssh-workbench\.dockHeight/)
  assert.match(bundleSource, /function WorkbenchDockPanel\(props\)/)
  // Height drag writes the DOM once per animation frame and commits React
  // state only on mouseup instead of re-rendering every terminal per pixel.
  assert.match(bundleSource, /const dockRef = useRef\(null\)/)
  assert.match(bundleSource, /dock\.style\.height = `\$\{latest\}px`/)
  assert.match(bundleSource, /setHeight\(latest\)/)
  assert.doesNotMatch(bundleSource, /setHeight\(next\)/)
  // The terminal fits locally each frame but tells the remote PTY once after
  // the drag settles, deduplicating unchanged cols/rows.
  assert.match(bundleSource, /let lastSentCols = -1/)
  assert.match(bundleSource, /resizeTimer = setTimeout\(\(\) => \{/)
  assert.match(bundleSource, /if \(term\.cols === lastSentCols && term\.rows === lastSentRows\) return/)
  assert.match(bundleSource, /onClose: closeWorkbenchDock/)
  assert.match(bundleSource, /dsh-ssh-workbench-wb-dock-close/)
  assert.match(bundleSource, /workbench\.filesNeedTab/)
  assert.doesNotMatch(bundleSource, /workbench\.dockTitle/)
  assert.match(bundleSource, /activeConversationSessionId\(\) \|\| ''/)
  assert.match(bundleSource, /misses >= 2/)
  assert.doesNotMatch(bundleSource, /conversation\.input\.dock/)
  assert.doesNotMatch(bundleSource, /kind: 'sdh-workbench'/)
  // Server cards: @ icon replaces the text Reference button, plus a terminal.
  assert.match(bundleSource, /onClick: \(\) => quote\(server\)/)
  assert.match(bundleSource, /\}, iconAt\(\)\)/)
  assert.match(bundleSource, /iconTerminal\(\)/)
  assert.match(bundleSource, /'panel\.terminal'/)
  assert.match(bundleSource, /'workbench\.closeDock'/)
  // WorkbenchPage consumes the request without duplicating an open tab.
  const start = bundleSource.indexOf('const openTab = async')
  const end = bundleSource.indexOf('const closeTab = async', start)
  assert.ok(start >= 0 && end > start)
  const page = bundleSource.slice(start, end)
  assert.match(page, /props\.openRequest/)
  assert.match(page, /openTab\('remote', \{ name: serverName \}\)/)
  assert.match(page, /handledOpenSeqRef/)
})

test('v2 workbench surfaces: task handoff, direct file entry, explicit credential reveal and log privacy', () => {
  assert.match(bundleSource, /\['servers', 'activity', 'settings'\]/)
  assert.match(bundleSource, /function TaskHistoryPanel\(\{ t, close, embedded \}\)/)
  assert.match(bundleSource, /await api\('\/tasks'\)/)
  assert.ok(bundleSource.includes("post('/tasks/check', taskId ? { taskId } : {})"))
  assert.match(bundleSource, /workspaceNavigation\.openSession\(row\.sessionId\)/)
  assert.match(bundleSource, /data-sdh-task-status/)
  assert.match(bundleSource, /status === 'failed' && row\.available/)
  assert.match(bundleSource, /retryOf: retry\.taskId/)
  assert.match(bundleSource, /h\(TaskHistoryPanel, \{ t, close: props\.close, embedded: true \}\)/)
  assert.match(bundleSource, /'data-sdh-task-view': embedded \? 'embedded' : 'standalone'/)
  assert.doesNotMatch(bundleSource, /\['servers', 'tasks', 'activity', 'settings'\]/)
  // Direct file entry from the resource card; no terminal tab has to exist.
  assert.match(bundleSource, /data-sdh-browse-files/)
  assert.match(bundleSource, /function ResourceFiles\(/)
  assert.match(bundleSource, /controlledServer: resource\.id/)
  assert.match(bundleSource, /t\('panel\.retry'\)/)
  // Editing never fetches a saved password until the user explicitly asks.
  const editStart = bundleSource.indexOf('const openEdit = (server) =>')
  const editEnd = bundleSource.indexOf('const revealSavedPassword = async', editStart)
  assert.ok(editStart >= 0 && editEnd > editStart)
  const editFlow = bundleSource.slice(editStart, editEnd)
  assert.doesNotMatch(editFlow, /credential\/reveal/)
  assert.match(bundleSource, /revealedPassword === null \? 'settings\.passwordView' : 'settings\.passwordHide'/)
  assert.match(bundleSource, /passwordRequestSeq\.current !== requestSeq/)
  // Details are recorded locally by default; metadata-only is an explicit privacy opt-out.
  assert.match(bundleSource, /'workbench\.logTitle': '不记录执行明细'/)
  assert.match(bundleSource, /onToggle: \(\) => commit\(\{ logMetadataOnly: !logMetadataOnly \}\)/)
  assert.match(bundleSource, /setLogMetadataOnly\(prefsBody\?\.prefs\?\.logMetadataOnly === true\)/)
  assert.match(bundleSource, /const changeDetails = \(existing, size, resource = server\) =>/)
})

test('editing an existing resource expands below its own card, while adding stays at the top', () => {
  assert.match(bundleSource, /'data-sdh-form-mode': editing \? 'edit-inline' : 'add'/)
  assert.match(bundleSource, /const editingRow = formOpen && editing/)
  assert.match(bundleSource, /const rowNodesWithInline = filteredServers\.map/)
  assert.match(bundleSource, /data-sdh-inline-edit-row/)
  assert.match(bundleSource, /const formTreeAtTop = editing && formOpen && !editingInlineVisible \? formTree : \(editing \? null : formTree\)/)
  assert.match(bundleSource, /editing && formOpen \? null : h\(UiButton, \{ variant: 'primary', onClick: toggleForm \}/)
  assert.match(bundleSource, /return h\('div', \{ key: `inline-edit:\$\{server\.id\}`, 'data-sdh-inline-edit-row': server\.id, style: \{ display: 'flex', flexDirection: 'column' \} \}, formTree\)/)
  // Both the settings inventory and the sidebar inventory use the inline list.
  assert.equal((bundleSource.match(/rowNodesWithInline\)/g) ?? []).length, 2)
})

test('resource form uses balanced rows, inline credentials and closes through explicit actions', () => {
  assert.match(bundleSource, /const formRowStyle = \(columns\) => isSettings/)
  assert.ok(bundleSource.includes("formRowStyle('minmax(0, 1fr) minmax(0, 1fr)')"))
  assert.ok(bundleSource.includes("formRowStyle('minmax(88px, 0.32fr) minmax(0, 1fr) minmax(0, 1fr)')"))
  assert.ok(bundleSource.includes("formRowStyle('minmax(150px, 0.42fr) minmax(0, 1.58fr)')"))
  assert.ok(bundleSource.includes("formRowStyle('minmax(0, 1fr) minmax(140px, 0.42fr)')"))
  assert.match(bundleSource, /const credentialControl = form\.authType === 'password'/)
  assert.match(bundleSource, /fieldLabel\(form\.authType === 'password' \? 'panel\.password' : 'panel\.keyPath'\), credentialControl/)
  assert.match(bundleSource, /autoFocus: extra\.autoFocus === true/)
  assert.match(bundleSource, /autoFocus: true/)
  assert.match(bundleSource, /event\.key !== 'Escape' \|\| saving/)
  assert.match(bundleSource, /setQuery\(''\)/)
  assert.match(bundleSource, /h\(UiButton, \{ variant: 'outline', disabled: saving, onClick: closeForm \}/)
  assert.match(bundleSource, /justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop/)
  assert.match(bundleSource, /disabled: busy !== '' \|\| formOpen \|\| index <= 0/)
  assert.match(bundleSource, /disabled: busy !== '' \|\| formOpen, onClick: \(\) => openEdit\(server\)/)
})

test('the shared workbench can collapse and restore its file pane from the toolbar', () => {
  assert.match(bundleSource, /WORKBENCH_FILES_COLLAPSED_KEY = 'dsh-ssh-workbench\.workbench\.filesCollapsed'/)
  assert.match(bundleSource, /const \[filesCollapsed, setFilesCollapsed\] = useState/)
  assert.match(bundleSource, /localStorage\.setItem\(WORKBENCH_FILES_COLLAPSED_KEY, next \? '1' : '0'\)/)
  assert.match(bundleSource, /'workbench\.hideFiles': '收起文件面板'/)
  assert.match(bundleSource, /'workbench\.showFiles': '展开文件面板'/)
  assert.match(bundleSource, /'data-sdh-workbench-files-toggle': filesCollapsed \? 'collapsed' : 'expanded'/)
  assert.match(bundleSource, /'aria-expanded': filesCollapsed \? 'false' : 'true'/)
  assert.match(bundleSource, /width: filesCollapsed \? '100%' : `\$\{ratio \* 100\}%`/)
  assert.match(bundleSource, /filesCollapsed \? null : h\('div', \{\s+role: 'separator'/)
  // Keep the file browser mounted while hidden so its directory/preview state
  // survives a collapse/expand cycle.
  assert.match(bundleSource, /display: filesCollapsed \? 'none' : 'flex'/)
  assert.match(bundleSource, /'data-sdh-workbench-files-pane': filesCollapsed \? 'collapsed' : 'expanded'/)
  // Main page and conversation dock both mount the same WorkbenchPage.
  assert.equal((bundleSource.match(/h\(WorkbenchPage, \{/g) ?? []).length, 2)
  // Use DSH's own sidebar glyph mirrored for the right-hand file pane.
  assert.match(bundleSource, /primitives\.IconPanelLeftOutlineRegular/)
  assert.match(bundleSource, /transform: 'scaleX\(-1\)' \} \}, h\(DshPanelLeftIcon, \{ size: 16 \}\)\)/)
})

test('docked workbench pauses terminal fitting and expensive hit-testing while dragging', () => {
  assert.match(bundleSource, /const \[resizing, setResizing\] = useState\(false\)/)
  assert.match(bundleSource, /setResizing\(true\)/)
  assert.match(bundleSource, /setResizing\(false\)/)
  assert.match(bundleSource, /'data-sdh-workbench-resizing': resizing \? 'true' : undefined/)
  assert.match(bundleSource, /contain: 'layout paint'/) // isolate the dock layout during height changes
  assert.match(bundleSource, /pointerEvents: resizing \? 'none' : undefined/)
  assert.match(bundleSource, /suspendResize: resizing/)
  assert.match(bundleSource, /suspendResize: props\.suspendResize === true/)
  assert.match(bundleSource, /suspendResizeRef\.current\) return/)
  assert.match(bundleSource, /if \(!suspendResizeRef\.current\) resizeRef\.current\?\.\(\)/)
  assert.match(bundleSource, /window\.addEventListener\('blur', up\)/) // never leave fitting suspended
})
