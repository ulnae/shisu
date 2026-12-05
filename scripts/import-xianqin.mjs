/**
 * 从 chinese-poetry 数据集全量迁移先秦作品，过滤已收录者。
 * 输入：raw-data/shijing.json（305 篇）、raw-data/chuci.json（65 篇）
 * 输出：docs/.vitepress/data/dynasties/xianqin-import.mjs
 *
 * 去重规则：以标题核心名比对（去除「国风 · 」前缀与「（节选）」等后缀）。
 * 原始数据无注释与赏析，注释字段生成出处说明，赏析字段留空由生成器跳过。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dynasties } from '../docs/.vitepress/data/corpus.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const rawDir = path.join(root, 'raw-data')

const shijing = JSON.parse(fs.readFileSync(path.join(rawDir, 'shijing.json'), 'utf8'))
const chuci = JSON.parse(fs.readFileSync(path.join(rawDir, 'chuci.json'), 'utf8'))

/** 提取标题核心名用于去重 */
function coreTitle(title) {
  return String(title)
    .replace(/^[^\s·]*\s*·\s*/, '') // 去掉「周南 · 」前缀
    .replace(/（[^）]*）/g, '') // 去掉「（节选）」等括号内容
    .replace(/\s/g, '')
    .trim()
}

// 收集现有先秦已收录作品的核心标题
const xianqin = dynasties.find((d) => d.id === 'xianqin')
const existingTitles = new Set(xianqin.poets.flatMap((p) => p.works.map((w) => coreTitle(w.title))))
console.log('已收录标题数:', existingTitles.size)

let sjSeq = 0
let ccSeq = 0

/** 把 content 行转成 text 数组：按标点切分为短句，保持诵读节奏 */
function toLines(content) {
  const lines = []
  for (const raw of content) {
    const parts = String(raw)
      .split(/(?<=[。！？])/)
      .map((s) => s.trim())
      .filter(Boolean)
    lines.push(...parts)
  }
  return lines.length ? lines : ['']
}

// ---------- 迁移诗经：全部归入「《诗经》佚名」 ----------
const sjAdded = []
for (const item of shijing) {
  const core = coreTitle(item.title)
  if (existingTitles.has(core)) continue
  sjSeq++
  const id = `sj-${String(sjSeq).padStart(3, '0')}`
  sjAdded.push({
    id,
    title: `${item.section} · ${item.title}`,
    genre: `诗经 · ${item.chapter}`,
    text: toLines(item.content),
    notes: `出自《诗经·${item.chapter}·${item.section}》。《诗经》共三百零五篇，分风、雅、颂三类，此篇属「${item.chapter}」。原文据公开中文古诗文数据库整理，注释与赏析从略。`,
    appreciation: ''
  })
}

// ---------- 迁移楚辞：按作者分组 ----------
// 作者 → 诗人 id 映射（已有诗人沿用 id，新作者新建条目）
const authorPoetMap = {
  屈原: 'qu-yuan',
  宋玉: 'song-yu',
  景差: 'jing-cha',
  贾谊: 'jia-yi',
  淮南小山: 'huai-nan-xiao-shan',
  庄忌: 'zhuang-ji',
  东方朔: 'dong-fang-shuo',
  王褒: 'wang-bao',
  刘向: 'liu-xiang',
  王逸: 'wang-yi'
}

const ccByAuthor = {}
for (const item of chuci) {
  const core = coreTitle(item.title)
  if (existingTitles.has(core)) continue
  const author = item.author || '佚名'
  const poetId = authorPoetMap[author] || `cc-${author}`
  if (!ccByAuthor[poetId]) ccByAuthor[poetId] = { author, works: [] }
  ccSeq++
  const id = `cc-${String(ccSeq).padStart(3, '0')}`
  ccByAuthor[poetId].works.push({
    id,
    title: item.section && item.section !== item.title ? `${item.section} · ${item.title}` : item.title,
    genre: `楚辞 · ${item.section}`,
    text: toLines(item.content),
    notes: `出自《楚辞》，${author}作，属「${item.section}」组。原文据公开中文古诗文数据库整理，注释与赏析从略。`,
    appreciation: ''
  })
}

