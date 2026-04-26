import { useEffect, useRef } from 'react'
import './App.css'

// ── Canvas dimensions ────────────────────────────────────────────────
const W = 800, H = 600

// ── Paddle ───────────────────────────────────────────────────────────
const PAD_BASE_W = 100, PAD_H = 12, PAD_Y = 555

// ── Ball ─────────────────────────────────────────────────────────────
const BALL_R = 8

// ── Blocks ───────────────────────────────────────────────────────────
const COLS = 10, ROWS = 5
const BW = 70, BH = 20, BGAP = 4
const BX0 = 15, BY0 = 70

const ROW_COLORS  = ['#ff5555', '#ff9944', '#ffdd33', '#55cc55', '#4499ff']
const ROW_PTS     = [50, 40, 30, 20, 10]

// ── Items ────────────────────────────────────────────────────────────
const ITEM_TYPES  = ['multiball', 'longbar', 'beam']
const ITEM_DROP   = 0.25
const ITEM_ICONS  = { multiball: '🔴', longbar: '📏', beam: '🔫' }
const ITEM_GLOWS  = { multiball: '#ff4444', longbar: '#44aaff', beam: '#ffee44' }

export default function App() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')

    // ── Game state ──────────────────────────────────────────────────
    let phase = 'start'          // start | playing | clear | gameover
    let score = 0, lives = 3, stage = 1

    const pad = { x: W / 2 - PAD_BASE_W / 2, w: PAD_BASE_W }
    let mouseX = null

    let balls      = []
    let blocks     = []
    let items      = []
    let beams      = []
    let particles  = []

    // effect end timestamps (0 = inactive)
    const fx = { longbar: 0, beam: 0 }
    const keys = {}

    // progressive speed-up (every 8 s, +4%, cap 18 px/frame)
    let lastSpeedUp  = 0
    // auto-beam interval (fires every 400 ms while beam is active)
    let lastBeamFire = 0

    // static star field
    const stars = Array.from({ length: 200 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.5 + 0.3,
      phase: Math.random() * Math.PI * 2,
    }))

    // ── Helpers ─────────────────────────────────────────────────────
    function dim(hex, f) {
      const n = parseInt(hex.slice(1), 16)
      return `rgb(${Math.floor(((n >> 16) & 255) * f)},${Math.floor(((n >> 8) & 255) * f)},${Math.floor((n & 255) * f)})`
    }

    function rrect(x, y, w, h, r) {
      ctx.beginPath()
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y)
      ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r)
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h)
      ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r)
      ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath()
    }

    // ── Init ────────────────────────────────────────────────────────
    function initBlocks() {
      blocks = []
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          blocks.push({
            x: BX0 + c * (BW + BGAP),
            y: BY0 + r * (BH + BGAP),
            w: BW, h: BH,
            color: ROW_COLORS[r],
            hp: r < 2 ? 2 : 1,
            pts: ROW_PTS[r],
            alive: true,
          })
        }
      }
    }

    function launchBall() {
      const a   = -Math.PI / 2 + (Math.random() - 0.5) * 0.8
      const spd = 5 + stage * 0.25
      balls = [{
        x: pad.x + pad.w / 2,
        y: PAD_Y - BALL_R - 2,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
      }]
      lastSpeedUp = Date.now()
    }

    function startStage() {
      initBlocks()
      items = []; beams = []; particles = []
      fx.longbar = 0; fx.beam = 0
      lastBeamFire = 0
      pad.w = PAD_BASE_W
      pad.x = W / 2 - pad.w / 2
      launchBall()
      phase = 'playing'
    }

    function startGame() {
      score = 0; lives = 3; stage = 1
      startStage()
    }

    function nextStage() {
      stage++
      startStage()
    }

    // ── Particles ───────────────────────────────────────────────────
    function burst(x, y, color) {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2
        const s = Math.random() * 3 + 1
        particles.push({
          x, y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 1.5,
          r: Math.random() * 4 + 2,
          color,
          life: 1,
          decay: 0.022 + Math.random() * 0.018,
        })
      }
    }

    // ── Item spawn / catch ───────────────────────────────────────────
    function maybeDropItem(x, y) {
      if (Math.random() > ITEM_DROP) return
      const id = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)]
      items.push({ x: x - 16, y, w: 32, h: 32, id, t: 0 })
    }

    function activateItem(item) {
      const now = Date.now()
      if (item.id === 'multiball') {
        balls = [
          ...balls,
          ...balls.map(b => ({
            x: b.x, y: b.y,
            vx: -b.vx + (Math.random() - 0.5),
            vy: b.vy < 0 ? b.vy : -Math.abs(b.vy),
          })),
        ]
      } else if (item.id === 'longbar') {
        fx.longbar = now + 15000
        pad.w = PAD_BASE_W * 1.5
        pad.x = Math.min(W - pad.w, pad.x)
      } else {
        fx.beam = now + 10000
      }
      burst(item.x + item.w / 2, item.y + item.h / 2, ITEM_GLOWS[item.id])
    }

    // ── Ball-block collision ─────────────────────────────────────────
    function collideBallBlocks(ball) {
      for (const b of blocks) {
        if (!b.alive) continue
        const cx = Math.max(b.x, Math.min(ball.x, b.x + b.w))
        const cy = Math.max(b.y, Math.min(ball.y, b.y + b.h))
        const dx = ball.x - cx, dy = ball.y - cy
        if (dx * dx + dy * dy > BALL_R * BALL_R) continue

        b.hp--
        if (b.hp <= 0) {
          b.alive = false
          score += b.pts
          burst(b.x + b.w / 2, b.y + b.h / 2, b.color)
          maybeDropItem(b.x + b.w / 2, b.y + b.h / 2)
        } else {
          b.color = '#888888'
        }

        // pick bounce axis by smaller overlap
        const minH = Math.min(ball.x - b.x, b.x + b.w - ball.x)
        const minV = Math.min(ball.y - b.y, b.y + b.h - ball.y)
        if (minH < minV) ball.vx = -ball.vx
        else             ball.vy = -ball.vy
        return
      }
    }

    // ── Update ───────────────────────────────────────────────────────
    function update() {
      if (phase !== 'playing') return
      const now = Date.now()

      // expire effects
      if (fx.longbar && now > fx.longbar) { fx.longbar = 0; pad.w = PAD_BASE_W }
      if (fx.beam    && now > fx.beam)    fx.beam = 0

      // progressive speed-up: +4% every 8 s, capped at 18 px/frame
      if (lastSpeedUp && now - lastSpeedUp >= 8000) {
        lastSpeedUp = now
        for (const b of balls) {
          const spd = Math.hypot(b.vx, b.vy)
          if (spd < 18) {
            const factor = Math.min(spd * 1.04, 18) / spd
            b.vx *= factor
            b.vy *= factor
          }
        }
      }

      // auto-beam: fire every 400 ms while effect is active
      if (fx.beam && now - lastBeamFire >= 400) {
        lastBeamFire = now
        beams.push({ x: pad.x + pad.w * 0.25 - 3, y: PAD_Y - 18, w: 6, h: 18 })
        beams.push({ x: pad.x + pad.w * 0.75 - 3, y: PAD_Y - 18, w: 6, h: 18 })
      }

      // paddle
      if (mouseX !== null) {
        pad.x = mouseX - pad.w / 2
      } else {
        if (keys['ArrowLeft'])  pad.x -= 7
        if (keys['ArrowRight']) pad.x += 7
      }
      pad.x = Math.max(0, Math.min(W - pad.w, pad.x))

      // balls
      const dead = []
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]
        b.x += b.vx; b.y += b.vy

        if (b.x - BALL_R < 0) { b.x = BALL_R;     b.vx =  Math.abs(b.vx) }
        if (b.x + BALL_R > W) { b.x = W - BALL_R;  b.vx = -Math.abs(b.vx) }
        if (b.y - BALL_R < 0) { b.y = BALL_R;     b.vy =  Math.abs(b.vy) }

        // paddle bounce
        if (b.vy > 0
          && b.y + BALL_R >= PAD_Y && b.y + BALL_R <= PAD_Y + PAD_H + 6
          && b.x >= pad.x - BALL_R  && b.x <= pad.x + pad.w + BALL_R) {
          const rel   = (b.x - pad.x) / pad.w
          const angle = (rel - 0.5) * Math.PI * 0.75
          const spd   = Math.hypot(b.vx, b.vy)
          b.vx = Math.sin(angle) * spd
          b.vy = -Math.cos(angle) * spd
          b.y  = PAD_Y - BALL_R - 1
        }

        collideBallBlocks(b)

        if (b.y - BALL_R > H) dead.push(i)
      }
      for (let i = dead.length - 1; i >= 0; i--) balls.splice(dead[i], 1)

      if (balls.length === 0) {
        lives--
        if (lives <= 0) phase = 'gameover'
        else launchBall()
      }

      // items
      items = items.filter(item => {
        item.y += 2
        item.t += 0.15
        if (item.y + item.h >= PAD_Y && item.y <= PAD_Y + PAD_H
          && item.x + item.w >= pad.x && item.x <= pad.x + pad.w) {
          activateItem(item)
          return false
        }
        return item.y < H + 40
      })

      // beams (pierce-through)
      beams = beams.filter(beam => {
        beam.y -= 14
        for (const b of blocks) {
          if (!b.alive) continue
          if (beam.x < b.x + b.w && beam.x + beam.w > b.x
            && beam.y < b.y + b.h && beam.y + beam.h > b.y) {
            b.hp--
            if (b.hp <= 0) {
              b.alive = false
              score += b.pts
              burst(b.x + b.w / 2, b.y + b.h / 2, b.color)
              maybeDropItem(b.x + b.w / 2, b.y + b.h / 2)
            } else {
              b.color = '#888888'
            }
            return false  // consumed on first hit
          }
        }
        return beam.y + beam.h > 0
      })

      // particles
      particles = particles.filter(p => {
        p.x += p.vx; p.y += p.vy; p.vy += 0.1
        p.life -= p.decay
        return p.life > 0
      })

      // stage clear
      if (blocks.every(b => !b.alive)) {
        score += 500 * stage
        phase = 'clear'
      }
    }

    // ── Draw ────────────────────────────────────────────────────────
    function draw(t) {
      // background
      ctx.fillStyle = '#030b1c'
      ctx.fillRect(0, 0, W, H)

      // stars
      for (const s of stars) {
        const brightness = (Math.sin(t * 0.0008 + s.phase) + 1) * 0.35 + 0.3
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${brightness})`
        ctx.fill()
      }

      // blocks
      ctx.shadowBlur = 8
      for (const b of blocks) {
        if (!b.alive) continue
        ctx.shadowColor = b.color
        const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h)
        g.addColorStop(0, b.color)
        g.addColorStop(1, dim(b.color, 0.55))
        ctx.fillStyle = g
        rrect(b.x, b.y, b.w, b.h, 3)
        ctx.fill()
        // shine stripe
        ctx.fillStyle = 'rgba(255,255,255,0.18)'
        ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, 4)
      }
      ctx.shadowBlur = 0

      // items
      for (const item of items) {
        const pulse = (Math.sin(item.t) + 1) * 0.5
        ctx.shadowBlur = 16 + pulse * 12
        ctx.shadowColor = ITEM_GLOWS[item.id]
        // glow halo
        ctx.beginPath()
        ctx.arc(item.x + item.w / 2, item.y + item.h / 2, item.w / 2 + 5 * pulse, 0, Math.PI * 2)
        ctx.fillStyle = ITEM_GLOWS[item.id] + '33'
        ctx.fill()
        ctx.shadowBlur = 0
        // emoji
        ctx.font = `${item.w}px serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(ITEM_ICONS[item.id], item.x + item.w / 2, item.y + item.h / 2 + 2)
        // orbiting sparkle dots
        for (let k = 0; k < 3; k++) {
          const a  = item.t * 1.6 + k * Math.PI * 2 / 3
          const or = item.w / 2 + 9
          ctx.beginPath()
          ctx.arc(
            item.x + item.w / 2 + Math.cos(a) * or,
            item.y + item.h / 2 + Math.sin(a) * or,
            2.5, 0, Math.PI * 2
          )
          ctx.fillStyle = '#ffffaa'
          ctx.fill()
        }
      }

      // beams
      ctx.shadowBlur = 18
      ctx.shadowColor = '#ffff00'
      for (const beam of beams) {
        const g = ctx.createLinearGradient(0, beam.y, 0, beam.y + beam.h)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(0.3, '#ffff66')
        g.addColorStop(1,   '#ff8800')
        ctx.fillStyle = g
        ctx.fillRect(beam.x, beam.y, beam.w, beam.h)
      }
      ctx.shadowBlur = 0

      // particles
      for (const p of particles) {
        ctx.globalAlpha = p.life
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2)
        ctx.fillStyle = p.color
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // paddle
      ctx.shadowBlur = 16
      ctx.shadowColor = fx.beam ? '#ffff44' : '#88aaff'
      const pg = ctx.createLinearGradient(pad.x, PAD_Y, pad.x, PAD_Y + PAD_H)
      pg.addColorStop(0, fx.beam ? '#ffff99' : '#aaccff')
      pg.addColorStop(1, fx.beam ? '#ff8800' : '#2255cc')
      ctx.fillStyle = pg
      rrect(pad.x, PAD_Y, pad.w, PAD_H, 5)
      ctx.fill()
      ctx.shadowBlur = 0

      // balls
      for (const b of balls) {
        ctx.shadowBlur = 18
        ctx.shadowColor = '#ffaa44'
        const bg = ctx.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, BALL_R)
        bg.addColorStop(0,   '#ffffff')
        bg.addColorStop(0.5, '#ffdd88')
        bg.addColorStop(1,   '#ff6600')
        ctx.beginPath()
        ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2)
        ctx.fillStyle = bg
        ctx.fill()
      }
      ctx.shadowBlur = 0

      // ── HUD ─────────────────────────────────────────────────────
      const now = Date.now()
      ctx.font = 'bold 18px monospace'
      ctx.textBaseline = 'top'
      ctx.fillStyle = '#cce0ff'

      ctx.textAlign = 'left'
      ctx.fillText('❤️ '.repeat(lives), 10, 10)
      ctx.textAlign = 'center'
      ctx.fillText(`SCORE: ${score}`, W / 2, 10)
      ctx.textAlign = 'right'
      ctx.fillText(`STAGE ${stage}`, W - 10, 10)

      // active effect countdown bars
      ctx.font = '13px monospace'
      let ex = 10
      if (fx.beam) {
        const rem = Math.ceil((fx.beam - now) / 1000)
        ctx.textAlign = 'left'
        ctx.fillStyle = '#ffff66'
        ctx.fillText(`🔫 ${rem}s`, ex, 38)
        ex += 70
      }
      if (fx.longbar) {
        const rem = Math.ceil((fx.longbar - now) / 1000)
        ctx.textAlign = 'left'
        ctx.fillStyle = '#66aaff'
        ctx.fillText(`📏 ${rem}s`, ex, 38)
      }

      // ── Overlays ─────────────────────────────────────────────────
      if (phase !== 'playing') {
        ctx.fillStyle = 'rgba(2,6,20,0.82)'
        ctx.fillRect(0, 0, W, H)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        if (phase === 'start') {
          ctx.font = 'bold 50px monospace'
          ctx.fillStyle = '#88ccff'
          ctx.shadowBlur = 26; ctx.shadowColor = '#4488ff'
          ctx.fillText('BLOCK BREAKER', W / 2, H / 2 - 70)
          ctx.shadowBlur = 0
          ctx.font = '19px monospace'
          ctx.fillStyle = '#8899bb'
          ctx.fillText('← / → or Mouse  ·  🔫 beam fires automatically', W / 2, H / 2 + 5)
          ctx.font = 'bold 22px monospace'
          ctx.fillStyle = '#ccddff'
          ctx.fillText('Press  Enter  or  Click  to  Start', W / 2, H / 2 + 70)
        } else if (phase === 'gameover') {
          ctx.font = 'bold 54px monospace'
          ctx.fillStyle = '#ff4444'
          ctx.shadowBlur = 28; ctx.shadowColor = '#ff0000'
          ctx.fillText('GAME OVER', W / 2, H / 2 - 55)
          ctx.shadowBlur = 0
          ctx.font = '26px monospace'
          ctx.fillStyle = '#cccccc'
          ctx.fillText(`FINAL SCORE: ${score}`, W / 2, H / 2 + 10)
          ctx.font = 'bold 20px monospace'
          ctx.fillStyle = '#aaaadd'
          ctx.fillText('Press  Enter  or  Click  to  Retry', W / 2, H / 2 + 65)
        } else if (phase === 'clear') {
          ctx.font = 'bold 50px monospace'
          ctx.fillStyle = '#ffdd44'
          ctx.shadowBlur = 26; ctx.shadowColor = '#ffaa00'
          ctx.fillText(`STAGE ${stage}  CLEAR !`, W / 2, H / 2 - 55)
          ctx.shadowBlur = 0
          ctx.font = '26px monospace'
          ctx.fillStyle = '#cccccc'
          ctx.fillText(`SCORE: ${score}`, W / 2, H / 2 + 10)
          ctx.font = 'bold 20px monospace'
          ctx.fillStyle = '#aaaadd'
          ctx.fillText('Press  Enter  or  Click  for  Next  Stage', W / 2, H / 2 + 65)
        }
      }
    }

    // ── Game loop ────────────────────────────────────────────────────
    let raf
    function loop(t) {
      update()
      draw(t)
      raf = requestAnimationFrame(loop)
    }

    // ── Input ────────────────────────────────────────────────────────
    function onKeyDown(e) {
      keys[e.code] = true
      if (['ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()

      if (e.code === 'Enter') {
        if (phase === 'start' || phase === 'gameover') startGame()
        else if (phase === 'clear') nextStage()
      }
    }
    function onKeyUp(e) { delete keys[e.code] }
    function onMouseMove(e) {
      const rect = canvas.getBoundingClientRect()
      mouseX = (e.clientX - rect.left) * (W / rect.width)
    }
    function onClick() {
      if (phase === 'start' || phase === 'gameover') startGame()
      else if (phase === 'clear') nextStage()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('click', onClick)

    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      canvas.removeEventListener('mousemove', onMouseMove)
      canvas.removeEventListener('click', onClick)
    }
  }, [])

  return (
    <div className="game-wrapper">
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas" />
    </div>
  )
}
