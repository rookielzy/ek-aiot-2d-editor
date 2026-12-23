# 数据结构与 JSON Schema

> 源码类型：`packages/editor-core/src/types/schema.ts`
> 导入校验：`packages/editor-core/src/utils/editorDocumentCodec.ts`

## Schema 版本

`EditorSchemaVersion = 6`。`parseEditorDocumentJson()` 可读取 v1–v6，成功后统一输出 v6。无通用动效的规范 v5 文档只改变版本号。

**升级顺序**　先升级 Vue、React 和所有读取文档的宿主、服务及离线工具。备份原始 JSON，再用新版本另存并在另一端重开，核对底图、拓扑、测点和管道后再替换原件。旧版读端会拒绝 v6。回退时恢复备份，切勿手改版本号。

**导入失败**　宿主应先检查 `result.ok`。若为 `false`，保留当前文档并停止覆盖保存。`parseEditorDocumentJson(text)` 的 `error` 是错误文本。需要分类和路径时，对解析后的原始对象调用 `validateEditorDocument(value)`，未知版本的 `error.category` 为 `unsupported-schema`，`error.path` 为 `schemaVersion`。

v1–v4 先沿用 [v5 迁移规则](./adr/0078-schema-v5-unified-data-binding-and-visual-rules-removal.md)，再与原生 v5 一起升至 v6。

- v1 初始化空拓扑且不推断端口。v2 起要求显式提供 `topologicalConnections`。v3 起保留可选底图。v1–v3 忽略旧 `runtimeDatasets` 并初始化空数据源。
- v4 保留合法连接、节点绑定及对应测点。v4–v6 缺少 `dataSources` 时补空集合。只有 v1–v4 会清空无设备归属的测点。各版本均忽略 `businessData.deviceInfo` 和 `runtimeStyle`。
- 旧管道的 `flowBindingKey` 和 `flowSpeedBindingKey` 无法确定连接，导入时丢弃。动画开关、方向值与速度配置保留。v5 已有的 `flowBinding` 与 `flowSpeedBinding` 保留完整引用。

**组合条件（v6）**　在 Vue 或 React 的旋转规则抽屉中，把驱动切换为「组合条件」，选择连接、设备和字段。用「包成组」添加同级条件，再选择全部或任意。「取反」作用于当前项或整组。展开可分别查看编辑采样和模拟判断。模拟值留空表示缺值，模拟质量可以选择过期或质量差。试播只使用模拟输入。取消放弃草稿，应用后可一次撤销。由单条反馈切换时沿用运行值并固定当前来源，原离线标记和反馈失效策略仅适用于单条反馈。

`motion.rotation.conditions` 与单条反馈互斥，不适用于阀位。叶子例如 `{"device":{"connectionId":"station","deviceId":"pump"},"propertyId":"temperature","type":"number","op":"gt","values":[80]}`。组使用 `op`（all、any 或 not）和非空 children，not 只取一项。含根最多 8 层、64 项，多值最多 128 个。区间默认闭合，openLeft / openRight 为 true 时排除对应端点。无画布调用 `evaluateCondition(tree, read)`，回调按叶子返回 value 和可选 issue。result 为 true、false 或 null，可传给 evaluateRotation 的第四个参数。缺值、质量异常和类型错误使普通比较未知，取反仍未知。全部中有假则假，任意中有真则真。可显式判断可用、不可用、缺值、质量差和过期。文档仅存配置。

**时序触发（v6）**　在旋转抽屉的组合条件下选择触发方式。省略 `motion.rotation.trigger` 时持续跟随当前结果。首次有效输入和未知后的首包只建立基准。条件预览显示瞬时判断，运行时按以下配置控制画面，不修改读数或宿主告警。

- 例如温度大于 80 时配置 `{"mode":"enter","enterMs":3000,"exitThreshold":75,"cooldownMs":5000}`。从未命中变为连续超限 3 秒后提示一次，回落到 75 或以下才退出。低于型比较的退出阈值应高于进入阈值。等待期间反向即取消。退出延迟 `exitMs` 与命中后的最短保持 `holdMs` 同时满足才退出。
- `continuous` 持续跟随，`enter` 和 `exit` 分别响应进入和退出，`crossUp` 与 `crossDown` 根据单个数值比较的方向识别上下穿越。事件提示时长 `pulseMs` 默认 500 毫秒，冷却期间不补发。所有时间单位为毫秒，最长一天。
- 单字段 `change` 比较原值，数字可设正的最小变化量 `minDelta`。`delta` 要求该值，取最近 `windowSamples` 次有效输入的首尾绝对差，默认 2 次，可设 2 至 1024 次。样本不足为未知，相邻值相同不重播。Stage 按字段序号、采样时间或接收时间识别重复快照，缺少这些信息时，相同读数只计一次。变化模式使用原值，不要求比较结果为真。
- 无画布时每条规则创建独立的 `createTemporalTrigger(trigger, conditions.op)`。每个新快照调用一次 `sample(evaluateCondition(conditions, read), nowMs)`，按返回的 `due` 调用 `advance(nowMs)`。使用同一单调时钟，读取 `active` 和 `fired`。断线时传入 `{result:null}`。只持久化配置。

数字比较叶子可附加 `calculation`。例如实际功率为主字段 A，额定功率为 B，使用 `{"expression":"A/B","unit":"kW","inputs":[{"device":{"connectionId":"station","deviceId":"pump"},"propertyId":"rated","unit":"kW"}]}`。60 kW 除以 80 kW 得 0.75，可与 `values:[0.5]` 比较。额外字段按顺序命名为 B 到 H，所有已选字段都须使用。单位随选择保存，空串表示无单位。实时设备字段和提供 `unit` 的求值回调会核对保存的单位，发生变化时返回未知。宿主只提供读数时沿用保存的单位。无量纲比例不能与带单位的读数相加减。同单位相除消去单位，可用常数缩放、偏移或限幅。不换算不同单位，不生成复合单位。

表达式支持十进制数、括号、一元正负号、按通常优先级的 `+ - * /`、二元 min/max/ratio（ratio 等价于除法）、一元 abs/round/floor/ceil 和 clamp(值, 下限, 上限)。最多 512 字符、64 次子表达式解析、递归深度 16。导入拒绝非法表达式。求值返回 steps、unit 和可选 error，运行时除零、读数不可用、非有限或运算错误返回未知，错误位置从 1 开始。模拟输入与中间结果不写入文档。

**模拟场景（v6）**　可选的 `canvas.motion.scenarios` 是场景数组，每项包含唯一非空名称 `name` 和非空帧数组 `frames`。帧的 `at` 为严格递增的非负安全整数毫秒，`inputs` 内按连接、设备和属性三元组唯一。每项只接受 `connectionId`、`deviceId`、`propertyId`、`kind`、`value`。number、boolean、string 使用对应类型，enum 使用标量或 null，missing、empty、expired、offline、bad 使用 null。播放头、样例元数据和凭证不属于场景。

**分期兼容**　v6 的 `canvas.motion.purpose` 可取 `monitoring`（生产监控，缺省）、`process`（工艺展示）、`training`（培训演示）或 `mixed`（混合场景）。矩形或带运行、阀位反馈的设备可有一条旋转规则 `nodes[].motion.rotation`。文档根的 `motion` 仍预留，读端对根动效和无法无损重开的新增动效字段返回 `unsupported-schema`，指出路径。v1–v5 的同名字段不激活动效。

### 安全导入 SVG 与部件旋转

在 Vue 或 React 编辑模式的「物料」中选择「导入 SVG」。预览整图后选取分组或有 ID 的图形，检查单独显示的候选并填写部件名。选择静态导入会跳过部件创建。没有分组和 ID 的平铺路径先按静态图导入，放置后可在实例上组合。隐藏的图形不会列为候选。半透明组只能整组选择，以保留重叠处的透明度。更换文件前先确认或取消当前草稿。取消或退出编辑模式会丢弃未确认的草稿，不写入目录或画布。

确认后点击「添加到画布」或拖放物料，选择「动效 → 添加动效 → SVG 部件旋转」。默认以整图中心为轴，示意速度为 30 rpm。可在试播时拖动轴心，或修改实例的轴心百分比。未绑定设备时使用模拟的运行、离线和空值，应用后规则保持禁用。配置运行反馈后可绑定真实转速。放置和应用规则可以分别撤销，撤销画布操作不会删除目录中的物料。

核心包的 `inspectSvg(source)` 返回静态预览、候选和 `confirm("泵", { index: 0, name: "叶轮" })`。索引只在本次草稿内有效。确认生成独立物料类型和部件 ID，`MaterialItem.impeller.svg` 保存部件名、底层、旋转层和前景，`defaultVisual.src` 保存静态图。v6 文档沿用 `impeller` 目标，仅保存部件 ID 与版本。宿主通过 Vue 的 `material-import` 事件或 React 的 `onMaterialImport` 回调保存完整物料，重开时通过 `materials` 传回。未保存目录时导入仅在本次编辑器会话有效。版本不符时保留静态图。

