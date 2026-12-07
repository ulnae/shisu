/**
 * 唐、宋数据扩充脚本
 * 数据源：chinese-poetry 数据集（本地 raw-data/chinese-poetry-master/）
 *   - 全唐诗 poet.tang.*.json（繁体）
 *   - 宋诗 poet.song.*.json（繁体）
 *   - 宋词 ci.song.*.json（简体）
 * 合并策略：按标题（必要时按正文）匹配；与手工数据按标题去重；
 *   数据集条目注释为客观出处说明，赏析留空；个别数据集未收的名篇手工补写。
 * 输出：更新 docs/.vitepress/data/dynasties/tang.mjs / song.mjs 单文件
 * 运行：node scripts/import-tangsong.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import tangRaw from '../docs/.vitepress/data/dynasties/tang.mjs'
import songRaw from '../docs/.vitepress/data/dynasties/song.mjs'

const BASE = 'raw-data/chinese-poetry-master'
const loadPool = (dir, prefix) => {
  const pool = []
  for (const f of fs.readdirSync(path.join(BASE, dir))) {
    if (!f.startsWith(prefix)) continue
    pool.push(...JSON.parse(fs.readFileSync(path.join(BASE, dir, f), 'utf8')))
  }
  return pool
}
const tangPool = loadPool('全唐诗', 'poet.tang')
const songshiPool = loadPool('全唐诗', 'poet.song')
const ciPool = loadPool('宋词', 'ci.song')
console.log('数据集载入：唐诗', tangPool.length, '宋诗', songshiPool.length, '宋词', ciPool.length)

const norm = (t) => String(t).replace(/\s+/g, '').replace(/[（）()·・]/g, '')
const stripSuffix = (t) => t.replace(/\s*[其一二三四五六七八九十]+$/, '').trim()

const NOTE_TANG = '据 chinese-poetry 数据集《全唐诗》收录（繁体原貌）'
const NOTE_SONGSHI = '据 chinese-poetry 数据集《宋诗》收录（繁体原貌）'
const NOTE_CI = '据 chinese-poetry 数据集《宋词》收录'
const SRC_DS = 'chinese-poetry 数据集'

/** 按体裁推断：词 / 绝句 / 律诗 / 古体 */
function inferGenre(item) {
  const lines = item.paragraphs.map((l) => String(l).trim()).filter(Boolean)
  const first = (lines[0] || '').replace(/[，。、！？；：,.!?;:]/g, '')
  const wuqi = first.length <= 5
  if (lines.length <= 4) return wuqi ? '五言绝句' : '七言绝句'
  if (lines.length <= 8) return wuqi ? '五言律诗' : '七言律诗'
  return wuqi ? '五言古诗' : '七言古诗'
}

let seq = 0
const unmatched = []
const imported = []

/** 在数据池中查找单条 */
function findItem(pool, authors, pat, content) {
  for (const name of authors) {
    let hits = pool.filter((p) => p.author === name && pat.test(norm(p.title || p.rhythmic)))
    if (content) hits = hits.filter((p) => p.paragraphs.join('').match(content))
    if (hits.length) return hits[0]
  }
  return null
}

/** 迁入一条到目标诗人 */
function importOne(poet, pool, authors, item, prefixSeq = true) {
  const existing = new Set(poet.works.map((w) => norm(w.title)))
  const display = item.t
  if (existing.has(norm(display))) return
  const work = {
    id: `${poet.id}-${String(++seq).padStart(3, '0')}`,
    title: display,
    genre: item.g || inferGenre(item),
    text: item.paragraphs.map((l) => String(l).trim()).filter(Boolean),
    notes: item.notes,
    appreciation: item.appr || '',
    source: item.src || SRC_DS
  }
  poet.works.push(work)
  imported.push(`${poet.name}《${display}》`)
}

/** 从数据集迁入：找不到时报缺 */
function pick(poet, pool, authors, cfg) {
  const item = findItem(pool, authors, cfg.p, cfg.c)
  if (!item) {
    unmatched.push(`${poet.name} [${cfg.p}] ${cfg.c || ''}`)
    return
  }
  importOne(poet, pool, authors, {
    t: cfg.t,
    g: cfg.g,
    paragraphs: item.paragraphs,
    notes: cfg.notes,
    appr: cfg.appr,
    src: cfg.src
  })
}

/** 手工补写条目（数据集未收） */
function manual(poet, cfg) {
  const existing = new Set(poet.works.map((w) => norm(w.title)))
  if (existing.has(norm(cfg.t))) return
  const work = {
    id: `${poet.id}-m${String(++seq).padStart(3, '0')}`,
    title: cfg.t,
    genre: cfg.g,
    text: cfg.text,
    notes: cfg.notes,
    appreciation: cfg.appr || '',
    source: cfg.src || '手工补录'
  }
  poet.works.push(work)
  imported.push(`${poet.name}《${cfg.t}》〔手工〕`)
}

