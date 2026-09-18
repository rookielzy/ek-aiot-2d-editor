import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const fixturePath = fileURLToPath(new URL("./fixtures/lifecycle-process.ts", import.meta.url));
const mainPath = fileURLToPath(new URL("../main.ts", import.meta.url));

describe("Agent server process lifecycle", () => {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    it(`drains resources and exits after ${signal}`, async () => {
      const child = startTypeScriptProcess(fixturePath);
      const output = collectOutput(child);
      await output.waitFor('"fixture":"ready"');

      child.kill(signal);
      const result = await output.completed();

      expect(result.code).toBe(0);
      const resourceOrder = result.stdout
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { event?: string; resource?: string })
        .filter((event) => event.event === "lifecycle.resource_close_completed")
        .map((event) => event.resource);
      expect(resourceOrder).toEqual(["http", "worker", "database"]);
    });
  }

  it("exits unsuccessfully within the bound when a resource hangs", async () => {
    const child = startTypeScriptProcess(fixturePath, { HANG_RESOURCE: "worker" });
    const output = collectOutput(child);
    await output.waitFor('"fixture":"ready"');

    child.kill("SIGTERM");
    const result = await output.completed();

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('"status":"timed_out"');
  });

  it("stays diagnosable and not ready when PostgreSQL is unavailable", async () => {
    const databaseSecret = "database-password-secret";
    const port = await findAvailablePort();
    const child = startTypeScriptProcess(mainPath, {
      DATABASE_URL: `postgresql://agent:${databaseSecret}@127.0.0.1:1/agent?connect_timeout=1`,
      AGENT_SERVER_DATABASE_CONNECTION_TIMEOUT_MS: "100",
      AGENT_SERVER_DEPENDENCY_RETRY_MS: "25",
      AGENT_SERVER_SHUTDOWN_TIMEOUT_MS: "3000",
      PORT: String(port),
    });
    const output = collectOutput(child);

    await output.waitFor('"event":"lifecycle.started"', 30_000);
    await output.waitFor('"event":"dependency.error","dependency":"postgres"', 30_000);

    const liveResponse = await fetch(`http://127.0.0.1:${port}/health/live`);
    const readyResponse = await fetch(`http://127.0.0.1:${port}/health/ready`);

    expect(liveResponse.status).toBe(200);
    expect(await liveResponse.json()).toEqual({ status: "live" });
    expect(readyResponse.status).toBe(503);
    expect(await readyResponse.json()).toEqual({
      status: "not_ready",
      reason: "migrations_pending",
    });

    child.kill("SIGTERM");
    const result = await output.completed();

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('"event":"lifecycle.starting"');
    expect(result.stdout).toContain('"event":"dependency.error","dependency":"postgres"');
    expect(result.stdout).not.toContain(databaseSecret);
    expect(result.stderr).not.toContain(databaseSecret);
  }, 60_000);
});

async function findAvailablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected an assigned TCP port.");
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return address.port;
}

function startTypeScriptProcess(
  entrypoint: string,
  environment: Record<string, string> = {},
): ChildProcessWithoutNullStreams {
  return spawn(process.execPath, ["--import", "tsx", entrypoint], {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    env: { ...process.env, ...environment },
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function collectOutput(child: ChildProcessWithoutNullStreams): {
  waitFor(marker: string, timeoutMs?: number): Promise<void>;
  completed(): Promise<{ code: number | null; stdout: string; stderr: string }>;
} {
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const completed = new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code) => resolve({ code, stdout, stderr }));
    },
  );
  return {
    async waitFor(marker, timeoutMs = 15_000) {
      const deadline = Date.now() + timeoutMs;
      while (!stdout.includes(marker)) {
        if (child.exitCode !== null) {
          throw new Error(`Child exited before marker. stdout=${stdout} stderr=${stderr}`);
        }
        if (Date.now() >= deadline) {
          child.kill("SIGKILL");
          throw new Error(`Timed out waiting for child marker. stdout=${stdout} stderr=${stderr}`);
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 10));
      }
    },
    completed: () => completed,
  };
}