输入按 UTF-8 限制为 1 MiB、2,048 个元素、32 层、单条路径 65,536 个字符。图像每边 1–4,096 px，最多 4,194,304 像素。支持分组、路径、基本几何、变换、填充和描边。请将样式展开为图形属性。脚本、事件、样式表、外部引用、实体声明和内嵌动画被拒绝。遇到不支持的结构时只保留安全子集作为静态预览，确认前请核对画面。

### 组合 SVG 路径制作叶轮

1. 在编辑模式选中一台已导入的 SVG 水泵，在「物料」点击「编辑 SVG 部件」。没有叶轮时也可从「动效 → 添加动效」进入。在图稿上依次点选叶片，也可用图层列表勾选被遮挡的路径。再点一次取消选中。外壳、前盖和管口留空。图层列表支持 Tab 定位和空格切换。
2. 填写部件名。拖动十字靠近中线或边缘可吸附，轴心也可直接输入相对整图的百分比，允许超出 0–100%。点击「恢复中心」回到 50%、50%。选择旋转、方向和默认 rpm，点击「试转」检查遮挡与偏心。试转只在弹窗内运行。
3. 「仅静态」保留部件定义并关闭旋转能力。「静止」不创建规则。「生成待绑定规则」会在没有旋转规则时创建禁用规则，可先填运行字段 ID，再到「动效」绑定设备和运行值。已有规则保留自己的参数，需在动效页恢复部件默认值才会采用更新后的默认轴心和转速。
4. 点击「应用」一次提交到当前实例，可一次撤销或重做。「取消」或 Esc 在有修改时可选择继续、放弃或应用。宿主强制切换模式或替换目标时草稿失效。部件没有独立的拓扑端口。删除部件会留下原旋转规则，选中该实例后点击「修复 SVG 部件」，重新选择路径并应用。重命名保留 ID。修复时载入另一份同图稿定义仍沿用待修复的 ID 和版本。「恢复目录定义」移除实例覆盖，已有规则保留。
5. 展开「部件定义 JSON」，点击「生成定义」复制内容，在相同图稿中粘贴并点击「载入定义」，检查后应用。定义包含部件 ID、版本、图稿校验值和图层选择，图稿或路径顺序改变时应重新确认。每个实例支持一组叶轮，可跨最多 8 段不连续的图层，保留原绘制顺序。

核心可用 `inspectSvg(source).layers` 列出可选图层，`define([1, 3], "叶轮")` 建立定义，`importPart(json)` 载入已有定义。`createSetSvgPartCommand(nodeId, part)` 写入 v6 的 `node.svgPart`。传入 `"inherit"` 可移除覆盖。字段缺省时沿用目录，`null` 表示实例已删除部件。普通文档不嵌入 SVG，重开时要提供原物料目录。`resolveImpeller(node, material)` 按实例解析，资源不匹配时保留修复入口。

### 风机图片分层

在 Vue 或 React 中选中普通图片物料，打开「动效 → 添加动效」。只有合成图时可使用整图变换或运行标记。裁剪无法补回叶片后方的像素。

要让风机叶片独转，宿主需在物料目录中提供原图和对齐的底图、透明叶片、透明前盖。每张图使用独立的物料 `type`，设置 `defaultVisual.renderType` 为 `"image"`，在 `defaultVisual.src` 提供可加载的地址。选「风机图片分层」，按从后到前的顺序指定图片，调整显隐和不透明度，点击「应用分层」。再选「风机叶片旋转」设置轴心、试播并绑定运行反馈。换图时重新进入分层面板，应用一次即可撤销。取消草稿不会发起加载。

v6 的 `node.bitmapLayers` 按绘制顺序存储三个目录引用。示例使用核心命令：

```ts
createSetBitmapLayersCommand(nodeId, [
  { role: "base", type: "fan-back", visible: true, opacity: 1 },
  { role: "blade", type: "fan-wheel", visible: true, opacity: 1 },
  { role: "cover", type: "fan-front", visible: true, opacity: 0.8 },
]);
```

三层共享原图尺寸和端口，不增加画布节点。旋转目标为 `impeller`，部件 ID 为 `bitmap-blade`，版本为 `"1"`。缺图或加载失败时回退到原图并提示。传入 `null` 可恢复单图。恢复单图及替换图层均保留已有规则，重开时需提供对应目录。

### GIF 与动态 WebP

在 Vue 和 React 中，宿主按普通图片物料导入 GIF 或 WebP，使用静态缩略图。浏览器原生图片无法可靠暂停，画布在所有观看模式下只显示静态封面。要按时钟播放，请将各帧作为独立物料提供，按下节配置。文档仍只引用物料类型。

普通图片、图片分层及状态图共享每个 Stage 64 MiB 的封面缓存，按宽 × 高 × 4 字节估算。Blob 和无扩展名的地址也按封面处理。图片加载失败或超限时保留占位或原图，并在节点上提示原因。移出画布后释放不再使用的封面。请确保文件扩展名与内容一致。

### 帧序列与精灵图

在 Vue 或 React 选中普通图片，打开「动效 → 添加动效 → 帧序列 / 精灵图」。按顺序添加目录中的 PNG 或静态 WebP，序列图片须同尺寸。精灵图只加一张，填写能整除像素宽高的列数和行数，从左至右逐行读取。界面帧号从 1 开始。工艺示意或混合画布预览时播放，静态、减少运动或加载失败时恢复设备原貌。状态图优先。该动效不代表设备反馈。

v6 的 `node.frameAsset` 只保存物料类型和配置。下例每秒 8 帧，正反各走一次，结束显示第 2 帧。代码使用从 0 开始的闭区间。去掉 `grid` 可在 `types` 依次指定多张图片。`cycles: 0` 无限重复，`stop: "hold"` 保持末次播放的最后一帧。传入 `null` 删除配置。

```ts
createSetFrameAssetCommand(nodeId, {
  types: ["fan-sheet"],
  grid: { columns: 4, rows: 2 },
  fps: 8,
  start: 0,
  end: 7,
  cycles: 2,
  direction: "alternate",
  stop: 1,
});
```

帧率 0.01–120，每组最多 240 帧。画布按每像素 4 字节估算已解码帧，共享 64 MiB 上限。浏览器解码当前图片的临时内存不在此估算内。出错标记显示原因和从 1 开始的资源序号。无画布时可用 `sampleFrame(asset, elapsedMs)` 查询帧号与完成状态。

### 水泵运行与运行标记

**输入失效策略**　在旋转抽屉展开「失效策略」，分别为运行反馈和动态数值参数配置，点击应用后可以一次撤销。v6 的 `rotation.fallback.feedback` 和 `rotation.fallback.parameter` 以 `missingDevice`、`missingField`、`empty`、`wrongType`、`expired` 为键。运行反馈还支持 `unmatched`（同类型但未映射）。状态样式、液位、压力和仪表面板也可按输入设置，分别保存到 `styles[].fallback` 和 `rangeFill.fallback`。样式条件不成立属于正常结果。开关阀成对到位信号继续按阀位冲突规则处理。

每项可选 `stop`（冻结运动）、`restore`（恢复设计外观）、`hold`（冻结并标出最后有效读数）、`alert`（异常标记）或 `{"substitute":15}`（带标记的同类型替代值）。例如 `{"parameter":{"empty":"hold","expired":"restore"}}` 可在空值时保留末态、超时时恢复原样。省略时沿用默认保护。等待首包、通信中断、认证暂停和来源歧义不会触发缺字段替代。末态仅存在于当前播放实例，替代值不写入测点。无画布时可用 `resolveRotationInput(rule, slot, raw, issue)` 获取原因、策略与有效输入。

**独立输入**　即使图形没有绑定设备或文字测点，也可在旋转抽屉选择设备反馈，展开「独立运行条件」，依次选择连接、设备、布尔或枚举字段和运行值。将参数设为直接绑定或线性映射后，展开「独立参数来源」选择另一台设备的数值字段。例如用本机运行信号控制启停，用另一站压力映射转速。清除独立字段后可重新选择当前设备字段。

样式规则可展开「独立条件来源」，液位、仪表和压力面板可展开「独立参数来源」。v6 的 `styles[]`、`rangeFill`、`rotation.feedback` 与非固定的 `rotation.parameter` 各自可带 `device: { connectionId, deviceId }`，与同级 `propertyId` 组成完整来源。省略 `device` 时跟随当前设备。解绑或不兼容换绑时，本机运行条件失效会停用受它控制的旋转，保留参数配置。若只有本机参数失效，`parameterPending: true` 暂停参数驱动，独立运行标记继续显示。重新指定参数并应用后恢复。全部输入独立的规则继续工作。停用规则仍保护连接，启用规则按连接、设备、字段去重订阅。

