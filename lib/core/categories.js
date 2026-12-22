/**
 * Ordered, user-managed resource categories and the order of their tabs.
 *
 * Categories live apart from the server inventory so they can be created up
 * front, renamed and reordered independently. The same document also stores
 * the order of every tab, including the two fixed tabs "all" and "none", so
 * users can position those too. A resource points at a category by name via
 * its `group` field; routes keep those references in sync with renames and
 * removals. Older inventories with free-text groups are merged into the
 * effective category list for migration.
 */
import { categoriesPath, readTextFile, writePrivateFile } from './paths.js'

export const MAX_CATEGORY_NAME = 60
/** Fixed tab tokens; category tokens are `cat:<name>`. */
export const ALL_TAB = '@all'
export const NONE_TAB = '@none'

/** Token for one category tab. */
export function categoryTab(name) {
  return 'cat:' + name
}

/**
 * Default tab order: user categories first, then "all", then "none".
 * @param {string[]} categories normalized category names
 */
export function defaultTabOrder(categories) {
  return [...normalizeCategories(categories).map(categoryTab), ALL_TAB, NONE_TAB]
}

/** Trim and bound one category name; non-strings become empty. */
export function normalizeCategoryName(value) {
  return typeof value === 'string' ? value.trim().slice(0, MAX_CATEGORY_NAME) : ''
}

/** Trim, de-duplicate case-insensitively, and preserve the given order. */
export function normalizeCategories(value) {
  const list = Array.isArray(value) ? value : []
  const names = []
  const seen = new Set()
  for (const item of list) {
    const name = normalizeCategoryName(item)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    names.push(name)
  }
  return names
}

/**
 * Complete and de-duplicate a tab order against the current categories.
 * Unknown tokens are dropped; missing categories are inserted before the
 * first fixed tab (so new legacy groups still sit in the user-category block);
 * missing fixed tabs fall at the end (all, then none).
 */
export function normalizeTabOrder(tabs, categories) {
  const names = normalizeCategories(categories)
  const valid = new Set([ALL_TAB, NONE_TAB, ...names.map(categoryTab)])
  const order = []
  for (const token of Array.isArray(tabs) ? tabs : []) {
    if (typeof token !== 'string' || !valid.has(token) || order.includes(token)) continue
    order.push(token)
  }
  const missing = names.map(categoryTab).filter((token) => !order.includes(token))
  if (missing.length > 0) {
    const firstFixed = order.findIndex((token) => token === ALL_TAB || token === NONE_TAB)
    order.splice(firstFixed < 0 ? order.length : firstFixed, 0, ...missing)
  }
  for (const fixed of [ALL_TAB, NONE_TAB]) {
    if (!order.includes(fixed)) order.push(fixed)
  }
  return order
}

/**
 * Read the stored layout. A legacy flat array (v1.7.16's first format) is
 * upgraded to `{categories, tabs}` with the default order.
 * Missing/corrupt files read as an empty layout.
 */
export function loadCategoryLayout(file = categoriesPath()) {
  const text = readTextFile(file, '')
  if (!text.trim()) return { categories: [], tabs: defaultTabOrder([]) }
  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) {
      const categories = normalizeCategories(parsed)
      return { categories, tabs: defaultTabOrder(categories) }
    }
    const categories = normalizeCategories(parsed?.categories)
    return { categories, tabs: normalizeTabOrder(parsed?.tabs, categories) }
  } catch {
    return { categories: [], tabs: defaultTabOrder([]) }
  }
}

/** Persist one normalized layout. */
export function saveCategoryLayout(layout, file = categoriesPath()) {
  const categories = normalizeCategories(layout?.categories)
  const tabs = normalizeTabOrder(layout?.tabs, categories)
  writePrivateFile(file, `${JSON.stringify({ version: 2, categories, tabs }, null, 2)}\n`)
  return { categories, tabs }
}

/** Read only the category names (compatibility / simple callers). */
export function loadCategories(file = categoriesPath()) {
  return loadCategoryLayout(file).categories
}

/** Persist only names, keeping the default tab order. */
export function saveCategories(categories, file = categoriesPath()) {
  return saveCategoryLayout({ categories, tabs: defaultTabOrder(categories) }, file).categories
}

/**
 * Effective list = stored order first, then any `server.group` names the old
 * free-text editor or direct edits introduced. The first migration keeps the
 * alphabetical order the previous release showed; the manager becomes the
 * source of order afterwards.
 */
export function mergeCategoriesWithServers(stored, servers) {
  const names = normalizeCategories(stored)
  const seen = new Set(names.map((name) => name.toLowerCase()))
  const extras = []
  for (const server of Array.isArray(servers) ? servers : []) {
    const name = normalizeCategoryName(server?.group)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    extras.push(name)
  }
  if (names.length === 0 && extras.length > 1) {
    extras.sort((left, right) => left.localeCompare(right, 'zh-Hans-CN'))
  }
  return [...names, ...extras]
}
