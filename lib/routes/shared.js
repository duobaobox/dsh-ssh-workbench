import { SshError } from '../core/errors.js'

/** Marker error for request-level failures that carry their own HTTP status. */
export class HttpStatusError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'HttpStatusError'
    this.status = status
  }
}

export function send(res, status, body, headers = {}) {
  const text = JSON.stringify(body)
  res.statusCode = status
  res.setHeader?.('content-type', 'application/json; charset=utf-8')
  res.setHeader?.('cache-control', 'no-store')
  for (const [key, value] of Object.entries(headers)) res.setHeader?.(key, value)
  res.end(text)
}

export function errorBody(error) {
  const body = { ok: false, error: error instanceof Error ? error.message : String(error) }
  // Additive structured fields: the client distinguishes host-key refusals
  // and future error classes without parsing localized message text.
  if (error instanceof SshError) {
    if (error.code) body.code = error.code
    if (error.fingerprint) body.fingerprint = error.fingerprint
  }
  return body
}

export function resolveRef(value) {
  return typeof value === 'string' && value ? value : undefined
}

export function matchesExpectedTarget(server, expected) {
  return Boolean(server && server.enabled !== false && expected?.id && ['id', 'host', 'port', 'username'].every(key => server[key] === expected[key]))
}

export function findTarget(servers, ref) {
  return servers.find((server) => server.id === ref || server.name === ref)
}