// ============ 唐朝 ============
const P_TANG = (tang, poets) => {
  // ---- 既有诗人补名篇 ----
  const lb = poets.find((p) => p.id === 'li-bai')
  const LBA = ['李白']
  pick(lb, tangPool, LBA, { t: '蜀道難', p: /^蜀道難$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '行路難三首 · 其一', p: /^行路難三首一$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '月下獨酌四首 · 其一', p: /^月下獨酌四首一$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '望廬山瀑布', p: /^望廬山瀑布水二首二$/, c: /飛流直下三千尺/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '早發白帝城', p: /^早發白帝城$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '黃鶴樓送孟浩然之廣陵', p: /^黃鶴樓送孟浩然之廣陵$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '送友人', p: /^送友人$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '望天門山', p: /^望天門山$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '峨眉山月歌', p: /^峨眉山月歌$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '宣州謝朓樓餞別校書叔雲', p: /^宣州謝朓樓餞別校書叔雲$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '清平調三首 · 其一', p: /^清平調一$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '贈汪倫', p: /^贈汪倫$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '客中行', p: /^客中行$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '獨坐敬亭山', p: /^獨坐敬亭山$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '春夜洛城聞笛', p: /^春夜洛城聞笛$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '長干行二首 · 其一', p: /^長干行二首一$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '玉階怨', p: /^玉階怨$/, notes: NOTE_TANG })
  pick(lb, tangPool, LBA, { t: '聽蜀僧濬彈琴', p: /^聽蜀僧濬彈琴$/, notes: NOTE_TANG })

  const df = poets.find((p) => p.id === 'du-fu')
  const DFA = ['杜甫']
  pick(df, tangPool, DFA, { t: '望嶽', p: /^望嶽$/, c: /岱宗夫如何/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '石壕吏', p: /^石壕吏$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '新安吏', p: /^新安吏$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '潼關吏', p: /^潼關吏$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '新婚別', p: /^新婚別$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '垂老別', p: /^垂老別$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '無家別', p: /^無家別$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '聞官軍收河南河北', p: /^聞官軍收河南河北$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '蜀相', p: /^蜀相$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '春夜喜雨', p: /^春夜喜雨$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '客至', p: /^客至$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '絕句四首 · 其三', p: /^絕句四首三$/, c: /黃鸝鳴翠柳/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '旅夜書懷', p: /^旅夜書懷$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '月夜', p: /^月夜$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '贈衛八處士', p: /^贈衛八處士$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '江南逢李龜年', p: /^江南逢李龜年$/, notes: NOTE_TANG })
  pick(df, tangPool, DFA, { t: '八陣圖', p: /^八陣圖$/, notes: NOTE_TANG })

  const ww = poets.find((p) => p.id === 'wang-wei')
  const WWA = ['王維', '王维']
  pick(ww, tangPool, WWA, { t: '九月九日憶山東兄弟', p: /^九月九日憶山東兄弟$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '送元二使安西', p: /^渭城曲$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '使至塞上', p: /^使至塞上$/, c: /大漠孤煙直/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '竹里館', p: /^輞川集竹里館$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '辛夷塢', p: /^輞川集辛夷塢$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '鳥鳴澗', p: /^皇甫嶽雲溪雜題五首鳥鳴澗$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '終南山', p: /^終南山$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '觀獵', p: /^觀獵$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '酬張少府', p: /^酬張少府$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '積雨輞川莊作', p: /^積雨輞川莊作$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '渭川田家', p: /^渭川田家$/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '雜詩三首 · 其二', p: /^雜詩三首二$/, c: /君自故鄉來/, notes: NOTE_TANG })
  pick(ww, tangPool, WWA, { t: '送別', p: /^送別$/, c: /山中相送罷/, notes: NOTE_TANG })

  const bjy = poets.find((p) => p.id === 'bai-ju-yi')
  const BJYA = ['白居易']
  pick(bjy, tangPool, BJYA, { t: '長恨歌', p: /^長恨歌$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '錢塘湖春行', p: /^錢唐湖春行$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '暮江吟', p: /^暮江吟$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '觀刈麥', p: /^觀刈麥$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '大林寺桃花', p: /^大林寺桃花$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '問劉十九', p: /^問劉十九$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '憶江南 · 其一', p: /^雜曲歌辭憶江南一$/, notes: NOTE_TANG })
  pick(bjy, tangPool, BJYA, { t: '憶江南 · 其二', p: /^雜曲歌辭憶江南二$/, notes: NOTE_TANG })

  const lsy = poets.find((p) => p.id === 'li-shang-yin')
  const LSYA = ['李商隱', '李商隐']
  pick(lsy, tangPool, LSYA, { t: '無題', p: /^無題$/, c: /相見時難別亦難/, notes: NOTE_TANG })
  pick(lsy, tangPool, LSYA, { t: '無題二首 · 其一', p: /^無題二首一$/, c: /昨夜星辰昨夜風/, notes: NOTE_TANG })
  pick(lsy, tangPool, LSYA, { t: '嫦娥', p: /^常娥$/, notes: NOTE_TANG })
  pick(lsy, tangPool, LSYA, { t: '賈生', p: /^賈生$/, notes: NOTE_TANG })
  pick(lsy, tangPool, LSYA, { t: '馬嵬二首 · 其二', p: /^馬嵬二首二$/, c: /海外徒聞更九州/, notes: NOTE_TANG })

  const dm = poets.find((p) => p.id === 'du-mu')
  const DMA = ['杜牧']
  pick(dm, tangPool, DMA, { t: '江南春', p: /^江南春絕句$/, notes: NOTE_TANG })
  pick(dm, tangPool, DMA, { t: '過華清宮絕句三首 · 其一', p: /^過華清宮絕句三首一$/, notes: NOTE_TANG })
  pick(dm, tangPool, DMA, { t: '秋夕', p: /^秋夕$/, c: /輕羅小扇撲流螢/, notes: NOTE_TANG })
  pick(dm, tangPool, DMA, { t: '題烏江亭', p: /^題烏江亭$/, notes: NOTE_TANG })
  pick(dm, tangPool, DMA, { t: '寄揚州韓綽判官', p: /^寄揚州韓綽判官$/, notes: NOTE_TANG })
  manual(dm, {
    t: '清明', g: '七言绝句',
    text: ['清明時節雨紛紛，路上行人欲斷魂。', '借問酒家何處有？牧童遙指杏花村。'],
    notes: '此诗旧题杜牧作，然《樊川文集》未收，学界对其作者存疑。杏花村：一说在今安徽池州，一说在今山西汾阳。',
    appr: '这首诗的好处在于它把一次寻常的春日出游写成了完整的情绪曲线：雨纷纷——欲断魂——借问——遥指，场景一路推进，最后定格在杏花深处的酒旗上。杏花本身是春色，酒家是暖意，一问一指之间，愁绪忽然有了出口。全诗没有一个生僻字，却把天气、行人、酒家、春色组织成一幅完整的风俗画，难怪千年来传唱不衰。'
  })
  manual(dm, {
    t: '贈別二首 · 其二', g: '七言绝句',
    text: ['多情卻似總無情，唯覺樽前笑不成。', '蠟燭有心還惜別，替人垂淚到天明。'],
    notes: '此诗作于扬州离别之时。樽：酒杯。蠟燭有心：烛芯谐音"心"。垂泪：烛油下淌如泪。',
    appr: '离别时刻最难受的往往不是痛哭，而是想笑一笑体面告别却笑不出来——"多情卻似總無情，唯覺樽前笑不成"把这种尴尬写透了。后两句忽然转向蜡烛：烛芯仿佛有心，替人流泪到天明。诗人把自己的不舍移情于物，蜡泪成了人泪，一整夜的长明成了整夜的离愁。'
  })

  // ---- 节选替换为全文 ----
  replaceExcerpt(poets.find((p) => p.id === 'li-bai'), tangPool, LBA, /^夢遊天姥吟留別$/, '梦游天姥吟留别', '夢遊天姥吟留別', NOTE_TANG)
  replaceExcerpt(poets.find((p) => p.id === 'du-fu'), tangPool, DFA, /^茅屋爲秋風所破歌$/, '茅屋为秋风所破歌', '茅屋爲秋風所破歌', NOTE_TANG)
  patchPipaXing(poets.find((p) => p.id === 'bai-ju-yi'))

  // ---- 新增诗人 ----
  const addPoet = (arr, ...poets) => { for (const q of poets) if (!arr.some((p) => p.id === q.id)) arr.push(q) }
  addPoet(tang.poets,
    mkPoet('wang-bo', '王勃', '子安', '', '约 650 — 676 年', '初唐四杰之首', ['初唐四杰', '骈文', '神童'],
      [
        '王勃字子安，绛州龙门（今山西河津）人，出身儒学世家：祖父王通是隋末大儒，叔祖王绩是著名隐逸诗人。他六岁能文，被视为神童，十六岁应幽素科及第，授朝散郎，成为朝廷最年轻的命官。后因《檄英王鸡》一文触怒高宗被逐出王府。',
        '他是"初唐四杰"之首，与杨炯、卢照邻、骆宾王并称，一改齐梁以来绮靡纤弱的风气，开盛唐气象之先声。上元二年（675 年）他南下探父，途经洪州，即席写下《滕王阁序》，"落霞与孤鹜齐飞，秋水共长天一色"名动天下，被誉为千古第一骈文。次年渡海溺亡，惊悸而逝，年仅二十七岁。',
        '王勃的诗虽然存量不多，却篇篇清朗。《送杜少府之任蜀州》"海内存知己，天涯若比邻"把友情写出前所未有的开阔气象；五绝《山中》以长江之悲写羁旅之思，已见盛唐绝句的雏形。杨炯评价他"每有一文，海内惊瞻"——他的早逝，是中国文学史最痛惜的损失之一。'
      ],
      [
        { t: '送杜少府之任蜀州', p: /^杜少府之任蜀州$/, notes: NOTE_TANG, g: '五言律诗' },
        { t: '滕王閣詩', p: /^滕王閣$/, notes: NOTE_TANG, g: '七言古诗' },
        { t: '山中', p: /^山中$/, notes: NOTE_TANG }
      ]),
    mkPoet('he-zhi-zhang', '賀知章', '季真', '四明狂客 · 秘书外监', '约 659 — 744 年', '饮中八仙之首', ['状元', '绝句', '狂客'],
      [
        '賀知章字季真，越州永兴（今浙江杭州萧山）人，自号四明狂客、秘书外监。武则天证圣元年（695 年）状元及第，是浙江历史上第一位有记载的状元。此后官运亨通，历任礼部侍郎、秘书监、太子宾客等，八十六岁告老还乡，归隐镜湖。',
        '他性格旷达纵诞，晚年尤甚，自号"四明狂客"，遨游里巷，人称"饮中八仙"之首。杜甫《饮中八仙歌》写他"知章骑马似乘船，眼花落井水底眠"。他与李白一见如故，惊呼"子，谪仙人也"，解下金龟换酒痛饮——"金龟换酒"由此成为文坛佳话。',
        '贺知章的诗以绝句见长，清新洒脱，不事雕琢。《咏柳》"不知细叶谁裁出，二月春风似剪刀"把无形的风写成巧匠；《回乡偶书》"少小离家老大回"用最平淡的语气道尽岁月沧桑，千年来令每一个还乡人动容。'
      ],
      [
        { t: '詠柳', p: /^詠柳$/, notes: NOTE_TANG },
        { t: '回鄉偶書二首 · 其一', p: /^回鄉偶書二首一$/, notes: NOTE_TANG },
        { t: '回鄉偶書二首 · 其二', p: /^回鄉偶書二首二$/, notes: NOTE_TANG }
      ]),
    mkPoet('zhang-ruo-xu', '張若虛', '', '', '约 660 — 约 720 年', '孤篇横绝 · 吴中四士', ['吴中四士', '春江花月夜'],
      [
        '張若虛，扬州人，曾任兖州兵曹。与贺知章、张旭、包融并称"吴中四士"。他的生平事迹史书记载极少，存诗仅两首，却凭其中一首《春江花月夜》"孤篇横绝，竟为大家"（清末王闿运语），成就了文学史上最不可思议的传奇。',
        '《春江花月夜》本是南朝乐府旧题，多写艳情宫怨，张若虚却把它荡涤一新：以"江畔何人初见月？江月何年初照人？"的宇宙之问，把春、江、花、月、夜五种意象熔铸成一个澄澈的哲思世界。闻一多称它是"诗中的诗，顶峰上的顶峰"，并认为这首诗"替宫体诗赎清了百年的罪"。',
        '这首诗在唐代长期被冷落，直到明代才被重新发现，近现代地位持续攀升——它证明了诗歌评价的另一个维度：真正伟大的作品，可以超越自己所在的时代。'
      ],
      [
        { t: '春江花月夜', p: /^春江花月夜$/, notes: NOTE_TANG, g: '乐府 · 七言歌行' }
      ]),
    mkPoet('wang-chang-ling', '王昌齡', '少伯', '', '? — 约 757 年', '七绝圣手 · 诗家夫子', ['边塞诗', '七绝', '盛唐'],
      [
        '王昌齡字少伯，京兆长安（今陕西西安）人。早年贫贱，三十岁左右中进士，又登博学宏词科，历任汜水尉、校书郎等职，后因事被贬岭南，再贬为龙标尉，世称"王龙标"。李白闻其被贬，写下"我寄愁心与明月，随风直到夜郎西"。安史之乱中还乡，途中被刺史闾丘晓杀害，死得极其冤屈。',
        '他与孟浩然、李白、王之涣、岑参等均有深交，是盛唐交游最广的诗人之一。七绝成就冠绝一时，被誉为"七绝圣手"，又因诗名太盛被称为"诗家夫子"（一作"诗家天子"）。《出塞》被明代李攀龙推为唐人七绝的压卷之作；他与李白并称七绝双璧，一个飘逸，一个浑厚。',
        '王昌龄最擅长在四句之内完成起承转合的完整叙事：《出塞》从秦月汉关直落万里长征，《从军行》以"不破楼兰终不还"喊出盛唐军人的决绝，《芙蓉楼送辛渐》以"一片冰心在玉壶"自证高洁——都是字字千钧的绝唱。'
      ],
      [
        { t: '出塞二首 · 其一', p: /^出塞二首一$/, notes: NOTE_TANG },
        { t: '從軍行七首 · 其四', p: /^從軍行七首四$/, notes: NOTE_TANG },
        { t: '從軍行七首 · 其五', p: /^從軍行七首五$/, notes: NOTE_TANG },
        manualItem('芙蓉樓送辛漸二首 · 其一', '七言绝句',
          ['寒雨連江夜入吳，平明送客楚山孤。', '洛陽親友如相問，一片冰心在玉壺。'],
          '此诗作于天宝元年（742 年）前后，王昌龄任江宁丞时送别友人辛渐。芙蓉楼：在润州（今江苏镇江）。平明：天亮时。楚山：泛指江南之山。冰心：纯洁的心。玉壶：晶莹的玉壶，喻高洁。',
          '送别诗通常写惜别，这首诗却把重心放在"托付"上：洛阳的亲友如果问起我，就说我的心仍然像玉壶里的冰一样清白。这是被贬之后对自我的郑重声明——处境可以潦倒，人格不容玷污。前两句的寒雨、孤山蓄足了清冷气氛，末句的"冰心""玉壶"如雪中一点莹光，凛然而生辉。'),
        { t: '采蓮曲二首 · 其二', p: /^采蓮曲二首二$/, notes: NOTE_TANG },
        { t: '閨怨', p: /^閨怨$/, notes: NOTE_TANG }
      ]),
    mkPoet('meng-hao-ran', '孟浩然', '浩然', '孟襄阳', '689 — 740 年', '山水田园第一人', ['山水田园', '隐逸', '盛唐'],
      [
        '孟浩然名浩，字浩然，襄州襄阳（今湖北襄阳）人，世称孟襄阳。早年隐居鹿门山，四十岁时入长安应进士举不第，此后漫游吴越，终身不仕。他一生大部分时光在隐居与漫游中度过，是盛唐山水田园诗派的第一人，与王维并称"王孟"。',
        '他的不遇带着几分传奇色彩：据说王维私邀他入内署，恰逢玄宗驾到，孟浩然匿于床下，玄宗命他诵诗，读到"不才明主弃"一句，玄宗不悦："卿不求仕，而朕未尝弃卿，奈何诬我？"从此放归。李白却对他倾慕至极："吾爱孟夫子，风流天下闻。"杜甫也称他"清诗句句尽堪传"。',
        '孟浩然的诗以自然冲淡见长，善于从平常景物中写出隽永的意味。《春晓》二十字无一奇字，却把春晨的听觉世界写得摇曳生姿；"气蒸云梦泽，波撼岳阳城"则见盛唐的浑厚气象。他把隐逸生活过成了一种诗学。'
      ],
      [
        { t: '春曉', p: /^春曉$/, notes: NOTE_TANG },
        { t: '過故人莊', p: /^過故人莊$/, notes: NOTE_TANG, g: '五言律诗' },
        { t: '宿建德江', p: /^宿建德江$/, notes: NOTE_TANG },
        { t: '望洞庭湖贈張丞相', p: /^望洞庭湖贈張丞相$/, notes: NOTE_TANG, g: '五言律诗' },
        { t: '與諸子登峴山', p: /^與諸子登峴山$/, notes: NOTE_TANG, g: '五言律诗' },
        { t: '夜歸鹿門山歌', p: /^夜歸鹿門山歌$/, notes: NOTE_TANG }
      ]),
    mkPoet('gao-shi', '高適', '達夫', '', '704 — 765 年', '诗人之达者', ['边塞诗', '军旅', '盛唐'],
      [
        '高適字達夫，渤海蓨（今河北景县）人。早年潦倒，曾北上蓟门、漫游梁宋，与李白、杜甫同游梁园，传为佳话。年近五十才授封丘尉，因不忍"拜迎官长心欲碎，鞭挞黎庶令人悲"，弃官而去。',
        '安史之乱改变了他的人生：他以军政才干显达，历任淮南、剑南节度使，官至刑部侍郎、散骑常侍，封渤海县侯。《旧唐书》称"有唐已来，诗人之达者，唯适而已"——他是唐代大诗人中功业最显赫的一位，也是唯一封侯的。',
        '他的边塞诗与岑参齐名，并称"高岑"。《燕歌行》以"战士军前半死生，美人帐下犹歌舞"的尖锐对照直刺军中积弊；《别董大》"莫愁前路无知己，天下谁人不识君"在赠别中喊出最响亮的自信。其诗雄浑悲壮，气骨凛然，是他戎马阅历的自然流露。'
      ],
      [
        { t: '燕歌行', p: /^燕歌行$/, notes: NOTE_TANG, g: '乐府 · 七言歌行' },
        manualItem('別董大二首 · 其一', '七言绝句',
          ['千里黃雲白日曛，北風吹雁雪紛紛。', '莫愁前路無知己，天下誰人不識君。'],
          '此诗作于天宝六载（747 年），高适与琴师董庭兰（董大）在睢阳相别。曛：昏暗。前两句写暮雪荒寒之景，后两句陡然振起作壮语相赠。',
          '别离诗通常越写越低回，这首却越写越响亮。前两句千里黄云、风吹雁雪，把天地写得苍茫黯淡；后两句忽然昂起头来："不要发愁前路没有知己，天下谁人不认识你！"最苦寒的景，配最豪迈的话，赠别的安慰遂有了金石之声。这两句也是中国人赠别时引用率最高的壮语之一。'),
        manualItem('塞上聽吹笛', '七言绝句',
          ['雪淨胡天牧馬還，月明羌笛戍樓間。', '借問梅花何處落，風吹一夜滿關山。'],
          '此诗作于高适在西北军幕期间。胡天：塞外天空。羌笛：边地乐器。梅花何处落：笛曲《梅花落》的倒装，风吹笛声如梅花片片洒满关山。',
          '雪静、月明、笛起——三个镜头构成塞外之夜的完整声画。"梅花何处落"是全诗的诗眼：笛曲《梅花落》本无花，但在诗人的听觉里，笛声随风散开，仿佛梅花被吹得一夜之间开满关山。虚实相生的错觉，把军旅的苍凉点化成了空灵的浪漫。')
      ]),
    mkPoet('cen-shen', '岑參', '', '', '约 715 — 770 年', '边塞奇才', ['边塞诗', '歌行', '西域'],
      [
        '岑參，南阳新野人，相国岑文本之孙。天宝三载（744 年）进士及第。他曾两度出塞，先后入安西节度使高仙芝、北庭都护封常清幕府，在西北边疆度过约六年的戎马生涯，足迹远至今天山南北——是唐代大诗人中边塞经历最丰富的一位。',
        '官至嘉州刺史，世称"岑嘉州"。晚年被贬，客死成都旅舍。他与高适并称"高岑"，同为盛唐边塞诗的代表；但二人风格有别：高诗悲壮沉实，岑诗奇逸瑰丽，热情奔放，常以夸张的想象写边地的奇寒奇景。',
        '"忽如一夜春风来，千树万树梨花开"以春花喻冬雪，是千古传诵的神来之笔；"君不见走马川行雪海边，平沙莽莽黄入天"则把西域的辽阔荒凉写出了雄浑的节奏感。他把从军经历化成了盛唐最奇丽的边塞画卷。'
      ],
      [
        { t: '白雪歌送武判官歸京', p: /^白雪歌送武判官歸京$/, notes: NOTE_TANG, g: '乐府 · 七言歌行' },
        { t: '走馬川行奉送出師西征', p: /^走馬川行奉送出師西征$/, notes: NOTE_TANG, g: '乐府 · 七言歌行' },
        { t: '逢入京使', p: /^逢入京使$/, notes: NOTE_TANG },
        { t: '磧中作', p: /^磧中作$/, notes: NOTE_TANG }
      ]),
    mkPoet('wei-ying-wu', '韋應物', '', '', '737 — 约 792 年', '韦苏州 · 冲淡闲远', ['山水', '五言', '中唐'],
      [
        '韋應物，京兆长安人，出身关中望族。十五岁即以门荫入侍玄宗，为三卫郎，少年时任侠使气，"身作里中横，家藏亡命儿"。安史之乱后折节读书，从一个鲜衣怒马的卫士蜕变为一代诗人。',
        '后历任滁州、江州、苏州刺史，世称"韦苏州"。为官清廉，罢任后无以归葬，是唐代少有的清官诗人。他与顾况、刘长卿、秦系等有交往，晚年闲居苏州永定寺。',
        '诗风冲淡闲远，语言简洁自然，白居易赞其"高雅闲淡，自成一家之体"。《滁州西涧》"独怜幽草涧边生"是山水绝唱；《寄李儋元锡》"邑有流亡愧俸钱"则见其作为地方官的自省与仁心，范仲淹叹为"仁者之言"。'
      ],
      [
        { t: '滁州西澗', p: /^滁州西澗$/, notes: NOTE_TANG },
        { t: '秋夜寄丘二十二員外', p: /^秋夜寄丘二十二員外$/, notes: NOTE_TANG },
        { t: '淮上喜會梁川故人', p: /^淮上喜會梁川故人$/, notes: NOTE_TANG, g: '五言律诗' },
        { t: '寄李儋元錫', p: /^寄李儋元錫$/, notes: NOTE_TANG, g: '七言律诗' }
      ]),
    mkPoet('liu-yu-xi', '劉禹錫', '夢得', '', '772 — 842 年', '诗豪', ['咏史', '民歌体', '中唐'],
      [
        '劉禹錫字夢得，洛阳人。贞元九年（793 年）进士，与柳宗元同榜。永贞革新失败后被贬朗州司马十年，此后又先后任连州、夔州、和州刺史，前后贬谪二十三年，却始终斗志不衰——"自古逢秋悲寂寥，我言秋日胜春朝"正是他的精神底色。',
        '最见其风骨的是两首玄都观桃花诗：贬谪十年回京，写"玄都观里桃千树，尽是刘郎去后栽"讽刺新贵，因此再度被贬；十四年后重回长安，又写"种桃道士归何处？前度刘郎今又来"。白居易称他为"诗豪"："其锋森然，少敢当者。"他与白居易并称"刘白"，与柳宗元并称"刘柳"。',
        '他在夔州任上学习民歌创作《竹枝词》，把巴渝风情引入文人诗；《乌衣巷》《石头城》以金陵兴废寄寓深沉的历史感喟，开创了咏史诗的新境界。"沉舟侧畔千帆过，病树前头万木春"则是中国人逆境自勉的千古名句。'
      ],
      [
        { t: '烏衣巷', p: /^金陵五題烏衣巷$/, notes: NOTE_TANG },
        { t: '石頭城', p: /^金陵五題石頭城$/, notes: NOTE_TANG },
        { t: '竹枝詞二首 · 其一', p: /^竹枝詞二首一$/, notes: NOTE_TANG },
        { t: '望洞庭', p: /^望洞庭$/, notes: NOTE_TANG },
        { t: '秋詞二首 · 其一', p: /^秋詞二首一$/, notes: NOTE_TANG },
        { t: '酬樂天揚州初逢席上見贈', p: /^酬樂天揚州初逢席上見贈$/, notes: NOTE_TANG, g: '七言律诗' },
        { t: '浪淘沙九首 · 其一', p: /^浪淘沙九首一$/, notes: NOTE_TANG }
      ]),
    mkPoet('han-yu', '韓愈', '退之', '韩昌黎 · 昌黎先生', '768 — 824 年', '文起八代之衰', ['唐宋八大家', '古文运动', '奇崛'],
      [
        '韓愈字退之，河南河阳（今孟州）人，自谓郡望昌黎，世称韩昌黎。三岁而孤，由兄嫂抚养，刻苦自学。贞元八年（792 年）进士。他倡导古文运动，主张"文以载道""惟陈言之务去"，位列"唐宋八大家"之首，苏轼赞其"文起八代之衰，道济天下之溺"。',
        '他一生以卫道自任，性格刚直。元和十四年（819 年）因谏迎佛骨，触怒宪宗，几乎被处死，贬为潮州刺史——"一封朝奏九重天，夕贬潮州路八千"。在潮州八月，驱鳄兴学，百姓至今以"韩江""韩山"纪念他。',
        '诗风奇崛险怪，以文为诗，好用奇字险韵，与孟郊并称"韩孟"，对宋诗以议论为诗的路数影响深远。《早春呈水部张十八员外》"天街小雨润如酥，草色遥看近却无"则见其细腻一面——最精微的早春观察，出自最刚硬的笔。'
      ],
      [
        { t: '早春呈水部張十八員外二首 · 其一', p: /^早春呈水部張十八員外二首一$/, notes: NOTE_TANG },
        { t: '左遷至藍關示姪孫湘', p: /^左遷至藍關示姪孫湘$/, notes: NOTE_TANG, g: '七言律诗' },
        { t: '春雪', p: /^春雪$/, c: /新年都未有芳華/, notes: NOTE_TANG },
        { t: '晚春', p: /^遊城南十六首晚春$/, notes: NOTE_TANG },
        { t: '山石', p: /^山石$/, notes: NOTE_TANG, g: '七言古诗' }
      ]),
    mkPoet('liu-zong-yuan', '柳宗元', '子厚', '柳河东 · 柳柳州', '773 — 819 年', '唐宋八大家 · 峻洁清峭', ['唐宋八大家', '山水', '贬谪'],
      [
        '柳宗元字子厚，河东（今山西运城）人，世称柳河东。贞元九年（793 年）进士，与刘禹锡同榜，两人友谊生死不渝，并称"刘柳"。永贞革新失败后贬永州司马十年，又贬柳州刺史，世称"柳柳州"，元和十四年病逝于柳州任上，年仅四十七岁。',
        '他是"唐宋八大家"之一，与韩愈共同倡导古文运动，并称"韩柳"。山水游记以《永州八记》为最高成就，寓言《三戒》、政论《捕蛇者说》皆是古文典范。在柳州任上释放奴婢、兴办文教，政绩卓著，柳州百姓立庙祀之。',
        '他的诗风峻洁清峭，愈贬愈工。《江雪》"千山鸟飞绝，万径人踪灭"以极简的二十字画出一个绝对孤独的世界，被视为五绝之冠；《渔翁》"欸乃一声山水绿"则把贬谪中的心境化为空灵的山水。命运的寒彻，反成就了艺术的纯粹。'
      ],
      [
        { t: '江雪', p: /^江雪$/, notes: NOTE_TANG },
        { t: '漁翁', p: /^漁翁$/, notes: NOTE_TANG, g: '七言古诗' },
        { t: '登柳州城樓寄漳汀封連四州', p: /^登柳州城樓寄漳汀封連四州$/, notes: NOTE_TANG, g: '七言律诗' },
        { t: '溪居', p: /^溪居$/, notes: NOTE_TANG, g: '五言律诗' }
      ]),
    mkPoet('wen-ting-yun', '溫庭筠', '', '温八叉 · 花间鼻祖', '约 812 — 866 年', '花间鼻祖 · 温李', ['花间词', '骈俪', '晚唐'],
      [
        '溫庭筠本名岐，字飛卿，太原祁人，唐初宰相温彦博之后。才思敏捷，每入试押官韵作赋，八叉手而成八韵，时号"温八叉"。然而恃才傲物，好讥讽权贵，又出入歌楼妓馆，屡试不第，终身潦倒。',
        '他是文学史上第一位大力作词的文人，被尊为"花间鼻祖"。词风浓艳精美，以《菩萨蛮》十四首为代表，"小山重叠金明灭"一句便满纸绮丽，对宋词婉约一派影响深远。晚唐五代词人无不笼罩在他的影响之下。',
        '诗与李商隐齐名，时称"温李"。《商山早行》"鸡声茅店月，人迹板桥霜"全用名词并置，不着一个动词，早行的辛苦与凄清尽在其中，成为汉语意象并置的经典范例，与"楼船夜雪瓜洲渡，铁马秋风大散关"异曲同工。'
      ],
      [
        { t: '商山早行', p: /^商山早行$/, notes: NOTE_TANG, g: '五言律诗' },
        { t: '利州南渡', p: /^利州南渡$/, notes: NOTE_TANG, g: '七言律诗' },
        { t: '蘇武廟', p: /^蘇武廟$/, notes: NOTE_TANG, g: '七言律诗' },
        { t: '過陳琳墓', p: /^過陳琳墓$/, notes: NOTE_TANG, g: '七言律诗' }
      ])
  )
}

