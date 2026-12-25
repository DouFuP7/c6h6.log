---
name: c6h6-dev
description: 用于日记苯（C6H6.log）仓库的功能开发、问题定位、交互设计和项目规划。按任务定位 Astro 文章、页签、纸面编辑、动效、回放与存储相关代码和文档。
---

# 接续日记苯开发

以仓库根目录为基准，遵循 `AGENTS.md`。本项目用 Astro 发布公开 Markdown 文章，浏览器单独保存私人日记。保留浅暖色横线纸、悠哉字体和克制的手绘反馈。

## 每次只查相关部分

先区分用户要讨论、记录方案还是实现功能。按下表选最相关的一行，读对应文件或章节，沿实际调用关系补充上下文。无需回读历史对话或整套文档。下表源码路径相对 `src/`。

| 用户关注点 | 优先查看 | 容易遗漏的约定 |
| --- | --- | --- |
| 首页、归档、文章 | pages/ 对应入口、layouts/Notebook.astro、features/articles/、content.config.ts | 首页与归档共用列表，文章数量影响日记页码 |
| 本子外观、日期、作者照片 | layouts/BaseLayout.astro、components/、features/diary/DiaryDate.astro、services/notebookDate.ts、styles/variables.css，docs/design.md「纸张与标识」 | 保留首尾粗线、日期和页码位置 |
| 新增、改名、撕下、恢复、排序页签 | features/bookmarks/、services/localPages.ts、features/diary/DiaryPaper.astro | 用 page ID 关联内容，排序只改顺序，撕下只标记 trashed，保留顺序、日期和旧 body |
| 垃圾桶清空、单页丢弃 | features/bookmarks/trash.ts、features/diary/discard.ts、services/localPages.ts | 确认后只清理桶内指定 ID，保留共用原图，purging 页可继续清理 |
| 落笔、轮盘、手绘、擦除 | features/diary/ 下的 editor.ts、ToolWheel.astro、toolSizes.ts、drawing.ts、eraser.ts、paper.ts，docs/architecture.md「日记如何落笔」 | 中文选词时不落笔。确认后原文保留，划痕独立叠加 |
| 照片、贴纸、纸面缩放 | 同目录的 photos.ts、paper.ts、diary.css | 文字、笔迹与素材共用逻辑坐标，屏幕缩放不改已存位置 |
| 页签切换、翻页、画圈 | layouts/Notebook.astro、features/bookmarks/pageNavigation.ts、features/bookmarks/Bookmarks.astro、docs/design.md「动效放在哪里」 | 首页、归档与日记共用文档。考虑中断、减少动态效果和保存时机 |
| 日记丢失、迁移、备份 | docs/architecture.md「本地数据契约」、features/diary/ 下的 paperRepository.ts、photoRepository.ts | 先区分站点来源和页签 ID，再区分纸面记录与原图。换端口会隔离数据 |
| 回放、同步、数据库 | docs/replay-and-storage.md 对应小节、docs/decisions.md 第 005 项 | 区分现有实现与草案。旧页面没有历史时间信息，不能还原原始笔速 |

## 接续与收尾

- 用户说“继续上次”且没有点名功能时，结合工作区差异和 `docs/roadmap.md` 的当前阶段、对应清单定位进度。多个候选无法区分时再询问。
- 新交互涉及持久化时，说明操作何时完成、保存哪些数据、旧页怎么读。规划中的回放与后端按本次需求决定是否涉及。
- 按根目录文档维护表同步变更。完成的功能勾选清单，提案保留待办。入口移动时同步修订上表。按宿主约定审查差异并说明未验证项。
