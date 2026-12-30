import { send } from './shared.js'

export function createPreferenceRoutes({ prefs, publicConfig }) {
  const prefsApi = prefs ?? {
    load: () => ({ sidebar: true }),
    save: () => ({ sidebar: true }),
  }
  return function preferences({ method, res, body }) {
    if (method === 'GET') return send(res, 200, { ok: true, prefs: prefsApi.load() })
    const patch = {}
    if (typeof body.sidebar === 'boolean') patch.sidebar = body.sidebar
    if (typeof body.logMetadataOnly === 'boolean') patch.logMetadataOnly = body.logMetadataOnly
    // `null` clears the override and falls back to the plugin config.
    if (typeof body.remoteFileWrite === 'boolean' || body.remoteFileWrite === null) {
      patch.remoteFileWrite = body.remoteFileWrite
    }
    if (typeof body.systemFileHierarchy === 'boolean' || body.systemFileHierarchy === null) {
      patch.systemFileHierarchy = body.systemFileHierarchy
    }
    if (Object.keys(patch).length === 0) {
      return send(res, 400, { ok: false, error: 'prefs patch must contain sidebar, remoteFileWrite, logMetadataOnly or systemFileHierarchy' })
    }
    const saved = prefsApi.save(patch)
    return send(res, 200, {
      ok: true,
      prefs: saved,
      config: typeof publicConfig === 'function' ? publicConfig() : undefined,
    })
  }
}
