import { defineStore } from "pinia";
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useLogger } from "../composables/useLogger";
import { useAssetLibraryStore } from "./assetLibrary";

import type { BD2ModGroup } from "../utils/modGrouping";

export interface BD2Mod {
  name: string;
  path: string;
  enabled: boolean;
  errors: string[];
  modType?: string | null;
  modGroup?: BD2ModGroup | null;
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

  async function setEnabled(modOrMods: BD2Mod | BD2Mod[], enabled: boolean) {
    const targets = Array.isArray(modOrMods) ? modOrMods : [modOrMods];
    const targetNames = [...new Set(targets.map(mod => mod.name.trim()).filter(Boolean))];
    if (
      !connected.value ||
      targetNames.length === 0 ||
      targetNames.some(name => pending.value.includes(name))
    ) {
      return;
    }
    pending.value.push(...targetNames);
    for (const name of targetNames) {
      delete errors.value[name];
    }
    try {
      const result = await invoke<{ mods: BD2Mod[] }>("enable_mod_on_bd2mm", {
        modName: targetNames.length === 1 ? targetNames[0] : undefined,
        modNames: targetNames,
        enabled,
      });
      mods.value = result.mods;
    } catch (reason) {
      const message = String(reason);
      for (const name of targetNames) {
        errors.value[name] = message;
      }
      logMessage(message, "error");
    } finally {
      pending.value = pending.value.filter(name => !targetNames.includes(name));
    }
  }

  return { connected, mods, pending, errors, initialize, dispose, setEnabled };
});
