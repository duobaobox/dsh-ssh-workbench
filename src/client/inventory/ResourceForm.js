import { h } from '../platform.js'
import { Select, UiButton, iconEye, panelUi } from '../ui/controls.js'
import { styles } from '../ui/styles.js'

function renderResourceForm({ isSettings, inputClass, inputBase, showPassword, t, form, setField, setShowPassword, hasSavedPassword, replacingPassword, readingPassword, saving, revealSavedPassword, revealedPassword, resetPassword, setReplacingPassword, setFormError, inputFor, formOpen, editing, closeForm, fieldLabel, groupNames, formError, saveForm }) {
  const formFieldStyle = { display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }
  const formRowStyle = (columns) => isSettings
    ? { display: 'grid', gridTemplateColumns: columns, gap: 12, alignItems: 'start' }
    : { display: 'flex', flexDirection: 'column', gap: 10 }
  const passwordInput = h('div', { style: { position: 'relative', flex: '1 1 160px', minWidth: 0 } },
    h('input', {
      className: inputClass,
      style: { ...inputBase, paddingRight: 30, width: '100%' },
      type: showPassword ? 'text' : 'password',
      'aria-label': t('panel.password'),
      autoComplete: 'new-password',
      value: form.password,
      placeholder: t('panel.passwordPlaceholder'),
      onChange: (event) => setField('password', event.target.value),
    }),
    h('button', {
      type: 'button',
      className: 'dsh-ssh-workbench-iconbtn',
      style: { ...panelUi.iconButton, position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', padding: 4 },
      title: showPassword ? t('panel.hidePassword') : t('panel.showPassword'),
      'aria-label': showPassword ? t('panel.hidePassword') : t('panel.showPassword'),
      onClick: () => setShowPassword((value) => !value),
    }, iconEye(showPassword)))
  const credentialControl = form.authType === 'password'
    ? (hasSavedPassword && !replacingPassword
      ? h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minHeight: inputBase.height, minWidth: 0 } },
          h('span', { style: { ...panelUi.fieldLabel, flex: '1 1 auto', minWidth: 0 } }, t('settings.passwordSaved')),
          h(UiButton, { variant: 'outline', size: 'sm', disabled: readingPassword || saving, onClick: revealSavedPassword },
            t(readingPassword ? 'panel.loading' : revealedPassword === null ? 'settings.passwordView' : 'settings.passwordHide')),
          h(UiButton, { variant: 'outline', size: 'sm', disabled: saving, onClick: () => { resetPassword(); setReplacingPassword(true); setFormError('') } }, t('settings.passwordReplace')),
        )
      : h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, minWidth: 0 } },
          revealedPassword !== null
            ? h('input', {
                className: inputClass,
                style: { ...inputBase, flex: '1 1 120px', minWidth: 0 },
                readOnly: true,
                'aria-label': t('panel.password'),
                autoComplete: 'off',
                value: revealedPassword,
              })
            : passwordInput,
          replacingPassword ? h(UiButton, { variant: 'outline', size: 'sm', disabled: saving, onClick: () => { resetPassword(); setFormError('') } }, t('settings.passwordKeep')) : null,
        ))
    : h('div', { style: { display: 'flex', alignItems: 'center', minHeight: inputBase.height, minWidth: 0 } },
        inputFor('keyPath', { placeholderKey: 'panel.keyPathPlaceholder' }),
      )
  const formTree = formOpen
    ? h('div', {
        'data-sdh-form-card': '',
        'data-sdh-form-mode': editing ? 'edit-inline' : 'add',
        role: 'form',
        'aria-label': editing ? t('settings.editTitle') : t('settings.addTitle'),
        style: isSettings
          ? { ...panelUi.card, marginTop: editing ? 0 : 16, marginBottom: 0, padding: 16, gap: 12 }
          : { ...panelUi.card, marginTop: 0, marginBottom: 4, padding: 12, gap: 10 },
        onKeyDown: (event) => {
          if (event.key !== 'Escape' || saving || event.defaultPrevented) return
          if (typeof event.target?.closest === 'function' && event.target.closest('[data-sdh-select]')) return
          event.preventDefault()
          closeForm()
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } },
          h('strong', { style: isSettings ? styles.sectionTitle : { fontSize: 13, lineHeight: '20px', fontWeight: 500 } }, editing ? t('settings.editTitle') : t('settings.addTitle')),
          editing ? h('span', { style: { ...panelUi.fieldLabel, marginLeft: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '55%' }, title: editing.name }, editing.name) : null,
        ),
        h('div', { style: formRowStyle('minmax(0, 1fr) minmax(0, 1fr)') },
          h('label', { style: formFieldStyle }, fieldLabel('panel.name'), inputFor('name', { placeholderKey: 'panel.namePlaceholder', autoFocus: true })),
          h('label', { style: formFieldStyle }, fieldLabel('panel.host'), inputFor('host', { placeholderKey: 'panel.hostPlaceholder' })),
        ),
        h('div', { style: formRowStyle('minmax(88px, 0.32fr) minmax(0, 1fr) minmax(0, 1fr)') },
          h('label', { style: formFieldStyle }, fieldLabel('panel.port'), inputFor('port', { placeholderKey: 'panel.port' })),
          h('label', { style: formFieldStyle }, fieldLabel('panel.user'), inputFor('username', { placeholderKey: 'panel.userPlaceholder' })),
          h('label', { style: formFieldStyle }, fieldLabel('panel.shell'), inputFor('defaultShell', {})),
        ),
        h('div', { style: formRowStyle('minmax(150px, 0.42fr) minmax(0, 1.58fr)') },
          h('div', { style: formFieldStyle }, fieldLabel('panel.auth'),
            h(Select, {
              className: inputClass,
              style: { ...inputBase, paddingRight: 8 },
              value: form.authType,
              options: [
                { value: 'password', label: t('panel.authPassword') },
                { value: 'sshKey', label: t('panel.authKey') },
              ],
              ariaLabel: t('panel.auth'),
              onChange: (next) => {
                if (next === form.authType) return
                resetPassword()
                setField('authType', next)
              },
            }),
          ),
          h('div', { style: formFieldStyle }, fieldLabel(form.authType === 'password' ? 'panel.password' : 'panel.keyPath'), credentialControl),
        ),
        h('div', { style: formRowStyle('minmax(0, 1fr) minmax(140px, 0.42fr)') },
          h('label', { style: formFieldStyle }, fieldLabel('panel.description'), inputFor('description', { placeholderKey: 'panel.descriptionPlaceholder' })),
          h('label', { style: formFieldStyle }, fieldLabel('panel.group'),
            h(Select, {
              className: inputClass,
              style: { ...inputBase, paddingRight: 8 },
              value: form.group || '',
              options: [
                { value: '', label: t('panel.groupUngrouped') },
                ...groupNames.map((name) => ({ value: name, label: name })),
                ...(form.group && !groupNames.includes(form.group) ? [{ value: form.group, label: form.group }] : []),
              ],
              ariaLabel: t('panel.group'),
              onChange: (next) => setField('group', next),
            }),
          ),
        ),
        formError ? h('div', { className: 'dsh-ssh-workbench-error', role: 'alert' }, formError) : null,
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: isSettings ? 12 : 8, borderTop: '0.5px solid var(--dsw-alias-border-l2)' } },
          h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: inputBase.height, minWidth: 0, flexWrap: 'wrap' } },
            h('button', {
              type: 'button',
              role: 'switch',
              'aria-checked': form.enabled ? 'true' : 'false',
              'aria-label': t('panel.enable'),
              className: 'dsh-ssh-workbench-switch',
              onClick: () => setField('enabled', !form.enabled),
            }, h('span', { className: 'dsh-ssh-workbench-switch-thumb' })),
            h('span', { style: { ...panelUi.fieldLabel, flex: '1 1 auto', minWidth: 0 } }, t('panel.enable')),
          ),
          h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto' } },
            h(UiButton, { variant: 'outline', disabled: saving, onClick: closeForm }, t('panel.cancel')),
            h(UiButton, { variant: 'primary', disabled: saving, onClick: saveForm }, saving ? t('panel.saving') : t('panel.save')),
          ),
        ),
      )
    : null
  return { formTree }
}

export { renderResourceForm }
