import Konva from "konva";
import type { StyleRule } from "../../types/schema";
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

export function mountChillerStates(
  render: NodeRenderRef,
  rules: readonly StyleRule[],
  values: Readonly<BindingValues>,
  messages: StageUiMessages,
  simulated: boolean,
  issue: FeedbackIssues[string] | undefined,
  assets: StateAssets,
) {
  const labels = messages.rotationFeedback ?? ROTATION_FEEDBACK_LABELS.zh;
  const lost = issue === "interrupted" || issue === "authPaused" || issue === "missingDevice";
  const result = evaluateStyleRules(rules, lost ? {} : values);
  const overlay = new StateOverlay({ listening: false });
  render.group.add(overlay);
  const setImage = render.setStateImage;
  const { width, height } = render.primaryShape.size();
  const source = result.stateImage;
  const parts = [
    ...(simulated ? [labels.simulated] : []),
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
  let x = 0;
  for (const signal of result.signals) {
    if (!signal.lamp) continue;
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
    x += 16;
  }
  if (result.compressorVisible) {
    overlay.add(
      new Konva.Line({
        name: "compressor",
        points: [width * 0.4, height * 0.4, width * 0.6, height * 0.5, width * 0.4, height * 0.6],
        closed: true,
        fill: "#16a34a",
        stroke: "#fff",
        strokeWidth: 1,
      }),
    );
  }
  if (source && setImage) {
    const src = assets.resolveMaterialByType?.(source)?.defaultVisual.src;
    setImage(null);
    const fail = () => {
      if (!overlay.getParent()) return;
      marker.text([text, labels.imageFailed + " · " + source].filter(Boolean).join(" · "));
      marker.getParent()?.show();
      overlay.getLayer()?.batchDraw();
    };
    const show = (image: HTMLImageElement) => {
      if (!overlay.getParent()) return;
      setImage(image);
      overlay.getLayer()?.batchDraw();
    };
    if (src && assets.imageCache) {
      const cached = assets.imageCache.getCachedImage(src);
      if (cached) show(cached);
      else void assets.imageCache.loadHtmlImage(src).then(show, fail);
    } else fail();
  }
  return {
    paint: () => false,
    clear() {
      if (source) setImage?.();
      overlay.destroy();
    },
  };
}
