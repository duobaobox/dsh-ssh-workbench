import { BASE } from './platform.js'

// The official Electron shell serves the shared API over its private
// dsh-app carrier; legacy browser hosts keep their own route prefix.
function apiPath(path) {
  const protocol = typeof window !== 'undefined' && window.location ? window.location.protocol : ''
  return protocol === 'dsh-app:' ? '/api' + path : path
}

async function api(path, options) {
  const response = await fetch(apiPath(BASE + path), {
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    ...options,
  })
  let body = {}
  try {
    body = await response.json()
  } catch {
    body = {}
  }
  if (!response.ok || body.ok === false) {
    const error = new Error(body.error || response.statusText || 'request failed')
    // Structured fields from the route's errorBody(): lets callers react
    // to TARGET_EXISTS / NAME_EXISTS instead of parsing localized text.
    if (body.code) error.code = body.code
    if (body.fingerprint) error.fingerprint = body.fingerprint
    if (body.targetType) error.targetType = body.targetType
    error.status = response.status
    throw error
  }
  return body
}

const post = (path, payload, options = {}) => api(path, { method: 'POST', body: JSON.stringify(payload ?? {}), ...options })

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function codeOf(error) {
  return error instanceof Error ? error.code : undefined
}

export { api, apiPath, codeOf, messageOf, post }
