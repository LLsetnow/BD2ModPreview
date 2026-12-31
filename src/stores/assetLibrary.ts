import { defineStore } from 'pinia'
import { readonly, ref, watch } from 'vue'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { libraryAssetUrl } from '../utils/assetLibraryUrls'
import { onlineAssetUrl } from '../utils/onlineAssetRevision'
import { isDesktopApp } from '../utils/platform'

export const useAssetLibraryStore = defineStore('assetLibrary', () => {
  const rootDirectory = ref<string | null>(null)
  const activeRoot = ref('')
  const error = ref('')
  let ready: Promise<void> = Promise.resolve()
  let generation = 0
  watch(rootDirectory, directory => {
    if (!isDesktopApp) return
    const request = ++generation
    ready = invoke<string>('set_asset_library_root', { directory: directory ?? '' }).then(root => {
      if (request !== generation) return
      activeRoot.value = root; error.value = ''
    }).catch(cause => {
      if (request !== generation) return
      activeRoot.value = ''; error.value = String(cause)
    })
  }, { flush: 'sync' })

  function url(remote: string) {
    if (!isDesktopApp && import.meta.env.DEV && import.meta.env.VITE_LOCAL_ASSETS) {
      const prefix = 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/'
      if (remote.startsWith(prefix) && /^(spine(-4\.2)?|audio\/dating)\//.test(remote.slice(prefix.length))) {
        return location.origin + '/__bd2/' + remote.slice(prefix.length)
      }
    }
    if (!isDesktopApp) return onlineAssetUrl(remote)
    if (!activeRoot.value) return remote
    return libraryAssetUrl(convertFileSrc('', 'bd2library'), activeRoot.value, remote)
  }
  function localUrl(relative: string) {
    if (!isDesktopApp || !activeRoot.value) {
      return url('https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/' + relative)
    }
    return libraryAssetUrl(convertFileSrc('', 'bd2library'), activeRoot.value, 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/' + relative)
  }
  function initialize() {
    if (rootDirectory.value === null) rootDirectory.value = ''
    return ready
  }
  return { rootDirectory, activeRoot: readonly(activeRoot), error: readonly(error), ready: () => ready, initialize, url, localUrl }
})
