import { h, primitives } from '../platform.js'
import { ServersTabArtwork } from '../inventory/guide.js'
import { icon } from './controls.js'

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

export { SshServerMenuIcon, iconArrowLeft, iconArrowUp16, iconAt, iconFolderOpen, iconGrid, iconHistory, iconHome, iconList, iconMore, iconRightUp, iconTerminal }