/** 替换节选为数据集全文（标题已核对为同一首） */
function replaceExcerpt(poet, pool, authors, pat, oldTitle, newTitle, notes) {
  const item = findItem(pool, authors, pat)
  if (!item) {
    unmatched.push(`〔节选替换〕${newTitle} 未找到`)
    return
  }
  const old = poet.works.find((w) => w.title.replace('（节选）', '') === oldTitle)
  if (!old) {
    unmatched.push(`〔节选替换〕未找到原节选条目 ${oldTitle}`)
    return
  }
  const dsLines = item.paragraphs.map((l) => String(l).trim()).filter(Boolean)
  if (dsLines.length >= old.text.filter(Boolean).length) {
    old.text = dsLines
    old.title = newTitle
    old.notes = notes
    old.source = SRC_DS
    imported.push(`〔全文替换〕${poet.name}《${old.title}》(${dsLines.length} 行)`)
  } else {
    imported.push(`〔节选确认〕${poet.name}《${old.title}》已是全文，仅去"节选"标注`)
    old.title = old.title.replace('（节选）', '')
  }
}

/** 维基文库《琵琶行》并序全文（繁体原貌，校注已剔除） */
const PI_BA_XING = [
  '元和十年，予左遷九江郡司馬。明年秋，送客湓浦口，聞舟船中夜彈琵琶者，聽其音，錚錚然有京都聲。問其人，本長安倡女，嘗學琵琶於穆、曹二善才，年長色衰，委身為賈人婦。遂命酒，使快彈數曲，曲罷憫默，自叙少小時歡樂事，今漂淪顦顇，轉徙於江湖間。予出官二年，恬然自安。感斯人言，是夕始覺有遷謫意。因為長句歌以贈之。凡六百一十六言，命曰《琵琶行》。',
  '',
  '潯陽江頭夜送客，楓葉荻花秋瑟瑟。',
  '主人下馬客在船，舉酒欲飲無管絃。',
  '醉不成歡慘將別，別時茫茫江浸月。',
  '忽聞水上琵琶聲，主人忘歸客不發。',
  '尋聲闇問彈者誰，琵琶聲停欲語遲。',
  '移船相近邀相見，添酒迴燈重開宴。',
  '千呼萬喚始出來，猶抱琵琶半遮面。',
  '',
  '轉軸撥絃三兩聲，未成曲調先有情。',
  '絃絃掩抑聲聲思，似訴平生不得志。',
  '低眉信手續續彈，說盡心中無限事。',
  '輕攏慢撚抹復挑，初為霓裳後綠腰。',
  '',
  '大絃嘈嘈如急雨，小絃切切如私語。',
  '嘈嘈切切錯雜彈，大珠小珠落玉盤。',
  '間關鶯語花底滑，幽咽泉流冰下難。',
  '冰泉冷澀絃凝絕，凝絕不通聲暫歇。',
  '別有幽愁暗恨生，此時無聲勝有聲。',
  '',
  '銀瓶乍破水漿迸，鐵騎突出刀槍鳴。',
  '曲終收撥當心畫，四絃一聲如裂帛。',
  '東船西舫悄無言，唯見江心秋月白。',
  '',
  '沉吟放撥插絃中，整頓衣裳起斂容。',
  '自言本是京城女，家在蝦蟇陵下住。',
  '十三學得琵琶成，名屬教坊第一部。',
  '曲罷曾教善才伏，妝成每被秋娘妬。',
  '五陵年少爭纏頭，一曲紅綃不知數。',
  '鈿頭雲篦擊節碎，血色羅裙翻酒汙。',
  '今年歡笑復明年，秋月春風等閑度。',
  '弟走從軍阿姨死，暮去朝來顏色故。',
  '門前冷落鞍馬稀，老大嫁作商人婦。',
  '商人重利輕別離，前月浮梁買茶去。',
  '去來江口守空船，遶船月明江水寒。',
  '夜深忽夢少年事，夢啼妝淚紅闌干。',
  '',
  '我聞琵琶已歎息，又聞此語重唧唧。',
  '同是天涯淪落人，相逢何必曾相識。',
  '我從去年辭帝京，謫居臥病潯陽城。',
  '潯陽地僻無音樂，終歲不聞絲竹聲。',
  '住近湓江地低濕，黃蘆苦竹繞宅生。',
  '其間旦暮聞何物，杜鵑啼血猿哀鳴。',
  '春江花朝秋月夜，往往取酒還獨傾。',
  '豈無山歌與村笛，嘔啞嘲哳難為聽。',
  '今夜聞君琵琶語，如聽仙樂耳暫明。',
  '莫辭更坐彈一曲，為君飜作琵琶行。',
  '感我此言良久立，卻坐促絃絃轉急。',
  '淒淒不似向前聲，滿座重聞皆掩泣。',
  '座中泣下誰最多，江州司馬青衫濕。'
]
function patchPipaXing(poet) {
  const old = poet.works.find((w) => w.title.replace('（节选）', '') === '琵琶行')
  if (!old) return unmatched.push('〔节选替换〕未找到琵琶行条目')
  old.text = PI_BA_XING
  old.title = '琵琶行（并序）'
  old.genre = '七言古诗 · 叙事诗'
  old.notes = '据维基文库《全唐诗·卷435》收录（繁体原貌，校注一作已剔除）。此诗作于元和十一年（816 年），白居易被贬江州司马期间。'
  old.source = '维基文库'
  imported.push(`〔全文替换〕白居易《琵琶行（并序）》(${PI_BA_XING.length} 行，维基文库)`)
}

