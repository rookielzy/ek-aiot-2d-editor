import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const EXTERNAL_PACKAGES = [
  "vue",
  "pinia",
  "konva",
  "@lucide/vue",
  "@ek-aiot/2d-editor-agent",
  "@ek-aiot/agent-protocol",
  "@ek-aiot/2d-editor-core",
  "dompurify",
  "markdown-it",
];

export default defineConfig({
  plugins: [vue()],
  publicDir: false,
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: "index",
    },
    rollupOptions: {
      external: (id) =>
        EXTERNAL_PACKAGES.some(
          (packageName) => id === packageName || id.startsWith(`${packageName}/`),
        ),
    },
  },
});
