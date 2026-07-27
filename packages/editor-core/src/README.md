# `src` 源码地图

本目录是 `@ek-aiot/2d-editor-core` 的唯一源码根。`index.ts` 定义包根公开 API，
`createStage.ts` 负责装配 Konva 舞台，其余目录按领域拆分。

## 目录职责

| 目录                                  | 职责                               |
| ------------------------------------- | ---------------------------------- |
| [`commands/`](./commands/README.md)   | 权威文档的命令事务、历史和领域操作 |
| [`headless/`](./headless/README.md)   | 文档命令与瞬态会话状态的无 UI 门面 |
| [`stage/`](./stage/README.md)         | Konva 渲染、输入交互和预览生命周期 |
| [`runtime/`](./runtime/README.md)     | 绑定值协议、连接器和 HTTP 数据集   |
| [`materials/`](./materials/README.md) | 内置物料定义和 SVG 资源入口        |
| [`types/`](./types/README.md)         | 文档、交互和运行时共享类型         |
| [`utils/`](./utils/README.md)         | 无状态通用工具                     |
| [`__tests__/`](./__tests__/README.md) | 包级和跨领域契约测试               |

## 根文件

- `index.ts`：唯一包导出面；新增公共 API 时必须在这里显式导出并补充导出测试。
- `createStage.ts`：`createStage` 的总装配器，连接 `stage/createStage` 的内部子系统。

依赖方向应尽量指向 `types` 和纯工具。`commands`、`headless` 不应反向依赖 Konva；
`stage` 不应成为文档权威状态的持有者。
