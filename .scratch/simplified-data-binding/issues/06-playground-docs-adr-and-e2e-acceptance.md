# 06: Playground 演示重构、ADR-0078 与文档更新及双壳层端到端验收

**What to build:** 清理两端 Playground 历史演示残留并接入开箱即用的 Schema v5 数据源绑定演示，撰写 ADR-0078 正式记录本次破坏性演进（取代 ADR-0071、演进 ADR-0077），同步更新术语表、全套集成/协议/Schema 文档与中英文文案，最后完成全仓构建验证与 Vue/React 双壳层真机浏览器端到端验收。

**Blocked by:** 04, 05

Status: ready-for-agent

## Acceptance Criteria

- [x] **Vue & React Playground 演示升级**：
  - 确认 `apps/shared/bindingCatalogDemo.ts` 及全部旧版宿主目录演示开关/面板已彻底清理。
  - 更新 `apps/playground` 与 `apps/react-playground` 的默认样例文档与 `shellAcceptance` 脚本至 Schema v5：
    - 内置指向 `/local-api`（对应 `scripts/local-data-source-server.mjs`）的示例数据源连接、已绑定设备组件与测点、以及配置了结构化流向绑定的管道，启动后开箱即可体验两步绑定、画布拖拽测点与 `display` 实时刷新。
  - 确保 `apps/playground/src/__tests__/` 与 `apps/react-playground/src/__tests__/` 全部适配 v5 并通过。
- [x] **ADR 与领域文档同步**：
  - 新增 `docs/adr/0078-schema-v5-unified-data-binding-and-visual-rules-removal.md`，清晰说明：
    - 升级 `EditorSchemaVersion = 5` 及 v1–v4 → v5 自动迁移策略；
    - 取代 ADR-0071（移除独立 `BindingCatalog` / `ObservedBindingIndex` / 手动 ID 入口）并演进 ADR-0077；
    - 移除颜色映射、弱化规则与告警效果（`runtimeStyle`）；
    - 组件绑设备 + 测点 1 对 1 复选框挂载 + 画布直接拖拽 + 管道结构化绑定。
  - 更新 `GLOSSARY.md`（归档/移除已废弃的「绑定目录」「已观测绑定候选」，更新「测点绑定」定义，补充「管道数据绑定」术语）。
  - 更新 `docs/schema.md`、`docs/data-protocol.md`、`docs/architecture.md`、`docs/decisions.md`、`docs/interactions.md`、`docs/integration.md`、`docs/integration-react.md`、`docs/faq.md`、`docs/README.md` 与 `docs/examples/react-core/`（保证示例代码通过类型检查）。
- [x] **中英文 i18n 文案终审**：
  - 清理 `packages/editor/src/i18n/messages.ts` 与 `packages/editor-react/src/i18n/messages.ts` 中所有废弃的视觉规则与宿主目录键。
  - 走查两端新增中文文案，确保通俗易懂、零技术黑话（如避免在普通界面暴露 `propertyId`、`connectionId`、`protocolV1` 等开发术语），英文文案自然一致。
- [x] **全仓静态与单测验证（串行执行）**：
  - `pnpm test` 全仓通过；
  - `pnpm typecheck` 跨全部 workspace 项目通过；
  - `pnpm lint` 与 `pnpm format:check` 零告警零错误；
  - 打包构建 `@ek-aiot/2d-editor-core`、`@ek-aiot/2d-editor`、`@ek-aiot/2d-editor-react` 与 playground 均成功，packaged acceptance 脚本通过。
- [x] **双壳层浏览器端到端视觉与交互验收**：
  - 启动 `pnpm dev:data-source-server` 与 Vue / React playground，在亮色、暗色与窄屏布局下真机走通并截图归档至 `.scratch/simplified-data-binding/validation/`：
    1. 0 数据源点击「去配置数据源」直达配置；
    2. 单可用数据源自动选中并直接搜索绑定设备；
    3. 复选框勾选多个测点自动错开落位、画布直接悬停与拖拽定位、`Delete` 删除与 `Ctrl+Z` 撤销；
    4. 点击测点进入专属视图（`← 返回组件`、切换「显示名称」开关、展开「更多格式与位置」）；
    5. 更换设备保留测点并标红提示缺失字段、带测点解除绑定轻确认并整步撤销；
    6. 管道「数据」Tab 分别绑定流向与速度（枚举点选正向/反向）并切入 `display` 模式验证实时动画与数据更新；
    7. 导出 PNG 验证画布洁净（无编辑态设备名角标与虚线框）；
    8. 导入历史 v3/v4 含 `runtimeStyle` 文档验证静默迁移无报错。

## Scope & Key Files

- `apps/playground/`、`apps/react-playground/`
- `docs/adr/0078-schema-v5-unified-data-binding-and-visual-rules-removal.md`
- `GLOSSARY.md`、`docs/{schema,data-protocol,architecture,decisions,interactions,integration,integration-react,faq,README}.md`
- `docs/examples/react-core/`
- `packages/editor/src/i18n/messages.ts`、`packages/editor-react/src/i18n/messages.ts`
- `.scratch/simplified-data-binding/validation/`（浏览器验收记录与截图）

## 共同约束

依据 [spec.md](../spec.md)、`AGENTS.md` 与 ADR-0069，所有验证结论必须以实际执行的命令与真实浏览器结果为准，重型 `pnpm typecheck` 与全量 `vitest` 串行运行避免 CPU 竞争。

## Comments

2026-12-17：基于共识设计创建本票，依赖 Ticket 04 与 Ticket 05。

2026-12-17：完成双端 v5 样例、ADR-0078、文档与文案更新。见[浏览器验收记录](../validation/README.md)及[独立安装包结果](../validation/packaged.json)。Windows 完成构建和 Chrome 验收，WSL Ubuntu 运行全仓单测，默认跳过需要 PostgreSQL 或 DeepSeek 的 65 个测试。
