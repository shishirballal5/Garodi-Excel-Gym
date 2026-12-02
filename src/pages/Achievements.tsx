import { useRef } from 'react'
import { motion, useInView } from 'framer-motion'
import { ACHIEVEMENTS, ACHIEVERS } from '@/data/gymData'
import { SectionTitle, TiltCard, PageTransition } from '@/components/shared'
import PublicNav from '@/components/PublicNav'

function TimelineLine() {
  const ref = useRef<SVGSVGElement>(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })
  return (
    <svg ref={ref} className="absolute left-6 top-0 bottom-0 w-px" style={{ height: '100%' }}>
      <motion.line x1="0" y1="0" x2="0" y2="100%"
        stroke="#f0b429" strokeWidth="1"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={inView ? { pathLength: 1, opacity: 0.4 } : {}}
        transition={{ duration: 2, ease: 'linear' }}
        strokeDasharray="4 4"
      />
    </svg>
  )
}

export default function Achievements() {
  return (
    <PageTransition>
      <PublicNav />
      <div className="min-h-screen pt-28 pb-24 px-6" style={{ background: '#060606' }}>
        <div className="fixed inset-0 pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(240,180,41,0.04) 0%, transparent 60%)'
        }} />

        <div className="max-w-7xl mx-auto relative z-10">
          <SectionTitle label="Our Legacy" title="ACHIEVEMENTS" subtitle="Years of excellence, carved in gold. Our record speaks for itself." />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-20">
            {/* Timeline */}
            <div>
              <h3 className="text-2xl font-bold text-white mb-10 tracking-wider" style={{ fontFamily: 'Oswald' }}>
                GYM <span className="text-gold">MILESTONES</span>
              </h3>
              <div className="relative pl-16">
                <TimelineLine />
                <div className="space-y-6">
                  {ACHIEVEMENTS.map((a, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -40 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, margin: '-50px' }}
                      transition={{ duration: 0.5, delay: i * 0.08 }}
                      className="relative group"
                    >
                      {/* Node */}
                      <div className="absolute -left-10 top-3 w-8 h-8 rounded-full border-2 border-gold/40 bg-surface2 flex items-center justify-center text-base
                        group-hover:border-gold group-hover:bg-gold/10 transition-all duration-300"
                        style={{ backgroundColor: '#141414' }}>
                        {a.icon}
                      </div>
                      <div className="border border-gold/10 p-5 hover:border-gold/40 transition-all duration-300 group-hover:bg-gold/2"
                        style={{ backgroundColor: '#0d0d0d' }}>
                        <div className="flex items-center gap-3 mb-2">
                          <span className="text-gold font-black text-sm" style={{ fontFamily: 'JetBrains Mono' }}>{a.year}</span>
                          <div className="h-px flex-1 bg-gold/10" />
                          <span className="text-xs text-gray-600 truncate max-w-[120px]">{a.org}</span>
                        </div>
                        <p className="text-white font-semibold text-sm" style={{ fontFamily: 'Oswald', letterSpacing: '0.05em' }}>{a.title}</p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>

            {/* Achievers */}
            <div>
              <h3 className="text-2xl font-bold text-white mb-10 tracking-wider" style={{ fontFamily: 'Oswald' }}>
                OUR <span className="text-gold">CHAMPIONS</span>
              </h3>
              <div className="grid grid-cols-2 gap-4">
                {ACHIEVERS.map((a, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 40 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.5, delay: i * 0.1 }}
                  >
                    <TiltCard intensity={6} className="overflow-hidden border border-gold/10 hover:border-gold/50 transition-colors duration-300">
                      <div className="relative h-52 overflow-hidden">
                        <img src={a.photo} alt={a.name} className="w-full h-full object-cover" />
                        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, #060606 0%, transparent 60%)' }} />
                        <div className="absolute top-3 left-3 bg-gold text-black text-xs font-black px-2 py-1 uppercase tracking-wide"
                          style={{ fontFamily: 'JetBrains Mono' }}>
                          {a.badge}
                        </div>
                        <div className="absolute top-3 right-3 bg-black/60 text-gold text-xs px-2 py-1"
                          style={{ fontFamily: 'JetBrains Mono' }}>
                          {a.year}
                        </div>
                      </div>
                      <div className="p-4" style={{ backgroundColor: '#0d0d0d' }}>
                        <p className="text-white font-bold" style={{ fontFamily: 'Oswald' }}>{a.name}</p>
                        <p className="text-gray-400 text-xs mt-1 leading-relaxed">{a.achievement}</p>
                      </div>
                    </TiltCard>
                  </motion.div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  )
}
