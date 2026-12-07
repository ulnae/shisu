/**
 * 第二轮补充写回：全部为既有文件追加（含五代 wudai.mjs 追加诗人）
 * 1) 新诗人追加到对应朝代 poets 数组（校验 id 不重复）
 * 2) 现有诗人追加 works（id 延续 poetId-序号 惯例）
 * 3) 重写文件保留头部注释；corpus.mjs 无需改动（wudai 已导入）
 */
import fs from 'fs'
import { newPoets, existingWorks } from './expand2-spec.mjs'
import candidatesRaw from '../.tmp_fetch/expand2-candidates.json' with { type: 'json' }

const DYN = 'docs/.vitepress/data/dynasties'

// 按文件+诗人分组候选
const byPoet = new Map()
for (const c of candidatesRaw) {
  const k = c.file + '|' + c.poetName
  if (!byPoet.has(k)) byPoet.set(k, [])
  byPoet.get(k).push(c)
}

function cleanLines(lines) {
  const out = [...lines]
  while (out.length && !out[0]) out.shift()
  while (out.length && !out[out.length - 1]) out.pop()
  return out
}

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

function nextSeq(poet) {
  const nums = (poet.works || [])
    .map((w) => (w.id.match(new RegExp('^' + poet.id + '-(\\d+)$')) || [])[1])
    .filter(Boolean)
    .map(Number)
  return (nums.length ? Math.max(...nums) : 0) + 1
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
const filePoets = new Map()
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

// ============ 处理文件（全部为既有文件） ============
const existingFiles = new Set([
  ...newPoets.map((n) => n.file),
  ...existingWorks.map((e) => e.file),
])
for (const file of existingFiles) {
  const path = `${DYN}/${file}.mjs`
  const src = fs.readFileSync(path, 'utf8')
  const header = src.slice(0, src.indexOf('export default'))
  const mod = await import('../' + path + '?t=wb2' + Date.now())
  const obj = mod.default

  // 新诗人（id 重复校验）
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

console.log('\n写回完成')
