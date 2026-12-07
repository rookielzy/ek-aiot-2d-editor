export const UNDERLAY_PX_PER_PT = 96 / 72;
export const UNDERLAY_MAX_WORLD_SIZE = 16384;

export interface UnderlaySize {
  readonly width: number;
  readonly height: number;
}

/**
 * 把 PDF 页面尺寸（pt）换算成底图世界尺寸（px）：乘以 96/72；任一边超过 16384 时
 * 等比缩小到上限以内。结果取整且每边至少为 1，宽高比误差不超过取整误差。
 */
export function resolveUnderlayWorldSize(pageSize: UnderlaySize): {
  width: number;
  height: number;
} {
  const exactWidth = pageSize.width * UNDERLAY_PX_PER_PT;
  const exactHeight = pageSize.height * UNDERLAY_PX_PER_PT;
  const longSide = Math.max(exactWidth, exactHeight);
  const scale = longSide > UNDERLAY_MAX_WORLD_SIZE ? UNDERLAY_MAX_WORLD_SIZE / longSide : 1;
  const toWorld = (exact: number): number =>
    exact === longSide && scale < 1
      ? UNDERLAY_MAX_WORLD_SIZE
      : Math.min(UNDERLAY_MAX_WORLD_SIZE, Math.max(1, Math.round(exact * scale)));
  return { width: toWorld(exactWidth), height: toWorld(exactHeight) };
}
