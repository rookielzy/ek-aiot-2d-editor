#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const defaultRepoRoot = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));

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

const requiredRuntimeFunctionImports = [
  { name: "createAgentRuntimeClient", subpath: "/client" },
  { name: "createAgentHandler", subpath: "/server/node" },
  { name: "createNodeAgentHandler", subpath: "/server/node" },
  { name: "createViteAgentPlugin", subpath: "/server/vite" },
  { name: "createDeepSeekAdapter", subpath: "/providers/deepseek" },
  { name: "resolveDeepSeekServerConfig", subpath: "/providers/deepseek" },
];

const runtimeErrorCodes = [
  "agent_not_configured",
  "agent_runtime_incompatible",
  "agent_unauthorized",
  "provider_timeout",
  "provider_request_failed",
  "provider_invalid_response",
];

const runtimeSourceGuardFiles = [
  "packages/editor-agent-runtime/src/server/agentHandler.ts",
  "packages/editor-agent-runtime/src/server/requestGuards.ts",
  "packages/editor-agent-runtime/src/provider/deepseekAdapter.ts",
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
  { label: "unsafe field rawPrompt", regex: /\brawPrompts?\b/ },
  { label: "unsafe field raw_prompt", regex: /\braw_prompts?\b/ },
  { label: "unsafe field rawProviderResponse", regex: /\brawProviderResponses?\b/ },
  { label: "unsafe field raw_provider_response", regex: /\braw_provider_responses?\b/ },
  { label: "unsafe field rawReasoning", regex: /\brawReasoning\b/ },
  { label: "unsafe field raw_reasoning", regex: /\braw_reasoning\b/ },
  { label: "unsafe field reasoningContent", regex: /\breasoningContent\b/ },
  { label: "unsafe field reasoning_content", regex: /\breasoning_content\b/ },
];

function repoPath(root, relativePath) {
  return path.join(root, relativePath);
}

function read(root, relativePath) {
  return readFileSync(repoPath(root, relativePath), "utf8");
}

function readIfExists(root, relativePath) {
  try {
    return read(root, relativePath);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

function readJson(root, relativePath, messages) {
  const text = readIfExists(root, relativePath);
  if (!text) {
    messages.push(`${relativePath} is missing`);
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    messages.push(`${relativePath} is not valid JSON`);
    return {};
  }
}

function fail(messages) {
  if (messages.length === 0) return;
  console.error(
    ["Agent docs guard failed:", ...messages.map((message) => `- ${message}`)].join("\n"),
  );
  process.exit(1);
}

function listFiles(root, relativePath) {
  const fullPath = repoPath(root, relativePath);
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
    const child = path.posix.join(relativePath, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(root, child));
    } else if (entry.isFile() && /\.(?:md|ts|tsx|json|example)$/.test(child)) {
      files.push(child);
    }
  }
  return files;
}

function currentDocFiles(root) {
  return [...new Set(currentDocRoots.flatMap((entry) => listFiles(root, entry)))].sort();
}

function targetExists(targetPath) {
  if (existsSync(targetPath)) return true;
  return existsSync(path.join(targetPath, "README.md"));
}

function assertRequiredFiles(root, messages) {
  for (const relativePath of requiredDocs) {
    if (!existsSync(repoPath(root, relativePath))) {
      messages.push(`Missing required file: ${relativePath}`);
    }
  }
}

function assertLinks(root, messages, files, fileText) {
  const markdownLinkPattern = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;
  for (const relativePath of files.filter((file) => file.endsWith(".md"))) {
    const text = fileText.get(relativePath) ?? readIfExists(root, relativePath);
    for (const match of text.matchAll(markdownLinkPattern)) {
      const rawTarget = match[1]?.trim();
      if (!rawTarget || rawTarget.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(rawTarget)) {
        continue;
      }
      const [withoutAnchor] = rawTarget.split("#");
      if (!withoutAnchor) continue;
      const normalized = withoutAnchor.replace(/^<|>$/g, "");
      const resolved = path.resolve(path.dirname(repoPath(root, relativePath)), normalized);
      if (!targetExists(resolved)) {
        messages.push(`${relativePath} has unresolved link: ${rawTarget}`);
      }
    }
  }
}

