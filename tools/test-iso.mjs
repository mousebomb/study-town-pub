import assert from 'node:assert/strict'
import {
  project,
  unproject,
  anchorAt,
  footprint,
  overlaps,
  depthKey,
  rotated,
  inBounds,
} from '../src/game/iso/project.ts'

let count = 0
/** 记录断言次数，顺便让测试输出可读 */
function check(name, fn) {
  fn()
  count++
  console.log(`  √ ${name}`)
}

const EPS = 1e-9

check('project / unproject 往返一致（含小数输入）', () => {
  const cases = [
    [0, 0],
    [1, 0],
    [0, 1],
    [3, 7],
    [0.25, -1.5],
    [12.75, 6.5],
  ]
  for (const [x, y] of cases) {
    const p = project(x, y)
    const back = unproject(p.sx, p.sy)
    assert.ok(Math.abs(back.x - x) < EPS, `x 往返偏差过大: ${x} → ${back.x}`)
    assert.ok(Math.abs(back.y - y) < EPS, `y 往返偏差过大: ${y} → ${back.y}`)
  }
})

check('x 轴向右下、y 轴向左下（镜像对称）', () => {
  assert.equal(project(1, 0).sx, project(0, 1).sx * -1)
  assert.equal(project(1, 0).sy, project(0, 1).sy)
  // 两条轴都往屏幕下方走
  assert.ok(project(1, 0).sy > 0)
  assert.ok(project(0, 1).sy > 0)
})

check('footprint(2,3,2,3) 覆盖 6 格，x ∈ 2~3、y ∈ 3~5', () => {
  const cells = footprint(2, 3, 2, 3)
  assert.equal(cells.length, 6)
  assert.deepEqual(
    [...new Set(cells.map((c) => c.x))].sort(),
    [2, 3],
  )
  assert.deepEqual(
    [...new Set(cells.map((c) => c.y))].sort(),
    [3, 4, 5],
  )
  // 不能有重复格
  assert.equal(new Set(cells.map((c) => `${c.x},${c.y}`)).size, 6)
})

check('overlaps：完全重叠 / 边贴边 / 角贴角 / 完全分离', () => {
  const a = { x: 0, y: 0, w: 2, d: 2 }
  assert.equal(overlaps(a, { x: 0, y: 0, w: 2, d: 2 }), true, '完全重叠应为 true')
  assert.equal(overlaps(a, { x: 2, y: 0, w: 2, d: 2 }), false, '右边贴边不应相交')
  assert.equal(overlaps(a, { x: 0, y: 2, w: 2, d: 2 }), false, '下边贴边不应相交')
  assert.equal(overlaps(a, { x: 2, y: 2, w: 2, d: 2 }), false, '对角贴角不应相交')
  assert.equal(overlaps(a, { x: 5, y: 5, w: 1, d: 1 }), false, '完全分离不应相交')
  // 对称性：反过来也应得到同样结果
  assert.equal(overlaps({ x: 1, y: 1, w: 2, d: 2 }, a), true)
})

check('depthKey：靠前的物件键值更大', () => {
  const back = depthKey(0, 0, 1, 1)
  const front = depthKey(2, 2, 1, 1)
  assert.ok(front > back, `前缘 ${front} 应大于后缘 ${back}`)
  // 同起点时，占地更大的前缘更靠前
  assert.ok(depthKey(0, 0, 3, 3) > depthKey(0, 0, 1, 1))
})

check('rotated(2,3,1) 宽深互换', () => {
  assert.deepEqual(rotated(2, 3, 1), { w: 3, d: 2 })
  assert.deepEqual(rotated(2, 3, 0), { w: 2, d: 3 })
})

check('水平镜像等价于宽深互换（所以一套素材就够）', () => {
  // 以占地中心为原点做相对投影：镜像后 sx 取反、sy 不变，得到的点集必须与 w/d 互换后的点集重合
  const w = 2
  const d = 3
  const cornersOf = (cw, cd) => [
    [-cw / 2, -cd / 2],
    [cw / 2, -cd / 2],
    [cw / 2, cd / 2],
    [-cw / 2, cd / 2],
  ]
  const at = ([u, v]) => project(u, v)
  const mirrored = cornersOf(w, d).map(([u, v]) => {
    const p = at([u, v])
    return { sx: -p.sx, sy: p.sy }
  })
  const swapped = rotated(w, d, 1)
  const targets = cornersOf(swapped.w, swapped.d).map(at)
  for (const m of mirrored) {
    const hit = targets.some((t) => Math.abs(t.sx - m.sx) < EPS && Math.abs(t.sy - m.sy) < EPS)
    assert.ok(hit, `镜像角点 (${m.sx}, ${m.sy}) 不在互换后的占地里`)
  }
})

check('anchorAt 取占地矩形中心，inBounds 判越界', () => {
  assert.deepEqual(anchorAt(1, 1, 2, 2), project(2, 2))
  assert.equal(inBounds(0, 0, 5, 4, 5, 4), true)
  assert.equal(inBounds(1, 0, 5, 4, 5, 4), false, '右侧越界')
  assert.equal(inBounds(0, 1, 5, 4, 5, 4), false, '下侧越界')
  assert.equal(inBounds(-1, 0, 1, 1, 5, 4), false, '负坐标越界')
})

console.log(`\n全部 ${count} 项断言通过`)
