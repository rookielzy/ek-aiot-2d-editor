import { fileURLToPath, URL } from "node:url";
import { defineConfig, mergeConfig } from "vitest/config";

import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    resolve: {
      alias: {
        "@ek-aiot/2d-editor-core": fileURLToPath(
          new URL("../editor-core/src/index.ts", import.meta.url),
        ),
      },
    },
    test: {
      environment: "node",
      include: ["src/**/__tests__/**/*.test.ts"],
      passWithNoTests: true,
      clearMocks: true,
      restoreMocks: true,
      unstubGlobals: true,
      unstubEnvs: true,
    },
  }),
);
