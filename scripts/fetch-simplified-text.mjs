/**
 * 目标：121 篇「标题与正文均为繁体」的作品。
 * 方法：逐篇到古诗文网（gushiwen.cn，简体全文）搜索对应作品，抓取真实的简体标题与简体全文，
 *       校验首句一致后，用网页简体内容替换数据层繁体内容。绝不使用 opencc 机械转字。
 * 抓不到的篇目记录到报告，留待百度/维基人工补充，不自行转换。
 *
 * 用法：
 *   node scripts/fetch-simplified-text.mjs            # 抓取并保存候选到 .tmp_fetch/candidates.json（不写数据）
 *   node scripts/fetch-simplified-text.mjs --apply    # 用已保存的候选写回数据文件
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Converter } from 'opencc-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, '../docs/.vitepress/data/dynasties')
const tmpDir = path.resolve(__dirname, '../.tmp_fetch')
const candidatesFile = path.join(tmpDir, 'candidates.json')
const toSimplified = Converter({ from: 'tw', to: 'cn' }) // 仅用于「比对/规范化」，不用于生成替换内容

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchHtml(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  return r.text()
}

// 详情页抓取：gushiwen.cn 无此条目时会重定向到 m.guwendao.net，改抓 guwendao.net
async function fetchDetail(id) {
  let html = await fetchHtml(`https://www.gushiwen.cn/shiwenv_${id}.aspx`)
  if (html.length < 500 && /guwendao\.net/.test(html)) {
    html = await fetchHtml(`https://www.guwendao.net/shiwenv_${id}.aspx`)
  }
  return html
}

const hasT = (s) => typeof s === 'string' && toSimplified(s) !== s

// 规范化标题用于匹配（仅比对用）
function normTitle(t) {
  return toSimplified(String(t))
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[·・••]/g, '')
    .replace(/[\s]/g, '')
}
function firstN(s, n = 5) {
  return toSimplified(s || '')
    .replace(/[，。、！？；：,.!?;:'"'「」《》（）\s]/g, '')
    .slice(0, n)
}
function localFirst(work) {
  const line = (work.text || []).find((l) => l && l.trim()) || ''
  return firstN(line, 5)
}

// 从作者列表页（含分页）建立 标题->shiwenv 映射
async function collectLinks(author) {
  const q = encodeURIComponent(toSimplified(author))
  const map = new Map()
  for (let page = 1; page <= 16; page++) {
    let html
    try { html = await fetchHtml(`https://www.gushiwen.cn/shiwens/default.aspx?astr=${q}&page=${page}`) }
    catch { break }
    const re = /《([^》]{1,30})》https?:\/\/[^"'<]*?shiwenv_([a-z0-9]+)\.aspx/g
    let n = 0
    for (const m of html.matchAll(re)) {
      if (!map.has(m[1].trim())) { map.set(m[1].trim(), m[2]); n++ }
    }
    if (!n) break
    await delay(150)
  }
  return map
}

// 匹配：返回所有「去序号标题相同」的候选 id，供首句校验挑选正确篇目
function matchIds(work, links) {
  const base = (s) => normTitle(s)
    .replace(/[一二三四五六七八九十百]+首/g, '')
    .replace(/其[一二三四五六七八九十百]+/g, '')
  const nt = normTitle(work.title)
  const nb = base(work.title)
  const exact = [], loose = []
  for (const [title, id] of links) {
    const nct = normTitle(title)
    const ncb = base(title)
    if (nct === nt) exact.push(id)
    else if (nb && nb.length >= 2 && (ncb === nb || ncb.includes(nb) || nb.includes(ncb))) loose.push(id)
  }
  return [...new Set([...exact, ...loose])]
}

// 提取详情页的简体标题(h1) 与简体正文(contson div)
function parseDetail(html, shiwenv) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)
  const title = h1 ? h1[1].replace(/<[^>]+>/g, '').trim() : ''
  const marker = `contson${shiwenv}`
  const i = html.indexOf(marker)
  if (i < 0) return { title, lines: [] }
  const openEnd = html.indexOf('>', i)
  // 关键：只取 contson div 内部，到第一个 </div> 为止，避免抓到后面的「译文」区
  const after = html.slice(openEnd + 1)
  const closeIdx = after.indexOf('</div>')
  const inner = closeIdx >= 0 ? after.slice(0, closeIdx) : after
  // 同时兼容两种结构：<p>...</p> 分段，或直接文本+<br /> 换行
  let raw = inner
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    // 去掉网页的「(xx 一作：yy)」校勘注
    .replace(/\([^)]*一作[^)]*\)/g, '')
    .replace(/（[^）]*一作[^）]*）/g, '')
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean)
  return { title, lines }
}

const files = ['xianqin', 'hanwei', 'tang', 'song', 'yuan', 'ming', 'qing', 'jindai']
const dataByName = {}
for (const name of files) dataByName[name] = (await import('file://' + path.join(dataDir, name + '.mjs') + '?t=' + Date.now())).default

// 收集目标（标题+正文均繁体）
const targets = []
for (const name of files) {
  for (const poet of dataByName[name].poets || []) {
    for (const work of poet.works || []) {
      if (hasT(work.title || '') && hasT((work.text || []).join('\n'))) {
        targets.push({ dynasty: name, poetId: poet.id, poetName: poet.name, workId: work.id, title: work.title, localFirst: localFirst(work) })
      }
    }
  }
}
console.log('目标作品数:', targets.length)

if (apply) {
  if (!fs.existsSync(candidatesFile)) { console.error('缺少候选文件，请先抓取'); process.exit(1) }
  const candidates = JSON.parse(fs.readFileSync(candidatesFile, 'utf8'))
  let changed = 0, changedLines = 0
  for (const name of files) {
    let src = fs.readFileSync(path.join(dataDir, name + '.mjs'), 'utf8')
    const list = candidates.filter((c) => c.dynasty === name)
    for (const c of list) {
      const anchor = `"id": ${JSON.stringify(c.workId)}`
      const aIdx = src.indexOf(anchor)
      if (aIdx < 0) { console.error('锚点未找到', name, c.workId); continue }
      let start = src.lastIndexOf('{', aIdx)
      let depth = 0, inStr = false, esc = false, end = -1
      for (let i = start; i < src.length; i++) {
        const ch = src[i]
        if (inStr) {
          if (esc) { esc = false; continue }
          if (ch === '\\') { esc = true; continue }
          if (ch === '"') inStr = false
          continue
        }
        if (ch === '"') { inStr = true; continue }
        if (ch === '{') depth++
        else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break } }
      }
      let block = src.slice(start, end)
      const rep = (oldV, newV) => {
        if (typeof oldV !== 'string' || !oldV) return
        const o = JSON.stringify(oldV), n = JSON.stringify(newV)
        const cnt = block.split(o).length - 1
        if (!cnt) throw new Error(`字面量未找到 ${name}|${c.workId}: ${o}`)
        block = block.split(o).join(n)
        changedLines += cnt
      }
      rep(c.oldTitle, c.newTitle)
      // 正文：定位 "text": [ ... ] 整体重建其中字符串行（行数可不同，缩进沿用原文件）
      const tIdx = block.indexOf('"text": [')
      if (tIdx < 0) throw new Error(`text 数组未找到 ${name}|${c.workId}`)
      const arrStart = block.indexOf('[', tIdx)
      // 找配对的 ]：跳过字符串字面量内部
      let j = arrStart + 1, d2 = 0, endArr = -1
      while (j < block.length) {
        const ch = block[j]
        if (ch === '"') {
          j++
          while (j < block.length) {
            if (block[j] === '\\') { j += 2; continue }
            if (block[j] === '"') break
            j++
          }
          j++
          continue
        }
        if (ch === '[') d2++
        else if (ch === ']') { if (d2 === 0) { endArr = j; break } d2-- }
        j++
      }
      if (endArr < 0) throw new Error(`text 数组闭合未找到 ${name}|${c.workId}`)
      const inner = block.slice(arrStart + 1, endArr)
      // 提取原数组的行缩进（如 "\r\n            "）
      const m1 = inner.match(/(\r?\n)([ \t]+)"/)
      const nl = m1 ? m1[1] : '\n'
      const indent = m1 ? m1[2] : '            '
      const m2 = inner.match(/(\r?\n)([ \t]+)$/)
      const tailIndent = m2 ? m2[2] : indent.slice(2)
      const rebuilt = '[' + nl + indent + c.newText.map((l) => JSON.stringify(l)).join(',' + nl + indent) + nl + tailIndent + ']'
      block = block.slice(0, arrStart) + rebuilt + block.slice(endArr + 1)
      changedLines += c.newText.length
      src = src.slice(0, start) + block + src.slice(end)
      changed++
    }
    fs.writeFileSync(path.join(dataDir, name + '.mjs'), src, 'utf8')
  }
  console.log(`\n写回完成：${changed} 篇，替换 ${changedLines} 处字符串`)
} else {
  const candidates = []
  const failed = []
  const poetLinks = new Map()
  // 手工映射：workId -> shiwenv id（用于标题不同的篇目 / 诗经篇目）
  const manualMap = fs.existsSync(path.join(tmpDir, 'manual-map.json'))
    ? JSON.parse(fs.readFileSync(path.join(tmpDir, 'manual-map.json'), 'utf8'))
    : {}

  // 首句比对（规范化后，允许最多2字异体差异）
  function firstDiff(lf, wf) {
    if (!lf || !wf) return 99
    if (lf.length === wf.length) return [...lf].filter((c, i) => c !== wf[i]).length
    return Math.max(lf.length, wf.length)
  }
  // 宽松校验：任一行规范化后以本地首句开头（网页可能带序言，正文从后行开始）
  function linesMatch(lines, lf) {
    if (!lf) return false
    const probe = lf.slice(0, 4)
    return lines.some((l) => firstN(l, 4) === probe) ||
      firstDiff(lf, firstN(lines.join('\n'), 5)) <= 2
  }

  for (const t of targets) {
    const manualId = manualMap[t.workId]
    if (manualId) {
      try {
        const html = await fetchDetail(manualId)
        const { title, lines } = parseDetail(html, manualId)
        const webFirst = firstN(lines.join('\n'), 5)
        // 诗经等篇目：本地首句经过繁转简可能含扩展区字（𬟽等），仅与网页比对公共部分
        const ok = lines.length && (firstDiff(t.localFirst, webFirst) <= 2 ||
          (webFirst && t.localFirst && [...webFirst].filter((c) => t.localFirst.includes(c)).length >= 3))
        if (ok) {
          candidates.push({ dynasty: t.dynasty, poetId: t.poetId, workId: t.workId, shiwenv: manualId,
            oldTitle: dataByName[t.dynasty].poets.find((p) => p.id === t.poetId).works.find((w) => w.id === t.workId).title,
            newTitle: title, oldText: dataByName[t.dynasty].poets.find((p) => p.id === t.poetId).works.find((w) => w.id === t.workId).text,
            newText: lines, localFirst: t.localFirst, webFirst, source: 'manual' })
          console.log(`✓ manual ${t.title} -> ${title}`)
        } else failed.push({ ...t, reason: `manual首句不符(本地 ${t.localFirst} / 网页 ${webFirst})` })
        await delay(150)
        continue
      } catch (e) { failed.push({ ...t, reason: 'manual抓取失败 ' + e.message }); continue }
    }
    if (!poetLinks.has(t.poetName)) {
      const links = await collectLinks(t.poetName)
      poetLinks.set(t.poetName, links)
    }
    const ids = matchIds(t, poetLinks.get(t.poetName))
    if (!ids.length) { failed.push({ ...t, reason: '列表页无标题匹配' }); continue }
    // 多候选：抓详情页，首句校验选出正确篇目
    let picked = null
    for (const id of ids.slice(0, 16)) {
      let html
      try { html = await fetchDetail(id) }
      catch (e) { await delay(200); continue }
      const { title, lines } = parseDetail(html, id)
      const webFirst = firstN(lines.join('\n'), 5)
      if (lines.length && linesMatch(lines, t.localFirst)) { picked = { id, title, lines, webFirst }; break }
      await delay(150)
    }
    if (!picked) { failed.push({ ...t, reason: `候选${ids.length}个均首句不符(本地 ${t.localFirst})`, ids: ids.slice(0, 4) }); await delay(150); continue }
    const work = dataByName[t.dynasty].poets.find((p) => p.id === t.poetId).works.find((w) => w.id === t.workId)
    candidates.push({
      dynasty: t.dynasty, poetId: t.poetId, workId: t.workId, shiwenv: picked.id,
      oldTitle: work.title, newTitle: picked.title,
      oldText: work.text, newText: picked.lines,
      localFirst: t.localFirst, webFirst: picked.webFirst, source: 'list',
    })
    await delay(120)
  }
  fs.mkdirSync(tmpDir, { recursive: true })
  fs.writeFileSync(candidatesFile, JSON.stringify(candidates, null, 2))
  fs.writeFileSync(path.join(tmpDir, 'failed.json'), JSON.stringify(failed, null, 2))
  console.log(`\n抓取成功候选: ${candidates.length} 篇`)
  console.log(`失败/需人工补充: ${failed.length} 篇`)
  const byReason = {}
  for (const f of failed) {
    const key = f.reason.replace(/\(.*/, '')
    byReason[key] = (byReason[key] || 0) + 1
  }
  console.log('失败原因分布:', JSON.stringify(byReason, null, 2))
}
