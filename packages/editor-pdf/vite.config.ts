import { builtinModules } from "node:module";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const EXTERNAL_IDS = new Set([
  ...builtinModules,
  ...builtinModules.map((moduleName) =>
    moduleName.startsWith("node:") ? moduleName : `node:${moduleName}`,
  ),
]);

function isExternalDependency(id: string): boolean {
  return (
    id === "pdfjs-dist" ||
    id.startsWith("pdfjs-dist/") ||
    id === "@ek-aiot/2d-editor-core" ||
    id.startsWith("@ek-aiot/2d-editor-core/") ||
    EXTERNAL_IDS.has(id)
  );
}

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: "index",
    },
    rollupOptions: {
      external: isExternalDependency,
    },
  },
});
