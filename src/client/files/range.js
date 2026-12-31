// Match panel.css: 24px action + 2 × 5px padding; tiles reserve room for
// a 56px thumbnail, two 16px lines, padding and borders, plus the 6px gap.
const OVERSCAN = 3

export function fileRange(count, grid, width, height, scrollTop) {
  const columns = grid ? Math.max(1, Math.floor((width - 18 + 6) / (108 + 6))) : 1
  const stride = grid ? 120 : 34
  const top = grid ? 10 : 8
  const rows = Math.ceil(count / columns)
  const page = Math.max(1, Math.floor(height / stride))
  // Clamp stale offsets when filtering or widening a scrolled directory.
  const offset = Math.max(0, Math.min(scrollTop - top, rows * stride - height))
  const first = Math.max(0, Math.floor(offset / stride) - OVERSCAN)
  const end = Math.min(rows, Math.ceil((offset + height) / stride) + OVERSCAN)
  return {
    columns, stride, top, page,
    start: first * columns, stop: Math.min(count, end * columns),
    paddingTop: top + first * stride,
    paddingBottom: (grid ? 14 : 8) + (rows - end) * stride,
  }
}

export function fileKeyIndex(key, index, count, { columns, page }) {
  switch (key) {
    case 'Home': return 0
    case 'End': return count - 1
    case 'ArrowUp': return Math.max(0, index - columns)
    case 'ArrowDown': return Math.min(count - 1, index + columns)
    case 'ArrowLeft': return Math.max(0, index - 1)
    case 'ArrowRight': return Math.min(count - 1, index + 1)
    case 'PageUp': return Math.max(0, index - page * columns)
    case 'PageDown': return Math.min(count - 1, index + page * columns)
    default: return null
  }
}
