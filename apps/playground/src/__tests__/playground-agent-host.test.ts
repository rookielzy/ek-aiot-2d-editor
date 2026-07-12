import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentRuntimeClient,
  type AgentRuntimeProposeResponse,
} from "@ek-aiot/2d-editor-core";
import { createPinia } from "pinia";
import { createApp, defineComponent, h, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

type CapturedShellProps = {
  agentRuntime?: AgentRuntimeClient | null;
  agentTarget?: unknown;
  storeId?: string;
};

type BrowserSourceFile = {
  file: string;
  source: string;
};

type ImportReference = {
  file: string;
  specifier: string;
};

const agentRuntimePackage = "@ek-aiot/2d-editor-agent-runtime";
const browserSourceExtensions = new Set([".ts", ".vue"]);
const forbiddenProviderPackageImports = [
  "ai",
  "@ai-sdk/openai",
  "@ai-sdk/anthropic",
  "@ai-sdk/provider",
  "@ai-sdk/provider-utils",
  "@langchain/core",
  "@langchain/langgraph",
  "@modelcontextprotocol/sdk",
  "openai",
  "@anthropic-ai/sdk",
  "deepseek",
];
const forbiddenProviderPackagePrefixes = ["@ai-sdk/", "@langchain/", "@modelcontextprotocol/"];
const browserProviderEnvReferencePattern =
  /\bVITE_(?:DEEPSEEK|OPENAI|ANTHROPIC|AI|MCP|AGENT)[A-Z0-9_]*\b/g;
const importReferencePatterns = [
  /\bimport\s+(?:type\s+)?[^;"']*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|{[^;"']*?})\s+from\s+["']([^"']+)["']/g,
];

const mocked = vi.hoisted(() => {
  const response = {
    agentRuntimeProtocolVersion: 1,
    canvasIntentIrVersion: 1,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [],
  } satisfies AgentRuntimeProposeResponse;
  const runtime = {
    propose: vi.fn(async () => response),
  } satisfies AgentRuntimeClient;

  return {
    capturedShellProps: [] as CapturedShellProps[],
    createAgentRuntimeClient: vi.fn(() => runtime),
    runtime,
  };
});

vi.mock("@ek-aiot/2d-editor-agent-runtime/client", () => ({
  createAgentRuntimeClient: mocked.createAgentRuntimeClient,
}));

vi.mock("@ek-aiot/2d-editor", () => {
  const EditorShell = defineComponent({
    name: "MockAgentEditorShell",
    props: {
      agentRuntime: { type: Object, default: null },
      agentTarget: { type: Object, default: null },
      storeId: { type: String, required: true },
    },
    setup(props) {
      mocked.capturedShellProps.push(props);
      return () =>
        h("div", {
          "data-testid": "agent-editor-shell",
          "data-store-id": props.storeId,
        });
    },
  });

  const createEditorStore = () => () => ({
    addDemoNode: vi.fn(),
    exportDocument: vi.fn(() => ({
      schemaVersion: 1,
      canvas: {
        sizeMode: "fixed",
        fixedSize: { width: 1024, height: 768 },
        backgroundColor: "#ffffff",
        grid: { enabled: true, size: 20, color: "#e2e8f0", opacity: 0.5, strokeWidth: 1 },
      },
      nodes: [],
    })),
    selectedNodeIds: [],
    runtimeDatasets: [],
  });

  return {
    createEditorStore,
    EditorShell,
    EditorLayout: { FULL: "full", CANVAS_ONLY: "canvas-only" },
    EditorLocale: { ZH_CN: "zh-CN", EN_US: "en-US" },
    EditorMode: { EDIT: "edit", PREVIEW: "preview", DISPLAY: "display" },
    EditorThemeMode: { SYSTEM: "system", LIGHT: "light", DARK: "dark" },
    MaterialCategory: { HVAC: "hvac", SENSOR: "sensor", BASIC_SHAPE: "basic_shape" },
    MaterialMergeStrategy: { APPEND: "append", REPLACE: "replace" },
  };
});

import App from "../App.vue";

function toPosixPath(filePath: string): string {
  return filePath.split("\\").join("/");
}

function isProductionBrowserSourceFile(filePath: string): boolean {
  const normalized = toPosixPath(filePath);

  return (
    !normalized.includes("/__tests__/") &&
    !/\.(?:test|spec)\.[^.]+$/.test(normalized) &&
    !normalized.endsWith(".d.ts") &&
    browserSourceExtensions.has(extname(normalized))
  );
}

async function collectProductionBrowserSourcePaths(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const nestedFiles = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = join(root, entry.name);
      if (entry.isDirectory()) return collectProductionBrowserSourcePaths(entryPath);
      return isProductionBrowserSourceFile(entryPath) ? [entryPath] : [];
    }),
  );

  return nestedFiles.flat().sort();
}

