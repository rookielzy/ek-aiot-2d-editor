import Konva from "konva";

export interface StageHandle {
  stage: Konva.Stage;
  destroy: () => void;
}

export function createStage(container: HTMLDivElement): StageHandle {
  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 240);

  const stage = new Konva.Stage({
    container,
    width,
    height,
  });

  const layer = new Konva.Layer();
  stage.add(layer);

  layer.add(
    new Konva.Rect({
      x: 24,
      y: 24,
      width: 160,
      height: 96,
      fill: "#0ea5e9",
      opacity: 0.25,
    }),
  );

  layer.draw();

  return { stage, destroy: () => stage.destroy() };
}
