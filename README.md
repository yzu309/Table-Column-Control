# 列宽控制（Table Column Control）

列宽控制（Table Column Control）基于 [Table Column Resize](https://github.com/lolieatapple/obsidian-table-column-resize) 改动，是它的本地改造版。在 Obsidian 文档里拖动表格列边界调整列宽，按文件保存，重开文档仍然保持。与原版相比增加了多窗口协同、轻量模式、增删改列后按表头保留原宽度、跨文件借用列宽；数据格式与上游不互通，两者不能共用。机制与逐条差异见同目录 `表格列宽控制 开发记录.md`。

## 安装

把 `main.js`、`manifest.json`、`styles.css` 放进库内 `.obsidian/plugins/table-column-control/`，再到设置 → 第三方插件里启用 **列宽控制（Table Column Control）**。也可以从 Releases 下载对应版本的文件，同上放置。仅支持桌面端。

## 设置项

| 设置 | 默认值 | <center>说明</center> |
| :---: | :---: | :--- |
| 最小列宽 | 50 | 拖动列宽时的像素下限 |
| 启用自适应铺满 | 关闭 | 表格按窗口宽度自动铺满各列 |
| 轻量模式 | 关闭 | 用于超长文档：不再扫描源码，改为按页面里已经显示的表头识别表格；可以手动开启，文档过长时也会自动进入 |
| 轻量模式阈值 | 30（万字符） | 文档超过这个长度时自动进入轻量模式 |
| 列宽数据管理 | — | 两个按钮：清理无效数据（删除已失效文件的记录、按源码扫描校正轻量模式记录）与重置全部，都需要二次确认 |
| 调试模式 | 关闭 | 输出运行日志，供排查使用 |

## 注意与限制

- 仅在实时预览下生效，启用后表格会获得固定列宽，不再随窗口自适应伸缩。
- 依赖 Obsidian 编辑器内部的界面结构与源码解析，Obsidian 大版本升级后若列宽不生效，需确认相关接口仍然存在。
- 可用文档 frontmatter 的 `cssclasses` 做文档级控制：写 `0` 完全禁用本插件，写 `1` 启用自适应铺满，写 `2` 仅禁止拖动。这些设置作用于整篇文档，不能按单张表设置。

## 许可

上游项目 [lolieatapple/obsidian-table-column-resize](https://github.com/lolieatapple/obsidian-table-column-resize)，作者 lolieatapple，MIT 许可；本改造版沿用同一许可。
