import { useState, useEffect, useRef } from 'react'
import { motion, useInView } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { useTilt } from '@/hooks/useTilt'
import { useCountUp } from '@/hooks/useCountUp'

// ── Animated entrance wrapper ────────────────────────────────────────────────

export function Reveal({ children, delay = 0, className = '', direction = 'up' }: {
  children: React.ReactNode; delay?: number; className?: string; direction?: 'up' | 'left' | 'right' | 'none'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, margin: '-60px' })
  const initial = direction === 'up' ? { y: 50, opacity: 0 }
    : direction === 'left' ? { x: -60, opacity: 0 }
    : direction === 'right' ? { x: 60, opacity: 0 }
    : { opacity: 0 }
  return (
    <motion.div ref={ref} initial={initial} animate={inView ? { x: 0, y: 0, opacity: 1 } : initial}
      transition={{ duration: 0.7, delay, ease: [0.25, 0.46, 0.45, 0.94] }} className={className}>
      {children}
    </motion.div>
  )
}

// ── Section Title ─────────────────────────────────────────────────────────────

export function SectionTitle({ label, title, subtitle, center = true }: {
  label?: string; title: string; subtitle?: string; center?: boolean
}) {
  return (
    <Reveal className={`mb-16 ${center ? 'text-center' : ''}`}>
      {label && (
        <p className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[10px] uppercase tracking-[0.35em] text-gold font-semibold mb-5"
          style={{ fontFamily: 'JetBrains Mono, monospace' }}>
          <span className="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_10px_#f0b429]" />
          {label}
        </p>
      )}
      <h2 className="text-5xl md:text-7xl font-black leading-[0.95] tracking-tight text-chrome"
        style={{ fontFamily: 'Oswald, sans-serif' }}>
        {title}
      </h2>
      <div className={`h-px mt-5 ${center ? 'mx-auto w-32' : 'w-32'}`}
        style={{ background: center ? 'linear-gradient(90deg, transparent, #f0b429, transparent)' : 'linear-gradient(90deg, #f0b429, transparent)' }} />
      {subtitle && (
        <p className={`text-muted mt-5 max-w-lg leading-relaxed text-sm md:text-base ${center ? 'mx-auto' : ''}`} style={{ color: '#8a8a8a' }}>
          {subtitle}
        </p>
      )}
    </Reveal>
  )
}

// ── Gold Button ───────────────────────────────────────────────────────────────

export function GoldBtn({ children, onClick, className = '', type = 'button', size = 'md', outline = false }: {
  children: React.ReactNode; onClick?: () => void; className?: string
  type?: 'button' | 'submit'; size?: 'sm' | 'md' | 'lg'; outline?: boolean
}) {
  const sizeMap = { sm: 'px-5 py-2 text-xs', md: 'px-7 py-3.5 text-xs', lg: 'px-10 py-4 text-sm' }
  const magnetRef = useRef<HTMLButtonElement>(null)

  const onMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = magnetRef.current!
    const rect = el.getBoundingClientRect()
    const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.3
    const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.3
    el.style.transform = `translate(${dx}px, ${dy}px)`
  }
  const onLeave = () => {
    const el = magnetRef.current!
    el.style.transform = 'translate(0,0)'
    el.style.transition = 'transform 0.4s ease'
  }

  const base = outline
    ? 'glass holo-border text-gold hover:text-white hover:bg-gold/10'
    : 'text-black shadow-[0_10px_40px_-8px_rgba(240,180,41,0.65),inset_0_1px_0_rgba(255,255,255,0.6)] hover:shadow-[0_14px_50px_-6px_rgba(240,180,41,0.9),inset_0_1px_0_rgba(255,255,255,0.6)]'

  return (
    <button ref={magnetRef} type={type} onClick={onClick} onMouseMove={onMove} onMouseLeave={onLeave}
      className={`${base} shine-sweep rounded-full font-bold tracking-[0.18em] uppercase transition-[box-shadow,background-color,color] duration-300
        relative group ${sizeMap[size]} ${className}`}
      style={{
        fontFamily: 'Oswald, sans-serif',
        background: outline ? undefined : 'linear-gradient(180deg, #ffe08a 0%, #f0b429 45%, #c9921a 100%)',
      }}>
      <span className="relative z-10 inline-flex items-center gap-2">
        {children}
        {!outline && <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>}
      </span>
    </button>
  )
}

// ── 3D Tilt Card ─────────────────────────────────────────────────────────────

export function TiltCard({ children, className = '', intensity = 10, style, onClick }: {
  children: React.ReactNode; className?: string; intensity?: number; style?: React.CSSProperties; onClick?: () => void
}) {
  const { ref, onMove, onLeave } = useTilt(intensity)
  return (
    <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} onClick={onClick}
      className={`relative cursor-default ${className}`} style={{ transformStyle: 'preserve-3d', ...style }}>
      <div className="tilt-shine absolute inset-0 pointer-events-none z-10 transition-all duration-300" />
      {children}
    </div>
  )
}

// ── Stat Counter ─────────────────────────────────────────────────────────────

export function StatCounter({ value, suffix = '', label }: { value: number; suffix?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true })
  const count = useCountUp(value, 2200, inView)
  return (
    <div ref={ref} className="glass hud-corners rounded-2xl text-center px-4 py-8 transition-transform duration-300 hover:-translate-y-1">
      <div className="text-5xl md:text-6xl font-black text-metal leading-none drop-shadow-[0_0_25px_rgba(240,180,41,0.35)]" style={{ fontFamily: 'Oswald, sans-serif' }}>
        {count}{suffix}
      </div>
      <div className="text-[10px] uppercase tracking-[0.35em] mt-3" style={{ color: '#8a8a8a', fontFamily: 'JetBrains Mono, monospace' }}>{label}</div>
    </div>
  )
}

// ── Payment QR ───────────────────────────────────────────────────────────────

/** Real, scannable QR code. Pass a `upi://pay?...` link (see `upiLink` in gymData). */
export function QRCode({ value, size = 200 }: { value: string; size?: number }) {
  return <QRCodeSVG value={value} size={size} level="M" bgColor="#ffffff" fgColor="#060606" />
}

// ── Page transition wrapper ───────────────────────────────────────────────────

export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
    >
      {children}
    </motion.div>
  )
}
