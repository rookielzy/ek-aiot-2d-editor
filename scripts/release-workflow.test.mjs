import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const workflowPath = resolve(repositoryRoot, ".github/workflows/release.yml");

test("release workflow publishes only a fully verified tag", () => {
  const workflow = readFileSync(workflowPath, "utf8");

  assert.match(workflow, /^on:\n[ ]{2}push:\n[ ]{4}tags:/m);
  assert.doesNotMatch(workflow, /^\s+branches:/m);
  assert.doesNotMatch(workflow, /^\s+pull_request:/m);

  for (const gate of [
    "pnpm format:check",
    "pnpm lint",
    "pnpm typecheck",
    "pnpm build",
    "pnpm test:agent-mvp",
    "pnpm test:release",
    "pnpm test:agent-server:oci",
  ]) {
    assert.match(workflow, new RegExp(escapeRegExp(gate)));
  }

  const publishJob = workflow.slice(workflow.indexOf("\n  publish:\n"));
  assert.match(workflow, /publish:\n\s+needs: verify/);
  assert.match(publishJob, /^ {4}env:\n(?: {6}.+\n)* {6}GH_REPO: \$\{\{ github\.repository \}\}/m);
  assert.match(workflow, /packages: write/);
  assert.match(workflow, /NODE_AUTH_TOKEN: \$\{\{ secrets\.NPM_TOKEN \}\}/);
  assert.match(workflow, /tarball="\.\/release-artifacts\/\$\{tarballs\[\$index\]\}"/);
  assert.match(workflow, /npm publish "\$tarball" --access public/);
  assert.doesNotMatch(workflow, /npm publish .*--access restricted/);
  assert.doesNotMatch(workflow, /tarball="release-artifacts\//);
  assert.doesNotMatch(workflow, /npm publish "release-artifacts\//);
  assert.match(workflow, /password: \$\{\{ secrets\.GITHUB_TOKEN \}\}/);
  assert.match(workflow, /docker push/);
  assert.match(workflow, /digest=\$digest/);
  assert.match(workflow, /docker logout ghcr\.io/);
  assert.match(workflow, /docker manifest inspect/);
  assert.match(workflow, /gh release create .*\n(?:.*\n)*?\s+--draft/m);
  assert.match(workflow, /gh release download/);
  assert.match(workflow, /id: release-state/);
  assert.match(workflow, /if: steps\.release-state\.outputs\.complete != 'true'/);
  assert.match(workflow, /gh release upload .*--clobber/);

  const completedReleaseCheck = workflow.indexOf("gh release download");
  const npmPublish = workflow.indexOf("npm publish");
  const imagePush = workflow.indexOf("docker push");
  const completionMarker = workflow.indexOf("gh release edit");
  assert(
    completedReleaseCheck >= 0 &&
      npmPublish > completedReleaseCheck &&
      imagePush > npmPublish &&
      completionMarker > imagePush,
  );
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