// 新作者的生平资料
const newPoetInfo = {
  'jing-cha': {
    name: '景差',
    title: '楚辞作家 · 屈原后学',
    years: '战国后期人，生卒不详',
    tags: ['楚辞', '战国'],
    bio: [
      '景差是战国后期楚国辞赋家，与屈原、宋玉并称，生平事迹记载极少。《史记·屈原贾生列传》说："屈原既死之后，楚有宋玉、唐勒、景差之徒者，皆好辞而以赋见称。"可见他是屈原之后楚辞一脉的重要传人。',
      '景差的作品流传下来的只有《大招》一篇，收入《楚辞》。此篇在艺术上模仿《招魂》，铺陈四方风物与宫室饮食，劝魂归来，与宋玉《招魂》堪称姊妹篇。关于《大招》的作者，学界也有屈原或景差两说，此处从王逸《楚辞章句》题为景差。',
      '景差虽然传世作品仅一篇，但在楚辞发展史上的地位不容忽视。他与宋玉一起，把屈原开创的骚体文学推向了铺陈华美的方向，为汉代大赋的兴起做了铺垫。'
    ]
  },
  'jia-yi': {
    name: '贾谊',
    title: '西汉政论家 · 楚辞余绪',
    years: '公元前 200 — 前 168 年',
    tags: ['楚辞', '西汉', '政论家'],
    bio: [
      '贾谊是西汉初年著名的政论家、文学家，洛阳人。少年即以才学闻名，二十余岁被汉文帝召为博士，深受赏识，一年内超迁至太中大夫。他提出一系列改革主张，却因周勃、灌婴等老臣的反对而受排挤，被贬为长沙王太傅，后又任梁怀王太傅。梁怀王坠马而死，贾谊自责忧郁而终，年仅三十三岁。',
      '贾谊在长沙期间，写下《吊屈原赋》《鵩鸟赋》等名作，开汉代骚体赋之先声。他的《过秦论》《论积贮疏》是西汉政论文的代表。',
      '《楚辞》收录的《惜誓》一篇，旧题贾谊作，一说是后人伪托。此篇模拟屈原《离骚》的语气，抒发忠而见疑、贤者失路的悲愤，是西汉人追摹楚辞的重要作品。虽然贾谊是汉代人，但其辞赋创作直接继承屈原传统，故一并收录于此，以见楚辞影响的深远。'
    ]
  },
  'huai-nan-xiao-shan': {
    name: '淮南小山',
    title: '西汉辞赋家 · 淮南王门客',
    years: '西汉早期人，生卒不详',
    tags: ['楚辞', '西汉'],
    bio: [
      '淮南小山是西汉淮南王刘安门下文人集团的统称，"小山"犹言"小雅"，是群体笔名，非一人之名。淮南王刘安招致宾客数千人，共同编撰《淮南子》，其中一部分文人擅长辞赋，以"淮南小山"署名。',
      '《楚辞》收录的《招隐士》一篇，即题"淮南小山"作。此篇写山中幽险、猿猴悲鸣，召唤隐士归来，辞采瑰丽，意境幽深，是西汉骚体赋的名作。',
      '关于《招隐士》的作者，历来有淮南小山与刘安两说。王逸《楚辞章句》题为淮南小山，此处从其说。此篇虽为汉代作品，却通篇仿楚辞笔调，可见屈原以来的文学传统在汉代仍有强大的生命力。'
    ]
  },
  'zhuang-ji': {
    name: '庄忌',
    title: '西汉辞赋家 · 道家思想',
    years: '西汉早期人，生卒不详',
    tags: ['楚辞', '西汉', '道家'],
    bio: [
      '庄忌，一作严忌，西汉早期辞赋家，吴人（今江苏苏州一带）。汉景帝时，吴王刘濞门下聚集文士，庄忌与邹阳、枚乘等都是其中的佼佼者。吴王谋反前，庄忌等人劝阻无效，遂离开吴国，投奔梁孝王。',
      '《楚辞》收录的《哀时命》一篇，题为庄忌作。此篇抒发怀才不遇、与时命抗争的悲愤，通篇模仿屈原《离骚》的句式与意象，是西汉初期骚体赋的代表作。',
      '庄忌的思想倾向于道家，其作品中对"时命"的感叹与对隐逸的向往，反映了汉初士人在政治动荡中的复杂心态。'
    ]
  },
  'dong-fang-shuo': {
    name: '东方朔',
    title: '西汉文学家 · 滑稽之雄',
    years: '公元前 154 — 前 93 年',
    tags: ['楚辞', '西汉', '滑稽'],
    bio: [
      '东方朔字曼倩，西汉平原厌次（今山东惠民一带）人。汉武帝时上书自荐，被任为常侍郎，后任太中大夫。他性格诙谐幽默，言行滑稽，常以诙谐方式进谏，被誉为"滑稽之雄"，民间关于他的传说极多。',
      '《楚辞》收录的《七谏》七篇（初放、沉江、怨世、怨思、自悲、哀命、谬谏），题为东方朔作。这组作品追悼屈原，抒发忠臣被谗、贤者失路的哀愤，通篇模拟屈原的语气与楚辞的体式。',
      '关于《七谏》的作者，学界有争议，或以为非东方朔所作。但无论如何，这组作品是西汉人研习楚辞、追慕屈原的重要成果，反映了屈原人格与文学在汉代的深远影响。'
    ]
  },
  'wang-bao': {
    name: '王褒',
    title: '西汉辞赋家 · 洞箫赋作者',
    years: '西汉中期人，约公元前 84 — 前 53 年在世',
    tags: ['楚辞', '西汉', '辞赋'],
    bio: [
      '王褒字子渊，西汉蜀地资中（今四川资阳）人。汉宣帝时，因益州刺史王襄的推荐而入朝，任谏大夫。他以辞赋著称，代表作《洞箫赋》是西汉咏物赋的名篇，对后世影响很大。',
      '《楚辞》收录的《九怀》九篇（匡机、通路、危俊、昭世、尊嘉、蓄英、思忠、陶壅、株昭），题为王褒作。这组作品模仿《九歌》《九章》的体式，抒发对屈原的追慕与自身的失意。',
      '王褒的辞赋继承了楚辞的铺陈传统，又融入了汉代的新变，是从楚辞向汉赋过渡的重要人物。'
    ]
  },
  'liu-xiang': {
    name: '刘向',
    title: '西汉学者 · 楚辞辑录者',
    years: '约公元前 77 — 前 6 年',
    tags: ['楚辞', '西汉', '学者'],
    bio: [
      '刘向字子政，西汉宗室，楚元王刘交之后。他是著名的学者、文学家，曾任谏大夫、宗室率更令、中垒校尉。刘向校理群书，编撰《别录》，是中国目录学的奠基人；又著有《说苑》《新序》《列女传》等。',
      '刘向最重要的文学贡献，是辑录屈原、宋玉等人的作品及汉人拟作，编成《楚辞》一书，使楚辞这一文体得以系统流传。他还创作了《九叹》九篇（逢纷、离世、怨思、远逝、惜贤、忧苦、愍命、思古、远游），收录于《楚辞》中。',
      '《九叹》追怀屈原，抒发对楚国兴亡的感慨，体式完全仿照《九章》。刘向既是楚辞的整理者，也是楚辞传统的继承者，双重身份让他在楚辞史上占有特殊地位。'
    ]
  },
  'wang-yi': {
    name: '王逸',
    title: '东汉学者 · 楚辞章句作者',
    years: '东汉中期人，约公元 89 — 158 年在世',
    tags: ['楚辞', '东汉', '学者'],
    bio: [
      '王逸字叔师，东汉南郡宜城（今湖北宜城）人。汉安帝时任校书郎，后官至豫章太守。他是东汉著名的文学家、学者，最大的贡献是撰写《楚辞章句》——这是现存最早的《楚辞》完整注本，为后世研究楚辞奠定了基础。',
      '王逸本人也创作了《九思》九篇（逢尤、怨上、疾世、悯上、遭厄、悼乱、伤时、哀岁、守志），收录于《楚辞》中。这组作品模拟《九章》，抒发仕途失意与对现实的忧愤。',
      '《九思》旧题王逸作，但学界也有异议。无论作者归属如何，这组作品作为《楚辞章句》收录的最后一组成品，标志着楚辞创作传统的终结。此后，楚辞作为一种文体逐渐让位于五言诗与赋。'
    ]
  }
}

