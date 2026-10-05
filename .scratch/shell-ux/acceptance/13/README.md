# 13 宿主有限扩展接口验收

Vue / React 的默认完整壳层同时公开工具栏动作、属性内容追加和逐字段受控面板可见状态。
动作获得实例上下文，默认 edit 模式，并支持标签函数、禁用函数及显式 modes。
Vue 使用 propertiesExtension 具名插槽和 update:panels，React 使用 renderPropertiesExtension 和 onPanelsChange。
上下文提供 edit 同步编辑入口，调用时检查当前 mode 后委托既有 store/controller.actions；示例通过 setNodesName 真实修改文档并支持撤销。
React 通用侧栏 children 已移除，两份 integration 文档提供新版对应方式。

公开壳层测试覆盖宿主回调、选择上下文、禁用、mode、真实多选修改和历史、受控请求、
显隐回焦、缺省使用以及两实例语言/主题/文档隔离。扩展区域的按键保留控件原生行为，
同时阻止冒泡到画布快捷键。

## 构建产物宿主示例及浏览器复跑

```bash
pnpm --filter @ek-aiot/2d-editor --filter @ek-aiot/2d-editor-react build
pnpm -C apps/playground dev --host 127.0.0.1 --port 5187
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5188
python3 .scratch/shell-ux/acceptance/13/check-browser.py
```

两端 `/shell-acceptance.html?extensions&multiple` 从 dist/index.js 和 dist/style.css 挂载公开壳层。
可通过 --vue、--react、--chrome 覆盖地址或浏览器。本环境 Chromium 使用
`LD_LIBRARY_PATH=/tmp/shell-ux-browser-libs/extracted/usr/lib/x86_64-linux-gnu` 补足运行库。

真实浏览器通过双实例业务回调、真实修改与撤销、扩展按钮 Delete 隔离、预览禁用、
隐藏属性后回焦、面板关闭/恢复及默认无扩展使用；两端 Stage 宽度均从 822 到 1366 再回到 822，
视角保持一致。375/768/1024/1440 下整页无横向溢出且 Stage 跟随容器，扩展区可访问。
两个实例的语言、浅色/深色及强调色独立，第二实例的文档不受第一实例修改影响。
结果见 results.json，截图见 vue-extensions.png 和 react-extensions.png；两端无 pageerror。

## 验证与审查

两端构建、全仓 typecheck 和 lint 已通过。全仓 format:check 存在既有技能文档和先前验收 JSON
格式问题，本票仅格式化自身修改文件。

### Standards

首轮发现两端测试使用 closest(section).hidden 依赖内部 DOM 层级，已改为公开面板按钮
aria-expanded 状态断言。未发现其他明确标准违规或 Fowler smell。

### Spec

首轮发现上下文暴露的原始 store/controller 操作面没有 mode 检查。
已改为 edit 同步编辑入口：每次调用检查实时 mode 与壳层挂载状态，然后委托原有操作面。
测试保留旧上下文并在 preview/display 调用未禁用的属性按钮和显式开放的工具栏动作，
均不能修改文档或写入历史；edit 模式正常修改。没有改变纯 store/controller 消费者契约。

Spec 复核另发现 React 受控 mode 的 passive-effect 窗口。扩展上下文/显隐立即采用受控 mode，
edit 调用读取实时受控值；工具栏点击重新校验 mode、禁用条件与当前选择，controller 的 mode
使用 layout effect 同步。新增宿主在 layout effect 中触发旧动作的回归测试。

## 最终结果

Standards 最终复核 0 项可行动问题；Spec 最终复核 0 项可行动问题。
Node 22.23.3 下全仓各包最终测试合计 1398 项通过、65 项依赖外部环境的测试按原配置跳过。
串行整仓运行中 React 曾在修复提交期间出现两项失败；代码稳定后重跑完整 React 包（176 项）和两套 playground（8/12 项）全部通过。
两端构建、全仓 typecheck、lint（0 errors，18 项既有 Vue 测试警告）、修改文件 Prettier 检查通过。
最终浏览器重跑两端通过，无 pageerror；真实尺寸/视角/焦点与不同实例扩展区行为均符合预期。
