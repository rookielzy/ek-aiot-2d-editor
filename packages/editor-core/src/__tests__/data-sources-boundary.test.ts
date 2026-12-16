import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

function listProductionFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name === "__tests__") continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listProductionFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      files.push(full);
    }
  }
  return files;
}

describe("data-sources static architecture boundaries", () => {
  it("forbids network fetch, DOM/browser globals, and direct crypto.randomUUID inside src/data-sources/", () => {
    const files = listProductionFiles(resolve("src/data-sources"));
    expect(files.length).toBeGreaterThan(10);

    const forbiddenPatterns: Array<[string, RegExp]> = [
      ["fetch(", /\bfetch\s*\(/],
      ["window", /\bwindow\b/],
      ["document.", /\bdocument\./],
      ["localStorage", /\blocalStorage\b/],
      ["sessionStorage", /\bsessionStorage\b/],
      ["XMLHttpRequest", /\bXMLHttpRequest\b/],
      ["WebSocket", /\bWebSocket\b/],
      ["crypto.randomUUID", /crypto\.randomUUID/],
      ["konva", /from\s+["']konva/],
      ["vue", /from\s+["']vue/],
      ["react", /from\s+["']react/],
      ["pinia", /from\s+["']pinia/],
    ];

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const [label, pattern] of forbiddenPatterns) {
        expect(source, `${file} must not reference ${label}`).not.toMatch(pattern);
      }
    }
  });

  it("uses explicit named exports without export * in commands and data-sources barrels", () => {
    const commandsBarrel = readFileSync(resolve("src/commands/index.ts"), "utf8");
    const dataSourcesBarrel = readFileSync(resolve("src/data-sources/index.ts"), "utf8");

    expect(commandsBarrel).not.toMatch(/export\s+\*/);
    expect(dataSourcesBarrel).not.toMatch(/export\s+\*/);
  });
});
