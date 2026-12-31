import { ensurePanelStyle } from '../ui/controls.js'
import { h, useEffect, useState } from '../platform.js'
import { api, messageOf, post } from '../api.js'
import { services } from '../state/services.js'
import { useAddressPrivacy } from '../state/addressPrivacy.js'

/** Plugin-manager bundle configuration: sidebar entry + remote write switch. */
function SidebarSettingsForm(props) {
  const t = props.t ?? ((key) => key)
  ensurePanelStyle()
  const [enabled, setEnabled] = useState(null)
  const [hideAddress, setHideAddress] = useAddressPrivacy()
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
        if (typeof services.systemFilesSync === 'function') services.systemFilesSync(hierarchyEffective === true)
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
      key: 'hideAddress', title: t('workbench.hideAddress'), hint: t('workbench.hideAddressHint'),
      checked: hideAddress, onToggle: () => {
        try { setHideAddress(!hideAddress); setError('') }
        catch (cause) { setError(t('workbench.sidebarSaveFailed', { msg: messageOf(cause) })) }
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
        if (typeof services.systemFilesSync === 'function') services.systemFilesSync(next)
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

export { SidebarSettingsForm }
