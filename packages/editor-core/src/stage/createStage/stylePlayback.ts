import { createInputFallback } from "../../runtime/inputFallback";
import { motionFieldKey } from "../../types/schema";
import { mountDeviceStates, type StateAssets } from "./deviceStates";
import type { FeedbackIssues } from "../../types/runtime";
import type { NodeInstance, StyleRule } from "../../types/schema";
import { supportsDeviceStates, supportsStyleRules } from "../../types/schema";
import type { BindingValues, NodeBindingValues } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import { evaluateStyleRules } from "../../runtime/styleRules";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";
import type { MotionPreview } from "./publicTypes";

function makeTrack(
  render: NodeRenderRef,
  rules: readonly StyleRule[],
  values: Readonly<BindingValues>,
  messages: StageUiMessages,
  simulated: boolean,
  notes: string[],
) {
  const shape = render.primaryShape;
  const base = {
    fill: shape.fill(),
    stroke: shape.stroke(),
    strokeWidth: shape.strokeWidth(),
    opacity: shape.opacity(),
    visible: shape.visible(),
  };
  const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
  const marker = badge(render.group, { x: 0, y: -30 }, "", "style-feedback");
  let result: ReturnType<typeof evaluateStyleRules>;
  function paint(ms: number) {
    result = evaluateStyleRules(rules, values, ms);
    shape.setAttrs({ ...base, ...result.style });
    const text = [
      ...(simulated ? [labels.simulated] : []),
      ...notes,
      ...result.names,
      ...result.missing.map((id) => "! " + rules.find((rule) => rule.id === id)!.propertyId),
    ].join(" · ");
    marker.text(text);
    marker.getParent()?.visible(!!text);
    return result.moving;
  }
  return {
    inspect: () => result,
    paint,
    clear() {
      shape.setAttrs(base);
      marker.getParent()?.destroy();
    },
  };
}

export function createStylePlayback(rate: (id: string) => number, assets: StateAssets) {
  const resolve = createInputFallback();
  const tracks = new Map<string, ReturnType<typeof makeTrack>>();
  const animated = new Map<string, ReturnType<typeof makeTrack>>();
  const elapsed = new Map<string, number>();
  function clear() {
    for (const track of tracks.values()) track.clear();
    tracks.clear();
    animated.clear();
  }
  function sync(
    nodes: Map<string, NodeInstance>,
    renders: Map<string, NodeRenderRef>,
    messages: StageUiMessages,
    preview: MotionPreview | null,
    live: NodeBindingValues | undefined,
    animate: boolean,
    issues: FeedbackIssues,
  ) {
    clear();
    for (const id of elapsed.keys()) if (!nodes.has(id)) elapsed.delete(id);
    for (const [id, node] of nodes) {
      const render = renders.get(id);
      if (
        !render ||
        !node.visual.visible ||
        !supportsStyleRules(node.type) ||
        render.materialWarningFrame
      )
        continue;
      if (preview && (!("styles" in preview) || preview.nodeId !== id)) continue;
      let rules = preview && "styles" in preview ? preview.styles : node.motion?.styles;
      if (!rules?.some((rule) => rule.enabled)) continue;
      let values =
        preview && "styles" in preview
          ? preview.styleValues
          : live && Object.prototype.hasOwnProperty.call(live, id)
            ? live[id]
            : undefined;
      const notes: string[] = [];
      if (!preview && rules.some((r) => r.enabled && r.fallback)) {
        const projected = { ...values };
        const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
        rules = rules.map((rule) => {
          if (!rule.enabled || !rule.fallback) return rule;
          const key = motionFieldKey(rule);
          const raw = Object.prototype.hasOwnProperty.call(projected, key)
            ? projected[key]
            : undefined;
          const result = resolve(id, rule, raw, issues, labels, rule.equals ?? 0);
          if (!result.note) return rule;
          notes.push(rule.name + " · " + result.note);
          if (result.value === undefined) return { ...rule, enabled: false };
          const propertyId = "\0motion.policy." + rule.id;
          projected[propertyId] = result.value;
          return {
            ...rule,
            propertyId,
            device: undefined,
            ...(result.held ? { alternateWith: undefined } : {}),
          };
        });
        values = projected;
      }
      if (supportsDeviceStates(node.type)) {
        const issue =
          !preview && Object.prototype.hasOwnProperty.call(issues, id) ? issues[id] : undefined;
        tracks.set(
          id,
          mountDeviceStates(
            render,
            node,
            rules,
            values ?? {},
            messages,
            !!preview,
            issue,
            assets,
            notes,
          ),
        );
        continue;
      }
      const track = makeTrack(render, rules, values ?? {}, messages, !!preview, notes);
      tracks.set(id, track);
      if (track.paint(animate ? (elapsed.get(id) ?? 0) : 0) && animate && rate(id))
        animated.set(id, track);
    }
  }
  return {
    inspect: (id: string) => tracks.get(id)?.inspect(),
    sync,
    clear,
    reset() {
      clear();
      elapsed.clear();
    },
    count: () => animated.size,
    active: () => animated.size > 0,
    advance(seconds: number) {
      for (const [id, track] of animated) {
        const ms = (elapsed.get(id) ?? 0) + seconds * 1000 * rate(id);
        elapsed.set(id, ms);
        track.paint(ms);
      }
    },
  };
}
