import { ease } from "./easing";
import type { SequenceInput } from "../types/scenario";
import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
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

type Labels = (typeof import("./simulation").simulationLabels)["en-US"];
type Problem = {
  error: "missing" | "time" | "input" | "cycle" | "unreachable" | "timeoutStop";
  id: string;
  after?: string;
};
export function sequenceReason(problem: Problem, labels: Labels) {
  const code = problem.error;
  return [
    labels[code === "missing" ? "missingStep" : code === "time" ? "timeError" : code],
    problem.id,
    problem.after,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function sequenceStatus(doc: ReadonlyEditorDocument, labels: Labels) {
  const plan = planSequence(doc);
  if (plan.error) return { ready: false, text: sequenceReason(plan, labels) };
  const names = (relation: "condition" | "event") => [
    ...new Set(
      doc.nodes.flatMap((n) => (n.sequence?.relation === relation ? [n.sequence.signal!] : [])),
    ),
  ];
  return {
    conditions: names("condition"),
    events: names("event"),
    ready: !!plan.duration,
    text: Number.isFinite(plan.duration)
      ? plan.duration
        ? plan.duration + " ms"
        : ""
      : labels.openEnded,
  };
}

type Signals = {
  position: number;
  released: Map<string, number>;
  conditions: Map<string, number>;
};
export function planSequence(doc: ReadonlyEditorDocument, signals?: Signals) {
  const nodes = doc.nodes.filter((n) => n.sequence);
  const byNode = new Map(nodes.map((n) => [n.id, n]));
  const byId = new Map(nodes.map((n) => [n.id, n.sequence!]));
  const issues: Problem[] = [];
  const starts = new Map<string, number>();
  const visited = new Set<string>();
  const waiting = new Map<string, number>();
  let guaranteedStop = Infinity;
  let duration = 0,
    stopAt = Infinity,
    nextDeadline = Infinity;
  // Walk each predecessor chain once. Only the repeated suffix belongs to a cycle.
  for (const node of nodes) {
    const chain = new Set<string>();
    let cursor: string | undefined = node.id;
    while (cursor && byId.has(cursor) && !visited.has(cursor)) {
      if (chain.has(cursor)) {
        const path = [...chain];
        for (const id of path.slice(path.indexOf(cursor)))
          issues.push({ error: "cycle", id, after: byId.get(id)!.after });
        break;
      }
      chain.add(cursor);
      cursor = byId.get(cursor)!.after;
    }
    for (const id of [...chain].reverse()) {
      visited.add(id);
      const step = byId.get(id)!;
      const fields = sources(doc, byNode.get(id)!);
      if (!validSequenceStep(step) || step.inputs.some((i) => !fields.has(key(i)))) {
        issues.push({ error: "input", id });
        continue;
      }
      let at = step.delay ?? 0;
      const { after, relation } = step;
      if (after) {
        const parent = byId.get(after);
        if (!parent) {
          issues.push({ error: "missing", id, after });
          continue;
        }
        const count = parent.cycles ?? 1;
        if (
          (relation === "finish" && !count) ||
          (relation === "cycles" && count && step.threshold! > count)
        ) {
          issues.push({ error: "unreachable", id, after });
          continue;
        }
        const start = starts.get(after);
        if (start === undefined) continue;
        let wait = 0;
        if (relation === "finish") wait = parent.duration * count;
        if (relation === "progress") wait = Math.ceil((parent.duration * step.threshold!) / 100);
        if (relation === "cycles") wait = parent.duration * step.threshold!;
        if (step.signal) {
          const held = relation === "condition" ? signals?.conditions.get(step.signal) : undefined;
          if (held !== undefined && signals && start > signals.position)
            nextDeadline = Math.min(nextDeadline, start);
          const release =
            signals?.released.get(id) ?? (signals && start <= signals.position ? held : undefined);
          wait = release === undefined ? Infinity : Math.max(0, release - start);
          if (signals && release !== undefined && start <= signals.position)
            signals.released.set(id, start + wait);
        }
        const timeout = step.timeoutMs ?? Infinity;
        if (timeout < wait) {
          const deadline = start + timeout;
          if (!Number.isSafeInteger(deadline)) {
            issues.push({ error: "time", id });
            continue;
          }
          if (step.onTimeout === "stop") {
            stopAt = Math.min(stopAt, deadline);
            if (!step.signal) {
              guaranteedStop = Math.min(guaranteedStop, deadline);
              issues.push({ error: "timeoutStop", id, after });
              continue;
            }
          } else if (!step.signal || deadline <= (signals?.position ?? 0)) wait = timeout;
          else nextDeadline = Math.min(nextDeadline, deadline);
        }
        if (wait === Infinity) {
          if (step.signal) waiting.set(id, start);
          duration = Infinity;
          continue;
        }
        at = start + wait + (step.delay ?? 0);
      }
      const end = at + step.duration * (step.cycles ?? 1);
      if (!Number.isSafeInteger(end)) {
        issues.push({ error: "time", id });
        continue;
      }
      starts.set(id, at);
      duration = step.cycles === 0 ? Infinity : Math.max(duration, end);
    }
  }
  const blocking = issues.find((i) => i.error !== "timeoutStop");
  if (blocking) return { ...blocking, issues };
  if (guaranteedStop !== Infinity) {
    duration = Math.min(duration, guaranteedStop);
    for (const [id, at] of starts) if (at >= guaranteedStop) starts.delete(id);
  }
  return { error: undefined, duration, starts, issues, waiting, stopAt, nextDeadline };
}

function interpolate(input: DeepReadonly<SequenceInput>, time: number) {
  let start = 0,
    value = Number(input.value);
  for (const key of input.keyframes!) {
    if (time < key.at) {
      const p = Math.min(1, Math.max(0, ease(key.easing, (time - start) / (key.at - start))));
      return value * (1 - p) + key.value * p;
    }
    start = key.at;
    value = key.value;
  }
  return value;
}

export function sequenceFrames(doc: ReadonlyEditorDocument, starts: Map<string, number>) {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  type Frame = ReturnType<typeof projectScenarioInputs>;
  function merge(target: Frame, source: Frame) {
    for (const k of ["nodeBindingValues", "pipeBindingValues", "feedbackIssues"] as const)
      Object.defineProperties(target[k], Object.getOwnPropertyDescriptors(source[k]));
  }
  let horizon = 0;
  const frames: {
    at: number;
    frame: Frame;
    sampleStep?: number;
    sample?: (time: number) => Frame;
  }[] = [];
  const dynamic: ((time: number) => Frame)[] = [];
  for (const [id, at] of [...starts].sort((a, b) => a[1] - b[1])) {
    const node = byId.get(id)!;
    const { inputs, duration, cycles = 1 } = node.sequence!;
    // The projector emits an entry even for a binding with no readings.
    // Only this track may supply or clear its node values.
    const bindings = doc.dataSources.bindings;
    const snapshot = {
      nodes: [node],
      dataSources: {
        ...doc.dataSources,
        bindings: Object.prototype.hasOwnProperty.call(bindings, id) ? { [id]: bindings[id]! } : {},
      },
    };
    function evaluate(time: number) {
      const elapsed = time - at;
      const local = cycles && elapsed >= duration * cycles ? duration : elapsed % duration;
      return projectScenarioInputs(
        snapshot,
        inputs.map(({ keyframes, ...input }, i) =>
          keyframes ? { ...input, value: interpolate(inputs[i]!, local) } : input,
        ),
      );
    }
    if (inputs.some((i) => i.keyframes)) {
      dynamic.push(evaluate);
      horizon = Math.max(horizon, at + duration * cycles);
    }
    const next = evaluate(at);
    const last = frames[frames.length - 1];
    if (last?.at === at) {
      merge(last.frame, next);
    } else
      frames.push({
        at,
        frame: {
          nodeBindingValues: { ...last?.frame.nodeBindingValues, ...next.nodeBindingValues },
          pipeBindingValues: { ...last?.frame.pipeBindingValues, ...next.pipeBindingValues },
          feedbackIssues: { ...last?.frame.feedbackIssues, ...next.feedbackIssues },
        },
      });
    const packet = frames[frames.length - 1]!;
    const count = dynamic.length;
    if (count) packet.sampleStep = Math.max(20, Math.ceil((horizon - at) / 2048));
    if (count)
      packet.sample = (time) => {
        const result = {
          nodeBindingValues: { ...packet.frame.nodeBindingValues },
          pipeBindingValues: { ...packet.frame.pipeBindingValues },
          feedbackIssues: { ...packet.frame.feedbackIssues },
        };
        for (let i = 0; i < count; i++) {
          const part = dynamic[i]!(time);
          merge(result, part);
        }
        return result;
      };
  }
  return frames;
}