选中已绑定的水泵，在「动效 → 添加动效 → 水泵运行」选择运行反馈字段和设备提供的运行、离线值。用「圈/秒」输入 0.5 可试播示意转速，或选「直接绑定」指定 rpm 字段。零速或转速缺失时叶轮静止，运行反馈仍显示。未绑定且未指定独立来源时可以模拟运行、离线和空值，应用会保存为禁用规则，模拟值不写入文档。无独立叶轮的旧图可选「运行标记」。应用一次写入当前节点的旋转规则，再次应用替换该条规则，可一次撤销。恢复默认值使用物料声明的参数和反馈，物料未声明反馈时保留当前映射。

宿主可在 SVG 或图片物料的 `MaterialItem.impeller` 中声明局部叶轮。以下是官方泵的参数，宿主可额外声明 `direction` 和设备专属的 `feedback`。轴心按图像宽高的百分比计，半径按短边的百分比计。`tilt` 是前盖倾角（度），`aspect` 是水平缩放系数。原图上依次绘制底座、叶轮、前盖，只有叶轮随转速旋转。

```json
{
  "partId": "impeller",
  "version": "1",
  "pivotX": 18.75,
  "pivotY": 63.75,
  "radius": 8,
  "tilt": -32,
  "aspect": 0.66,
  "rpm": 30
}
```

v6 的 `motion.rotation.target` 可为 `{ "kind": "impeller", "partId": "impeller", "version": "1" }` 或 `{ "kind": "marker" }`。两者都要求 `feedback` 或 `conditions`，绑定不完整时仅能保存为禁用。重开时按节点类型、部件 ID 和版本匹配，找不到时保留配置并显示标记。省略目标仍仅适用于矩形。

### 冷却塔风机与实例轴心

选中冷却塔或水泵，在「动效」中添加风机或叶轮预设，已有规则可直接编辑。冷却塔沿用 v6 的 `impeller` 目标，部件 ID 为 `fan`，版本为 `1`，默认轴心为 (44.375%, 25%)。未配置转速时按 30 rpm 示意。

九宫格可快速定位到角点、边中点或中心。也可输入百分比或以图像左上角为原点、向右和向下为正的局部坐标。例如宽 200 时，局部 X 为 −25 对应 −12.5%。试播时拖动橙色手柄，靠近本图边缘、中心或其他对象的对齐辅助线可吸附。松开后更新草稿。轴心随设备缩放、旋转和镜像，外壳、前盖及端口不参与叶片旋转。

「恢复默认轴心」仅重置草稿中的轴心，保留转速与反馈。应用只修改当前实例，可撤销或重做。取消并放弃草稿会恢复原配置。

### 开关阀与调节阀姿态

选中已绑定设备的阀门，在「动效 → 添加动效」搜索「阀」或 valve。两种预设共用当前实例的一条旋转规则，应用后可撤销。试播只使用模拟值。未选字段的草稿保存为禁用，使用空字符串作为待配置的 `parameter.propertyId`，补全后可手动启用。可调整轴心和全关、全开角度，反装时交换两个角度，例如全关 90°、全开 0°。

- **开关阀**选择布尔开到位字段，可另选不同的布尔关到位字段。单个开到位为假或双假时显示「位置未确认」。双真显示「到位信号矛盾」。任一已配置字段缺失、为空或类型不符时隐藏阀柄并标明原因。默认即时切换。
- **调节阀**选择开度百分比字段。默认将 0–100% 映射到 0–90°，63% 对应 56.7°，123% 显示原值和限位提示，阀柄止于 90°。首次反馈直接定位，后续默认从当前角度线性过渡 200 ms。静态观看立即显示最新位置与读数。没有反馈时不根据指令推算位置。

内置阀门的 `valveHandle` 为 `handle` v1，局部轴心 (50%, 25%)，半径为短边的 20%。宿主图片可声明同结构的部件。ID 或版本不匹配时仅显示反馈和提示。未配置规则的旧图保持原样。

v6 的 `motion.rotation.target` 取 `{ kind: "valve", partId: "handle", version: "1", mode: "percent" }`。开关阀用 `mode: "limits"`，可在目标上增加 `closedPropertyId`。两者使用 `source: "linear"`、`target: "angle"` 的 parameter，输入端点固定为 0 和 100，输出为两个不同角度。`parameter.propertyId` 指向开度或开到位字段，不配置运行条件和循环时序。调用 `evaluateRotation(canvas, node, seconds, value, numericValue)` 时，开关阀依次传关到位和开到位，调节阀依次传 undefined 和开度。

### 轮廓描绘

v6 的矩形、圆、多边形、管道和连接路径可设置 `nodes[].motion.trace`。使用 `createSetTraceCommand(nodeId, trace)`，传入 `null` 删除。必填字段为 `color`（#RRGGBB）、`width`（1–64 px）、`reverse`（布尔值）、`start`、`progress`、`length`（均为 0–100 的路径长度百分比）。工艺展示画布上每轮从起点走过进度指定的距离，长度为零时保留本轮已画出的全部轨迹。

### 旋转参数

