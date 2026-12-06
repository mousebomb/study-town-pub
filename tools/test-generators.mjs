/**
 * 生成器批量校验。
 * 用 esbuild 把 TS 内容层打成一个临时 ESM 文件再跑，避免引入额外依赖。
 *
 *   node tools/test-generators.mjs [每生成器轮数]
 */
import { build } from 'esbuild'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROUNDS = Number(process.argv[2] ?? 500)

const outfile = path.join(mkdtempSync(path.join(tmpdir(), 'study-town-gen-')), 'content.mjs')

await build({
  entryPoints: ['src/content/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'silent',
})

const { CONTENT, buildQuestions } = await import(pathToFileURL(outfile).href)

let checked = 0
const failures = []

function fail(unit, tag, round, msg, q) {
  failures.push({ unit, tag, round, msg, q })
}

for (const unit of CONTENT.units) {
  if (!unit.id || !unit.name || !unit.gens?.length) {
    fail(unit.id, '-', 0, '单元字段不完整')
    continue
  }
  for (const item of unit.gens) {
    // 生成器可能被包成 { gen, weight }，取出本体再跑
    const gen = typeof item === 'function' ? item : item.gen
    for (let i = 0; i < ROUNDS; i++) {
      const q = gen()
      checked++
      const where = { unit: unit.id, tag: q.tag, round: i }

      if (!q || typeof q !== 'object') {
        fail(where.unit, '?', i, '生成器返回空')
        continue
      }
      if (!q.html || !q.html.trim()) fail(where.unit, q.tag, i, '题干为空', q)
      if (!q.tag) fail(where.unit, q.tag, i, 'tag 为空', q)
      if (!q.explain || !q.explain.trim()) fail(where.unit, q.tag, i, '解析为空', q)
      if (q.answer === undefined || String(q.answer).trim() === '') {
        fail(where.unit, q.tag, i, '答案为空', q)
      }
      if (q.unitId !== unit.id) {
        fail(where.unit, q.tag, i, `unitId 应为 ${unit.id}，实际 ${q.unitId}`, q)
      }
      if (!['number', 'text', 'choice'].includes(q.inputType)) {
        fail(where.unit, q.tag, i, `inputType 非法：${q.inputType}`, q)
      }

      if (q.inputType === 'choice') {
        if (!Array.isArray(q.options) || q.options.length < 2) {
          fail(where.unit, q.tag, i, '选择题选项少于 2 个', q)
        } else {
          const hits = q.options.filter((o) => o === q.answer)
          if (hits.length !== 1) {
            fail(where.unit, q.tag, i, `选择题正确答案出现 ${hits.length} 次`, q)
          }
          if (new Set(q.options).size !== q.options.length) {
            fail(where.unit, q.tag, i, '选项有重复', q)
          }
        }
      }

      if (q.inputType === 'number' && !/^-?\d+(\.\d+)?$/.test(String(q.answer).trim())) {
        fail(where.unit, q.tag, i, `数字题答案不是数字：${q.answer}`, q)
      }
    }
  }
}

// 抽题接口本身也验一下
for (const [unitId, count] of [
  ['u1', 6],
  ['random', 10],
]) {
  const list = buildQuestions(unitId, count)
  if (list.length !== count) {
    fail(unitId, '-', 0, `buildQuestions 返回 ${list.length} 题，期望 ${count}`)
  }
}

if (failures.length > 0) {
  console.error(`✗ 共 ${checked} 题，${failures.length} 处不合格：\n`)
  for (const f of failures.slice(0, 20)) {
    console.error(`  [${f.unit}/${f.tag} 第${f.round}轮] ${f.msg}`)
    if (f.q) console.error('    ', JSON.stringify(f.q).slice(0, 300))
  }
  process.exit(1)
}

console.log(`✓ ${checked} 题全部通过（每生成器 ${ROUNDS} 轮，共 ${CONTENT.units.length} 个单元）`)
