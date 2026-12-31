import { React, h, useRef, useState } from '../platform.js'
import { fileKeyIndex, fileRange } from './range.js'

// Keep intrinsic tile heights for small directories; window only large ones.
function FileViewport({ viewMode, visibleEntries, renderListRow, renderGridTile, upRow, upTile, thumbGridRef, loading, t }) {
  const grid = viewMode === 'grid'
  const up = grid ? upTile : upRow
  const prefix = up ? 1 : 0
  const count = loading ? 0 : visibleEntries.length + prefix
  const virtual = count > 100
  const listRef = useRef(null)
  const rootRef = grid ? thumbGridRef : listRef
  const pendingFocus = useRef(null)
  const [box, setBox] = useState({ width: 0, height: 0, scrollTop: 0 })
  const range = fileRange(count, grid, box.width, box.height, box.scrollTop)
  const start = virtual ? range.start : 0
  const stop = virtual ? range.stop : count
  const content = () => virtual ? rootRef.current.firstElementChild : rootRef.current

  React.useLayoutEffect(() => {
    const root = rootRef.current
    const measure = () => {
      const { clientWidth: width, clientHeight: height, scrollTop } = root
      setBox({ width, height, scrollTop })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [rootRef, count])

  React.useLayoutEffect(() => {
    if (pendingFocus.current === null) return
    const target = content().children[pendingFocus.current - start]
    pendingFocus.current = null
    target?.focus({ preventScroll: true })
  })

  const onKeyDown = (event) => {
    const root = event.currentTarget
    // Do not capture keys from the action buttons or portalled menus.
    if (!count || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.parentElement !== content()) return
    const items = content().children
    const index = start + Array.prototype.indexOf.call(items, event.target)
    const next = fileKeyIndex(event.key, index, count, range)
    if (next === null) return
    event.preventDefault()
    if (next >= start && next < stop) {
      const target = items[next - start]
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return
    }
    // A jump may require mounting the target before it can receive focus.
    pendingFocus.current = next
    root.scrollTop = range.top + Math.floor(next / range.columns) * range.stride
    setBox({ ...box, scrollTop: root.scrollTop })
  }

  const style = { flex: 1, minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable' }
  if (!grid) style.padding = '8px 0 8px 8px'
  const render = grid ? renderGridTile : renderListRow
  let children = []
  if (start === 0 && up) children.push(up)
  if (loading || !visibleEntries.length) {
    children.push(h('div', { className: 'dsh-ssh-workbench-empty', style: grid ? { gridColumn: '1 / -1' } : undefined }, t(loading ? 'files.loading' : 'files.empty')))
  } else {
    for (let i = Math.max(prefix, start); i < stop; i++) children.push(render(visibleEntries[i - prefix]))
  }
  // Padding on the flex item itself would force it taller than the panel.
  // Keep the scrollport fixed and put both spacers inside the scrollport.
  if (virtual) {
    style.display = 'block'
    style.overflowAnchor = 'none'
    style.padding = grid ? '0 10px 0 8px' : '0 0 0 8px'
    const windowStyle = {
      display: 'grid', gap: grid ? 6 : 0,
      gridTemplateColumns: `repeat(${range.columns}, minmax(0, 1fr))`,
      gridAutoRows: `${range.stride - (grid ? 6 : 0)}px`,
      paddingTop: range.paddingTop, paddingBottom: range.paddingBottom,
    }
    children = [h('div', { style: windowStyle }, ...children)]
  }
  return h('div', {
    ...(grid ? { className: 'dsh-ssh-workbench-files-grid', 'data-sdh-files-layout': 'grid' } : { 'data-sdh-files-layout': 'list' }),
    ref: rootRef, style, onKeyDown,
    onScroll: virtual ? (event) => {
      const { scrollTop } = event.currentTarget
      setBox((prev) => {
        const before = fileRange(count, grid, prev.width, prev.height, prev.scrollTop)
        const after = fileRange(count, grid, prev.width, prev.height, scrollTop)
        if (before.start === after.start && before.stop === after.stop) return prev
        return { ...prev, scrollTop }
      })
    } : undefined,
  }, ...children)
}

export { FileViewport }
