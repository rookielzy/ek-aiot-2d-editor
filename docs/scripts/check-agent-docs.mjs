#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

const requiredDocs = [
  "docs/agent-integration.md",
  "docs/agent-runtime-package.md",
  "docs/agent-release-guardrails.md",
  "docs/examples/agent/README.md",
  "docs/examples/agent/snippets.typecheck.ts",
  "docs/examples/agent/tsconfig.json",
  "docs/examples/agent-runtime/README.md",
  "docs/examples/agent-runtime/snippets.typecheck.ts",
  "docs/examples/agent-runtime/tsconfig.json",
  "packages/editor-agent-runtime/README.md",
  "packages/editor-agent-runtime/.env.example",
  "apps/playground/.env.example",
];

const currentDocRoots = [
  "docs/agent-integration.md",
  "docs/agent-runtime-package.md",
  "docs/agent-release-guardrails.md",
  "docs/data-protocol.md",
  "docs/README.md",
  "docs/examples/agent",
  "docs/examples/agent-runtime",
  "packages/editor-core/README.md",
  "packages/editor/README.md",
  "packages/editor-react/README.md",
  "packages/editor-agent-runtime/README.md",
  "packages/editor-agent-runtime/.env.example",
  "apps/playground/README.md",
  "apps/playground/.env.example",
  "apps/react-playground/README.md",
];

const requiredEnvNames = [
  "DEEPSEEK_API_KEY",
  "EK_AGENT_MODEL",
  "EK_AGENT_BASE_URL",
  "EK_AGENT_ENABLE_THINKING",
];

const runtimeFunctions = [
  "createAgentRuntimeClient",
  "createAgentHandler",
  "createNodeAgentHandler",
  "createViteAgentPlugin",
  "createDeepSeekAdapter",
  "resolveDeepSeekServerConfig",
];

const runtimeErrorCodes = [
  "agent_not_configured",
  "agent_runtime_incompatible",
  "agent_unauthorized",
  "provider_timeout",
  "provider_request_failed",
  "provider_invalid_response",
];

const forbiddenRegexes = [
  { label: "OPENAI_API_KEY", regex: /\bOPENAI_API_KEY\b/ },
  { label: "OPENAI_BASE_URL", regex: /\bOPENAI_BASE_URL\b/ },
  { label: "PLAYGROUND_AGENT_*", regex: /\bPLAYGROUND_AGENT_[A-Z0-9_]+\b/ },
  { label: "browser provider env", regex: /\bVITE_(?:DEEPSEEK|OPENAI)_API_KEY\b/ },
  { label: "old Agent package", regex: /@ek-aiot\/2d-editor-agent(?!-runtime)\b/ },
  { label: "reasoning_delta", regex: /\breasoning_delta\b/ },
  { label: "deepseek-reasoner", regex: /\bdeepseek-reasoner\b/ },
];

const sensitiveIntegrationData = [
  { label: "raw reasoning", regex: /\braw reasoning\b/i },
  { label: "raw prompt", regex: /\braw (?:user )?prompts?\b/i },
  { label: "raw provider response", regex: /\braw provider responses?\b/i },
  { label: "reasoning content", regex: /\breasoning content\b/i },
];

function repoPath(relativePath) {
  return path.join(repoRoot, relativePath);
}

function read(relativePath) {
  return readFileSync(repoPath(relativePath), "utf8");
}

function fail(messages) {
  if (messages.length === 0) return;
  console.error(
    ["Agent docs guard failed:", ...messages.map((message) => `- ${message}`)].join("\n"),
  );
  process.exit(1);
}

function listFiles(relativePath) {
  const fullPath = repoPath(relativePath);
  let stat;
  try {
    stat = statSync(fullPath);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
  if (stat.isFile()) return [relativePath];
  if (!stat.isDirectory()) return [];

  const files = [];
  for (const entry of readdirSync(fullPath, { withFileTypes: true })) {
    const child = path.join(relativePath, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(child));
    } else if (entry.isFile() && /\.(?:md|ts|tsx|json|example)$/.test(child)) {
      files.push(child);
    }
  }
  return files;
}

function currentDocFiles() {
  return [...new Set(currentDocRoots.flatMap((entry) => listFiles(entry)))].sort();
}

function targetExists(targetPath) {
  if (existsSync(targetPath)) return true;
  return existsSync(path.join(targetPath, "README.md"));
}

function assertRequiredFiles(messages) {
  for (const relativePath of requiredDocs) {
    if (!existsSync(repoPath(relativePath)))
      messages.push(`Missing required file: ${relativePath}`);
  }
}

