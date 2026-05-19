import { builtinModules } from "node:module";
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const EXTERNAL_PACKAGES = [
  "react",
  "react-dom",
  "konva",
  "@ek-aiot/2d-editor-core",
  "@ek-aiot/2d-editor-agent",
];

const EXTERNAL_IDS = new Set([
  ...builtinModules,
  ...builtinModules.map((moduleName) =>
    moduleName.startsWith("node:") ? moduleName : `node:${moduleName}`,
  ),
]);

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: "index",
    },
    rollupOptions: {
      external: (id) => {
        if (EXTERNAL_IDS.has(id)) return true;
        return EXTERNAL_PACKAGES.some(
          (packageName) => id === packageName || id.startsWith(`${packageName}/`),
        );
      },
    },
  },
});
