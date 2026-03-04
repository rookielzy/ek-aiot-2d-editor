# 需求文档.md

## 1. Scope and Framing (边界与前提设定)

- **核心目标**：跑通基于 Vue3 + TS + Tailwind + Pinia + Konva.js 的核心技术栈，验证“拖拽入画 -> 调整属性(含数据挂载) -> 数据序列化”的 2D 编辑器闭环。
- **业务场景**：支持快速构建工业物联网（IIoT）与能效优化场景的静态设备拓扑图与监控大屏底图，预留标准化的动态遥测数据订阅接口。
- **不在 MVP 范围内**：节点连线引擎、多人实时协同、复杂动画、多图表关联路由。

---

## 2. 核心需求层级列表 (Hierarchical Feature List)

| L1 领域 (Domain)    | L2 模块 (Module) | L3 功能 (Feature)  | L4 子功能 (Sub-feature)      | 功能描述 (Description)                                                          | 备注 (Notes)               |
| ------------------- | ---------------- | ------------------ | ---------------------------- | ------------------------------------------------------------------------------- | -------------------------- |
| **1. 核心画布区**   | 1.1 渲染引擎     | 1.1.1 基础画布     | 1.1.1.1 动态宽高与网格       | 基于 Konva 渲染固定/自适应大小画布，支持背景网格线                              | 依赖 Konva.Stage           |
|                     |                  | 1.1.2 视角控制     | 1.1.2.1 缩放 (Zoom)          | 支持鼠标滚轮缩放画布大小                                                        |                            |
|                     |                  |                    | 1.1.2.2 漫游 (Pan)           | 支持按住空格/右键拖拽平移画布                                                   |                            |
|                     | 1.2 交互引擎     | 1.2.1 元素选择     | 1.2.1.1 单选与多选           | 点击单选，Shift/框选实现多选图形                                                |                            |
|                     |                  | 1.2.2 基础变换     | 1.2.2.1 拖拽移动             | 拖拽改变节点绝对坐标                                                            |                            |
|                     |                  |                    | 1.2.2.2 缩放与旋转           | 利用 Konva.Transformer 实现形变和旋转                                           |                            |
|                     |                  | 1.2.3 组合联动     | 1.2.3.1 相对坐标挂载         | **利用 Konva.Group 将动态数据项与主图元编组，实现数据项基于相对坐标的联动拖拽** | 实现视图与数据解耦的关键点 |
| **2. 物料面板(左)** | 2.1 基础图元     | 2.1.1 基础几何     | 2.1.1.1 矩形、圆形、多边形   | 提供最基础的形状拖拽入库能力                                                    | 拖拽使用 HTML5 Drag&Drop   |
|                     |                  | 2.1.2 文本图元     | 2.1.2.1 单行/多行文本        | 支持在画布上直接编辑文本内容                                                    |                            |
|                     | 2.2 业务物料     | 2.2.1 暖通设备     | 2.2.1.1 主机、水泵、冷却塔   | 预置能效优化场景的专属 SVG/PNG 业务节点                                         | 遵循标准 Material Schema   |
|                     |                  | 2.2.2 监测仪表     | 2.2.2.1 温湿度计、电表       | 预置数据监测类业务节点                                                          |                            |
| **3. 属性面板(右)** | 3.1 样式属性     | 3.1.1 外观设置     | 3.1.1.1 填充、边框色、透明度 | 绑定选中的图元，动态修改外观                                                    | Pinia 状态与组件双向绑定   |
|                     | 3.2 几何属性     | 3.2.1 坐标与尺寸   | 3.2.1.1 X/Y、W/H、角度       | 精确输入数值修改节点位置和大小                                                  |                            |
|                     | 3.3 业务属性     | 3.3.1 静态设备绑定 | 3.3.1.1 设备 ID 与名称       | 为图元绑定实际工业设备标识 (deviceId)                                           | 提供唯一的数据订阅基础     |
|                     |                  | 3.3.2 动态测点挂载 | 3.3.2.1 数据项增删改         | **为已绑定设备添加数据项(如进出水温度)，配置其相对坐标、格式化规则及样式**      | 产出标准化的 dataBindings  |
| **4. 顶部工具栏**   | 4.1 数据流转     | 4.1.1 导入导出     | 4.1.1.1 导出/导入 JSON       | 将包含视图态与订阅规则的 Pinia 状态序列化或反序列化                             | 编辑器核心数据闭环         |
|                     |                  | 4.1.2 图片导出     | 4.1.2.1 导出 PNG             | 将画布内容导出为图片                                                            |                            |
|                     | 4.2 快捷操作     | 4.2.1 历史记录     | 4.2.1.1 撤销 (Undo)/重做     | 基于状态快照实现操作回退                                                        | 建议 MVP 后期做            |
|                     |                  | 4.2.2 节点操作     | 4.2.2.1 复制/粘贴/删除       | 基础的节点管理功能                                                              |                            |

---

## 3. 功能优先级评估 (Priority Table)

