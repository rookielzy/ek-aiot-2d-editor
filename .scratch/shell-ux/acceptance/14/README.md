# 14：发布包集成与迁移验收

本票固定起点为 `188d0772e9bffabb8aca1d92a5bd019ccc5e3e5e`。整批方案 A
Standards + Spec 审查固定起点为 `a775db07f26b28762890cd86104f27fc26add97e`
（第一张正式布局工单 `312f100` 的父提交）；原型 `194a512` 只作视觉参考。

## 可复现的独立宿主

```bash
# Node >=22.12；以下目录必须尚不存在，避免覆盖既有消费者。
pnpm build
RELEASE_BROWSER_DIR=/tmp/ek-shell14-verified pnpm test:release
pnpm test:packaged-browser --consumers /tmp/ek-shell14-verified --chrome /path/to/chrome
```

需要 Python Playwright。本次使用 Node 22.23.1、Chromium 1243、Python Playwright。
Chromium 在当前机器还需
`LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu`；这是浏览器运行库，
不属于宿主或发布包依赖。CSS 构建继续使用仓库版本 Tailwind 4.2.2/PostCSS；独立宿主使用
Vite 7.3.1，不安装 Tailwind、不带 workspace alias 或源码扫描。

`test:release` pack 五个候选包，验证只发布 dist、ESM/types/style.css 导出、同步内部依赖与
无 workspace 协议。消费者在仓库外通过 npm 安装各端的本地 tarball 依赖闭包、框架 peers
与 Vite，再验证 runtime 根导出、严格类型（含主题/扩展 API）与生产构建。未发布的本地候选
依赖显式安装，不宣称 npm registry 已存在这些版本。宿主复制的是文档、物料与 Agent
传输 fixture，所有库代码都从已安装包的公开导出读取；无库源码或开发服务器回退。
浏览器验收只服务消费者的静态 `dist`。生产包检查不包含验收探针、Agent fixture 或原型标记。

## 本票修复

- 发布 smoke 默认版本从包 manifest 读取，保留 `RELEASE_VERSION` 显式约束。
- 发布工具类去除 utilities layer 包裹后仍逐条限制在包作用域内，避免宿主普通全局控件规则
  覆盖 Vue 工具栏。保留低优先级的 CSS 属性初始化 layer。
- 两端共有作用域内控件基线隔离宿主字体、颜色、背景和边框；主题/业务色及控件特定规则
  继续覆盖基线。宿主按钮/输入框/选择框保留自身粉色、虚线、等宽字体。
- 验收页支持宿主表单、空文档及显式 canvas-only；这些 query 和 fixture 不进入发布库。
- 更新两端集成/迁移文档、Vue 包 README 及文档入口，移除仅扫描工具类即可完整显示的旧说明。

## 整链及回归矩阵

`packaged` 在同一宿主会话内完成代表性真实 JSON 文件导入、原生物料拖入、属性改名、
撤销/重做、图层选择、HTTP POST 配置/测试、真实映射值驱动画布运行文字，以及 Konva PNG
下载与 IHDR 尺寸校验；导入的绑定和拓扑事实保留。随后验证三种 mode 的显式 canvas-only
空文档不注入演示节点。HTTP 是本地真实服务，Agent 使用受控传输边界，不依赖模型凭证。

前序浏览器脚本 02–13 在本次安装后的生产构建上重新执行，结果保存于对应子目录：

| 用户故事          | 可观察行为                                                                 | 验收套件                                  |
| ----------------- | -------------------------------------------------------------------------- | ----------------------------------------- |
| 1–3、10–11、23–25 | 双端 A、导航、真实画布视角、折叠/resize、375/768/1024/1440、小屏预览/展示  | 02、13、packaged                          |
| 4–6               | 原生物料拖入、图层搜索/Shift 多选、真实对象和历史                          | 06、packaged                              |
| 7–9、20           | 单选/多选/空选、画布与节点属性、只读/禁用说明                              | 07、11                                    |
| 6–8、31           | 设备/测点绑定、运行规则、自由管道/拓扑/端口、历史与诊断                    | 08、09、10                                |
| 12–15             | 右侧抽屉、HTTP 请求与映射、真实等待/错误/超时、旧响应取消、运行值          | 04、05、packaged                          |
| 16–19             | 菜单/页签键盘、Tab 圈定、Escape 草稿/回焦、弹层/输入保护、活动实例与卸载   | 03、11、12、13                            |
| 21–22、29–30      | light/dark/system、双实例强调色、Portal/Teleport、宿主样式与完整预编译 CSS | 02、03、packaged                          |
| 26–28             | 工具栏动作、属性追加、受控面板、语言/物料/主题、真实编辑权限与隔离         | 06、13                                    |
| 31                | v1/v2 文件导入、失败保护、JSON 与 PNG 导出                                 | 11、packaged                              |
| 32–33             | Agent 缺省/禁用/连接、会话/回合/工具/提交/诊断、窄屏与实例隔离             | 12                                        |
| 34                | API、安装/style.css、主题/扩展及旧宿主接入示例与限制                       | 两端 integration 文档、严格消费者类型检查 |

## 证据与限制

最终运行结果见 [results.json](results.json)，整链结果见 [packaged/results.json](packaged/results.json)。
两端 A、深色与真实数据源抽屉截图：

| 框架  | A                            | 深色                            | HTTP 抽屉                          |
| ----- | ---------------------------- | ------------------------------- | ---------------------------------- |
| Vue   | [截图](packaged/vue-A.png)   | [截图](packaged/vue-dark.png)   | [截图](packaged/vue-dataset.png)   |
| React | [截图](packaged/react-A.png) | [截图](packaged/react-dark.png) | [截图](packaged/react-dataset.png) |

不承诺完整触屏创作、所有旧壳层区域替换 API 或对抗宿主针对编辑器的 `!important`。
PNG 中的跨域图片仍需 CORS；Agent 身份、传输与持久化由宿主提供。真实浏览器本次验证
Chromium，未把其它浏览器未执行的结果记为通过。

## 检查结果

- 全仓测试以 `pnpm -r --no-bail --workspace-concurrency=1 test` 执行：1398 passed、65 skipped、0 failed。65 项为既有数据库门控用例。
- 两端公开壳层单文件回归：Vue 36、React 24 项通过。
- 全仓类型检查通过；lint 为 0 errors、18 项既有 Vue 多组件测试 warnings。
- `pnpm build` 通过；最终 pack 的 prepack 再次构建两壳层，独立 npm 消费者严格类型与生产构建全部通过。
- 最终静态产物浏览器 13 组全部通过，各组 pageerror 为零；六张截图已人工复核。
- 修改文件 Prettier 检查通过。全仓 format:check 有 19 个既有问题：17 份未修改技能文档，以及未修改的 11/12 验收 JSON；本票不顺带格式化这些文件。完整名单见 [checks.txt](checks.txt)。
- 02 的旧脚本更新两处过期断言：显式选择画布设置页签，并按公开编辑器 region 区分实例与主题弹层。
- 首次并发测试出现超时与后续连带失败，降低并发后全仓通过；一次类型检查与 prepack 清理 dist 相撞，最终在构建完成后类型检查通过。两者均保留最终独立结果，不把早期失败记为功能通过。

整批 [Standards + Spec 审查](review.md) 已完成：Standards 无硬违规，保留一项模式切换重复的非阻塞维护建议；Spec 无发现，34/34 用户故事有覆盖。审查快照为 `34db7e7`，之后仅追加审查记录与关闭状态。
