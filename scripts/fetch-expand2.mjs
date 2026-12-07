/**
 * 人教版补充作品抓取：从古诗文网逐篇获取简体全文 + 注释 + 赏析
 * 1) 按诗人列表页建立 标题->shiwenv id 映射
 * 2) 组诗基础名匹配 + probe 首句校验
 * 3) 提取 contson 正文（含分段）+ fanyiquan 注释 + shangxiquan 赏析
 * 输出 .tmp_fetch/expand2-candidates.json / .tmp_fetch/expand2-failed.json
 */
import fs from 'fs'
import opencc from 'opencc-js'
import { newPoets, existingWorks } from './expand2-spec.mjs'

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
const AUTHOR_ALIAS = { 王士禛: '王士祯' }
async function collectLinks(author) {
  const q = encodeURIComponent(t2s(AUTHOR_ALIAS[author] || author))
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
  '张惠言|水调歌头 · 春日赋示杨生子掞': 'b735b4097bf5',
  '祝允明|首夏山中行吟': 'd2465cdac13a',
  '徐渭|题葡萄图': '0b5697fbae9c',
  '贺铸|踏莎行 · 杨柳回塘': '6e82b4129347',
  '元好问|论诗三十首 · 其一': '6e63ab5e275c',
  '王士禛|题秋江独钓图': '32c4c7921ebe',
  '王士禛|真州绝句五首 · 其四': '1eaa0ce953db',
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
  '楚狂接舆|凤歌': {
    webTitle: '楚狂接舆歌',
    lines: [
      '凤兮凤兮！何德之衰？',
      '往者不可谏，来者犹可追。',
      '已而已而！今之从政者殆而！',
    ],
    notes:
      '凤兮凤兮：以凤鸟讽喻孔子，凤鸟非梧桐不栖，喻有道则现、无道则隐。\n何德之衰：感叹凤鸟（喻孔子）为何来到德衰的乱世。\n往者不可谏：过去的已无法挽回。\n来者犹可追：未来的还来得及。\n已而已而：算了吧算了吧。\n殆而：危险啊。',
    appreciation:
      '此歌载于《论语·微子》。接舆佯狂避世，歌过孔子车前：以凤喻人，两句惊叹暗含惋惜——天下无道，凤德已衰；"往者不可谏，来者犹可追"劝孔子放下不可为的过去、保全可追的未来；末句直斥时政之危。寥寥三句，既见乱世中隐者的清醒，也见其对孔子知其不可而为之的复杂态度。李白"我本楚狂人，凤歌笑孔丘"即用此典，一首歌谣遂成千古隐逸文化的符号。',
  },
  '先秦歌谣|越人歌': {
    webTitle: '越人歌',
    lines: [
      '今夕何夕兮，搴舟中流。',
      '今日何日兮，得与王子同舟。',
      '蒙羞被好兮，不訾诟耻。',
      '心几烦而不绝兮，得知王子。',
      '山有木兮木有枝，心悦君兮君不知。',
    ],
    notes:
      '搴舟：犹言荡舟。搴，拔。\n被好：被，同"披"，覆盖；谓承蒙错爱。\n不訾诟耻：不因卑微而遭非议为耻。\n心几烦：几，同"机"；心绪纷乱。\n王子：指楚王母弟鄂君子皙。\n山有木兮木有枝：以木有枝起兴；"枝"谐"知"。',
    appreciation:
      '《越人歌》载于刘向《说苑·善说》，是春秋时期越人船夫向楚王子皙献歌、经翻译保存下来的楚地民歌，被誉为中国最早的译诗。歌以"今夕何夕""今日何日"的复沓设问写与王子同舟的激动，继而感激王子不以卑微为耻，末二句以"山有木兮木有枝"起兴，借"枝"与"知"谐音双关，把含蓄深挚的倾慕托出而不露痕迹。其"兮"字句式与比兴手法直接开启了楚辞，是楚文化交融的见证。',
  },
  '杜秋娘|金缕衣': {
    webTitle: '金缕衣',
    lines: [
      '劝君莫惜金缕衣，劝君惜取少年时。',
      '花开堪折直须折，莫待无花空折枝。',
    ],
    notes:
      '金缕衣：缀有金线的华美衣服，比喻荣华富贵。\n惜取：珍惜。\n堪：可以，能够。\n直须：尽管。\n莫待：不要等到。',
    appreciation:
      '这是中唐时的一首流行歌词，相传为镇海节度使李锜侍妾杜秋娘所唱（见杜牧《杜秋娘诗》自注），作者已不可考。全诗用"莫负好时光"一意贯之：前两句一否定一肯定——莫惜富贵之物，惜取少年时光；后两句以花开堪折作比，回环复沓而旋律流转。"花开堪折直须折，莫待无花空折枝"遂成劝惜光阴的千古名句，语浅意深，至今传诵不衰。',
  },
  '苏曼殊|春雨': {
    webTitle: '本事诗十首 · 春雨楼头尺八箫',
    lines: [
      '春雨楼头尺八箫，何时归看浙江潮？',
      '芒鞋破钵无人识，踏过樱花第几桥？',
    ],
    notes:
      '尺八：竹制竖吹乐器，唐代由华传入日本，声呜咽。\n浙江潮：钱塘江潮，代指故乡。\n芒鞋破钵：僧人行装。\n樱花：日本樱花，点明身在东瀛。',
    appreciation:
      '此诗为苏曼殊旅居日本时所作《本事诗》中名篇。春雨楼头、呜咽尺八，异乡之音勾起故国之思，一句"何时归看浙江潮"直抒归意；后两句自画行脚僧像——芒鞋破钵无人识，踏过樱花第几桥，落魄漂泊中带着凄美与自嘲。身世飘零、家国忧思与僧人身份交织，二十八字而情深无限，是其"清丽哀婉"诗风的代表。',
  },
  '林徽因|你是人间的四月天': {
    webTitle: '你是人间的四月天',
    lines: [
      '我说你是人间的四月天；',
      '笑响点亮了四面风；轻灵',
      '在春的光艳中交舞着变。',
      '',
      '你是四月早天里的云烟，',
      '黄昏吹着风的软，星子在',
      '无意中闪，细雨点洒在花前。',
      '',
      '那轻，那娉婷，你是，鲜妍',
      '百花的冠冕你戴着，你是',
      '天真，庄严，你是夜夜的月圆。',
      '',
      '雪化后那片鹅黄，你像；新鲜',
      '初放芽的绿，你是；柔嫩喜悦',
      '水光浮动着你梦期待中白莲。',
      '',
      '你是一树一树的花开，是燕',
      '在梁间呢喃，——你是爱，是暖，',
      '是希望，你是人间的四月天！',
    ],
    appreciation:
      '此诗作于 1934 年，是林徽因最负盛名的诗篇。全诗以"人间的四月天"为核心意象，将笑响、云烟、星子、白莲、花开、呢喃之燕层层铺排，把所咏之"你"写成爱、暖与希望的化身。句式参差而音乐性极强，意象明丽轻盈，被誉为新月派诗歌美感的典范。诗前原题"一句爱的赞颂"，既可作情诗读，亦可解为对生命与美好事物的礼赞。',
  },
  '臧克家|老马': {
    webTitle: '老马',
    lines: [
      '总得叫大车装个够，',
      '它横竖不说一句话，',
      '背上的压力往肉里扣，',
      '它把头沉重地垂下！',
      '这刻不知道下刻的命，',
      '它有泪只往心里咽，',
      '眼里飘来一道鞭影，',
      '它抬起头望望前面。',
    ],
    appreciation:
      '《老马》作于 1932 年，是臧克家早期代表作。诗人不作直接控诉，只以白描刻画一匹装足重载、默默承受的老马：压力往肉里"扣"，泪往心里"咽"，鞭影飘来才"抬起头望望前面"。于极度的沉默与隐忍中，旧中国农民苦难深重而麻木坚韧的形象呼之欲出。闻一多盛赞其"没有一首不曾扎实地给人一些生命力"，此诗八行十六句，字字千钧。',
  },
  '臧克家|有的人': {
    webTitle: '有的人',
    lines: [
      '有的人活着，',
      '他已经死了；',
      '有的人死了，',
      '他还活着。',
      '',
      '有的人',
      '骑在人民头上："呵，我多伟大！"',
      '有的人',
      '俯下身子给人民当牛马。',
      '',
      '有的人',
      '把名字刻入石头，想"不朽"；',
      '有的人',
      '情愿作野草，等着地下的火烧。',
      '',
      '有的人',
      '他活着别人就不能活；',
      '有的人',
      '他活着为了多数人更好地活。',
      '',
      '骑在人民头上的',
      '人民把他摔垮；',
      '给人民当牛马的',
      '人民永远记住他！',
      '',
      '把名字刻入石头的',
      '名字比尸首烂得更早；',
      '只要春风吹到的地方',
      '到处是青青的野草。',
      '',
      '他活着别人就不能活的人，',
      '他的下场可以看到；',
      '他活着为了多数人更好地活着的人，',
      '群众把他抬举得很高，很高。',
    ],
    appreciation:
      '此诗作于 1949 年，副题为"纪念鲁迅有感"，是为纪念鲁迅逝世十三周年而作。全诗以两组"有的人"贯穿：前四行以生死悖论开篇，惊警起势；中间三节以"骑在人民头上"与"俯身当牛马"等鲜明对照展开，暗用鲁迅"俯首甘为孺子牛""愿乞丐与我的心一同"等诗意；后三节写两种结局的报应。对比犀利，爱憎分明，"他活着为了多数人更好地活着的人，群众把他抬举得很高，很高"成为评价人物历史地位的传世格言。',
  },
  '余光中|乡愁': {
    webTitle: '乡愁',
    lines: [
      '小时候，',
      '乡愁是一枚小小的邮票，',
      '我在这头，',
      '母亲在那头。',
      '',
      '长大后，',
      '乡愁是一张窄窄的船票，',
      '我在这头，',
      '新娘在那头。',
      '',
      '后来啊，',
      '乡愁是一方矮矮的坟墓，',
      '我在外头，',
      '母亲在里头。',
      '',
      '而现在，',
      '乡愁是一湾浅浅的海峡，',
      '我在这头，',
      '大陆在那头。',
    ],
    appreciation:
      '《乡愁》作于 1972 年，是余光中流传最广的诗。全诗以时间推移为线，邮票、船票、坟墓、海峡四个意象层层递进：少年思母、青年念妻、中年丧母，直至暮年隔海望乡——个人离愁步步升华为家国之思。"我在这头……在那头"四段回环，语言至浅而情至深，"一湾浅浅的海峡"把地理的浅与历史的痛对举，成为两岸同胞共同的情感记忆。',
  },
  '北岛|回答': {
    webTitle: '回答',
    lines: [
      '卑鄙是卑鄙者的通行证，',
      '高尚是高尚者的墓志铭，',
      '看吧，在那镀金的天空中，',
      '飘满了死者弯曲的倒影。',
      '',
      '冰川纪过去了，',
      '为什么到处都是冰凌？',
      '好望角发现了，',
      '为什么死海里千帆相竞？',
      '',
      '我来到这个世界上，',
      '只带着纸、绳索和身影，',
      '为了在审判前，',
      '宣读那些被判决的声音。',
      '',
      '告诉你吧，世界',
      '我——不——相——信！',
      '纵使你脚下有一千名挑战者，',
      '那就把我算作第一千零一名。',
      '',
      '我不相信天是蓝的，',
      '我不相信雷的回声，',
      '我不相信梦是假的，',
      '我不相信死无报应。',
      '',
      '如果海洋注定要决堤，',
      '就让所有的苦水都注入我心中，',
      '如果陆地注定要上升，',
      '就让人类重新选择生存的峰顶。',
      '',
      '新的转机和闪闪星斗，',
      '正在缀满没有遮拦的天空。',
      '那是五千年的象形文字，',
      '那是未来人们凝视的眼睛。',
    ],
    appreciation:
      '《回答》写于 1976 年前后，是朦胧诗最具反抗精神的代表作。开篇两句以悖论式判词撕开虚伪的秩序，"镀金的天空"飘满"死者弯曲的倒影"，冷峻如刀。中段连用设问质询历史的荒谬，"我——不——相——信"四个顿断的字，是怀疑精神的最高音，也是一代人的青春宣言。结尾转出"新的转机和闪闪星斗"，于绝望处竖起希望——五千年的象形文字与未来人们的凝视，把个体的抗争接到民族的命脉上。此诗标志着中国当代诗歌由颂歌向独立人格之声的历史转折。',
  },
  '顾城|一代人': {
    webTitle: '一代人',
    lines: [
      '黑夜给了我黑色的眼睛',
      '我却用它寻找光明',
    ],
    appreciation:
      '《一代人》作于 1979 年，全诗仅两行十八字，却是朦胧诗中流传最广的绝唱。"黑夜"喻一段扭曲的历史，"黑色的眼睛"既是这黑夜的烙印，也是觉醒的器官——被黑暗造就的一代人，偏要用这双眼睛去寻找光明。意象的悖论完成了时代与个人的辩证，以极简抵达极深，被誉为"用一代人的眼睛写成的一代人的史诗"。',
  },
  '顾城|远和近': {
    webTitle: '远和近',
    lines: [
      '你，',
      '一会看我，',
      '一会看云。',
      '',
      '我觉得，',
      '你看我时很远，',
      '你看云时很近。',
    ],
    appreciation:
      '这是顾城最短的诗之一，五行写尽人际关系的微妙隔膜：物理距离与心理距离的反差——你看云时很近（自然之心相接），你看我时很远（人与人之间的戒备与疏离）。全诗没有任何解释，只在"我"的感觉里悬置一个凉意彻骨的事实，以童话般的口吻道出成人世界的孤独，是其"童话诗人"气质的典型体现。',
  },
  '舒婷|致橡树': {
    webTitle: '致橡树',
    lines: [
      '我如果爱你——',
      '绝不像攀援的凌霄花，',
      '借你的高枝炫耀自己；',
      '我如果爱你——',
      '绝不学痴情的鸟儿，',
      '为绿荫重复单调的歌曲；',
      '也不止像泉源，',
      '常年送来清凉的慰藉；',
      '也不止像险峰，',
      '增加你的高度，衬托你的威仪。',
      '甚至日光，',
      '甚至春雨。',
      '不，这些都还不够！',
      '我必须是你近旁的一株木棉，',
      '作为树的形象和你站在一起。',
      '',
      '根，紧握在地下，',
      '叶，相触在云里。',
      '每一阵风过，',
      '我们都互相致意，',
      '但没有人',
      '听懂我们的言语。',
      '你有你的铜枝铁干，',
      '像刀，像剑，',
      '也像戟；',
      '我有我红硕的花朵，',
      '像沉重的叹息，',
      '又像英勇的火炬。',
      '',
      '我们分担寒潮、风雷、霹雳；',
      '我们共享雾霭、流岚、虹霓。',
      '仿佛永远分离，',
      '却又终身相依。',
      '这才是伟大的爱情，',
      '坚贞就在这里：',
      '爱——',
      '不仅爱你伟岸的身躯，',
      '也爱你坚持的位置，足下的土地。',
    ],
    appreciation:
      '《致橡树》作于 1977 年，是新时期女性意识觉醒的诗性宣言。诗人连用凌霄花、痴情鸟、泉源、险峰、日光、春雨六个意象逐一否定依附式、奉献式的旧爱情观，然后以"我必须是你近旁的一株木棉，作为树的形象和你站在一起"确立独立平等的新爱情观：根握于地、叶触于云，分担寒潮也共享虹霓。木棉与橡树的并立，把爱情写成两个完整人格的相知相守，"不仅爱你伟岸的身躯，也爱你坚持的位置，足下的土地"更把爱推向对理想与信念的认同。此诗收入多种教材，影响了几代人的爱情观。',
  },
  '海子|面朝大海，春暖花开': {
    webTitle: '面朝大海，春暖花开',
    lines: [
      '从明天起，做一个幸福的人',
      '喂马、劈柴，周游世界',
      '从明天起，关心粮食和蔬菜',
      '我有一所房子，面朝大海，春暖花开',
      '',
      '从明天起，和每一个亲人通信',
      '告诉他们我的幸福',
      '那幸福的闪电告诉我的',
      '我将告诉每一个人',
      '',
      '给每一条河每一座山取一个温暖的名字',
      '陌生人，我也为你祝福',
      '愿你有一个灿烂的前程',
      '愿你有情人终成眷属',
      '愿你在尘世获得幸福',
      '我只愿面朝大海，春暖花开',
    ],
    appreciation:
      '此诗作于 1989 年 1 月，距海子离世仅两个多月，是他最温暖也最令人怅然的作品。全诗三次以"从明天起"起兴：喂马劈柴、关心粮食蔬菜、为山水命名、为陌生人祝福，把尘世幸福写得具体而明亮。但"明天"的反复延宕与末句"我只愿面朝大海，春暖花开"的退守，泄露了诗人与尘世幸福的距离——愿人人得到幸福，而自己只愿守着大海与花开的想象。明亮的表层与深藏的孤独互为表里，使这首诗成为当代诗歌中最动人的谜。',
  },
  '卞之琳|断章': {
    webTitle: '断章',
    lines: [
      '你站在桥上看风景，',
      '看风景人在楼上看你。',
      '',
      '明月装饰了你的窗子，',
      '你装饰了别人的梦。',
    ],
    appreciation:
      '《断章》原是诗人长诗中的四行，独立成篇后成为卞之琳的代表作。诗以两组相对的视角构成一个回环结构：你以桥上人自居，却不知自己正是楼上看风景者眼中的风景；明月装饰你的窗，你又装饰了别人的梦。主与客、看与被看、装饰与被装饰，在相对中流转，把"万物互为主宾"的哲思凝为四行透明如水晶的诗。语淡而味永，是智性诗的典范。',
  },
  '冯至|蛇': {
    webTitle: '蛇',
    lines: [
      '我的寂寞是一条蛇，',
      '冰冷地没有言语，',
      '姑娘，你万一梦到它时，',
      '千万啊，莫要悚惧！',
      '',
      '它是我忠诚的侣伴，',
      '心里害着热烈的乡思：',
      '它在想着那茂密的草原——',
      '你头上的、浓郁的乌丝。',
      '',
      '它月光一般轻轻地',
      '从你那儿潜潜走过；',
      '为我把你的梦境衔了来，',
      '像一只绯红的花朵。',
    ],
    appreciation:
      '《蛇》作于 1926 年，收入诗集《昨日之歌》，鲁迅因此称冯至为"中国最为杰出的抒情诗人"。诗人以蛇喻寂寞——冰冷无言却忠实地怀恋，把"乡思"暗渡为对姑娘的思念，草原与乌丝的联想奇警而妥帖；末节蛇衔来梦境"像一只绯红的花朵"，冷意象中绽出暖色。全诗化恐怖为深情，克制而热烈，开中国现代抒情诗尚智性与含蓄一路的先声。',
  },
  '穆旦|赞美': {
    webTitle: '赞美',
    lines: [
      '走不尽的山峦的起伏，河流和草原，',
      '数不尽的密密的村庄，鸡鸣和狗吠，',
      '接连在原是荒凉的亚洲的土地上，',
      '在野草的茫茫中呼啸着干燥的风，',
      '在低压的暗云下唱着单调的东流的水，',
      '在忧郁的森林里有无数埋藏的年代。',
      '它们静静地和我拥抱：',
      '说不尽的故事是说不尽的灾难，沉默的',
      '是爱情，是在天空飞翔的鹰群，',
      '是干枯的眼睛期待着泉涌的热泪，',
      '当不移的灰色的行列在遥远的天际爬行；',
      '当所有粉饰的、虚假的、自鸣得意的',
      '都已过去，一个民族已经起来。',
      '',
      '一个农夫，他粗糙的身躯移动',
      '在田野中，他是一个女人的孩子，',
      '许多孩子的父亲，',
      '多少朝代在他的身边升起又降落了',
      '而把希望和失望压在他身上，',
      '而他永远无言地跟在犁后旋转，',
      '翻起同样的泥土溶解过他祖先的，',
      '是同样的受难的形象凝固在路旁',
      '多少年的欢欣、失望、抚慰与创痕，',
      '多少年来他已不能在自己的土地上',
      '站立——一个民族已经起来。',
      '',
      '一样的是这悠久的年代的风，',
      '一样的是从这倾圮的屋檐下散开的',
      '无尽的呻吟和寒冷，',
      '它飞翔在孤独的雪松的尖顶上，',
      '它歌唱在无边的干燥的天空下，',
      '它呜咽在暴风雨里的河流之间，',
      '当它以雷霆轰击着大地，',
      '一个民族已经起来。一个民族已经起来。',
    ],
    appreciation:
      '《赞美》写于 1941 年抗战最艰难的岁月，是穆旦的代表作。诗人以繁复密集的长句铺展苦难的亚洲土地——山峦、村庄、干燥的风、东流的水、埋藏的年代，然后让"一个民族已经起来"作为副歌反复轰响，把灾难与新生铸成一个声音。第二节聚焦无言的农夫：朝代升降、希望失望都压在他身上，而他"永远无言地跟在犁后旋转"——这正是民族沉默而坚韧的脊梁。全诗一反旧诗的圆润，以现代主义的滞重语法承载宏大悲悯，被誉为"民族危亡年代的庄严史诗"。',
  },
  '何其芳|预言': {
    webTitle: '预言',
    lines: [
      '这一个心跳的日子终于来临！',
      '呵，你夜的叹息似的渐近的足音',
      '我听得清不是林叶和夜风私语，',
      '麋鹿驰过苔径的细碎的蹄声！',
      '告诉我，用你银铃的歌声告诉我，',
      '你是不是预言中的年轻的神？',
      '',
      '你一定来自那温郁的南方，',
      '告诉我那儿的月色，那儿的日光，',
      '告诉你春风怎样吹开百花，',
      '燕子是怎样痴恋着绿杨。',
      '我将合眼睡在你如梦的歌声里，',
      '那温暖我似乎记得，又似乎遗忘。',
      '',
      '请停下，停下你疲劳的奔波，',
      '进来，这儿有虎皮的褥你坐！',
      '让我烧起每一个秋天拾来的落叶，',
      '听我低低地唱起我自己的歌。',
      '那歌声将火光一样沉郁又高扬，',
      '火光一样将我的一生诉说。',
      '',
      '不要前行！前面是无边的森林，',
      '古老的树现着野兽一样的斑纹，',
      '半生半死的藤蟒一样交缠着，',
      '密叶里漏不下一颗星星。',
      '你将怯怯地不敢放下第二步，',
      '当你听见了第一步空寥的回声。',
      '',
      '一定要走吗？请等我和你同行！',
      '我的脚知道每一条平安的路径，',
      '我可以不停地唱着忘倦的歌，',
      '再给你，再给你手的温存。',
      '当夜的浓黑遮断了我们，',
      '你可以不转眼地望着我的眼睛。',
      '',
      '我激动的歌声你竟不听，',
      '你的脚竟不为我的颤抖暂停！',
      '像静穆的微风飘过这黄昏里，',
      '消失了，消失了你骄傲的足音！',
      '呵，你终于如预言中所说的无语而来，',
      '无语而去了吗，年轻的神？',
    ],
    appreciation:
      '《预言》作于 1931 年，是何其芳早期唯美诗风的代表。全诗六节以与"年轻的神"的对话展开：诗人先是狂喜地辨认足音、悬想神来自温郁的南方，继而恳求神停下小坐、烧落叶唱歌，进而力陈前路森林之险、愿与同行，末节神终于"无语而来，无语而去"——梦幻破灭，余音怅惘。"预言中的年轻的神"既可解作爱情的幻影，也可解作一切可望不可即的美与理想。意象瑰丽、音韵婉转如月下溪流，是"汉园三诗人"时期最晶莹的篇章。',
  },
  '汪国真|热爱生命': {
    webTitle: '热爱生命',
    lines: [
      '我不去想是否能够成功',
      '既然选择了远方',
      '便只顾风雨兼程',
      '',
      '我不去想能否赢得爱情',
      '既然钟情于玫瑰',
      '就勇敢地吐露真诚',
      '',
      '我不去想身后会不会袭来寒风冷雨',
      '既然目标是地平线',
      '留给世界的只能是背影',
      '',
      '我不去想未来是平坦还是泥泞',
      '只要热爱生命',
      '一切，都在意料中',
    ],
    appreciation:
      '《热爱生命》是汪国真的成名作与代表作。四节诗皆以"我不去想"起、以"既然"转：成功与远方、爱情与玫瑰、寒雨与地平线、泥泞与意料中——把人生四大命题写成了掷地有声的决断。"便只顾风雨兼程""留给世界的只能是背影"以格言式的明快节奏，道出不为结果所缚、只问执着前行的人生态度。语言浅白而真诚，正是它风靡九十年代、成为一代青年座右铭的原因。',
  },
  '席慕蓉|一棵开花的树': {
    webTitle: '一棵开花的树',
    lines: [
      '如何让你遇见我',
      '在我最美丽的时刻',
      '',
      '为这',
      '我已在佛前求了五百年',
      '求它让我们结一段尘缘',
      '',
      '佛于是把我化作一棵树',
      '长在你必经的路旁',
      '',
      '阳光下慎重地开满了花',
      '朵朵都是我前世的盼望',
      '',
      '当你走近请你细听',
      '那颤抖的叶是我等待的热情',
      '',
      '而当你终于无视地走过',
      '在你身后落了一地的',
      '朋友啊那不是花瓣',
      '是我凋零的心',
    ],
    appreciation:
      '《一棵开花的树》是席慕蓉流传最广的情诗。诗人以"佛前求了五百年"的想象为爱情设置一个虔诚的前史，再把自己化作一棵长在你必经路旁的树——"阳光下慎重地开满了花"，一个"慎重"写尽等待的珍重；然而你"终于无视地走过"，满地花瓣原是"我凋零的心"。求而不得的怅惘、倾尽全部的深情与落空的凄美，在平易的语言里交织成动人的悲喜剧。此诗常被误读为单恋之苦，诗人自言所写本是"对自然的感谢"——正因其多义，才人人得以把自己放进诗中。',
  },
  '食指|相信未来': {
    webTitle: '相信未来',
    lines: [
      '当蜘蛛网无情地查封了我的炉台',
      '当灰烬的余烟叹息着贫困的悲哀',
      '我依然固执地铺平失望的灰烬',
      '用美丽的雪花写下：相信未来',
      '',
      '当我的紫葡萄化为深秋的露水',
      '当我的鲜花依偎在别人的情怀',
      '我依然固执地用凝霜的枯藤',
      '在凄凉的大地上写下：相信未来',
      '',
      '我要用手指那涌向天边的排浪',
      '我要用手掌那托住太阳的大海',
      '摇曳着曙光那枝温暖漂亮的笔杆',
      '用孩子的笔体写下：相信未来',
      '',
      '我之所以坚定地相信未来',
      '是我相信未来人们的眼睛',
      '她有拨开历史风尘的睫毛',
      '她有看透岁月篇章的瞳孔',
      '',
      '不管人们对于我们腐烂的皮肉',
      '那些迷途的惆怅、失败的苦痛',
      '是寄予感动的热泪、深切的同情',
      '还是给以轻蔑的微笑、辛辣的嘲讽',
      '',
      '我坚信人们对于我们的脊骨',
      '那无数次的探索、迷途、失败和成功',
      '一定会给予热情、客观、公正的评定',
      '是的，我焦急地等待着他们的评定',
      '',
      '朋友，坚定地相信未来吧',
      '相信不屈不挠的努力',
      '相信战胜死亡的年轻',
      '相信未来、热爱生命',
    ],
    appreciation:
      '《相信未来》写于 1968 年，在知识青年中手抄流传，食指因此被尊为"新诗潮诗歌第一人"。诗以三段"当……"的绝境起笔——蛛网封炉、灰烬叹息、紫葡萄化露——而"我依然固执地"用雪花、枯藤、孩子的笔体一遍遍写下"相信未来"，在荒芜中竖起精神的地标。后四节从个体的固执转向对历史公正的信念：相信未来人们的眼睛会拨开风尘、看透岁月，会给"我们的脊骨"以客观评定。末节直接呼唤朋友坚定相信未来，"相信战胜死亡的年轻"成为穿越时代的青春遗言。',
  },
  '陈毅|青松': {
    webTitle: '青松',
    lines: [
      '大雪压青松，青松挺且直。',
      '要知松高洁，待到雪化时。',
    ],
    appreciation:
      '《青松》为陈毅《冬夜杂咏》组诗之首篇，作于 1960 年前后国内国际困难时期。前两句直陈其事：大雪高压之下，青松挺直不屈；后两句宕开一笔——欲见松之高洁，须待雪化之时。以松言志，既写共产党人顶住重压的风骨，也暗喻一时的困厄终将消融。二十字干净有力，是当代旧体诗中家喻户晓的名篇。',
  },
  '陈毅|梅岭三章 · 其一': {
    webTitle: '梅岭三章 · 其一',
    lines: [
      '断头今日意如何？',
      '创业艰难百战多。',
      '此去泉台招旧部，',
      '旌旗十万斩阎罗。',
    ],
    notes:
      '断头：指牺牲。\n泉台：泉下，阴间。\n旧部：从前的部下，指牺牲的红军将士。\n旌旗十万：指浩浩荡荡的队伍。\n阎罗：阎王，此喻反动统治者。',
    appreciation:
      '1936 年冬，红军主力长征后，陈毅在梅岭被国民党军围困二十余日，自料难免，写此绝笔诗藏于衣内。第一章设想身死之后犹要在泉台召集旧部、率十万旌旗斩杀阎罗——把赴死写得像出征一样豪迈，革命到底的意志穿透生死。小序"虑不得脱，得诗三首留衣底"，临难从容，气贯长虹，被誉为陈毅诗词的压卷之作。',
  },
  '叶挺|囚歌': {
    webTitle: '囚歌',
    lines: [
      '为人进出的门紧锁着，',
      '为狗爬出的洞敞开着，',
      '一个声音高叫着：',
      '爬出来吧，给你自由！',
      '我渴望自由，',
      '但我深深地知道——',
      '人的身躯怎能从狗洞子里爬出！',
      '',
      '我希望有一天，',
      '地下的烈火，',
      '将我连这活棺材一齐烧掉，',
      '我应该在烈火与热血中得到永生！',
    ],
    appreciation:
      '皖南事变后，新四军军长叶挺被囚于重庆狱中，面对"爬出来吧，给你自由"的诱惑，写下此诗明志。全诗以"门"与"洞"的强烈对比开篇：人进出的门紧锁，狗爬出的洞敞开——所谓"自由"原来是屈膝者的通行证。"人的身躯怎能从狗洞子里爬出"一声断喝，是中国军人气节的诗化宣言；末段以地火焚毁"活棺材"、在烈火与热血中"得到永生"作结，视死如归，掷地有声。此诗由狱友传抄而广为流传，成为革命气节教育的经典文本。',
  },
}

