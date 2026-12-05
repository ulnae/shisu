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
import xianqinImport from './dynasties/xianqin-import.mjs'
import hanwei from './dynasties/hanwei.mjs'
import tang from './dynasties/tang.mjs'
import song from './dynasties/song.mjs'
import yuan from './dynasties/yuan.mjs'
import ming from './dynasties/ming.mjs'
import qing from './dynasties/qing.mjs'
import jindai from './dynasties/jindai.mjs'

// 将从公开数据集全量迁移的先秦作品并入先秦朝代：
// merge=true 表示并入同名已有诗人（如屈原、《诗经》佚名），否则新增诗人条目。
for (const entry of xianqinImport) {
  if (entry.merge) {
    const target = xianqin.poets.find((p) => p.id === entry.id)
    if (target) {
      target.works.push(...entry.works)
      continue
    }
  }
  const { merge, ...poet } = entry
  xianqin.poets.push(poet)
}

export const dynasties = [
  xianqin,
  hanwei,
  tang,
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
