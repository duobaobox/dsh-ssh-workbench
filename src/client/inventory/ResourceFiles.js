import { isAbsoluteFilePath } from '../files/paths.js'
import { post } from '../api.js'
import { React, h, useEffect, useState } from '../platform.js'
import { panelUi } from '../ui/controls.js'
import { iconArrowLeft } from '../ui/fileActions.js'
import { RemoteFilesPanel } from '../files/RemoteFilesPanel.js'
import { RemoteFileViewer } from '../files/preview.js'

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

export { ResourceFiles, availableResource }
