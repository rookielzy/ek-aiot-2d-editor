import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@ek-aiot/2d-editor-react/style.css": fileURLToPath(
        new URL("../../packages/editor-react/style.css", import.meta.url),
      ),
      "@ek-aiot/2d-editor-react": fileURLToPath(
        new URL("../../packages/editor-react/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-core": fileURLToPath(
        new URL("../../packages/editor-core/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-agent-runtime/client": fileURLToPath(
        new URL("../../packages/editor-agent-runtime/src/client/index.ts", import.meta.url),
      ),
    },
    dedupe: ["react", "react-dom"],
  },
  test: {
    environment: "jsdom",
    include: ["src/__tests__/**/*.test.ts", "src/__tests__/**/*.test.tsx"],
    setupFiles: ["src/__tests__/test-setup.ts"],
    passWithNoTests: true,
    clearMocks: true,
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
  },
});
