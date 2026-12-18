import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Copy host-owned fixtures, never library sources or playground bundler configuration.
// Every editor import resolves through the installed tarball's public exports.
export function buildBrowserConsumer(repositoryRoot, consumerDirectory, framework, run) {
  const vue = framework === "vue";
  const app = vue ? "playground" : "react-playground";
  const packageName = vue ? "@ek-aiot/2d-editor" : "@ek-aiot/2d-editor-react";
  const extension = vue ? "ts" : "tsx";
  const sourceDirectory = join(consumerDirectory, "src");
  mkdirSync(sourceDirectory);
  const copy = (source, target, replacements = []) => {
    let text = readFileSync(join(repositoryRoot, source), "utf8");
    for (const [from, to] of replacements) text = text.replaceAll(from, to);
    writeFileSync(join(consumerDirectory, target), text);
  };
  copy(`apps/${app}/shell-acceptance.html`, "shell-acceptance.html");
  const packagedPackageName = `${packageName}-packaged`;
  copy(`apps/${app}/src/shellAcceptance.${extension}`, `src/shellAcceptance.${extension}`, [
    ["../../shared/acceptanceDocument", "./acceptanceDocument"],
    ["../../../test-support/agentWorkspaceFixture", "./agentWorkspaceFixture"],
    [`${packagedPackageName}/style.css`, `${packageName}/style.css`],
    [packagedPackageName, packageName],
  ]);
  copy(`apps/${app}/src/shellAcceptance.css`, "src/shellAcceptance.css");
  for (const fixture of ["sampleDocument", "acceptanceDocument"]) {
    copy(`apps/shared/${fixture}.ts`, `src/${fixture}.ts`);
  }
  for (const fixture of vue ? ["topologyFixtures"] : ["demoMaterials"]) {
    copy(`apps/${app}/src/${fixture}.ts`, `src/${fixture}.ts`);
  }
  copy("test-support/agentWorkspaceFixture.ts", "src/agentWorkspaceFixture.ts", [
    ["../packages/agent-protocol/src/index", "@ek-aiot/agent-protocol"],
    ["../packages/editor-agent/src/config", "@ek-aiot/2d-editor-agent"],
  ]);
  writeFileSync(
    join(consumerDirectory, "vite.config.mjs"),
    `export default {
  esbuild: { jsx: "automatic" },
  build: { rollupOptions: { input: "shell-acceptance.html" } },
};\n`,
  );
  run(join(consumerDirectory, "node_modules/.bin/vite"), ["build"], consumerDirectory);
  process.stdout.write(
    `Built isolated ${framework} browser host (no Tailwind or source aliases).\n`,
  );
}
