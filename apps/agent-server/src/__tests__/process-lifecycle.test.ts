import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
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

  it("fails startup safely when PostgreSQL is unavailable", async () => {
    const databaseSecret = "database-password-secret";
    const child = startTypeScriptProcess(mainPath, {
      DATABASE_URL: `postgresql://agent:${databaseSecret}@127.0.0.1:1/agent?connect_timeout=1`,
      AGENT_SERVER_DATABASE_CONNECTION_TIMEOUT_MS: "100",
      AGENT_SERVER_SHUTDOWN_TIMEOUT_MS: "90",
    });

    const result = await collectOutput(child).completed();

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('"event":"lifecycle.starting"');
    expect(result.stdout).toContain('"event":"lifecycle.startup_failed"');
    expect(result.stdout).not.toContain(databaseSecret);
    expect(result.stderr).not.toContain(databaseSecret);
  });
});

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
  waitFor(marker: string): Promise<void>;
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
    async waitFor(marker) {
      const deadline = Date.now() + 5_000;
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
