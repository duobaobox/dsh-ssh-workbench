import { useEffect, useState } from '../platform.js'

const key = 'dsh-ssh-workbench.hideAddress'
function read() {
  try { return window.localStorage.getItem(key) === '1' } catch { return false }
}

export function useAddressPrivacy() {
  const [hidden, setHidden] = useState(read)
  useEffect(() => {
    const sync = () => setHidden(read())
    window.addEventListener(key, sync)
    window.addEventListener('storage', sync)
    sync()
    return () => { window.removeEventListener(key, sync); window.removeEventListener('storage', sync) }
  }, [])
  return [hidden, next => {
    window.localStorage.setItem(key, next ? '1' : '0')
    window.dispatchEvent(new Event(key))
  }]
}

// Names can be literal endpoints or contain IPs. Use a stable inventory number instead.
export function privateName(server, index, label) {
  const name = String(server.name)
  const host = String(server.host || '').toLowerCase()
  const sensitive = (host && name.toLowerCase().includes(host)) || /(?:\d{1,3}\.){3}\d{1,3}|:.*:/.test(name)
  return sensitive ? `${label} ${index + 1}` : name
}
