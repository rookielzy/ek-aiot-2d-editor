# 03 视觉规则中的测点选择：验收记录

日期：2026-10-14。比较基准：`da18471`（本票改动前的工作树）。

## 交付范围

在既有视觉规则面板（Vue `NodeColorRulesPanel`/`NodeWeakeningRulesPanel`/`NodeBlinkRulesPanel`，React `NodeRuntimeRulesPanel`）中，把依赖设备测点的 `propertyId` 文本输入替换为复用第 02 票的测点搜索选择控件，覆盖全部五类规则目标（`fill`/`stroke`/`opacity`/`visible`/`blink`）；高级手填收进“高级：手动绑定”折叠区并保留原有草稿与校验语义。选择仅更新目标规则的 `propertyId`，保留阈值、比较条件、目标、模式与其他效果配置；复用共享目录查询、分页、虚拟滚动、元数据、三态解析、错误重试与旧请求隔离。目录服务、缓存与验证状态不进入文档，bindingValues 协议与画布 schema 不变。

改动文件：

- `packages/editor/src/app/components/panels/node/{NodeColorRulesPanel,NodeWeakeningRulesPanel,NodeBlinkRulesPanel,PropertyCatalogPicker}.vue`
- `packages/editor/src/types/ui.ts`、`packages/editor/src/i18n/messages.ts`
- `packages/editor-react/src/components/panels/node/{NodeRuntimeRulesPanel,PropertyCatalogPicker}.tsx`、`packages/editor-react/src/i18n/messages.ts`
- 测试：`packages/editor/src/__tests__/device-catalog.test.ts`、`packages/editor-react/src/__tests__/device-catalog.test.tsx`
- playground：`apps/playground/src/topologyFixtures.ts`（新增 `device-rules` fixture）、`apps/playground/src/__tests__/topologyFixtures.test.ts`

## 自动化验证

公开壳层新增测试（各票共同约束要求的两端公开壳层路径）：

- Vue `device-catalog.test.ts` 共 19 项；本票新增 4 项：五类规则目标逐一经目录选择、单选一次提交且仅改 `propertyId` 并保留 `cases/target/mode`、浏览/取消/失败不改文档且已选标识符显示“未验证”、设备切换后旧候选与只读/未绑定禁用。运行时效果用真实 `bindingValues` 断言：选择后 `collectRequiredBindingKeys` 由 `old:running` 变为 `old:pressure`，`resolveRuntimeVisualRuleOpacity` 对 `{ "old:pressure": true|false }` 返回 `1|0.3`。
- React `device-catalog.test.tsx` 共 19 项；新增 4 项，行为与 Vue 对称（含 `redo`、`exportDocument` 辅助）。
- 完整套件：Vue 34 文件 / 226 项通过；React 26 文件 / 195 项通过；共享核心 69 文件 / 695 项通过；Vue playground 4 文件 / 8 项通过；React playground 4 文件 / 13 项通过。
- 全仓类型检查通过（`pnpm -r --workspace-concurrency=1 typecheck`）。
- `pnpm lint`（改动范围）：0 错误。
- 改动文件 `prettier --check` 全部通过。
- 全仓串行构建通过（含两端编辑器与两个 playground）；仅有既有的大 chunk 提示。

测试环境说明（既有失败/环境差异，非本票回归）：

- 当前 Linux + Node 26 会话的 `NODE_ENV=production` 会让 React 生产构建不导出 `act`，导致所有 React 测试报 `act is not a function`。用 `NODE_ENV=test` 运行后 React 全量 26 文件 / 195 项通过；未改动仓库测试配置。未改动的既有 React 测试文件同样报此错，证明是环境而非本票回归。
- 依赖已安装（`node_modules` 存在；Linux `pnpm` 由 `npm i -g pnpm@10.30.2` 提供）。本票未运行 `apps/agent-server` 套件（本票不涉及 Agent，其既有 Windows 进程生命周期失败与第 01/02 票记录一致）。

## 真实浏览器

本会话无可用的浏览器验证通道（内置 Chromium/Playwright 未接入），因此未附截图。取舍依据：本票未新增焦点、滚动、虚拟窗口或布局代码，规则选择入口完全复用第 02 票已通过真实浏览器验收的测点选择控件（键盘打开/搜索/遍历/确认/Escape 取消与关闭后焦点恢复、44px 行高与 10 行有界虚拟窗口、浅/深色与窄面板）。本票只改变控件挂载位置与提交处理器。

playground 已可完整演示：`apps/playground` 的拓扑 fixture 选择器新增“设备规则测点选择”（`device-rules`），加载后节点已绑定 `DEMO_1` 并带有 `fill`（`temp_in` 阈值）与 `opacity`（`temp_out` 阈值）两条规则；目录模式选 `static` 时可在规则面板用选择控件改选 `temp_in`/`temp_out`，切到 `display` 并开启 bindingValues 后观察填充与透明度随 `DEMO_1:temp_in/out` 实时值变化。React playground 既有 `ahu-card`（绑定 `AHU-1`，`fill`/`stroke` 规则）与 `react-pump`（`opacity` 规则）同样可演示。

## Standards

审查（Standards 轴）未发现文档硬性规范违规以外的问题；初审指出测试中使用 `as unknown as` 触犯 `docs/contributing.md` 的“禁止 any/unknown”，已通过新增 `exportDocument()` 辅助移除强转。其余为基线判断项（Vue 各规则面板重复的 `selectProperty` 守卫与选择模板、双端测试辅助重复），与本仓库既有的按目标拆分编辑器（`commit`/`setMode`/`commitCaseDraft` 亦按目标重复）一致，未改动。

## Spec

审查（Spec 轴）指出三处并已处理：规则类别覆盖不足 → 新增五类目标逐一选择的测试；Vue 弱化/闪烁面板选择后从滞后克隆读回草稿 → 改为像本文件 `commit()` 一样从 store 读取最新规则；playground 仅演示填充 → 增加透明度规则。未发现越界改动：`label?` 透传属性与 `ruleCommon.selectProperty` 是重标注共享控件所必需，未改协议、schema 或数据源。

汇总：Standards 0 剩余硬性违规；Spec 0 剩余实现问题。审查员未独立操作浏览器。
