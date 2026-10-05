import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import tailwindcss from "@tailwindcss/postcss";
import postcss from "postcss";
import postcssNesting from "postcss-nesting";

const packageRoot = path.resolve(process.argv[2]);
const scope = process.argv[3];

const inputPath = path.join(packageRoot, "style.css");
const outDir = path.join(packageRoot, "dist");
const outputPath = path.join(outDir, "style.css");

await mkdir(outDir, { recursive: true });

const inputCss = await readFile(inputPath, "utf8");

function splitSelectorList(selectorList) {
  const parts = [];
  let buf = "";

  let parenDepth = 0;
  let bracketDepth = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let previousChar = "";

  for (const ch of selectorList) {
    if (inSingleQuote) {
      buf += ch;
      if (ch === "'" && previousChar !== "\\") inSingleQuote = false;
      previousChar = ch;
      continue;
    }
    if (inDoubleQuote) {
      buf += ch;
      if (ch === '"' && previousChar !== "\\") inDoubleQuote = false;
      previousChar = ch;
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      buf += ch;
      previousChar = ch;
      continue;
    }
    if (ch === '"') {
      inDoubleQuote = true;
      buf += ch;
      previousChar = ch;
      continue;
    }

    if (ch === "(") parenDepth += 1;
    if (ch === ")") parenDepth -= 1;
    if (ch === "[") bracketDepth += 1;
    if (ch === "]") bracketDepth -= 1;

    if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      parts.push(buf);
      buf = "";
      previousChar = ch;
      continue;
    }

    buf += ch;
    previousChar = ch;
  }

  parts.push(buf);
  return parts;
}

function scopeSelector(selector, scope) {
  const trimmed = selector.trim();
  if (trimmed === "") return selector;
  if (trimmed === scope) return selector;
  if (trimmed.startsWith(`${scope} `)) return selector;
  if (trimmed.startsWith(`${scope}.`)) return selector;
  if (trimmed.startsWith(":where(") && trimmed.includes(scope)) return selector;

  if (trimmed.startsWith(":root")) return trimmed.replace(/^:root\b/, scope);
  if (trimmed.startsWith(":host")) return trimmed.replace(/^:host\b/, scope);

  return `${scope} ${trimmed}`;
}

function scopeSelectorsPlugin({ scope }) {
  return {
    postcssPlugin: "ek-scope-tailwind-selectors",
    Once(root) {
      // Published utilities must beat ordinary unlayered host element defaults.
      // Keep the property initialization layer at low priority, and scope every
      // resulting selector below so these utilities cannot style host controls.
      root.walkAtRules("layer", (rule) => {
        if (rule.params === "utilities" && rule.nodes) rule.replaceWith(...rule.nodes);
      });
      root.walkRules((rule) => {
        if (!rule.selector) return;

        const parent = rule.parent;
        if (parent?.type === "atrule" && parent.name === "keyframes") return;

        const parts = splitSelectorList(rule.selector);
        const next = [];
        const seen = new Set();
        for (const part of parts) {
          const scoped = scopeSelector(part, scope).trim();
          if (scoped === "") continue;
          if (seen.has(scoped)) continue;
          seen.add(scoped);
          next.push(scoped);
        }
        rule.selector = next.join(",");
      });
    },
  };
}
scopeSelectorsPlugin.postcss = true;

const result = await postcss([
  tailwindcss,
  postcssNesting,
  scopeSelectorsPlugin({ scope }),
]).process(inputCss, {
  from: inputPath,
  to: outputPath,
  map: { inline: false },
});

await writeFile(outputPath, result.css, "utf8");
if (result.map) {
  await writeFile(`${outputPath}.map`, result.map.toString(), "utf8");
}

const warnings = result.warnings();
if (warnings.length > 0) {
  console.warn("[build-style] Warnings:");
  for (const warning of warnings) {
    console.warn(warning.toString());
  }
}
