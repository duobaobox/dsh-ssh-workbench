import { h, useCallback, useRef, useState } from '../platform.js'
import { Modal, icon, iconClose } from '../ui/controls.js'
import { createPlaceStore, placeKey, placeScope, validPlace } from './placeStore.js'

const store = createPlaceStore()
const toolClass = 'dsh-ssh-workbench-files-tool'
const buttonClass = 'dsh-ssh-workbench-button'
const bookmark = () => icon(15, [h('path', { d: 'M6 3h12v18l-6-4-6 4z' })])

function useFilePlaces({ localMode, navRoot, resourceId, server, dir }) {
  const scope = placeScope({ localMode, navRoot, resourceId })
  const current = useRef(null)
  current.current = { scope, server, dir }
  const [opened, setOpened] = useState(null)
  const [visited, setVisited] = useState(null)
  const [, redraw] = useState(0)

  // Called only after loadDir has accepted the latest successful response.
  // That callback may have been memoized before server selection.
  const recordVisit = useCallback((name, path) => {
    const visit = store.recordVisit(current.current, name, path)
    if (visit) setVisited(visit)
  }, [])

  function button(t) {
    const title = t('files.places')
    return h('button', {
      type: 'button', className: toolClass, title, 'aria-label': title, 'aria-haspopup': 'dialog',
      'data-sdh-files-places': '', disabled: !server || !scope, onClick: () => setOpened(scope.key),
    }, bookmark())
  }

  function dialog(t, navigate, disabled, listingFailed) {
    if (!scope || opened !== scope.key) return null
    const close = () => setOpened(null)
    const { favorites, recent } = store.read(scope)
    const saved = favorites.some(path => placeKey(path) === placeKey(dir))
    const change = (action, path) => {
      store.update(scope, action, path)
      redraw(n => n + 1)
    }
    const open = path => {
      if (disabled || !validPlace(scope, path)) return
      close()
      navigate(path)
    }
    const section = (label, paths, remove, action) =>
      h('section', { 'aria-label': label },
        h('div', { style: { display: 'flex', alignItems: 'center', minHeight: 28, justifyContent: 'space-between' } },
          h('strong', { style: { fontWeight: 500 } }, label), action),
        paths.length ? paths.map(path => h('div', { key: path, style: { display: 'flex', alignItems: 'center', gap: 4 } },
          h('button', {
            type: 'button', className: buttonClass, title: path, disabled: !!disabled, onClick: () => open(path),
            style: { flex: 1, minWidth: 0, justifyContent: 'start' },
          }, h('bdi', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, path)),
          h('button', {
            type: 'button', className: toolClass, title: remove, 'aria-label': remove + ': ' + path,
            onClick: () => change(paths === favorites ? 'unfavorite' : 'forget', path),
          }, iconClose()),
        )) : h('div', { style: { color: 'var(--dsw-alias-label-secondary)', padding: '4px 10px' } }, t('files.placesEmpty')))
    return h(Modal, { open: true, name: 'file-places', width: 440, title: t('files.places'), closeLabel: t('common.close'), onClose: close },
      section(t('files.favorites'), favorites, t('files.favoriteRemove'), h('button', {
        type: 'button', className: buttonClass, title: dir,
        disabled: !!disabled || !!listingFailed || visited?.key !== scope.key || visited.path !== dir,
        onClick: () => change(saved ? 'unfavorite' : 'favorite', dir),
      }, t(saved ? 'files.favoriteRemove' : 'files.favoriteAdd'))),
      section(t('files.recentFolders'), recent, t('files.recentRemove'), recent.length ? h('button', {
        type: 'button', className: buttonClass, onClick: () => change('clearRecent'),
      }, t('files.recentClear')) : null),
    )
  }
  return { button, dialog, recordVisit }
}

export { useFilePlaces }
