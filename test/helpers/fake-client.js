/**
 * Minimal ssh2 Client stand-in for broker/runtime unit tests.
 * Records instances so tests can count how many TCP-equivalent connections
 * were opened, and can inject connection-level failures.
 */
import { EventEmitter } from 'node:events'

export class FakeClient extends EventEmitter {
  static instances = []
  static outputFor = null
  static outputChunksFor = null
  static stderrFor = null
  static codeFor = null
  static closeWithoutStatus = false
  static hangSftpWrites = false
  static hangSftpReads = false
  static sftpStatSize = null
  /** When set, connect() presents this fingerprint to hostVerifier (raw hex). */
  static presentsFingerprint = 'ab'.repeat(32)
  static reset() {
    FakeClient.instances = []
    FakeClient.outputFor = null
    FakeClient.outputChunksFor = null
    FakeClient.stderrFor = null
    FakeClient.codeFor = null
    FakeClient.closeWithoutStatus = false
    FakeClient.hangSftpWrites = false
    FakeClient.hangSftpReads = false
    FakeClient.sftpStatSize = null
    FakeClient.presentsFingerprint = 'ab'.repeat(32)
  }

  constructor() {
    super()
    this.connected = false
    this.ended = false
    this.execCount = 0
    this.commands = []
    this.streams = []
    this.sftpCount = 0
    this.failNextExec = false
    this.failNextSftp = false
    FakeClient.instances.push(this)
  }

  connect(config) {
    this.connectConfig = config
    setImmediate(() => {
      // Mirror ssh2: the verifier runs during the handshake and a rejection
      // surfaces as a connection error mentioning host key verification.
      if (typeof config?.hostVerifier === 'function') {
        let accepted = true
        try {
          accepted = config.hostVerifier(Buffer.from(FakeClient.presentsFingerprint, 'utf8'))
        } catch {
          accepted = false
        }
        if (accepted !== true) {
          this.emit('error', new Error('Host key verification failed.'))
          return
        }
      }
      this.connected = true
      this.emit('ready')
    })
  }

  end() {
    if (this.ended) return
    this.ended = true
    this.connected = false
    setImmediate(() => this.emit('close'))
  }

  exec(command, callback) {
    this.execCount += 1
    this.commands.push(command)
    if (!this.connected) {
      callback(new Error('not connected'))
      return
    }
    const stream = new EventEmitter()
    stream.stderr = new EventEmitter()
    // Mimic an ssh2 exec channel: the broker is expected to half-close stdin.
    stream.stdinEnded = false
    stream.end = () => {
      stream.stdinEnded = true
    }
    this.streams.push(stream)
    setImmediate(() => {
      callback(null, stream)
      setImmediate(() => {
        if (this.failNextExec) {
          this.failNextExec = false
          stream.emit('error', new Error('ECONNRESET'))
          return
        }
        const text = FakeClient.outputFor
          ? FakeClient.outputFor(command)
          : command === 'uname -s'
            ? 'Linux\n'
            : command === 'cmd.exe /c ver'
              ? 'Microsoft Windows [Version 10.0.26100.1]\r\n'
              : `out:${command}`
        if (FakeClient.outputChunksFor) {
          // Emit the payload as several data events so tests can split a
          // multi-byte UTF-8 sequence across chunk boundaries.
          for (const chunk of FakeClient.outputChunksFor(command)) stream.emit('data', chunk)
        } else {
          stream.emit('data', Buffer.from(text))
        }
        if (FakeClient.stderrFor) stream.stderr.emit('data', Buffer.from(FakeClient.stderrFor(command)))
        if (FakeClient.closeWithoutStatus) {
          // A dropped channel: close arrives with no exit-status/exit-signal.
          stream.emit('close', undefined, undefined)
          return
        }
        const code = FakeClient.codeFor ? FakeClient.codeFor(command) : 0
        stream.emit('close', code, undefined)
      })
    })
  }

  sftp(callback) {
    this.sftpCount += 1
    if (!this.connected) {
      callback(new Error('not connected'))
      return
    }
    const writtenSizes = new Map()
    const sftp = {
      writtenSizes,
      open: (path, _flags, done) => {
        const handle = { path, closed: false }
        done(null, handle)
      },
      write: (handle, buffer, _offset, length, position, done) => {
        if (FakeClient.hangSftpWrites) return
        const end = position + Math.min(length, buffer.length)
        writtenSizes.set(handle.path, Math.max(writtenSizes.get(handle.path) ?? 0, end))
        done(null)
      },
      read: (_handle, buffer, _offset, length, _position, done) => {
        if (FakeClient.hangSftpReads) return
        const bytes = Math.min(length, buffer.length)
        done(null, bytes, buffer.subarray(0, bytes))
      },
      fstat: (_handle, done) => done(null, { size: 0, mtime: 0 }),
      close: (handle, done) => {
        handle.closed = true
        done(null)
      },
      readdir: (path, done) => {
        if (this.failNextSftp) {
          this.failNextSftp = false
          done(new Error('No such file'))
          return
        }
        done(null, [{ filename: 'a.txt', longname: '-rw-r--r--', attrs: { size: 1, mode: 0o100644, uid: 0, gid: 0, atime: 0, mtime: 0 } }])
      },
      stat: (path, done) => {
        const size = FakeClient.sftpStatSize ?? writtenSizes.get(path) ?? 1
        done(null, { size, mode: 0o100644, uid: 0, gid: 0, atime: 0, mtime: 0 })
      },
      end: () => {},
    }
    callback(null, sftp)
  }
}
