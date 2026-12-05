/**
 * 曹操诗集数据集合并脚本
 * 数据源：GitHub chinese-poetry/chinese-poetry《曹操诗集》caocao.json（26 首，简体）
 * 合并策略：按标题核心名与手工数据去重——
 *   - 《短歌行 其一》与手工《短歌行》重复，跳过；《短歌行 其二》为独立篇目，保留
 *   - 《观沧海》《龟虽寿》与手工版重复，跳过（手工版附精写注释赏析）
 *   - 其余全部迁入，注释为客观出处说明，赏析留空
 * 输出：合并后的 docs/.vitepress/data/dynasties/hanwei.mjs 单文件
 */
import fs from 'node:fs'
import hanweiRaw from '../docs/.vitepress/data/dynasties/hanwei.mjs'

const data = JSON.parse(fs.readFileSync('raw-data/caocao.json', 'utf8'))

/** 标题核心名：去掉「 其N」序号后缀，便于比对 */
const core = (t) => t.replace(/\s+其[一二三四五六七八九十]+$/, '').trim()

/** 手工数据中曹操已有作品的标题集合（核心名） */
const cao = hanweiRaw.poets.find((p) => p.id === 'cao-cao')
const existing = new Set(cao.works.map((w) => core(w.title)))

const SOURCE = '据 chinese-poetry 公开数据集《曹操诗集》收录'

let kept = 0
let skipped = []
for (const item of data) {
  const m = item.title.match(/^(.*)\s+其([一二三四五六七八九十]+)$/)
  const coreName = core(item.title)
  if (existing.has(coreName)) {
    // 核心名重复：其一（即手工已收的那首）跳过；带序号且非「其一」的独立篇目保留
    if (m && m[2] !== '一') {
      cao.works.push({
        id: `cc-${String(kept + 1).padStart(3, '0')}`,
        title: `${coreName} · 其${m[2]}`,
        genre: '乐府诗',
        text: item.paragraphs.map((l) => String(l).trim()).filter(Boolean),
        notes: SOURCE,
        appreciation: '',
        source: 'chinese-poetry 数据集（简体）'
      })
      kept++
    } else {
      skipped.push(item.title)
    }
  } else {
    cao.works.push({
      id: `cc-${String(kept + 1).padStart(3, '0')}`,
      title: item.title,
      genre: '乐府诗',
      text: item.paragraphs.map((l) => String(l).trim()).filter(Boolean),
      notes: SOURCE,
      appreciation: '',
      source: 'chinese-poetry 数据集（简体）'
    })
    kept++
  }
}
console.log('迁入', kept, '篇，跳过重复:', skipped.join('、'))

fs.writeFileSync(
  'docs/.vitepress/data/dynasties/hanwei.mjs',
  '/**\n * 汉魏六朝数据（单文件，手工精写条目 + 曹操数据集迁移条目）\n * 迁移脚本：scripts/import-hanwei.mjs\n */\nexport default ' +
    JSON.stringify(hanweiRaw, null, 2) +
    '\n'
)
console.log('hanwei.mjs 已更新为合并后的单文件')
