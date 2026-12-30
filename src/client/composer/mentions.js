import { api } from '../api.js'
import { h } from '../platform.js'
import { services } from '../state/services.js'
import { SshServerMenuIcon } from '../ui/fileActions.js'
import { serverReference } from './bridge.js'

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

/** Locale lookup with a Chinese fallback for hosts/tests where the locale service is not bound. */
const tr = (key, fallback) => {
  const value = services.translate(key)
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
        section: services.translate('source.section'),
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

export { SshServerChip, refreshServerCache, sshServerRule, sshServerSource, tr }
