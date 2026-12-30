import { CATEGORY_TAB_ALL, CATEGORY_TAB_NONE, categoryTabToken, useEffect, useState } from '../platform.js'
import { api, messageOf } from '../api.js'
import { sharedQuery } from '../state/sharedQuery.js'

async function fetchServers() {
  const known = api('/known-hosts').catch(() => ({ entries: [] }))
  let state
  try { state = await api('/state') } catch {
    const { servers = [] } = await api('/servers')
    const categories = [...new Set(servers.map(row => String(row.group ?? '').trim()).filter(Boolean))]
    state = { servers, categories, tabs: [...categories.map(categoryTabToken), CATEGORY_TAB_ALL, CATEGORY_TAB_NONE] }
  }
  return {
    loading: false, error: '', servers: state.servers ?? [], knownHosts: (await known).entries ?? [],
    categories: state.categories ?? [], tabs: Array.isArray(state.tabs) ? state.tabs : [],
  }
}

const inventory = sharedQuery({
  loading: true, error: '', servers: [], knownHosts: [], categories: [], tabs: [],
}, fetchServers, messageOf)

export function useServers(intervalMs) {
  const [state, setState] = useState(inventory.read())
  useEffect(() => inventory.subscribe(setState, intervalMs), [intervalMs])
  return { ...state, reload: inventory.reload }
}
