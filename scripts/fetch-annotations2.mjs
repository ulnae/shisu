/**
 * 二次补抓：针对首轮未匹配的篇目，用人工核对的 shiwenv id 映射精确抓取。
 * 首轮因标题变体（异名/带序/合并）未匹配，此处跳过原文首句校验，仅做内容存在性检查。
 * 运行：node scripts/fetch-annotations2.mjs [--dry]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Converter } from 'opencc-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, '../docs/.vitepress/data/dynasties')
const toS = Converter({ from: 'tw', to: 'cn' })
const dryRun = process.argv.includes('--dry')
const UA = 'Mozilla/5.0 Chrome/120 Safari/537.36'
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

// 精确映射：朝代文件 -> 诗人id -> { 作品标题关键词: shiwenv_id }
// 只处理注释+赏析都空的篇目
const MAP = {
  hanwei: {
    'cao-cao': {
      '短歌行 · 其二': '35000de73cdb',       // 短歌行（对酒当歌，首轮误配到周西伯昌版）
      '气出唱 其一': 'e137a6a18ab6',
      '气出唱 其三': '8968346a7b47',
      '秋胡行 其一': 'b7f4f247934e',
      '秋胡行 其二': '0e3e23acaeaa',
      '善哉行 其一': '8b713aec65b0',
      '善哉行 其二': 'ea4f6d29192d',
      '善哉行 其三': '991e44600a7a',
      '步出夏门行 土不同': 'fdfecff85505',
      '谣俗词': '98546a8aaada',
      '董逃歌词': 'ee184dcd2a93'
    }
  },
  tang: {
    'li-bai': { '客中行': '22e73d066e9d' },
    'du-fu': { '月夜': '1e8a3b873f28' },
    'wang-wei': {
      '觀獵': 'f4f3de69130c',
      '渭川田家': '8813f91342c8',
      '雜詩三首 · 其二': '8d889937d1fe'
    },
    'bai-ju-yi': {
      '憶江南 · 其一': 'dca0ef1f12bf',
      '憶江南 · 其二': '6ad0636b01a9'
    },
    'li-shang-yin': {
      '無題二首 · 其一': '05c6c4ccf634',
      '馬嵬二首 · 其二': 'ea065b4a6fca'
    },
    'he-zhi-zhang': { '回鄉偶書二首 · 其二': '72b8fb811e53' },
    'zhang-ruo-xu': { '春江花月夜': '3aed26d1fa99' },
    'wang-chang-ling': { '從軍行七首 · 其五': '81d49189e82d' },
    'meng-hao-ran': { '望洞庭湖贈張丞相': 'ae20659aff8c' },
    'gao-shi': { '燕歌行': '4c7868ec4409' },
    'cen-shen': { '走馬川行奉送出師西征': 'ad4d98d510ea' },
    'wei-ying-wu': {
      '秋夜寄丘二十二員外': '0f23fdb7b5f9',
      '淮上喜會梁川故人': '43e1c0daacca'
    },
    'han-yu': { '左遷至藍關示姪孫湘': '076cedfce20c' }
  },
  song: {
    'su-shi': { '临江仙 · 夜饮东坡醒复醉': '334152b6ba49' },
    'li-qing-zhao': {
      '渔家傲 · 天接云涛连晓雾': 'f547ff97e13f',
      '点绛唇 · 寂寞深闺': 'c2e1b3f8f8c5'
    },
    'xin-qi-ji': { '摸鱼儿 · 更能消几番风雨': '1443f4f57a9d' },
    'lu-you': {
      '秋夜將曉出籬門迎涼有感二首 · 其二': 'dbabcfab1a1b',
      '十一月四日風雨大作二首 · 其二': 'beab5faf1894',
      '沈園二首 · 其一': 'c69e5720e858',
      '關山月': '12cc76ba7474'
    },
    'ou-yang-xiu': {
      '踏莎行 · 候馆梅残': 'a6ac390bd248'
      // '生查子 · 元夕' 映射的 id 抓到的是另一首（弹筝），改用 WebSearch 手工补
    },
    'yan-shu': { '玉楼春 · 绿杨芳草长亭路': '2a96e54dae55' },
    'qin-guan': {
      '踏莎行 · 郴州旅舍': 'e4e857b69f7b',
      '满庭芳 · 山抹微云': '73fd047069e5'   // 晓色云开疑非，待核对
    },
    'yang-wan-li': { '宿新市徐公店二首 · 其一': 'b7dff09ee894' },
    'fan-cheng-da': {
      '四時田園雜興六十首 · 春日 其一': '9d5e3f5ee21f',   // 其三十一 昼出耘田
      '四時田園雜興六十首 · 夏日 其七': '35de5b7dbca7',
      '州橋': '0795b7d63e8d'
    },
    'jiang-kui': {
      '扬州慢 · 淮左名都': 'a8062138a414',
      '暗香 · 旧时月色': '167bcafbfe95',
      '疏影 · 苔枝缀玉': 'cd33ded081be'
    },
    'wen-tian-xiang': { '正氣歌': '8cd2e7482da9' }
  }
}

function htmlToLines(s) {
  return s.replace(/<br\s*\/?>/g, '\n').replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .split('\n').map((l) => l.trim().replace(/^　+/, '')).filter(Boolean)
}

function extractContent(html) {
  const out = { notes: '', appreciation: '' }
  const fStart = html.search(/id="fanyiquan\d+"/)
  if (fStart >= 0) {
    const m = html.slice(fStart, fStart + 30000).match(/<strong>注释<\/strong><br \/>([\s\S]*?)<\/p>/)
    if (m) out.notes = htmlToLines(m[1]).join('\n')
  }
  const sStart = html.search(/id="shangxiquan\d+"/)
  if (sStart >= 0) {
    const chunk = html.slice(sStart, sStart + 40000)
    const parts = []
    for (const b of chunk.split(/<div class="contyishang[^"]*">/).slice(1)) {
      const h = b.match(/<h2><span[^>]*>([^<]+)<\/span><\/h2>/)
      const title = h ? h[1].trim() : ''
      if (!/赏析|简析|鉴赏/.test(title)) continue
      const ps = [...b.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => htmlToLines(m[1]).join('\n'))
        .filter((t) => t && !/收起|展开阅读全文/.test(t))
      if (ps.length) parts.push(ps.join('\n'))
    }
    out.appreciation = parts.slice(0, 2).join('\n\n')
  }
  return out
}

async function fetchHtml(id) {
  // 反爬限流：失败或返回空页时重试，间隔递增
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`https://www.gushiwen.cn/shiwenv_${id}.aspx`, {
      headers: { 'User-Agent': UA, Referer: 'https://www.gushiwen.cn/' }
    })
    const html = await r.text()
    // 有效页面必有 title 且含诗文内容；空页约 100 字节
    if (r.ok && html.length > 2000 && /<title>[^<]+/.test(html)) return html
    await delay(1200 * (attempt + 1))
  }
  throw new Error('空页/限流')
}

const stats = { ok: 0, noContent: 0, err: 0 }
const log = []

for (const [dyn, poets] of Object.entries(MAP)) {
  const file = path.join(dataDir, dyn + '.mjs')
  const src = fs.readFileSync(file, 'utf8')
  const header = src.slice(0, src.indexOf('export default'))
  const data = (await import('file://' + file + '?t=' + Date.now())).default
  let changed = false

  for (const [poetId, works] of Object.entries(poets)) {
    const poet = data.poets.find((p) => p.id === poetId)
    if (!poet) { log.push(`✗ ${dyn}/${poetId} 诗人不存在`); continue }
    for (const [titleKey, id] of Object.entries(works)) {
      const w = poet.works.find((x) => x.title === titleKey)
      if (!w) { log.push(`✗ ${dyn}/${poetId}/《${titleKey}》作品不存在`); continue }
      // 只处理都空的
      if ((w.notes || '').trim() || (w.appreciation || '').trim()) {
        log.push(`- ${dyn}/${poet.name}/《${titleKey}》已有内容，跳过`)
        continue
      }
      let html
      try { html = await fetchHtml(id) }
      catch (e) { stats.err++; log.push(`✗ ${poet.name}/《${titleKey}》抓取失败 ${e.message}`); await delay(200); continue }
      const c = extractContent(html)
      if (!c.notes && !c.appreciation) { stats.noContent++; log.push(`✗ ${poet.name}/《${titleKey}》无内容`); await delay(200); continue }
      if (dryRun) {
        log.push(`✓[dry] ${poet.name}/《${titleKey}》注${c.notes.length} 赏${c.appreciation.length} | 赏首: ${c.appreciation.slice(0, 40)}`)
      } else {
        if (c.notes) w.notes = c.notes
        if (c.appreciation) w.appreciation = c.appreciation
        changed = true
        log.push(`✓ ${poet.name}/《${titleKey}》注${c.notes.length} 赏${c.appreciation.length}`)
      }
      await delay(150)
    }
  }
  if (!dryRun && changed) {
    fs.writeFileSync(file, header + 'export default ' + JSON.stringify(data, null, 2) + '\n', 'utf8')
    console.log(`[${dyn}] 已写回`)
  }
}

console.log('=== 统计 ===', JSON.stringify(stats))
console.log(log.join('\n'))
