import Konva from "konva";
import {
  effectKey,
  motionEffects,
  resolveEffect,
  type MotionEffect,
} from "../../runtime/customEffect";
import { motionInputs, motionIssueKey, type NodeInstance } from "../../types/schema";
import type { BindingRuntimeValue, FeedbackIssues, NodeBindingValues } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import { badge } from "./rotationPlayback";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";

type Instance = {
  marker: Konva.Text;
  surface?: Konva.Image;
  node: NodeInstance;
  owner: Konva.Group;
  key: string;
  seconds: number;
  speed: number;
  effect?: MotionEffect;
  player?: ReturnType<MotionEffect["create"]>;
  values: Record<string, number>;
  failed?: boolean;
  isStatic?: boolean;
  inputs: {
    property: string;
    issueKey: string;
    value?: BindingRuntimeValue;
    issue?: FeedbackIssues[string];
  }[];
};
function release(item: Instance) {
  item.surface?.destroy();
  item.surface = undefined;
  const player = item.player;
  item.player = undefined;
  item.speed = 0;
  try {
    player?.dispose();
  } catch {
    /* A failing host cleanup must not block the next instance. */
  }
}
function show(item: Instance, text: string, transform = { x: 0, y: 0, rotation: 0, opacity: 1 }) {
  item.surface?.hide();
  item.marker.text(text);
  item.marker.getParent()?.setAttrs({ ...transform, visible: true });
}
export function createCustomPlayback(
  rate: (id: string) => number,
  staticMode: (id: string) => boolean,
) {
  const items = new Map<string, Instance>();
  let labels = ROTATION_FEEDBACK_LABELS.zh;
  function paint(item: Instance) {
    try {
      const result = item.player
        ? item.player.frame(item.seconds, item.values)
        : item.effect!.staticFrame(item.values);
      if (result === null || (typeof result === "object" && "canvas" in result)) {
        item.marker.getParent()?.hide();
        if (result) {
          if (!item.surface) {
            item.surface = new Konva.Image({
              name: "custom-surface",
              listening: false,
              image: result.canvas,
            });
            item.owner.add(item.surface);
          }
          item.surface.setAttrs({
            image: result.canvas,
            width: item.node.visual.width,
            height: item.node.visual.height,
            visible: true,
          });
        } else item.surface?.hide();
        return;
      }
      if (typeof result === "string") show(item, result);
      else {
        const { text, x = 0, y = 0, rotation = 0, opacity = 1 } = result;
        if (typeof text !== "string" || ![x, y, rotation, opacity].every(Number.isFinite))
          throw Error();
        show(item, text, { x, y, rotation, opacity });
      }
    } catch {
      release(item);
      item.failed = true;
      show(item, labels.failedEffect + " " + item.key);
    }
  }
  function remove(id: string, item: Instance) {
    items.delete(id);
    release(item);
    item.marker.getParent()?.destroy();
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    messages: StageUiMessages,
    values: NodeBindingValues | undefined,
    illustrations: boolean,
    issues: FeedbackIssues,
    readingsOnly: boolean,
  ) {
    labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    if (!readingsOnly)
      for (const [id, item] of items)
        if (
          !nodes.get(id)?.motion?.custom ||
          renders.get(id)?.group !== item.owner ||
          (item.surface && nodes.get(id) !== item.node)
        )
          remove(id, item);
    for (const id of (readingsOnly ? items : nodes).keys()) {
      const node = nodes.get(id);
      if (!node) continue;
      const rule = node.motion?.custom,
        owner = renders.get(id)?.group;
      if (!rule || !owner) continue;

      const key = effectKey(rule);
      let item = items.get(id);
      if (!item) {
        item = {
          marker: badge(owner, { x: 0, y: 0 }, "", "custom-effect"),
          owner,
          node,
          key,
          seconds: 0,
          speed: 0,
          values: {},
          inputs: [],
        };
        items.set(id, item);
      }
      if (!readingsOnly)
        item.inputs = motionInputs({ custom: rule }).map(({ propertyId }) => ({
          property: propertyId!,
          issueKey: motionIssueKey(id, { propertyId: propertyId! }),
        }));
      item.node = node;
      const isStatic = (!illustrations && !item.inputs.length) || staticMode(id);
      // Freeze the displayed frame even if readings expire. Unregistration still takes priority.
      if (
        item.surface &&
        !isStatic &&
        !rate(id) &&
        item.key === key &&
        item.effect &&
        motionEffects().includes(item.effect)
      ) {
        item.speed = 0;
        continue;
      }
      let changed = false;
      let problem: FeedbackIssues[string] | "empty" | "wrongType" | undefined;
      for (const input of item.inputs) {
        const value = values?.[id]?.[input.property],
          issue = issues[input.issueKey];
        if (!Object.is(value, input.value) || input.issue !== issue) changed = true;
        input.value = value;
        input.issue = issue;
        problem ??=
          issue ??
          (value === null
            ? "empty"
            : value !== undefined && !Number.isFinite(value)
              ? "wrongType"
              : undefined);
      }
      if (readingsOnly && !changed) continue;
      const result = resolveEffect(rule, node.type, (property) => {
        const v = values?.[id]?.[property];
        return typeof v === "number" ? v : undefined;
      });
      item.key = key;
      if (typeof result === "string" || problem) {
        release(item);
        item.effect = undefined;
        const reason =
          typeof result === "string" && result !== "waitingEffect"
            ? result
            : (problem ?? "waitingEffect");
        show(item, labels[reason] + " " + key);
        continue;
      }
      if (item.effect !== result.effect) {
        release(item);
        item.effect = result.effect;
        item.seconds = 0;
        item.failed = false;
      }
      if (item.isStatic !== isStatic) item.failed = false;
      item.isStatic = isStatic;
      if (item.failed) continue;
      item.values = result.values;
      if (isStatic) release(item);
      else {
        item.speed = rate(id);
        try {
          item.player ??= result.effect.create({
            id,
            type: node.type,
            width: node.visual.width,
            height: node.visual.height,
          });
        } catch {
          item.failed = true;
          item.speed = 0;
          show(item, labels.failedEffect + " " + key);
          continue;
        }
      }
      paint(item);
    }
  }
  return {
    sync,
    clear() {
      items.forEach((item, id) => remove(id, item));
    },
    count() {
      let count = 0;
      for (const item of items.values()) if (item.speed) count++;
      return count;
    },
    advance(delta: number) {
      let stopped = false;
      for (const item of items.values())
        if (item.speed) {
          item.seconds += delta * item.speed;
          paint(item);
          if (item.failed) stopped = true;
        }
      return stopped;
    },
  };
}
