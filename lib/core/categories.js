/**
 * Ordered, user-managed resource categories.
 *
 * The list is stored separately from the server inventory so categories can be
 * created up front, renamed and reordered independently of any resource. A
 * resource points at one by name through its `group` field; routes keep those
 * references in sync with renames/removals. Older inventories that only have
 * free-text groups are merged into the effective list for migration.
 */
import { categoriesPath, readTextFile, writePrivateFile } from './paths.js'

export const MAX_CATEGORY_NAME = 60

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

/** Read the stored ordered list. Missing/corrupt files read as an empty list. */
export function loadCategories(file = categoriesPath()) {
  const text = readTextFile(file, '')
  if (!text.trim()) return []
  try {
    const parsed = JSON.parse(text)
    return normalizeCategories(parsed?.categories ?? parsed)
  } catch {
    return []
  }
}

/** Persist the ordered list after normalization. */
export function saveCategories(categories, file = categoriesPath()) {
  const names = normalizeCategories(categories)
  writePrivateFile(file, `${JSON.stringify(names, null, 2)}\n`)
  return names
}

/**
 * Effective list = stored order first, then any `server.group` names the old
 * free-text editor or direct edits introduced (in inventory order). This lets
 * existing groups show up in the manager and tabs without an explicit migration.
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
  // First run after the free-text release: keep the alphabetical tab order
  // that release showed, then the manager becomes the source of order.
  if (names.length === 0 && extras.length > 1) {
    extras.sort((left, right) => left.localeCompare(right, 'zh-Hans-CN'))
  }
  return [...names, ...extras]
}
