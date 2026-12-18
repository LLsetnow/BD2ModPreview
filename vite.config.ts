import { defineConfig } from "vite";
import { localAssets, assetRoot } from './scripts/local-preview-assets.mjs';
import vue from "@vitejs/plugin-vue";

// @ts-expect-error process is a nodejs global
const { TAURI_DEV_HOST: host, VITE_BASE_PATH } = process.env;

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  define: {
    'import.meta.env.VITE_LOCAL_ASSETS': JSON.stringify(Boolean(assetRoot)),
  },
  base: VITE_BASE_PATH || '/',
  plugins: [
    vue(),
    localAssets,
  ],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
