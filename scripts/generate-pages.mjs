/**
 * 根据 docs/.vitepress/data 中的结构化语料生成 Markdown 页面。
 * 运行：node scripts/generate-pages.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dynasties, stats } from '../docs/.vitepress/data/corpus.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const poetryRoot = path.join(root, 'docs', 'poetry')

function write(rel, content) {
  const abs = path.join(root, rel)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, content, 'utf8')
}

function esc(s = '') {
  // 避免正文中的方括号被误解析为 Markdown 链接
  return String(s).replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

function cleanNotes(s = '') {
  // 移除注释中的数据来源标注（如"据 chinese-poetry 数据集《全唐诗》收录（繁体原貌）"），
  // 保留其余注释内容；数据层 source 字段仍留作溯源，仅页面不展示。
  return String(s)
    .replace(/据\s*chinese-poetry[^。；]*?收录(（[^）]*）)?/gi, '')
    .replace(/[，,]\s*(?=[。；])/g, '')
    .replace(/^[，,]\s*/, '')
    .trim()
}

// ---------- 诗歌总览 ----------
write(
  'docs/poetry/index.md',
  `# 历代诗词曲总览

::: tip 阅读指引
顶部导航按**朝代**划分，将鼠标悬浮在朝代上即可展开该朝代的全部诗人。点击诗人进入其内容页，左侧侧边栏第一项为「诗人简介」，其后依次列出该诗人的全部作品。
:::

## 朝代索引

| 朝代 | 年代 | 主题 | 诗人数量 |
| --- | --- | --- | --- |
${dynasties
  .map(
    (d) =>
      `| [${d.name}](/poetry/${d.id}/) | ${d.years} | ${d.slogan} | ${d.poets.length} 位 |`
  )
  .join('\n')}

## 数据规模

本站当前收录 **${stats.dynastyCount}** 个朝代、**${stats.poetCount}** 位诗人、**${stats.workCount}** 篇作品。
`
)

// ---------- 朝代首页 ----------
for (const d of dynasties) {
  const poetRows = d.poets
    .map(
      (p) =>
        `| [${p.name}](/poetry/${d.id}/${p.id}/) | ${p.title} | ${p.years} | ${p.works.length} 篇 |`
    )
    .join('\n')

  write(
    `docs/poetry/${d.id}/index.md`,
    `# ${d.name}

> ${d.slogan}

${d.intro}

## 本朝诗人

| 诗人 | 称号 | 生卒 | 收录作品 |
| --- | --- | --- | --- |
${poetRows}

## 选读

${d.poets
  .slice(0, 3)
  .map((p) => {
    const w = p.works[0]
    if (!w) return ''
    return `- **[${w.title}](/poetry/${d.id}/${p.id}/${w.id})** —— ${p.name}：${esc(w.text[0] || '')}`
  })
  .filter(Boolean)
  .join('\n')}
`
  )
}

// ---------- 诗人内容页 / 生平页 / 作品页 ----------
for (const d of dynasties) {
  for (const p of d.poets) {
    const base = `poetry/${d.id}/${p.id}`

    // 诗人内容页（入口）
    write(
      `docs/${base}/index.md`,
      `# ${p.name}

| 字号 | 生卒 | 称号 |
| --- | --- | --- |
| ${p.zi || '—'}${p.hao && p.hao !== p.zi ? ' · ' + p.hao : ''} | ${p.years} | ${p.title} |

> **标签**：${p.tags.join(' · ')}

${p.bio[0]}

::: info 了解更多
左侧侧边栏第一项 **「诗人简介」** 为详细生平介绍，其后为本站收录的全部作品。
:::
`
    )

    // 诗人生平页
    write(
      `docs/${base}/biography.md`,
      `# ${p.name} · 生平简介

> ${p.title} ｜ ${p.years} ｜ ${p.tags.join(' · ')}

${p.bio.map((para) => esc(para)).join('\n\n')}

---

[← 返回 ${p.name} 主页](./index.md)
`
    )

    // 作品详情页
    for (const w of p.works) {
      // 原文逐行渲染：非空行加行尾两空格形成 Markdown 硬换行（<br>），
      // 空行（text 中的 ''）保留为独立 '>' 以产生段落分隔。
      // 仅在紧邻下一行非空时追加硬换行，避免段尾多出空行。
      const lines = w.text
        .map((line, i, arr) => {
          if (!line) return '>'
          const nextIsLine = Boolean(arr[i + 1])
          return `> ${esc(line)}${nextIsLine ? '  ' : ''}`
        })
        .join('\n')
      const notes = cleanNotes(w.notes)
      write(
        `docs/${base}/${w.id}.md`,
        `# ${w.title}

> **作者**：[${p.name}](./index.md) ｜ **朝代**：[${d.name}](/poetry/${d.id}/) ｜ **体裁**：${w.genre}

## 原文

${lines}
${notes ? `\n## 注释\n\n${esc(notes)}\n` : ''}${w.appreciation ? `\n## 赏析\n\n${esc(w.appreciation)}\n` : ''}
---

[← 返回 ${p.name} 主页](./index.md) ｜ [诗人简介](./biography.md)
`
      )
    }
  }
}

console.log(
  `生成完成：${stats.dynastyCount} 个朝代、${stats.poetCount} 位诗人、${stats.workCount} 篇作品页面。`
)
