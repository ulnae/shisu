/**
 * 人教版补充作品抓取：从古诗文网逐篇获取简体全文 + 注释 + 赏析
 * 1) 按诗人列表页建立 标题->shiwenv id 映射
 * 2) 组诗基础名匹配 + probe 首句校验
 * 3) 提取 contson 正文（含分段）+ fanyiquan 注释 + shangxiquan 赏析
 * 输出 .tmp_fetch/enrich-candidates.json / .tmp_fetch/enrich-failed.json
 */
import fs from 'fs'
import opencc from 'opencc-js'
import { newPoets, existingWorks } from './enrich-spec.mjs'

const t2s = opencc.Converter({ from: 'tw', to: 'cn' })
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36'
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchHtml(url) {
  let r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const html = await r.text()
  // gushiwen.cn 有时返回重定向壳，改抓 guwendao.net
  if (html.length < 300 && /guwendao|redirect|window\.location/.test(html)) {
    r = await fetch(url.replace('www.gushiwen.cn', 'www.guwendao.net'), { headers: { 'User-Agent': UA } })
    if (r.ok) return r.text()
  }
  return html
}

function norm(s) {
  return t2s(String(s || ''))
    .replace(/[（(][^)）]*[)）]/g, '')
    .replace(/[，。、！？；：,.!?;:'"“”「」《》（）()\s　·]/g, '')
}

// 标题匹配：基础名（去 其X / X首，不限位置）相等或包含
function baseNorm(s) {
  return norm(s)
    .replace(/[一二三四五六七八九十百千]+首/g, '')
    .replace(/其[一二三四五六七八九十百千]+/g, '')
}

function htmlToLines(html) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
}

// 正文：contson div 内按 <p> 分段（多段时段间补空行）
function parseDetail(html, id) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)
  const title = h1 ? h1[1].replace(/<[^>]+>/g, '').trim() : ''
  const marker = 'contson' + id
  const i = html.indexOf(marker)
  if (i < 0) return { title, lines: [] }
  const openEnd = html.indexOf('>', i)
  const after = html.slice(openEnd + 1)
  const close = after.indexOf('</div>')
  const inner = close >= 0 ? after.slice(0, close) : after
  const paras = inner.split(/<\/p>/)
  const lines = []
  const cleanP = (p) => {
    const raw = p
      .replace(/\([^)]*一作[^)]*\)/g, '')
      .replace(/（[^）]*一作[^）]*）/g, '')
      .replace(/\([^)]*同[：:][^)]*\)/g, '')
      .replace(/（[^）]*同[：:][^）]*）/g, '')
    return htmlToLines(raw)
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
  }
  const groups = paras.map(cleanP).filter((g) => g.length)
  for (let gi = 0; gi < groups.length; gi++) {
    if (gi > 0) lines.push('')
    lines.push(...groups[gi])
  }
  return { title, lines }
}

// 注释 + 赏析
function extractContent(html) {
  const out = { notes: '', appreciation: '' }
  const clean = (x) =>
    htmlToLines(x)
      .split('\n')
      .map((l) => l.replace(/^　+/, '').trim())
      .filter(Boolean)
      .join('\n')
  const fStart = html.search(/id="fanyiquan\d+"/)
  if (fStart >= 0) {
    const chunk = html.slice(fStart, fStart + 30000)
    const m = chunk.match(/<strong>注释<\/strong><br ?\/?>([\s\S]*?)<\/p>/)
    if (m) out.notes = clean(m[1])
  }
  const sStart = html.search(/id="shangxiquan\d+"/)
  if (sStart >= 0) {
    const chunk = html.slice(sStart, sStart + 40000)
    const blocks = chunk.split(/<div class="contyishang[^"]*">/).slice(1)
    const parts = []
    for (const b of blocks) {
      const h = b.match(/<h2><span[^>]*>([^<]+)<\/span><\/h2>/)
      const title = h ? h[1].trim() : ''
      if (title !== '赏析' && title !== '简析') continue
      const ps = [...b.matchAll(/<p>([\s\S]*?)<\/p>/g)]
        .map((m) => clean(m[1]))
        .filter((t) => t && !/收起|展开阅读全文/.test(t))
      if (ps.length) parts.push(ps.join('\n'))
    }
    out.appreciation = parts.slice(0, 2).join('\n\n')
  }
  return out
}

