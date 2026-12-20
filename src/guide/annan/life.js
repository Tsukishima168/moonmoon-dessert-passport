// Kiwimu 沿著地圖上的路走。座標是底圖 1024 × 1536 的像素，指的是腳踩的位置。
// 素材分兩層：左半 300 × 350 是完整身體，右半是靴子，靴筒藏在身體後面。
const MAP = [1024, 1536]
const SPINE = [[600, 1225], [585, 1150], [540, 1075], [480, 990], [405, 900], [375, 830], [430, 765], [520, 700], [612, 635], [645, 580], [598, 528], [540, 495]]
const SHOP = 6
const BRANCH = { pass: [[600, 1225], [500, 1215], [395, 1200]], door: [[585, 1150], [610, 1110], [628, 1070]] }

const curve = (pts, n = 10) => {
  const out = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] ?? pts[i], b = pts[i], c = pts[i + 1], d = pts[i + 2] ?? c
    for (let k = 0; k < n; k++) {
      const t = k / n
      out.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)))
    }
  }
  return [...out, pts.at(-1)]
}

// 一棵樹：主路一條，護照和取貨各一條岔路。每個點只記得往廣場方向的上一個點。
const nodes = [], parent = []
const grow = (pts, from) => pts.forEach(p => { parent.push(from); from = nodes.push(p) - 1 })
const STEP = 10
grow(curve(SPINE, STEP), -1)
const goal = { home: 0, shop: SHOP * STEP, quiz: nodes.length - 1 }
for (const [key, at] of [['pass', 0], ['door', STEP]]) {
  grow(curve(BRANCH[key], STEP).slice(1), at)
  goal[key] = nodes.length - 1
}
const up = i => { const list = []; for (; i >= 0; i = parent[i]) list.push(i); return list }
function route(a, b) {
  const from = up(a), to = up(b)
  const meet = from.find(i => to.includes(i))
  return [...from.slice(0, from.indexOf(meet) + 1), ...to.slice(0, to.indexOf(meet)).reverse()]
}
// 越遠越小：前景 1，橋邊約 .42。
const depth = y => y > 775 ? 1 - (1225 - y) / 450 * .38 : .62 - (775 - y) / 280 * .2
// 停下來時面向那個地方。
const LOOK = { shop: -1, quiz: 1, door: 1, pass: -1 }
const WIDTH = 246      // 前景時 300 單位寬的角色，在底圖上佔的寬度
const STRIDE = 80      // 角色座標裡一步的長度