for (const task of tasks) {
  // 逐诗人落盘防中断
  const flush = () => {
    fs.writeFileSync('.tmp_fetch/expand2-candidates.json', JSON.stringify(candidates, null, 2), 'utf8')
    fs.writeFileSync('.tmp_fetch/expand2-failed.json', JSON.stringify(failed, null, 2), 'utf8')
  }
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
    // 词牌兜底：spec 标题含副标题时，按词牌名（·前部分）匹配网页标题，再由 probe 选篇
    if (!ids.length && w.title.includes('·')) {
      const tiaopai = norm(w.title.split('·')[0])
      if (tiaopai) {
        for (const [t, id] of links) {
          const wtp = norm(t.split('·')[0])
          if (wtp && wtp === tiaopai) ids.push({ id, t, score: 2 })
        }
      }
    }
    if (!ids.length) {
      failed.push({ poetName: task.poetName, title: w.title, reason: `列表无匹配(${links.size}首)` })
      continue
    }
    let picked = null
    for (const cand of ids.slice(0, 8)) {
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
        ok = flat.includes(pr)
        if (!ok && flat.length >= pr.length) {
          // 全文范围近似匹配（页面可能带序文在正文之前）
          for (let start = 0; start <= flat.length - pr.length; start++) {
            const win = flat.slice(start, start + pr.length)
            const diff = [...win].filter((c, i) => c !== pr[i]).length
            if (diff <= 2) {
              ok = true
              break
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
  flush()
}

fs.writeFileSync('.tmp_fetch/expand2-candidates.json', JSON.stringify(candidates, null, 2), 'utf8')
fs.writeFileSync('.tmp_fetch/expand2-failed.json', JSON.stringify(failed, null, 2), 'utf8')
console.log(`\n抓取完成: 成功 ${candidates.length} / 失败 ${failed.length}`)
if (failed.length) {
  for (const f of failed) console.log('  ✗ ' + f.poetName + ' | ' + f.title + ' | ' + f.reason)
}