// 组装新增诗人条目
const newPoets = []

// 诗经佚名：合并新篇
if (sjAdded.length) {
  newPoets.push({
    id: 'shi-jing-yi-min',
    name: '《诗经》佚名',
    merge: true,
    works: sjAdded
  })
}

// 楚辞作者
for (const [poetId, data] of Object.entries(ccByAuthor)) {
  const isExisting = poetId === 'qu-yuan' || poetId === 'song-yu'
  const info = newPoetInfo[poetId] || {
    name: data.author,
    title: '楚辞作家',
    years: '生卒不详',
    tags: ['楚辞'],
    bio: [`${data.author}是楚辞作家，生平事迹记载较少。其作品收录于《楚辞》，传承屈原以来的骚体文学传统。`]
  }
  newPoets.push({
    id: poetId,
    name: info.name,
    merge: isExisting,
    works: data.works,
    title: info.title,
    years: info.years,
    tags: info.tags,
    bio: info.bio
  })
}

const outFile = path.join(root, 'docs/.vitepress/data/dynasties/xianqin-import.mjs')
fs.writeFileSync(
  outFile,
  `// 由 scripts/import-xianqin.mjs 从 chinese-poetry 数据集自动生成，请勿手动编辑。\n` +
    `// 诗经 ${shijing.length} 篇中迁移 ${sjAdded.length} 篇；楚辞 ${chuci.length} 篇中迁移 ${ccSeq} 篇。\n` +
    `export default ${JSON.stringify(newPoets, null, 2)}\n`,
  'utf8'
)

console.log(`迁移完成：诗经 ${sjAdded.length} 篇，楚辞 ${ccSeq} 篇，共 ${sjAdded.length + ccSeq} 篇`)
console.log('新诗人:', newPoets.filter((p) => !p.merge).map((p) => p.name).join('、'))
