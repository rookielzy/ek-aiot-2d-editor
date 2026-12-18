# Schema v5 浏览器验收

Chrome 158.0.8127.109，Windows，Playwright 无头模式。Vue 与 React 各在浅色 1680 × 1024、深色 1620 × 1024、窄屏 990 × 1024 下通过全部八项操作。每次使用新的浏览器页面，连接真实的本地 IoT 服务。两个首页也分别通过 Playground 控制切换到展示模式，实时接口均返回 HTTP 200，见 [Vue 首页](vue-home.png) 与 [React 首页](react-home.png)。

## 复现

先运行 `pnpm build` 生成验收页引用的发布包和样式。在仓库根目录的三个终端中分别启动以下服务。

```sh
pnpm dev:data-source-server
pnpm -C apps/playground dev --host 127.0.0.1 --port 5173 --strictPort
pnpm -C apps/react-playground dev --host 127.0.0.1 --port 5174 --strictPort
```

在装有 Python、Playwright 和 Pillow 的环境中运行 `python .scratch/simplified-data-binding/validation/check.py`。可用环境变量 `CHROME` 指定浏览器路径。脚本访问两个 `shell-acceptance.html`，通过公开的验收页接口准备场景、选中组件和切换模式。设备选择、编辑、画布操作、导出和文件导入由浏览器执行。传入 `react-narrow` 等参数可单独回放一组。完整运行会重写六组截图和 [results.json](results.json)。

## 证据

截图文件名由框架、布局和下表后缀组成。表中链接各取一组。原始记录包含测点相对坐标、管道动画偏移、两次不同的实时读数与页面异常列表。

| 检查 | 结果 | 示例 |
| --- | --- | --- |
| 零数据源 | 「去配置数据源」打开配置面板 | [setup](vue-light-setup.png) |
| 单数据源与复选框 | 无需选择来源，搜索 Pump 1，依次勾选温度、压力和运行状态。三个纵坐标为 −20、−42、−64 | [hover](react-dark-hover.png) |
| 画布编辑 | 悬停显示抓手，拖动后能删除并撤销，位置恢复 | [inspector](vue-narrow-inspector.png) |
| 测点视图 | 关闭名称、展开更多格式与位置，返回组件 | [inspector](react-light-inspector.png) |
| 换绑与解绑 | 换到 Chiller 1 保留测点并标记缺项，确认解绑后一次撤销恢复设备与测点 | [missing](vue-dark-missing.png) |
| 管道与实时展示 | 分别重新选择运行状态和温度。正向 42、反向 17。验证动画位移、两次成功请求和读数变化 | [pipe](react-narrow-pipe.png) · [display](vue-light-display.png) |
| PNG | 对比选中与取消选择后的 1280 × 720 导出。五组逐像素相同，React 窄屏最大 RGB 通道差为 1 级。检查图像未见角标或虚线框 | [export](react-narrow-export.png) |
| 旧文档 | 用文件选择器导入含旧设备信息、规则和管道字符串的 v3/v4 文件。导入成功，旧字段移除，v3 孤立测点被清空，v4 有效绑定与测点保留 | [v3](vue-narrow-v3.png) · [v4](react-dark-v4.png) |

## 独立发布包

通过 `RELEASE_BROWSER_DIR` 指定新目录后运行 `pnpm test:release`，安装六个 0.3.0 tarball 并构建两个独立宿主。随后运行 `pnpm test:packaged-browser --consumers <目录> --chrome <浏览器路径> --output <输出目录> --suites packaged`。两端均通过导入、拖放物料、编辑属性、历史、图层、连接测试、换绑、实时值与宿主补值、PNG 和三种纯画布模式。见 [打包验收结果](packaged.json)。
