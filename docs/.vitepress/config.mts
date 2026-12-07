import { defineConfig } from 'vitepress'
import process from 'node:process'
import { dynasties, stats, poetPath, workPath } from './data/corpus.mjs'

// 顶部导航：每个朝代一个菜单项，悬浮展开该朝代全部诗人
const dynastyNav = dynasties.map((d) => ({
  text: d.name,
  items: d.poets.map((p) => ({
    text: p.name,
    link: poetPath(d.id, p.id),
    desc: p.title
  }))
}))

// 每位诗人独立侧边栏：第一项诗人简介，其后为全部作品
const poetSidebar = {}
for (const d of dynasties) {
  for (const p of d.poets) {
    poetSidebar[`/poetry/${d.id}/${p.id}/`] = [
      {
        text: `${p.name} · 专辑`,
        items: [
          { text: `${p.name}主页`, link: poetPath(d.id, p.id) },
          { text: '诗人简介', link: `/poetry/${d.id}/${p.id}/biography` }
        ]
      },
      {
        text: '作品',
        items: p.works.map((w) => ({
          text: w.title,
          link: workPath(d.id, p.id, w.id)
        }))
      }
    ]
  }
  // 朝代总览页侧边栏
  poetSidebar[`/poetry/${d.id}/`] = [
    {
      text: `${d.name} · 诗人`,
      items: d.poets.map((p) => ({
        text: p.name,
        link: poetPath(d.id, p.id)
      }))
    }
  ]
}

// GitHub Pages 项目站点路径为 /<仓库名>/，通过环境变量注入。
// 本地开发不设置 BASE_PATH，默认根路径 '/'。
// 部署时 Actions 传入 BASE_PATH=/<仓库名>/（带首尾斜杠）。
// 若使用自定义域名或 <用户名>.github.io 用户站点，将 BASE_PATH 设为 '/' 即可。
const rawBase = process.env.BASE_PATH
const base =
  rawBase && rawBase !== '/'
    ? `/${rawBase.replace(/^\/+|\/+$/g, '')}/`
    : '/'

export default defineConfig({
  // 构建缓存目录：可用 VP_CACHE_DIR 环境变量指向全新目录，
  // 避免 VitePress 启动时批量清理旧缓存触发本机安全删除钩子拦截
  cacheDir: process.env.VP_CACHE_DIR || undefined,
  base,
  title: '诗溯 · 历代诗词曲',
  description: `收录${stats.dynastyCount}个朝代、${stats.poetCount}位诗人、${stats.workCount}篇诗词曲作品，按朝代与作者系统整理。`,
  lang: 'zh-CN',
  lastUpdated: false,
  cleanUrls: true,
  head: [
    // 图标路径需带 base 前缀：部署到 GH Pages 项目站点（/shisu/）时，
    // 若写成 /favicon.svg 会错误地请求站点根目录，导致 404。
    ['link', { rel: 'icon', href: `${base}favicon-32.png`, sizes: '32x32' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#3c8772' }],
    ['meta', { name: 'keywords', content: '诗词,古诗,唐诗,宋词,元曲,诗人,文学,古典文学' }],
    // Logo 为透明底黑色图形（明月波纹），暗色模式下导航栏同为深色，需反色为白色图形；
    // favicon.svg 内置 prefers-color-scheme 媒体查询，标签页图标无需此处理
    [
      'style',
      {},
      '.dark img[src$="logo.svg"]{filter:invert(1)}'
    ]
  ],

  themeConfig: {
    logo: '/logo.svg',
    siteTitle: '诗溯',

    nav: [
      { text: '首页', link: '/' },
      ...dynastyNav,
      { text: '关于', link: '/about' }
    ],

    sidebar: {
      '/poetry/': [
        { text: '总览', link: '/poetry/' },
        {
          text: '朝代',
          items: dynasties.map((d) => ({ text: d.name, link: `/poetry/${d.id}/` }))
        }
      ],
      ...poetSidebar
    },

    outline: { level: [2, 3], label: '本页目录' },
    docFooter: { prev: '上一篇', next: '下一篇' },
    search: {
      provider: 'local',
      options: { translations: { button: { buttonText: '搜索诗词', buttonAriaLabel: '搜索' } } }
    },
    footer: {
      message: '诗溯 · 历代诗词曲',
      copyright: 'Copyright © 2026 诗溯'
    },

    // giscus 评论（基于 GitHub Discussions），由主题扩展中的 Giscus 组件读取。
    // repoId/categoryId 已通过 giscus.app API 获取。
    giscus: {
      repo: 'ulnae/shisu',
      repoId: 'R_kgDOWGiqPw',
      category: 'General',
      categoryId: 'DIC_kwDOWGiqP84DM3dV',
      mapping: 'pathname',
      lang: 'zh-CN'
    }
  }
})
