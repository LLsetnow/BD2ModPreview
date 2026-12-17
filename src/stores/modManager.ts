import { defineStore } from "pinia";
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useLogger } from "../composables/useLogger";
import { useAssetLibraryStore } from "./assetLibrary";

interface BD2Mod {
  name: string;
  path: string;
  enabled: boolean;
  errors: string[];
}

interface ManagerState {
  mods: BD2Mod[];
  assetLibraryDirectory?: string | null;
}

export const useModManagerStore = defineStore("modManager", () => {
  const { logMessage } = useLogger()
  const assetLibrary = useAssetLibraryStore()
  let listeners: UnlistenFn[] = []

  const connected = ref(false)

  const mods = ref<BD2Mod[]>([])
  const pending = ref<string[]>([])
  const errors = ref<Record<string, string>>({})
  
  let connecting = false

  async function connect() {
    if (connected.value || connecting) return;
    connecting = true;
    try {
      await invoke("connect_to_bd2mm");
    } catch {
      connected.value = false;
    } finally {
      connecting = false;
    }
  }

  async function initialize() {
    let resolveFirstState: (() => void) | null = null;
    const firstState = new Promise<void>(resolve => {
      resolveFirstState = resolve;
    });
    listeners.push(await listen<ManagerState>("bd2mm::state", ({ payload }) => {
      mods.value = payload.mods;
      const directory = payload.assetLibraryDirectory?.trim() ?? ''
      if (directory !== assetLibrary.rootDirectory) {
        assetLibrary.rootDirectory = directory
      }
      connected.value = true;
      resolveFirstState?.();
      resolveFirstState = null;
    }));
    listeners.push(await listen("bd2mm::disconnected", () => {
      connected.value = false;
      resolveFirstState?.();
      resolveFirstState = null;
    }));
    window.addEventListener("focus", connect);
    // connect_to_bd2mm stays open for the lifetime of the pipe, so do not await it directly.
    const connectDone = connect();
    await Promise.race([
      firstState,
      connectDone,
      new Promise<void>(resolve => setTimeout(resolve, 500)),
    ]);
    await assetLibrary.initialize();
  }

  function dispose() {
    listeners.forEach(unlisten => unlisten());
    listeners = [];
    window.removeEventListener("focus", connect);
  }

  async function setEnabled(mod: BD2Mod, enabled: boolean) {
    if (!connected.value || pending.value.includes(mod.name)) return;
    pending.value.push(mod.name);
    delete errors.value[mod.name];
    try {
      const result = await invoke<{ mods: BD2Mod[] }>("enable_mod_on_bd2mm", { modName: mod.name, enabled });
      mods.value = result.mods;
    } catch (reason) {
      errors.value[mod.name] = String(reason);
      logMessage(errors.value[mod.name], "error");
    } finally {
      pending.value = pending.value.filter(name => name !== mod.name);
    }
  }

  return { connected, mods, pending, errors, initialize, dispose, setEnabled };
});
