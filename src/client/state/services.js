const services = {
  /** Composer bridge: composer slots receive `inputActions`; the Reference button uses them. */
  composerBridge: null,
  /** Client `sessions` service: gives the session-scoped ctx that owns composer events. */
  sessionsService: null,
  workspaceNavigation: null,
  /** Set while the sidebar tab service is available; toggled from the settings form. */
  systemFilesSync: null,
  /** Owner client ctx, set in apply(); used by the composer target chip. */
  clientCtx: null,
  /** Namespace service (`remote.session`) used to open Host-local paths in their app. */
  sessionRemote: null,
  /** Namespace service (`remote.workspaceFiles`) used by the local files search. */
  workspaceFilesRemote: null,
  /** Native OS file-association service (`remote.desktopFiles`) for local files. */
  desktopFilesRemote: null,
  translate: key => key,
  filesMenuSeq: 0,
}

export { services }