// ============ 宋朝 ============
const P_SONG = (song, poets) => {
  // ---- 既有诗人补名篇 ----
  const ss = poets.find((p) => p.id === 'su-shi')
  const SSA = ['蘇軾', '苏轼']
  pick(ss, songshiPool, SSA, { t: '題西林壁', p: /^題西林壁$/, notes: NOTE_SONGSHI })
  pick(ss, songshiPool, SSA, { t: '飲湖上初晴後雨二首 · 其二', p: /^飲湖上初晴後雨二首其二$/, notes: NOTE_SONGSHI })
  pick(ss, songshiPool, SSA, { t: '惠崇春江晚景二首 · 其一', p: /^惠崇春江晚景二首其一$/, notes: NOTE_SONGSHI })
  pick(ss, songshiPool, SSA, { t: '贈劉景文', p: /^贈劉景文$/, notes: NOTE_SONGSHI })
  pick(ss, songshiPool, SSA, { t: '六月二十七日望湖樓醉書五絕 · 其一', p: /^六月二十七日望湖樓醉書五絕其一$/, notes: NOTE_SONGSHI })
  pick(ss, songshiPool, SSA, { t: '和子由澠池懷舊', p: /^和子由澠池懷舊$/, notes: NOTE_SONGSHI, g: '五言律诗' })
  pickCi(ss, ['苏轼'], { t: '江城子 · 乙卯正月二十日夜记梦', p: /^江神子江城子$/, c: /十年生死两茫茫/, notes: NOTE_CI })
  pickCi(ss, ['苏轼'], { t: '江城子 · 密州出猎', p: /^江神子江城子$/, c: /老夫聊发少年狂/, notes: NOTE_CI })
  pickCi(ss, ['苏轼'], { t: '蝶恋花 · 春景', p: /^蝶恋花$/, c: /花褪残红青杏小/, notes: NOTE_CI })
  pickCi(ss, ['苏轼'], { t: '临江仙 · 夜饮东坡醒复醉', p: /^临江仙$/, c: /夜饮东坡醒复醉/, notes: NOTE_CI })
  pickCi(ss, ['苏轼'], { t: '卜算子 · 黄州定慧院寓居作', p: /^卜算子$/, c: /缺月挂疏桐/, notes: NOTE_CI })
  pickCi(ss, ['苏轼'], { t: '水龙吟 · 次韵章质夫杨花词', p: /^水龙吟$/, c: /似花还似非花/, notes: NOTE_CI })

  const lzq = poets.find((p) => p.id === 'li-qing-zhao')
  pickCi(lzq, ['李清照'], { t: '一剪梅 · 红藕香残玉簟秋', p: /^一剪梅一翦梅$/, c: /红藕香残/, notes: NOTE_CI })
  pickCi(lzq, ['李清照'], { t: '醉花阴 · 薄雾浓云愁永昼', p: /^醉花阴$/, c: /薄雾浓云/, notes: NOTE_CI })
  pickCi(lzq, ['李清照'], { t: '渔家傲 · 天接云涛连晓雾', p: /^渔家傲$/, c: /天接云涛/, notes: NOTE_CI })
  pickCi(lzq, ['李清照'], { t: '永遇乐 · 落日熔金', p: /^永遇乐$/, c: /落日熔金/, notes: NOTE_CI })
  pickCi(lzq, ['李清照'], { t: '点绛唇 · 寂寞深闺', p: /^点绛唇$/, c: /寂寞深闺/, notes: NOTE_CI })

  const xqj = poets.find((p) => p.id === 'xin-qi-ji')
  pickCi(xqj, ['辛弃疾'], { t: '水龙吟 · 登建康赏心亭', p: /^水龙吟$/, c: /楚天千里清秋/, notes: NOTE_CI })
  pickCi(xqj, ['辛弃疾'], { t: '丑奴儿 · 书博山道中壁', p: /^丑奴儿采桑子$/, c: /少年不识愁滋味/, notes: NOTE_CI })
  pickCi(xqj, ['辛弃疾'], { t: '西江月 · 夜行黄沙道中', p: /^西江月$/, c: /明月别枝惊鹊/, notes: NOTE_CI })
  pickCi(xqj, ['辛弃疾'], { t: '南乡子 · 登京口北固亭有怀', p: /^南乡子$/, c: /何处望神州/, notes: NOTE_CI })
  pickCi(xqj, ['辛弃疾'], { t: '菩萨蛮 · 书江西造口壁', p: /^菩萨蛮$/, c: /郁孤台下/, notes: NOTE_CI })
  pickCi(xqj, ['辛弃疾'], { t: '清平乐 · 村居', p: /^清平乐$/, c: /茅檐低小/, notes: NOTE_CI })
  pickCi(xqj, ['辛弃疾'], { t: '摸鱼儿 · 更能消几番风雨', p: /^摸鱼儿$/, c: /更能消/, notes: NOTE_CI })

  const ly = poets.find((p) => p.id === 'liu-yong')
  pickCi(ly, ['柳永'], { t: '八声甘州 · 对潇潇暮雨洒江天', p: /^八声甘州$/, c: /对潇潇/, notes: NOTE_CI })
  pickCi(ly, ['柳永'], { t: '蝶恋花 · 伫倚危楼风细细', p: /^凤栖梧蝶恋花$/, c: /伫倚危楼/, notes: NOTE_CI })

  const lyou = poets.find((p) => p.id === 'lu-you')
  const LYA = ['陸游', '陆游']
  pick(lyou, songshiPool, LYA, { t: '臨安春雨初霽', p: /^臨安春雨初霽$/, notes: NOTE_SONGSHI, g: '七言律诗' })
  pick(lyou, songshiPool, LYA, { t: '劍門道中遇微雨', p: /^劍門道中遇微雨$/, notes: NOTE_SONGSHI })
  pick(lyou, songshiPool, LYA, { t: '秋夜將曉出籬門迎涼有感二首 · 其二', p: /^秋夜将曉出籬門迎涼有感二首其二$/, notes: NOTE_SONGSHI })
  pick(lyou, songshiPool, LYA, { t: '十一月四日風雨大作二首 · 其二', p: /^十一月四日風雨大作二首其二$/, notes: NOTE_SONGSHI })
  pick(lyou, songshiPool, LYA, { t: '沈園二首 · 其一', p: /^沈園二首其一$/, notes: NOTE_SONGSHI })
  pick(lyou, songshiPool, LYA, { t: '關山月', p: /^關山月$/, notes: NOTE_SONGSHI, g: '乐府 · 歌行' })
  pick(lyou, songshiPool, LYA, { t: '病起書懷', p: /^病起書懷二首其一$/, notes: NOTE_SONGSHI, g: '七言律诗' })

  // ---- 新增诗人 ----
  const addPoetS = (arr, ...poets) => { for (const q of poets) if (!arr.some((p) => p.id === q.id)) arr.push(q) }
  addPoetS(song.poets,
    mkPoet('wang-an-shi', '王安石', '介甫', '半山 · 王荆公', '1021 — 1086 年', '唐宋八大家 · 变法宰相', ['唐宋八大家', '熙宁变法', '荆公体'],
      [
        '王安石字介甫，号半山，抚州临川（今江西抚州）人，封荆国公，世称王荆公。庆历二年（1042 年）进士第四名及第。神宗时任参知政事、同中书门下平章事，主持"熙宁变法"，推行青苗、免役、保甲诸新法，以图富国强兵。',
        '因变法引发激烈党争，他两度拜相、两度罢相，晚年退居江宁钟山，自号半山。元祐元年新法尽废，忧愤而逝。作为政治家，他毁誉参半；作为文学家，他毫无争议地位列"唐宋八大家"，散文雄健峭拔，说理透辟。',
        '诗遒劲清新，晚年绝句精妙绝伦，人称"王荆公体"："春风又绿江南岸"的一个"绿"字，千年来被作为锤炼字句的范本；《梅花》"凌寒独自开"以二十字写尽孤高人格。词作不多而《桂枝香·金陵怀古》一阕，连苏轼也叹服："此老乃野狐精也。"'
      ],
      [
        { t: '泊船瓜洲', p: /^泊船瓜洲$/, notes: NOTE_SONGSHI },
        { t: '登飛來峰', p: /^登飛來峰$/, notes: NOTE_SONGSHI },
        { t: '梅花', p: /^梅花$/, c: /凌寒独自开|凌寒獨自開/, notes: NOTE_SONGSHI },
        { t: '元日', p: /^元日$/, notes: NOTE_SONGSHI },
        manualItem('書湖陰先生壁二首 · 其一', '七言绝句',
          ['茅簷長掃淨無苔，花木成畦手自栽。', '一水護田將綠繞，兩山排闥送青來。'],
          '湖阴先生：杨德逢，王安石退居钟山时的邻居与友。畦：田间区划的垅。排闼：推门而入。',
          '这首诗最著名的是后两句的拟人：一条溪水像护卫着田地一样把绿色环绕起来，两座山好像推开门把青色亲自送来。"护""绕""送"三个动词让山水瞬间有了殷勤的人情味。前两句写净、写栽，见主人高洁勤谨；后两句写山水的主动亲近，人与自然互相成全，这正是隐居生活的理想图景。'),
        pickCiItem(['王安石'], { t: '桂枝香 · 金陵怀古', p: /^桂枝香$/, c: /登临送目/, notes: NOTE_CI })
      ]),
    mkPoet('ou-yang-xiu', '歐陽修', '永叔', '醉翁 · 六一居士', '1007 — 1072 年', '北宋文坛领袖', ['唐宋八大家', '诗文革新', '词'],
      [
        '歐陽修字永叔，号醉翁，晚年又号六一居士，吉州庐陵（今江西吉安）人。幼年丧父，家贫，母亲以荻画地教其识字。天圣八年（1030 年）进士。他主盟北宋文坛三十年，倡导诗文革新运动，位列"唐宋八大家"，官至参知政事，谥文忠。',
        '嘉祐二年（1057 年）他知贡举，一榜取中苏轼、苏辙、曾巩及程颢、张载等，成为中国科举史上最传奇的一榜。他还撰写《新五代史》，与宋祁合修《新唐书》，是罕见的史学与文学并峙的大师。',
        '词承南唐余绪而清疏俊逸，"人生自是有情痴，此恨不关风与月"于深情中见旷达。《戏答元珍》"春风疑不到天涯，二月山城未见花"写贬谪中的孤寂，末句"曾是洛阳花下客"又见风骨；《醉翁亭记》"醉翁之意不在酒"传诵千年。'
      ],
      [
        { t: '戲答元珍', p: /^戲答元珍$/, notes: NOTE_SONGSHI, g: '七言律诗' },
        { t: '畫眉鳥', p: /^畫眉鳥$/, notes: NOTE_SONGSHI },
        { t: '豐樂亭遊春三首 · 其三', p: /^豐樂亭遊春三首其三$/, notes: NOTE_SONGSHI },
        manualItem('蝶恋花 · 庭院深深深几许', '词',
          ['庭院深深深几许，杨柳堆烟，帘幕无重数。', '玉勒雕鞍游冶处，楼高不见章台路。', '',
            '雨横风狂三月暮，门掩黄昏，无计留春住。', '泪眼问花花不语，乱红飞过秋千去。'],
          '此词一说冯延巳作（《阳春集》收），宋人多归欧阳修（《六一词》收），今从通行归属。玉勒雕鞍：嵌玉的马笼头和马鞍，指华贵的车马。游冶处：歌楼妓馆。章台路：汉代长安章台街，代指歌妓聚居之所。雨横：雨势凶猛。',
          '全词的关节在"深"字：庭院深深，帘幕重重，一个被关闭在深宅里的女子，与楼外纵马冶游的人形成了残忍的对照。下片"泪眼问花花不语，乱红飞过秋千去"被称为千古丽句——含泪问花，花不回答，反而一阵风把落花吹过她记忆里的秋千。三层转折，把"无计留春"的绝望写到了极处。王国维评"雨横风狂"与"乱红飞过"为"意兴凄迷，视柳永当分别为二种笔墨"。'),
        pickCiItem(['欧阳修'], { t: '踏莎行 · 候馆梅残', p: /^踏莎行$/, c: /候馆梅残/, notes: NOTE_CI }),
        pickCiItem(['欧阳修'], { t: '生查子 · 元夕', p: /^生查子$/, c: /去年元夜时/, notes: NOTE_CI }),
        pickCiItem(['欧阳修'], { t: '玉楼春 · 尊前拟把归期说', p: /^玉楼春$/, c: /尊前拟把归期说/, notes: NOTE_CI })
      ]),
    mkPoet('yan-shu', '晏殊', '同叔', '', '991 — 1055 年', '太平宰相 · 婉约开山', ['婉约词', '珠玉词', '宰相词人'],
      [
        '晏殊字同叔，抚州临川人。十四岁以神童召试，赐同进士出身，此后一路顺遂，仁宗朝官至宰相兼枢密使，是北宋太平宰相的代表。他一生富贵优游而不失雅致，喜奖掖后进，范仲淹、欧阳修、韩琦、富弼皆出其门下。',
        '词承五代冯延巳而更雍容和婉，情中有思，著有《珠玉词》一百余首，是宋词婉约派的开山人物。刘熙载评其词"无可奈何花落去，似曾相识燕归来"——富贵气象中自有一种对时光流逝的敏感。',
        '他的词最擅长写宴饮之后的闲愁：歌女一曲唱罢，酒阑人散，忽然意识到人生聚散无常——这种淡淡的怅惘，被他用最圆融的语言写出，成为宋词"情致缠绵"的典范。'
      ],
      [
        pickCiItem(['晏殊'], { t: '浣溪沙 · 一曲新词酒一杯', p: /^浣溪沙$/, c: /一曲新词酒一杯/, notes: NOTE_CI }),
        pickCiItem(['晏殊'], { t: '蝶恋花 · 槛菊愁烟兰泣露', p: /^鹊踏枝蝶恋花$/, c: /槛菊愁烟/, notes: NOTE_CI }),
        pickCiItem(['晏殊'], { t: '破阵子 · 春景', p: /^破阵子$/, c: /燕子来时新社/, notes: NOTE_CI }),
        pickCiItem(['晏殊'], { t: '玉楼春 · 绿杨芳草长亭路', p: /^玉楼春$/, c: /绿杨芳草长亭路/, notes: NOTE_CI })
      ]),
    mkPoet('qin-guan', '秦觀', '少游', '淮海居士', '1049 — 1100 年', '婉约之宗 · 古之伤心人', ['婉约词', '苏门四学士', '淮海词'],
      [
        '秦觀字太虚，后改字少游，号淮海居士，扬州高邮人。"苏门四学士"之一，最受苏轼赏识——苏轼曾把他的"郴江幸自绕郴山，为谁流下潇湘去"书于扇面，叹"少游已矣，虽万人何赎"。元丰八年（1085 年）进士。',
        '因属旧党又与苏轼交好，他在新旧党争中屡遭打击，先后被贬处州、郴州、横州、雷州，越贬越远，最终病逝于藤州北归途中，年仅五十二岁。他的词是身世之感的直接倾诉，凄婉哀怨而不失清丽。',
        '他被誉为"婉约之宗"，冯煦《蒿庵论词》称其"淮海、小山，古之伤心人也"。《鹊桥仙》"两情若是久长时，又岂在朝朝暮暮"翻出七夕题材的新境界，把离愁升华为对爱情本质的宣言，千古传诵。'
      ],
      [
        pickCiItem(['秦观'], { t: '鹊桥仙 · 纤云弄巧', p: /^鹊桥仙$/, c: /纤云弄巧/, notes: NOTE_CI }),
        pickCiItem(['秦观'], { t: '踏莎行 · 郴州旅舍', p: /^踏莎行$/, c: /雾失楼台/, notes: NOTE_CI }),
        pickCiItem(['秦观'], { t: '江城子 · 西城杨柳弄春柔', p: /^江城子$/, c: /西城杨柳/, notes: NOTE_CI }),
        pickCiItem(['秦观'], { t: '满庭芳 · 山抹微云', p: /^满庭芳$/, c: /山抹微云/, notes: NOTE_CI })
      ]),
    mkPoet('zhou-bang-yan', '周邦彦', '美成', '清真居士', '1056 — 1121 年', '北宋词的集大成者', ['大晟府', '音律', '清真词'],
      [
        '周邦彦字美成，号清真居士，钱塘（今杭州）人。元丰初年献《汴都赋》七千言，受神宗赏识，擢为太学正。他精通音律，晚年提举大晟府——北宋最高音乐机构——主持创制新调、整理旧谱，是官方词乐的最高权威。',
        '他是北宋婉约词的集大成者，被誉为"词家之冠""词中老杜"。词法度精严，长调结构回环曲折，时空腾挪自如；语言富艳精工而不流于浮滑。南宋姜夔、吴文英皆祖其法度，近人王国维称"词中老杜，则非先生不可"。',
        '《苏幕遮》"叶上初阳干宿雨，水面清圆，一一风荷举"写荷花之神理，王国维赞为"真能得荷之神理者"；《兰陵王·柳》"柳阴直，烟里丝丝弄碧"三叠结构，成为后世填词的教科书。'
      ],
      [
        manualItem('苏幕遮 · 燎沉香', '词',
          ['燎沉香，消溽暑。', '鸟雀呼晴，侵晓窥檐语。', '叶上初阳干宿雨，水面清圆，一一风荷举。', '故乡遥，何日去？', '家住吴门，久作长安旅。', '五月渔郎相忆否？', '小楫轻舟，梦入芙蓉浦。'],
          '此词作于汴京长安。燎沉香：焚点沉香。溽暑：湿热天气。侵晓：拂晓。宿雨：昨夜的雨。吴门：苏州一带，词人家钱塘，古属吴地。芙蓉浦：长满荷花的河湾。',
          '上片写夏日雨后初晴：焚香消暑，鸟雀在檐下试探着呼唤天晴，昨夜的雨珠在初阳下渐干，圆而清的水面上，一枝枝荷叶挺举起来——"举"字之妙，王国维叹其"真能得荷之神理者"。下片由眼前荷花梦回江南水乡，小楫轻舟驶入荷花深处。乡愁写得如荷风般轻盈，是清真词清丽一面的极致。'),
        pickCiItem(['周邦彦'], { t: '兰陵王 · 柳', p: /^兰陵王$/, c: /柳阴直/, notes: NOTE_CI }),
        pickCiItem(['周邦彦'], { t: '少年游 · 并刀如水', p: /^少年游$/, c: /并刀如水/, notes: NOTE_CI })
      ]),
    mkPoet('huang-ting-jian', '黄庭堅', '魯直', '山谷道人 · 涪翁', '1045 — 1105 年', '江西诗派开山之祖', ['苏黄', '江西诗派', '宋四家'],
      [
        '黄庭堅字魯直，号山谷道人，晚号涪翁，洪州分宁（今江西修水）人。治平四年（1067 年）进士。苏轼门下"四学士"之首，诗与苏轼并称"苏黄"。晚年因《神宗实录》获罪，贬涪州、宜州，六十一岁病逝于宜州贬所。',
        '他是江西诗派开山之祖，主张"点铁成金""夺胎换骨"，强调从古人炼句中化出新意，影响了此后数百年宋诗走向。《寄黄几复》"桃李春风一杯酒，江湖夜雨十年灯"全用名词对仗，把聚散离合写到了极致，被推为宋诗名联之冠。',
        '书法与苏轼、米芾、蔡襄并称"宋四家"，行书长枪大戟，草书尤称大家。词风流宕豪放与清丽兼有，《清平乐》"春归何处？寂寞无行路"以寻春写惜春，妙趣天成，是宋词中最俏皮的一问。'
      ],
      [
        { t: '寄黄幾復', p: /^寄黄幾復$/, notes: NOTE_SONGSHI, g: '七言律诗' },
        { t: '清明', p: /^清明$/, c: /佳節清明桃李笑/, notes: NOTE_SONGSHI },
        pickCiItem(['黄庭坚'], { t: '清平乐 · 春归何处', p: /^清平乐$/, c: /春归何处/, notes: NOTE_CI })
      ]),
    mkPoet('yang-wan-li', '楊萬里', '廷秀', '诚斋', '1127 — 1206 年', '中兴四大诗人 · 诚斋体', ['诚斋体', '田园', '中兴四大诗人'],
      [
        '楊萬里字廷秀，号诚斋，吉州吉水（今江西吉水）人。绍兴二十四年（1154 年）进士，与范成大同榜。与陆游、范成大、尤袤并称"中兴四大诗人"。为人刚直，孝宗时力主抗金，晚年在韩侂胄专权后辞官归乡，忧愤而逝。',
        '他早年学江西诗派，中年尽焚旧作千余首，转而师法自然，独创活泼自然、幽默谐趣的"诚斋体"：善于捕捉小景细节，"小荷才露尖尖角，早有蜻蜓立上头""接天莲叶无穷碧，映日荷花别样红"皆是信手拈来而生气盎然。',
        '他一生作诗两万余首，传世四千余首，是存诗量仅次于陆游的大诗人。他的诗证明了宋诗的一条新路：不必掉书袋、发议论，用一双孩童般好奇的眼睛看世界，也能写出不朽。'
      ],
      [
        { t: '小池', p: /^小池$/, notes: NOTE_SONGSHI },
        { t: '曉出淨慈寺送林子方二首 · 其二', p: /^曉出浄慈送林子方二首其二$/, notes: NOTE_SONGSHI },
        { t: '宿新市徐公店二首 · 其一', p: /^宿新市徐公店二首其一$/, notes: NOTE_SONGSHI },
        { t: '閑居初夏午睡起二絕句 · 其一', p: /^閑居初夏午睡起二絕句其一$/, notes: NOTE_SONGSHI },
        manualItem('稚子弄冰', '七言绝句',
          ['稚子金盆脫曉冰，彩絲穿取當銀鉦。', '敲成玉磬穿林響，忽作玻璃碎地聲。'],
          '此诗作于淳熙年间诗人闲居时。稚子：幼小的孩子。金盆：铜盆。银钲：银制小锣。玉磬：玉石乐器。玻璃：古指天然水晶，非今之玻璃。',
          '全诗像一段儿童生活的慢镜头：清晨孩子从铜盆里取出夜间冻成的冰块，用彩线穿起来当锣敲。冰块敲出玉石磬一样清脆的声响，穿林而过——忽然"当"的一声，冰碎了一地。四句诗写完了 toys（玩具）从制作、演奏到碎裂的全过程，孩子的专注与失落都在其中。以"玉磬""银钲"这样的雅器写孩童玩具，庄谐之间见诚斋体本色。')
      ]),
    mkPoet('fan-cheng-da', '范成大', '致能', '石湖居士', '1126 — 1193 年', '中兴四大诗人 · 田园集大成', ['田园诗', '中兴四大诗人', '使金'],
      [
        '范成大字致能，号石湖居士，苏州吴县人。绍兴二十四年（1154 年）进士。乾道六年（1170 年）出使金国，冒死抗争、全节而归，《州桥》"父老年年等驾回"即出使途中目睹中原父老之作。官至参知政事，是南宋名臣。',
        '晚年退居苏州石湖，淳熙十三年（1186 年）作《四时田园杂兴》六十首，分春日、晚春、夏日、秋日、冬日五题各十二首，把田园诗从陶渊明的隐逸传统引向农事民生的全景记录：耕作、蚕桑、赋税、童趣、节令，无所不包。',
        '《四时田园杂兴》被视为中国古代田园诗的集大成之作，"昼出耘田夜绩麻，村庄儿女各当家"成为中国人对传统农耕生活最亲切的想象之一。他与陆游、杨万里、尤袤并称"中兴四大诗人"。'
      ],
      [
        { t: '四時田園雜興六十首 · 春日 其一', p: /^四時田園雜興六十首春日田園雜興十二絕其一$/, notes: NOTE_SONGSHI },
        { t: '四時田園雜興六十首 · 夏日 其七', p: /^四時田園雜興六十首夏日田園雜興十二絕其七$/, notes: NOTE_SONGSHI },
        { t: '州橋', p: /^州橋$/, notes: NOTE_SONGSHI },
        { t: '橫塘', p: /^橫塘$/, notes: NOTE_SONGSHI }
      ]),
    mkPoet('jiang-kui', '姜夔', '堯章', '白石道人', '约 1155 — 1221 年', '清空骚雅 · 白石词', ['清空', '自度曲', '雅词'],
      [
        '姜夔字堯章，号白石道人，饶州鄱阳（今江西鄱阳）人。少年孤贫，屡试不第，终身布衣，以清客身份游走于杨万里、范成大、辛弃疾等名公之间。范成大曾以歌妓小红相赠，"小红低唱我吹箫"传为佳话。',
        '他精通音律，能自度曲——《扬州慢》《暗香》《疏影》等十七首自度曲均注有旁谱，是宋代词乐文献的孤存瑰宝。词风清空骚雅，张炎《词源》评"白石词如野云孤飞，去留无迹"，与辛弃疾双峰并峙，代表了南宋词雅化一路的最高成就。',
        '《扬州慢》作于淳熙三年（1176 年）冬至，金兵两次南犯后的扬州"夜雪初霁，荠麦弥望"："二十四桥仍在，波心荡、冷月无声"以极静的月夜写尽黍离之悲，被推为宋词咏史绝唱。'
      ],
      [
        pickCiItem(['姜夔'], { t: '扬州慢 · 淮左名都', p: /^扬州慢$/, c: /淮左名都/, notes: NOTE_CI }),
        pickCiItem(['姜夔'], { t: '暗香 · 旧时月色', p: /^暗香$/, c: /旧时月色/, notes: NOTE_CI }),
        pickCiItem(['姜夔'], { t: '疏影 · 苔枝缀玉', p: /^疏影$/, c: /苔枝缀玉/, notes: NOTE_CI })
      ]),
    mkPoet('wen-tian-xiang', '文天祥', '宋瑞', '履善 · 文山', '1236 — 1283 年', '状元宰相 · 丹心汗青', ['爱国', '正气歌', '状元'],
      [
        '文天祥字宋瑞，又字履善，号文山，吉州庐陵（今江西吉安）人。宝祐四年（1256 年）状元及第，时年二十岁。德祐二年（1276 年）元兵南下临安，他毁家纾难，起兵勤王，出使元营谈判被扣留，镇江脱险后继续在福建、广东组织抗元。',
        '祥兴元年（1278 年）兵败五坡岭被俘。元将张弘范迫其写信招降张世杰，他书《过零丁洋》以对："人生自古谁无死，留取丹心照汗青。"被押解大都囚禁三年，元世祖许以宰相之位，终不为所动，从容就义于柴市，年仅四十七岁。妻子收殓时，见他衣带中藏有赞文："孔曰成仁，孟曰取义，惟其义尽，所以仁至。"',
        '狱中所作《正气歌》历数天地正气与历史忠烈，是儒家气节观的诗化总纲。他的诗后期沉痛悲壮，以生命完成了"富贵不能淫，威武不能屈"的人格实践，成为中华民族精神史上最崇高的象征之一。'
      ],
      [
        { t: '過零丁洋', p: /^過零丁洋$/, notes: NOTE_SONGSHI, g: '七言律诗' },
        { t: '正氣歌', p: /^正氣歌$/, notes: NOTE_SONGSHI, g: '五言古诗' },
        { t: '金陵驛二首 · 其一', p: /^金陵驛其一$/, notes: NOTE_SONGSHI, g: '七言律诗' }
      ])
  )
}

