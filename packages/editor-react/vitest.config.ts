import { fileURLToPath, URL } from "node:url";
import { defineConfig, mergeConfig } from "vitest/config";

import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    resolve: {
      alias: {
        "@ek-aiot/2d-editor-agent": fileURLToPath(
          new URL("../editor-agent/src/index.ts", import.meta.url),
        ),
        "@ek-aiot/agent-protocol": fileURLToPath(
          new URL("../agent-protocol/src/index.ts", import.meta.url),
        ),
        "@ek-aiot/2d-editor-core": fileURLToPath(
          new URL("../editor-core/src/index.ts", import.meta.url),
        ),
      },
    },
    test: {
      environment: "jsdom",
      testTimeout: 15_000,
      include: ["src/__tests__/**/*.test.ts", "src/__tests__/**/*.test.tsx"],
      setupFiles: ["src/__tests__/test-setup.ts"],
      passWithNoTests: true,
      clearMocks: true,
      restoreMocks: true,
      unstubGlobals: true,
      unstubEnvs: true,
    },
  }),
);
