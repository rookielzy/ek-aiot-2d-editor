# Agent 会话引用宿主文档身份

宿主向编辑器提供稳定的 `documentRef`，服务端 Agent 会话引用它并可为同一文档保存多个独立会话；对话与执行事件不写入 `EditorDocument`，`storeId` 也不承担持久身份。事件记录观察或修改时的 document revision。这样画布 JSON 保持可移植且不随会话增长，同时会话能够跨刷新、页面实例和设备恢复。
