# 诗溯 · 历代诗词曲

> 溯诗之源，览千年文脉。按朝代与作者系统整理的历代诗词曲在线阅读站。

**在线访问**：<https://ulnae.github.io/shisu/>

目前收录 **9 个朝代、255 位诗人、973 篇诗词曲作品**，涵盖先秦诗经、楚辞，汉魏六朝古诗，唐宋诗词文，金元曲，明清及近现代诗词。每篇作品均附注释与赏析，诗人设有专辑页与生平简介。

## 功能特性

- **朝代导航**：顶部导航按朝代分组，悬浮展开该朝代全部诗人
- **诗人专辑**：每位诗人独立专辑页（简介 + 全部作品）与专属侧边栏
- **全文搜索**：基于 FlexSearch 的本地搜索，支持标题与正文检索
- **评论互动**：基于 giscus（GitHub Discussions）的评论区，仅诗词页显示
- **明暗主题**：自动跟随系统偏好，logo 与评论组件同步切换配色
- **简体中文**：作品正文与标题均为简体（来源古诗文网等权威简体版本）

## 技术栈

| 组件 | 说明 |
|---|---|
| [VitePress](https://vitepress.dev) 1.6.4 | 静态站点框架，数据驱动页面生成 |
| [@giscus/vue](https://github.com/giscus/giscus-component) | 评论组件，评论数据存于 GitHub Discussions |
| GitHub Pages | 部署托管，GitHub Actions 自动构建发布 |

## 快速开始

```bash
npm install
npm run dev        # 本地开发，http://localhost:5173
```

### 构建

```bash
# 本机构建（Windows 下建议在 PowerShell 中执行，避免盘符大小写问题）
npm run build -- --outDir .vitepress/dist_local
```

> 注意：部署到 GitHub Pages 项目站点时需设置 `BASE_PATH=/shisu/` 环境变量（本地开发可不设置）。

### 数据维护

诗词数据以「每朝代一个 `.mjs` 文件」的形式存放在 `docs/.vitepress/data/dynasties/`，由 `corpus.mjs` 聚合。修改数据后需重新生成页面：

```bash
npm run gen:data   # 根据数据文件生成诗人专辑、作品等 Markdown 页面
npm run build      # 重新构建
```

新增作品的脚本管线见 `scripts/`（抓取规格 spec → 抓取 fetch → 写回 writeback → 补注析 patch-notes）。

## 项目结构

```
├── docs/
│   ├── .env                  # giscus 评论配置（VITE_GISCUS_* 环境变量）
│   ├── .vitepress/
│   │   ├── config.mts        # 站点配置（导航、侧边栏、主题扩展）
│   │   ├── data/             # 诗词数据（dynasties/ 各朝代数据 + corpus 聚合）
│   │   └── theme/            # 自定义主题（默认主题扩展 + giscus 评论组件）
│   ├── public/               # 静态资源（logo、favicon）
│   ├── poetry/               # 诗词页面（由 scripts/generate-pages.mjs 产出）
│   ├── index.md              # 首页
│   └── about.md              # 关于页
├── scripts/                  # 数据抓取/写回/页面生成等维护脚本
├── giscus.json               # giscus 来源白名单（限制仅本站可加载评论区）
└── package.json
```

## 评论系统配置

评论基于 [giscus](https://giscus.app/zh-CN)，评论数据存储于 [GitHub Discussions](https://github.com/ulnae/shisu/discussions)。站点侧配置在 `docs/.env`（`VITE_GISCUS_*` 前缀，构建时内联），仓库侧要求：

1. 仓库为公开并已开启 Discussions 功能
2. 已安装 [giscus App](https://github.com/apps/giscus) 并授权本仓库
3. 根目录 `giscus.json` 限制仅 `https://ulnae.github.io` 与本地开发端口可加载评论区

评论按页面路径（pathname）映射到 General 分类下的讨论，访客可匿名评论或通过 GitHub 授权后评论。

## 致谢

- 作品文本与注释赏析来源：[古诗文网](https://www.gushiwen.cn/) 等公开资料
- [VitePress](https://github.com/vuejs/vitepress) · [giscus](https://github.com/giscus/giscus)
