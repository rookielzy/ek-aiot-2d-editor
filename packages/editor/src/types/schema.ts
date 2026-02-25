export const MaterialCategory = {
  HVAC: "hvac",
  SENSOR: "sensor",
  BASIC_SHAPE: "basic_shape",
} as const;

export type MaterialCategory = (typeof MaterialCategory)[keyof typeof MaterialCategory];

export type MaterialRenderType = "image" | "svg" | "rect" | "circle";

export interface MaterialItem {
  type: string;
  name: string;
  category: MaterialCategory;
  thumbnail: string;
  defaultVisual: {
    width: number;
    height: number;
    renderType: MaterialRenderType;
    src?: string;
  };
}

export interface DataBindingItem {
  id: string;
  propertyId: string;
  propertyName: string;
  relativeVisual: {
    x: number;
    y: number;
    fontSize: number;
    fill: string;
    fontFamily: string;
    align: "left" | "center" | "right";
    visible: boolean;
  };
  format: {
    unit: string;
    precision: number;
    prefix?: string;
    suffix?: string;
  };
}

export interface NodeInstance {
  id: string;
  type: string;
  name: string;
  visual: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    zIndex: number;
    scaleX: number;
    scaleY: number;
    opacity: number;
    visible: boolean;
  };
  businessData: {
    deviceInfo: {
      isBound: boolean;
      deviceId?: string;
      deviceName?: string;
    };
    dataBindings: DataBindingItem[];
  };
}
