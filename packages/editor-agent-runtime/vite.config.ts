import { builtinModules } from "node:module";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const EXTERNAL_IDS = new Set([
  ...builtinModules,
  ...builtinModules.map((moduleName) =>
    moduleName.startsWith("node:") ? moduleName : `node:${moduleName}`,
  ),
]);

const LIBRARY_ENTRIES = {
  "client/index": fileURLToPath(new URL("./src/client/index.ts", import.meta.url)),
  protocol: fileURLToPath(new URL("./src/protocol.ts", import.meta.url)),
  "server/node": fileURLToPath(new URL("./src/server/node.ts", import.meta.url)),
  "server/vite": fileURLToPath(new URL("./src/server/vite.ts", import.meta.url)),
  "providers/deepseek": fileURLToPath(new URL("./src/providers/deepseek.ts", import.meta.url)),
};

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: LIBRARY_ENTRIES,
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: (id) =>
        id === "@ek-aiot/2d-editor-core" ||
        id.startsWith("@ek-aiot/2d-editor-core/") ||
        EXTERNAL_IDS.has(id),
    },
  },
});
