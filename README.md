# 日记苯 · C6H6.log

用 Astro、TypeScript、Markdown 和原生 CSS 写的静态个人博客。

## 本地开发

要求 Node.js 22.12 或更高版本。

```sh
npm ci
npm run dev
```

访问终端显示的本地地址。静态发布时运行 `npm run build`，产物在 `dist/`。

## 从哪里开始读

- `src/pages/index.astro` 展示最近五篇文章。
- `src/pages/archive.astro` 按日期倒序列出全部文章。
- `src/components/PostList.astro` 负责文章的双列布局。
- `src/pages/posts/[id].astro` 从文章数据生成详情页。
- `src/content.config.ts` 定义文章的必填字段。
- `src/styles/global.css` 放颜色、字体和公共布局。

## 添加文章

复制 `src/content/posts/first-entry.md`，换一个英文文件名，再编辑标题、摘要、发布日期、分类和正文。文件名用于生成文章地址。

页面使用浅暖黄底色、细横线和对齐的文章列。悠哉字体以 WOFF2 子集随站点提供。首页文章标题的手绘下划线用 Rough Notation，文章详情页的「返回首页」使用 Sketchbook UI。
