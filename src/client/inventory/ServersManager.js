import { Modal, UiButton, ensurePanelStyle, icon, iconGear, iconMoveDown, iconMoveUp, iconPlug, iconPlus, iconSearch, iconTrust, panelUi, spinner } from '../ui/controls.js'
import { useServers } from './useServers.js'
import { CATEGORY_TAB_ALL, CATEGORY_TAB_NONE, React, categoryTabToken, h, primitives, useCallback, useEffect, useRef, useState } from '../platform.js'
import { api, messageOf, post } from '../api.js'
import { refreshServerCache } from '../composer/mentions.js'
import { services } from '../state/services.js'
import { activeConversationSessionId, insertComposerReference, serverReference } from '../composer/bridge.js'
import { iconAt, iconFolderOpen, iconTerminal } from '../ui/fileActions.js'
import { openWorkbenchDock } from '../state/dock.js'
import { renderResourceForm } from './ResourceForm.js'
import { createActivityRows } from '../activity/rows.js'
import { styles } from '../ui/styles.js'
import { TaskHistoryPanel } from '../tasks/TaskHistoryPanel.js'
import { SidebarSettingsForm } from '../settings/SidebarSettingsForm.js'
import { privateName, useAddressPrivacy } from '../state/addressPrivacy.js'
import { ResourceFiles, availableResource } from './ResourceFiles.js'

function ServersManager(props) {
  const t = props.t ?? ((key) => key)
  const isSettings = props.mode === 'settings'
  const [hideAddress] = useAddressPrivacy()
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
    const bridge = services.composerBridge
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

  const inputClass = 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact'
  const inputBase = { height: isSettings ? 32 : 28, minWidth: 0, width: '100%', boxSizing: 'border-box' }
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
  const renderServerCard = (server, address, test, isKnown, output, settingsMode, displayName) => h('div', {
    key: server.id,
    className: 'dsh-ssh-workbench-card-row',
    'data-sdh-server-card': displayName,
  },
    h('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 } },
      h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minWidth: 0 } },
        h('span', { title: displayName, style: { fontSize: settingsMode ? 14 : 13, lineHeight: '20px', fontWeight: 500, color: 'var(--dsw-alias-label-primary, inherit)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, shortServerName(displayName)),
        !hideAddress && hostnameOf(server)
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
      h('span', { style: { fontSize: 12, lineHeight: '18px', color: settingsMode ? 'var(--dsw-alias-label-secondary, inherit)' : 'var(--dsw-alias-label-tertiary, inherit)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, hideAddress ? platformText(server.dialect ?? server.platform) : subtitle(server, address)),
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
      ? (test.ok ? t('panel.testOk', { n: test.latencyMs ?? 0, platform: platformText(test.platform ?? server.dialect ?? server.platform) }) : t('panel.testFailed', { msg: hideAddress ? t('panel.privateError') : test.message || test.errorCode || 'failed' }))
      : t('panel.test')
    const displayName = hideAddress ? privateName(server, servers.indexOf(server), t('panel.privateResource')) : server.name
    return renderServerCard(server, address, test, isKnown, output, isSettings, displayName)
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
  const { formTree } = renderResourceForm({ isSettings, inputClass, inputBase, showPassword, t, form, setField, setShowPassword, hasSavedPassword, replacingPassword, readingPassword, saving, revealSavedPassword, revealedPassword, resetPassword, setReplacingPassword, setFormError, inputFor, formOpen, editing, closeForm, fieldLabel, groupNames, formError, saveForm })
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
  const { activityKindTabs, activityFilteredRows, activityRemaining, activityHasDetails, activityDayGroups, exportActivityCsv, activityRow } = createActivityRows({ t, activityRows, activityQuery, activityKind, activityVisible, showToast, activityExpanded, setActivityExpanded })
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

export { ServersManager }
