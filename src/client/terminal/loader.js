import { installXtermStyle } from './xterm.js'
import { installXtermVendor } from '../vendor/xterm.js'

let xtermLoadPromise = null
function ensureXterm() {
  if (typeof window !== 'undefined' && window.__SdhXterm) {
    installXtermStyle()
    return Promise.resolve(window.__SdhXterm)
  }
  if (!xtermLoadPromise) {
    xtermLoadPromise = Promise.resolve().then(() => {
      try {
        if (typeof window === 'undefined') throw new Error('no window')
        if (!window.__SdhXterm) installXtermVendor()
        if (!window.__SdhXterm) throw new Error('xterm module did not register')
        installXtermStyle()
        return window.__SdhXterm
      } catch (error) {
        xtermLoadPromise = null
        throw error
      }
    })
  }
  return xtermLoadPromise
}

export { ensureXterm }
