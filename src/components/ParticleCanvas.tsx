import { useEffect, useRef } from 'react'

interface Particle {
  x: number; y: number; vx: number; vy: number
  size: number; alpha: number; life: number; maxLife: number
}

export default function ParticleCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mouse = useRef({ x: 0, y: 0 })
  const particles = useRef<Particle[]>([])
  const raf = useRef<number>(0)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!

    const resize = () => {
      canvas.width = canvas.offsetWidth
      canvas.height = canvas.offsetHeight
    }
    resize()
    window.addEventListener('resize', resize)

    const onMove = (e: MouseEvent) => {
      mouse.current = { x: e.clientX, y: e.clientY }
      for (let i = 0; i < 3; i++) {
        particles.current.push({
          x: e.clientX, y: e.clientY,
          vx: (Math.random() - 0.5) * 1.5,
          vy: (Math.random() - 0.5) * 1.5 - 0.5,
          size: Math.random() * 3 + 1,
          alpha: 1, life: 0,
          maxLife: Math.random() * 60 + 40,
        })
      }
    }
    window.addEventListener('mousemove', onMove)

    // Ambient floating particles
    const ambient: Particle[] = Array.from({ length: 60 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.3,
      vy: -Math.random() * 0.4 - 0.1,
      size: Math.random() * 2 + 0.5,
      alpha: Math.random() * 0.5 + 0.1,
      life: Math.random() * 200,
      maxLife: 300,
    }))

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // Ambient
      for (const p of ambient) {
        p.x += p.vx; p.y += p.vy; p.life++
        if (p.y < 0 || p.life > p.maxLife) {
          p.x = Math.random() * canvas.width
          p.y = canvas.height + 10
          p.life = 0
          p.alpha = Math.random() * 0.5 + 0.1
        }
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(240,180,41,${p.alpha * 0.6})`
        ctx.fill()
      }

      // Mouse trail
      particles.current = particles.current.filter(p => p.life < p.maxLife)
      for (const p of particles.current) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.02; p.life++
        const t = p.life / p.maxLife
        const a = (1 - t) * p.alpha
        const sz = p.size * (1 - t * 0.5)
        ctx.beginPath()
        ctx.arc(p.x, p.y, sz, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(240,180,41,${a * 0.8})`
        ctx.fill()
        // Glow
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, sz * 4)
        grad.addColorStop(0, `rgba(240,180,41,${a * 0.3})`)
        grad.addColorStop(1, 'rgba(240,180,41,0)')
        ctx.beginPath()
        ctx.arc(p.x, p.y, sz * 4, 0, Math.PI * 2)
        ctx.fillStyle = grad
        ctx.fill()
      }

      raf.current = requestAnimationFrame(draw)
    }
    draw()

    return () => {
      cancelAnimationFrame(raf.current)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', onMove)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none"
      style={{ width: '100vw', height: '100vh', zIndex: 1 }}
    />
  )
}
