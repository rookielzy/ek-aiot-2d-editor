import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const repositoryRoot = new URL("../../..", import.meta.url);
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const developmentPackages = Object.keys(packageJson.devDependencies ?? {});
const suffix = `${process.pid}-${Date.now()}`;
const image = process.env.AGENT_SERVER_OCI_IMAGE || `ek-aiot-agent-server:smoke-${suffix}`;
const source =
  process.env.AGENT_SERVER_OCI_SOURCE || "https://github.com/rookielzy/ek-aiot-2d-editor";
const revision = process.env.AGENT_SERVER_OCI_REVISION || run("git", ["rev-parse", "HEAD"]);
const version = process.env.AGENT_SERVER_OCI_VERSION || `${packageJson.version}-smoke`;
const skipBuild = process.env.AGENT_SERVER_OCI_SKIP_BUILD === "1";
const network = `agent-server-smoke-${suffix}`;
const unavailableContainer = `agent-server-unavailable-${suffix}`;
const postgresContainer = `agent-server-postgres-${suffix}`;
const agentContainer = `agent-server-ready-${suffix}`;
const databasePassword = `oci-smoke-db-${suffix}`;
const unavailablePassword = `unavailable-db-${suffix}`;
const cleanupContainers = [unavailableContainer, agentContainer, postgresContainer];

try {
  if (skipBuild) {
    run("docker", ["image", "inspect", image]);
  } else {
    await runStreaming("docker", [
      "build",
      "--file",
      "apps/agent-server/Dockerfile",
      "--tag",
      image,
      "--build-arg",
      `VERSION=${version}`,
      "--build-arg",
      `SOURCE=${source}`,
      "--build-arg",
      `REVISION=${revision}`,
      ".",
    ]);
  }

  verifyImageMetadata();
  verifyProductionRuntime();

  run("docker", ["network", "create", network]);
  await verifyUnavailableDatabase();
  await verifyReadyServer();

  process.stdout.write(`Agent Server OCI smoke passed for ${image}.\n`);
} finally {
  for (const container of cleanupContainers) removeContainer(container);
  removeNetwork(network);
}

function verifyImageMetadata() {
  const inspection = JSON.parse(run("docker", ["image", "inspect", image]))[0];
  assert(inspection?.Config?.User === "node", "The runtime image must use the node user.");
  const labels = inspection?.Config?.Labels ?? {};
  assert(labels["org.opencontainers.image.version"] === version, "Missing OCI version label.");
  assert(labels["org.opencontainers.image.source"] === source, "Missing OCI source label.");
  assert(labels["org.opencontainers.image.revision"] === revision, "Missing OCI revision label.");
  const history = run("docker", ["history", "--no-trunc", image]);
  assert(!history.includes(databasePassword), "Database credentials leaked into an image layer.");
}

function verifyProductionRuntime() {
  run("docker", [
    "run",
    "--rm",
    image,
    "node",
    "-e",
    [
      "const fs = require('node:fs');",
      "const forbiddenPaths = ['/app/src', '/app/scripts', '/workspace', '/apps', '/packages'];",
      "if (!fs.existsSync('/app/dist/main.js') || forbiddenPaths.some(fs.existsSync)) process.exit(1);",
      `const developmentPackages = ${JSON.stringify(developmentPackages)};`,
      "for (const dependency of developmentPackages) {",
      "  try { require.resolve(dependency); process.exit(1); }",
      "  catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }",
      "}",
    ].join(" "),
  ]);
}

async function verifyUnavailableDatabase() {
  run("docker", [
    "run",
    "--detach",
    "--name",
    unavailableContainer,
    "--network",
    network,
    "--publish",
    "127.0.0.1::5178",
    "--env",
    `DATABASE_URL=postgresql://agent:${unavailablePassword}@missing-postgres:5432/agent`,
    "--env",
    "AGENT_MODEL_PROVIDER=fake",
    "--env",
    "AGENT_SERVER_DATABASE_CONNECTION_TIMEOUT_MS=250",
    "--env",
    "AGENT_SERVER_DEPENDENCY_RETRY_MS=250",
    image,
  ]);
  const origin = containerOrigin(unavailableContainer);
  const live = await waitForResponse(
    `${origin}/health/live`,
    (response) => response.status === 200,
  );
  assert((await live.json()).status === "live", "Unavailable database liveness failed.");
  const ready = await fetch(`${origin}/health/ready`);
  assert(ready.status === 503, "Unavailable database must fail readiness.");
  const readiness = await ready.json();
  assert(
    readiness.status === "not_ready" && readiness.reason === "migrations_pending",
    "Unavailable database returned the wrong readiness reason.",
  );
  await waitForContainerLog(unavailableContainer, '"dependency":"postgres"');
  const logs = run("docker", ["logs", unavailableContainer]);
  assert(!logs.includes(unavailablePassword), "Database credentials leaked into container logs.");
  stopAndExpectZero(unavailableContainer);
}

