import { fileURLToPath, URL } from "node:url";
import { defineConfig, mergeConfig } from "vitest/config";

import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    resolve: {
      alias: {
        "@ek-aiot/agent-protocol": fileURLToPath(
          new URL("../agent-protocol/src/index.ts", import.meta.url),
        ),
      },
    },
    test: {
      environment: "node",
      include: ["src/__tests__/**/*.test.ts"],
      clearMocks: true,
      restoreMocks: true,
    },
  }),
);
