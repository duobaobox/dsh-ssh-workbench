import { h } from '../platform.js'
import { nativeFileIcon, nativeFolderIcon } from './icons.js'
import { FILES_IMAGE_TYPES, filesExtension } from './paths.js'

function createFileEntries({ selection, showHidden, entries, navigate, openFile, getTriggerProps, menuTargetOf, renderRowMenu, thumbs, observeThumb }) {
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
    if (selection.picked) return {
      role: 'checkbox', tabIndex: 0, 'aria-checked': selection.picked.has(entry.path),
      onClick: () => selection.toggle(entry),
      onKeyDown: event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selection.toggle(entry) }
      },
    }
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
  const selectionMark = (entry, tile) => selection.picked ? h('span', { 'aria-hidden': true,
    style: { flexShrink: 0, ...(tile ? { position: 'absolute', left: 6, top: 6 } : {}) } }, selection.picked.has(entry.path) ? '☑' : '☐') : null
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
      selectionMark(entry, false),
      h('span', { style: { display: 'inline-flex', flexShrink: 0, color: isDir ? 'var(--dsw-alias-label-tertiary)' : undefined } }, isDir ? nativeFolderIcon(false) : nativeFileIcon(entry.name)),
      h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name),
      selection.picked ? null : renderRowMenu(entry),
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
      selectionMark(entry, true),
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
      selection.picked ? null : renderRowMenu(entry),
    )
  }
  return { visibleEntries, renderListRow, renderGridTile }
}

export { createFileEntries }
