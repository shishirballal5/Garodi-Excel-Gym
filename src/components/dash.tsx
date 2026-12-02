import { motion } from 'framer-motion'

// Shared building blocks for the admin and member dashboards.

/** Fixed ambient backdrop: aurora glows + faint grid. */
export function DashBackdrop() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden" style={{ background: '#050505' }}>
      <div className="aurora w-[50vw] h-[50vw] -top-[25vw] left-[10vw]" style={{ background: 'radial-gradient(circle, rgba(240,180,41,0.28), transparent 65%)' }} />
      <div className="aurora w-[40vw] h-[40vw] bottom-[-20vw] right-[-10vw]" style={{ background: 'radial-gradient(circle, rgba(255,120,30,0.16), transparent 65%)', animationDelay: '-9s' }} />
      <div className="absolute inset-0 opacity-[0.035]" style={{
        backgroundImage: 'linear-gradient(#f0b429 1px, transparent 1px), linear-gradient(90deg, #f0b429 1px, transparent 1px)',
        backgroundSize: '48px 48px',
        maskImage: 'radial-gradient(ellipse 80% 70% at 50% 0%, #000 30%, transparent 80%)',
      }} />
    </div>
  )
}

/** Section heading: small mono eyebrow, chrome + gold title, optional action on the right. */
export function PageHeading({ eyebrow, title, accent, action }: {
  eyebrow?: string; title: string; accent?: string; action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
      <div>
        {eyebrow && (
          <p className="flex items-center gap-2 text-gold text-[10px] uppercase tracking-[0.35em] mb-2" style={{ fontFamily: 'JetBrains Mono' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_10px_#f0b429]" />{eyebrow}
          </p>
        )}
        <h2 className="text-4xl md:text-5xl font-black tracking-tight leading-none" style={{ fontFamily: 'Oswald' }}>
          <span className="text-chrome">{title}</span>
          {accent && <> <span className="text-metal">{accent}</span></>}
        </h2>
      </div>
      {action}
    </div>
  )
}

/** Frosted glass card with optional title row. */
export function Panel({ title, right, children, className = '', delay = 0 }: {
  title?: string; right?: React.ReactNode; children: React.ReactNode; className?: string; delay?: number
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay }}
      className={`glass rounded-2xl p-6 ${className}`}>
      {title && (
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-bold text-white tracking-wide" style={{ fontFamily: 'Oswald' }}>{title}</h3>
          {right}
        </div>
      )}
      {children}
    </motion.div>
  )
}

/** Active / Expired pill with a glowing dot. */
export function StatusPill({ status }: { status: string }) {
  const ok = status === 'Active'
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1
      ${ok ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25' : 'bg-red-400/10 text-red-300 ring-red-400/25'}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${ok ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-red-400 shadow-[0_0_8px_#f87171]'}`} />
      {status}
    </span>
  )
}

/** Gold-gradient initials avatar. */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className="shrink-0 rounded-full flex items-center justify-center font-bold text-black ring-2 ring-black/60"
      style={{ width: size, height: size, fontSize: size * 0.36, fontFamily: 'Oswald', background: 'linear-gradient(135deg, #ffe08a, #f0b429 50%, #a8700f)' }}>
      {initials}
    </div>
  )
}

/** Circular progress ring. */
export function Ring({ pct, size = 120, stroke = 8, color = '#f0b429', children }: {
  pct: number; size?: number; stroke?: number; color?: string; children?: React.ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={{ duration: 1.3, ease: 'easeOut', delay: 0.2 }}
          style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

/** Glass modal shell used by forms and QR popups. */
export function Modal({ onClose, children, className = 'max-w-md' }: { onClose: () => void; children: React.ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(12px)' }}
      onClick={onClose}>
      <motion.div initial={{ scale: 0.9, y: 30, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} exit={{ scale: 0.92, y: 20, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className={`holo-border glow-gold rounded-3xl p-8 w-full ${className}`}
        onClick={e => e.stopPropagation()}>
        {children}
      </motion.div>
    </motion.div>
  )
}

/** QR code presented on a white rounded tile with gold HUD corners. */
export function QRFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative inline-block">
      <div className="absolute -inset-6 rounded-[2rem] bg-gold/20 blur-2xl" />
      <div className="relative bg-white rounded-2xl p-5 shadow-[0_20px_60px_-15px_rgba(240,180,41,0.5)]">{children}</div>
      {['-top-3 -left-3 border-t-2 border-l-2 rounded-tl-xl', '-top-3 -right-3 border-t-2 border-r-2 rounded-tr-xl',
        '-bottom-3 -left-3 border-b-2 border-l-2 rounded-bl-xl', '-bottom-3 -right-3 border-b-2 border-r-2 rounded-br-xl'].map(c => (
        <div key={c} className={`absolute w-7 h-7 border-gold ${c}`} />
      ))}
    </div>
  )
}

export const labelCls = 'text-[10px] uppercase tracking-[0.25em] text-gold font-semibold mb-2 block'
