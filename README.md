# 日记苯 · C6H6.log

用 Astro、TypeScript、Markdown 和原生 CSS 写的静态个人博客。

## 项目手册

- [产品方向和阶段目标](docs/roadmap.md) 跟踪五个开发阶段、功能清单和待决定的问题。
- [架构与数据](docs/architecture.md) 说明页面入口、模块边界和存储格式。
- [日记回放与持久化草案](docs/replay-and-storage.md) 说明未来的元素模型、操作记录、备份与同步。
- [视觉与交互](docs/design.md) 记录用色、纸张、书签、书写约定和[动效入口](docs/design.md#动效放在哪里)。
- [设计决策记录](docs/decisions.md) 保存重要选择的背景与代价。
- [开发与文档维护规范](AGENTS.md) 说明代码放在哪里、改动后更新哪份文档。

## 新对话接续开发

在本仓库中打开新对话，直接描述本次任务，或显式使用 [项目 Skill](.agents/skills/c6h6-dev/SKILL.md)。例如「$c6h6-dev 给页签增加重命名，保留原有日记内容」。当前进度以工作区和路线图为准。

## 本地开发

要求 Node.js 22.12 或更高版本。

```sh
npm ci
npm run dev
```

访问终端显示的本地地址。已有日记时请沿用相同的协议、主机名和端口，例如 `http://localhost:4321`。端口改变会使用独立的浏览器存储。静态发布时运行 `npm run build`，产物在 `dist/`。

## 从哪里开始读

- `src/pages/index.astro` 展示最近五篇文章。
- `src/pages/archive.astro` 按日期倒序列出全部文章。
- `src/features/articles/PostList.astro` 负责文章的双列布局。
- `src/pages/posts/[id].astro` 从文章数据生成详情页。
- `src/content.config.ts` 定义文章的必填字段。
- `src/styles/global.css` 放字体和公共布局，颜色及翻页时长集中在 `src/styles/variables.css`。

## 添加文章

复制 `src/content/posts/first-entry.md`，换一个英文文件名，再编辑标题、摘要、发布日期、分类和正文。文件名用于生成文章地址。

页面使用浅暖黄底色、细横线和对齐的文章列。悠哉字体以 WOFF2 子集随站点提供。首页文章标题的手绘下划线用 Rough Notation，文章详情页的「返回首页」使用 Sketchbook UI。

## 新增页签

点击书签区的「＋」可以创建一页日记。自定义页共用 `src/pages/notes.astro`，页签名称和正文保存在当前浏览器的本地存储里。公开文章仍通过 Markdown 发布。

在横线上单击开始写字。输入时可以修改，回车落笔并换行，点到别处也会落笔。落笔后文字会保留，按住鼠标左键拖过文字可以划掉。已有日记的正文也会按落笔后的方式显示。

把本地图片拖到纸上，或用粘贴、页脚的图片按钮添加。拖动照片移动，拖右上角旋转，拖右下角缩放。选中照片后还可用方向键微调、加减键缩放、R 键旋转。照片原件保存在当前站点的 IndexedDB，文字、划痕和照片位置保存在 localStorage。清除站点数据会清除这些日记。
