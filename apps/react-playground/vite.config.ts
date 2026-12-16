import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const agentServerProxyTarget =
  process.env.AGENT_SERVER_PROXY_TARGET?.trim() || "http://127.0.0.1:5178";
const agentDevUserId = process.env.AGENT_DEV_USER_ID?.trim() || "playground-dev";
const dataSourceServerProxyTarget =
  process.env.DATA_SOURCE_SERVER_PROXY_TARGET?.trim() || "http://127.0.0.1:4310";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@ek-aiot/agent-protocol": fileURLToPath(
        new URL("../../packages/agent-protocol/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-agent": fileURLToPath(
        new URL("../../packages/editor-agent/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-react/style.css": fileURLToPath(
        new URL("../../packages/editor-react/dist/style.css", import.meta.url),
      ),
      "@ek-aiot/2d-editor-react": fileURLToPath(
        new URL("../../packages/editor-react/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-react-packaged/style.css": fileURLToPath(
        new URL("../../packages/editor-react/dist/style.css", import.meta.url),
      ),
      "@ek-aiot/2d-editor-react-packaged": fileURLToPath(
        new URL("../../packages/editor-react/dist/index.js", import.meta.url),
      ),
      "@ek-aiot/2d-editor-core": fileURLToPath(
        new URL("../../packages/editor-core/src/index.ts", import.meta.url),
      ),
      "@ek-aiot/2d-editor-pdf": fileURLToPath(
        new URL("../../packages/editor-pdf/src/index.ts", import.meta.url),
      ),
    },
    dedupe: ["react", "react-dom"],
  },
  server: {
    proxy: {
      "/api/agent": {
        target: agentServerProxyTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/agent/, ""),
        configure: (proxy) => {
          proxy.on("proxyReq", (proxyReq) => {
            proxyReq.setHeader("x-authenticated-user-id", agentDevUserId);
          });
        },
      },
      "/local-api": {
        target: dataSourceServerProxyTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/local-api/, ""),
      },
    },
    fs: {
      allow: [fileURLToPath(new URL("../../", import.meta.url))],
    },
  },
});
