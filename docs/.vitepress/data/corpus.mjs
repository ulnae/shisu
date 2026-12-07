/**
 * 历代诗词曲语料总入口
 * 数据字段说明：
 *   dynasty: { id, name, years, slogan, intro, poets[] }
 *   poet:    { id, name, zi, hao, years, title, tags[], bio[], works[] }
 *   work:    { id, title, genre, text[], notes, appreciation }
 *
 * 原文主要依据公开中文古诗文数据库（github.com/chinese-poetry/chinese-poetry）
 * 及通行整理本核对；生平和赏析为本站编写。
 */

import xianqin from './dynasties/xianqin.mjs'
import hanwei from './dynasties/hanwei.mjs'
import tang from './dynasties/tang.mjs'
import wudai from './dynasties/wudai.mjs'
import song from './dynasties/song.mjs'
import yuan from './dynasties/yuan.mjs'
import ming from './dynasties/ming.mjs'
import qing from './dynasties/qing.mjs'
import jindai from './dynasties/jindai.mjs'

// 先秦数据已统一为单文件 xianqin.mjs，节选均已处理为全文。
export const dynasties = [
  xianqin,
  hanwei,
  tang,
  wudai,
  song,
  yuan,
  ming,
  qing,
  jindai
]

export const allPoets = dynasties.flatMap((d) =>
  d.poets.map((p) => ({ ...p, dynastyId: d.id, dynastyName: d.name }))
)

export const allWorks = allPoets.flatMap((p) =>
  p.works.map((w) => ({
    ...w,
    poetId: p.id,
    poetName: p.name,
    dynastyId: p.dynastyId,
    dynastyName: p.dynastyName
  }))
)

export function getDynasty(id) {
  return dynasties.find((d) => d.id === id)
}

export function getPoet(dynastyId, poetId) {
  return getDynasty(dynastyId)?.poets.find((p) => p.id === poetId)
}

export function poetPath(dynastyId, poetId) {
  return `/poetry/${dynastyId}/${poetId}/`
}

export function workPath(dynastyId, poetId, workId) {
  return `/poetry/${dynastyId}/${poetId}/${workId}`
}

export const stats = {
  dynastyCount: dynasties.length,
  poetCount: allPoets.length,
  workCount: allWorks.length
}