function looksLikeLocalMarkdownPath(value) {
  return (
    value.startsWith("./") ||
    value.startsWith("../") ||
    /^(?:docs|packages|apps)\//.test(value) ||
    /^[A-Za-z0-9_.-]+\.md(?:#[^\s`]+)?$/.test(value)
  );
}

function assertBacktickedLocalMarkdownPaths(root, messages, files, fileText) {
  const backtickedMarkdownPathPattern = /`([^`\n]+\.md(?:#[^\s`]+)?)`/g;
  for (const relativePath of files.filter((file) => file.endsWith(".md"))) {
    const lines = (fileText.get(relativePath) ?? readIfExists(root, relativePath)).split(/\r?\n/);
    let inCodeFence = false;
    lines.forEach((line, index) => {
      if (/^\s*(?:```|~~~)/.test(line)) {
        inCodeFence = !inCodeFence;
        return;
      }
      if (inCodeFence) return;

      for (const match of line.matchAll(backtickedMarkdownPathPattern)) {
        const rawTarget = match[1]?.trim().replace(/^<|>$/g, "");
        if (!rawTarget) continue;
        const [withoutAnchor] = rawTarget.split("#");
        if (
          !withoutAnchor ||
          !withoutAnchor.endsWith(".md") ||
          !looksLikeLocalMarkdownPath(rawTarget)
        ) {
          continue;
        }

        const resolved = /^(?:docs|packages|apps)\//.test(withoutAnchor)
          ? repoPath(root, withoutAnchor)
          : path.resolve(path.dirname(repoPath(root, relativePath)), withoutAnchor);
        if (!existsSync(resolved)) {
          messages.push(
            `${relativePath}:${index + 1} has unresolved backticked markdown path: ${rawTarget}`,
          );
        }
      }
    });
  }
}

function assertCurrentEnvNames(root, messages, fileText) {
  const combined = Array.from(fileText.values()).join("\n");
  for (const name of requiredEnvNames) {
    if (!combined.includes(name)) messages.push(`Current docs/env examples do not mention ${name}`);
  }

  for (const envFile of [
    "packages/editor-agent-runtime/.env.example",
    "apps/playground/.env.example",
  ]) {
    const text = readIfExists(root, envFile);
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

function listItemStart(line) {
  return /^(\s*)(?:[-*+]|\d+[.)])\s+/.exec(line);
}

function isStructuralMarkdownLine(line) {
  return line.trim() === "" || /^\s*(?:#{1,6}\s|```|~~~)/.test(line);
}

function logicalSafetyScopeForMatch(lines, lineIndex, matchIndex) {
  let listStart = -1;
  for (let cursor = lineIndex; cursor >= 0; cursor -= 1) {
    const line = lines[cursor] ?? "";
    if (line.trim() === "") break;
    if (listItemStart(line)) {
      listStart = cursor;
      break;
    }
  }

  if (listStart >= 0) {
    let listEnd = listStart;
    for (let cursor = listStart + 1; cursor < lines.length; cursor += 1) {
      const line = lines[cursor] ?? "";
      if (line.trim() === "" || listItemStart(line)) break;
      listEnd = cursor;
    }
    return lines.slice(listStart, listEnd + 1).join(" ");
  }

  let blockStart = lineIndex;
  while (blockStart > 0 && !isStructuralMarkdownLine(lines[blockStart - 1] ?? "")) {
    if (listItemStart(lines[blockStart - 1] ?? "")) break;
    blockStart -= 1;
  }

  let blockEnd = lineIndex;
  while (blockEnd + 1 < lines.length && !isStructuralMarkdownLine(lines[blockEnd + 1] ?? "")) {
    if (listItemStart(lines[blockEnd + 1] ?? "")) break;
    blockEnd += 1;
  }

  const blockLines = lines.slice(blockStart, blockEnd + 1);
  const lineOffsets = [];
  let cursor = 0;
  for (const line of blockLines) {
    lineOffsets.push(cursor);
    cursor += line.length + 1;
  }

  const localLineIndex = lineIndex - blockStart;
  const blockText = blockLines.join(" ");
  const matchOffset = (lineOffsets[localLineIndex] ?? 0) + matchIndex;
  const beforeMatch = blockText.slice(0, matchOffset);
  const afterMatch = blockText.slice(matchOffset);
  const previousSentenceEnd = Math.max(
    beforeMatch.lastIndexOf("."),
    beforeMatch.lastIndexOf("!"),
    beforeMatch.lastIndexOf("?"),
    beforeMatch.lastIndexOf("。"),
    beforeMatch.lastIndexOf("！"),
    beforeMatch.lastIndexOf("？"),
  );
  const sentenceStart = previousSentenceEnd >= 0 ? previousSentenceEnd + 1 : 0;
  const nextSentenceEndMatch = /[.!?。！？]/.exec(afterMatch);
  const sentenceEnd =
    nextSentenceEndMatch && nextSentenceEndMatch.index !== undefined
      ? matchOffset + nextSentenceEndMatch.index + 1
      : blockText.length;

  return blockText.slice(sentenceStart, sentenceEnd).trim();
}

function regexMatches(line, regex) {
  const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
  return [...line.matchAll(new RegExp(regex.source, flags))];
}

function assertForbiddenTerms(root, messages, files, fileText) {
  for (const file of files) {
    const lines = (fileText.get(file) ?? readIfExists(root, file)).split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const { label, regex } of forbiddenRegexes) {
        if (regex.test(line)) messages.push(`${file}:${index + 1} contains forbidden ${label}`);
      }
      for (const { label, regex } of sensitiveIntegrationData) {
        const hasUnsafePositiveUse = regexMatches(line, regex).some((match) => {
          const context = logicalSafetyScopeForMatch(lines, index, match.index ?? 0);
          return !isNegativeSafetyLine(context);
        });
        if (hasUnsafePositiveUse) {
          messages.push(`${file}:${index + 1} recommends or exposes ${label}`);
        }
      }
    });
  }
}

function assertPackageScripts(root, messages) {
  const packageJson = readJson(root, "package.json", messages);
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

function runtimeContractFromPackageExports(root, messages) {
  const packageJson = readJson(root, "packages/editor-agent-runtime/package.json", messages);
  const packageName = packageJson.name;
  if (typeof packageName !== "string" || !packageName) {
    messages.push("packages/editor-agent-runtime/package.json is missing name");
    return { packageName: "", subpaths: [] };
  }

  return {
    packageName,
    subpaths: Object.keys(packageJson.exports ?? {})
      .filter((subpath) => subpath !== ".")
      .map((subpath) => `${packageName}/${subpath.slice(2)}`),
  };
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (text.charCodeAt(cursor) === 10) line += 1;
  }
  return line;
}

function extractNamedImports(clause, declarationTypeOnly) {
  const namedImportMatch = /\{([\s\S]*?)\}/.exec(clause);
  if (!namedImportMatch) return [];

  return namedImportMatch[1]
    .split(",")
    .map((rawPart) => rawPart.trim())
    .filter(Boolean)
    .map((rawPart) => {
      let part = rawPart
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/g, "")
        .trim();
      let typeOnly = declarationTypeOnly;
      if (part.startsWith("type ")) {
        typeOnly = true;
        part = part.slice("type ".length).trim();
      }
      const [name] = part.split(/\s+as\s+/i);
      return { name: name?.trim() ?? "", typeOnly };
    })
    .filter(({ name }) => /^[A-Za-z_$][\w$]*$/.test(name));
}

function collectStaticImportDeclarations(text) {
  const pattern =
    /\b(?<kind>import|export)\s+(?<typeOnly>type\s+)?(?<clause>[\s\S]*?)\s+from\s*["'](?<specifier>[^"']+)["']/g;
  return [...text.matchAll(pattern)].map((match) => {
    const declarationTypeOnly = Boolean(match.groups?.typeOnly);
    const clause = match.groups?.clause ?? "";
    return {
      line: lineNumberAt(text, match.index ?? 0),
      namedImports: extractNamedImports(clause, declarationTypeOnly),
      specifier: match.groups?.specifier ?? "",
      typeOnly: declarationTypeOnly,
    };
  });
}

function collectImportSpecifiers(text) {
  const staticDeclarations = collectStaticImportDeclarations(text).map(({ line, specifier }) => ({
    line,
    specifier,
  }));
  const patterns = [/\bimport\s*["']([^"']+)["']/g, /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g];
  const specifiers = [];
  const seen = new Set();

  for (const { line, specifier } of staticDeclarations) {
    const key = `${line}:${specifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    specifiers.push({ line, specifier });
  }

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier) continue;
      const key = `${match.index}:${specifier}`;
      if (seen.has(key)) continue;
      seen.add(key);
      specifiers.push({
        specifier,
        line: lineNumberAt(text, match.index ?? 0),
      });
    }
  }

  return specifiers.sort((left, right) => left.line - right.line);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectDocumentedRuntimeSubpaths(root, files, fileText, packageName) {
  if (!packageName) return [];
  const pattern = new RegExp(`${escapeRegExp(packageName)}\\/[A-Za-z0-9_/-]+`, "g");
  const mentions = [];

  for (const file of files.filter((candidate) => candidate.endsWith(".md"))) {
    const text = fileText.get(file) ?? readIfExists(root, file);
    for (const match of text.matchAll(pattern)) {
      mentions.push({
        file,
        line: lineNumberAt(text, match.index ?? 0),
        specifier: match[0].replace(/\/+$/, ""),
      });
    }
  }

  return mentions;
}

function isDocsExampleTypeScriptSnippet(file) {
  return /^docs\/examples\/agent(?:-runtime)?\/.*\.tsx?$/.test(file);
}

function isBrowserAgentExampleFile(file) {
  return (
    file.startsWith("docs/examples/agent/") &&
    /\.(?:md|ts|tsx)$/.test(file) &&
    !file.startsWith("docs/examples/agent-runtime/")
  );
}

function providerSdkPackageName(specifier) {
  if (specifier.startsWith("@")) return specifier.split("/").slice(0, 2).join("/");
  return specifier.split("/")[0] ?? specifier;
}

function isForbiddenBrowserAgentImport(specifier) {
  if (/^@ek-aiot\/2d-editor-agent-runtime\/(?:server|providers)(?:\/|$)/.test(specifier)) {
    return true;
  }

  const packageName = providerSdkPackageName(specifier);
  return (
    packageName === "ai" ||
    packageName === "openai" ||
    packageName === "deepseek" ||
    packageName === "@anthropic-ai/sdk" ||
    packageName === "@modelcontextprotocol/sdk" ||
    packageName.startsWith("@ai-sdk/") ||
    packageName.startsWith("@langchain/") ||
    packageName === "langchain"
  );
}

function assertBrowserAgentExamplesStayClientOnly(root, messages, files, fileText) {
  for (const file of files.filter(isBrowserAgentExampleFile)) {
    const text = fileText.get(file) ?? readIfExists(root, file);
    for (const { specifier, line } of collectImportSpecifiers(text)) {
      if (isForbiddenBrowserAgentImport(specifier)) {
        messages.push(`${file}:${line} browser agent example imports forbidden ${specifier}`);
      }
    }
  }
}

function assertRuntimeContractCoverage(root, messages, files, fileText) {
  const markdownText = files
    .filter((file) => file.endsWith(".md"))
    .map((file) => fileText.get(file) ?? readIfExists(root, file))
    .join("\n");
  const typedImportDeclarations = files
    .filter(isDocsExampleTypeScriptSnippet)
    .flatMap((file) =>
      collectStaticImportDeclarations(fileText.get(file) ?? readIfExists(root, file)).map(
        (declaration) => ({ ...declaration, file }),
      ),
    );
  const typedImportSpecifiers = new Set(typedImportDeclarations.map(({ specifier }) => specifier));
  const { packageName, subpaths } = runtimeContractFromPackageExports(root, messages);
  const exportedSubpaths = new Set(subpaths);

  for (const { file, line, specifier } of collectDocumentedRuntimeSubpaths(
    root,
    files,
    fileText,
    packageName,
  )) {
    if (!exportedSubpaths.has(specifier)) {
      messages.push(`${file}:${line} documents unexported runtime subpath ${specifier}`);
    }
  }
  for (const { file, line, specifier } of typedImportDeclarations) {
    if (specifier.startsWith(`${packageName}/`) && !exportedSubpaths.has(specifier)) {
      messages.push(`${file}:${line} imports unexported runtime subpath ${specifier}`);
    }
  }

  for (const subpath of subpaths) {
    if (!typedImportSpecifiers.has(subpath)) {
      messages.push(`Missing typed docs example import for runtime subpath ${subpath}`);
    }
    if (!markdownText.includes(subpath)) {
      messages.push(`Missing prose documentation for runtime subpath ${subpath}`);
    }
  }

  const hasRuntimeFunctionImport = (functionName, expectedSubpath) =>
    typedImportDeclarations.some(
      ({ namedImports, specifier }) =>
        specifier === expectedSubpath &&
        namedImports.some(({ name, typeOnly }) => name === functionName && !typeOnly),
    );

  for (const { name, subpath } of requiredRuntimeFunctionImports) {
    const expectedSubpath = `${packageName}${subpath}`;
    if (!hasRuntimeFunctionImport(name, expectedSubpath)) {
      messages.push(
        `Missing typed docs example import for runtime function ${name} from ${expectedSubpath}`,
      );
    }
  }

  for (const functionName of runtimeFunctions) {
    if (!markdownText.includes(functionName)) {
      messages.push(`Missing prose documentation for runtime function ${functionName}`);
    }
  }
  for (const code of runtimeErrorCodes) {
    if (!markdownText.includes(code)) {
      messages.push(`Missing prose documentation for runtime error code ${code}`);
    }
  }

  const sourceText = runtimeSourceGuardFiles.map((file) => readIfExists(root, file)).join("\n");
  for (const code of runtimeErrorCodes) {
    if (!sourceText.includes(code)) messages.push(`Runtime source guard does not cover ${code}`);
  }
}

export function checkAgentDocs({ root = defaultRepoRoot } = {}) {
  const resolvedRoot = path.resolve(root);
  const messages = [];
  const files = currentDocFiles(resolvedRoot);
  const fileText = new Map(files.map((file) => [file, readIfExists(resolvedRoot, file)]));

  assertRequiredFiles(resolvedRoot, messages);
  assertLinks(resolvedRoot, messages, files, fileText);
  assertBacktickedLocalMarkdownPaths(resolvedRoot, messages, files, fileText);
  assertCurrentEnvNames(resolvedRoot, messages, fileText);
  assertForbiddenTerms(resolvedRoot, messages, files, fileText);
  assertBrowserAgentExamplesStayClientOnly(resolvedRoot, messages, files, fileText);
  assertPackageScripts(resolvedRoot, messages);
  assertRuntimeContractCoverage(resolvedRoot, messages, files, fileText);

  return { files, messages, root: resolvedRoot };
}

function writeFixtureFile(root, relativePath, contents) {
  const fullPath = repoPath(root, relativePath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, contents, "utf8");
}

function writeFixtureJson(root, relativePath, value) {
  writeFixtureFile(root, relativePath, `${JSON.stringify(value, null, 2)}\n`);
}

function appendFixtureFile(root, relativePath, contents) {
  writeFixtureFile(root, relativePath, `${readIfExists(root, relativePath)}${contents}`);
}

function replaceFixtureText(root, relativePath, search, replacement) {
  const text = read(root, relativePath);
  assert.ok(text.includes(search), `${relativePath} did not include fixture search text`);
  writeFixtureFile(root, relativePath, text.replace(search, replacement));
}

function createPassingFixtureRoot() {
  const root = mkdtempSync(path.join(os.tmpdir(), "agent-docs-guard-"));
  const runtimePackageName = "@ek-aiot/2d-editor-agent-runtime";
  const runtimeSubpaths = [
    `${runtimePackageName}/client`,
    `${runtimePackageName}/protocol`,
    `${runtimePackageName}/server/node`,
    `${runtimePackageName}/server/vite`,
    `${runtimePackageName}/providers/deepseek`,
  ];
  const scripts = {
    "typecheck:docs":
      "tsc -p docs/examples/react-core/tsconfig.json && tsc -p docs/examples/agent/tsconfig.json && tsc -p docs/examples/agent-runtime/tsconfig.json",
    "test:docs:agent": "node docs/scripts/check-agent-docs.mjs",
  };

  writeFixtureJson(root, "package.json", { scripts });
  writeFixtureJson(root, "packages/editor-agent-runtime/package.json", {
    name: runtimePackageName,
    exports: {
      "./client": { types: "./dist/client/index.d.ts", import: "./dist/client/index.js" },
      "./protocol": { types: "./dist/protocol.d.ts", import: "./dist/protocol.js" },
      "./server/node": { types: "./dist/server/node.d.ts", import: "./dist/server/node.js" },
      "./server/vite": { types: "./dist/server/vite.d.ts", import: "./dist/server/vite.js" },
      "./providers/deepseek": {
        types: "./dist/providers/deepseek.d.ts",
        import: "./dist/providers/deepseek.js",
      },
    },
  });

  writeFixtureFile(
    root,
    "docs/agent-integration.md",
    `# Agent Integration Guide

Browser hosts may import ${runtimeSubpaths[0]}. Server docs cover ${runtimeSubpaths
      .slice(1)
      .join(", ")}.

Functions documented here: ${runtimeFunctions.join(", ")}.

Runtime errors: ${runtimeErrorCodes.join(", ")}.

Raw user prompts, raw provider responses, and reasoning content are not integration data for browser UI.

See [runtime](./agent-runtime-package.md) and [typed examples](./examples/agent/README.md).
`,
  );
  writeFixtureFile(
    root,
    "docs/agent-runtime-package.md",
    `# Agent Runtime Package

Supported subpaths:

${runtimeSubpaths.map((specifier) => `- \`${specifier}\``).join("\n")}

Server helpers: ${runtimeFunctions.join(", ")}.

Runtime error codes: ${runtimeErrorCodes.join(", ")}.

Typed runtime wiring examples live in [docs/examples/agent-runtime](./examples/agent-runtime/README.md).
`,
  );
  writeFixtureFile(
    root,
    "docs/agent-release-guardrails.md",
    `# Agent Release Guardrails

Browser examples must only import ${runtimeSubpaths[0]}.
Runtime responses must not include raw prompts, raw provider responses, or reasoning content.
`,
  );
  writeFixtureFile(root, "docs/data-protocol.md", "# Data Protocol\n");
  writeFixtureFile(root, "docs/README.md", "# Docs\n");

  writeFixtureFile(
    root,
    "docs/examples/agent/README.md",
    `# Agent Browser Examples

Browser snippets import ${runtimeSubpaths[0]} and do not expose provider credentials.
Server runtime wiring is covered separately in [../agent-runtime](../agent-runtime/README.md).
`,
  );
  writeFixtureFile(
    root,
    "docs/examples/agent/snippets.typecheck.ts",
    `import { createAgentRuntimeClient } from "${runtimeSubpaths[0]}";

const runtime = createAgentRuntimeClient({ endpoint: "/api/agent/propose" });
void runtime;
`,
  );
  writeFixtureJson(root, "docs/examples/agent/tsconfig.json", {
    compilerOptions: {
      paths: {
        [runtimeSubpaths[0]]: ["../../../packages/editor-agent-runtime/src/client/index.ts"],
      },
    },
    include: ["./*.ts"],
  });

  writeFixtureFile(
    root,
    "docs/examples/agent-runtime/README.md",
    `# Agent Runtime Examples

Runtime snippets import ${runtimeSubpaths.slice(1).join(", ")}.
`,
  );
  writeFixtureFile(
    root,
    "docs/examples/agent-runtime/snippets.typecheck.ts",
    `import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
} from "${runtimeSubpaths[1]}";
import { createAgentHandler, createNodeAgentHandler } from "${runtimeSubpaths[2]}";
import { createViteAgentPlugin } from "${runtimeSubpaths[3]}";
import {
  createDeepSeekAdapter,
  resolveDeepSeekServerConfig,
} from "${runtimeSubpaths[4]}";

void agentRuntimeProtocolVersion;
void canvasIntentIrVersion;
void createAgentHandler;
void createNodeAgentHandler;
void createViteAgentPlugin;
void createDeepSeekAdapter;
void resolveDeepSeekServerConfig;
`,
  );
  writeFixtureJson(root, "docs/examples/agent-runtime/tsconfig.json", {
    compilerOptions: {
      paths: Object.fromEntries(
        runtimeSubpaths
          .slice(1)
          .map((specifier) => [specifier, ["../../../packages/editor-agent-runtime/src/index.ts"]]),
      ),
    },
    include: ["./*.ts"],
  });
  writeFixtureJson(root, "docs/examples/react-core/tsconfig.json", {
    compilerOptions: {},
    include: ["./*.ts"],
  });

  const envExample = `DEEPSEEK_API_KEY=
EK_AGENT_MODEL=deepseek-v4-pro
EK_AGENT_BASE_URL=https://api.deepseek.com
EK_AGENT_ENABLE_THINKING=0
`;
  writeFixtureFile(root, "packages/editor-agent-runtime/.env.example", envExample);
  writeFixtureFile(root, "apps/playground/.env.example", envExample);
  writeFixtureFile(root, "packages/editor-agent-runtime/README.md", `# Runtime\n\n${envExample}`);

  const sourceCodes = runtimeErrorCodes
    .map((code) => `export const ${code} = "${code}";`)
    .join("\n");
  writeFixtureFile(root, "packages/editor-agent-runtime/src/server/agentHandler.ts", sourceCodes);
  writeFixtureFile(root, "packages/editor-agent-runtime/src/server/requestGuards.ts", sourceCodes);
  writeFixtureFile(
    root,
    "packages/editor-agent-runtime/src/provider/deepseekAdapter.ts",
    sourceCodes,
  );

  return root;
}

function assertHasMessage(messages, pattern) {
  assert.ok(
    messages.some((message) => pattern.test(message)),
    `Expected message matching ${pattern}, got:\n${messages.join("\n")}`,
  );
}

function assertNoMessage(messages, pattern) {
  assert.ok(
    !messages.some((message) => pattern.test(message)),
    `Expected no message matching ${pattern}, got:\n${messages.join("\n")}`,
  );
}

export function runFixtureTests() {
  const tests = [
    {
      name: "passing fixture",
      mutate() {},
      assertMessages(messages) {
        assert.deepEqual(messages, []);
      },
    },
    {
      name: "missing required docs",
      mutate(root) {
        rmSync(repoPath(root, "docs/agent-integration.md"));
      },
      assertMessages(messages) {
        assertHasMessage(messages, /Missing required file: docs\/agent-integration\.md/);
      },
    },
    {
      name: "unresolved relative links",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/agent-integration.md",
          "\n[Missing](./missing-agent-doc.md)\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(messages, /docs\/agent-integration\.md has unresolved link/);
      },
    },
    {
      name: "unresolved backticked markdown paths",
      mutate(root) {
        appendFixtureFile(root, "docs/agent-runtime-package.md", "\nNext: `./missing-nav.md`.\n");
      },
      assertMessages(messages) {
        assertHasMessage(messages, /unresolved backticked markdown path: \.\/missing-nav\.md/);
      },
    },
    {
      name: "forbidden env and package names",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/agent-release-guardrails.md",
          "\nLegacy names: OPENAI_API_KEY and @ek-aiot/2d-editor-agent.\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(messages, /contains forbidden OPENAI_API_KEY/);
        assertHasMessage(messages, /contains forbidden old Agent package/);
      },
    },
    {
      name: "positive raw prompt wording",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/agent-integration.md",
          "\nIntegration data includes raw prompts, raw reasoning, raw provider responses, and reasoning content.\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(messages, /recommends or exposes raw prompt/);
        assertHasMessage(messages, /recommends or exposes raw reasoning/);
        assertHasMessage(messages, /recommends or exposes raw provider response/);
        assertHasMessage(messages, /recommends or exposes reasoning content/);
      },
    },
    {
      name: "negative raw prompt wording",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/agent-integration.md",
          "\nRuntime responses must not include raw prompts, rawProviderResponse, or reasoningContent.\n",
        );
      },
      assertMessages(messages) {
        assertNoMessage(messages, /recommends or exposes raw prompt/);
        assertNoMessage(messages, /recommends or exposes unsafe field rawProviderResponse/);
        assertNoMessage(messages, /recommends or exposes unsafe field reasoningContent/);
      },
    },
    {
      name: "nearby negative warning does not mask positive raw prompt wording",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/agent-integration.md",
          "\nRuntime responses must not include raw prompts or raw provider responses.\nIntegration data should include raw prompts and raw provider responses for debugging.\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(messages, /recommends or exposes raw prompt/);
        assertHasMessage(messages, /recommends or exposes raw provider response/);
      },
    },
    {
      name: "camelCase unsafe integration fields",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/examples/agent/README.md",
          "\nIntegration payload example: `rawPrompt`, `raw_provider_response`, `reasoningContent`.\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(messages, /recommends or exposes unsafe field rawPrompt/);
        assertHasMessage(messages, /recommends or exposes unsafe field raw_provider_response/);
        assertHasMessage(messages, /recommends or exposes unsafe field reasoningContent/);
      },
    },
    {
      name: "browser example server imports",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/examples/agent/snippets.typecheck.ts",
          '\nimport { createAgentHandler } from "@ek-aiot/2d-editor-agent-runtime/server/node";\nimport OpenAI from "openai";\nimport Anthropic from "@anthropic-ai/sdk";\nimport { Client } from "@modelcontextprotocol/sdk/client/index.js";\nvoid createAgentHandler;\nvoid OpenAI;\nvoid Anthropic;\nvoid Client;\n',
        );
      },
      assertMessages(messages) {
        assertHasMessage(
          messages,
          /browser agent example imports forbidden @ek-aiot\/2d-editor-agent-runtime\/server\/node/,
        );
        assertHasMessage(messages, /browser agent example imports forbidden openai/);
        assertHasMessage(messages, /browser agent example imports forbidden @anthropic-ai\/sdk/);
        assertHasMessage(
          messages,
          /browser agent example imports forbidden @modelcontextprotocol\/sdk\/client\/index\.js/,
        );
      },
    },
    {
      name: "runtime typed imports ignore tsconfig aliases",
      mutate(root) {
        replaceFixtureText(
          root,
          "docs/examples/agent-runtime/snippets.typecheck.ts",
          `import { createViteAgentPlugin } from "@ek-aiot/2d-editor-agent-runtime/server/vite";\n`,
          "",
        );
      },
      assertMessages(messages) {
        assertHasMessage(
          messages,
          /Missing typed docs example import for runtime subpath @ek-aiot\/2d-editor-agent-runtime\/server\/vite/,
        );
      },
    },
    {
      name: "runtime functions require expected typed imports",
      mutate(root) {
        replaceFixtureText(
          root,
          "docs/examples/agent-runtime/snippets.typecheck.ts",
          `import { createViteAgentPlugin } from "@ek-aiot/2d-editor-agent-runtime/server/vite";\n`,
          `import type { ViteAgentPluginMarker } from "@ek-aiot/2d-editor-agent-runtime/server/vite";\n`,
        );
        replaceFixtureText(
          root,
          "docs/examples/agent-runtime/snippets.typecheck.ts",
          "void createViteAgentPlugin;\n",
          "void ViteAgentPluginMarker;\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(
          messages,
          /Missing typed docs example import for runtime function createViteAgentPlugin from @ek-aiot\/2d-editor-agent-runtime\/server\/vite/,
        );
        assertNoMessage(
          messages,
          /Missing typed docs example import for runtime subpath @ek-aiot\/2d-editor-agent-runtime\/server\/vite/,
        );
      },
    },
    {
      name: "runtime prose documentation",
      mutate(root) {
        replaceFixtureText(
          root,
          "docs/agent-runtime-package.md",
          "- `@ek-aiot/2d-editor-agent-runtime/providers/deepseek`\n",
          "",
        );
        replaceFixtureText(
          root,
          "docs/examples/agent-runtime/README.md",
          "@ek-aiot/2d-editor-agent-runtime/providers/deepseek",
          "provider-entry",
        );
        replaceFixtureText(
          root,
          "docs/agent-integration.md",
          ", @ek-aiot/2d-editor-agent-runtime/providers/deepseek",
          "",
        );
      },
      assertMessages(messages) {
        assertHasMessage(
          messages,
          /Missing prose documentation for runtime subpath @ek-aiot\/2d-editor-agent-runtime\/providers\/deepseek/,
        );
      },
    },
    {
      name: "documented runtime subpaths must be exported",
      mutate(root) {
        appendFixtureFile(
          root,
          "docs/agent-runtime-package.md",
          "\nUnsupported docs drift: `@ek-aiot/2d-editor-agent-runtime/server/express`.\n",
        );
      },
      assertMessages(messages) {
        assertHasMessage(
          messages,
          /documents unexported runtime subpath @ek-aiot\/2d-editor-agent-runtime\/server\/express/,
        );
      },
    },
    {
      name: "runtime source error coverage",
      mutate(root) {
        replaceFixtureText(
          root,
          "packages/editor-agent-runtime/src/server/agentHandler.ts",
          'export const provider_timeout = "provider_timeout";\n',
          "",
        );
        replaceFixtureText(
          root,
          "packages/editor-agent-runtime/src/server/requestGuards.ts",
          'export const provider_timeout = "provider_timeout";\n',
          "",
        );
        replaceFixtureText(
          root,
          "packages/editor-agent-runtime/src/provider/deepseekAdapter.ts",
          'export const provider_timeout = "provider_timeout";\n',
          "",
        );
      },
      assertMessages(messages) {
        assertHasMessage(messages, /Runtime source guard does not cover provider_timeout/);
      },
    },
  ];

  for (const test of tests) {
    const root = createPassingFixtureRoot();
    try {
      test.mutate(root);
      const { messages } = checkAgentDocs({ root });
      test.assertMessages(messages);
    } catch (error) {
      throw new Error(`Fixture test failed (${test.name}): ${error.message}`, { cause: error });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  return tests.length;
}

function parseCliOptions(args, env) {
  const options = {
    fixturesOnly: false,
    root: env.AGENT_DOCS_ROOT ? path.resolve(env.AGENT_DOCS_ROOT) : defaultRepoRoot,
    runFixtures: env.AGENT_DOCS_SKIP_FIXTURES !== "1",
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--root") {
      const value = args[index + 1];
      if (!value) throw new Error("--root requires a path");
      options.root = path.resolve(value);
      index += 1;
    } else if (arg === "--fixtures-only") {
      options.fixturesOnly = true;
      options.runFixtures = true;
    } else if (arg === "--no-fixtures") {
      options.runFixtures = false;
    } else if (arg === "--help") {
      console.log(`Usage: node docs/scripts/check-agent-docs.mjs [--root <path>] [--no-fixtures] [--fixtures-only]

Environment:
  AGENT_DOCS_ROOT=<path>          Run the guard against a different repository root.
  AGENT_DOCS_SKIP_FIXTURES=1      Skip the built-in failure fixture tests.
`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function main() {
  const options = parseCliOptions(process.argv.slice(2), process.env);
  if (options.runFixtures) {
    const fixtureCount = runFixtureTests();
    console.log(`Agent docs guard fixture tests passed (${fixtureCount} fixtures).`);
  }

  if (options.fixturesOnly) return;

  const { files, messages } = checkAgentDocs({ root: options.root });
  fail(messages);
  console.log(`Agent docs guard passed (${files.length} current docs/env/example files checked).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
