import { NS } from '../platform.js'
import { baseNameOf } from './paths.js'

/**
 * Native file rows expose the official `contextMenu` target family, so the
 * DSH context menu service resolves our actions the same way it resolves
 * workspace and document-preview files. The captured value carries only
 * JSON-safe row facts plus the id of the live panel that owns the handlers.
 */
const FILES_MENU_TARGET = `${NS}.file`

/** Panel id → mutable box `{ menuActions }` filled on every render. */
const filesMenuPanels = new Map()

function filesMenuEntryOf(value) {
  if (value == null || typeof value !== 'object') return null
  const path = typeof value.path === 'string' ? value.path : ''
  if (!path) return null
  return {
    path,
    name: typeof value.name === 'string' ? value.name : baseNameOf(path),
    type: value.type === 'dir' ? 'dir' : 'file',
    size: Number.isFinite(value.size) ? value.size : 0,
  }
}

/** Build the menu actions for one captured row from its live panel. */
async function resolveFilesMenuActions(value) {
  const panelId = value && typeof value.panel === 'string' ? value.panel : ''
  // The map stores the box itself, so the handlers sit directly on it.
  const box = panelId ? filesMenuPanels.get(panelId) : null
  if (!box || typeof box.menuActions !== 'function') return []
  try {
    return (await box.menuActions(value)) || []
  } catch {
    return []
  }
}

export { FILES_MENU_TARGET, filesMenuEntryOf, filesMenuPanels, resolveFilesMenuActions }