async function collectProductionBrowserSources(root: string): Promise<BrowserSourceFile[]> {
  const filePaths = await collectProductionBrowserSourcePaths(root);

  return Promise.all(
    filePaths.map(async (filePath) => ({
      file: toPosixPath(relative(root, filePath)),
      source: await readFile(filePath, "utf8"),
    })),
  );
}

function extractImportReferences(file: string, source: string): ImportReference[] {
  const references: ImportReference[] = [];

  for (const pattern of importReferencePatterns) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      references.push({ file, specifier: match[1] ?? "" });
    }
  }

  return references;
}

function collectImportReferences(sources: BrowserSourceFile[]): ImportReference[] {
  return sources.flatMap(({ file, source }) => extractImportReferences(file, source));
}

function matchesPackageImport(specifier: string, packageName: string): boolean {
  return specifier === packageName || specifier.startsWith(`${packageName}/`);
}

function describeForbiddenBrowserImport(specifier: string): string | null {
  if (matchesPackageImport(specifier, agentRuntimePackage)) {
    return specifier === `${agentRuntimePackage}/client`
      ? null
      : "browser source may only import agent runtime through /client";
  }

  const forbiddenPackage = forbiddenProviderPackageImports.find((packageName) =>
    matchesPackageImport(specifier, packageName),
  );
  if (forbiddenPackage) return `browser source must not import ${forbiddenPackage}`;

  const forbiddenPrefix = forbiddenProviderPackagePrefixes.find((prefix) =>
    specifier.startsWith(prefix),
  );
  if (forbiddenPrefix) return `browser source must not import ${forbiddenPrefix} packages`;

  if (/(^|\/)(?:server|providers)(?:\/|$)/i.test(specifier)) {
    return "browser source must not import server/provider subpaths";
  }

  return null;
}

function collectBrowserBoundaryViolations(sources: BrowserSourceFile[]): string[] {
  const importViolations = collectImportReferences(sources).flatMap(({ file, specifier }) => {
    const reason = describeForbiddenBrowserImport(specifier);
    return reason ? [`${file}: ${specifier} (${reason})`] : [];
  });
  const envViolations = sources.flatMap(({ file, source }) =>
    Array.from(new Set(source.match(browserProviderEnvReferencePattern) ?? [])).map(
      (name) => `${file}: ${name} (browser source must not reference provider Vite env vars)`,
    ),
  );

  return [...importViolations, ...envViolations];
}

function createProposalResponseRequest() {
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    userPrompt: "Create a pump station.",
    context: {},
  } as Parameters<AgentRuntimeClient["propose"]>[0];
}

