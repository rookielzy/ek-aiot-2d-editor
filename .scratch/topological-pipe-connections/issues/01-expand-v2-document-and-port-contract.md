# 01 — 扩展 v2 文档与连接端口契约

**What to build:** 建立向后兼容的文档 v2 基础，使物料和节点实例能够表达稳定连接端口，并让所有后续模块通过同一个无画布依赖的接口取得端口世界位置与方向；现有视觉管道和 v1 文档必须保持原意。

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 文档解析接受 v1，并迁移为没有端口快照、拓扑连接集合为空的 canonical v2；所有现有视觉管道保持不变。
- [ ] v2 导入、导出和 round-trip 支持物料端口定义、实例端口快照及必需的空拓扑连接集合。
- [ ] 端口校验覆盖稳定且唯一的 ID、名称、可选描述、角色、类别、可选介质、0..1 本地坐标及非零有限向外向量，并规范化向量长度。
- [ ] 无效或重复端口定义产生可定位的文档校验错误，不能进入 HeadlessEditor。
- [ ] 一个公开纯投影接口根据节点位置、尺寸、缩放、镜像和旋转返回端口世界位置与单位方向，且不依赖 Konva、DOM 或 session 物料目录。
- [ ] v2 新字段参与 clone、freeze、document equality、reset、revision 和导出隔离语义。
- [ ] 现有 v1 codec、视觉管道、HeadlessEditor 和跨包类型导出回归测试保持通过。
