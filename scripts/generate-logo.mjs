/**
 * 生成网站 Logo 与 favicon（篆刻印章风格）
 *
 * - 字体：《说文》小篆（Shuowen Seal，SIL OFL 1.1，GitHub: LiaBrio/seal-fonts 上游）
 *   字形在构建期转换为 SVG path 静态嵌入，运行时零字体依赖
 * - logo.svg：黑白印章，「詩」左上、「溯」右下对角排列；日夜间适配由 config.mts
 *   注入的 CSS（.dark img 反色）完成，SVG 本身保持静态色
 * - favicon.svg：单字「詩」印，内置 prefers-color-scheme 媒体查询适配标签页日夜间
 */
import fs from 'node:fs'
import opentype from 'opentype.js'

const buf = fs.readFileSync('raw-data/ShuowenSeal.woff')
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))

/**
 * 取字形路径并把「字体单位、y 向上」坐标直接烘焙为最终 SVG 坐标（y 向下），
 * 不依赖 transform 属性，避免不同渲染器（librsvg/浏览器）解析差异
 * @param ch 字符（经字体 cmap 映射，简体码位对应《说文》繁体本字篆形）
 * @param cx 目标中心 x
 * @param cy 目标中心 y
 * @param h  目标字形高度
 */
function sealPath(ch, cx, cy, h) {
  const g = font.charToGlyph(ch)
  if (!g.unicode) throw new Error(`字体缺少字形: ${ch}`)
  // getPath 输出已是 SVG 坐标系（y 向下，基线在原点），与 glyph.getBoundingBox()（字体单位 y 向上）不一致，
  // 因此统一以 path 自身边界框为基准做线性映射
  const p = g.getPath(0, 0, font.unitsPerEm)
  const bb = p.getBoundingBox()
  const k = h / (bb.y2 - bb.y1)
  const X = (v) => (cx - ((bb.x2 - bb.x1) * k) / 2 + (v - bb.x1) * k).toFixed(2)
  const Y = (v) => (cy - h / 2 + (v - bb.y1) * k).toFixed(2)
  let d = ''
  for (const c of p.commands) {
    if (c.type === 'M') d += `M${X(c.x)} ${Y(c.y)}`
    else if (c.type === 'L') d += `L${X(c.x)} ${Y(c.y)}`
    else if (c.type === 'Q') d += `Q${X(c.x1)} ${Y(c.y1)} ${X(c.x)} ${Y(c.y)}`
    else if (c.type === 'C') d += `C${X(c.x1)} ${Y(c.y1)} ${X(c.x2)} ${Y(c.y2)} ${X(c.x)} ${Y(c.y)}`
    else if (c.type === 'Z') d += 'Z'
    else throw new Error('未知路径命令: ' + c.type)
  }
  return `<path d="${d}"/>`
}

const SEAL = '說文小篆字形（Shuowen Seal，SIL OFL 1.1）'

/* ---------- logo.svg：「詩」左上、「溯」右下，黑白印章 ---------- */
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- 诗溯 · 篆刻印章 Logo：黑白配色，小篆「詩溯」对角排列（${SEAL}） -->
  <rect x="2" y="2" width="60" height="60" rx="7" fill="#161616"/>
  <rect x="6.5" y="6.5" width="51" height="51" rx="4" fill="none" stroke="#f7f5f0" stroke-width="1.6"/>
  <g fill="#f7f5f0">
    ${sealPath('诗', 20.5, 20.5, 25)}
    ${sealPath('溯', 43, 42.5, 25)}
  </g>
</svg>
`
fs.writeFileSync('docs/public/logo.svg', logo)

/* ---------- favicon.svg：单字「詩」印，媒体查询适配日夜间 ---------- */
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- 诗溯 · 标签页图标：单字「詩」小篆印（${SEAL}） -->
  <style>
    .fg { color: #f7f5f0; fill: currentColor; stroke: currentColor }
    .bg { fill: #161616 }
    @media (prefers-color-scheme: dark) {
      .fg { color: #161616 }
      .bg { fill: #f7f5f0 }
    }
  </style>
  <rect class="bg" x="2" y="2" width="60" height="60" rx="7"/>
  <rect x="6.5" y="6.5" width="51" height="51" rx="4" fill="none" stroke-width="1.6"/>
  <g class="fg">
    ${sealPath('诗', 32, 33, 34)}
  </g>
</svg>
`
fs.writeFileSync('docs/public/favicon.svg', favicon)

console.log('logo.svg 与 favicon.svg 已生成')
