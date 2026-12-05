/**
 * 先秦数据统一脚本
 * 1. 数据集（诗经305篇/楚辞65篇）全文替换 23 篇节选
 * 2. 维基文库/中国孔子网全文（保持繁体原貌）替换 8 篇节选
 * 3. 找不到全文的节选直接删除
 * 4. 合并 xianqin.mjs 与 xianqin-import.mjs 为单一文件
 * 注：外部渠道全文不做繁简转换，按古籍原貌（繁体）展示。
 */
import fs from 'node:fs'
import path from 'node:path'
import xianqinRaw from '../docs/.vitepress/data/dynasties/xianqin.mjs'
import xianqinImport from '../docs/.vitepress/data/dynasties/xianqin-import.mjs'
import { extraFullTexts } from './extra-fulltexts.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')

const sj = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw-data/shijing.json'), 'utf8'))
const cc = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw-data/chuci.json'), 'utf8'))

const xianqin = structuredClone(xianqinRaw)

/** 标题规范化：去装饰前缀、括号后缀、空白 */
function coreTitle(title) {
  return String(title)
    .replace(/（[^）]*）/g, '')
    .replace(/^[^·\s]*\s*·\s*/, '')
    .replace(/\s/g, '')
    .trim()
}

/** 清理注释/赏析中与"节选"相关的表述 */
function cleanNote(text) {
  if (!text) return text
  let s = String(text)
  s = s.replace(/这里节选的是[^。]*。/g, '')
  s = s.replace(/这里是广为传诵的首章。/g, '')
  s = s.replace(/这里节选的两章，一冬一春：/g, '其中一冬一春：')
  s = s.replace(/（节选）/g, '')
  return s.trim()
}

/** 把全文字符串按换行拆成 text 数组，过滤空行 */
function toLines(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

/** 按句读分行：不切断完整句子，每行控制在 60 字以内 */
function splitBySentence(lines, maxLen = 60) {
  const out = []
  for (const line of lines) {
    if (line.length <= maxLen) {
      out.push(line)
      continue
    }
    const sentences = line.split(/(?<=[。！？])/)
    let buf = ''
    for (const sentence of sentences) {
      if (buf && (buf + sentence).length > maxLen) {
        out.push(buf.trim())
        buf = sentence
      } else {
        buf += sentence
      }
    }
    if (buf.trim()) out.push(buf.trim())
  }
  return out
}

const report = { dataset: [], extra: [], removed: [], noChange: [] }

for (const poet of xianqin.poets) {
  const kept = []
  for (const work of poet.works) {
    if (!/节选/.test(work.title)) {
      kept.push(work)
      continue
    }

    const ct = coreTitle(work.title)
    const sjMatch = sj.find((item) => coreTitle(item.title) === ct)
    const ccMatch = cc.find((item) => coreTitle(item.title) === ct)
    const extra = extraFullTexts[work.id]

    let lines = null
    let source = ''

    if (sjMatch?.content?.length) {
      lines = sjMatch.content.map((l) => String(l).trim()).filter(Boolean)
      source = `诗经数据集/${sjMatch.chapter}·${sjMatch.title}`
    } else if (ccMatch?.content?.length) {
      lines = ccMatch.content.map((l) => String(l).trim()).filter(Boolean)
      source = `楚辞数据集/${ccMatch.title}`
    } else if (extra) {
      lines = splitBySentence(toLines(extra))
      source = '维基文库/中国孔子网（繁体原文）'
    }

    if (lines?.length) {
      work.text = lines
      work.title = work.title.replace(/（节选）/, '')
      work.notes = cleanNote(work.notes)
      work.appreciation = cleanNote(work.appreciation)
      work.source = source
      if (extra && !sjMatch && !ccMatch) report.extra.push(`${poet.name} · ${work.title} (${lines.length}行)`)
      else report.dataset.push(`${poet.name} · ${work.title} (${lines.length}行) ← ${source}`)
      kept.push(work)
    } else {
      report.removed.push(`${poet.name} · ${work.title}`)
    }
  }
  poet.works = kept
}

// 合并全量迁移数据
for (const entry of xianqinImport) {
  if (entry.merge) {
    const target = xianqin.poets.find((p) => p.id === entry.id)
    if (target) {
      target.works.push(...entry.works)
      continue
    }
  }
  const { merge, ...poet } = entry
  xianqin.poets.push(poet)
}

// 输出单一文件
const header = `/**
 * 先秦数据（统一单文件）
 * 由 scripts/consolidate-xianqin.mjs 生成：数据集全篇 + 其他渠道全文，节选已处理。
 * 字段：dynasty { id, name, years, slogan, intro, poets[] }
 *       poet { id, name, zi, hao, years, title, tags[], bio[], works[] }
 *       work { id, title, genre, text[], notes, appreciation, source? }
 * 外部渠道全文（8 篇）为繁体古籍原文，按原貌展示。
 */
`
const outPath = path.join(ROOT, 'docs/.vitepress/data/dynasties/xianqin.mjs')
fs.writeFileSync(outPath, header + 'export default ' + JSON.stringify(xianqin, null, 2) + '\n', 'utf8')

console.log('=== 数据集替换 ' + report.dataset.length + ' 篇 ===')
report.dataset.forEach((x) => console.log('  ' + x))
console.log('=== 其他渠道替换 ' + report.extra.length + ' 篇 ===')
report.extra.forEach((x) => console.log('  ' + x))
console.log('=== 无全文删除 ' + report.removed.length + ' 篇 ===')
report.removed.forEach((x) => console.log('  ' + x))
console.log('=== 合并结果 ===')
console.log('诗人', xianqin.poets.length, '作品', xianqin.poets.reduce((s, p) => s + p.works.length, 0))
