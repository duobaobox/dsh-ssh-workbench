const React = require('react')
const h = React.createElement
// Native product artwork (file-type icons / folder open-close) shared with
// the shipped Files panel; optional so the plugin still loads on hosts that
// don't expose the primitives table.
let primitives = null
try { primitives = require('@deepseek-ai/dsh-client-ui-primitives') } catch { primitives = null }
// Portal the dock panel to document.body so the composer's stacking context
// cannot clip or cover it. Optional: fall back to inline when unavailable.
let ReactDOM = null
try { ReactDOM = require('react-dom') } catch { ReactDOM = null }

const useState = React.useState
const useEffect = React.useEffect
const useCallback = React.useCallback
const useRef = React.useRef

const NS = 'dsh-ssh-workbench'
const BASE = '/dsh-ssh-workbench'
// Category tab tokens shared with lib/core/categories.js: category tabs
// are `cat:<name>`; the two movable fixed tabs are all/none.
const CATEGORY_TAB_ALL = '@all'
const CATEGORY_TAB_NONE = '@none'
const categoryTabToken = (name) => 'cat:' + name
/**
 * Synthetic resource id the Host uses for the local disk adapter. Mirrors
 * `LOCAL_FILE_REF` in `lib/core/local-file-api.js`; the client cannot import
 * the host half, so the literal lives here once instead of at each call site.
 */
const LOCAL_REF = '__local__'

export { BASE, CATEGORY_TAB_ALL, CATEGORY_TAB_NONE, LOCAL_REF, NS, React, ReactDOM, categoryTabToken, h, primitives, useCallback, useEffect, useRef, useState }
