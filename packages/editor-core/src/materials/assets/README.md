# `materials/assets` 设备资源

本目录保存 `createBuiltinMaterials` 引用的原始 SVG。资源分为：

- [`hvac/`](./hvac/README.md)：HVAC 设备及部分配套电气/传感器图标。
- [`meters/`](./meters/README.md)：温湿度计和电表图标。

资源文件名是 `DEFAULT_MATERIAL_ICON_URLS` 的构建契约。重命名、移动或新增资源时，必须同步
更新 `../builtin.ts` 和 `src/__tests__/builtin-materials.test.ts`。