export function bringToLife(chart, onArrival = (key) => {}) {
  function arrived(key) {
    chart.dataset.arrived = key
    onArrival(key)
  }
  const walker = chart.querySelector('.walker')
  const canvas = walker.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return { go() {}, stop() {} }
  const sprite = new Image()
  const motion = matchMedia('(prefers-reduced-motion:reduce)')
  let [x, y] = nodes[0]
  let path = [], near = 0, done = 0, total = 0, rate = 0
  let phase = 0, dirX = 1, dirY = 0, face = 1, squash = 0, pace = 0, landed = -9
  let frame = 0, last = 0

  // 轉身時身體縮一下再彈回來，不會變成薄片。
  function turn(to) { if (to !== face) { face = to; squash = .2 } }

  function foot(side, moving) {
    const cycle = (phase + side) % 2
    const lift = cycle < 1 ? 0 : Math.sin(Math.PI * (cycle - 1))
    const swing = cycle < 1 ? .5 - cycle : cycle - 1.5
    const along = Math.abs(dirX)
    // 站著時兩腳並開；走路時著地的那隻腳，後退的量剛好等於身體前進的量。
    const rest = side ? 24 : -24
    const dx = rest * (1 - moving * along) + swing * STRIDE * moving * along
    const dy = swing * dirY * 16 * moving - lift * 24 * moving - (side ? 5 : 0)
    ctx.save()
    ctx.translate(139 + dx, 262 + dy)
    ctx.rotate(-lift * .42 * moving * along)
    ctx.translate(-101, -262)
    ctx.drawImage(sprite, 300, 0, 300, 350, 0, 0, 300, 350)
    ctx.restore()
  }

  function draw(now) {
    const t = now / 1000
    const scale = depth(y)
    walker.style.left = x / MAP[0] * 100 + '%'
    walker.style.top = y / MAP[1] * 100 + '%'
    walker.style.width = WIDTH * scale / MAP[0] * 100 + '%'
    if (!sprite.naturalWidth) return
    const still = motion.matches
    const hop = still ? 0 : Math.max(0, Math.sin(Math.min(1, (t - landed) / .42) * Math.PI)) * 16
    const bob = Math.abs(Math.sin(phase * Math.PI)) * 7 * pace
    const breath = still ? 0 : Math.sin(t * 2.1) * .009 * (1 - pace)
    ctx.clearRect(0, 0, 300, 350)
    ctx.save()
    ctx.translate(150, 0); ctx.scale(face * (1 - squash), 1 + squash * .25); ctx.translate(-150, -hop)
    foot(1, pace); foot(0, pace)
    ctx.translate(139, 267 - bob); ctx.scale(1 - breath, 1 + breath)
    ctx.rotate(Math.sin(phase * Math.PI) * .025 * pace)
    ctx.translate(-139, -267)
    ctx.drawImage(sprite, 0, 0, 300, 350, 0, 0, 300, 350)
    ctx.restore()
  }

  function tick(now) {
    const dt = Math.min(.05, (now - (last || now)) / 1000)
    last = now
    if (path.length) {
      // 起步和停下各留一小段緩衝。
      const ease = Math.min(1, .35 + done * .8, .35 + Math.max(0, total - done) * .8)
      let steps = rate * ease * dt // 總步數是估的，以路徑走完為準
      done += steps; phase += steps
      while (path.length && steps > 0) {
        const [tx, ty] = nodes[path[0]]
        const gap = Math.hypot(tx - x, ty - y)
        const unit = STRIDE * WIDTH / 300 * depth(y)
        const move = Math.min(gap, steps * unit)
        if (gap > .01) {
          const k = Math.min(1, dt * 9)
          dirX += ((tx - x) / gap - dirX) * k
          dirY += ((ty - y) / gap - dirY) * k
          x += (tx - x) / gap * move; y += (ty - y) / gap * move
        }
        steps -= move / unit
        if (gap - move < .01) near = path.shift()
        else break
      }
      if (Math.abs(dirX) > .25) turn(Math.sign(dirX))
      pace = Math.min(1, pace + dt * 8)
      if (!path.length) { landed = now / 1000; turn(LOOK[chart.dataset.target] ?? face); arrived(chart.dataset.target) }
    } else pace = Math.max(0, pace - dt * 8)
    squash = Math.max(0, squash - dt * 1.4)
    draw(now)
    frame = motion.matches || document.hidden ? 0 : requestAnimationFrame(tick)
  }
  const wake = () => { if (!frame) { last = 0; frame = requestAnimationFrame(tick) } }

  function go(key) {
    const to = goal[key]
    if (to === undefined) return
    chart.dataset.target = key
    delete chart.dataset.arrived
    // 走到一半改去別處：從最近經過的點重新找路，已經朝對的方向就不回頭。
    const list = route(near, to)
    path = list.length > 1 && Math.hypot(nodes[near][0] - x, nodes[near][1] - y) < .5 ? list.slice(1)
      : path.length && list[1] === path[0] ? list.slice(1) : list
    if (motion.matches) {
      near = to; path = []; pace = 0; face = LOOK[key] ?? face; squash = 0;
      [x, y] = nodes[to]
      arrived(key)
      draw(performance.now())
      return
    }
    done = 0; total = 0
    let px = x, py = y
    for (const i of path) {
      const [nx, ny] = nodes[i]
      total += Math.hypot(nx - px, ny - py) / (STRIDE * WIDTH / 300 * depth((py + ny) / 2));
      [px, py] = nodes[i]
    }
    // 近的地方慢慢走，遠的地方腳步快一點，最遠也不超過約四秒。
    rate = Math.min(6.2, Math.max(3.4, total / 3.2))
    if (total < .05) { path = []; landed = performance.now() / 1000; arrived(key) }
    wake()
  }
  const settle = () => {
    if (motion.matches && path.length) go(chart.dataset.target)
    if (motion.matches) { cancelAnimationFrame(frame); frame = 0; pace = 0; draw(performance.now()) } else if (!document.hidden) wake()
  }
  sprite.onload = () => { draw(performance.now()); settle() }
  sprite.src = '/assets/guide/island/kiwimu-layers.webp'
  draw(0)
  motion.addEventListener('change', settle)
  document.addEventListener('visibilitychange', settle)
  return {
    go,
    stop() {
      sprite.onload = null
      cancelAnimationFrame(frame)
      motion.removeEventListener('change', settle)
      document.removeEventListener('visibilitychange', settle)
    },
  }
}
