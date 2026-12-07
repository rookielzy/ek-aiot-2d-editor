import { resolveUnderlayWorldSize, type UnderlaySize } from "../geometry/canvasUnderlay";
import { CanvasSizeMode, CanvasUnderlayKind } from "../types/schema";
import type { CanvasUnderlay, NodeInstance } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import { projectClampedNumber, type JsonIntentProjection } from "./contentCommandSupport";
import { cloneCanvasUnderlay } from "./documentOperations";
import { decodeCanvasUnderlayValue } from "./documentValidation";
import { projectNodeWorldCorners } from "./spatialCommandSupport";
import type { DeepReadonly, DocumentCommand } from "./types";

export interface SetCanvasUnderlayInput {
  readonly src: string;
  readonly page: number;
  /** 应用页面旋转后的 CropBox 尺寸，单位 pt。 */
  readonly pageSize: UnderlaySize;
  readonly fileName?: string;
  readonly opacity?: number;
  readonly visible?: boolean;
}

export type SetCanvasUnderlayCommandOutput = {
  /** 设置后外接框超出新画布 `[0,width]×[0,height]` 的节点 ID，按文档顺序排列。 */
  outOfBoundsNodeIds: string[];
};

type SetCanvasUnderlayIntent = { readonly underlay: JsonIntentProjection<CanvasUnderlay> };

// 允许旋转三角函数带来的浮点尾差，避免贴边节点被误报越界。
const OUT_OF_BOUNDS_EPSILON = 1e-6;

function isNodeInsideCanvas(node: DeepReadonly<NodeInstance>, size: UnderlaySize): boolean {
  return projectNodeWorldCorners(node).every(
    ({ x: worldX, y: worldY }) =>
      worldX >= -OUT_OF_BOUNDS_EPSILON &&
      worldY >= -OUT_OF_BOUNDS_EPSILON &&
      worldX <= size.width + OUT_OF_BOUNDS_EPSILON &&
      worldY <= size.height + OUT_OF_BOUNDS_EPSILON,
  );
}

function collectOutOfBoundsNodeIds(
  nodes: readonly DeepReadonly<NodeInstance>[],
  size: UnderlaySize,
): string[] {
  return nodes.filter((node) => !isNodeInsideCanvas(node, size)).map((node) => node.id);
}

function isValidPositiveSize(size: UnderlaySize | null | undefined): size is UnderlaySize {
  return (
    typeof size === "object" &&
    size !== null &&
    !Array.isArray(size) &&
    typeof size.width === "number" &&
    Number.isFinite(size.width) &&
    size.width > 0 &&
    typeof size.height === "number" &&
    Number.isFinite(size.height) &&
    size.height > 0
  );
}

export function createSetCanvasUnderlayCommand(
  input: SetCanvasUnderlayInput,
): DocumentCommand<SetCanvasUnderlayCommandOutput> {
  const rawPageSize = typeof input === "object" && input !== null ? input.pageSize : undefined;
  const validPageSize = isValidPositiveSize(rawPageSize);
  const worldSize = validPageSize ? resolveUnderlayWorldSize(rawPageSize) : { width: 1, height: 1 };
  const candidate: Partial<CanvasUnderlay> =
    typeof input === "object" && input !== null
      ? {
          kind: CanvasUnderlayKind.PDF,
          src: input.src,
          page: input.page,
          width: worldSize.width,
          height: worldSize.height,
          opacity: input.opacity ?? 1,
          visible: input.visible ?? true,
        }
      : {};
  if (typeof input === "object" && input !== null) {
    if (validPageSize) {
      candidate.pageSize = { width: rawPageSize.width, height: rawPageSize.height };
    } else if ("pageSize" in input) {
      candidate.pageSize = rawPageSize;
    }
    if (input.fileName !== undefined) candidate.fileName = input.fileName;
  }
  const decoded = decodeCanvasUnderlayValue(
    typeof input === "object" && input !== null ? candidate : input,
  );
  if (!decoded.ok) {
    throw new TypeError(
      `Invalid canvas underlay at ${decoded.error.path}: ${decoded.error.message}`,
    );
  }

  return issueDocumentCommand<SetCanvasUnderlayIntent, SetCanvasUnderlayCommandOutput>(
    { type: "canvas.underlay.set" },
    { underlay: decoded.value },
    (draft, intent) => {
      const next = intent.underlay;
      draft.canvas = {
        ...draft.canvas,
        sizeMode: CanvasSizeMode.FIXED,
        fixedSize: { width: next.width, height: next.height },
        underlay: cloneCanvasUnderlay(next),
      };
      return {
        output: { outOfBoundsNodeIds: collectOutOfBoundsNodeIds(draft.nodes, next) },
      };
    },
  );
}

export function createRemoveCanvasUnderlayCommand(): DocumentCommand {
  return issueDocumentCommand({ type: "canvas.underlay.remove" }, {}, (draft) => {
    if (!draft.canvas.underlay) return {};
    const next = { ...draft.canvas };
    delete next.underlay;
    draft.canvas = next;
    return {};
  });
}

export interface UpdateCanvasUnderlayInput {
  readonly opacity?: number;
  readonly visible?: boolean;
}

type UpdateCanvasUnderlayIntent = {
  readonly opacity: number | null;
  readonly visible: boolean | null;
};

export function createUpdateCanvasUnderlayCommand(
  input: UpdateCanvasUnderlayInput,
): DocumentCommand {
  const intent: UpdateCanvasUnderlayIntent = {
    opacity: typeof input.opacity === "number" ? projectClampedNumber(input.opacity, 0, 1) : null,
    visible: typeof input.visible === "boolean" ? input.visible : null,
  };
  return issueDocumentCommand({ type: "canvas.underlay.update" }, intent, (draft, patch) => {
    const current = draft.canvas.underlay;
    if (!current) return {};
    const opacity = patch.opacity ?? current.opacity;
    const visible = patch.visible ?? current.visible;
    if (opacity === current.opacity && visible === current.visible) return {};
    draft.canvas = { ...draft.canvas, underlay: { ...current, opacity, visible } };
    return {};
  });
}
