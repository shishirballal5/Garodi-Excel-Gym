import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { TRAINERS } from '@/data/gymData'
import { SectionTitle, TiltCard, GoldBtn, PageTransition } from '@/components/shared'
import PublicNav from '@/components/PublicNav'

export default function Trainers() {
  const [active, setActive] = useState<number | null>(null)
  const trainer = TRAINERS.find(t => t.id === active)

  return (
    <PageTransition>
      <PublicNav />
      <div className="min-h-screen pt-28 pb-24 px-6" style={{ background: '#060606' }}>
        {/* Ambient BG */}
        <div className="fixed inset-0 pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(240,180,41,0.05) 0%, transparent 60%)'
        }} />

        <div className="max-w-7xl mx-auto relative z-10">
          <SectionTitle label="Our Team" title="EXPERT TRAINERS" subtitle="Nationally certified professionals. Each one a specialist, each one a champion maker." />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {TRAINERS.map((t, i) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 60 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: i * 0.12, ease: [0.25, 0.46, 0.45, 0.94] }}
              >
                <TiltCard intensity={8}
                  className="border border-gold/10 hover:border-gold/50 transition-colors duration-500 cursor-pointer group"
                  onClick={() => setActive(t.id)}
                >
                  <div className="relative overflow-hidden h-80">
                    <img src={t.photo} alt={t.name} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                    <div className="absolute inset-0 transition-opacity duration-300"
                      style={{ background: 'linear-gradient(to top, #060606 0%, rgba(6,6,6,0.4) 50%, transparent 100%)' }} />
                    {/* Rating badge */}
                    <div className="absolute top-3 right-3 bg-gold text-black text-xs font-black px-2 py-1" style={{ fontFamily: 'JetBrains Mono' }}>
                      ★ {t.rating}
                    </div>
                  </div>
                  <div className="p-5 bg-surface" style={{ backgroundColor: '#0d0d0d' }}>
                    <p className="text-gold text-xs uppercase tracking-widest font-semibold mb-1" style={{ fontFamily: 'JetBrains Mono' }}>
                      {t.specialization}
                    </p>
                    <h3 className="text-xl font-bold text-white mb-0.5" style={{ fontFamily: 'Oswald' }}>{t.name}</h3>
                    <p className="text-gray-500 text-xs mb-4">{t.role}</p>
                    <div className="flex items-center justify-between text-xs" style={{ color: '#555', fontFamily: 'JetBrains Mono' }}>
                      <span>⏱ {t.experience}</span>
                      <span>{t.clients}+ clients</span>
                    </div>
                    <motion.button
                      whileHover={{ x: 4 }}
                      onClick={() => setActive(t.id)}
                      className="mt-4 text-gold text-xs uppercase tracking-widest font-semibold flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{ fontFamily: 'Oswald' }}
                    >
                      View Profile →
                    </motion.button>
                  </div>
                </TiltCard>
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      {/* Trainer detail modal */}
      <AnimatePresence>
        {trainer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)' }}
            onClick={() => setActive(null)}
          >
            <motion.div
              initial={{ scale: 0.85, y: 40, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.85, y: 40, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              className="bg-surface border border-gold/30 max-w-2xl w-full overflow-hidden glow-gold"
              style={{ backgroundColor: '#0d0d0d' }}
              onClick={e => e.stopPropagation()}
            >
              <div className="grid grid-cols-1 md:grid-cols-2">
                <div className="relative h-64 md:h-auto">
                  <img src={trainer.photo} alt={trainer.name} className="w-full h-full object-cover" />
                  <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, transparent, rgba(13,13,13,0.3))' }} />
                </div>
                <div className="p-8">
                  <p className="text-gold text-xs tracking-widest mb-2" style={{ fontFamily: 'JetBrains Mono' }}>{trainer.specialization}</p>
                  <h2 className="text-3xl font-black text-white mb-1" style={{ fontFamily: 'Oswald' }}>{trainer.name}</h2>
                  <p className="text-gray-400 text-sm mb-6">{trainer.role}</p>
                  <div className="grid grid-cols-2 gap-3 mb-6">
                    <div className="bg-black/40 p-3 text-center">
                      <div className="text-gold font-black text-xl" style={{ fontFamily: 'Oswald' }}>{trainer.experience}</div>
                      <div className="text-xs text-gray-500 uppercase tracking-wider mt-1">Experience</div>
                    </div>
                    <div className="bg-black/40 p-3 text-center">
                      <div className="text-gold font-black text-xl" style={{ fontFamily: 'Oswald' }}>{trainer.clients}+</div>
                      <div className="text-xs text-gray-500 uppercase tracking-wider mt-1">Clients</div>
                    </div>
                  </div>
                  <div className="space-y-2 mb-6">
                    {trainer.achievements.map((a, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-gray-300">
                        <span className="text-gold shrink-0 mt-0.5">▸</span>{a}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-gray-500 mb-5" style={{ fontFamily: 'JetBrains Mono' }}>{trainer.contact}</p>
                  <div className="flex gap-3">
                    <GoldBtn size="sm">Book Session</GoldBtn>
                    <GoldBtn size="sm" outline onClick={() => setActive(null)}>Close</GoldBtn>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </PageTransition>
  )
}
