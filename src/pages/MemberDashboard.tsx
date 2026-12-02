import { useState } from 'react'
import { useNavigate, Link, Navigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import gymLogo from '@/imports/images.png'
import { GoldBtn, QRCode, TiltCard, PageTransition } from '@/components/shared'
import { DashBackdrop, PageHeading, Panel, Ring, Modal, QRFrame } from '@/components/dash'
import { MEMBERS, PLANS, UPI, upiLink } from '@/data/gymData'

const PLAN_DAYS: Record<string, number> = { Monthly: 30, Quarterly: 90, 'Half-Yearly': 180, Annual: 365 }

const TABS = [
  { key: 'overview', label: 'Overview', icon: '◈' },
  { key: 'renew', label: 'Renew', icon: '↻' },
  { key: 'payment', label: 'Payment', icon: '₹' },
] as const

function MemberNav({ name, onLogout }: { name: string; onLogout: () => void }) {
  return (
    <nav className="fixed top-3 left-0 right-0 z-50 px-4">
      <div className="glass max-w-6xl mx-auto h-16 rounded-full flex items-center justify-between pl-3 pr-3"
        style={{ backgroundColor: 'rgba(12,10,6,0.75)' }}>
        <div className="flex items-center gap-3">
          <img src={gymLogo} alt="" className="w-11 h-11 rounded-full object-cover ring-1 ring-gold/50 shadow-[0_0_20px_rgba(240,180,41,0.45)]" />
          <div className="leading-tight">
            <div className="text-sm font-black text-metal tracking-[0.15em]" style={{ fontFamily: 'Oswald' }}>MEMBER PORTAL</div>
            <div className="text-gray-500 text-[10px] uppercase tracking-[0.25em]" style={{ fontFamily: 'JetBrains Mono' }}>Garodi Excel Gym</div>
          </div>
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <span className="text-gray-400 text-sm hidden sm:block">Hello, <span className="text-white font-semibold">{name}</span></span>
          <Link to="/" className="hidden sm:block text-xs text-gray-500 hover:text-gold transition-colors px-2" style={{ fontFamily: 'JetBrains Mono' }}>← Website</Link>
          <button onClick={onLogout}
            className="text-xs uppercase tracking-widest rounded-full ring-1 ring-red-500/30 text-red-300 px-4 py-2 hover:bg-red-500/15 transition-all"
            style={{ fontFamily: 'Oswald' }}>Logout</button>
        </div>
      </div>
    </nav>
  )
}

export default function MemberDashboard() {
  const navigate = useNavigate()
  const memberId = sessionStorage.getItem('memberId')
  const member = MEMBERS.find(m => m.id === memberId)

  const [tab, setTab] = useState<'overview' | 'renew' | 'payment'>('overview')
  const [selectedPlan, setSelectedPlan] = useState(PLANS[2])
  const [showQR, setShowQR] = useState(false)
  const [renewed, setRenewed] = useState(false)

  if (!member) return <Navigate to="/member" replace />

  const rawDaysLeft = Math.ceil((new Date(member.expiry).getTime() - Date.now()) / 86400000)
  const isExpired = member.status === 'Expired' || rawDaysLeft <= 0
  const daysLeft = isExpired ? 0 : rawDaysLeft
  const progress = Math.max(0, Math.min(100, (daysLeft / (PLAN_DAYS[member.plan] ?? 30)) * 100))
  const fmt = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })

  const logout = () => { sessionStorage.removeItem('memberId'); navigate('/member') }
  // Pre-fills amount + a note so the gym can match the incoming UPI credit to this member.
  const payQR = upiLink({ amount: selectedPlan.price, note: `${member.id} ${selectedPlan.name} renewal` })

  return (
    <PageTransition>
      <DashBackdrop />
      <MemberNav name={member.name.split(' ')[0]} onLogout={logout} />
      <div className="relative min-h-screen pt-24 pb-16">
        <div className="max-w-6xl mx-auto px-4 py-8 relative z-10">
          {/* Header */}
          <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-end justify-between gap-6 mb-10">
            <div>
              <p className="flex items-center gap-2 text-gold text-[10px] uppercase tracking-[0.35em] mb-3" style={{ fontFamily: 'JetBrains Mono' }}>
                <span className="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_10px_#f0b429]" />Welcome back
              </p>
              <h1 className="text-5xl md:text-6xl font-black tracking-tight leading-none text-chrome" style={{ fontFamily: 'Oswald' }}>{member.name}</h1>
              <span className="inline-block mt-3 rounded-full bg-gold/10 ring-1 ring-gold/30 px-3 py-1 text-xs text-gold" style={{ fontFamily: 'JetBrains Mono' }}>{member.id}</span>
            </div>

            {/* Segmented tabs */}
            <div className="glass rounded-full p-1.5 flex gap-1">
              {TABS.map(t => (
                <button key={t.key} onClick={() => setTab(t.key)}
                  className={`relative px-5 py-2.5 rounded-full text-xs uppercase tracking-[0.15em] font-bold transition-colors
                    ${tab === t.key ? 'text-black' : 'text-gray-400 hover:text-white'}`}
                  style={{ fontFamily: 'Oswald' }}>
                  {tab === t.key && (
                    <motion.span layoutId="member-tab" className="absolute inset-0 rounded-full shadow-[0_6px_24px_-6px_rgba(240,180,41,0.8)]"
                      style={{ background: 'linear-gradient(180deg, #ffe08a, #f0b429 55%, #c9921a)' }}
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }} />
                  )}
                  <span className="relative">{t.icon} {t.label}</span>
                </button>
              ))}
            </div>
          </motion.div>

          <AnimatePresence mode="wait">
            {/* Overview tab */}
            {tab === 'overview' && (
              <motion.div key="overview" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Membership card */}
                <TiltCard intensity={6} className="lg:col-span-2 holo-border rounded-3xl overflow-hidden glow-gold">
                  <div className="relative p-7 md:p-8 h-full" style={{ background: 'linear-gradient(135deg, rgba(60,44,10,0.85) 0%, rgba(20,16,8,0.9) 45%, rgba(8,8,8,0.95) 100%)' }}>
                    <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-gold/20 blur-3xl pointer-events-none" />
                    <div className="absolute inset-0 opacity-[0.06] pointer-events-none" style={{
                      backgroundImage: 'repeating-linear-gradient(115deg, #fff 0 1px, transparent 1px 14px)',
                    }} />

                    <div className="relative flex items-start justify-between mb-8">
                      <div>
                        <p className="text-gold text-[10px] uppercase tracking-[0.35em] mb-2" style={{ fontFamily: 'JetBrains Mono' }}>Membership Card · {member.plan}</p>
                        {/* Card chip */}
                        <div className="w-12 h-9 rounded-md mb-4" style={{ background: 'linear-gradient(135deg, #ffe08a, #c9921a 60%, #8a5c0a)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.25)' }}>
                          <div className="w-full h-full rounded-md opacity-40" style={{ backgroundImage: 'linear-gradient(90deg, transparent 45%, #000 45% 55%, transparent 55%), linear-gradient(transparent 45%, #000 45% 55%, transparent 55%)' }} />
                        </div>
                        <h2 className="text-3xl font-black text-white tracking-wide" style={{ fontFamily: 'Oswald' }}>{member.name.toUpperCase()}</h2>
                        <p className="text-gray-400 text-sm tracking-[0.3em] mt-1" style={{ fontFamily: 'JetBrains Mono' }}>{member.id.replace(/(\w{3})(\d+)/, '$1 •••• $2')}</p>
                      </div>
                      <Ring pct={progress} size={110} stroke={8} color={isExpired ? '#f87171' : '#f0b429'}>
                        <span className={`text-3xl font-black ${isExpired ? 'text-red-300' : 'text-metal'}`} style={{ fontFamily: 'Oswald' }}>{daysLeft}</span>
                        <span className="text-[9px] uppercase tracking-[0.2em] text-gray-400" style={{ fontFamily: 'JetBrains Mono' }}>days left</span>
                      </Ring>
                    </div>

                    <div className="relative grid grid-cols-3 gap-4 mb-6">
                      {[['Plan', member.plan], ['Joined', fmt(member.joined)], ['Expires', fmt(member.expiry)]].map(([k, v]) => (
                        <div key={k} className="rounded-xl bg-black/30 ring-1 ring-white/5 px-3 py-2.5">
                          <p className="text-[10px] text-gray-500 uppercase tracking-[0.2em] mb-1" style={{ fontFamily: 'JetBrains Mono' }}>{k}</p>
                          <p className="text-white font-semibold text-sm">{v}</p>
                        </div>
                      ))}
                    </div>

                    <div className="relative flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        {isExpired ? <span className="w-2 h-2 rounded-full bg-red-400 shadow-[0_0_10px_#f87171]" /> : <span className="live-dot" />}
                        <span className={`text-sm font-bold ${isExpired ? 'text-red-300' : 'text-emerald-300'}`}>
                          {isExpired ? 'Membership Expired' : 'Active Member'}
                        </span>
                      </div>
                      <img src={gymLogo} alt="" className="w-12 h-12 rounded-full object-cover ring-1 ring-gold/50 opacity-90" />
                    </div>
                  </div>
                </TiltCard>

                {/* Quick info */}
                <div className="space-y-4">
                  {[
                    { icon: '₹', label: 'Total Paid', value: `₹${member.paid.toLocaleString()}` },
                    { icon: '◆', label: 'Current Plan', value: member.plan },
                    { icon: '★', label: 'Member Since', value: new Date(member.joined).getFullYear().toString() },
                  ].map((s, i) => (
                    <motion.div key={s.label} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }}
                      whileHover={{ x: 4 }}
                      className="glass rounded-2xl p-5 flex items-center gap-4 hover:border-gold/40 transition-colors">
                      <span className="w-12 h-12 rounded-xl flex items-center justify-center text-xl font-bold text-black shadow-[0_6px_20px_-6px_rgba(240,180,41,0.8)]"
                        style={{ background: 'linear-gradient(135deg, #ffe08a, #f0b429 55%, #c9921a)' }}>{s.icon}</span>
                      <div>
                        <p className="text-[10px] text-gray-500 uppercase tracking-[0.25em]" style={{ fontFamily: 'JetBrains Mono' }}>{s.label}</p>
                        <p className="text-chrome font-black text-2xl mt-0.5" style={{ fontFamily: 'Oswald' }}>{s.value}</p>
                      </div>
                    </motion.div>
                  ))}
                  <GoldBtn onClick={() => setTab('renew')} className="w-full justify-center">
                    {isExpired ? 'Renew Now' : 'Upgrade Plan'}
                  </GoldBtn>
                </div>
              </motion.div>
            )}

            {/* Renew tab */}
            {tab === 'renew' && (
              <motion.div key="renew" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                {renewed ? (
                  <div className="text-center py-12">
                    <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring' }}>
                      <div className="relative inline-block mb-6">
                        <div className="absolute inset-0 rounded-full bg-gold/30 blur-2xl" />
                        <div className="relative text-7xl">🏆</div>
                      </div>
                      <h2 className="text-5xl font-black text-sheen mb-3" style={{ fontFamily: 'Oswald' }}>Renewal Requested!</h2>
                      <p className="text-gray-400">Your plan activates once the front desk verifies your payment.</p>
                      <div className="holo-border glass mt-8 rounded-2xl p-6 max-w-sm mx-auto">
                        <p className="text-[10px] uppercase tracking-[0.3em] text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>Selected Plan</p>
                        <p className="text-chrome text-3xl font-black mt-2" style={{ fontFamily: 'Oswald' }}>{selectedPlan.name}</p>
                        <p className="text-metal text-4xl font-black" style={{ fontFamily: 'Oswald' }}>₹{selectedPlan.price.toLocaleString()}</p>
                      </div>
                      <div className="flex flex-wrap gap-4 justify-center mt-8">
                        <GoldBtn onClick={() => setTab('payment')}>Pay via QR</GoldBtn>
                        <GoldBtn outline onClick={() => setRenewed(false)}>Change Plan</GoldBtn>
                      </div>
                    </motion.div>
                  </div>
                ) : (
                  <div>
                    <PageHeading eyebrow="Choose your commitment" title="SELECT" accent="PLAN" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
                      {PLANS.map((p, i) => {
                        const sel = selectedPlan.name === p.name
                        return (
                          <motion.button key={p.name} type="button" onClick={() => setSelectedPlan(p)}
                            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}
                            whileHover={{ y: -6 }}
                            className={`relative text-left rounded-3xl p-6 transition-all duration-300
                              ${sel ? 'holo-border glow-gold' : 'glass hover:border-gold/30'}`}>
                            {p.popular && (
                              <span className="absolute -top-3 left-6 rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.2em] font-bold text-black"
                                style={{ background: 'linear-gradient(180deg, #ffe08a, #f0b429)', fontFamily: 'JetBrains Mono' }}>Best Value</span>
                            )}
                            <div className="flex items-center justify-between mb-1">
                              <h3 className="text-2xl font-black text-white" style={{ fontFamily: 'Oswald' }}>{p.name}</h3>
                              <span className={`w-5 h-5 rounded-full ring-2 flex items-center justify-center ${sel ? 'ring-gold' : 'ring-white/20'}`}>
                                {sel && <motion.span layoutId="plan-dot" className="w-2.5 h-2.5 rounded-full bg-gold shadow-[0_0_10px_#f0b429]" />}
                              </span>
                            </div>
                            <p className="text-gray-500 text-xs mb-5" style={{ fontFamily: 'JetBrains Mono' }}>{p.duration}</p>
                            <p className="text-5xl font-black text-metal leading-none" style={{ fontFamily: 'Oswald' }}>₹{p.price.toLocaleString()}</p>
                            <p className="text-[11px] text-gray-500 mt-2">₹{Math.round(p.price / (PLAN_DAYS[p.name] / 30)).toLocaleString()} / month</p>
                            <ul className="mt-5 space-y-1.5">
                              {p.features.slice(0, 4).map(f => (
                                <li key={f} className="flex items-center gap-2 text-xs text-gray-300"><span className="text-gold">✓</span>{f}</li>
                              ))}
                            </ul>
                          </motion.button>
                        )
                      })}
                    </div>
                    <div className="flex flex-wrap gap-4">
                      <GoldBtn size="lg" onClick={() => setShowQR(true)}>
                        Pay via QR — ₹{selectedPlan.price.toLocaleString()}
                      </GoldBtn>
                      <GoldBtn size="lg" outline onClick={() => setRenewed(true)}>
                        Pay at Counter
                      </GoldBtn>
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* Payment tab */}
            {tab === 'payment' && (
              <motion.div key="payment" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
                <PageHeading eyebrow="Scan & pay" title="PAYMENT" accent="QR" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
                  <div className="holo-border glow-gold-sm rounded-3xl p-10 flex flex-col items-center justify-center text-center">
                    <div className="mb-8"><QRFrame><QRCode value={payQR} size={220} /></QRFrame></div>
                    <p className="text-gold text-sm mb-1" style={{ fontFamily: 'JetBrains Mono' }}>{UPI.id}</p>
                    <p className="text-xs text-gray-500" style={{ fontFamily: 'JetBrains Mono' }}>Scan with any UPI app</p>
                  </div>
                  <Panel title="Payment Details">
                    <div className="space-y-1 mb-6">
                      {[
                        ['Member', member.name],
                        ['Member ID', member.id],
                        ['Plan', selectedPlan.name],
                        ['UPI ID', UPI.id],
                      ].map(([k, v]) => (
                        <div key={k} className="flex justify-between py-3 border-b border-white/5">
                          <span className="text-gray-500 text-sm" style={{ fontFamily: 'JetBrains Mono' }}>{k}</span>
                          <span className="text-sm font-semibold text-white">{v}</span>
                        </div>
                      ))}
                      <div className="flex justify-between items-center pt-4">
                        <span className="text-gray-300 font-bold tracking-widest text-sm" style={{ fontFamily: 'Oswald' }}>AMOUNT</span>
                        <span className="text-metal text-4xl font-black" style={{ fontFamily: 'Oswald' }}>₹{selectedPlan.price.toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {['PhonePe', 'Google Pay', 'Paytm', 'BHIM'].map(app => (
                        <span key={app} className="rounded-full bg-white/5 ring-1 ring-white/10 text-gray-200 text-xs px-3 py-1.5" style={{ fontFamily: 'JetBrains Mono' }}>{app}</span>
                      ))}
                    </div>
                    <p className="text-xs text-gray-500 mt-5" style={{ fontFamily: 'JetBrains Mono' }}>
                      After payment, show the confirmation at the front desk or call us.
                    </p>
                  </Panel>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* QR Modal from renew */}
      <AnimatePresence>
        {showQR && (
          <Modal onClose={() => setShowQR(false)} className="max-w-sm text-center">
            <h3 className="text-3xl font-black text-chrome mb-1" style={{ fontFamily: 'Oswald' }}>SCAN & PAY</h3>
            <p className="text-gold text-sm mb-8" style={{ fontFamily: 'JetBrains Mono' }}>₹{selectedPlan.price.toLocaleString()} · {selectedPlan.name} Plan</p>
            <div className="mb-8"><QRFrame><QRCode value={payQR} size={200} /></QRFrame></div>
            <p className="text-gold text-sm mb-1" style={{ fontFamily: 'JetBrains Mono' }}>{UPI.id}</p>
            <p className="text-xs text-gray-500 mb-6">PhonePe · GPay · Paytm · BHIM</p>
            <div className="flex gap-3 justify-center">
              <GoldBtn onClick={() => { setShowQR(false); setRenewed(true); setTab('renew') }} size="sm">Payment Done ✓</GoldBtn>
              <GoldBtn outline onClick={() => setShowQR(false)} size="sm">Cancel</GoldBtn>
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </PageTransition>
  )
}
