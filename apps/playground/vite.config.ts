import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { playgroundAgentDevServerPlugin } from "./src/agent/server/devServerPlugin";

export default defineConfig({
  plugins: [playgroundAgentDevServerPlugin(), vue(), tailwindcss()],
  resolve: {
    alias: {
      "@ek-aiot/2d-editor": fileURLToPath(
        new URL("../../packages/editor/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-core": fileURLToPath(
        new URL("../../packages/editor-core/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-agent": fileURLToPath(
        new URL("../../packages/editor-agent/src/index.ts", import.meta.url),
      ),
    },
    dedupe: ["vue"],
  },
  server: {
    proxy: {
      "/api/runtime": {
        target: "http://127.0.0.1:5177",
        changeOrigin: true,
      },
    },
    fs: {
      allow: [fileURLToPath(new URL("../../", import.meta.url))],
    },
  },
});
