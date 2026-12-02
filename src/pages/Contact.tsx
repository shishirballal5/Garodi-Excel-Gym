import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { PLANS as FALLBACK_PLANS } from '@/data/gymData'
import { fetchPublicPlans, type PublicPlan } from '@/lib/api'
import { SectionTitle, GoldBtn, TiltCard, PageTransition } from '@/components/shared'
import PublicNav from '@/components/PublicNav'

export default function Contact() {
  // Live plans from the API (so admin price edits show here); the built-in list is used if the API is unreachable.
  const [PLANS, setPlans] = useState<PublicPlan[]>(FALLBACK_PLANS)
  const [selected, setSelected] = useState(2)
  useEffect(() => {
    fetchPublicPlans().then(live => {
      if (live?.length) {
        setPlans(live)
        setSelected(Math.max(0, live.findIndex(p => p.popular)))
      }
    })
  }, [])
  const [submitted, setSubmitted] = useState(false)
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '' })

  return (
    <PageTransition>
      <PublicNav />
      <div className="min-h-screen pt-28 pb-24 px-6" style={{ background: '#060606' }}>
        <div className="fixed inset-0 pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(240,180,41,0.05) 0%, transparent 60%)'
        }} />

        <div className="max-w-7xl mx-auto relative z-10">
          <SectionTitle label="Membership" title="JOIN US" subtitle="Choose your plan and begin the journey to becoming extraordinary." />

          {/* Plans */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-24">
            {PLANS.map((p, i) => (
              <motion.div
                key={p.name}
                initial={{ opacity: 0, y: 50 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
              >
                <TiltCard
                  intensity={8}
                  className={`relative border p-6 cursor-pointer transition-all duration-300 h-full
                    ${selected === i ? 'border-gold glow-gold' : 'border-gold/10 hover:border-gold/40'}`}
                  style={{ backgroundColor: selected === i ? '#0f0e00' : '#0d0d0d' }}
                  onClick={() => setSelected(i)}
                >
                  {p.popular && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gold text-black text-xs font-black px-4 py-1 uppercase tracking-wider"
                      style={{ fontFamily: 'Oswald' }}>
                      Best Value
                    </div>
                  )}
                  <div className={`w-3 h-3 rounded-full border-2 mb-4 transition-all ${selected === i ? 'bg-gold border-gold' : 'border-gray-600'}`} />
                  <h3 className="text-2xl font-black text-white mb-1" style={{ fontFamily: 'Oswald' }}>{p.name}</h3>
                  <p className="text-gray-500 text-xs mb-5" style={{ fontFamily: 'JetBrains Mono' }}>{p.duration}</p>
                  <div className="text-5xl font-black text-gold mb-1 text-glow" style={{ fontFamily: 'Oswald' }}>
                    ₹{p.price.toLocaleString()}
                  </div>
                  <p className="text-xs text-gray-600 mb-6">one-time payment</p>
                  <ul className="space-y-2.5">
                    {p.features.map(f => (
                      <li key={f} className="text-xs text-gray-300 flex items-center gap-2">
                        <span className="text-gold text-xs">✓</span>{f}
                      </li>
                    ))}
                  </ul>
                </TiltCard>
              </motion.div>
            ))}
          </div>

          {/* Enquiry + Contact */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            {/* Form */}
            <motion.div
              initial={{ opacity: 0, x: -40 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6 }}
            >
              <h3 className="text-3xl font-black text-white mb-2" style={{ fontFamily: 'Oswald' }}>
                SEND AN <span className="text-gold">ENQUIRY</span>
              </h3>
              <p className="text-gray-500 text-sm mb-8">We'll get back to you within 2 hours.</p>
              {submitted ? (
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="border border-gold/30 p-8 text-center"
                  style={{ backgroundColor: '#0d0d0d' }}
                >
                  <div className="text-5xl mb-4">💪</div>
                  <h4 className="text-xl font-bold text-gold mb-2" style={{ fontFamily: 'Oswald' }}>Message Received!</h4>
                  <p className="text-gray-400 text-sm">Our team will contact you at <span className="text-white">{form.phone}</span> shortly.</p>
                </motion.div>
              ) : (
                <form onSubmit={e => { e.preventDefault(); setSubmitted(true) }} className="space-y-4">
                  {[
                    { key: 'name', label: 'Full Name', ph: 'Your name' },
                    { key: 'phone', label: 'Phone Number', ph: '+91 XXXXX XXXXX' },
                    { key: 'email', label: 'Email (Optional)', ph: 'your@email.com' },
                  ].map(f => (
                    <div key={f.key}>
                      <label className="text-xs uppercase tracking-[0.2em] text-gold font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>
                        {f.label}
                      </label>
                      <input required={f.key !== 'email'}
                        value={(form as any)[f.key]}
                        onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                        placeholder={f.ph}
                        className="input-gold"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="text-xs uppercase tracking-[0.2em] text-gold font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>Message</label>
                    <textarea rows={3} value={form.message} onChange={e => setForm(p => ({ ...p, message: e.target.value }))}
                      placeholder="Any specific goals or questions?"
                      className="input-gold resize-none" />
                  </div>
                  <GoldBtn type="submit" size="lg" className="w-full">
                    Send Enquiry — {PLANS[selected]?.name} Plan
                  </GoldBtn>
                </form>
              )}
            </motion.div>

            {/* Info */}
            <motion.div
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6 }}
              className="space-y-6"
            >
              <h3 className="text-3xl font-black text-white mb-8" style={{ fontFamily: 'Oswald' }}>
                FIND <span className="text-gold">US</span>
              </h3>
              {[
                { icon: '📍', label: 'Address', lines: ['Garodi, Near Main Market', 'Dist. Durg, Chhattisgarh'] },
                { icon: '📞', label: 'Phone / WhatsApp', lines: ['+91 98765 43210', '+91 87654 32109'] },
                { icon: '🕐', label: 'Working Hours', lines: ['Mon–Sat: 5:00 AM – 10:00 PM', 'Sunday: 6:00 AM – 8:00 PM'] },
                { icon: '📧', label: 'Email', lines: ['info@garodiexcelgym.com'] },
              ].map(c => (
                <div key={c.label} className="flex gap-5 border border-gold/10 p-5 hover:border-gold/30 transition-colors"
                  style={{ backgroundColor: '#0d0d0d' }}>
                  <span className="text-3xl shrink-0">{c.icon}</span>
                  <div>
                    <p className="text-gold text-xs uppercase tracking-[0.2em] font-semibold mb-2" style={{ fontFamily: 'JetBrains Mono' }}>{c.label}</p>
                    {c.lines.map(l => <p key={l} className="text-gray-300 text-sm">{l}</p>)}
                  </div>
                </div>
              ))}

              <div className="border border-gold/10 p-5" style={{ backgroundColor: '#0d0d0d' }}>
                <p className="text-gold text-xs uppercase tracking-[0.2em] font-semibold mb-3" style={{ fontFamily: 'JetBrains Mono' }}>Payment Methods</p>
                <div className="flex gap-3 flex-wrap">
                  {['UPI / QR', 'Cash', 'PhonePe', 'GPay', 'Paytm', 'BHIM'].map(m => (
                    <span key={m} className="border border-gold/20 text-gold text-xs px-3 py-1" style={{ fontFamily: 'JetBrains Mono' }}>{m}</span>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </PageTransition>
  )
}
