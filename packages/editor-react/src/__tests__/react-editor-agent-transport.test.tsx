import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { EditorDocument } from "@ek-aiot/2d-editor-core";
import { createAgentWorkspaceFixture } from "../../../../test-support/agentWorkspaceFixture";
import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";

vi.mock("../CanvasHost", () => ({ CanvasHost: () => <main /> }));
vi.mock("../components/EditorToolbar", () => ({ EditorToolbar: () => <header /> }));
vi.mock("../components/MaterialPanel", () => ({ MaterialPanel: () => <aside /> }));
vi.mock("../components/RightSidebar", () => ({ RightSidebar: () => <aside /> }));
vi.mock("../components/dataSources/DataSourcesPanel", () => ({ DataSourcesPanel: () => null }));

describe("ReactEditorShell real Agent Transport boundary", () => {
  it("sends and steers, commits a real pipe before its receipt, and preserves the active turn across panel changes", async () => {
    const fixture = createAgentWorkspaceFixture<EditorDocument>("document-integrated");
    fixture.holdCommits();
    const controller = createEditorController();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<ReactEditorShell controller={controller} agent={fixture.config} />),
    );
    const click = async (selector: string) => {
      await act(async () => host.querySelector<HTMLButtonElement>(selector)!.click());
    };
    await click('[data-testid="agent-tab"]');
    const input = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Agent"]')!;
    const send = async (content: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
          input,
          content,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () =>
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        ),
      );
    };
    await send("创建管道");
    expect(fixture.commands.some((command) => command.commandType === "turn.start")).toBe(true);
    await send("保持位置");
    expect(fixture.commands.some((command) => command.commandType === "turn.steer")).toBe(true);
    await click('[data-testid="agent-write-lease-action"]');
    await act(async () => fixture.requestPipe(controller.getSnapshot().documentRevision));
    expect(fixture.commits).toHaveLength(1);
    expect(controller.exportDocument().nodes[0]).toMatchObject({
      type: "pipe_path",
      name: "Agent 管道",
    });
    expect(
      fixture.commands.filter((command) => command.commandType === "tool.receipt"),
    ).toHaveLength(0);
    await act(async () => fixture.confirmCommit());
    expect(
      fixture.commands.filter((command) => command.commandType === "tool.receipt"),
    ).toHaveLength(1);
    expect(fixture.commits[0]?.document).toEqual(controller.exportDocument());
    await click('[data-testid="properties-tab"]');
    await click('[data-testid="agent-tab"]');
    await click('[data-shell-toggle="properties"]');
    await click('[data-shell-toggle="properties"]');
    expect(fixture.state().subscriptions).toBe(1);
    expect(fixture.commands.some((command) => command.commandType === "turn.stop")).toBe(false);
    await click('[data-testid="agent-stop-turn"]');
    expect(fixture.commands.some((command) => command.commandType === "turn.stop")).toBe(true);
    expect(controller.exportDocument().nodes).toHaveLength(1);
    await act(async () => root.unmount());
    expect(fixture.state().unsubscribes).toBe(1);
    expect(fixture.diagnostics).toEqual([]);
  });
});
