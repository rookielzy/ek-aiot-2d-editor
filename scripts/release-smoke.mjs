import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { buildBrowserConsumer } from "./release-browser-consumer.mjs";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseVersion =
  process.env.RELEASE_VERSION ||
  JSON.parse(readFileSync(join(repositoryRoot, "packages/editor/package.json"), "utf8")).version;
const temporaryRoot = mkdtempSync(
  join(process.env.RELEASE_SMOKE_TMPDIR || tmpdir(), "ek-aiot-release-smoke-"),
);
const configuredArtifactsDirectory = process.env.RELEASE_ARTIFACTS_DIR;
const browserRoot = process.env.RELEASE_BROWSER_DIR
  ? resolve(process.env.RELEASE_BROWSER_DIR)
  : temporaryRoot;
const artifactsDirectory = configuredArtifactsDirectory
  ? resolve(repositoryRoot, configuredArtifactsDirectory)
  : join(temporaryRoot, "artifacts");

const releasePackages = [
  { name: "@ek-aiot/agent-protocol", directory: "packages/agent-protocol" },
  { name: "@ek-aiot/2d-editor-core", directory: "packages/editor-core" },
  { name: "@ek-aiot/2d-editor-pdf", directory: "packages/editor-pdf" },
  { name: "@ek-aiot/2d-editor-agent", directory: "packages/editor-agent" },
  { name: "@ek-aiot/2d-editor", directory: "packages/editor", style: true },
  { name: "@ek-aiot/2d-editor-react", directory: "packages/editor-react", style: true },
];

try {
  if (browserRoot !== temporaryRoot) mkdirSync(browserRoot);
  prepareArtifactsDirectory();
  const sourceManifests = validateSourceManifests();
  const tarballs = packAndValidateTarballs(sourceManifests);
  writeNpmCandidatesManifest(tarballs);
  verifyPdfConsumer(tarballs);
  verifyReactConsumer(tarballs);
  verifyVueConsumer(tarballs);
  process.stdout.write(
    `Release smoke passed for ${releasePackages.length} packages at ${releaseVersion}.\n`,
  );
} finally {
  rmSync(temporaryRoot, { recursive: true, force: true });
}

function prepareArtifactsDirectory() {
  mkdirSync(artifactsDirectory, { recursive: true });
  const existingFiles = readdirSync(artifactsDirectory);
  assert(
    existingFiles.length === 0,
    `Release artifacts directory must be empty: ${artifactsDirectory}`,
  );
}

