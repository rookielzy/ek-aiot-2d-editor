# 68: 按终端能力扩展 WebM 与 MP4 导出

**What to build:** 复用有限区间导出的取帧、进度与取消能力，按终端支持的编码格式输出指定演示片段。

**Blocked by:** [67 · 按有限时间区间导出 PNG 序列和 GIF](./67-frame-export.md)

**Status:** ready-for-agent

[阶段 5 · 专业创作与编排](../README.md)　·　[动效规格](../spec.md)　·　[验收计划](../acceptance.md)

**直接依赖本项的任务**　没有后续任务直接依赖本项，仍需按本阶段要求验收。

## 验收标准

- [ ] 可用终端验证 WebM 与 MP4 输出时长及关键帧，编码不可用时提示替代格式。
- [ ] 明确来源、透明度与敏感输入限制，导出不影响真实数据通道。
- [ ] 超预算、失败或取消均可清理，关闭扩展后仍可正常打开工程。

## 验证依据

- [需求追踪](../trace.md)　Q62、Q63
- 按[共用交付要求](../README.md)保留适用的输入、操作、预期、实际和回归证据。

## Comments

### 验收记录 · 5b8230f、1ecbb38（含本轮复审修复）

Linux x86_64 / Node 26.11.1 / Vitest 4.1.5 / HeadlessChrome 159.0.0.0（安全上下文），Schema v6。操作见 docs/interactions.md「模拟动画导出」。

- Q63。HeadlessChrome 159 对 64×64 红绿蓝画布按 250–900 ms、4 FPS、播放 2 次（共 6 帧）实测导出并用 Mediabunny 解封装及逐帧解码校验：WebM（VP9）1707 字节、总时长 1.3 s、6 包，时间戳与时长依次为 0.00（0.25 s，key）、0.25（0.25 s，delta）、0.50（0.15 s，delta）、0.65（0.25 s，key）、0.90（0.25 s，delta）、1.15（0.15 s，delta），解码 RGB 两轮均为红绿蓝；MP4（AVC）1063 字节、总时长 1.3 s、6 包，末帧截断（0.15 s）、两轮首帧关键帧（0.00 s、0.65 s）与解码颜色均吻合；全部帧强制关闭透明通道。0–3000 ms、2 FPS、播放 1 次（6 帧）长片段中，WebM（1853 字节）与 MP4（1113 字节）总时长均为 3.0 s，均在 0.0 s 与 2.0 s 产出关键帧。33×33 奇数尺寸下，WebM（VP9）输出 670 字节 / 0.5 s，MP4（AVC）在启动编码前拒绝并提示 `mp4 → PNG ZIP / GIF · avc · 33×33`。
- Q63。128×96 真实 Konva Stage（展示模式，`pump-1` 实时绑定离线值 17、设计角 0°）按保存的模拟场景（运行值 42、30 rpm、0–1000 ms、4 FPS、1 次）导出 WebM（3172 字节 / 1.0 s / 4 包）和 MP4（2085 字节 / 1.0 s / 4 包），导出前后实时舞台保持 0°，不触碰真实数据通道。Vue 中文、React 英文工具栏选择 `Pump` 的 `webm`/`mp4` 时隐藏透明背景复选框、显示敏感读数与底图提示、无 WebCodecs 提示 `PNG ZIP / GIF` 且不跳转当前播放器；关闭模拟或切到展示模式后隐藏动画格式控件并禁用导出。
- Q62。单测覆盖：总帧数超 600（含重复播放）取帧前拒绝；解码帧超 8 MP 启动前关闭位图并抛 `RangeError`；VP9 不支持时回退 VP8；128 MiB 输出超限（`target.onwrite`）、帧尺寸变化、编码中途取消均调用 `output.cancel()` 并释放全部 `ImageBitmap` / `VideoSample`，且 `cancel()` 失败不覆盖原错；抓帧阶段错误（如 CORS）直接透传不误报格式替代提示。HeadlessChrome 实测 WebM 在 2/6 处取消抛出 `AbortError`。`editor-core` 构建将视频编码拆为独立按需分包 `dist/videoExport-BG2YFilm.js`（344.97 kB / gzip 82.41 kB）；无头浏览器拦截该分包返回 404 模拟关闭/缺失视频扩展时，v6 工程 JSON 解析与 `HeadlessEditor` 重开正常、PNG ZIP 导出正常（264 字节），仅 WebM 导出失败并提示 `PNG ZIP / GIF`。
- 回归验证：受影响包串行测试 `editor-core` 97 文件 1186 项全过，`editor`（Vue）30 文件 252 项全过，`editor-react` 初跑 224/225 过（`authors and plays an illustrative rotation` 命中 5 秒默认超时，单 worker 30 秒超时复跑该文件 50 项全过）。全仓 10 项目 `pnpm typecheck` 通过，全仓 `pnpm lint` 通过，全仓 `pnpm format:check` 通过。`editor-core` 与 `editor` 构建通过；`editor-react` Vite 产物通过，但 `tsc -p tsconfig.build.json` 存在与本项无关的既有错误 `src/components/RotationDrawer.tsx:35 (TS4023)`。未在完整双壳页面实测窄屏、键盘全流程或接入真实设备服务，未重跑其余非受影响包测试。
