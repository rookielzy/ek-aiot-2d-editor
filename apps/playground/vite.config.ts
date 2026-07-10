import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv, type Plugin } from "vite";

const localDemoTrustedHosts = ["localhost", "127.0.0.1", "[::1]"];

function createAgentRuntimeDevPlugin(env: Readonly<Record<string, string>>): Plugin {
  return {
    name: "playground-agent-runtime-dev",
    async configureServer(server) {
      const [nodeRuntime, viteRuntime, deepseekRuntime] = await Promise.all([
        import("@ek-aiot/2d-editor-agent-runtime/server/node"),
        import("@ek-aiot/2d-editor-agent-runtime/server/vite"),
        import("@ek-aiot/2d-editor-agent-runtime/providers/deepseek"),
      ]);
      const handler = nodeRuntime.createAgentHandler({
        provider: deepseekRuntime.createDeepSeekAdapter({
          config: deepseekRuntime.resolveDeepSeekServerConfig({ env }),
        }),
        requestPolicy: {
          environment: "development",
          trustedHosts: localDemoTrustedHosts,
          rateLimit: {
            maxRequests: 20,
            windowMs: 60_000,
            maxEntries: 128,
          },
          localDemo: {
            enabled: true,
            allowUnauthenticatedDev: true,
          },
        },
      });
      const runtimePlugin = viteRuntime.createViteAgentPlugin({ handler });
      if (typeof runtimePlugin.configureServer !== "function") {
        throw new TypeError(
          "The agent runtime Vite plugin must expose a configureServer function.",
        );
      }
      Reflect.apply(runtimePlugin.configureServer, this, [server]);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [vue(), tailwindcss(), createAgentRuntimeDevPlugin(env)],
    resolve: {
      alias: {
        "@ek-aiot/2d-editor": fileURLToPath(
          new URL("../../packages/editor/src/index.ts", import.meta.url),
        ),
        "@ek-aiot/2d-editor-core": fileURLToPath(
          new URL("../../packages/editor-core/src/index.ts", import.meta.url),
        ),
        "@ek-aiot/2d-editor-agent-runtime/client": fileURLToPath(
          new URL("../../packages/editor-agent-runtime/src/client/index.ts", import.meta.url),
        ),
      },
      dedupe: ["vue"],
    },
    server: {
      proxy: {
        "/api/runtime": {
          target: "http://127.0.0.1:5177",
          changeOrigin: true,
        },
      },
      fs: {
        allow: [fileURLToPath(new URL("../../", import.meta.url))],
      },
    },
  };
});
