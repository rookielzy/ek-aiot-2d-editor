import type Konva from "konva";
import { effectKey, resolveEffect, type MotionEffect } from "../../runtime/customEffect";
import type { NodeInstance } from "../../types/schema";
import type { NodeBindingValues } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import { badge } from "./rotationPlayback";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";

type Instance = {
  marker: Konva.Text;
  owner: Konva.Group;
  key: string;
  seconds: number;
  speed: number;
  effect?: MotionEffect;
  player?: ReturnType<MotionEffect["create"]>;
  values: Record<string, number>;
  failed?: boolean;
};
function release(item: Instance) {
  const player = item.player;
  item.player = undefined;
  item.speed = 0;
  try {
    player?.dispose();
  } catch {
    /* A failing host cleanup must not block the next instance. */
  }
}
function show(item: Instance, text: string) {
  item.marker.setAttrs({ text, x: 0, y: 0, rotation: 0, opacity: 1 });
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
      if (typeof result === "string") show(item, result);
      else {
        const { text, x = 0, y = 0, rotation = 0, opacity = 1 } = result;
        if (typeof text !== "string" || ![x, y, rotation, opacity].every(Number.isFinite))
          throw Error();
        item.marker.setAttrs({ text, x, y, rotation, opacity });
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
  ) {
    labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
    for (const [id, item] of items)
      if (!nodes.get(id)?.motion?.custom || renders.get(id)?.group !== item.owner) remove(id, item);
    for (const [id, node] of nodes) {
      const rule = node.motion?.custom,
        owner = renders.get(id)?.group;
      if (!rule || !owner) continue;
      const illustrative = Object.values(rule.params).every((v) => typeof v === "number");
      const key = effectKey(rule);
      let item = items.get(id);
      if (!item) {
        item = {
          marker: badge(owner, { x: 0, y: 0 }, "", "custom-effect"),
          owner,
          key,
          seconds: 0,
          speed: 0,
          values: {},
        };
        items.set(id, item);
      }
      const result = resolveEffect(rule, node.type, (property) => {
        const v = values?.[id]?.[property];
        return typeof v === "number" ? v : undefined;
      });
      item.key = key;
      if (typeof result === "string") {
        release(item);
        item.effect = undefined;
        show(item, labels[result] + " " + key);
        continue;
      }
      if (item.effect !== result.effect) {
        release(item);
        item.effect = result.effect;
        item.seconds = 0;
        item.failed = false;
      }
      if (item.failed) continue;
      item.values = result.values;
      if ((!illustrations && illustrative) || staticMode(id)) release(item);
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