function assertLinks(messages, files, fileText) {
  const markdownLinkPattern = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;
  for (const relativePath of files.filter((file) => file.endsWith(".md"))) {
    const text = fileText.get(relativePath) ?? read(relativePath);
    for (const match of text.matchAll(markdownLinkPattern)) {
      const rawTarget = match[1]?.trim();
      if (!rawTarget || rawTarget.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(rawTarget)) {
        continue;
      }
      const [withoutAnchor] = rawTarget.split("#");
      if (!withoutAnchor) continue;
      const normalized = withoutAnchor.replace(/^<|>$/g, "");
      const resolved = path.resolve(path.dirname(repoPath(relativePath)), normalized);
      if (!targetExists(resolved)) {
        messages.push(`${relativePath} has unresolved link: ${rawTarget}`);
      }
    }
  }
}

function assertCurrentEnvNames(messages, fileText) {
  const combined = Array.from(fileText.values()).join("\n");
  for (const name of requiredEnvNames) {
    if (!combined.includes(name)) messages.push(`Current docs/env examples do not mention ${name}`);
  }

  for (const envFile of [
    "packages/editor-agent-runtime/.env.example",
    "apps/playground/.env.example",
  ]) {
    const text = read(envFile);
    for (const name of requiredEnvNames) {
      if (!text.includes(`${name}=`)) messages.push(`${envFile} is missing ${name}=`);
    }
  }
}

function isNegativeSafetyLine(line) {
  return /\b(?:must not|do not|does not|not a channel|not integration data|not expose|not include|not enter|no raw|without exposing|excluded|redacted|sanitized|禁止|不得|不会|不进入|不暴露|不包含|脱敏)\b/i.test(
    line,
  );
}

function assertForbiddenTerms(messages, files, fileText) {
  for (const file of files) {
    const lines = (fileText.get(file) ?? read(file)).split(/\r?\n/);
    lines.forEach((line, index) => {
      const context = [
        lines[index - 1] ?? "",
        line,
        lines[index + 1] ?? "",
        lines[index + 2] ?? "",
      ].join(" ");
      for (const { label, regex } of forbiddenRegexes) {
        if (regex.test(line)) messages.push(`${file}:${index + 1} contains forbidden ${label}`);
      }
      for (const { label, regex } of sensitiveIntegrationData) {
        if (regex.test(line) && !isNegativeSafetyLine(context)) {
          messages.push(`${file}:${index + 1} recommends or exposes ${label}`);
        }
      }
    });
  }
}

function assertPackageScripts(messages) {
  const packageJson = JSON.parse(read("package.json"));
  const scripts = packageJson.scripts ?? {};
  if (!scripts["typecheck:docs"]) messages.push("package.json is missing typecheck:docs");
  if (!scripts["test:docs:agent"]) messages.push("package.json is missing test:docs:agent");
  for (const tsconfig of [
    "docs/examples/react-core/tsconfig.json",
    "docs/examples/agent/tsconfig.json",
    "docs/examples/agent-runtime/tsconfig.json",
  ]) {
    if (!scripts["typecheck:docs"]?.includes(tsconfig)) {
      messages.push(`typecheck:docs does not include ${tsconfig}`);
    }
  }
}

function runtimeSubpathsFromPackageExports() {
  const packageJson = JSON.parse(read("packages/editor-agent-runtime/package.json"));
  const packageName = packageJson.name;
  return Object.keys(packageJson.exports ?? {})
    .filter((subpath) => subpath !== ".")
    .map((subpath) => `${packageName}/${subpath.slice(2)}`);
}

function assertRuntimeContractCoverage(messages, fileText) {
  const docsAndExamples = Array.from(fileText.values()).join("\n");
  for (const subpath of runtimeSubpathsFromPackageExports()) {
    if (!docsAndExamples.includes(subpath))
      messages.push(`Missing documented runtime subpath ${subpath}`);
  }
  for (const functionName of runtimeFunctions) {
    if (!docsAndExamples.includes(functionName))
      messages.push(`Missing documented function ${functionName}`);
  }
  for (const code of runtimeErrorCodes) {
    if (!docsAndExamples.includes(code))
      messages.push(`Missing documented runtime error code ${code}`);
  }

  const sourceText = [
    "packages/editor-agent-runtime/src/server/agentHandler.ts",
    "packages/editor-agent-runtime/src/server/requestGuards.ts",
    "packages/editor-agent-runtime/src/provider/deepseekAdapter.ts",
  ]
    .map((file) => read(file))
    .join("\n");
  for (const code of runtimeErrorCodes) {
    if (!sourceText.includes(code)) messages.push(`Runtime source guard does not cover ${code}`);
  }
}

const messages = [];
const files = currentDocFiles();
const fileText = new Map(files.map((file) => [file, read(file)]));

assertRequiredFiles(messages);
assertLinks(messages, files, fileText);
assertCurrentEnvNames(messages, fileText);
assertForbiddenTerms(messages, files, fileText);
assertPackageScripts(messages);
assertRuntimeContractCoverage(messages, fileText);

fail(messages);
console.log(`Agent docs guard passed (${files.length} current docs/env/example files checked).`);
