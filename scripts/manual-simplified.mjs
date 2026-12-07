/**
 * 手工映射篇目抓取：用已确认的 shiwenv id 抓简体全文，对齐本地行结构后并入 candidates.json。
 * 组诗连排条目（忆江南词三首 / 春日田园杂兴）按句号分句后提取与本地行数对应的小节。
 * 逐行校验：网页行与本地行去标点后比对，防错配。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Converter } from 'opencc-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, '../docs/.vitepress/data/dynasties')
const tmpDir = path.resolve(__dirname, '../.tmp_fetch')
const toSimplified = Converter({ from: 'tw', to: 'cn' })
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

const norm = (s) => toSimplified(String(s || '')).replace(/[，。、！？；：,.!?;:'"'「」《》（）()\s　]/g, '')

async function fetchHtml(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return r.text()
}

function parseDetail(html, id) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)
  const title = h1 ? h1[1].replace(/<[^>]+>/g, '').trim() : ''
  const i = html.indexOf(`contson${id}`)
  if (i < 0) return { title, lines: [] }
  const after = html.slice(html.indexOf('>', i) + 1)
  const close = after.indexOf('</div>')
  let t = after.slice(0, close)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    // 去掉「(xx 一作：yy)」校勘注
    .replace(/[(（][^)）]*一作[^)）]*[)）]/g, '')
  return { title, lines: t.split('\n').map((x) => x.trim()).filter(Boolean) }
}

// 将文本切分为句子序列（保留句末标点）
function splitSentences(text) {
  return text
    .replace(/([。？！])/g, '$1\n')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
}

// 通用对齐（字符流子集提取）：
// 网页正文按句末标点切分成句序列，从本地首句起点开始累计句子，
// 当累计字符流与本地全文一致（去标点后，容忍 ≤4 字版本差异）即采纳，
// newText = 网页对应句子（一句一行），内容全部取自网页简体全文。
function alignText(webText, oldText) {
  const webSentences = splitSentences(webText)
  const localNorm = norm(oldText.join(''))
  const probe8 = norm(oldText[0]).slice(0, 8)
  const idx = webSentences.findIndex((l) => norm(l).slice(0, Math.max(4, probe8.length)) === probe8.slice(0, Math.max(4, probe8.length)))
  if (idx < 0) return { err: `句序列中找不到首句(${probe8})` }
  const diffs = []
  for (let n = 1; n <= webSentences.length - idx; n++) {
    const seg = webSentences.slice(idx, idx + n)
    const a = norm(seg.join('')), b = localNorm
    if (Math.abs(a.length - b.length) > 4) continue
    let diff = 99
    if (a === b) diff = 0
    else if (a.length === b.length) diff = [...a].filter((c, j) => c !== b[j]).length
    else {
      // 长度差1-4：按最长公共子序列近似，直接逐字符对齐较短者
      const [s, t] = a.length < b.length ? [a, b] : [b, a]
      let mism = 0, j = 0
      for (const c of s) { while (j < t.length && t[j] !== c) { j++; mism++ } j++ }
      diff = mism
    }
    if (diff <= 4) {
      // 收集差异明细
      if (a !== b) diffs.push({ local: b.slice(0, 20), web: a.slice(0, 20) })
      return { newText: seg, diffs }
    }
  }
  return { err: `累计比对未匹配(本地${localNorm.length}字)` }
}

const manualMap = JSON.parse(fs.readFileSync(path.join(tmpDir, 'manual-map.json'), 'utf8'))
const files = ['xianqin', 'hanwei', 'tang', 'song', 'yuan', 'ming', 'qing', 'jindai']
const dataByName = {}
for (const name of files) dataByName[name] = (await import('file://' + path.join(dataDir, name + '.mjs') + '?t=' + Date.now())).default

const manualCandidates = []
const manualFailed = []

for (const [workId, id] of Object.entries(manualMap)) {
  // 定位作品
  let hit = null
  for (const name of files) {
    for (const poet of dataByName[name].poets || []) {
      const w = (poet.works || []).find((x) => x.id === workId)
      if (w) hit = { name, poet, work: w }
    }
  }
  if (!hit) { manualFailed.push({ workId, id, reason: '数据中未找到作品' }); continue }
  const { name, poet, work } = hit

  let html
  try { html = await fetchHtml(`https://www.guwendao.net/shiwenv_${id}.aspx`) }
  catch (e) { manualFailed.push({ workId, id, reason: '抓取失败 ' + e.message }); continue }
  const { title, lines } = parseDetail(html, id)
  if (!lines.length) { manualFailed.push({ workId, id, reason: '未提取到正文' }); continue }

  const oldText = work.text

  // 网页正文整体（含组诗连排），交给字符流对齐提取
  const aligned = alignText(lines.join('\n'), oldText)
  if (aligned.err) {
    manualFailed.push({ workId, id, reason: aligned.err, webTitle: title })
    await delay(150)
    continue
  }
  const newText = aligned.newText
  if (aligned.diffs.length) {
    console.log(`  ⚠ ${workId} 存在版本差异（以古诗文网简体版为准）:`)
    for (const d of aligned.diffs) console.log(`    本地[${d.local}] -> 网页[${d.web}]`)
  }

  manualCandidates.push({
    dynasty: name, poetId: poet.id, workId, shiwenv: id,
    oldTitle: work.title, newTitle: title,
    oldText, newText, source: 'manual',
  })
  console.log(`✓ ${workId}《${work.title}》->《${title}》(${newText.length} 行)`)
  await delay(150)
}

console.log('\nmanual 成功:', manualCandidates.length, '失败:', manualFailed.length)
if (manualFailed.length) console.log(JSON.stringify(manualFailed, null, 2))

// 并入 candidates.json
const cf = path.join(tmpDir, 'candidates.json')
const existing = JSON.parse(fs.readFileSync(cf, 'utf8'))
const existIds = new Set(existing.map((c) => c.workId))
let added = 0
for (const c of manualCandidates) {
  if (!existIds.has(c.workId)) { existing.push(c); added++ }
  else {
    const i = existing.findIndex((x) => x.workId === c.workId)
    existing[i] = c
  }
}
fs.writeFileSync(cf, JSON.stringify(existing, null, 2))
fs.writeFileSync(path.join(tmpDir, 'manual-candidates.json'), JSON.stringify(manualCandidates, null, 2))
console.log(`candidates.json 合并完成，新增 ${added} 篇，总计 ${existing.length} 篇`)