describe("playground agent runtime host", () => {
  it("injects one browser runtime client and an explicit demo target into every active shell", async () => {
    mocked.capturedShellProps.length = 0;
    mocked.createAgentRuntimeClient.mockClear();
    mocked.runtime.propose.mockClear();

    const root = document.createElement("div");
    document.body.appendChild(root);
    const app = createApp(App);
    app.use(createPinia());
    app.mount(root);

    try {
      await nextTick();

      expect(mocked.createAgentRuntimeClient).toHaveBeenCalledWith({
        endpoint: "/api/agent/propose",
      });
      expect(mocked.capturedShellProps).toHaveLength(1);
      expect(mocked.capturedShellProps[0]).toMatchObject({
        agentRuntime: mocked.runtime,
        agentTarget: {
          kind: "rect",
          rect: { x: 0, y: 0, width: 1024, height: 768 },
        },
        storeId: "playground-main",
      });

      const controlsButton = Array.from(root.querySelectorAll("button")).find((button) =>
        button.textContent?.includes("Playground 控制"),
      );
      if (!controlsButton) throw new Error("Playground controls button was not rendered.");
      controlsButton.click();
      await nextTick();

      const multiInstanceLabel = Array.from(root.querySelectorAll("label")).find((label) =>
        label.textContent?.includes("multi-instance"),
      );
      const multiInstanceInput =
        multiInstanceLabel?.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (!multiInstanceInput) throw new Error("Multi-instance control was not rendered.");
      multiInstanceInput.checked = true;
      multiInstanceInput.dispatchEvent(new Event("change"));
      await nextTick();

      const multiInstanceShells = mocked.capturedShellProps.filter(
        (props) => props.storeId === "playground-a" || props.storeId === "playground-b",
      );
      expect(multiInstanceShells).toHaveLength(2);
      for (const shellProps of multiInstanceShells) {
        expect(shellProps).toMatchObject({
          agentRuntime: mocked.runtime,
          agentTarget: {
            kind: "rect",
            rect: { x: 0, y: 0, width: 1024, height: 768 },
          },
        });
      }

      await expect(
        mocked.capturedShellProps[0]?.agentRuntime?.propose(createProposalResponseRequest()),
      ).resolves.toMatchObject({
        agentRuntimeProtocolVersion,
        canvasIntentIrVersion,
        candidateIntents: [],
        errors: [],
      });
      expect(mocked.runtime.propose).toHaveBeenCalledTimes(1);
    } finally {
      app.unmount();
    }
  });

  it("keeps server/provider setup out of the browser host and isolates dev-server loading", async () => {
    const [
      packageJson,
      viteConfig,
      vitestConfig,
      appTsconfig,
      nodeTsconfig,
      browserSources,
      readme,
      env,
    ] = await Promise.all([
      readFile(join(process.cwd(), "package.json"), "utf8"),
      readFile(join(process.cwd(), "vite.config.ts"), "utf8"),
      readFile(join(process.cwd(), "vitest.config.ts"), "utf8"),
      readFile(join(process.cwd(), "tsconfig.app.json"), "utf8"),
      readFile(join(process.cwd(), "tsconfig.node.json"), "utf8"),
      collectProductionBrowserSources(join(process.cwd(), "src")),
      readFile(join(process.cwd(), "README.md"), "utf8"),
      readFile(join(process.cwd(), ".env.example"), "utf8"),
    ]);
    const manifest = JSON.parse(packageJson) as {
      dependencies?: Record<string, string>;
      scripts?: Record<string, string>;
    };

    expect(manifest.dependencies?.["@ek-aiot/2d-editor-agent-runtime"]).toBe("workspace:*");
    expect(manifest.scripts?.predev).toContain("@ek-aiot/2d-editor-agent-runtime...");
    expect(manifest.scripts?.predev).toContain("build");

    expect(collectImportReferences(browserSources).map(({ specifier }) => specifier)).toContain(
      `${agentRuntimePackage}/client`,
    );
    expect(collectBrowserBoundaryViolations(browserSources)).toEqual([]);

    expect(viteConfig).toContain('loadEnv(mode, process.cwd(), "")');
    expect(viteConfig).toContain("async configureServer");
    expect(viteConfig).toContain('import("@ek-aiot/2d-editor-agent-runtime/server/node")');
    expect(viteConfig).toContain('import("@ek-aiot/2d-editor-agent-runtime/server/vite")');
    expect(viteConfig).toContain('import("@ek-aiot/2d-editor-agent-runtime/providers/deepseek")');
    expect(viteConfig).toContain("localDemo");
    expect(viteConfig).toContain("allowUnauthenticatedDev: true");
    expect(viteConfig).toContain("trustedHosts");
    expect(viteConfig).not.toContain("VITE_DEEPSEEK_API_KEY");
    expect(viteConfig).not.toMatch(/^\s*define\s*:/m);

    expect(vitestConfig).not.toContain("mergeConfig");
    expect(vitestConfig).not.toContain('from "./vite.config"');
    expect(vitestConfig).toContain('"@ek-aiot/2d-editor-agent-runtime/client"');
    expect(appTsconfig).toContain('"@ek-aiot/2d-editor-agent-runtime/client"');
    expect(appTsconfig).not.toMatch(/agent-runtime\/server|agent-runtime\/providers/);
    expect(nodeTsconfig).toContain('"@ek-aiot/2d-editor-agent-runtime/server/node"');
    expect(nodeTsconfig).toContain('"@ek-aiot/2d-editor-agent-runtime/server/vite"');
    expect(nodeTsconfig).not.toContain("src/agent/");

    for (const name of [
      "DEEPSEEK_API_KEY",
      "EK_AGENT_MODEL",
      "EK_AGENT_BASE_URL",
      "EK_AGENT_ENABLE_THINKING",
    ]) {
      expect(readme).toContain(name);
      expect(env).toContain(`${name}=`);
    }
    expect(readme).toContain("agent_not_configured");
    expect(readme).toContain("@ek-aiot/2d-editor-agent-runtime/client");
    expect(readme).not.toMatch(
      /OPENAI_API_KEY|OPENAI_BASE_URL|PLAYGROUND_AGENT_|reasoning_delta|deepseek-reasoner/,
    );
    expect(env).not.toMatch(
      /OPENAI_API_KEY|OPENAI_BASE_URL|PLAYGROUND_AGENT_|VITE_(?:DEEPSEEK|OPENAI)_API_KEY/,
    );
  });
});
