import { MaterialCategory, type MaterialItem } from "../types/schema";

export const materials: MaterialItem[] = [
  {
    type: "rect",
    name: "矩形",
    category: MaterialCategory.BASIC_SHAPE,
    thumbnail: "",
    defaultVisual: { width: 160, height: 96, renderType: "rect" },
  },
  {
    type: "circle",
    name: "圆形",
    category: MaterialCategory.BASIC_SHAPE,
    thumbnail: "",
    defaultVisual: { width: 120, height: 120, renderType: "circle" },
  },
  {
    type: "polygon",
    name: "多边形",
    category: MaterialCategory.BASIC_SHAPE,
    thumbnail: "",
    defaultVisual: { width: 140, height: 140, renderType: "polygon" },
  },
];