function validateSourceManifests() {
  const manifests = new Map();
  for (const releasePackage of releasePackages) {
    const manifestPath = join(repositoryRoot, releasePackage.directory, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    validateManifest(manifest, releasePackage, manifestPath, false);
    manifests.set(releasePackage.name, manifest);
  }
  return manifests;
}

function validateManifest(manifest, releasePackage, source, packed) {
  assert(manifest.name === releasePackage.name, `${source} has the wrong package name.`);
  assert(
    manifest.version === releaseVersion,
    `${releasePackage.name} must be version ${releaseVersion}, received ${String(manifest.version)}.`,
  );
  assert(
    manifest.publishConfig?.access === "public",
    `${releasePackage.name} must publish with public access.`,
  );
  assert(
    JSON.stringify(manifest.files) === JSON.stringify(["dist"]),
    `${releasePackage.name} must publish only dist.`,
  );
  assert(manifest.type === "module", `${releasePackage.name} must be ESM-only.`);
  assert(
    manifest.exports?.["."]?.import === "./dist/index.js" &&
      manifest.exports?.["."]?.types === "./dist/index.d.ts",
    `${releasePackage.name} must export ESM and declarations from dist.`,
  );
  if (releasePackage.style) {
    assert(
      manifest.exports?.["./style.css"] === "./dist/style.css",
      `${releasePackage.name} must export its stylesheet.`,
    );
  }

  for (const [dependency, version] of Object.entries(manifest.dependencies ?? {})) {
    if (!releasePackages.some((candidate) => candidate.name === dependency)) continue;
    assert(
      version === (packed ? releaseVersion : `workspace:${releaseVersion}`),
      `${releasePackage.name} must depend on ${dependency} at the synchronized ${releaseVersion} version.`,
    );
  }
}

function packAndValidateTarballs(sourceManifests) {
  const tarballs = new Map();
  for (const releasePackage of releasePackages) {
    process.stdout.write(`Packing ${releasePackage.name}...\n`);
    const before = new Set(readdirSync(artifactsDirectory));
    run("pnpm", [
      "--filter",
      releasePackage.name,
      "pack",
      "--pack-destination",
      artifactsDirectory,
    ]);
    const created = readdirSync(artifactsDirectory).filter((file) => !before.has(file));
    assert(created.length === 1, `${releasePackage.name} did not produce exactly one tarball.`);

    const tarball = join(artifactsDirectory, created[0]);
    const entries = run("tar", ["-tzf", tarball]).split(/\r?\n/).filter(Boolean);
    for (const entry of entries) {
      const isMetadata =
        /^package\/(package\.json|README(?:\.[^/]+)?|LICEN[CS]E(?:\.[^/]+)?)$/i.test(entry);
      assert(
        entry.endsWith("/") || entry.startsWith("package/dist/") || isMetadata,
        `${releasePackage.name} tarball contains undeclared file ${entry}.`,
      );
    }
    assert(entries.includes("package/dist/index.js"), `${releasePackage.name} is missing ESM.`);
    assert(
      entries.includes("package/dist/index.d.ts"),
      `${releasePackage.name} is missing declarations.`,
    );
    if (releasePackage.style) {
      assert(
        entries.includes("package/dist/style.css"),
        `${releasePackage.name} is missing its stylesheet.`,
      );
      const bundle = run("tar", ["-xOzf", tarball, "package/dist/index.js"]);
      for (const fixtureMarker of [
        "shellAcceptance",
        "createAgentWorkspaceFixture",
        "prototype-shell-ux",
      ]) {
        assert(
          !bundle.includes(fixtureMarker),
          `${releasePackage.name} contains acceptance/prototype fixture ${fixtureMarker}.`,
        );
      }
    }

    const packedManifest = JSON.parse(run("tar", ["-xOzf", tarball, "package/package.json"]));
    validateManifest(packedManifest, releasePackage, tarball, true);
    assert(
      !JSON.stringify(packedManifest).includes("workspace:"),
      `${releasePackage.name} tarball contains an unresolved workspace dependency.`,
    );
    assert(
      JSON.stringify(packedManifest.dependencies ?? {}) ===
        JSON.stringify(resolveWorkspaceDependencies(sourceManifests.get(releasePackage.name))),
      `${releasePackage.name} changed dependency versions while packing.`,
    );
    tarballs.set(releasePackage.name, tarball);
  }
  return tarballs;
}

function resolveWorkspaceDependencies(manifest) {
  return Object.fromEntries(
    Object.entries(manifest.dependencies ?? {}).map(([name, version]) => [
      name,
      version === `workspace:${releaseVersion}` ? releaseVersion : version,
    ]),
  );
}

function writeNpmCandidatesManifest(tarballs) {
  const manifest = {
    version: releaseVersion,
    packages: releasePackages.map(({ name }) => ({
      name,
      tarball: basename(tarballs.get(name)),
    })),
  };
  writeFileSync(
    join(artifactsDirectory, "npm-candidates.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

function verifyPdfConsumer(tarballs) {
  process.stdout.write("Verifying the PDF underlay renderer consumer...\n");
  const consumerDirectory = join(temporaryRoot, "pdf-consumer");
  mkdirSync(consumerDirectory);
  writeConsumerPackageJson(consumerDirectory, {
    konva: "10.2.0",
    "@types/node": "24.10.1",
    typescript: "5.9.3",
    ...tarballDependencies(tarballs, ["@ek-aiot/2d-editor-core", "@ek-aiot/2d-editor-pdf"]),
  });
  writeFileSync(
    join(consumerDirectory, "runtime.mjs"),
    [
      'import { createPdfUnderlayRenderer } from "@ek-aiot/2d-editor-pdf";',
      'if (typeof createPdfUnderlayRenderer !== "function") process.exit(1);',
      'const renderer = createPdfUnderlayRenderer({ workerSrc: "/pdf.worker.min.mjs" });',
      'if (typeof renderer.open !== "function") process.exit(1);',
    ].join("\n"),
  );
  writeFileSync(
    join(consumerDirectory, "types.ts"),
    [
      'import type { UnderlayRenderer } from "@ek-aiot/2d-editor-core";',
      'import { createPdfUnderlayRenderer, type CreatePdfUnderlayRendererOptions } from "@ek-aiot/2d-editor-pdf";',
      'const options: CreatePdfUnderlayRendererOptions = { workerSrc: "/pdf.worker.min.mjs" };',
      "const renderer: UnderlayRenderer = createPdfUnderlayRenderer(options);",
      "void renderer;",
    ].join("\n"),
  );
  verifyConsumer(consumerDirectory, "types.ts");
}

function verifyReactConsumer(tarballs) {
  process.stdout.write("Verifying the React 19 consumer...\n");
  const consumerDirectory = join(browserRoot, "react-consumer");
  mkdirSync(consumerDirectory);
  writeConsumerPackageJson(consumerDirectory, {
    react: "19.2.5",
    "react-dom": "19.2.5",
    konva: "10.2.0",
    "@types/node": "24.10.1",
    "@types/react": "19.2.14",
    "@types/react-dom": "19.2.3",
    typescript: "5.9.3",
    vite: "7.3.1",
    ...tarballDependencies(tarballs, [
      "@ek-aiot/agent-protocol",
      "@ek-aiot/2d-editor-core",
      "@ek-aiot/2d-editor-agent",
      "@ek-aiot/2d-editor-react",
    ]),
  });
  writeFileSync(
    join(consumerDirectory, "runtime.mjs"),
    [
      'import { ReactEditorShell } from "@ek-aiot/2d-editor-react";',
      'import { createStage } from "@ek-aiot/2d-editor-core";',
      'if (typeof ReactEditorShell !== "function" || typeof createStage !== "function") process.exit(1);',
      'const style = import.meta.resolve("@ek-aiot/2d-editor-react/style.css");',
      'if (!style.endsWith("/dist/style.css")) process.exit(1);',
    ].join("\n"),
  );
  writeFileSync(
    join(consumerDirectory, "types.tsx"),
    [
      'import { ReactEditorShell, createEditorController } from "@ek-aiot/2d-editor-react";',
      'import type { EditorDocument } from "@ek-aiot/2d-editor-core";',
      "const shell: typeof ReactEditorShell = ReactEditorShell;",
      "const document = null as unknown as EditorDocument;",
      "void shell;",
      "void document;",
      'const component = <ReactEditorShell controller={createEditorController()} theme="dark" accentColor="#087e72"',
      "  panels={{ resources: true, properties: false }} onPanelsChange={() => {}}",
      '  toolbarActions={[{ id: "publish", label: "Publish", onInvoke: context => { void context.document; } }]}',
      '  renderPropertiesExtension={context => <button onClick={() => context.edit(actions => actions.setNodesName({ targetIds: context.selectedNodeIds, name: "Business" }))}>Rename</button>} />;',
      "void component;",
    ].join("\n"),
  );
  verifyConsumer(consumerDirectory, "types.tsx", "react-jsx");
  buildBrowserConsumer(repositoryRoot, consumerDirectory, "react", run);
}

function verifyVueConsumer(tarballs) {
  process.stdout.write("Verifying the Vue 3 consumer...\n");
  const consumerDirectory = join(browserRoot, "vue-consumer");
  mkdirSync(consumerDirectory);
  writeConsumerPackageJson(consumerDirectory, {
    vue: "3.5.25",
    pinia: "3.0.4",
    konva: "10.2.0",
    "@types/node": "24.10.1",
    typescript: "5.9.3",
    vite: "7.3.1",
    ...tarballDependencies(tarballs, [
      "@ek-aiot/agent-protocol",
      "@ek-aiot/2d-editor-core",
      "@ek-aiot/2d-editor-agent",
      "@ek-aiot/2d-editor",
    ]),
  });
  writeFileSync(
    join(consumerDirectory, "runtime.mjs"),
    [
      'import { EditorShell } from "@ek-aiot/2d-editor";',
      'import { createStage } from "@ek-aiot/2d-editor-core";',
      'if (typeof EditorShell !== "object" || typeof createStage !== "function") process.exit(1);',
      'const style = import.meta.resolve("@ek-aiot/2d-editor/style.css");',
      'if (!style.endsWith("/dist/style.css")) process.exit(1);',
    ].join("\n"),
  );
  writeFileSync(
    join(consumerDirectory, "types.ts"),
    [
      'import { EditorShell } from "@ek-aiot/2d-editor";',
      'import type { EditorDocument } from "@ek-aiot/2d-editor";',
      'import type { EditorToolbarAction, EditorShellPanels, EditorShellContext, EditorThemeMode } from "@ek-aiot/2d-editor";',
      "const shell: typeof EditorShell = EditorShell;",
      "const document = null as unknown as EditorDocument;",
      "void shell;",
      "void document;",
      'const theme: EditorThemeMode = "system";',
      "const panels: EditorShellPanels = { resources: true, properties: false };",
      'const actions: EditorToolbarAction[] = [{ id: "publish", label: "Publish", onInvoke: context => { void context.document; } }];',
      'const rename = (context: EditorShellContext) => context.edit(store => store.setNodesName({ targetIds: context.selectedNodeIds, name: "Business" }));',
      "void [theme, panels, actions, rename];",
    ].join("\n"),
  );
  verifyConsumer(consumerDirectory, "types.ts");
  buildBrowserConsumer(repositoryRoot, consumerDirectory, "vue", run);
}

function writeConsumerPackageJson(consumerDirectory, dependencies) {
  writeFileSync(
    join(consumerDirectory, "package.json"),
    `${JSON.stringify({ private: true, type: "module", dependencies }, null, 2)}\n`,
  );
}

function tarballDependencies(tarballs, packageNames) {
  return Object.fromEntries(packageNames.map((name) => [name, `file:${tarballs.get(name)}`]));
}

function verifyConsumer(consumerDirectory, typeEntry, jsx) {
  writeFileSync(
    join(consumerDirectory, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          ...(jsx ? { jsx } : {}),
        },
        files: [typeEntry],
      },
      null,
      2,
    )}\n`,
  );
  run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], consumerDirectory);
  run("node", ["runtime.mjs"], consumerDirectory);
  run(
    join(consumerDirectory, "node_modules/.bin/tsc"),
    ["--project", "tsconfig.json"],
    consumerDirectory,
  );
}

function run(command, args, cwd = repositoryRoot) {
  // On Windows npm installs .cmd shims, which execFileSync cannot launch directly.
  if (process.platform === "win32") {
    const script =
      command === "pnpm"
        ? process.env.npm_execpath
        : command.endsWith("\\tsc")
          ? join(cwd, "node_modules/typescript/bin/tsc")
          : command.endsWith("\\vite")
            ? join(cwd, "node_modules/vite/bin/vite.js")
            : undefined;
    if (script && !script.endsWith(".exe")) {
      args = [script, ...args];
      command = process.execPath;
    } else if (script) command = script;
  }
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
