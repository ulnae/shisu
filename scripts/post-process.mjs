/**
 * 候选后处理：
 * 1. 对每条候选统一做「字符流对齐截取」——本地条目只是组诗中的一首时，
 *    从网页组诗全文中截取与本地内容对应的那一首（内容全部来自网页简体全文）。
 * 2. 修正标题：网页条目为组诗名而本地条目是其中一首时，
 *    标题 = 网页已验证的简体组诗名 + 本地的序号结构（繁简同形，如「二首 · 其一」）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Converter } from 'opencc-js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const tmpDir = path.resolve(__dirname, '../.tmp_fetch')
const toSimplified = Converter({ from: 'tw', to: 'cn' })
const norm = (s) => toSimplified(String(s || '')).replace(/[，。、！？；：,.!?;:'"'「」《》（）()\s　]/g, '')

// 只按「。」切分（？！保留在句内，避免网页与本地断句差异破坏首句匹配）
function splitSentences(text) {
  return text.replace(/([。])/g, '$1\n').split('\n').map((x) => x.trim()).filter(Boolean)
}

function charDiff(a, b) {
  // LCS 计算：diff = len(a)+len(b)-2*LCS(a,b)，准确容忍字序交换与插入
  const m = a.length, n = b.length
  let prev = new Array(n + 1).fill(0)
  for (let i = 1; i <= m; i++) {
    const cur = [0]
    const ca = a[i - 1]
    for (let j = 1; j <= n; j++) {
      cur[j] = ca === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1])
    }
    prev = cur
  }
  return { diff: m + n - 2 * prev[n] }
}

function cleanAnnotations(text) {
  // 清洗网页注释：(x 一作：y)、( 曾 同：层) 等
  return text.replace(/[(（][^)）]*[一作同][^)）]*[)）]/g, '')
}

function alignText(webText, oldText) {
  const webSentences = splitSentences(cleanAnnotations(webText))
  const localNorm = norm(oldText.join(''))
  // charDiff 基于 LCS：1 个字不同 = diff 2。allowed 为允许不同的字数。
  const allowed = Math.max(3, Math.floor(localNorm.length * 0.03))
  const maxDiff = 2 * allowed
  // 首句定位：本地首句前4字允许 1 字不同(diff≤2)，前8字允许 2 字不同(diff≤4)
  const probe4 = norm(oldText[0]).slice(0, 4)
  const probe8 = norm(oldText[0]).slice(0, 8)
  let idx = -1
  for (let i = 0; i < webSentences.length; i++) {
    const wn = norm(webSentences[i])
    if (wn.length < 4) continue
    if (charDiff(wn.slice(0, 4), probe4).diff > 2) continue
    if (probe8.length >= 8 && wn.length >= 8) {
      if (charDiff(wn.slice(0, 8), probe8).diff > 4) continue
    }
    idx = i
    break
  }
  if (idx < 0) return { err: `找不到首句(${probe8})` }
  for (let n = 1; n <= webSentences.length - idx; n++) {
    const seg = webSentences.slice(idx, idx + n)
    const a = norm(seg.join('')), b = localNorm
    if (Math.abs(a.length - b.length) > 4) continue
    const r = charDiff(a, b)
    if (r.diff <= maxDiff) return { newText: seg, diff: r.diff, maxDiff }
  }
  return { err: `累计比对未匹配(本地${localNorm.length}字, 阈值${maxDiff})` }
}

// 标题修正表：workId -> 修正后标题（简体组诗名 + 本地序号结构）
const titleFix = {
  'su-shi-073': '六月二十七日望湖楼醉书五首 · 其一',
  'wen-tian-xiang-193': '金陵驿二首 · 其一',
  'he-zhi-zhang-106': '回乡偶书二首 · 其一',
  'he-zhi-zhang-107': '回乡偶书二首 · 其二',
  'lu-you-098': '十一月四日风雨大作二首 · 其二',
  'bai-ju-yi-055': '忆江南 · 其一',
  'bai-ju-yi-056': '忆江南 · 其二',
  'wang-chang-ling-m112': '芙蓉楼送辛渐二首 · 其一',
  'wang-chang-ling-113': '采莲曲二首 · 其二',
  'gao-shi-m122': '别董大二首 · 其一',
  'liu-yu-xi-133': '石头城',
  'li-shang-yin-057': '无题',
  'li-shang-yin-061': '马嵬二首 · 其二',
  'li-bai-002': '行路难三首 · 其一',
  'li-bai-003': '月下独酌四首 · 其一',
  'li-bai-011': '清平调三首 · 其一',
  'li-bai-016': '长干行二首 · 其一',
  'du-fu-030': '绝句四首 · 其三',
  'liu-yu-xi-136': '秋词二首 · 其一',
  'han-yu-139': '早春呈水部张十八员外二首 · 其一',
  'su-shi-070': '饮湖上初晴后雨二首 · 其二',
  'wang-an-shi-m156': '书湖阴先生壁二首 · 其一',
  'ou-yang-xiu-160': '丰乐亭游春三首 · 其三',
  'yang-wan-li-180': '晓出净慈寺送林子方二首 · 其二',
  'yang-wan-li-182': '闲居初夏午睡起二绝句 · 其一',
  'fan-cheng-da-184': '四时田园杂兴六十首 · 春日 其一',
  'fan-cheng-da-185': '四时田园杂兴六十首 · 夏日 其七',
}

const cf = path.join(tmpDir, 'candidates.json')
const candidates = JSON.parse(fs.readFileSync(cf, 'utf8'))
let truncated = 0, kept = 0, titlesFixed = 0, errors = []

for (const c of candidates) {
  const oldNorm = norm(c.oldText.join(''))
  const newNorm = norm(c.newText.join(''))
  if (newNorm !== oldNorm) {
    const aligned = alignText(c.newText.join('\n'), c.oldText)
    if (aligned.err) {
      // 宽松放行检查：网页整篇首句命中且与本地总长度差≤4 —— 确定是同一作品的异文版本，
      // 按用户要求以搜索到的网页简体版为准，原样保留并警告。
      const sents = splitSentences(cleanAnnotations(c.newText.join('\n')))
      const probe4 = norm(c.oldText[0]).slice(0, 4)
      const hit = sents.some((s) => charDiff(norm(s).slice(0, 4), probe4).diff <= 2)
      const lenOk = Math.abs(newNorm.length - oldNorm.length) <= 4
      if (hit && lenOk) {
        console.log(`异文放行 ${c.workId}《${c.oldTitle}》: 首句命中、长度一致，差异${Math.max(newNorm.length, oldNorm.length) - charDiff(newNorm, oldNorm).diff}字级版本异文，以古诗文网简体版为准`)
        kept++
      } else {
        errors.push({ workId: c.workId, title: c.oldTitle, reason: aligned.err })
      }
      continue
    }
    if (aligned.newText.length !== c.newText.length || aligned.newText.join('\n') !== c.newText.join('\n')) {
      console.log(`截取 ${c.workId}《${c.oldTitle}》: ${c.newText.length}行 -> ${aligned.newText.length}行 (差异${aligned.diff}字, 阈值${aligned.maxDiff})`)
      c.newText = aligned.newText
      truncated++
    } else {
      // 片段与原网页正文一致：对齐仅为验证，保留网页原文
      kept++
    }
  } else kept++

  if (titleFix[c.workId] && c.newTitle !== titleFix[c.workId]) {
    console.log(`标题修正 ${c.workId}: 《${c.newTitle}》->《${titleFix[c.workId]}》`)
    c.newTitle = titleFix[c.workId]
    titlesFixed++
  }
}

fs.writeFileSync(cf, JSON.stringify(candidates, null, 2))
console.log(`\n截取 ${truncated} 篇，内容已一致保留 ${kept} 篇，标题修正 ${titlesFixed} 处，总计 ${candidates.length} 篇`)
if (errors.length) {
  console.log('需人工复核:')
  errors.forEach((e) => console.log(' ', e.workId, e.title, e.reason))
}