async function verifyReadyServer() {
  const protocolVersion = 2;
  run("docker", [
    "run",
    "--detach",
    "--name",
    postgresContainer,
    "--network",
    network,
    "--env",
    "POSTGRES_USER=agent",
    "--env",
    `POSTGRES_PASSWORD=${databasePassword}`,
    "--env",
    "POSTGRES_DB=agent",
    "postgres:16.4-alpine@sha256:5660c2cbfea50c7a9127d17dc4e48543eedd3d7a41a595a2dfa572471e37e64c",
  ]);
  await waitForPostgres();

  run("docker", [
    "run",
    "--detach",
    "--name",
    agentContainer,
    "--network",
    network,
    "--publish",
    "127.0.0.1::5178",
    "--env",
    `DATABASE_URL=postgresql://agent:${databasePassword}@${postgresContainer}:5432/agent`,
    "--env",
    "AGENT_MODEL_PROVIDER=fake",
    image,
  ]);
  const origin = containerOrigin(agentContainer);
  await waitForResponse(`${origin}/health/ready`, (response) => response.status === 200, 60_000);

  const headers = { "x-authenticated-user-id": "oci-smoke-user" };
  const capabilities = await fetch(`${origin}/v1/capabilities`, { headers });
  assert(capabilities.status === 200, "Capability negotiation failed.");
  const capabilityBody = await capabilities.json();
  assert(
    capabilityBody.protocolVersion === protocolVersion &&
      capabilityBody.capabilities?.rawReasoning === true &&
      capabilityBody.capabilities?.thinking?.defaultMode === "enabled" &&
      capabilityBody.capabilities?.thinking?.defaultEffort === "high",
    "Capability response is incompatible.",
  );

  await postCommand(origin, headers, {
    protocolVersion,
    commandId: "oci-smoke-conversation",
    commandType: "conversation.create",
    documentRef: "oci-smoke-document",
    conversationId: "oci-smoke-conversation",
    payload: {},
  });
  const turn = await postCommand(origin, headers, {
    protocolVersion,
    commandId: "oci-smoke-turn",
    commandType: "turn.start",
    documentRef: "oci-smoke-document",
    conversationId: "oci-smoke-conversation",
    payload: { content: "OCI smoke turn" },
  });
  assert(typeof turn.turnId === "string", "Turn command did not return a turn ID.");

  const stream = await readCompletedTurnStream(
    `${origin}/v1/events?documentRef=oci-smoke-document`,
    headers,
  );
  assert(stream.includes('"eventType":"turn.completed"'), "SSE omitted turn completion.");
  assert(stream.includes("Received: OCI smoke turn"), "SSE omitted the fake-model reply.");

  stopAndExpectZero(agentContainer);
}

async function postCommand(origin, headers, command) {
  const response = await fetch(`${origin}/v1/commands`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(command),
  });
  assert(response.status === 202, `Command ${command.commandType} was not accepted.`);
  return response.json();
}

async function readCompletedTurnStream(url, headers) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    assert(response.status === 200 && response.body, "SSE subscription failed.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let stream = "";
    const requiredMarkers = [
      "event: agent-caught-up",
      '"eventType":"turn.completed"',
      "Received: OCI smoke turn",
    ];
    while (!requiredMarkers.every((marker) => stream.includes(marker))) {
      const chunk = await reader.read();
      if (chunk.done) break;
      stream += decoder.decode(chunk.value, { stream: true });
    }
    await reader.cancel();
    return stream;
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

async function waitForResponse(url, accept, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (accept(response)) return response;
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(`Timed out waiting for ${url}: ${String(lastError ?? "unexpected response")}`);
}

async function waitForPostgres() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (
      tryRun("docker", [
        "exec",
        postgresContainer,
        "pg_isready",
        "--username",
        "agent",
        "--dbname",
        "agent",
      ])
    ) {
      return;
    }
    await delay(250);
  }
  throw new Error("Timed out waiting for PostgreSQL.");
}

async function waitForContainerLog(container, marker) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (run("docker", ["logs", container]).includes(marker)) return;
    await delay(200);
  }
  throw new Error(`Timed out waiting for ${container} log marker.`);
}

function containerOrigin(container) {
  const inspection = JSON.parse(run("docker", ["inspect", container]))[0];
  const port = inspection?.NetworkSettings?.Ports?.["5178/tcp"]?.[0]?.HostPort;
  assert(port, `Container ${container} has no published HTTP port.`);
  return `http://127.0.0.1:${port}`;
}

function stopAndExpectZero(container) {
  run("docker", ["stop", "--time", "10", container]);
  const inspection = JSON.parse(run("docker", ["inspect", container]))[0];
  assert(inspection?.State?.ExitCode === 0, `${container} did not handle SIGTERM cleanly.`);
}

function run(command, args) {
  return execFileSync(command, args, {
    cwd: repositoryRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function tryRun(command, args) {
  try {
    run(command, args);
    return true;
  } catch {
    return false;
  }
}

function runStreaming(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repositoryRoot, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${String(code)}.`));
    });
  });
}

function removeContainer(container) {
  tryRun("docker", ["rm", "--force", container]);
}

function removeNetwork(name) {
  tryRun("docker", ["network", "rm", name]);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
