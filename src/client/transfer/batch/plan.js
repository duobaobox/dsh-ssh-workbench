import { FILES_DOWNLOAD_LIMIT } from '../chunks.js'

const MAX_ITEMS = 2000
const MAX_DEPTH = 32

function safeName(name) {
  if (typeof name !== 'string' || !name || name.length > 255 || /[\x00-\x1f\\/:*?"<>|]|[. ]$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) throw new Error(`Unsafe file name: ${name}`)
  return name
}

function absolute(path) {
  if (typeof path !== 'string' || path.length > 4096 || !/^(?:[a-z]:[\\/]|\/|\\\\)/i.test(path) ||
      /[\x00-\x1f]/.test(path) || path.split(/[\\/]/).some(part => part === '..' || part === '.')) throw new Error('Invalid absolute path')
  return path
}

function join(base, relative) {
  const sep = base.includes('\\') && !base.includes('/') ? '\\' : '/'
  return absolute(base.replace(/[\\/]+$/, '') + sep + relative.split('/').join(sep))
}

const key = value => value.replace(/[\\/]+/g, '/').normalize('NFC').toLowerCase()

// Discover the complete bounded tree before any mutation. Never trust a
// listing to choose the path: a child must be exactly one safe segment.
export async function planBatch({ action, entries, files, destination }, post, check) {
  const upload = action === 'upload'
  const download = action === 'download'
  const writing = !download && action !== 'delete'
  if (writing) absolute(destination)
  const selection = upload ? files : entries
  if (!selection?.length || selection.length > MAX_ITEMS) throw new Error('Select 1–2000 items')
  const nodes = new Map()
  let totalBytes = 0
  function add(relative, parent, type, source, error) {
    if (nodes.size >= MAX_ITEMS || relative.split('/').length > MAX_DEPTH || relative.length > 4096) throw new Error('Batch exceeds 2000 items or 32 levels')
    if (nodes.has(key(relative))) throw new Error(`Duplicate path: ${relative}`)
    const dir = type === 'dir'
    const size = !error && !dir && (upload || download || action === 'copy') ? source.size : 0
    totalBytes += size
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(totalBytes)) throw new Error('Invalid batch size')
    if (download && totalBytes > FILES_DOWNLOAD_LIMIT) throw new Error('ZIP download exceeds 256 MiB')
    const targetPath = writing ? join(destination, relative) : undefined
    const node = { relative, parent, dir, size, error, targetPath, bytes: 0,
      path: upload ? relative : source.path, file: upload && !dir ? source : undefined }
    nodes.set(key(relative), node)
    return node
  }
  async function visit(entry, parent) {
    check()
    const name = safeName(entry.name)
    const relative = parent ? `${parent.relative}/${name}` : name
    const path = parent ? join(parent.path, name) : absolute(entry.path)
    if (path.split(/[\\/]/).pop() !== name || (entry.path && entry.path !== path)) throw new Error(`Unexpected entry path: ${path}`)
    if (writing && (key(destination) + '/').startsWith(key(path) + '/')) throw new Error('Cannot transfer into the source tree')
    const unsafe = !['file', 'dir'].includes(entry.type)
    const node = add(relative, parent, entry.type, { ...entry, path }, unsafe ? 'Links and special files are not supported' : undefined)
    if (!node.dir) return
    let children
    try {
      children = await post('list', { path, refresh: true })
    } catch (error) {
      node.error = String(error.message ?? error)
      return
    }
    if (!Array.isArray(children) || children.length + nodes.size > MAX_ITEMS) throw new Error('Invalid listing or more than 2000 items')
    for (const child of children) await visit(child, node)
  }
  for (const item of selection) {
    check()
    if (!upload) {
      await visit(item, null)
      continue
    }
    const parts = (item.webkitRelativePath || item.name).split('/').map(safeName)
    if (parts.pop() !== item.name) throw new Error('Unexpected upload name')
    let parent = null
    for (const part of parts) {
      const relative = parent ? `${parent.relative}/${part}` : part
      parent = nodes.get(key(relative)) ?? add(relative, parent, 'dir')
      if (!parent.dir || parent.relative !== relative) throw new Error(`Duplicate path: ${relative}`)
    }
    add(parent ? `${parent.relative}/${item.name}` : item.name, parent, 'file', item)
  }
  return { nodes: [...nodes.values()], totalBytes }
}