/** ci 池查找（词） */
function pickCi(poet, authors, cfg) {
  pick(poet, ciPool, authors, cfg)
}
function pickCiItem(authors, cfg) {
  return { __ci: true, authors, cfg }
}
function manualItem(t, g, text, notes, appr) {
  return { __manual: true, t, g, text, notes, appr }
}

function mkPoet(id, name, zi, hao, years, title, tags, bio, items) {
  return { id, name, zi, hao, years, title, tags, bio, works: [], __items: items }
}

// 先生成诗人骨架，再逐条导入
const poetsTang = tangRaw.poets
const poetsSong = songRaw.poets

// 展开新增诗人（此时 __items 还未处理）
P_TANG(tangRaw, poetsTang)
P_SONG(songRaw, poetsSong)

// 处理新增诗人的条目
const runItems = (poet, pool) => {
  for (const it of poet.__items || []) {
    if (it.__manual) manual(poet, it)
    else if (it.__ci) pickCi(poet, it.authors, it.cfg)
    else pick(poet, pool, [poet.name], it)
  }
  delete poet.__items
}
for (const p of tangRaw.poets) runItems(p, tangPool)
for (const p of songRaw.poets) runItems(p, songshiPool)

// ============ 输出 ============
// 新诗人的条目作者未知（未传 __authors），补跑一遍失败列表
console.log('\n--- 迁入 ' + imported.length + ' 条 ---')
console.log(imported.join('\n'))
if (unmatched.length) {
  console.log('\n--- 未匹配 ' + unmatched.length + ' 条 ---')
  console.log(unmatched.join('\n'))
}

function writeDynasty(data, header) {
  fs.writeFileSync(
    'docs/.vitepress/data/dynasties/' + data.id + '.mjs',
    header + 'export default ' + JSON.stringify(data, null, 2) + '\n'
  )
}
writeDynasty(tangRaw, '/**\n * 唐朝数据（单文件，手工精写条目 + chinese-poetry 数据集迁移条目）\n * 迁移脚本：scripts/import-tangsong.mjs\n */\n')
writeDynasty(songRaw, '/**\n * 宋朝数据（单文件，手工精写条目 + chinese-poetry 数据集迁移条目）\n * 迁移脚本：scripts/import-tangsong.mjs\n */\n')
console.log('\ntang.mjs / song.mjs 已更新')
