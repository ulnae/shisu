/**
 * 数据层清理：去除 works[].notes 中的 chinese-poetry 数据来源标注。
 * 保留 source 元数据字段（供溯源，不渲染到页面）。
 * 若清洗后 notes 为空，保留空串——由后续补充脚本填充真实注释/赏析。
 * 运行：node scripts/strip-source-notes.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, '../docs/.vitepress/data/dynasties')
const files = ['xianqin', 'hanwei', 'tang', 'song', 'yuan', 'ming', 'qing', 'jindai']

/** 去除来源标注短语，同时清理因此产生的多余标点 */
function stripSource(s = '') {
  return String(s)
    .replace(/据\s*chinese-poetry[^。；]*?收录(（[^）]*）)?/gi, '')
    .replace(/[，,]\s*(?=[。；])/g, '')
    .replace(/^[，,]\s*/, '')
    .trim()
}

for (const name of files) {
  const file = path.join(dataDir, name + '.mjs')
  const src = fs.readFileSync(file, 'utf8')
  const header = src.slice(0, src.indexOf('export default'))
  const data = (await import('file://' + file + '?t=' + Date.now())).default

  let changed = 0
  for (const p of data.poets) {
    for (const w of p.works) {
      const before = w.notes || ''
      if (/chinese-poetry/i.test(before)) {
        w.notes = stripSource(before)
        changed++
      }
    }
  }

  fs.writeFileSync(file, header + 'export default ' + JSON.stringify(data, null, 2) + '\n', 'utf8')
  console.log(`${name}.mjs：清洗 ${changed} 条来源标注`)
}
