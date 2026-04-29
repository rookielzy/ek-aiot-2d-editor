import { MaterialCategory, type MaterialItem } from "@ek-aiot/2d-editor-core";

type MaterialMessages = {
  rect: string;
  circle: string;
  polygon: string;
  textSingle: string;
  textMulti: string;
};

const DEFAULT_MATERIAL_MESSAGES: MaterialMessages = {
  rect: "矩形",
  circle: "圆形",
  polygon: "多边形",
  textSingle: "单行文本",
  textMulti: "多行文本",
};

export function createBuiltinMaterials(
  materialMessages: MaterialMessages = DEFAULT_MATERIAL_MESSAGES,
): MaterialItem[] {
  return [
    {
      type: "rect",
      name: materialMessages.rect,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 160, height: 96, renderType: "rect" },
    },
    {
      type: "circle",
      name: materialMessages.circle,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 120, height: 120, renderType: "circle" },
    },
    {
      type: "polygon",
      name: materialMessages.polygon,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 140, height: 140, renderType: "polygon" },
    },
    {
      type: "text_single",
      name: materialMessages.textSingle,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 200, height: 48, renderType: "text" },
    },
    {
      type: "text_multi",
      name: materialMessages.textMulti,
      category: MaterialCategory.BASIC_SHAPE,
      thumbnail: "",
      defaultVisual: { width: 260, height: 120, renderType: "text" },
    },
  ];
}

export const builtinMaterials: MaterialItem[] = createBuiltinMaterials();
