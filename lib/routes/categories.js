import { categoryTab, defaultTabOrder, mergeCategoriesWithServers, normalizeCategoryName, normalizeTabOrder } from '../core/categories.js'
import { send } from './shared.js'

export function createCategoryRoutes({ categories, loadServers, saveServers }, logActivity) {
  const categoriesApi = categories ?? {
    load: () => ({ categories: [], tabs: defaultTabOrder([]) }),
    save: (layout) => layout,
  }
  /** Current category names plus the complete tab order (including all/none). */
  const categoryStateFor = (servers) => {
    const loaded = categoriesApi.load() ?? {}
    const stored = Array.isArray(loaded) ? loaded : loaded.categories
    const storedTabs = Array.isArray(loaded) ? defaultTabOrder(stored) : loaded.tabs
    const categories = mergeCategoriesWithServers(stored, servers)
    return { categories, tabs: normalizeTabOrder(storedTabs, categories) }
  }

  function handle({ method, rel, res, body }) {
    if (method === 'GET') return send(res, 200, { ok: true, ...categoryStateFor(loadServers()) })
    const servers = loadServers()
    const { categories: current, tabs: currentTabs } = categoryStateFor(servers)
    if (rel === '/categories/create') {
      const name = normalizeCategoryName(body.name)
      if (!name) return send(res, 400, { ok: false, error: 'category name is required' })
      if (current.some((entry) => entry.toLowerCase() === name.toLowerCase())) {
        return send(res, 409, { ok: false, error: `category "${name}" already exists`, code: 'CATEGORY_EXISTS' })
      }
      const tabs = currentTabs.slice()
      // Keep user categories together: append after the last existing
      // category, not after whichever fixed tab currently happens to be last.
      let lastCategoryIndex = -1
      tabs.forEach((token, index) => { if (token.startsWith('cat:')) lastCategoryIndex = index })
      tabs.splice(lastCategoryIndex + 1, 0, categoryTab(name))
      const saved = categoriesApi.save({ categories: [...current, name], tabs })
      return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs })
    }
    if (rel === '/categories/rename') {
      const from = normalizeCategoryName(body.from)
      const to = normalizeCategoryName(body.to)
      if (!from || !to) return send(res, 400, { ok: false, error: 'from and to are required' })
      if (!current.includes(from)) return send(res, 404, { ok: false, error: `unknown category "${from}"` })
      if (current.some((entry) => entry !== from && entry.toLowerCase() === to.toLowerCase())) {
        return send(res, 409, { ok: false, error: `category "${to}" already exists`, code: 'CATEGORY_EXISTS' })
      }
      if (to === from) return send(res, 200, { ok: true, categories: current, tabs: currentTabs, updated: 0 })
      const saved = categoriesApi.save({
        categories: current.map((entry) => (entry === from ? to : entry)),
        tabs: currentTabs.map((token) => (token === categoryTab(from) ? categoryTab(to) : token)),
      })
      const updated = servers.filter((server) => String(server.group ?? '').trim() === from).length
      if (updated > 0) saveServers(servers.map((server) => (
        String(server.group ?? '').trim() === from ? { ...server, group: to } : server
      )))
      logActivity({ kind: 'server-update', summary: `category "${from}" -> "${to}" (${updated})`, outcome: 'saved' })
      return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs, updated })
    }
    if (rel === '/categories/remove') {
      const name = normalizeCategoryName(body.name)
      if (!name) return send(res, 400, { ok: false, error: 'name is required' })
      if (!current.includes(name)) return send(res, 404, { ok: false, error: `unknown category "${name}"` })
      const saved = categoriesApi.save({
        categories: current.filter((entry) => entry !== name),
        tabs: currentTabs.filter((token) => token !== categoryTab(name)),
      })
      const affected = servers.filter((server) => String(server.group ?? '').trim() === name)
      if (affected.length > 0) {
        saveServers(servers.map((server) => (String(server.group ?? '').trim() === name ? { ...server, group: '' } : server)))
      }
      logActivity({ kind: 'server-update', summary: `category "${name}" removed (${affected.length} unassigned)`, outcome: 'saved' })
      return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs, unassigned: affected.length })
    }
    if (rel === '/categories/reorder') {
      const requested = Array.isArray(body.tabs) ? body.tabs.filter((token) => typeof token === 'string') : []
      if (requested.length !== currentTabs.length
        || new Set(requested).size !== requested.length
        || requested.some((token) => !currentTabs.includes(token))) {
        return send(res, 400, { ok: false, error: 'tabs must list every current tab once' })
      }
      const orderedCategories = requested
        .filter((token) => token.startsWith('cat:'))
        .map((token) => token.slice(4))
      const saved = categoriesApi.save({ categories: orderedCategories, tabs: requested })
      return send(res, 200, { ok: true, categories: saved.categories, tabs: saved.tabs })
    }
    return send(res, 404, { ok: false, error: 'not found' })
  }
  return { handle, categoryStateFor }
}
