import type { ReadonlyEditorDocument } from "../commands/types";
import { collectRequiredBindingSources } from "./requiredBindingKeys";
import { projectScenarioInputs, captureScenarioFrame, type SimulationRow } from "./simulation";
import { validSequenceStep } from "../types/scenario";
import type { BindingSource } from "../types/runtime";

export function hasSimulationContent(doc: ReadonlyEditorDocument) {
  return doc.nodes.some((node) => node.sequence) || collectRequiredBindingSources(doc).length > 0;
}
function key(s: BindingSource) {
  return JSON.stringify([s.connectionId, s.deviceId, s.propertyId]);
}
function sources(doc: ReadonlyEditorDocument, node: ReadonlyEditorDocument["nodes"][number]) {
  return new Set(
    collectRequiredBindingSources({ nodes: [node], dataSources: doc.dataSources }).map(key),
  );
}
export function sequenceTargets(doc: ReadonlyEditorDocument, rows: SimulationRow[]) {
  const { inputs } = captureScenarioFrame(0, rows);
  return doc.nodes.flatMap((node) => {
    const fields = sources(doc, node);
    return fields.size || node.sequence
      ? [
          {
            id: node.id,
            name: node.name,
            step: node.sequence,
            inputs: inputs.filter((i) => fields.has(key(i))),
          },
        ]
      : [];
  });
}

export function sequenceStatus(
  doc: ReadonlyEditorDocument,
  labels: (typeof import("./simulation").simulationLabels)["en-US"],
) {
  const plan = planSequence(doc);
  if (plan.error) {
    const key =
      plan.error === "missing" ? "missingStep" : plan.error === "time" ? "timeError" : plan.error;
    return { ready: false, text: labels[key] + " · " + plan.id };
  }
  return { ready: !!plan.duration, text: plan.duration ? plan.duration + " ms" : "" };
}
export function planSequence(doc: ReadonlyEditorDocument) {
  const nodes = doc.nodes.filter((n) => n.sequence);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, typeof nodes>();
  const starts = new Map<string, number>();
  for (const node of nodes) {
    const step = node.sequence!;
    const fields = sources(doc, node);
    if (!validSequenceStep(step) || step.inputs.some((i) => !fields.has(key(i))))
      return { error: "input", id: node.id } as const;
    if (!step.after) starts.set(node.id, 0);
    else {
      if (!byId.has(step.after)) return { error: "missing", id: step.after } as const;
      const list = children.get(step.after) ?? [];
      list.push(node);
      children.set(step.after, list);
    }
  }
  let duration = 0;
  // Map iteration visits children appended after their parent.
  for (const [id, at] of starts) {
    const end = at + byId.get(id)!.sequence!.duration;
    if (!Number.isSafeInteger(end)) return { error: "time", id } as const;
    duration = Math.max(duration, end);
    for (const child of children.get(id) ?? []) {
      const step = child.sequence!;
      starts.set(child.id, (step.relation === "finish" ? end : at) + (step.delay ?? 0));
    }
  }
  const blocked = nodes.find((n) => !starts.has(n.id));
  if (blocked) return { error: "cycle", id: blocked.id } as const;
  return { duration, starts };
}

export function sequenceFrames(doc: ReadonlyEditorDocument, starts: Map<string, number>) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const frames: { at: number; frame: ReturnType<typeof projectScenarioInputs> }[] = [];
  for (const [id, at] of [...starts].sort((a, b) => a[1] - b[1])) {
    const node = byId.get(id)!;
    const next = projectScenarioInputs(
      { nodes: [node], dataSources: doc.dataSources },
      node.sequence!.inputs,
    );
    const last = frames[frames.length - 1];
    if (last?.at === at) {
      for (const k of ["nodeBindingValues", "pipeBindingValues", "feedbackIssues"] as const)
        Object.defineProperties(last.frame[k], Object.getOwnPropertyDescriptors(next[k]));
    } else
      frames.push({
        at,
        frame: {
          nodeBindingValues: { ...last?.frame.nodeBindingValues, ...next.nodeBindingValues },
          pipeBindingValues: { ...last?.frame.pipeBindingValues, ...next.pipeBindingValues },
          feedbackIssues: { ...last?.frame.feedbackIssues, ...next.feedbackIssues },
        },
      });
  }
  return frames;
}
