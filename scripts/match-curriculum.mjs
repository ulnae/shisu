/**
 * 人教版/大学语文篇目与项目现有数据对比 v2
 * 规则：
 *  1) 标题+作者精确匹配
 *  2) 同作者、现有标题包含篇目标题（组诗"二首·其一"情况）
 *  3) 仅标题精确匹配
 *  4) 词牌简写（如 定风波 -> 定风波·莫听穿林打叶声）：用副标题/首句在正文复核
 * 输出 .tmp_fetch/missing-works.json
 */
import opencc from 'opencc-js'
import fs from 'fs'
import { curriculum } from './curriculum-list.mjs'

const t2s = opencc.Converter({ from: 'tw', to: 'cn' })
function norm(s) {
  return t2s(String(s || ''))
    .replace(/[（(][^)）]*[)）]/g, '')
    .replace(/[，。、！？；：,.!?;:'"“”「」《》（）()\s　·]/g, '')
}

const dynasties = ['xianqin', 'hanwei', 'tang', 'song', 'yuan', 'ming', 'qing', 'jindai']

// 全部作品（含正文，供首句复核）
const all = []
for (const f of dynasties) {
  const m = (await import('../docs/.vitepress/data/dynasties/' + f + '.mjs?t=v2')).default
  for (const p of m.poets) {
    for (const w of p.works || []) {
      all.push({ file: f, poetId: p.id, poetName: t2s(p.name), workId: w.id, title: w.title, text: (w.text || []).join('') })
    }
  }
}

const matched = []
const missing = []
const checked = []

for (const c of curriculum) {
  const nt = norm(c.title)
  const na = t2s(c.author)
  let hit = all.find((x) => norm(x.title) === nt && (na === '' || x.poetName.includes(na) || na.includes(x.poetName)))
  let how = 'exact+author'
  if (!hit) { hit = all.find((x) => x.poetName === na && norm(x.title).includes(nt) && nt.length >= 2); how = 'author+include' }
  if (!hit) { hit = all.find((x) => norm(x.title) === nt); how = 'exact-title' }
  // 4) 词牌简写：副标题复核（如 定风波·莫听穿林打叶声 -> 项目《定风波》）
  if (!hit && c.title.includes('·')) {
    const sub = norm(c.title.split('·')[1] || '')
    if (sub.length >= 4) {
      hit = all.find((x) => x.poetName === na && norm(x.title) === norm(c.title.split('·')[0]) && (x.text.includes(sub) || norm(x.text).includes(sub)))
      if (hit) { how = 'subtitle-verify'; checked.push(c.title + ' -> ' + hit.title) }
    }
  }
  // 5) 集体作者（诗经/乐府/民歌/古诗十九首）：项目标题可能带 风雅颂/组诗 前缀，允许后缀匹配
  if (!hit && ['诗经', '汉乐府', '北朝民歌', '南朝民歌', '古诗十九首'].includes(c.author)) {
    hit = all.find((x) => {
      const xt = norm(x.title)
      return xt.endsWith(nt) || nt.endsWith(xt)
    })
    if (hit) how = 'collective-suffix'
  }
  if (hit) matched.push({ ...c, how, existing: hit.file + '|' + hit.poetName + '|' + hit.title })
  else missing.push(c)
}

fs.writeFileSync('.tmp_fetch/missing-works.json', JSON.stringify(missing, null, 2), 'utf8')
console.log('篇目总数', curriculum.length, '已收录', matched.length, '未收录', missing.length)
console.log('\n=== 首句/副标题复核通过的 ===')
checked.forEach((x) => console.log(' ' + x))
console.log('\n=== 未收录清单 ===')
for (const m of missing) console.log(`${m.stage} | ${m.dyn} | ${m.author} | 《${m.title}》`)
console.log('\n按学段统计:', JSON.stringify(missing.reduce((a, m) => { a[m.stage] = (a[m.stage] || 0) + 1; return a }, {})))
