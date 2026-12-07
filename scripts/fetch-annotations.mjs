/**
 * 从古诗文网（gushiwen.cn）批量抓取注释与赏析，补充数据层中注释/赏析为空的作品。
 * 用法：
 *   node scripts/fetch-annotations.mjs --dry      # 只抓取匹配，不写回，打印结果预览
 *   node scripts/fetch-annotations.mjs --poet li-bai   # 只处理指定诗人（验证用）
 *   node scripts/fetch-annotations.mjs             # 全量写回
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Converter } from 'opencc-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, '../docs/.vitepress/data/dynasties')
const toSimplified = Converter({ from: 'tw', to: 'cn' })

const args = process.argv.slice(2)
const dryRun = args.includes('--dry')
const poetFilter = (() => {
  const i = args.indexOf('--poet')
  return i >= 0 ? args[i + 1] : null
})()

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

async function fetchHtml(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return r.text()
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

/** 规范化标题用于匹配：繁转简 + 去序号/标点/空格 */
function normTitle(t) {
  return toSimplified(String(t))
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[·・••]/g, '')
    .replace(/[一二三四五六七八九十百]+首/g, '')
    .replace(/其[一二三四五六七八九十百]/g, '')
    .replace(/[，。、！？；：,.!?;:'"'「」《》\s]/g, '')
}

/** 正文首句（去标点取前8字） */
function firstLine(text) {
  if (!Array.isArray(text)) return ''
  const s = (text.find((l) => l && l.trim()) || '').trim()
  return toSimplified(s).replace(/[，。、！？；：,.!?;:'"'「」\s]/g, '').slice(0, 8)
}