// 从作者列表页（分页）收集 标题->id
async function collectLinks(author) {
  const q = encodeURIComponent(t2s(author))
  const map = new Map()
  for (let page = 1; page <= 3; page++) {
    let html
    try {
      html = await fetchHtml(`https://www.gushiwen.cn/shiwens/default.aspx?astr=${q}&page=${page}`)
    } catch {
      break
    }
    let n = 0
    for (const m of html.matchAll(/《([^》]{1,40})》https?:\/\/[^"'<]*?shiwenv_([a-z0-9]+)\.aspx/g)) {
      const t = m[1].trim()
      if (!map.has(t)) {
        map.set(t, m[2])
        n++
      }
    }
    if (!n) break
    await delay(120)
  }
  return map
}

// ============ 汇总任务 ============
const tasks = [] // {specPoetId?, file, poetName, isNew, poetMeta, works:[{...spec, fetched}]}
for (const np of newPoets) {
  tasks.push({ file: np.file, poetName: np.poet.name, isNew: true, poetMeta: np.poet, specWorks: np.works })
}
for (const ew of existingWorks) {
  tasks.push({ file: ew.file, poetName: ew.poetName, isNew: false, specWorks: ew.works })
}

const candidates = []
const failed = []
const poetLinks = new Map()

// 手工映射（集体作者、深页作品、无作者页者）
const MANUAL_MAP = {
  '北朝民歌|敕勒歌': 'f996111bff75',
  '北朝民歌|木兰诗': '2d6b0c83a500',
  '南朝民歌|西洲曲': '32d2e7ebc423',
  '汉乐府|孔雀东南飞': '294ee4bb68a3',
  '《诗经》佚名|邶风 · 式微': '0e1fe871ec57',
  '赵孟頫|岳鄂王墓': 'de47f10567ee',
  '李白|清平调三首 · 其三': '29165f23cefd',
  '白居易|采莲曲': '2ab86e4f3301',
  '苏轼|游金山寺': '1bbdaf4ce3e9',
  '苏轼|琴诗': '2d2b7a4427b3',
  '陆游|三月十七日夜醉中作': '74b1c7ce6c97',
}

// 手工兜底（古诗文网无作者页/无该作品页时，依据古文岛/百科权威文本）
const MANUAL_CONTENT = {
  '秋瑾|满江红 · 小住京华': {
    webTitle: '满江红·小住京华',
    lines: [
      '小住京华，早又是中秋佳节。',
      '为篱下黄花开遍，秋容如拭。',
      '四面歌残终破楚，八年风味徒思浙。',
      '苦将侬，强派作蛾眉，殊未屑！',
      '',
      '身不得，男儿列；心却比，男儿烈。',
      '算平生肝胆，因人常热。',
      '俗子胸襟谁识我？英雄末路当磨折。',
      '莽红尘，何处觅知音？青衫湿！',
    ],
    notes:
      '满江红：词牌名。\n京华：京城，此处指北京。\n秋容如拭：秋色明净，如同擦洗过一般。\n四面歌残终破楚：用《史记·项羽本纪》"四面楚歌"典故，喻列强逼近、国势危殆，也指自己突破家庭束缚。\n八年风味徒思浙：作者 1896 年结婚，写词时恰好八年，八年客居中空自思念浙江故乡。\n蛾眉：借指女子。\n殊未屑：仍然不甘心。\n青衫湿：用白居易《琵琶行》"江州司马青衫湿"句意，指因无知音而落泪。',
    appreciation:
      '这首词作于 1903 年中秋，是秋瑾冲破封建婚姻束缚、走向革命道路前夕的述怀之作。上片由中秋秋景起兴：篱下黄花开遍、秋容如拭，景色明净之下却暗涌着"四面歌残终破楚"的国势之痛与八年客居的乡思，末句"苦将侬，强派作蛾眉，殊未屑"是对包办婚姻与"女子无才便是德"旧礼教的宣战。\n下片"身不得，男儿列；心却比，男儿烈"以"列""烈"谐音对举，十字之间写尽性别身份与凌云之志的张力，巾帼不让须眉的豪情喷薄而出。结句化用《琵琶行》"江州司马青衫湿"，豪迈之气收于觅无知音的孤独，刚健中见真情，是近代女界革命文学的先声。',
  },
}

for (const task of tasks) {
  const links = await (async () => {
    const key = task.poetName
    if (poetLinks.has(key)) return poetLinks.get(key)
    const l = await collectLinks(task.poetName)
    poetLinks.set(key, l)
    console.log(`[${task.isNew ? '新' : '追加'}] ${task.poetName}: 列表命中 ${l.size} 首`)
    await delay(100)
    return l
  })()

  for (const w of task.specWorks) {
    // 手工兜底内容
    const mc = MANUAL_CONTENT[task.poetName + '|' + w.title]
    if (mc) {
      candidates.push({ file: task.file, poetName: task.poetName, isNew: task.isNew, ...w, ...mc, source: 'manual' })
      console.log(`  ✓ ${w.title} (手工兜底, ${mc.lines.length}行)`)
      continue
    }
    // 手工映射 id 直接抓取
    const manualId = MANUAL_MAP[task.poetName + '|' + w.title]
    if (manualId) {
      let html
      try {
        html = await fetchHtml(`https://www.gushiwen.cn/shiwenv_${manualId}.aspx`)
      } catch (e) {
        failed.push({ poetName: task.poetName, title: w.title, reason: '手工id抓取失败 ' + e.message })
        continue
      }
      const { title: webTitle, lines } = parseDetail(html, manualId)
      const flat = norm(lines.join(''))
      const pr = norm(w.probe).slice(0, 12)
      let ok = flat.includes(pr)
      if (!ok && flat.length >= pr.length) {
        for (let start = 0; start < Math.min(flat.length, 60); start++) {
          const win = flat.slice(start, start + pr.length)
          if (win.length === pr.length && [...win].filter((c, i) => c !== pr[i]).length <= 2) { ok = true; break }
        }
      }
      if (!ok) {
        failed.push({ poetName: task.poetName, title: w.title, reason: `手工id校验未过 web=${webTitle} 开头=${flat.slice(0, 20)}` })
        continue
      }
      const { notes, appreciation } = extractContent(html)
      candidates.push({ file: task.file, poetName: task.poetName, isNew: task.isNew, ...w, webTitle, lines, notes, appreciation, shiwenv: manualId })
      console.log(`  ✓ ${w.title} -> ${webTitle} (手工映射, ${lines.length}行, 注${notes ? '✓' : '✗'}析${appreciation ? '✓' : '✗'})`)
      await delay(120)
      continue
    }
    const nt = norm(w.title)
    const nb = baseNorm(w.title)
    // 找候选 id：标题精确 -> 基础名相等/包含
    const ids = []
    for (const [t, id] of links) {
      const nct = norm(t)
      if (nct === nt) ids.push({ id, t, score: 0 })
    }
    if (!ids.length) {
      for (const [t, id] of links) {
        const ncb = baseNorm(t)
        if (nb && ncb && (ncb === nb || ncb.includes(nb) || nb.includes(ncb))) ids.push({ id, t, score: 1 })
      }
    }
    if (!ids.length) {
      failed.push({ poetName: task.poetName, title: w.title, reason: `列表无匹配(${links.size}首)` })
      continue
    }
    let picked = null
    for (const cand of ids.slice(0, 4)) {
      let html
      try {
        html = await fetchHtml(`https://www.gushiwen.cn/shiwenv_${cand.id}.aspx`)
      } catch (e) {
        await delay(200)
        continue
      }
      const { title: webTitle, lines } = parseDetail(html, cand.id)
      const flat = norm(lines.join(''))
      // probe 校验：取前12字，容忍≤2字异体差异（如 搁笔/阁笔、峰/烽）
      const pr = norm(w.probe).slice(0, 12)
      let ok = false
      if (lines.length && pr) {
        const seg = flat.slice(0, Math.max(pr.length + 4, 16))
        ok = flat.includes(pr)
        if (!ok && flat.length >= pr.length) {
          // 在正文开头附近找 probe 的近似匹配
          for (let start = 0; start < Math.min(flat.length, 40); start++) {
            const win = flat.slice(start, start + pr.length)
            if (win.length === pr.length) {
              const diff = [...win].filter((c, i) => c !== pr[i]).length
              if (diff <= 2) {
                ok = true
                break
              }
            }
          }
        }
      }
      if (lines.length && ok) {
        const { notes, appreciation } = extractContent(html)
        picked = { ...w, webTitle, lines, notes, appreciation, shiwenv: cand.id }
        break
      }
      await delay(150)
    }
    if (!picked) {
      failed.push({ poetName: task.poetName, title: w.title, reason: `首句校验未过(candidates:${ids.slice(0, 4).map((c) => c.t).join('/')})` })
      await delay(150)
      continue
    }
    candidates.push({
      file: task.file,
      poetName: task.poetName,
      isNew: task.isNew,
      ...picked,
    })
    console.log(`  ✓ ${w.title} -> ${picked.webTitle} (${picked.lines.length}行, 注${picked.notes ? '✓' : '✗'}析${picked.appreciation ? '✓' : '✗'})`)
    await delay(120)
  }
}

fs.writeFileSync('.tmp_fetch/enrich-candidates.json', JSON.stringify(candidates, null, 2), 'utf8')
fs.writeFileSync('.tmp_fetch/enrich-failed.json', JSON.stringify(failed, null, 2), 'utf8')
console.log(`\n抓取完成: 成功 ${candidates.length} / 失败 ${failed.length}`)
if (failed.length) {
  for (const f of failed) console.log('  ✗ ' + f.poetName + ' | ' + f.title + ' | ' + f.reason)
}
