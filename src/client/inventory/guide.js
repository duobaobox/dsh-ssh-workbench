import { h, primitives } from '../platform.js'
import { ensurePanelStyle } from '../ui/controls.js'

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

export { FilesTabArtwork, ServersTabArtwork, SshGuideEntry, WorkbenchTabArtwork }
