# 06 大目录性能与完整接入验收：验收记录

日期：2026-10-15。比较基准：`0a58458`（本票改动前的工作树）。

## 交付范围

本票为绑定选择功能的最终验收。代码改动集中在确定性演示与验收证据，不改变协议、文档 schema
与两端行为语义：

- `apps/shared/bindingCatalogDemo.ts`：新增 `CatalogDemoOptions`（`delayMs` / `failure` /
  `stats`）与 `createCatalogDemoStats`。远程目录仍只生成请求页，失败策略改为
  `none | first | always`，延迟可切换；`stats` 记录设备/测点请求数、页数、条目数、错误数与
  模拟远程等待毫秒。既有 `static` / `validation` / `none` 语义与默认值保持不变。
- Vue `apps/playground/src/App.vue`、React `apps/react-playground/src/App.tsx`：新增
  “远程延迟（模拟）”“目录错误”控件，并在抽屉内以 `data-catalog-stats` 展示请求/页/条目/
  远程等待/错误统计（Vue 用 reactive；React 用仅在抽屉打开时轮询的局部组件，避免整壳重渲染）。
- 测试：`apps/playground/src/__tests__/bindingCatalogDemo.test.ts` 新增 4 项（验收规模分页、
  确定性、延迟/失败策略、取消信号）；`packages/editor-core/src/__tests__/observed-binding-candidates.test.ts`
  新增 2 项（大键集合高频值变化不重建、目录与观测合并有界）；两端壳层各新增 1 项贯通
  设备/测点/规则/验证的 A 慢 / B 快 / 宿主忽略取消竞态测试。
- `docs/integration.md`：补充统一契约、观测候选、来源失效、只读与旧文档兼容、鉴权由宿主承担。

未改动画布文档 schema、`bindingValues` 协议、实时值冲突顺序；目录服务、缓存与验证状态仍未进入文档。

## 自动化验证

- 共享核心完整套件：71 文件 / 712 项通过（新增 2 项）。
- Vue 完整套件：34 文件 / 238 项通过（新增 1 项）。
- React 完整套件：26 文件 / 207 项通过（新增 1 项，`--testTimeout=30000`）。
- Vue playground：5 文件 / 14 项通过（新增 4 项）；React playground：4 文件 / 13 项通过。
- 全仓类型检查通过（`pnpm -r --workspace-concurrency=1 typecheck`）。
- `pnpm lint`：0 错误，18 条既有测试文件的 `vue/one-component-per-file` 警告（与基线一致）。
- 改动文件 `prettier --check` 全部通过（`format:check` 全仓仅剩既有未跟踪目录
  `.agents/`、`.commandcode/`、`.scratch/.../04` 与 shell-ux 验收 JSON 的既存失败）。
- 串行构建通过：`editor-core`、`editor`、`editor-react`、`apps/playground`、`apps/react-playground`。

### 环境说明（非本票回归）

- 当前 shell `NODE_ENV=production` 时 React 生产入口不导出 `act`，React/部分 Node 测试会失败；
  上述测试均以 `NODE_ENV=test` 运行。
- React 完整套件并发运行时个别既有大壳层用例会超过默认 5s（每次命中的文件不同，单独运行均通过）；
  以 `--testTimeout=30000` 复跑得到上述 26/207 通过。本票未改仓库测试超时。
- `pnpm format:check` 的失败文件均在本票改动之外（未跟踪的 agent/技能目录与历史验收产物）。

## 真实浏览器验收

运行通道：`npx agent-browser`（0.39.1），HeadlessChrome for Testing 155.0.8059.79，CDP。
环境：WSL2 / Linux 6.18，Intel i5-4590 @3.30GHz（4 核），15Gi 内存；`window.devicePixelRatio=1`，
视口 1280×720（窄面板 430×760）。网络模拟：目录为本地确定性服务，以 `delayMs` 模拟远程往返
（下表的远程等待即该模拟值），不与前端处理混算。两套 playground 分别以 `vite --port 5183/5184`
启动，演示不依赖任何生产凭证。

### 数据规模与请求边界

验收规模：设备目录 100,000 台，单设备测点 10,000 个。逐个操作只取当前页：

| 框架  | 操作                                                                                         | 设备请求 / 页 / 条目 | 测点请求 / 页 / 条目 | 模拟远程等待 | 错误 |
| ----- | -------------------------------------------------------------------------------------------- | -------------------- | -------------------- | ------------ | ---- |
| Vue   | 打开设备列表、搜索 `DEVICE_000042` 并选中；打开测点列表、“加载更多” 3 次、搜索 `POINT_09999` | 2 次 / 2 页 / 51 项  | 5 次 / 5 页 / 201 项 | 5600ms       | 0    |
| React | 同上（“加载更多” 2 次）                                                                      | 2 次 / 2 页 / 51 项  | 3 次 / 3 页 / 150 项 | 4000ms       | 0    |

每页条目均 ≤ 页大小 50（Vue 5600ms = 7 次 × 800ms，React 4000ms = 5 次 × 800ms，与请求数一致）。
两套均未为本地过滤下载完整目录：条目总数远小于 100,000 / 10,000。

### DOM 行数与虚拟窗口

- 设备候选行：Vue 10 行、React 10 行（虚拟窗口上限 10 行；可视区 220px ≈ 5 行 + 缓冲）。
- 测点候选行：翻页后 Vue/React 均维持 10 行。
- 键盘活动候选：Vue 搜索框 `aria-activedescendant="v-33-1"` 指向当前活动 `role="option"`，
  上下键移动、Enter 确认（设备选择结果为 `设备 42 · DEVICE_000042`）。React 同样以方向键 +
  Enter 选中 `DEVICE_000042`。

