/**
 * 人教版补充作品写回数据文件
 * 1) 新诗人追加到对应朝代 poets 数组（五代 wudai 为新文件）
 * 2) 现有诗人追加 works（id 延续 poetId-序号 惯例）
 * 3) 重写文件保留头部注释；corpus.mjs 增加五代导入
 */
import fs from 'fs'
import { newPoets, existingWorks } from './enrich-spec.mjs'
import candidatesRaw from '../.tmp_fetch/enrich-candidates.json' with { type: 'json' }

const DYN = 'docs/.vitepress/data/dynasties'

// 按文件+诗人分组候选
const byPoet = new Map() // file|poetName -> [candidate]
for (const c of candidatesRaw) {
  const k = c.file + '|' + c.poetName
  if (!byPoet.has(k)) byPoet.set(k, [])
  byPoet.get(k).push(c)
}

// 清洗正文行：去掉空行结尾/开头连续多余空行
function cleanLines(lines) {
  const out = [...lines]
  while (out.length && !out[0]) out.shift()
  while (out.length && !out[out.length - 1]) out.pop()
  return out
}

// 组装 work 对象
function buildWork(spec, cand, poetId, seq) {
  const work = {
    id: `${poetId}-${String(seq).padStart(2, '0')}`,
    title: spec.title,
    genre: spec.genre,
    text: cleanLines(cand.lines),
  }
  if (cand.notes) work.notes = cand.notes
  if (cand.appreciation) work.appreciation = cand.appreciation
  return work
}

// 现有诗人的 works id 序号延续
function nextSeq(poet) {
  const nums = (poet.works || [])
    .map((w) => (w.id.match(new RegExp('^' + poet.id + '-(\\d+)$')) || [])[1])
    .filter(Boolean)
    .map(Number)
  return (nums.length ? Math.max(...nums) : 0) + 1
}

const WUDAI_META = {
  id: 'wudai',
  name: '五代',
  years: '907 — 979 年',
  slogan: '花间余韵，南唐新声',
  intro: '唐亡之后，中原迭经五代，南方十国并立，战乱频仍，词却在西蜀与南唐两个安逸的小朝廷中蓬勃兴起。西蜀"花间派"词藻绮丽，南唐词则以冯延巳、李煜为代表，境界渐趋深远。李煜以亡国之痛入词，变伶工之词为士大夫之词，为宋代词的辉煌开辟了道路。',
}

// ============ 新诗人 ============
for (const np of newPoets) {
  const cands = byPoet.get(np.file + '|' + np.poet.name) || []
  const poet = JSON.parse(JSON.stringify(np.poet))
  poet.works = []
  let seq = 1
  for (const spec of np.works) {
    const cand = cands.find((c) => c.title === spec.title)
    if (!cand) {
      console.error('✗ 缺少候选: ' + np.file + '|' + np.poet.name + '|' + spec.title)
      process.exit(1)
    }
    poet.works.push(buildWork(spec, cand, poet.id, seq++))
  }
  np._poet = poet
}

// ============ 现有诗人追加 ============
const filePoets = new Map() // file -> [{poetName, works:[...]}]
for (const ew of existingWorks) {
  const cands = byPoet.get(ew.file + '|' + ew.poetName) || []
  const poet = JSON.parse(JSON.stringify(ew))
  poet.works = []
  for (const spec of ew.works) {
    const cand = cands.find((c) => c.title === spec.title)
    if (!cand) {
      console.error('✗ 缺少候选: ' + ew.file + '|' + ew.poetName + '|' + spec.title)
      process.exit(1)
    }
    poet.works.push({ spec, cand })
  }
  if (!filePoets.has(ew.file)) filePoets.set(ew.file, [])
  filePoets.get(ew.file).push(poet)
}

// ============ 处理现有文件 ============
const existingFiles = new Set([...existingWorks.map((e) => e.file), ...newPoets.filter((n) => n.file !== 'wudai').map((n) => n.file)])
for (const file of existingFiles) {
  const path = `${DYN}/${file}.mjs`
  const src = fs.readFileSync(path, 'utf8')
  const header = src.slice(0, src.indexOf('export default'))
  const mod = await import('../' + path + '?t=wb' + Date.now())
  const obj = mod.default

  // 新诗人
  for (const np of newPoets.filter((n) => n.file === file)) {
    if (obj.poets.some((p) => p.id === np._poet.id)) {
      console.error('✗ 诗人已存在: ' + np._poet.id)
      process.exit(1)
    }
    obj.poets.push(np._poet)
  }
  // 现有诗人追加作品
  for (const ew of filePoets.get(file) || []) {
    const poet = obj.poets.find((p) => p.name === ew.poetName)
    if (!poet) {
      console.error('✗ 找不到诗人: ' + file + '|' + ew.poetName)
      process.exit(1)
    }
    poet.works = poet.works || []
    for (const { spec, cand } of ew.works) {
      poet.works.push(buildWork(spec, cand, poet.id, nextSeq(poet)))
    }
  }

  fs.writeFileSync(path, header + 'export default ' + JSON.stringify(obj, null, 2) + '\n', 'utf8')
  console.log('✓ ' + file + '.mjs 重写完成 poets=' + obj.poets.length)
}

// ============ 创建五代文件 ============
const wudaiPoets = newPoets.filter((n) => n.file === 'wudai').map((n) => n._poet)
const wudai = { ...WUDAI_META, poets: wudaiPoets }
fs.writeFileSync(`${DYN}/wudai.mjs`, '/**\n * 五代数据（词体初兴，南唐李煜）\n * 补充脚本：scripts/writeback-enrich.mjs\n */\nexport default ' + JSON.stringify(wudai, null, 2) + '\n', 'utf8')
console.log('✓ wudai.mjs 创建完成 poets=' + wudaiPoets.length)

// ============ corpus.mjs 加入五代 ============
{
  const path = 'docs/.vitepress/data/corpus.mjs'
  let src = fs.readFileSync(path, 'utf8')
  if (!src.includes('wudai')) {
    src = src.replace(
      "import tang from './dynasties/tang.mjs'",
      "import tang from './dynasties/tang.mjs'\nimport wudai from './dynasties/wudai.mjs'"
    )
    src = src.replace(
      '  tang,\n  song,',
      '  tang,\n  wudai,\n  song,'
    )
    fs.writeFileSync(path, src, 'utf8')
    console.log('✓ corpus.mjs 已加入五代')
  }
}

console.log('\n写回完成')
