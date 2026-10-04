# 05: 数据源测试反馈与运行绑定

**What to build:** 用户在抽屉中通过已有 HTTP 测试路径验证已提交的数据源，查看等待、成功、错误和映射结果；运行展示继续消费启用数据源及宿主绑定值。

**Blocked by:** 04

**Status:** resolved

- [x] 请求测试读取已提交 canonical 配置；变量模板、GET/POST、query/header/body 与 required keys 继续通过已有 core 请求构造和响应映射路径处理。
- [x] 清楚显示等待、最终 URL、原始响应、映射值及 request/network/http/mapping 错误；缺变量、非法 body、超时与失败不得伪装为成功。
- [x] 同目标重测取消或隔离旧请求；切换目标、关闭/卸载、清结果或移除目标后，晚到响应不覆盖当前有效结果或更新失效界面。
- [x] 测试变量属于会话状态，不写入文档；只合并 enabled 数据源的预览值，保留 key 冲突和错误诊断。
- [x] 运行模式保持既有 polling、timeout、防并发及旧 generation 回调丢弃规则，数据源值与宿主 bindingValues 的合并遵守已有协议。
- [x] 两端公共壳层测试从配置到测试按钮及结果展示贯通，仅替换网络边界；包括控制响应顺序的晚到结果回归。
- [x] 以可控本地响应完成浏览器请求和绑定展示冒烟；不接新增生产服务，也不以原型的模拟成功消息作为验收。

## 共同约束

本票同时交付 Vue 与 React 对应行为，沿用方案 A、shadcn/ui Radix 与 shadcn-vue 路线，遵守统一体验及有限扩展点 ADR。复用现有核心/控制器/画布和公开壳层测试入口，不改画布文档 schema，不将临时原型演示状态作为正式结果。涉及配置字段时保留既有校验、草稿和历史语义。

本票执行受影响测试、类型检查、lint、修改文件格式及两端构建；增加真实浏览器验证以覆盖本票涉及的布局、焦点或画布行为。不要用内部组件结构或 CSS 类名替代外部行为断言。

原型证据：分支 `codex/prototype-shell-ux`，提交 `194a512`，方案 A。依据为本功能正式规格、ADR-0069 与 ADR-0070。

## Comments

2026-10-04：用户回复“确认”，按已批准的拆分发布。本票尚未认领或开始实施。

2026-10-04：已认领实施；采用公开壳层与 fetch 网络边界进行 TDD，完成双端请求失效及 React polling generation 守卫。独立规范/规格审查已完成，最终检查进行中。

2026-10-04：完成并验收。两端测试读取 canonical 请求快照，等待时展示 URL，可重测/清除；切换、关闭、移除、卸载及请求/映射配置变更使旧请求失效；超时立即报告 network 错误。React 补齐 controller 身份及 polling generation 守卫。公开壳层回归覆盖成功/各类错误、受控晚到顺序、enabled 预览/冲突与会话变量不入文档。core 请求、映射及绑定合并协议保持复用。

验证：Node 22.14.0 下全仓 typecheck、lint（0 error，10 项已有 warning）、修改文件 Prettier 检查及双端包构建通过。串行全量测试 1342 passed、65 skipped、1 既有失败：React `editor-react-bundle-externalization.test.ts:56` 检查旧构建 wrapper 中的 `style.css` 字面量，而 wrapper 已委托共享脚本；本票未修改该测试或构建脚本。双端真实浏览器 POST/模板/required keys、错误/超时/取消及 375/768/1024/1440 焦点检查通过，实际画布显示数据源 24 °C 与宿主 7 °C。独立审查已完成，详情和复跑方式见 [验收记录](../acceptance/05/README.md)。
