import { isTauri } from "@tauri-apps/api/core"

export const isDesktopApp = isTauri()
export const isMac = /Macintosh/.test(navigator.userAgent)