旋转规则包含 `enabled` 布尔开关、`direction`（`clockwise` 或 `counterclockwise`）、非负转速 `rpm`（0 表示静止，上限为 JS 最大安全整数）以及以主体左上角为起点的 `pivotX` 和 `pivotY`（百分数，风机、叶轮和阀柄允许超出 0–100，其余目标限 0–100）。删除最后一条规则后省略该节点的 `motion`。播放时间、暂停状态和当前角度不入文档。使用示例见[矩形示意旋转](./interactions.md#矩形示意旋转)。

图形、文本和整图物料可将首条变换保存为 `nodes[].motion.transform`，由 `createSetBodyTransformCommand(nodeId, rule)` 设置，传入 `null` 删除该组变换。公共字段为布尔值 `enabled`、`target`（`body` 或 `whole`）、完整周期 `periodMs`（至少 1 毫秒）与布尔值 `alternate`。往返时前半周期正向、后半周期反向。参数按 `kind` 区分。

| kind    | 参数                                                                                    |
| ------- | --------------------------------------------------------------------------------------- |
| scale   | 非负倍率 `x`、`y`，`uniform` 为真时两轴使用 x。局部百分比 `pivotX`、`pivotY` 可超出边界 |
| move    | `space` 为 `relative` 或 `absolute`，起终点为 `fromX`、`fromY`、`toX`、`toY`            |
| opacity | `0 ≤ min ≤ max ≤ 1`，乘以设计不透明度                                                   |
| turn    | `degrees`，绕中心旋转的有符号角度                                                       |
| breathe | 固定往返的余弦呼吸，倍率从 1 到 0.4 再回到 1                                            |

首条可带 `additional` 数组，后续条目沿用相同字段，禁止嵌套。旧版单条配置无需迁移。可选 `composition` 为 `add`（相对位移、旋转默认）、`multiply`（缩放、不透明度、呼吸默认）或 `replace`（绝对位移仅此项）。替换按目标和属性分别选取最高 `priority`（默认 0），同级取首条，呼吸与不透明度共用属性。缩放按列表顺序使用各自基准点，再围绕中心旋转，最后叠加位移。每条使用自己的周期。详见[合成多条动效](./interactions.md#合成多条动效)。

`evaluateBodyTransform(node, elapsedMs)` 返回相对于设计组的局部变换。位移以画布坐标轴为准，绝对坐标指设计组原点的位置。[配置与试播](./interactions.md#缩放位移透明度和呼吸)。

固定转速规则可选配 `rotation.timing`。省略时从零开始匀速无限旋转。所有速度单位换算为 `rpm` 保存，单位选择仅在抽屉内生效。以下示例从第一圈的 25% 开始，延迟后以双倍速播放两次，第二圈反向。

```json
{
  "delayMs": 500,
  "intervalMs": 250,
  "rate": 2,
  "initialPercent": 25,
  "iterations": 2,
  "alternate": true,
  "easing": "linear",
  "finish": "hold",
  "stop": "hold",
  "stopPercent": 0,
  "stopMs": 500,
  "retrigger": "restart"
}
```

次数 `iterations` 为非负安全整数，0 表示无限。延迟和间隔为非负毫秒数，倍率和停止过渡时长为正数，百分数范围为 0–100。自然结束时 `finish` 可保持终帧或回到初始进度（`hold`、`reset`）。主动停止时 `stop` 可选保持、复位、减速、完成当前圈、指定位置、过渡到终态（`hold`、`reset`、`decelerate`、`cycle`、`position`、`transition`）。重复触发可重启或忽略（`restart`、`ignore`）。

`easing` 支持 `linear`、`easeIn`、`easeOut`、`easeInOut`、`sine`、`quadratic`、`cubic`、`quartic`、`exponential`、`steps`（10 级）。初始进度按缓动前的时间计算。规则倍率同时缩放延迟、每圈时长、间隔和停止过渡。停止位置按整圈角度百分比计算。停止时长用于减速与过渡。所有时间和倍率上限均为 JS 最大安全整数。可从 `DEFAULT_ROTATION_TIMING` 复制完整默认值。配置 `timing` 时不能同时配置 `parameter`。

可选的 `rotation.parameter` 指定控制参数。省略时使用固定转速 `rpm`。指定后仍保留基础字段，播放由参数决定。

- `source: "constant"` 仅用于 `target: "angle"`，`value` 为相对设计姿态的固定角度。
- `source: "direct"` 或 `"linear"` 通过当前设备的 `propertyId` 读取有限数字，`target` 为 `"angle"` 或 `"rpm"`。启用时须绑定设备。`followMs` 为 0 时即时更新，正数表示线性过渡毫秒数。仅转速使用方向设置，负值反转。
- `"linear"` 另需 `inputStart`、`inputEnd`、`outputStart`、`outputEnd`。两段跨度须有限，输入跨度不能为零。允许反向量程。越界时只限位输出，保留原读数。

- `"piecewise"` 与 `"curve"` 同样指定字段、目标和 `followMs`，用字符串 `points` 保存分支，最多 2048 个字符。分段示例 `0,50,90;50,100,20` 表示起点、终点、输出。50 命中后一段，最后一段含终点。区间须连续且无重叠。控制点示例 `0,90;50,30;100,0` 按输入递增，相邻两点间线性插值，输入 75 得 15。两种方式越界均限至端点。未完成或有冲突的表可保存，抽屉提示待修复，运行时不使用部分结果。平滑跟随默认匀速，设置 `followEasing: "easeInOut"` 可让过渡先加速再减速。映射先于跟随过渡，编辑控制点只更新最新目标，应用一次产生一条历史。
- 转速可另配 `rotation.directionInput`，从方向来源选择独立设备和数值字段。保存 `device`、`propertyId`、`source` 和 `points`。直接绑定用空串，线性用两个控制点，分段与曲线沿用上述格式。输出负数逆时针，其他值顺时针，负转速再反向。方向缺数时暂停。固定方向仍使用 `direction`。
- 温度配色在状态样式中选择温度字段、范围和渐变。例如 0–100 °C 从 `#000000` 到 `#ffffff`，50 °C 得 `#808080`。渐变沿用样式条件，范围外不命中。

可选的 `rotation.feedback` 指定当前设备的反馈条件。省略时，绑定数值的规则无需运行条件，常量仍按画布用途自主播放。启用反馈规则需要节点设备绑定、字段 `propertyId` 和运行值 `running`。可选的 `offline` 与运行值类型相同且取值不同。匹配值可为有限数值、字符串或布尔值。禁用时可保留空对象或只选字段的待配置规则。文档不存实时读数、模拟值或连接故障。更换连接或设备、解除节点设备绑定都会禁用并保留反馈规则。

## 顶层文档：`EditorDocument`

字段：

- `schemaVersion: 6`
- `canvas: CanvasConfig`
- `nodes: NodeInstance[]`
- `topologicalConnections: TopologicalConnection[]`
- `dataSources: EditorDataSources`

刻意不包含（导出不污染编辑器临时态，且绝不泄露密钥）：

- selection
- history（undo/redo）
- clipboard
- `bindingValues` 真实值与实时遥测响应
- 播放头、当前帧、计时器、临时试播和观看偏好
- 明文 Bearer Token / API Key 密钥（仅保存 `credentialRef`）、测试参数会话覆盖值与瞬态 `deviceName` 缓存

## 画布：`CanvasConfig`

- `sizeMode`：`"fit"`（自适应）或 `"fixed"`（固定）
- `fixedSize`：`{ width, height }`（仅 `sizeMode="fixed"` 时生效）
- `backgroundColor`：背景色
- `grid`：
  - `enabled`
  - `size`
  - `color`
  - `opacity`
  - `strokeWidth`
- `snapping?`：`{ enabled }`
- `underlay?: CanvasUnderlay`：画布底图（见下节）

### 画布底图：`CanvasUnderlay`

画布自身携带的一页外部图纸，是画布属性而不是画布对象（ADR-0072）：每份文档最多一张，不能被
选择、移动或组织。文档只保存引用和尺寸元数据，文件本身由宿主负责（ADR-0076）。

- `kind: "pdf"`
- `src: string`：不透明引用（URL、宿主资源 id 或 dataURL），非空；按原值保存，不做 trim
- `page: number`：从 1 开始的整数页码
- `pageSize: { width, height }`：应用页面旋转后的 CropBox 尺寸，单位 pt，正数
- `width/height`：底图绘制的世界尺寸，整数 `1..16384`；底图始终以世界坐标 (0,0) 为原点按此尺寸
  绘制，之后修改 `fixedSize` 或 `sizeMode` 不会拉伸底图
- `opacity: number`：`0..1`
- `visible: boolean`
- `fileName?: string`：仅用于界面展示

世界尺寸由公开纯函数 `resolveUnderlayWorldSize(pageSize)` 计算：`pageSize × 96/72` 后取整；任一边
超过 16384 时等比缩小到上限以内（长边恰为 16384），每边至少为 1，宽高比误差不超过取整误差。

底图只通过以下可撤销命令修改：

- `createSetCanvasUnderlayCommand({ src, page, pageSize, fileName?, opacity?, visible? })`
  （`canvas.underlay.set`）：设置或替换底图，同时把 `sizeMode` 设为 `fixed`、`fixedSize` 设为底图
  世界尺寸，只产生一次 revision 和一条历史记录。已有节点的世界坐标不变；输出
  `{ outOfBoundsNodeIds }` 列出外接框（含旋转与缩放）不完全位于新画布内的节点。非法输入在
  创建命令时抛出带路径的 `TypeError`。
- `createRemoveCanvasUnderlayCommand()`（`canvas.underlay.remove`）：移除底图，不改变画布尺寸。
- `createUpdateCanvasUnderlayCommand({ opacity?, visible? })`（`canvas.underlay.update`）：修改透明度
  （截断到 `0..1`）或显示状态；没有底图时为 no-op。

其他画布设置命令、复制粘贴和删除节点都不会携带或丢失底图。底图命令本身与模式无关，Vue
`EditorStore` 与 React `EditorController` 分别暴露对应的 `setCanvasUnderlay`、
`removeCanvasUnderlay`、`updateCanvasUnderlay` action，只读和非 edit 模式由壳层现有的模式守卫拒绝。

## 节点：`NodeInstance`

基础字段：

- `id`：测点唯一标识
- `type`：节点类型（与 `materials/index.ts` 中 `MaterialItem.type` 对齐）
- `name`：
  - 文本节点：作为文本内容（可双击编辑）
  - 其它节点：作为实例名（当前主要用于展示/默认值）
- `geometryData?`：
  - 当 `type="pipe_path"` 时为 `PipeGeometryData`
  - 当 `type="connection_route"` 时为 `ConnectionRouteGeometryData`
  - 上述两种节点均要求 geometry 与 node type 一致且必填
- `connectionPorts?: ConnectionPort[]`：从物料端口定义复制到实例的稳定端口快照

实例快照是文档拓扑的权威来源。session 中的 material 目录只决定新实例的初始快照；后续
material 定义变化不会修改、补全或重新解释已保存节点的端口。更新既有端口必须经过显式文档
命令或用户操作，不能依靠目录同步。
物料来源端口与文档作者新增端口进入实例后使用完全相同的数据形状，不保存来源、目录 label、
草稿、角度、占用或 editor mode。删除物料来源端口后，导出、重载和替换 session material
目录都不会自动恢复它。

### `ConnectionPort`

`MaterialItem.connectionPorts?` 与 `NodeInstance.connectionPorts?` 使用同一契约：

- `id`：同一物料或节点内非空且唯一的稳定 ID
- `name`、`category`：非空字符串
- `description?`、`medium?`：可选说明与介质
- `role`：`"inlet" | "outlet" | "bidirectional"`
- `position`：节点局部归一化坐标 `{ x, y }`，每轴范围均为 `0..1`
- `outward`：非零有限向量；导入后会规范化为单位向量

端口 ID 只在所属节点内稳定，完整拓扑端点身份是 `(nodeId, portId)`。复制节点会生成新的
`nodeId` 并保留对象本地 `portId`；复制内部拓扑时只重映射 endpoint 的 `nodeId`。因此副本端口
仍可与原端口对应，但不会与原节点形成同一完整身份。端口名称不是身份；旧 v2 文档中的重名
端口和当前目录中缺失的历史 medium 会按原值 round trip，不会在导入时自动改名、清空或补来源。

公开纯函数 `projectConnectionPortPose(port, node.visual)` 会应用节点尺寸、正负缩放（含镜像）、
角度制旋转和平移，返回端口世界位置与单位方向；该函数不依赖 Konva、DOM 或 session 物料目录。

### `visual`（几何 + 外观）

- 位置与尺寸：`x/y/width/height`
- 旋转：`rotation`
- 层级：`zIndex`
- 缩放：`scaleX/scaleY`
  - 当前策略：变换结束会把缩放折算回 `width/height`，并回写 `scaleX=1`、`scaleY=1`
- 可见性：`opacity/visible`
- 外观：`fill/stroke/strokeWidth`

### `PipeGeometryData`（仅 `pipe_path`）

用于描述管道的折线路径与样式开关。

- `kind`：固定为 `"pipe_path"`
- `points: PipePoint[]`：local points（相对该 node 的 local 坐标）
  - `points.length >= 2`
  - world 坐标：`worldX = visual.x + point.x`、`worldY = visual.y + point.y`
- `cornerRadius: number`：圆角开关
  - 当前实现只做 join/cap 形态切换：`0` 表示圆角、`>0` 表示直角（不做真实弯头半径）
- `dashed: boolean`：是否虚线
- `arrowStart: boolean`：起点箭头（可与 `arrowEnd` 同时开启）
- `arrowEnd: boolean`：终点箭头
- `flowEnabled: boolean`：是否开启流向动画渲染（仅 `display` 生效；`edit/preview` 不播放）
- `flowBinding?: PipeDataFieldBinding` 控制方向
- `flowActiveValues?: Array<string | number | boolean>`：命中则 **forward**
- `flowReverseValues?: Array<string | number | boolean>`：命中则 **reverse**（与 active 重叠时 reverse 优先）
- `flowStyle?: { kind: "dash" | "arrows" | "particles" | "pulse" | "glow"; color: string; width: number; spacing: number; reverse?: boolean }` 适用于管道和连接路径。颜色为 #RRGGBB，宽度 1–64 px，间距 4–1000 px。reverse 仅在无方向绑定且非 signed 时生效。缺省沿用旧虚线。装饰图案每条路径至多 64 个，每个 Stage 至多 512 个，达到上限后拉大间距或使用虚线。
- `flowSpeedMode?: "fixed" | "value" | "signed"`：速度映射模式（缺省视为 fixed）
- `flowSpeed?: number`：速度配置（单位 px/s）
  - fixed：表示固定速度
  - value、signed：表示最大速度（max）
- `flowSpeedBinding?: PipeDataFieldBinding` 在 value 和 signed 模式下提供数值输入。
- `signedFlow?: { fullScale: number; start: number; stop: number; segments?: { at: number; speed: number }[] }` 仅在 signed 模式下生效。默认满量程 100，启停阈值均为 0。所有数值须有限，满量程为正，0 ≤ stop ≤ start ≤ fullScale。分段点 at 在 (0, fullScale) 内严格递增，speed 为 0–2000 px/s。

说明：

- `display` 下：若开启 `flowEnabled`，overlay 可见；fixed 和 value 模式未配置 `flowBinding` 时默认 forward（兼容旧文档）
- 两处引用独立保存 `{ connectionId, deviceId, propertyId }`。连接必须存在，设备与数据项标识须非空且不含冒号或控制字符。优先使用所属连接的原始值，缺项时回退宿主推送。
- 匹配规则：严格相等（`string/number/boolean` 不互转）；缺失/`null`/未命中 → stop（overlay 可见但不动）
- 速度单位：px/s；全局 clamp `0..2000`
  - 若 `flowSpeed` 缺失：默认 `120`
  - `flowSpeedMode="value"`：读取 `flowSpeedBinding` 指向的数值（需为 finite number），并 clamp 到 `0..max`
  - `flowSpeedMode="signed"` 仅使用速度绑定，符号决定方向，绝对值按分段线性插值限速。保留原方向绑定和枚举，切回旧模式时恢复。启停记忆与相位仅属于当前播放实例。无画布连续求值使用 `resolvePipeFlowState(geometry, inputs, previousDirection)`，首次传 0，同一绑定的下一次传上次返回的 `direction`。分段点的画面速度 `velocity` 为零时仍可能保有运行方向。
  - 旧模式最终 `speed<=0` 视为 stop（overlay 可见但不动；不进入 moving set；raf 可停）

导入默认值（字段缺失时）：

- `cornerRadius -> 0`
- `dashed -> false`
- `arrowStart -> false`
- `arrowEnd -> false`
- `flowEnabled -> false`
- `flowSpeedMode -> fixed`

### `ConnectionRouteGeometryData`（仅 `connection_route`）

连接路径是拓扑连接的一对一视觉投影，与自由绘制的 `pipe_path` 语义独立：

- `kind`：固定为 `"connection_route"`
- `connectionId`：反向引用唯一的拓扑连接
- `mode`：`"orthogonal" | "free"`
- `waypoints`：按序保存 `{ id, position: { x, y } }` 世界坐标途经点
- `points`：至少两个有限的 node-local canonical 路径点
- `clearance`：非负安全间距；首版默认 `8`
- `leadLength`：正数端口引出长度；首版默认 `16`
- `arrowStart?`、`arrowEnd?` 为布尔值，分别控制源端和目标端的设计箭头，默认关闭。
- 可选的 `flowEnabled`、`flowBinding`、`flowActiveValues`、`flowReverseValues`、`flowSpeedMode`、`flowSpeed`、`flowSpeedBinding`、`signedFlow` 与上文自由管道字段同义。通过 `createUpdatePipeStyleCommand` 传入路径节点 ID 更新。流动配置只存于路径节点，绑定中的 `connectionId` 指数据源连接，外层 `connectionId` 指拓扑连接。

连接路径节点的 `visual.x/y/width/height` 由路由器返回的世界路径投影得到。自动拐点保存在
`points` 中并可重新生成；只有 `waypoints`、mode 和路由参数属于持久路线约束。

## 拓扑连接：`TopologicalConnection`

- `id`：非空且在 `topologicalConnections` 内唯一
- `source` / `target`：明确的 `{ nodeId, portId }` 引用
- `routeNodeId`：引用唯一的 `connection_route` 节点

导入要求连接与路径双向一对一引用一致。source 只允许 `outlet | bidirectional`，target 只允许
`inlet | bidirectional`；端口不可重复占用，category 必须相同，两个显式 medium 必须相同。
省略 medium 的端口按 category 级通用端口处理。视觉 `pipe_path` 不参与这些拓扑约束。

## 节点业务数据 `businessData`

### `dataBindings: DataBindingItem[]`

用于挂载动态测点（文本随主节点联动）。

说明：

- 运行态真实值 `bindingValues` 不属于 `EditorDocument`
- 展示时从绑定连接读取数据，缺少读数时可使用宿主按 `deviceId:propertyId` 推送的值。

## 数据源与设备绑定：`dataSources`

`dataSources` 是 Schema v6 的规范顶层字段（ADR-0077、ADR-0078），保存文档级 HTTP JSON 数据源连接定义与节点设备绑定关系。文档中绝不保存明文密钥、实时遥测数据、测试参数会话覆盖值或瞬态设备名称缓存。

```ts
interface EditorDataSources {
  connections: Record<string, DataConnection>;
  bindings: Record<string, NodeDeviceBinding>;
}
```

### `DataConnection`

保存在 `dataSources.connections[connectionId]` 中（记录键必须等于 `connection.id`）：

- `id: string`：非空且在 `connections` 内唯一（拒绝 `__proto__` / `constructor` / `prototype`）
- `name: string`：非空且规范化后在 `connections` 内唯一
- `baseUrl: string`：绝对 `http://` 或 `https://` 地址，不允许嵌入 `user:pass@`、查询字符串 `?`、片段 `#` 或控制字符
- `auth: DataConnectionAuth`：
  - `{ kind: "none" }`
  - `{ kind: "bearer", credentialRef: string }`
  - `{ kind: "api-key", credentialRef: string, headerName: string }`（`headerName` 默认 `"X-API-Key"`，需为合法 HTTP header token）
- `headers: Record<string, string>`：随每次请求发送的非秘密公共请求头；禁止包含保留认证头（`authorization`、`cookie`、`proxy-authorization`、`set-cookie`）或与当前 `api-key` `headerName` 冲突（大小写不敏感）
- `timeoutMs: number`：正整数，范围 `1..600000`（默认 `10000`）
- `deviceEndpoints?: Partial<Record<"deviceList" | "deviceRealtime", DataDeviceEndpointRequest>>`：标准 IoT 设备列表与实时数据接口配置

### `DataDeviceEndpointRequest` 与 `DataQueryParameterDraft`

- `method: "GET" | "POST"`
- `readOnly: boolean`：`POST` 必须显式为 `true`（仅允许只读查询，禁止用于设备控制，且不会自动轮询）
- `path: string`：相对路径（禁止绝对 URL、协议相对 `//`、反斜杠 `\`、控制字符及 `.` / `..` 路径穿越片段）
- `parameters: DataQueryParameterDraft[]`：
  - `name: string`（唯一且合法标识符）
  - `type: "string" | "number" | "boolean"`
  - `location?: "auto" | "path" | "query" | "body"`（`GET` 拒绝 `body`；`path` 占位符 `{name}` 必须与定义双向匹配）
  - `defaultValue?: string | number | boolean`（可选；类型必须与 `type` 一致）

### `NodeDeviceBinding`

保存在 `dataSources.bindings[nodeId]` 中（封闭三元组，记录键必须等于 `binding.nodeId`）：

- `nodeId: string`：必须指向 `nodes` 中已存在且可绑定的节点（禁止绑定 `pipe_path` 与 `connection_route`）
- `connectionId: string`：非空数据源连接 ID（允许导入时存在悬空 `connectionId`，不阻断打开文档，并在属性面板呈现降级提示与“打开数据源管理”入口）
- `deviceId: string`：非空设备 ID（不持久化瞬态 `deviceName`）

- 设备只保存在 `dataSources.bindings[nodeId]`。`createSetNodeDeviceBindingCommand` 更换设备保留原测点，缺失字段可重新选择。
- `createClearNodeDeviceBindingCommand` 同时删除绑定和测点，撤销一次即可恢复。新建未绑定节点应写入空 `dataBindings`。
- 删除节点会自动级联清理其 `dataSources.bindings[nodeId]`（支持撤销恢复）；复制/粘贴节点子图会自动提取所引用连接并按结构去重合并，保留绑定关系并提示副本仍关联同一设备
- 正在被节点或管道方向、速度引用的连接无法直接删除（命令返回 `domainError.code = "data-connection-in-use"`）

运行与安全边界：

- `@ek-aiot/2d-editor-core` 不内置 `fetch`；宿主向 `EditorShell` / `ReactEditorShell`（或 `createCoreDataService`）注入 `dataRequestExecutor`、`dataCredentials`、`dataAuthRevision`、`dataMaxResponseBytes`
- 仅 `display` 模式自动订阅已绑定连接的 `deviceRealtime`（`GET` 5s 间隔，`POST` 仅按需）；`edit` / `preview` 零后台轮询
- 详细接口 wire contract 与调度规则见 `./data-protocol.md`

## 测点：`DataBindingItem`

- `id`：测点唯一标识
- `propertyId`：测点标识（可为空字符串）
- `propertyName`：测点名称

### `relativeVisual`（相对坐标与样式）

- `x/y`：相对父节点 group 的偏移
- `fontSize/fill/fontFamily`
- `align`：`"left" | "center" | "right"`
- `visible`

### `format`（展示规则）

- `unit: string`
- `precision: number`
- `showLabel?: boolean` 默认开启，自动显示 `propertyName: `。关闭后省略默认名称。
- `prefix?: string` 自定义前缀会替代默认名称，关闭名称时仍保留。
- `suffix?: string`

## 导入校验（`parseEditorDocumentJson` 摘要）

特点：

- 错误信息带路径（例如 `nodes[3].visual.width`）
- 关键范围校验（当前实现）：
  - `canvas.fixedSize.width/height`：`1..16384`
  - `canvas.grid.size`：`4..512`
  - `canvas.grid.opacity`：`0..1`
  - `canvas.grid.strokeWidth`：`1..8`
  - `canvas.underlay`（v3 起）：`kind` 为 `"pdf"`；`src` 非空；`page` 为 `>= 1` 的整数；
    `pageSize.width/height` 为正数；`width/height` 为 `1..16384` 的整数；`opacity` 为 `0..1`；
    `visible` 为布尔值；`fileName` 可选，存在时为字符串。错误路径形如
    `canvas.underlay.opacity`、`canvas.underlay.pageSize.width`
  - `binding.format.precision`：`0..6`
  - `dataSources.connections[id]`：`baseUrl` 必须是无内嵌凭证/无查询串的 HTTP(S) URL；`timeoutMs` 为 `1..600000` 整数；`auth` 必须合法；`headers` 禁止保留认证头与原型污染键；`deviceEndpoints.deviceList` / `deviceRealtime` 校验方法、`POST` 的 `readOnly === true`、相对安全路径及参数定义
  - `dataSources.bindings[nodeId]`：`nodeId` 必须指向存在且可绑定的节点，`connectionId` 与 `deviceId` 非空（允许悬空 `connectionId` 以降级保留）

## 示例 JSON（最小可用）

> 下面示例字段与当前 `schema.ts` 对齐；你也可以先用编辑器“导出 JSON”拿到真实样例再对照。

```json
{
  "schemaVersion": 6,
  "canvas": {
    "sizeMode": "fit",
    "fixedSize": { "width": 1920, "height": 1080 },
    "backgroundColor": "#ffffff",
    "grid": {
      "enabled": true,
      "size": 24,
      "color": "#e2e8f0",
      "opacity": 1,
      "strokeWidth": 1
    }
  },
  "nodes": [
    {
      "id": "node-uuid-1",
      "type": "cooling_tower",
      "name": "1号冷却塔",
      "connectionPorts": [
        {
          "id": "supply",
          "name": "供水口",
          "role": "outlet",
          "category": "process-piping",
          "medium": "chilled-water",
          "position": { "x": 1, "y": 0.5 },
          "outward": { "x": 1, "y": 0 }
        }
      ],
      "visual": {
        "x": 500,
        "y": 300,
        "width": 150,
        "height": 150,
        "rotation": 0,
        "zIndex": 0,
        "scaleX": 1,
        "scaleY": 1,
        "opacity": 1,
        "visible": true,
        "fill": "#0ea5e9",
        "stroke": "#000000",
        "strokeWidth": 0
      },
      "businessData": {
        "dataBindings": [
          {
            "id": "binding-uuid-1",
            "propertyId": "temp_in",
            "propertyName": "进水温度",
            "relativeVisual": {
              "x": -20,
              "y": -30,
              "fontSize": 13,
              "fill": "#dc2626",
              "fontFamily": "Arial",
              "align": "left",
              "visible": true
            },
            "format": { "unit": "°C", "precision": 1, "prefix": "进水:" }
          }
        ]
      }
    },
    {
      "id": "pipe-uuid-1",
      "type": "pipe_path",
      "name": "管道",
      "visual": {
        "x": 300,
        "y": 200,
        "width": 220,
        "height": 120,
        "rotation": 0,
        "zIndex": 1,
        "scaleX": 1,
        "scaleY": 1,
        "opacity": 1,
        "visible": true,
        "fill": "#000000",
        "stroke": "#0f172a",
        "strokeWidth": 4
      },
      "geometryData": {
        "kind": "pipe_path",
        "points": [
          { "x": 0, "y": 0 },
          { "x": 220, "y": 0 },
          { "x": 220, "y": 120 }
        ],
        "cornerRadius": 0,
        "dashed": false,
        "arrowStart": true,
        "arrowEnd": true,
        "flowEnabled": true,
        "flowBinding": {
          "connectionId": "conn-plant-1",
          "deviceId": "TOWER_01",
          "propertyId": "flow_state"
        },
        "flowSpeedMode": "value",
        "flowSpeedBinding": {
          "connectionId": "conn-plant-1",
          "deviceId": "TOWER_01",
          "propertyId": "speed"
        },
        "flowActiveValues": [1, true, "forward"],
        "flowReverseValues": [-1, "reverse"]
      },
      "businessData": { "dataBindings": [] }
    }
  ],
  "topologicalConnections": [],
  "dataSources": {
    "connections": {
      "conn-plant-1": {
        "id": "conn-plant-1",
        "name": "Plant IoT",
        "baseUrl": "https://iot.example.com",
        "auth": { "kind": "bearer", "credentialRef": "plant-bearer" },
        "headers": {},
        "timeoutMs": 10000,
        "deviceEndpoints": {
          "deviceList": {
            "method": "GET",
            "readOnly": true,
            "path": "/api/devices",
            "parameters": []
          },
          "deviceRealtime": {
            "method": "GET",
            "readOnly": true,
            "path": "/api/devices/realtime",
            "parameters": []
          }
        }
      }
    },
    "bindings": {
      "node-uuid-1": {
        "nodeId": "node-uuid-1",
        "connectionId": "conn-plant-1",
        "deviceId": "TOWER_01"
      }
    }
  }
}
```

### 状态样式（B05）

v6 的矩形、圆、多边形、单行和多行文本支持有序的 `nodes[].motion.styles`。调用 `createSetStyleRulesCommand(nodeId, rules)` 整批替换，空数组删除。每条规则有节点内唯一的 `id`、`name`、`enabled`、安全整数 `priority`、当前设备的 `propertyId`。启用需绑定，换绑和解绑会禁用规则。

- 条件二选一。用 `equals` 严格匹配字符串、数字或布尔值，或用有限数字 `min < max` 指定闭区间。
- 至少指定一项主体属性。使用六位十六进制 `fill`、`stroke`，非负 `strokeWidth`，0–1 的 `opacity` 或布尔 `visible`。区间可设 `gradientTo` 按读数插值。另一种配色方式为 `alternateWith` 加完整周期 `periodMs`（至少 1 毫秒），每半周期切换一次。
- `evaluateStyleRules(rules, values, elapsedMs)` 接收节点所属设备的字段表，按属性返回覆盖结果、胜出规则、缺失输入和诊断。高优先级优先，同级取数组中第一项。模拟值、时钟和胜出结果不保存。

### 主机状态（I06）

在 Vue 或 React 选中主机，打开「动效 → 添加动效 → 主机状态」。按当前机型修改字段、条件和名称，再模拟试播、应用。示例中的布尔字段 `run`、`fault`、`maintenance` 和百分比 `load` 都可以改名。例如机型 B 用 `mode` 数字 7 表示运行、2 表示停机，分别改前两条规则。字符串枚举用双引号。未绑定时保存为禁用规则。「恢复默认状态」会重置本机草稿，应用后可撤销。未配置的旧图继续使用原图。

`chiller` 复用上述 v6 条件、排序和命令，每条规则至少指定以下一项。

- `lamp` 为六位十六进制灯色，`signalIcon` 为图标字符，`signalText` 自定义状态文字（省略时沿用名称），`loadPercent: true` 在数值区间命中时附加百分比。各信号独立显示。区间不做单位换算，超出范围时该规则不命中。
- `panelVisible` 控制面板灯组显隐。隐藏时使用图片物料的 `defaultVisual.panelOffSrc`，内置 SVG 通过 `#panel-off` 隐藏屏幕和灯组。`stateImage` 指向宿主物料目录中的图片物料 type，使用其 defaultVisual.src。两项分别按优先级选取，解除后恢复。缺图时显示占位及物料 ID。

停用动画仍显示反馈。通信中断清除旧状态并标出原因，缺少单个字段时其余信号继续显示。模拟读数和图片内容不写入文档。

### 动力柜、群控柜和板式换热器

在 Vue 或 React 中选中物料，打开「动效 → 添加动效 → 设备状态」。逐条修改当前设备的字段、条件、灯色、图标和文字，用模拟值预览后应用。未绑定设备时保存为禁用规则。「恢复默认状态」只重置草稿，应用后可撤销。未配置规则的旧图保持静态。

- 动力柜（供电箱）的 `power` 为真时显示 ● 通电，为假时显示 ○ 断电。改绑时同步修改两条规则。
- 群控柜的 `run`、`fault` 分别点亮 ▶ 运行和 ⚠ 异常，可同时显示。
- 板换的 `hot`、`cold` 分别点亮 → 热路和 ← 冷路。上方色带标记热路，下方标记冷路，颜色跟随对应指示灯。箭头方向可在图标中修改。

群控柜和板换的预设规则用可选的 `signalSlot` 固定灯位（`running`、`abnormal`）或路径（`hot`、`cold`），改绑和复制时保留。缺值会提示对应字段，保留其他有效反馈。标记仅展示反馈，不发送设备指令。三类物料的 `motion.styles` 使用 `lamp`、`signalIcon` 和 `signalText`，至少配置一项。主机专用的切图、面板和负载字段不适用。

### 液位、进度与储气罐压力

Schema v6 的可选字段 `node.motion.rangeFill` 跟随当前节点绑定的设备。使用 `createSetRangeFillCommand(nodeId, rule)` 设置，传入 `null` 删除。解绑或换到不兼容设备会停用配置。示例将 0 至 2 米映射为从底部向上填充的液位。

```json
{
  "kind": "level",
  "enabled": true,
  "propertyId": "waterHeight",
  "min": 0,
  "max": 2,
  "unit": "m",
  "amplitude": 3,
  "speed": 1
}
```

在矩形、圆形、多边形或自定义 SVG、图片物料上，选择「液位」或「体积比例」，展开「局部遮罩」。液体与波浪、玻璃、刻度可分别隐藏、选择遮罩、编辑坐标。试播时可用 5、50、95 检查百分比量程，确认后应用。选「无遮罩」清除该部件的裁剪，保留显隐设置。切换到其他进度类型并应用会清除液位部件配置。

`rangeFill.parts` 按 `wave`、`glass`、`ticks` 保存，例如 `{"wave":{"kind":"path","data":"M10 20 Q50 0 90 20 V90 H10 Z"},"glass":{"kind":"none","data":"","hidden":true}}`。坐标以局部左上角为原点，宽高各为 100。矩形为 x、y、宽、高，圆形为圆心 x、y 和短边百分比半径，多边形至少三对坐标，用空格分隔。路径只填 SVG 的 d 属性。选择部件（`part`）时，`data` 指向同一液位规则中的部件，采用它当前的轮廓及遮罩，隐藏来源仍可裁剪。循环引用会提示涉及的部件并阻止应用。

矩形和圆形支持液位 `level`、体积比例示意 `volume`、水平 `horizontal`、垂直 `vertical`、环形 `ring` 和十段进度 `segmented`。局部遮罩随目标尺寸重建。液位和体积比例可加 `reverse: true` 改为从顶部向下填充。波幅为容器高度的 0–20%，频率为 0–5 Hz。波幅或频率为零时液面静止。储气罐 `air_receiver_tank` 仅支持 `pressure`，单位必填。单位仅用于显示，输入值和量程须使用相同单位。

在“动效”页选择类型，填写当前设备的数值属性 ID、上下限和单位。输入模拟值后点“模拟试播”，留空可验证未知状态。试播无需绑定，模拟值只用于本次预览。绑定设备后点“应用量程”保存。显示模式接收按节点提供的数值，缺失或非数值显示未知。越界保留原读数并提示限位。静态观看保留读数，暂停仅冻结波浪，测量值仍更新。无画布时可用 `evaluateRangeFill(rule, value)` 取得原值、限位后的比例和越界标志，未知返回 `null`。

### 仪表指针与测点数值

流量计、压力传感器、温湿度计、电表在「动效 → 仪表指针」中设置当前设备的数值字段、量程、单位和小数位。可先模拟试播，应用后在展示模式下读取设备数据。以下 v6 配置使用 `createSetRangeFillCommand(nodeId, rule)` 写入 `node.motion.rangeFill`。

```json
{
  "kind": "meter",
  "enabled": true,
  "propertyId": "pressure",
  "min": 0,
  "max": 2,
  "unit": "MPa",
  "precision": 2,
  "startAngle": 135,
  "endAngle": 405,
  "durationMs": 300
}
```

轴心默认为表盘中心，可用 `pivotX`、`pivotY` 设置相对宽高的百分比（大于 0 且小于 100），右侧为 0°，正向顺时针。起止角可取 −720° 到 720°，差值非零且绝对值不超过 360°。示例沿 270° 弧线行进，交换端点可反向。超限时指针停在端点，读数保留原值并标记超限。缺值隐藏指针，有效零值正常显示。流量计以正负号和箭头表示方向，电表的负载百分比取读数在所设量程内的位置，限制在 0–100%。精度为 0–6 位小数。

温湿度分别添加测点，各自缺值显示 `--`。在测点属性中修改名称、前后缀、颜色、字号、精度和单位。可在仪表面板选中一个测点，保存时一并增加 `pointId`（测点的稳定 id）、`bold`（加粗）和 `rollMs`（数字过渡时长）。可选的 `pointPrefix`、`pointColor`（#RRGGBB）和 `pointSize`（8–128）临时替换前缀、文字颜色和字号，解除后恢复测点原格式。改名保留目标，删除后面板显示失效 id，可撤销或重选。两项时长均为 0–10000 毫秒。测点与指针使用相同字段时，模拟试播可查看从量程端点到样例值的数字过渡。数字默认即时更新，开启过渡时在实测值旁另显带方向的过渡值。静态或减少运动时仅显示当前值。

### 批量复制与待配置输入

v6 的 `motion.mechanical.device` 和阀门限位的 `motion.rotation.target.device` 可保存独立的 `{ connectionId, deviceId }`。前者适用于整条机械规则，后者仅用于 `closedPropertyId`，开启限位仍使用参数来源。省略时随对象绑定。完整复制保留独立来源，不把实时读数写入文档。

仅视觉复制会停用依赖输入的规则。停用的样式、数值填充和机械规则可用空字符串表示待配置字段。管道移除开关引用后以 `flowPending: true` 标记待配置，绑定开关后清除。动效管理器跳过这些规则的批量启用。

### 机械摆动、输送带与空压设备

在 Vue 或 React 的「动效 → 机械动效」中选择效果。可先模拟试播，再绑定设备、填写运行字段和所需的第二个字段并应用。Schema v6 每个节点可选一项 `motion.mechanical`。通过 `createSetMechanicalCommand(nodeId, rule)` 设置，传入 `null` 删除。随设备规则在解绑或更换到不兼容设备时停用。没有规则的旧图沿用原静态资源。

运行、加载和故障字段仅接受布尔值或数字 1、0，分别表示是、否。缺失或无效显示未知。试播使用模拟运行，空压机模拟加载，冷干机模拟无故障。试播值不保存。

| 节点和效果              | 配置与表现                                                                                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 矩形 `swing`            | `pivotX`、`pivotY` 为轴心百分比 0–100。以 `baseAngle`（−360° 至 360°）为中心，按 `amplitude`（0–180°）向两侧正弦摆动。`speed` 为 0–5 Hz，`reverse` 改变起摆方向。停机或失去运行反馈时回到基准角。   |
| 矩形 `belt`             | 平移轴 `axis` 取 `x` 或 `y`。纹理 `texture` 取 `bars` 或 `dots`。间距 `spacing` 为 4–512 px，`speed` 为 0–2000 px/s。默认向右或向下，`reverse` 反向。停机或失去运行反馈时纹理归零，保留方向和工况。 |
| 空压机 `air_compressor` | `kind` 为 `compressor`。独立显示运行反馈和 `loadPropertyId` 对应的加载或卸载状态。                                                                                                                  |
| 冷干机 `air_dryer`      | `kind` 为 `dryer`。独立显示运行反馈和 `faultPropertyId` 对应的故障指示。                                                                                                                            |

下例从当前设备读取带符号的带速（−2000 至 2000 px/s），负值连续反向，速度归零时保留该字段上一次有效的方向。配置 `speedPropertyId` 后，固定带速只用于试播，实时速度无效时停止平移。静态和减少运动模式保留姿态、方向及反馈。

```json
{
  "kind": "belt",
  "enabled": true,
  "propertyId": "run",
  "speedPropertyId": "velocity",
  "axis": "x",
  "texture": "bars",
  "spacing": 20,
  "speed": 40,
  "reverse": false
}
```

## 局部强调与宿主告警

在 Vue 或 React 的「动效 → 局部强调」中选择效果。每个支持主体变换的节点可配置一项 `motion.emphasis`。使用 `createSetEmphasisCommand(nodeId, rule)` 修改，传入 `null` 移除。以下为 Schema v6 示例。

```json
{
  "kind": "blink",
  "mode": "visibility",
  "color": "#ff9900",
  "frequency": 1,
  "count": 3
}
```

三种效果都使用六位十六进制颜色、0.25–2 Hz 频率和 1–10 个完整周期。发光 `glow` 设置半径 `radius`（1–20）和强度 `intensity`（0–1），可选 `target` 为标记 `marker`（默认）、主体外框 `body` 或描边 `outline`。闪烁 `blink` 的 `mode` 可选显隐 `visibility` 或变色 `color`。抖动 `shake` 设置振幅 `amplitude`（1–6）和方向 `direction`（`horizontal`、`vertical`、`random`）。

工艺演示中预览或展示时，节点旁的菱形或发光边框播放指定次数后消失，主体和测点保持原位。观看倍率只能减慢强调。监控、暂停、减少运动、静态观看、多处可见强调或同时启用透明度、呼吸或交替变色时显示固定标记或边框。该策略只约束本组效果，无法评估外部内容的闪烁风险。

宿主通过两端的 `hostAlarms` 属性或 Stage 的 `setMotionViewer(preferences, hostAlarms)` 传入按节点 ID 索引的告警快照。展示模式和只读实时预览中，`{ pump: { active: true, acknowledged: true } }` 显示「告警 · 已确认仍激活」。Stage 在当前模式中省略第二个参数会保留上次快照，传入空对象可清空。只有宿主更新状态才能确认或解除告警。该数据不进入文档或撤销历史。

### 动效预设和共享模板（v6）

可选的 `canvas.motion.library` 数组保存预设（`preset`）和模板（`template`）。条目包含唯一 `id`、版本标识 `version`、名称 `name`、类别 `kind`、来源对象类型 `type`，以及规则 `motion` 或路径动效 `flow`。可选 `device` 保存来源连接和设备标识供字段预检使用。库条目不订阅数据，不包含现场读数。

节点的可选 `motionTemplate` 以 `{ id, version }` 关联模板，节点自身保留实际执行的规则。仅两项均匹配的引用参与更新。未匹配的引用保留原规则，使用 `motionReferences` 查询状态。使用 `saveMotionEntry` 保存，`planMotionEntry` 预检并生成套用命令；传入来源节点 ID 可预检发布，整批提交时更新版本和所有匹配的引用。`detachMotionTemplate` 移除引用。粘贴命令可指定 `independentMotion: true`。

### 发布物料版本与实例切换（#54）

选中图片或 SVG，在「动效 → 添加动效 → 物料版本」输入物料 ID、版本和名称。另存需要新的 ID。维护者保留原 ID，输入未占用的版本，预览本图引用该物料的实例数量和 ID 后确认发布。版本使用字母、数字、点、下划线或短横线。发布不会修改文档。共享动效模板更新会同步至引用者，独立预设保留自己的副本。

在同一入口选择目标版本，核对部件增删、改名和覆盖。默认保留本机调整，可选择采用目标图层、帧和轴心。替代部件即使同名也须确认新 ID。部件不可用时先修复资源或选择兼容版本。取消不写入文档。切换可撤销、重做，也可重开后再选择旧版。回退时保留当前实例覆盖，勾选重置可恢复目标默认值。

宿主通过 Vue 和 React 的 `canPublishMaterial(family)` 授权共享发布，默认禁用。另存新 ID 供普通作者使用。监听 Vue 的 `material-import` 或 React 的 `onMaterialImport` 保存完整目录项，服务端应复核权限和唯一性。编辑器只维护会话目录。普通 JSON 沿用节点 `type` 精确引用目录项，原版保留旧键，新版使用 `@release/<encodeURIComponent(family)>/<version>`，请保留历史键和对应资源，禁止复用或覆盖。分层和帧引用在插入时复制到节点，不复制设备绑定。交付前向 `checkMotionPublish` 提供目录检查缺版和部件不兼容。

场景 H 回归（Q12、Q31、Q37、Q38、Q39、Q50，Schema v6，Windows / Vitest，无时钟输入）见 `headless/__tests__/motionCopy.test.ts` 和 `__tests__/materialVersions.test.ts`。两台共享模板泵和一台预设泵从 10 rpm 开始，模板发布后预期和实测均为 30、30、10。仅首台采用第二版，轴心从 45% 调至 29%，调换目录顺序、重开并恢复原版后仍为 29%，其余两台逐字段不变。两台泵分别使用第二版和原版时再发布模板，各自的部件引用保持不变。另存分层风机后插入新实例，实测轴心保留为 (24%, 51%)。权限拒绝、同名替换确认、改名识别、撤销重做与缺版定位均通过。未实测窄屏和真实浏览器键盘操作。

### 跨环境交付完整工程包（#55）

Vue 和 React 的编辑模式均可在「文档」菜单导出、导入 `.ekproject`。确认覆盖后，包内物料在当前编辑器会话优先使用，未打包的精确版本由宿主目录补齐。缺失提示列出物料键或对象 ID 和部件版本，自动选中首个受影响的实例。可补入对应目录项，或按上节步骤显式切换版本、确认部件映射。普通 JSON 只带引用。在另一台机器上继续编辑请保留工程包。

核心 API 为 `await exportProjectPackage(document, materials, readProjectImage)` 和 `openProjectPackage(text)`，后者返回 `document`、`materials`、`issues`。宿主可自行提供图片读取函数。浏览器默认将可读取的外部图片转成静态 PNG，跨域图片需要 CORS 授权。离线使用时内置图标取自接收方 SDK。PDF 底图由宿主按原引用提供，内嵌、临时及含查询串的底图请先换成持久引用。交付时移除连接认证、请求头及参数默认值，接收端需重新配置。请勿在自由文本和路径中写入密钥。

包格式 `ek-project/1` 为非压缩 UTF-8 JSON，包含 v6 文档、依赖键、物料和去重资源表。只解析固定索引，不解压、不访问文件系统。核心检查 PNG 结构、静态类型和尺寸，两端工具栏在确认覆盖前还会实际解码 PNG。上限为文件 32 MiB、物料与资源各 4096 个、单资源 8 MiB、PNG 单图 16 MP、包内图像合计 64 × 1024² 像素、展开引用 64 Mi 字符。拒绝非法资源和不一致的清单。跨文档粘贴请给 `createPasteNodesCommand` 传入目标 `materials`，结果中的 `missingMaterialRefs` 列出待修复项，`missingTemplateRefs` 标明目标文档缺少的模板 ID 和版本。可提前调用 `preflightProjectMaterials(nodes, materials, canvas.motion?.library)`。

场景 H（Q38、Q39、Q58、Q62、Q63、Q68，Windows / Vitest）见 `projectPackage.test.ts`、`createStage-bindings.test.ts` 和双壳导入测试。清空源目录后重开，人工场景、模板与分层遮罩保留，500 ms 时前盖高于液面，2 fps 序列与双列精灵图取第 2 帧，精灵图横向裁剪起点为 50。使用模拟图片加载和 Konva 节点断言，未做真实设备或全图像素比对。