### 延迟与错误可切换

- 延迟 800ms：设备/测点列表打开时显示“加载中”，远程等待计入统计（见上表）。
- 错误 `always`：测点目录弹层显示“测点目录请求失败 重试”（`role="alert"`），文档与已选配置不变。
- 错误改回 `none` 后重新打开：列表恢复 10 行，无错误提示。

### 前端处理与长任务

在 Vue 应用内注入非缓冲 `PerformanceObserver({type:"longtask"})`，随后连续搜索测点
（`POINT_00001`…`POINT_00005`）并触发重渲染：约 8973ms 内仅 1 个 ≥50ms 长任务，最大 139ms。
说明大目录下的搜索/翻页主要等待的是模拟远程往返，前端处理未出现长任务堆积；两端口径一致地把
远程等待与前端处理分开记录。

### 截图

均位于本目录：

- Vue：`06-vue-large-catalog-light.png`、`06-vue-device-list.png`、`06-vue-measurement-list.png`、
  `06-vue-dark.png`、`06-vue-dark-keyboard.png`（活动候选高亮）、`06-vue-error.png`、
  `06-vue-narrow-dark.png`。
- React：`06-react-device-list.png`、`06-react-measurement-list.png`、`06-react-dark.png`、
  `06-react-narrow-dark.png`。

### 局限

- 该主机未安装 CJK 字体（`fonts-noto-cjk` 下载受本地代理中断），截图中中文渲染为占位方块；
  因此中文文案与状态断言的证据以 DOM 文本（`get text` / `role="alert"` / `aria-*`）为准，
  截图仅用于布局、主题、焦点与虚拟滚动的视觉记录。
- agent-browser 通过 `npx` 获取；Chrome 依赖库以 `apt-get download` + `dpkg-deb -x` 解包到用户
  目录并用 `LD_LIBRARY_PATH` 提供，未改动系统包。

## 逐条对照

1. 确定性目录 + 可切换延迟/错误、不依赖凭证：远程/静态/失败/验证/无目录五种模式，新增延迟与
   错误控件与请求统计；两套 playground 一致。
2. 100,000 设备 / 10,000 测点、按页请求不下载全量：见上表与分页测试。
3. DOM 行数与缓存有界、活动候选可见：见“DOM 行数与虚拟窗口”，会话缓存上限 32 页（核心代码）。
4. 大键集合高频值变化不重建索引、合并有界：核心新增 2 项测试。
5. A 慢 / B 快 / 忽略取消贯通四类入口：两端各 1 项壳层竞态测试。
6. 远程等待与前端处理分开、保存证据：见“前端处理与长任务”与统计表。
7. 双框架浅/深色、窄面板、焦点、虚拟滚动、键盘主链路：见截图与键盘测量。
8. 完整回归：核心/Vue/React/两端 playground 全量套件。
9. 宿主接入说明：`docs/integration.md` 绑定目录章节。
10. 类型检查、lint、格式检查、两端构建与冒烟：见“自动化验证”。

## Standards

双轴复审（Standards）未发现硬性违规（无 `any`、无目录/验证状态进入 store 或 `EditorDocument`、
`deviceId:propertyId` 身份语义保持、Prettier/ESLint/typecheck 通过）。判定性问题已处理：

- 文档术语对齐 `CONTEXT.md` 术语表：标题与正文由“观测候选”改为“已观测绑定候选”，并说明界面
  以“数据源观测”标注。
- Vue 提示文案与统计位置不一致（原写“顶部”，实为抽屉内）：已改为“本抽屉里的…统计”。
- 演示服务的统计累加原先在多处以 `if (stats) …++` 重复：已抽出 `countRequest` / `countPage`
  局部辅助函数，失败次数改用 `FAILURES_ON_HAND` 映射，去掉重复三元。
- `docs/integration-react.md` 已通过 `参见 [设备绑定目录接入](./integration.md#设备绑定目录)`
  引用同一章节，无需另写。

剩余为评审判断项：两端竞态测试与延迟/错误控件的镜像重复属 ADR-0069 既有取舍（与第 01–05 票一致）；
React 统计读数用仅在抽屉打开时运行的 500ms 局部轮询（非响应式 stats 对象所需），Vue 用 `reactive`。

## Spec

双轴复审（Spec）指出并已处理：

- 观测索引测试规模原为 10,000 键，提升到 100,000 键（1,000 设备 × 100 测点）并保留高频值变化
  不重建断言。
- 竞态测试的验证断言原先单侧（只断言陈旧响应未出现“目录已确认”）。已改为双侧：先排空有界验证
  队列使**当前设备**自身的解析确认为“目录已确认”，再断言上一设备的权威响应不会改写当前状态
  （不出现“需重新选择”）。排空逻辑解释了会话并发上限（4）导致的队列延迟。
- 演示服务每次零命中搜索仍会扫描全部 identity，属既有实现（远程适配“服务端”语义），本票未改。

范围外/判断项：票面同时要求“切换对象、文档与来源后不泄漏候选、不误提交”，该部分由既有
`invalidates pending candidates on object, document, source changes and unmount` 与
`discards old responses on object, document and source changes and on unmount` 用例覆盖，本票
新增用例聚焦“A 慢 / B 快 / 忽略取消贯通四类入口”。`static`/`validation` 模式下“目录错误”控件
不生效属预期（控件针对远程目录）。审查员未独立操作浏览器。

汇总：Standards 0 硬性违规、3 项判定问题已处理；Spec 2 项实现问题已修正、2 项为既有/范围说明。
