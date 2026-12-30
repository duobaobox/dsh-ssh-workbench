import { React, h } from '../platform.js'
import { Modal, UiButton } from '../ui/controls.js'

function renderFileDialogs({ renameTarget, t, busy, setRenameTarget, submitRename, error, renameValue, setRenameValue, renameOverwrite, setRenameOverwrite, submitRenameOverwrite, changeDetails, entries, deleteTarget, setDeleteTarget, confirmDelete, dialog, setDialog, submitDialog }) {
  const renameCard = renameTarget
    ? h(Modal, {
        open: true,
        name: 'files-rename',
        title: t('files.renameTitle'),
        closeLabel: t('common.close'),
        width: 380,
        onClose: () => { if (busy !== 'rename') setRenameTarget(null) },
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', disabled: busy === 'rename', onClick: () => setRenameTarget(null) }, t('files.cancel')),
          h(UiButton, { variant: 'primary', disabled: busy === 'rename', onClick: submitRename }, t('files.confirm')),
        ),
      },
        error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
        h('input', {
          autoFocus: true,
          className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
          style: { height: 28 },
          value: renameValue,
          placeholder: t('files.name'),
          onChange: (event) => setRenameValue(event.target.value),
          onKeyDown: (event) => { if (event.key === 'Enter') submitRename() },
        }),
      )
    : null

  const renameOverwriteCard = renameOverwrite
    ? h(Modal, {
        open: true,
        name: 'files-rename-overwrite',
        title: t('files.overwriteTitle'),
        closeLabel: t('common.close'),
        width: 440,
        onClose: () => { if (busy !== 'rename') setRenameOverwrite(null) },
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', disabled: busy === 'rename', onClick: () => setRenameOverwrite(null) }, t('files.cancel')),
          h(UiButton, { variant: 'primary', disabled: busy === 'rename', onClick: submitRenameOverwrite }, t('files.conflictOverwrite')),
        ),
      },
        error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
        h('p', { style: { margin: 0, wordBreak: 'break-all' } }, t('files.overwritePrompt', { path: renameOverwrite.targetPath })),
        changeDetails(entries.find((item) => item.path === renameOverwrite.targetPath), renameOverwrite.entry.size),
      )
    : null

  const deleteCard = deleteTarget
    ? h(Modal, {
        open: true,
        name: 'files-delete',
        title: t('files.deleteTitle'),
        closeLabel: t('common.close'),
        width: 440,
        onClose: () => { if (busy !== 'delete') setDeleteTarget(null) },
        footer: h(React.Fragment, null,
          h(UiButton, {
            variant: 'outline',
            autoFocus: true,
            disabled: busy === 'delete',
            onClick: () => setDeleteTarget(null),
          }, t('files.cancel')),
          h(UiButton, {
            variant: 'outline',
            style: { color: 'var(--dsw-alias-state-error-primary)' },
            disabled: busy === 'delete',
            onClick: confirmDelete,
          }, t('files.delete')),
        ),
      },
        error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
        h('p', { style: { margin: 0, wordBreak: 'break-all' } }, t('files.deleteConfirm', { name: deleteTarget.name })),
        deleteTarget.type === 'dir' ? h('p', { style: { margin: 0 } }, t('files.deleteDirHint')) : null,
      )
    : null

  const newFolderModal = dialog
    ? h(Modal, {
        open: true,
        name: 'files-new-folder',
        title: t('files.newFolderTitle'),
        closeLabel: t('common.close'),
        width: 380,
        onClose: () => { if (busy !== 'mkdir') setDialog(null) },
        footer: h(React.Fragment, null,
          h(UiButton, { variant: 'outline', disabled: busy === 'mkdir', onClick: () => setDialog(null) }, t('files.cancel')),
          h(UiButton, { variant: 'primary', disabled: busy === 'mkdir', onClick: submitDialog }, t('files.confirm')),
        ),
      },
        error ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, error) : null,
        h('input', {
          autoFocus: true,
          className: 'dsh-ssh-workbench-input dsh-ssh-workbench-input-compact',
          style: { height: 28 },
          value: dialog.value,
          placeholder: t('files.name'),
          onChange: (event) => setDialog({ value: event.target.value }),
          onKeyDown: (event) => { if (event.key === 'Enter') submitDialog() },
        }),
      )
    : null

  return { renameCard, renameOverwriteCard, deleteCard, newFolderModal }
}

export { renderFileDialogs }
