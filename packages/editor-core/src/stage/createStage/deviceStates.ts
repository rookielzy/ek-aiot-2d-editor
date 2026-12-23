import { CoverBudgetError, type StageImage } from "../imageCache";
import Konva from "konva";
import type { NodeInstance, StyleRule } from "../../types/schema";
import type { BindingValues, FeedbackIssues } from "../../types/runtime";
import type { NodeRenderRef, StageUiMessages } from "../types";
import type { ImageCacheHandle } from "../imageCache";
import type { CreateStageOptions } from "./publicTypes";
import { evaluateStyleRules } from "../../runtime/styleRules";
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { badge } from "./rotationPlayback";

export type StateAssets = {
  imageCache?: ImageCacheHandle;
  resolveMaterialByType?: CreateStageOptions["resolveMaterialByType"];
};

class StateOverlay extends Konva.Group {
  override getClientRect(options: Parameters<Konva.Group["getClientRect"]>[0] = {}) {
    if (options.relativeTo === this.getParent()) return { x: 0, y: 0, width: 0, height: 0 };
    return super.getClientRect(options);
  }
}

export function mountDeviceStates(
  render: NodeRenderRef,
  node: NodeInstance,
  rules: readonly StyleRule[],
  values: Readonly<BindingValues>,
  messages: StageUiMessages,
  simulated: boolean,
  issue: FeedbackIssues[string] | undefined,
  assets: StateAssets,
  notes: string[] = [],
) {
  const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
  const lost = issue === "interrupted" || issue === "authPaused" || issue === "missingDevice";
  const result = evaluateStyleRules(
    rules,
    lost
      ? Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith("\0motion.")))
      : values,
  );
  const overlay = new StateOverlay({ listening: false });
  render.group.add(overlay);
  const setImage = render.setStateImage;
  const hidePanel = result.panelVisible === false;
  const source = result.stateImage ?? (hidePanel ? "chiller" : undefined);
  const parts = [
    ...(simulated ? [labels.simulated] : []),
    ...notes,
    ...result.signals.map((s) => [s.icon, s.text].filter(Boolean).join(" ")),
  ];
  const missing = new Set(
    rules.filter((r) => result.missing.includes(r.id)).map((r) => r.propertyId),
  );
  if (missing.size)
    parts.push((issue ? labels[issue] : labels.unknownSignal) + " · " + [...missing].join(", "));
  const text = parts.join(" · ");
  const marker = badge(overlay, { x: 0, y: -30 }, text, "style-feedback");
  marker.getParent()?.visible(!!text);
  let nextSlot =
    node.type === "group_control_cabinet" || node.type === "plate_heat_exchanger" ? 2 : 0;
  for (const signal of result.signals) {
    if (!signal.lamp) continue;
    const slot = signal.slot;
    const x = 16 * (slot === undefined ? nextSlot++ : slot === "running" || slot === "hot" ? 0 : 1);
    if (slot === "hot" || slot === "cold") {
      const { width, height } = node.visual;
      const y = height * (slot === "hot" ? 0.38 : 0.68);
      const points = [width * 0.13, y, width * 0.87, y];
      const thickness = Math.min(5, width * 0.05, height * 0.06);
      overlay.add(
        new Konva.Line({ points, stroke: "#fff", strokeWidth: thickness + 2, lineCap: "round" }),
        new Konva.Line({
          name: slot + "-path",
          points,
          stroke: signal.lamp,
          strokeWidth: thickness,
          lineCap: "round",
        }),
      );
    }
    overlay.add(
      new Konva.Circle({
        name: "signal-lamp",
        x: x + 7,
        y: 7,
        radius: 6,
        fill: signal.lamp,
        stroke: "#fff",
        strokeWidth: 1,
      }),
    );
  }
  if (source && setImage) {
    const visual = assets.resolveMaterialByType?.(source)?.defaultVisual;
    const src = hidePanel ? visual?.panelOffSrc : visual?.src;
    setImage(null);
    const fail = (error?: Error) => {
      const reason = error instanceof CoverBudgetError ? labels.coverBudget : labels.imageFailed;
      if (!overlay.getParent()) return;
      marker.text(
        [text, reason + " · " + source + (hidePanel ? " · " + labels.panelVisible : "")]
          .filter(Boolean)
          .join(" · "),
      );
      marker.getParent()?.show();
      overlay.getLayer()?.batchDraw();
    };
    const show = (image: StageImage) => {
      if (!overlay.getParent()) return;
      setImage(image);
      overlay.getLayer()?.batchDraw();
    };
    if (src && assets.imageCache) {
      const cached = assets.imageCache.getCachedImage(src, render.group);
      if (cached) show(cached);
      else void assets.imageCache.loadHtmlImage(src, render.group).then(show, fail);
    } else fail();
  }
  return {
    inspect: () => result,
    paint: () => false,
    clear() {
      if (source) setImage?.();
      overlay.destroy();
    },
  };
}
