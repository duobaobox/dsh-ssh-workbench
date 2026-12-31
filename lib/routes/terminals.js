import { findTarget, matchesExpectedTarget, send } from './shared.js'

export function createTerminalRoutes({ terminals, loadServers, localfs }) {
  return async function terminal({ rel, res, body, searchParams }) {
    if (rel === '/terminal/read') {
      const session = String(searchParams.get('session') ?? '')
      if (!session) return send(res, 400, { ok: false, error: 'session is required' })
      if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
      const cursor = Number.parseInt(searchParams.get('cursor') ?? '0', 10)
      const waitMs = Number.parseInt(searchParams.get('wait') ?? '0', 10)
      return send(res, 200, { ok: true, result: await terminals.read(session, { cursor, waitMs }) })
    }

    if (rel === '/terminal/open') {
      if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
      const kind = body.kind === 'remote' ? 'remote' : 'local'
      let server
      if (kind === 'remote') {
        server = findTarget(loadServers(), body.ref)
        if (body.expectedTarget !== undefined && !matchesExpectedTarget(server, body.expectedTarget)) {
          return send(res, 409, { ok: false, code: 'TARGET_CHANGED', error: 'Terminal target changed' })
        }
        if (!server) return send(res, 404, { ok: false, error: `unknown resource "${String(body.ref ?? '')}"` })
        if (server.enabled === false) return send(res, 400, { ok: false, error: `resource "${server.name}" is disabled` })
      }
      const opened = await terminals.open({
        kind,
        server,
        cols: body.cols,
        rows: body.rows,
        cwd: typeof body.cwd === 'string'
          ? body.cwd
          : (kind === 'local' && localfs ? await Promise.resolve(localfs.root()) : undefined),
      })
      return send(res, 200, { ok: true, result: opened })
    }
    if (rel === '/terminal/input') {
      if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
      const accepted = terminals.input(String(body.session ?? ''), String(body.data ?? ''))
      return send(res, accepted ? 200 : 404, { ok: accepted, accepted })
    }
    if (rel === '/terminal/resize') {
      if (!terminals) return send(res, 503, { ok: false, error: 'terminals are unavailable on this host' })
      const accepted = terminals.resize(String(body.session ?? ''), body.cols, body.rows)
      return send(res, accepted ? 200 : 404, { ok: accepted, accepted })
    }
    if (rel === '/terminal/close') {
      if (!terminals) return send(res, 200, { ok: true, closed: false })
      return send(res, 200, { ok: true, closed: terminals.close(String(body.session ?? '')) })
    }
  }
}
