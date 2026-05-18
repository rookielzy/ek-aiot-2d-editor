import { defineConfig, mergeConfig } from "vitest/config";

import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["src/__tests__/**/*.test.ts", "src/agent/__tests__/**/*.test.ts"],
      setupFiles: ["src/__tests__/test-setup.ts"],
      passWithNoTests: true,
      clearMocks: true,
      restoreMocks: true,
      unstubGlobals: true,
      unstubEnvs: true,
    },
  }),
);
