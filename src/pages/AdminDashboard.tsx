import { useEffect, useState } from 'react'
import { useNavigate, NavLink, Link, Routes, Route, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import gymLogo from '@/imports/images.png'
import { GoldBtn, QRCode, TiltCard, PageTransition } from '@/components/shared'
import { DashBackdrop, PageHeading, Panel, StatusPill, Avatar, Ring, Modal, QRFrame, labelCls } from '@/components/dash'
import { MEMBERS as INIT_MEMBERS, TRAINERS as INIT_TRAINERS, PLANS, GALLERY, UPI, upiLink } from '@/data/gymData'
import { getUser, hasPermission, logout as apiLogout, restoreSession, type AuthUser } from '@/lib/api'
import LiveMembers from '@/pages/admin/LiveMembers'
import PlansAdmin from '@/pages/admin/PlansAdmin'

// ── Sidebar ───────────────────────────────────────────────────────────────────

// `permission` mirrors the backend permission for that area. Hiding items is only a convenience:
// the API enforces every permission itself.
const NAV: { to: string; label: string; icon: string; permission?: string }[] = [
  { to: '/admin/dashboard', label: 'Overview', icon: '◈' },
  { to: '/admin/dashboard/members', label: 'Members', icon: '👥', permission: 'members.read' },
  { to: '/admin/dashboard/plans', label: 'Plans', icon: '🏷️', permission: 'plans.manage' },
  { to: '/admin/dashboard/trainers', label: 'Trainers', icon: '💪', permission: 'trainers.manage' },
  { to: '/admin/dashboard/payments', label: 'Payments', icon: '💳', permission: 'payments.read' },
  { to: '/admin/dashboard/gallery', label: 'Gallery', icon: '🖼️', permission: 'content.manage' },
]

const SIDEBAR_OPEN = 232
const SIDEBAR_CLOSED = 88

function AdminSidebar({ user, collapsed, setCollapsed, onLogout }: { user: AuthUser; collapsed: boolean; setCollapsed: (v: boolean) => void; onLogout: () => void }) {
  const fade = { initial: { opacity: 0, x: -6 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -6 } }
  return (
    <motion.aside
      animate={{ width: collapsed ? SIDEBAR_CLOSED - 24 : SIDEBAR_OPEN - 24 }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      className="glass fixed left-3 top-3 bottom-3 z-40 flex flex-col rounded-3xl overflow-hidden"
      style={{ backgroundColor: 'rgba(12,10,6,0.78)' }}
    >
      <div className="h-20 flex items-center gap-3 px-3 border-b border-white/5">
        <img src={gymLogo} alt="" className="w-10 h-10 shrink-0 rounded-full object-cover ring-1 ring-gold/50 shadow-[0_0_20px_rgba(240,180,41,0.45)]" />
        <AnimatePresence>
          {!collapsed && (
            <motion.div {...fade} className="leading-tight whitespace-nowrap">
              <div className="text-sm font-black text-metal tracking-[0.15em]" style={{ fontFamily: 'Oswald' }}>GARODI EXCEL</div>
              <div className="text-gray-500 text-[10px] uppercase tracking-[0.25em]" style={{ fontFamily: 'JetBrains Mono' }}>Control Panel</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
        {!collapsed && (
          <p className="px-3 pt-2 pb-1 text-[9px] uppercase tracking-[0.35em] text-gray-600" style={{ fontFamily: 'JetBrains Mono' }}>Menu</p>
        )}
        {NAV.filter(item => !item.permission || hasPermission(user, item.permission)).map(item => (
          <NavLink key={item.to} to={item.to} end={item.to === '/admin/dashboard'} title={item.label}
            className={({ isActive }) => `relative flex items-center gap-3 ${collapsed ? 'px-1' : 'px-2'} py-2 rounded-xl transition-colors duration-200
              ${isActive ? 'text-black' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span layoutId="admin-nav" className="absolute inset-0 rounded-xl shadow-[0_8px_30px_-6px_rgba(240,180,41,0.7)]"
                    style={{ background: 'linear-gradient(135deg, #ffe08a, #f0b429 55%, #c9921a)' }}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }} />
                )}
                <span className={`relative w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-base ${isActive ? 'bg-black/15' : 'bg-white/5'}`}>
                  {item.icon}
                </span>
                <AnimatePresence>
                  {!collapsed && (
                    <motion.span {...fade} className="relative text-xs uppercase tracking-[0.15em] font-bold whitespace-nowrap" style={{ fontFamily: 'Oswald' }}>
                      {item.label}
                    </motion.span>
                  )}
                </AnimatePresence>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-white/5 space-y-1">
        <Link to="/" title="Website" className={`flex items-center gap-3 ${collapsed ? 'px-1' : 'px-2'} py-2 rounded-xl text-gray-500 hover:text-white hover:bg-white/5 transition-colors`}>
          <span className="w-8 h-8 shrink-0 rounded-lg bg-white/5 flex items-center justify-center">🌐</span>
          <AnimatePresence>{!collapsed && <motion.span {...fade} className="text-xs uppercase tracking-[0.15em] whitespace-nowrap" style={{ fontFamily: 'Oswald' }}>Website</motion.span>}</AnimatePresence>
        </Link>
        <button onClick={onLogout} title="Logout" className={`w-full flex items-center gap-3 ${collapsed ? 'px-1' : 'px-2'} py-2 rounded-xl text-red-400/70 hover:text-red-300 hover:bg-red-500/10 transition-colors`}>
          <span className="w-8 h-8 shrink-0 rounded-lg bg-red-500/10 flex items-center justify-center">⏻</span>
          <AnimatePresence>{!collapsed && <motion.span {...fade} className="text-xs uppercase tracking-[0.15em] whitespace-nowrap" style={{ fontFamily: 'Oswald' }}>Logout</motion.span>}</AnimatePresence>
        </button>
        <button onClick={() => setCollapsed(!collapsed)} title={collapsed ? 'Expand' : 'Collapse'}
          className="w-full flex items-center justify-center h-9 rounded-xl text-gray-500 hover:text-gold hover:bg-white/5 transition-colors">
          <motion.span animate={{ rotate: collapsed ? 180 : 0 }}>«</motion.span>
        </button>
      </div>
    </motion.aside>
  )
}

// ── Overview ─────────────────────────────────────────────────────────────────

function Overview({ members }: { members: typeof INIT_MEMBERS }) {
  const active = members.filter(m => m.status === 'Active').length
  const expired = members.filter(m => m.status === 'Expired').length
  const revenue = members.reduce((s, m) => s + m.paid, 0)
  const activePct = members.length ? Math.round((active / members.length) * 100) : 0

  const stats = [
    { label: 'Total Members', value: members.length, sub: 'Registered', icon: '👥', tint: 'from-white/20' },
    { label: 'Active', value: active, sub: `${activePct}% of members`, icon: '⚡', tint: 'from-emerald-400/30' },
    { label: 'Expired', value: expired, sub: 'Need renewal', icon: '⏳', tint: 'from-red-400/30' },
    { label: 'Revenue', value: `₹${revenue.toLocaleString()}`, sub: 'Total collected', icon: '₹', tint: 'from-gold/40' },
  ]

  return (
    <div>
      <PageHeading eyebrow="Command Center" title="DASHBOARD" accent="OVERVIEW" />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {stats.map((s, i) => (
          <motion.div key={s.label} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.07 }}>
            <TiltCard intensity={5} className="glass hud-corners rounded-2xl p-5 overflow-hidden">
              <div className={`absolute -top-12 -right-12 w-32 h-32 rounded-full bg-gradient-to-br ${s.tint} to-transparent blur-2xl pointer-events-none`} />
              <div className="relative flex justify-between items-start mb-4">
                <span className="text-[10px] uppercase tracking-[0.25em] text-gray-400" style={{ fontFamily: 'JetBrains Mono' }}>{s.label}</span>
                <span className="w-9 h-9 rounded-xl bg-white/5 ring-1 ring-white/10 flex items-center justify-center text-gold font-bold">{s.icon}</span>
              </div>
              <p className={`relative text-4xl font-black ${s.label === 'Revenue' ? 'text-metal' : 'text-chrome'}`} style={{ fontFamily: 'Oswald' }}>{s.value}</p>
              <p className="relative text-xs text-gray-500 mt-1">{s.sub}</p>
            </TiltCard>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel title="Recent Registrations" className="lg:col-span-2" delay={0.2}
          right={<Link to="/admin/dashboard/members" className="text-xs text-gold hover:text-white transition-colors">View all →</Link>}>
          <div className="space-y-2">
            {members.slice(-5).reverse().map(m => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.03] transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.name} />
                  <div className="min-w-0">
                    <p className="text-white font-semibold text-sm truncate">{m.name}</p>
                    <p className="text-xs text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>{m.id} · {m.plan}</p>
                  </div>
                </div>
                <StatusPill status={m.status} />
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Membership Health" delay={0.3}>
          <div className="flex justify-center mb-6">
            <Ring pct={activePct} size={140} stroke={10}>
              <span className="text-3xl font-black text-metal" style={{ fontFamily: 'Oswald' }}>{activePct}%</span>
              <span className="text-[9px] uppercase tracking-[0.25em] text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>Active</span>
            </Ring>
          </div>
          {PLANS.map(p => {
            const count = members.filter(m => m.plan === p.name).length
            const pct = members.length ? Math.round((count / members.length) * 100) : 0
            return (
              <div key={p.name} className="mb-3.5">
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="text-gray-300">{p.name}</span>
                  <span className="text-gold text-xs" style={{ fontFamily: 'JetBrains Mono' }}>{count} · {pct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                  <motion.div className="h-full rounded-full shadow-[0_0_10px_rgba(240,180,41,0.6)]"
                    style={{ background: 'linear-gradient(90deg, #a8700f, #f0b429, #ffe08a)' }}
                    initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1, delay: 0.3 }} />
                </div>
              </div>
            )
          })}
        </Panel>
      </div>
    </div>
  )
}

// ── Trainers ──────────────────────────────────────────────────────────────────

function Trainers({ trainers, setTrainers }: { trainers: any[]; setTrainers: any }) {
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', role: '', experience: '', specialization: '', contact: '' })

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    setTrainers((prev: any[]) => [...prev, { ...form, id: prev.length + 1, photo: 'https://images.unsplash.com/photo-1567013127542-490d757e51fc?w=400&h=500&fit=crop&auto=format', achievements: [], rating: 4.7, clients: 0 }])
    setForm({ name: '', role: '', experience: '', specialization: '', contact: '' })
    setShowForm(false)
  }

  return (
    <div>
      <PageHeading eyebrow="Coaching Staff" title="TRAINERS" accent={`(${trainers.length})`}
        action={<GoldBtn onClick={() => setShowForm(true)}>+ Add Trainer</GoldBtn>} />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {trainers.map((t: any, i: number) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}>
            <TiltCard intensity={5} className="glass rounded-2xl p-5 flex gap-4 hover:border-gold/40 transition-colors">
              <div className="relative shrink-0">
                <img src={t.photo} alt={t.name} className="w-20 h-20 object-cover rounded-2xl ring-1 ring-gold/30" />
                <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/80 ring-1 ring-gold/40 px-2 py-0.5 text-[10px] text-gold whitespace-nowrap">★ {t.rating}</span>
              </div>
              <div className="min-w-0">
                <p className="text-gold text-[10px] uppercase tracking-[0.15em] font-semibold truncate mb-1" style={{ fontFamily: 'JetBrains Mono' }}>{t.specialization}</p>
                <h3 className="text-white text-lg font-bold leading-tight" style={{ fontFamily: 'Oswald' }}>{t.name}</h3>
                <p className="text-gray-500 text-xs">{t.role}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-gray-300">⏱ {t.experience}</span>
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-gray-300">{t.clients}+ clients</span>
                </div>
                {t.contact && <p className="text-gray-500 text-xs mt-2">📞 {t.contact}</p>}
              </div>
            </TiltCard>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {showForm && (
          <Modal onClose={() => setShowForm(false)}>
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-2xl font-black text-chrome" style={{ fontFamily: 'Oswald' }}>ADD TRAINER</h3>
              <button onClick={() => setShowForm(false)} className="w-8 h-8 rounded-full bg-white/5 text-gray-400 hover:text-white hover:bg-white/10">✕</button>
            </div>
            <form onSubmit={add} className="space-y-4">
              {[
                { key: 'name', label: 'Full Name', ph: 'Trainer name' },
                { key: 'role', label: 'Role / Title', ph: 'Senior Fitness Trainer' },
                { key: 'experience', label: 'Experience', ph: '5 Years' },
                { key: 'specialization', label: 'Specialization', ph: 'Strength · Cardio' },
                { key: 'contact', label: 'Contact', ph: '+91 XXXXX XXXXX' },
              ].map(f => (
                <div key={f.key}>
                  <label className={labelCls} style={{ fontFamily: 'JetBrains Mono' }}>{f.label}</label>
                  <input required value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    placeholder={f.ph} className="input-gold" />
                </div>
              ))}
              <div className="flex gap-3 pt-2">
                <GoldBtn type="submit">Add Trainer</GoldBtn>
                <GoldBtn outline onClick={() => setShowForm(false)}>Cancel</GoldBtn>
              </div>
            </form>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Payments ──────────────────────────────────────────────────────────────────

function Payments({ members }: { members: typeof INIT_MEMBERS }) {
  const [fullQR, setFullQR] = useState(false)
  // Counter QR has no fixed amount — the member enters it in their UPI app.
  const counterQR = upiLink({ note: 'Garodi Excel Gym membership' })
  const revenue = members.reduce((s, m) => s + m.paid, 0)

  return (
    <div>
      <PageHeading eyebrow="Finance" title="PAYMENTS" accent="& QR" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* QR */}
        <TiltCard intensity={4} className="holo-border glow-gold-sm rounded-3xl p-8 text-center">
          <p className="text-[10px] uppercase tracking-[0.35em] text-gold mb-2" style={{ fontFamily: 'JetBrains Mono' }}>Scan to Pay</p>
          <h3 className="text-2xl font-black text-chrome mb-1" style={{ fontFamily: 'Oswald' }}>PAYMENT QR CODE</h3>
          <p className="text-gray-500 text-xs mb-8">Display at counter for member payments</p>
          <div className="mb-8"><QRFrame><QRCode value={counterQR} size={200} /></QRFrame></div>
          <p className="text-gold text-sm mb-1" style={{ fontFamily: 'JetBrains Mono' }}>{UPI.id}</p>
          <p className="text-white font-bold text-lg mb-3" style={{ fontFamily: 'Oswald' }}>GARODI EXCEL MULTI GYM</p>
          <div className="flex flex-wrap justify-center gap-2 mb-6">
            {['PhonePe', 'GPay', 'Paytm', 'BHIM', 'All UPI'].map(a => (
              <span key={a} className="rounded-full bg-white/5 ring-1 ring-white/10 px-2.5 py-1 text-[11px] text-gray-300">{a}</span>
            ))}
          </div>
          <GoldBtn onClick={() => setFullQR(true)}>Fullscreen QR</GoldBtn>
        </TiltCard>

        <div className="space-y-6">
          <Panel title="Revenue Summary" delay={0.1}>
            {PLANS.map(p => {
              const planM = members.filter(m => m.plan === p.name)
              const rev = planM.reduce((s, m) => s + m.paid, 0)
              const pct = revenue ? (rev / revenue) * 100 : 0
              return (
                <div key={p.name} className="py-2.5">
                  <div className="flex justify-between items-end mb-1.5">
                    <div>
                      <p className="text-white text-sm">{p.name}</p>
                      <p className="text-[11px] text-gray-500">{planM.length} member{planM.length !== 1 ? 's' : ''}</p>
                    </div>
                    <span className="text-gold font-semibold" style={{ fontFamily: 'JetBrains Mono' }}>₹{rev.toLocaleString()}</span>
                  </div>
                  <div className="h-1 rounded-full bg-white/5 overflow-hidden">
                    <motion.div className="h-full rounded-full bg-gradient-to-r from-gold-dim to-gold-bright"
                      initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1, delay: 0.3 }} />
                  </div>
                </div>
              )
            })}
            <div className="flex justify-between items-center mt-4 pt-4 border-t border-white/5">
              <span className="text-gray-300 font-bold tracking-widest text-sm" style={{ fontFamily: 'Oswald' }}>TOTAL</span>
              <span className="text-metal font-black text-3xl" style={{ fontFamily: 'Oswald' }}>₹{revenue.toLocaleString()}</span>
            </div>
          </Panel>
          <Panel title="Recent Transactions" delay={0.2}>
            {members.slice(-5).reverse().map(m => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-2 py-2.5 rounded-xl hover:bg-white/[0.03] transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.name} size={32} />
                  <div className="min-w-0">
                    <p className="text-white text-sm truncate">{m.name}</p>
                    <p className="text-[11px] text-gray-500">{m.plan} · {new Date(m.joined).toLocaleDateString('en-IN')}</p>
                  </div>
                </div>
                <span className="text-emerald-300 font-semibold text-sm" style={{ fontFamily: 'JetBrains Mono' }}>+₹{m.paid.toLocaleString()}</span>
              </div>
            ))}
          </Panel>
        </div>
      </div>

      <AnimatePresence>
        {fullQR && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ backgroundColor: 'rgba(0,0,0,0.92)', backdropFilter: 'blur(15px)' }}
            onClick={() => setFullQR(false)}>
            <motion.div initial={{ scale: 0.7 }} animate={{ scale: 1 }} exit={{ scale: 0.7 }} className="text-center">
              <div className="mb-10"><QRFrame><QRCode value={counterQR} size={320} /></QRFrame></div>
              <p className="text-gold text-xl mb-1" style={{ fontFamily: 'JetBrains Mono' }}>{UPI.id}</p>
              <p className="text-chrome text-3xl font-black mb-3" style={{ fontFamily: 'Oswald' }}>GARODI EXCEL MULTI GYM</p>
              <p className="text-gray-500 text-sm">Tap anywhere to close</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Gallery Admin ─────────────────────────────────────────────────────────────

function GalleryAdmin() {
  return (
    <div>
      <PageHeading eyebrow="Media" title="GALLERY" accent={`(${GALLERY.length})`} action={<GoldBtn>+ Upload Photo</GoldBtn>} />
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
        {GALLERY.map((img, i) => (
          <motion.div key={img.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.04 }}
            className="group relative overflow-hidden rounded-2xl ring-1 ring-white/10 hover:ring-gold/50 transition-all hover:shadow-[0_20px_50px_-20px_rgba(240,180,41,0.5)]"
            style={{ aspectRatio: '4/3' }}>
            <img src={img.url} alt={img.caption} loading="lazy" className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
            <span className="absolute top-3 left-3 glass rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-[0.15em] text-gold" style={{ fontFamily: 'JetBrains Mono' }}>{img.category}</span>
            <button className="absolute top-3 right-3 rounded-full bg-red-500/80 text-white text-[11px] px-3 py-1 opacity-0 group-hover:opacity-100 hover:bg-red-500 transition-all">
              Delete
            </button>
            <p className="absolute bottom-3 left-3 right-3 text-white text-sm font-semibold truncate" style={{ fontFamily: 'Oswald' }}>{img.caption}</p>
          </motion.div>
        ))}
        <div className="glass rounded-2xl border-dashed hover:border-gold/50 flex items-center justify-center cursor-pointer group transition-colors" style={{ aspectRatio: '4/3', borderStyle: 'dashed' }}>
          <div className="text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-white/5 ring-1 ring-white/10 flex items-center justify-center text-2xl text-gray-500 group-hover:text-black group-hover:bg-gold transition-all">+</div>
            <p className="text-[10px] uppercase tracking-[0.25em] text-gray-500 group-hover:text-gold transition-colors mt-3" style={{ fontFamily: 'JetBrains Mono' }}>Upload</p>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Sample data notice & access fallback ──────────────────────────────────────

/**
 * Members, trainers, payments and gallery are still sample data from gymData.ts: their API endpoints
 * arrive in Phase 3+. Each section switches to live data as its endpoint is connected; changes made
 * here are not saved.
 */
function SampleDataBanner() {
  return (
    <div className="mb-8 flex items-start gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3">
      <span className="mt-0.5 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300" style={{ fontFamily: 'JetBrains Mono' }}>
        Sample data
      </span>
      <p className="text-xs text-amber-100/80 leading-relaxed">
        This section still shows temporary sample data (Members and Plans are already live). Payments, trainers and photos
        will switch to real data as each part of the system is connected. Changes made here are not saved.
      </p>
    </div>
  )
}

function NoAccess() {
  return (
    <Panel className="max-w-lg">
      <h3 className="text-xl font-bold text-white mb-2" style={{ fontFamily: 'Oswald' }}>No access</h3>
      <p className="text-sm text-gray-400">Your role does not include this section. Ask an administrator if you need it.</p>
    </Panel>
  )
}

// ── Admin Dashboard Layout ────────────────────────────────────────────────────

export default function AdminDashboard() {
  const navigate = useNavigate()
  const location = useLocation()
  // Sample data for the sections that are not live yet (Overview, Payments).
  const [members] = useState(INIT_MEMBERS)
  const [trainers, setTrainers] = useState(INIT_TRAINERS)
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 900)
  const [user, setUser] = useState<AuthUser | null>(() => getUser())

  // The session is verified with the API (refresh cookie) before anything is shown.
  useEffect(() => {
    if (user) return
    restoreSession().then(u => {
      if (u && u.type === 'STAFF' && !u.mustChangePassword) setUser(u)
      else navigate('/admin', { replace: true })
    })
  }, [user, navigate])

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#050505' }}>
        <p className="text-xs uppercase tracking-[0.3em] text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>Checking session…</p>
      </div>
    )
  }

  const logout = async () => {
    await apiLogout()
    navigate('/admin', { replace: true })
  }
  const allowed = (permission?: string) => !permission || hasPermission(user, permission)
  const guard = (permission: string, el: React.ReactElement) => (allowed(permission) ? el : <NoAccess />)

  const section = [...NAV].reverse().find(n => location.pathname.startsWith(n.to))?.label ?? 'Overview'
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <PageTransition>
      <DashBackdrop />
      <div className="relative flex min-h-screen">
        <AdminSidebar user={user} collapsed={collapsed} setCollapsed={setCollapsed} onLogout={logout} />
        <motion.main className="flex-1 min-h-screen min-w-0"
          animate={{ paddingLeft: collapsed ? SIDEBAR_CLOSED : SIDEBAR_OPEN }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}>
          {/* Top bar */}
          <div className="sticky top-3 z-30 mx-3 md:mx-6 mt-3">
            <div className="glass h-16 rounded-2xl flex items-center justify-between px-5" style={{ backgroundColor: 'rgba(12,10,6,0.72)' }}>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.3em] text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>Admin / {section}</p>
                <p className="text-white text-sm font-semibold truncate hidden sm:block">{today}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="hidden sm:flex items-center gap-2 rounded-full bg-emerald-400/10 ring-1 ring-emerald-400/20 px-3 py-1.5">
                  <span className="live-dot" />
                  <span className="text-[11px] text-emerald-300" style={{ fontFamily: 'JetBrains Mono' }}>Session Active</span>
                </div>
                <div className="hidden md:block text-right leading-tight">
                  <p className="text-sm text-white font-semibold">{user.displayName}</p>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>{user.roles.join(' · ') || 'No role'}</p>
                </div>
                <Avatar name={user.displayName} size={38} />
              </div>
            </div>
          </div>

          <div className="p-3 md:p-6 pt-8 md:pt-10">
            {!/\/(members|plans)$/.test(location.pathname) && <SampleDataBanner />}
            <Routes>
              <Route index element={<Overview members={members} />} />
              <Route path="members" element={guard('members.read', <LiveMembers />)} />
              <Route path="plans" element={guard('plans.manage', <PlansAdmin />)} />
              <Route path="trainers" element={guard('trainers.manage', <Trainers trainers={trainers} setTrainers={setTrainers} />)} />
              <Route path="payments" element={guard('payments.read', <Payments members={members} />)} />
              <Route path="gallery" element={guard('content.manage', <GalleryAdmin />)} />
            </Routes>
          </div>
        </motion.main>
      </div>
    </PageTransition>
  )
}
