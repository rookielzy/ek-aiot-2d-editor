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
        id === "@ek-aiot/agent-protocol" || id.startsWith("@ek-aiot/agent-protocol/"),
    },
  },
});
