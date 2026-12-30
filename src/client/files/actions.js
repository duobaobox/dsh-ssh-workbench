import { isAbsoluteFilePath, joinRemotePath, parentRemotePath } from './paths.js'
import { codeOf, messageOf } from '../api.js'

function createFileActions({ renameTarget, renameValue, setError, t, setRenameTarget, setBusy, filesPost, server, setNotice, loadDir, dir, setRenameOverwrite, renameOverwrite, deleteTarget, setDeleteTarget, dialog, lockRoot, withinRoot, setDialog, navigate }) {
  // ── rename / delete / new folder ────────────────────────────────────
  const submitRename = async () => {
    const entry = renameTarget
    const value = renameValue.trim()
    if (!entry) return
    if (!value) { setError(t('files.conflictNameRequired')); return }
    if (value.includes('/') || value.includes('\\') || value === '.' || value === '..') {
      setError(t('files.conflictNameInvalid'))
      return
    }
    if (value === entry.name) { setRenameTarget(null); return }
    setBusy('rename')
    setError('')
    const targetPath = joinRemotePath(parentRemotePath(entry.path), value)
    try {
      await filesPost('/sftp/rename', { ref: server, path: entry.path, targetPath })
      setRenameTarget(null)
      setNotice(t('files.transferStatusCompleted'))
      await loadDir(server, dir)
    } catch (cause) {
      // The route pre-checks the destination: ask before replacing it.
      // A directory destination is never replaceable — keep that as an error.
      if (codeOf(cause) === 'TARGET_EXISTS' && cause.targetType !== 'dir') {
        setRenameOverwrite({ entry, targetPath })
      } else {
        setError(messageOf(cause))
      }
    } finally {
      setBusy('')
    }
  }

  const submitRenameOverwrite = async () => {
    const pending = renameOverwrite
    if (!pending) return
    setBusy('rename')
    setError('')
    try {
      await filesPost('/sftp/rename', { ref: server, path: pending.entry.path, targetPath: pending.targetPath, overwrite: true })
      setRenameOverwrite(null)
      setRenameTarget(null)
      setNotice(t('files.transferStatusCompleted'))
      await loadDir(server, dir)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy('')
    }
  }

  const removeRecursive = async (path, isDir) => {
    if (!isDir) return await filesPost('/sftp/remove', { ref: server, path })
    try {
      return await filesPost('/sftp/remove', { ref: server, path, isDir: true })
    } catch (cause) {
      const body = await filesPost('/sftp/list', { ref: server, path })
      const children = body.result || []
      if (children.length === 0) throw cause
      for (const child of children) await removeRecursive(child.path, child.type === 'dir')
      return await filesPost('/sftp/remove', { ref: server, path, isDir: true })
    }
  }

  const confirmDelete = async () => {
    const entry = deleteTarget
    if (!entry) return
    setBusy('delete')
    setError('')
    setNotice('')
    try {
      await removeRecursive(entry.path, entry.type === 'dir')
      setDeleteTarget(null)
      setNotice(t('files.transferStatusCompleted'))
      await loadDir(server, dir)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy('')
    }
  }

  const submitDialog = async () => {
    if (!dialog) return
    const value = String(dialog.value || '').trim()
    if (!value) return
    // Accept absolute paths in any platform's shape (`/x`, `C:\x`,
    // `\\host\share`); anything else is a child of the current directory.
    const targetPath = isAbsoluteFilePath(value) ? value : joinRemotePath(dir, value)
    if (lockRoot && !withinRoot(targetPath)) { setError(t('files.outsideRoot')); return }
    setBusy('mkdir')
    setError('')
    try {
      await filesPost('/sftp/mkdir', { ref: server, path: targetPath })
      setDialog(null)
      setNotice(t('files.created', { name: value }))
      navigate(targetPath)
      await loadDir(server, targetPath)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy('')
    }
  }

  return { submitRename, submitRenameOverwrite, confirmDelete, submitDialog }
}

export { createFileActions }