| 功能 (Feature)               | 评估法 | 评分/级别   | 开发成本 | 依赖关系        | 优先级依据 (Rationale)                                   |
| ---------------------------- | ------ | ----------- | -------- | --------------- | -------------------------------------------------------- |
| 画布渲染与网格               | MoSCoW | Must Have   | Low      | 无              | 承载所有可视化的基础容器。                               |
| 业务物料拖拽入画             | MoSCoW | Must Have   | Medium   | 画布渲染        | 核心“增”的能力，直接体现业务价值。                       |
| 基于 Group 的节点联动拖拽    | MoSCoW | Must Have   | Medium   | 基础图形        | 核心“改”的能力，为后续数据项跟随提供底层支持。           |
| 属性面板(几何/样式配置)      | MoSCoW | Must Have   | Medium   | 选中图形、Pinia | 验证数据驱动视图的核心架构。                             |
| 业务属性(设备绑定与测点挂载) | MoSCoW | Must Have   | High     | 属性面板        | 打通 IIoT 数据流的核心配置入口，确立标准化 JSON Schema。 |
| JSON 导入导出                | MoSCoW | Must Have   | Low      | 全局状态        | 核心闭环：验证状态数据持久化能力。                       |
| 画布缩放(Zoom)与漫游(Pan)    | MoSCoW | Should Have | Medium   | 画布渲染        | 处理复杂图纸必备，极大提升可用性。                       |
| 撤销/重做 (Undo/Redo)        | MoSCoW | Could Have  | High     | 全局状态        | 架构需早期考虑，但功能表现可延后至 v1.1。                |

---

## 4. 核心数据结构与 JSON Schema (参考标准)

系统遵循**纯数据驱动**与**视图业务解耦**原则，Pinia 中仅存储序列化 JSON 数据，不可存储 Konva 实例。

### 4.1 物料库静态定义 (Material Schema)

定义左侧物料面板中的可用组件配置。

```typescript
enum MaterialCategory {
  HVAC = "hvac", // 暖通设备
  SENSOR = "sensor", // 监测仪表
  BASIC_SHAPE = "basic_shape", // 基础几何
}

interface MaterialItem {
  type: string; // 物料唯一标识符，如 'chiller_centrifugal'
  name: string; // 显示名称
  category: MaterialCategory;
  thumbnail: string; // 缩略图
  defaultVisual: {
    // 拖入画布时的默认渲染尺寸与类型
    width: number;
    height: number;
    renderType: "image" | "svg" | "rect" | "circle";
    src?: string;
  };
}
```

### 4.2 画布节点实例结构 (Node Instance State)

拖拽至画布后，存放于 Pinia 树状结构中的实例对象。主图元与数据挂载项在渲染时通过 `Konva.Group` 进行绝对定位与相对定位的组合。

```typescript
interface NodeInstance {
  id: string; // 实例唯一 UUID
  type: string; // 对应 MaterialItem 的 type
  name: string; // 实例名称 (如 "1号冷却塔")

  // 1. 几何与视图属性 (主图元的绝对定位与外观)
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

  // 2. 纯声明式业务绑定数据
  businessData: {
    // 2.1 静态设备标识 (用于底层数据订阅)
    deviceInfo: {
      isBound: boolean;
      deviceId?: string;
      deviceName?: string;
    };
    // 2.2 动态测点挂载列表 (基于 Group 相对定位的数据展示)
    dataBindings: DataBindingItem[];
  };
}

// 单个数据项测点绑定配置
interface DataBindingItem {
  id: string; // 绑定项的唯一 UUID
  propertyId: string; // 测点标识 (如 'temp_in')
  propertyName: string; // 测点名称 (如 '进水温度')

  // 相对于父节点 (visual.x/y) 的视图偏移
  relativeVisual: {
    x: number;
    y: number;
    fontSize: number;
    fill: string;
    fontFamily: string;
    align: "left" | "center" | "right";
    visible: boolean;
  };

  // 数据展示格式化规则
  format: {
    unit: string; // 单位
    precision: number; // 小数位数
    prefix?: string; // 文本前缀
    suffix?: string; // 文本后缀
  };
}
```

### 4.3 标准 JSON 序列化示例

一个已绑定设备并挂载了“进水温度”和“出水温度”的冷却塔实例：

```json
{
  "id": "node-uuid-8899",
  "type": "cooling_tower",
  "name": "1号冷却塔",
  "visual": {
    "x": 500,
    "y": 300,
    "width": 100,
    "height": 150,
    "rotation": 0,
    "zIndex": 10,
    "scaleX": 1,
    "scaleY": 1,
    "opacity": 1,
    "visible": true
  },
  "businessData": {
    "deviceInfo": {
      "isBound": true,
      "deviceId": "TOWER_01",
      "deviceName": "1号冷却塔"
    },
    "dataBindings": [
      {
        "id": "bind-001",
        "propertyId": "temp_in",
        "propertyName": "进水温度",
        "relativeVisual": {
          "x": -20,
          "y": -30,
          "fontSize": 14,
          "fill": "#FF0000",
          "fontFamily": "Arial",
          "align": "left",
          "visible": true
        },
        "format": { "unit": "°C", "precision": 1, "prefix": "进水:" }
      },
      {
        "id": "bind-002",
        "propertyId": "temp_out",
        "propertyName": "出水温度",
        "relativeVisual": {
          "x": 80,
          "y": -30,
          "fontSize": 14,
          "fill": "#0000FF",
          "fontFamily": "Arial",
          "align": "right",
          "visible": true
        },
        "format": { "unit": "°C", "precision": 1, "prefix": "出水:" }
      }
    ]
  }
}
```
