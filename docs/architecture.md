# 日记苯的架构与数据

## 从一次访问读懂项目

Astro 在构建时从 Markdown 生成公开页面。浏览器负责日期、书签、翻页和私人日记。访问者打开同一个网址时，看到相同的公开文章，各自浏览器中的私人日记可以不同。

| 路径 | 入口（相对 src/pages） | 页面内容 |
| --- | --- | --- |
| / | index.astro | 前五篇文章、作者照片，第 1 页 |
| /archive/ | archive.astro | 全部文章倒序，第 2 页 |
| /posts/[id]/ | posts/[id].astro | 按发布时间从旧到新编号，从第 3 页开始 |
| /notes/?page=… | notes.astro | 文章之后按本地页签顺序编号，找不到 ID 时显示提示 |

页码用于阅读定位。文章数量变化会改变日记的显示页码，存储关联始终使用 ID。

## 代码边界

以下路径相对 `src/`，跨目录引用可用 `@/`。

- `layouts/BaseLayout.astro` 组装页头、日期、页签、正文与页码。首页照片通过 `before-notebook` 插槽放到纸面外，照片工具通过 `page-tools` 进入页脚。
- `features/articles/` 负责读取文章、排序、列表和文章样式。首页和归档共享列表。文章字段在 `content.config.ts` 声明，正文位于 `content/posts/`。
- `features/bookmarks/` 负责书签、当前页标记与新建页签对话框。它和日记页共用 `services/localPages.ts` 读取页签、生成地址。
- `features/diary/` 管理私人日记。每次只挂载一个 DiaryPaper，配一个 DiaryTools。两者通过当前文档中的纸面、页码和工具栏元素协作。多实例场景需先收窄选择器和全局事件的作用范围。
- `components/` 存放日期、作者照片和返回首页等独立组件。`styles/` 存放公共布局、设计变量与翻页动画。模块 CSS 按入口加载，普通 CSS 选择器仍对整页生效。

## 日记如何落笔

1. DiaryPaper 读取地址里的 page，在页签列表中找到记录，再调用 editor.ts 的 openDiary。
2. drawing.ts 区分点击与划线。editor.ts 管理输入法、草稿、落笔以及纸面高度。paper.ts 提供坐标换算、照片边界计算和数据类型。
3. 落笔或结束划线时，paperRepository.ts 重新读取本页，应用改动，同步写回。其他同源窗口通过 storage 事件刷新。多个窗口同时写入仍可能互相覆盖。
4. photos.ts 负责拖入、解码、移动和变换。photoRepository.ts 先写原图，纸面随后记录照片 ID 和位置。两次写入跨存储，无法保证原子性。移动照片只更新纸面。

## 本地数据契约

| 位置 | 内容 |
| --- | --- |
| localStorage 的 `c6h6.log:notebook-pages` | 有序数组，每项含 id、title、body。body 保留旧表单的正文 |
| localStorage 的 `c6h6.log:paper:<id>` | writing 为文字段落数组，记录 row、x、text。marks 为多条轨迹，每条由 x、y 点组成。photos 记录 id、中心 x/y、width、高宽比 ratio、旋转角度 angle |
| IndexedDB 的 `c6h6.log:photos` | 数据库版本 1，photos 对象仓库以照片 ID 为键，值为图片 Blob |

没有独立纸面记录时，把旧 body 作为首行墨迹。首次成功写入后优先读取纸面。不要在渲染时重复合并旧正文。

这些数据没有跨设备副本，清除站点数据会丢失。修改键名、坐标或结构时，先写明旧数据如何读取、迁移失败如何保留原件。未来接入网络存储需单独设计异步保存、重试和冲突处理，当前离页保存依赖同步写入。

## 计划中的演进

[日记回放与持久化草案](replay-and-storage.md) 描述统一元素、页面快照、操作日志和素材之间的关系。当前仍按上方本地数据契约读写。实现后在本节补充实际存储入口、版本和迁移策略。