/** 从列表页 textarea 提取 标题→shiwenv id 映射（含分页） */
async function collectLinks(authorName) {
  const q = encodeURIComponent(toSimplified(authorName))
  const map = new Map()
  for (let page = 1; page <= 8; page++) {
    const url = `https://www.gushiwen.cn/shiwens/default.aspx?astr=${q}&page=${page}`
    let html
    try {
      html = await fetchHtml(url)
    } catch {
      break
    }
    // 从 textarea 文本末尾的 《标题》https://...shiwenv_xxx.aspx 提取
    const re = /《([^》]{1,30})》https?:\/\/[^"'<]*?shiwenv_([a-z0-9]+)\.aspx/g
    let count = 0
    for (const m of html.matchAll(re)) {
      const title = m[1].trim()
      if (!map.has(title)) { map.set(title, m[2]); count++ }
    }
    if (count === 0) break
    await delay(200)
  }
  return map
}

/** 将 HTML 片段转为按行的纯文本 */
function htmlToLines(s) {
  return s
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
}

/** 从详情页提取注释（注释区）和赏析（赏析/简析区） */
function extractContent(html) {
  const out = { notes: '', appreciation: '' }
  const clean = (x) =>
    htmlToLines(x)
      .map((l) => l.replace(/^　+/, ''))
      .filter(Boolean)
      .join('\n')

  // 译注区：<p><strong>注释</strong><br />逐条注释...</p>
  const fStart = html.search(/id="fanyiquan\d+"/)
  if (fStart >= 0) {
    const chunk = html.slice(fStart, fStart + 30000)
    const m = chunk.match(/<strong>注释<\/strong><br \/>([\s\S]*?)<\/p>/)
    if (m) out.notes = clean(m[1])
  }

  // 赏析区：每个 contyishang 块以 <h2><span>标题</span></h2> 开头，后接若干 <p>
  const sStart = html.search(/id="shangxiquan\d+"/)
  if (sStart >= 0) {
    const chunk = html.slice(sStart, sStart + 40000)
    const blocks = chunk.split(/<div class="contyishang[^"]*">/).slice(1)
    const apprParts = []
    for (const b of blocks) {
      const h = b.match(/<h2><span[^>]*>([^<]+)<\/span><\/h2>/)
      const title = h ? h[1].trim() : ''
      // 赏析优先，其次简析；跳过创作背景/展开等
      if (title !== '赏析' && title !== '简析') continue
      const ps = [...b.matchAll(/<p>([\s\S]*?)<\/p>/g)]
        .map((m) => clean(m[1]))
        .filter((t) => t && !/收起|展开阅读全文/.test(t))
      if (ps.length) apprParts.push(ps.join('\n'))
    }
    out.appreciation = apprParts.slice(0, 2).join('\n\n')
  }
  return out
}

/** 匹配：标题规范化相等，或正文首句命中 */
function matchWork(work, links) {
  const nt = normTitle(work.title)
  const fl = firstLine(work.text)
  let best = null
  for (const [title, id] of links) {
    const nct = normTitle(title)
    if (nct === nt || (nt && nct.includes(nt)) || (nct && nt.includes(nct))) {
      return id
    }
    if (fl && fl.length >= 6) {
      // 首句匹配留作备用（需抓详情，暂不在此枚举）
    }
  }
  return best
}

// ---------- 主流程 ----------
const files = ['xianqin', 'hanwei', 'tang', 'song', 'yuan', 'ming', 'qing', 'jindai']
const allData = []
for (const name of files) {
  const file = path.join(dataDir, name + '.mjs')
  const data = (await import('file://' + file + '?t=' + Date.now())).default
  allData.push({ name, file, data })
}

const poetLinksCache = new Map()
const report = { matched: 0, fetched: 0, noLink: 0, noContent: 0, skipped: 0 }
const details = []

for (const { name, file, data } of allData) {
  let fileChanged = false
  for (const poet of data.poets) {
    if (poetFilter && poet.id !== poetFilter) continue
    const emptyWorks = poet.works.filter(
      (w) => !(w.notes || '').trim() && !(w.appreciation || '').trim()
    )
    if (!emptyWorks.length) continue

    // 获取该诗人的列表页链接
    if (!poetLinksCache.has(poet.name)) {
      const links = await collectLinks(poet.name)
      poetLinksCache.set(poet.name, links)
      if (!dryRun) console.log(`[${name}] ${poet.name}：列表页匹配到 ${links.size} 首`)
    }
    const links = poetLinksCache.get(poet.name)

    for (const w of emptyWorks) {
      const id = matchWork(w, links)
      if (!id) {
        report.noLink++
        details.push(`✗ ${data.name}/${poet.name}/《${w.title}》无链接`)
        continue
      }
      report.matched++
      let html
      try {
        html = await fetchHtml(`https://www.gushiwen.cn/shiwenv_${id}.aspx`)
        report.fetched++
      } catch (e) {
        details.push(`✗ ${data.name}/${poet.name}/《${w.title}》抓取失败 ${e.message}`)
        await delay(300)
        continue
      }
      // 原文校验：用 meta description 的首句与本地正文首句比对，防止标题误匹配。
      // 取前 4 字比对（容忍异体字/版本差异，如"噫吁戏/噫吁嚱"），允许有 1 字不同。
      const metaM = html.match(/<meta name="description" content="([^"]{8,})"/)
      const clean = (s) => toSimplified(s).replace(/[，。、！？；：,.!?;:'"'「」《》\s]/g, '')
      const metaFirst = metaM ? clean(metaM[1]).slice(0, 4) : ''
      const localFirst = clean(firstLine(w.text)).slice(0, 4)
      const diff = metaFirst && localFirst
        ? [...localFirst].filter((c, i) => c !== metaFirst[i]).length
        : 0
      if (metaFirst && localFirst && diff > 1) {
        report.noLink++
        details.push(`✗ ${data.name}/${poet.name}/《${w.title}》原文不符（本地: ${localFirst} / 网页: ${metaFirst}）`)
        await delay(150)
        continue
      }
      const content = extractContent(html)
      if (!content.notes && !content.appreciation) {
        report.noContent++
        details.push(`✗ ${data.name}/${poet.name}/《${w.title}》无注释赏析`)
        await delay(200)
        continue
      }
      if (dryRun) {
        details.push(
          `✓ ${data.name}/${poet.name}/《${w.title}》→ ${id}\n` +
          `    注释(${content.notes.length}): ${content.notes.slice(0, 80)}\n` +
          `    赏析(${content.appreciation.length}): ${content.appreciation.slice(0, 80)}`
        )
      } else {
        if (content.notes) w.notes = content.notes
        if (content.appreciation) w.appreciation = content.appreciation
        fileChanged = true
        details.push(`✓ ${data.name}/${poet.name}/《${w.title}》注释${content.notes.length} 赏析${content.appreciation.length}`)
      }
      await delay(150)
    }
  }
  if (!dryRun && fileChanged) {
    const src = fs.readFileSync(file, 'utf8')
    const header = src.slice(0, src.indexOf('export default'))
    fs.writeFileSync(file, header + 'export default ' + JSON.stringify(data, null, 2) + '\n', 'utf8')
    console.log(`[${name}] 已写回`)
  }
}

console.log('\n=== 统计 ===', JSON.stringify(report))
console.log('\n=== 明细（前80条）===')
console.log(details.slice(0, 80).join('\n'))
