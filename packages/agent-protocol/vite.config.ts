import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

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
        id === "ajv" ||
        id.startsWith("ajv/") ||
        id === "ajv-formats" ||
        id.startsWith("ajv-formats/"),
    },
  },
});
