// Keep this module independent of React and the host filesystem. Stored paths
// are untrusted; validate on read and again before passing one to navigate.
const limits = { favorites: 32, recent: 20 }

function placeKey(path) {
  if (typeof path !== 'string' || !path || path.length > 4096 || path !== path.trim() || /[\x00-\x1f\x7f]/.test(path)) return null
  const text = path.replaceAll('\\', '/')
  const unc = text.startsWith('//')
  const drive = /^[a-z]:\//i.test(text)
  if (!drive && !path.startsWith('/') && !unc) return null
  const parts = text.split('/').filter(Boolean)
  if (parts.some(part => part === '.' || part === '..')) return null
  if ((drive || unc) && parts.some(part => /[. ]$/.test(part))) return null
  if (unc && (parts.length < 2 || parts[0] === '?')) return null
  if (!drive && !unc && path.includes('\\')) return null
  const key = (unc ? '//' : drive ? '' : '/') + parts.join('/')
  return unc || drive ? key.toLowerCase() : key
}

function placeScope({ localMode, navRoot, resourceId }) {
  const root = localMode ? placeKey(navRoot) : null
  const id = localMode ? root : resourceId
  if (typeof id !== 'string' || !id.trim()) return null
  const key = `dsh-ssh-workbench.files.places.v1.${localMode ? 'local' : 'remote'}:${id}`
  return { key, root }
}

function validPlace(scope, path) {
  const key = placeKey(path)
  if (!scope || !key) return false
  const root = scope.root
  if (root === '/') return key.startsWith('/') && !key.startsWith('//')
  return !root || key === root || key.startsWith(root + '/')
}

function clean(scope, data) {
  const result = { favorites: [], recent: [] }
  for (const list of Object.keys(result)) {
    if (!Array.isArray(data?.[list])) continue
    const seen = new Set()
    for (const path of data[list]) {
      if (!validPlace(scope, path)) continue
      const key = placeKey(path)
      if (seen.has(key)) continue
      seen.add(key)
      result[list].push(path)
      if (result[list].length === limits[list]) break
    }
  }
  return result
}

function createPlaceStore(storage = () => window.localStorage) {
  // Private browsing, denied storage or a full quota must not break listing.
  const volatile = new Map()
  function read(scope) {
    if (!scope) return clean(null)
    if (volatile.has(scope.key)) return clean(scope, volatile.get(scope.key))
    try { return clean(scope, JSON.parse(storage().getItem(scope.key))) }
    catch { return clean(scope) }
  }

  function update(scope, action, path) {
    const data = read(scope)
    if (!scope || (action !== 'clearRecent' && !validPlace(scope, path))) return data
    const other = item => placeKey(item) !== placeKey(path)
    switch (action) {
      case 'visit': data.recent = [path, ...data.recent.filter(other)]; break
      case 'favorite': data.favorites = [path, ...data.favorites.filter(other)]; break
      case 'unfavorite': data.favorites = data.favorites.filter(other); break
      case 'forget': data.recent = data.recent.filter(other); break
      case 'clearRecent': data.recent = []; break
      default: return data
    }
    const next = clean(scope, data)
    try {
      storage().setItem(scope.key, JSON.stringify(next))
      volatile.delete(scope.key)
    } catch { volatile.set(scope.key, next) }
    return next
  }
  function recordVisit(target, name, path) {
    if (!name || target.server !== name || target.dir !== path || !validPlace(target.scope, path)) return null
    update(target.scope, 'visit', path)
    return { key: target.scope.key, path }
  }
  return { read, update, recordVisit }
}

export { createPlaceStore, placeKey, placeScope, validPlace }
