import { builtinModules } from "node:module";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const EXTERNAL_IDS = new Set([
  ...builtinModules,
  ...builtinModules.map((moduleName) =>
    moduleName.startsWith("node:") ? moduleName : `node:${moduleName}`,
  ),
]);

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: "index",
    },
    rollupOptions: {
      external: (id) =>
        id === "@ek-aiot/2d-editor-agent" ||
        id === "@ek-aiot/2d-editor-core" ||
        id.startsWith("@modelcontextprotocol/sdk") ||
        id === "zod" ||
        EXTERNAL_IDS.has(id),
    },
  },
});
