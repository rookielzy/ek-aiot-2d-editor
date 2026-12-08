import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      "@ek-aiot/agent-protocol": fileURLToPath(
        new URL("../../packages/agent-protocol/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-agent": fileURLToPath(
        new URL("../../packages/editor-agent/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor/style.css": fileURLToPath(
        new URL("../../packages/editor/dist/style.css", import.meta.url),
      ),
      "@ek-aiot/2d-editor": fileURLToPath(
        new URL("../../packages/editor/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-packaged/style.css": fileURLToPath(
        new URL("../../packages/editor/dist/style.css", import.meta.url),
      ),
      "@ek-aiot/2d-editor-packaged": fileURLToPath(
        new URL("../../packages/editor/dist/index.js", import.meta.url),
      ),
      "@ek-aiot/2d-editor-core": fileURLToPath(
        new URL("../../packages/editor-core/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-pdf": fileURLToPath(
        new URL("../../packages/editor-pdf/src/index.ts", import.meta.url),
      ),
    },
    dedupe: ["vue"],
  },
  server: {
    proxy: {
      "/api/agent": {
        target: "http://127.0.0.1:5178",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/agent/, ""),
      },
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
