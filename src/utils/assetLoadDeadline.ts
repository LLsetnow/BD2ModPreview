// Keep one stalled asset source from blocking the whole preview indefinitely.
export const SKELETON_LOAD_TIMEOUT_MS = 30_000
export const ATLAS_LOAD_TIMEOUT_MS = 45_000

export function createLoadDeadline(timeoutMs: number, onTimeout: () => void) {
  let active = true
  const timer = setTimeout(() => {
    if (finish()) onTimeout()
  }, timeoutMs)
  function finish() {
    if (!active) return false
    active = false
    clearTimeout(timer)
    return true
  }
  return { finish, cancel: finish }
}

export async function withAbortDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label: string,
  parent?: AbortSignal,
): Promise<T> {
  const controller = new AbortController()
  let rejectDeadline: (reason: unknown) => void = () => {}
  const deadline = new Promise<never>((_, reject) => { rejectDeadline = reject })
  const cancel = (reason: unknown) => {
    rejectDeadline(reason)
    controller.abort(reason)
  }
  const abort = () => cancel(parent?.reason ?? new Error('Asset load cancelled'))
  if (parent?.aborted) throw parent.reason ?? new Error('Asset load cancelled')
  parent?.addEventListener('abort', abort, { once: true })
  const guard = createLoadDeadline(timeoutMs, () => cancel(new Error(`Asset load timed out: ${label}`)))
  try {
    return await Promise.race([operation(controller.signal), deadline])
  } finally {
    guard.cancel()
    parent?.removeEventListener('abort', abort)
  }
}

// Avoid the Spine loadAll() loop: it polls animation frames indefinitely when
// an Image/XHR never reports completion, even after disposing the manager.
interface AssetStatus {
  isLoadingComplete(): boolean
  hasErrors(): boolean
  getErrors(): unknown
}
export function waitForAssetManager(manager: AssetStatus, label: string, timeoutMs = ATLAS_LOAD_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    let poll: ReturnType<typeof setTimeout> | undefined
    const guard = createLoadDeadline(timeoutMs, () => {
      clearTimeout(poll)
      reject(new Error(`Asset load timed out: ${label}`))
    })
    const check = () => {
      try {
        if (manager.isLoadingComplete()) {
          const failed = manager.hasErrors()
          const errors = failed ? manager.getErrors() : undefined
          if (!guard.finish()) return
          if (failed) reject(errors)
          else resolve()
        } else poll = setTimeout(check, 40)
      } catch (error) {
        if (guard.finish()) reject(error)
      }
    }
    check()
  })
}
