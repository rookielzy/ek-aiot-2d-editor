import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const distDirectory = fileURLToPath(new URL("../dist", import.meta.url));
const forbidden = [
  ["LangChain", /@langchain\//i],
  ["LangGraph", /langgraph/i],
  ["LangSmith", /langsmith/i],
  ["OpenAI SDK", /(?:from|import\()\s*["']openai["']/i],
  ["DeepSeek SDK", /deepseek/i],
  ["Anthropic SDK", /@anthropic-ai\/sdk/i],
  ["Konva", /(?:from|import\()\s*["']konva["']/i],
  ["Vue", /(?:from|import\()\s*["']vue["']/i],
  ["React", /(?:from|import\()\s*["']react["']/i],
];

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? collectFiles(path) : [path];
    }),
  );
  return nested.flat();
}

const publishFiles = (await collectFiles(distDirectory)).filter((path) =>
  [".js", ".mjs", ".d.ts"].some((suffix) => path.endsWith(suffix)),
);

for (const path of publishFiles) {
  const source = await readFile(path, "utf8");
  for (const [label, pattern] of forbidden) {
    if (pattern.test(source)) throw new Error(`${label} leaked into ${path}`);
  }
}

console.log(
  `Checked ${publishFiles.length} editor-agent bundle files: dependency boundary is clean.`,
);
