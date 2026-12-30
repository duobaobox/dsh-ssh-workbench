import { icon } from '../ui/controls.js'
import { h, primitives } from '../platform.js'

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

export { iconFolderPlus, iconUpload, nativeFileIcon, nativeFolderIcon }
