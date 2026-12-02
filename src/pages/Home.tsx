import { useRef, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useScroll, useTransform, AnimatePresence } from 'framer-motion'
import gymLogo from '@/imports/images.png'
import { GoldBtn, StatCounter, Reveal, PageTransition, SectionTitle } from '@/components/shared'
import PublicNav from '@/components/PublicNav'
import ParticleCanvas from '@/components/ParticleCanvas'

const WORDS = ['STRENGTH', 'POWER', 'ENDURANCE', 'EXCELLENCE', 'CHAMPIONS']

const DISCIPLINES = ['Bodybuilding', 'Powerlifting', 'CrossFit', 'HIIT', 'Yoga', 'Nutrition', 'Strength', 'Mobility']

const PROGRAMS = [
  {
    title: 'Bodybuilding',
    tag: '01 · Hypertrophy',
    desc: 'Stage-ready physiques built by a national champion coach.',
    img: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=1000&h=800&fit=crop&auto=format',
    span: 'md:col-span-2 md:row-span-2',
  },
  {
    title: 'Powerlifting & CrossFit',
    tag: '02 · Performance',
    desc: 'Barbell strength and conditioning that sets records.',
    img: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=800&h=600&fit=crop&auto=format',
    span: 'md:col-span-2',
  },
  {
    title: 'Yoga',
    tag: '03 · Mobility',
    desc: 'Flexibility, breath and recovery.',
    img: 'https://images.unsplash.com/photo-1549060279-7e168fcee0c2?w=600&h=600&fit=crop&auto=format',
    span: '',
  },
  {
    title: 'Nutrition',
    tag: '04 · Fuel',
    desc: 'Diet plans engineered for results.',
    img: 'https://images.unsplash.com/photo-1526506118085-60ce8714f8c5?w=600&h=600&fit=crop&auto=format',
    span: '',
  },
]

function RotatingWord() {
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setIdx(i => (i + 1) % WORDS.length), 2500)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="relative h-[1.15em] overflow-hidden inline-block align-bottom">
      <AnimatePresence mode="wait">
        <motion.span
          key={idx}
          initial={{ y: '100%', opacity: 0, filter: 'blur(8px)' }}
          animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
          exit={{ y: '-100%', opacity: 0, filter: 'blur(8px)' }}
          transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="block text-metal"
        >
          {WORDS[idx]}
        </motion.span>
      </AnimatePresence>
    </div>
  )
}

/** Logo cut into a circle, wrapped in counter-rotating HUD rings. */
function LogoCore() {
  return (
    <motion.div
      animate={{ y: [-8, 8, -8] }}
      transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
      className="relative mx-auto mb-8 w-32 h-32 md:w-40 md:h-40"
    >
      <div className="absolute -inset-10 rounded-full bg-gold/25 blur-3xl" />
      {/* Outer dashed ring */}
      <svg className="absolute -inset-8 spin-slow" viewBox="0 0 100 100" style={{ width: 'calc(100% + 4rem)', height: 'calc(100% + 4rem)' }}>
        <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(240,180,41,0.45)" strokeWidth="0.4" strokeDasharray="1 3" />
        <circle cx="50" cy="2" r="1.2" fill="#ffd060" />
      </svg>
      {/* Inner arc ring */}
      <svg className="absolute -inset-4 spin-rev" viewBox="0 0 100 100" style={{ width: 'calc(100% + 2rem)', height: 'calc(100% + 2rem)' }}>
        <circle cx="50" cy="50" r="48" fill="none" stroke="#f0b429" strokeWidth="0.8" strokeDasharray="40 110" strokeLinecap="round" />
        <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="0.5" strokeDasharray="8 140" strokeDashoffset="-75" strokeLinecap="round" />
      </svg>
      <div className="holo-border relative w-full h-full rounded-full p-1.5 bg-black shadow-[0_0_80px_rgba(240,180,41,0.45)]">
        <img src={gymLogo} alt="Garodi Excel Multi Gym" className="w-full h-full rounded-full object-cover scale-[1.08]" />
      </div>
    </motion.div>
  )
}

function isOpenNow() {
  const h = new Date().getHours()
  return h >= 5 && h < 22
}

export default function Home() {
  const heroRef = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 150])
  const heroOpacity = useTransform(scrollYProgress, [0, 0.6], [1, 0])
  const open = isOpenNow()

  return (
    <PageTransition>
      <PublicNav />
      <ParticleCanvas />

      {/* ── Hero ─────────────────────────────────────────── */}
      <section ref={heroRef} className="relative min-h-screen flex items-center justify-center overflow-hidden pt-28 pb-20">
        <div className="absolute inset-0 bg-[#050505]" />
        <div className="aurora w-[55vw] h-[55vw] -top-[20vw] -left-[10vw]" style={{ background: 'radial-gradient(circle, rgba(240,180,41,0.55), transparent 65%)' }} />
        <div className="aurora w-[45vw] h-[45vw] top-[10%] -right-[15vw]" style={{ background: 'radial-gradient(circle, rgba(255,120,30,0.35), transparent 65%)', animationDelay: '-6s' }} />
        <div className="aurora w-[40vw] h-[40vw] bottom-[-10vw] left-[30%]" style={{ background: 'radial-gradient(circle, rgba(96,165,250,0.12), transparent 65%)', animationDelay: '-12s' }} />
        <div className="grid-floor" />
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 70% 60% at 50% 45%, transparent 30%, #050505 95%)' }} />

        {/* Floating HUD chips (desktop) */}
        <motion.div initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.5, duration: 0.8 }}
          className="hidden xl:block absolute left-12 top-1/3 z-10">
          <div className="glass hud-corners rounded-2xl px-5 py-4 w-56">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.3em] text-gray-400" style={{ fontFamily: 'JetBrains Mono' }}>
              {open ? <span className="live-dot" /> : <span className="w-2 h-2 rounded-full bg-red-400" />}
              {open ? 'Open Now' : 'Closed'}
            </div>
            <div className="mt-2 text-2xl font-bold text-white" style={{ fontFamily: 'Oswald' }}>05:00 — 22:00</div>
            <div className="text-xs text-gray-500 mt-1">Every day · Main Market</div>
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.7, duration: 0.8 }}
          className="hidden xl:block absolute right-12 top-[55%] z-10">
          <div className="glass hud-corners rounded-2xl px-5 py-4 w-56">
            <div className="text-[10px] uppercase tracking-[0.3em] text-gray-400" style={{ fontFamily: 'JetBrains Mono' }}>Titles Won</div>
            <div className="mt-2 flex items-end gap-2">
              <span className="text-4xl font-black text-metal" style={{ fontFamily: 'Oswald' }}>30+</span>
              <span className="text-xs text-green-400 mb-1.5">▲ State & National</span>
            </div>
            <div className="mt-3 flex gap-1 items-end h-8">
              {[30, 45, 35, 60, 50, 75, 90].map((h, i) => (
                <div key={i} className="flex-1 rounded-sm bg-gradient-to-t from-gold/30 to-gold" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div style={{ y: heroY, opacity: heroOpacity }} className="relative z-10 text-center px-6 max-w-5xl">
          <LogoCore />

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.3 }}
            className="glass inline-flex items-center gap-3 rounded-full px-5 py-2 mb-6 text-[10px] md:text-xs uppercase tracking-[0.35em] text-gold"
            style={{ fontFamily: 'JetBrains Mono, monospace' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_10px_#f0b429]" />
            Est. 2010 · Excellence in Fitness
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 40, filter: 'blur(12px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 1, delay: 0.5 }}
            className="text-7xl md:text-[8.5rem] font-black leading-[0.85] tracking-tight"
            style={{ fontFamily: 'Oswald, sans-serif' }}
          >
            <span className="text-chrome">GARODI</span><br />
            <span className="text-sheen drop-shadow-[0_0_40px_rgba(240,180,41,0.45)]">EXCEL</span>
          </motion.h1>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.9 }}
            className="mt-5 flex items-center justify-center gap-4 text-2xl md:text-4xl font-bold text-white tracking-[0.25em]"
            style={{ fontFamily: 'Oswald, sans-serif' }}
          >
            <span className="h-px w-10 md:w-20 bg-gradient-to-r from-transparent to-gold" />
            <RotatingWord />
            <span className="h-px w-10 md:w-20 bg-gradient-to-l from-transparent to-gold" />
          </motion.div>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.1 }}
            className="mt-6 text-gray-400 max-w-lg mx-auto leading-relaxed text-sm md:text-base"
          >
            Where champions are forged. World-class training, elite coaches, and a culture of relentless pursuit of peak performance.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.3 }}
            className="mt-8 flex flex-col sm:flex-row gap-4 justify-center items-center"
          >
            <Link to="/contact"><GoldBtn size="lg">Join Now — Free Trial</GoldBtn></Link>
            <Link to="/trainers"><GoldBtn size="lg" outline>Meet Our Trainers</GoldBtn></Link>
          </motion.div>
        </motion.div>

      </section>

      {/* ── Discipline marquee ───────────────────────────── */}
      <div className="relative z-10 border-y border-gold/15 py-5 overflow-hidden -rotate-1 scale-[1.02]"
        style={{ background: 'linear-gradient(90deg, #f0b429, #ffd060, #f0b429)' }}>
        <div className="marquee">
          {[0, 1].map(dup => (
            <div key={dup} className="flex items-center" aria-hidden={dup === 1}>
              {DISCIPLINES.map(d => (
                <span key={d} className="flex items-center gap-8 px-8 text-2xl md:text-3xl font-black uppercase text-black tracking-wider"
                  style={{ fontFamily: 'Oswald' }}>
                  {d}<span className="text-lg">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── Stats ─────────────────────────────────────────── */}
      <section className="py-24 relative overflow-hidden">
        <div className="absolute inset-0 opacity-40" style={{
          background: 'radial-gradient(ellipse 60% 100% at 50% 50%, rgba(240,180,41,0.12) 0%, transparent 70%)'
        }} />
        <div className="max-w-5xl mx-auto px-6 grid grid-cols-2 md:grid-cols-4 gap-5 relative z-10">
          <StatCounter value={14} suffix="+" label="Years" />
          <StatCounter value={600} suffix="+" label="Members" />
          <StatCounter value={4} label="Elite Trainers" />
          <StatCounter value={30} suffix="+" label="Titles Won" />
        </div>
      </section>

      {/* ── Programs bento ───────────────────────────────── */}
      <section className="py-20 px-6 max-w-7xl mx-auto relative z-10">
        <SectionTitle label="Programs" title="TRAIN LIKE AN ATHLETE" subtitle="Four disciplines. One standard — excellence. Every program is coached, tracked and built around you." />
        <div className="grid grid-cols-1 md:grid-cols-4 md:auto-rows-[260px] gap-5">
          {PROGRAMS.map((p, i) => (
            <Reveal key={p.title} delay={i * 0.1} className={`${p.span} min-h-[260px]`}>
              <Link to="/trainers" className="group holo-border relative block h-full rounded-3xl overflow-hidden bg-black">
                <img src={p.img} alt={p.title} loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover opacity-70 transition-all duration-700 group-hover:scale-110 group-hover:opacity-90" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                  style={{ background: 'radial-gradient(circle at 30% 100%, rgba(240,180,41,0.35), transparent 60%)' }} />
                <div className="absolute top-5 left-5 glass rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.25em] text-gold" style={{ fontFamily: 'JetBrains Mono' }}>
                  {p.tag}
                </div>
                <div className="absolute top-5 right-5 w-10 h-10 rounded-full glass flex items-center justify-center text-gold transition-all duration-300 group-hover:bg-gold group-hover:text-black group-hover:rotate-[-45deg]">
                  →
                </div>
                <div className="absolute bottom-0 left-0 right-0 p-6">
                  <h3 className="text-3xl md:text-4xl font-black text-white uppercase leading-none" style={{ fontFamily: 'Oswald' }}>{p.title}</h3>
                  <p className="text-sm text-gray-300 mt-2 max-w-sm">{p.desc}</p>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── About Teaser ─────────────────────────────────── */}
      <section className="pt-16 pb-28 px-6 max-w-7xl mx-auto relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center">
          <Reveal direction="left">
            <div className="relative">
              <div className="absolute -inset-6 rounded-[2.5rem] bg-gold/10 blur-2xl" />
              <div className="holo-border relative rounded-[2rem] overflow-hidden">
                <img
                  src="https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&h=600&fit=crop&auto=format"
                  alt="Gym Interior"
                  className="w-full h-[28rem] object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-tr from-black/60 via-transparent to-gold/10" />
              </div>
              <motion.div
                animate={{ y: [-6, 6, -6] }}
                transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                className="glass absolute -bottom-6 -right-4 md:-right-8 rounded-2xl px-6 py-5 text-center"
                style={{ fontFamily: 'Oswald, sans-serif', backgroundColor: 'rgba(10,9,6,0.75)' }}>
                <div className="text-4xl font-black text-metal">6,000</div>
                <div className="text-[10px] uppercase tracking-[0.3em] text-gray-400 mt-1" style={{ fontFamily: 'JetBrains Mono' }}>Sq. Ft. Facility</div>
              </motion.div>
              <div className="glass absolute top-6 -left-4 md:-left-8 rounded-2xl px-4 py-3 flex items-center gap-3"
                style={{ backgroundColor: 'rgba(10,9,6,0.75)' }}>
                <span className="text-2xl">🏆</span>
                <div>
                  <div className="text-sm font-bold text-white" style={{ fontFamily: 'Oswald' }}>Best Gym in District</div>
                  <div className="text-[10px] text-gray-400 uppercase tracking-widest">3 years running</div>
                </div>
              </div>
            </div>
          </Reveal>
          <Reveal direction="right">
            <div className="space-y-6">
              <p className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-gold text-[10px] uppercase tracking-[0.35em]" style={{ fontFamily: 'JetBrains Mono' }}>
                <span className="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_10px_#f0b429]" /> Who We Are
              </p>
              <h2 className="text-5xl md:text-7xl font-black leading-[0.95] tracking-tight" style={{ fontFamily: 'Oswald' }}>
                <span className="text-chrome">BUILDING</span><br />
                <span className="text-sheen">CHAMPIONS</span><br />
                <span className="text-chrome">SINCE 2010</span>
              </h2>
              <p className="text-gray-400 leading-relaxed text-sm md:text-base">
                Garodi Excel Multi Gym was built on a single conviction — that every person carries a champion within. Our 6,000 sq. ft. facility, premium equipment, and nationally certified coaches have produced district, state, and national title holders for over a decade.
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2">
                {[
                  ['Open Daily', '5 AM – 10 PM'],
                  ['Location', 'Garodi, Main Market'],
                  ['200+', 'Machines & Rigs'],
                  ['95%', 'Renewal Rate'],
                ].map(([k, v]) => (
                  <div key={k} className="glass rounded-xl px-4 py-3 transition-colors duration-300 hover:border-gold/40">
                    <div className="text-gold text-[10px] uppercase tracking-[0.25em] font-semibold" style={{ fontFamily: 'JetBrains Mono' }}>{k}</div>
                    <div className="text-white text-sm mt-1">{v}</div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-4 pt-4">
                <Link to="/contact"><GoldBtn>Join Today</GoldBtn></Link>
                <Link to="/gallery"><GoldBtn outline>View Gallery</GoldBtn></Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── CTA Banner ───────────────────────────────────── */}
      <section className="py-24 px-6 relative z-10">
        <Reveal>
          <div className="holo-border relative max-w-5xl mx-auto rounded-[2.5rem] overflow-hidden px-6 py-20 text-center"
            style={{ background: 'linear-gradient(160deg, #15110a 0%, #0a0805 60%, #050505 100%)' }}>
            <div className="aurora w-[30rem] h-[30rem] -top-40 left-1/2 -translate-x-1/2" style={{ background: 'radial-gradient(circle, rgba(240,180,41,0.45), transparent 65%)' }} />
            <div className="absolute inset-0 opacity-[0.07]" style={{
              backgroundImage: 'linear-gradient(#f0b429 1px, transparent 1px), linear-gradient(90deg, #f0b429 1px, transparent 1px)',
              backgroundSize: '40px 40px',
            }} />
            <div className="relative">
              <p className="glass inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-gold text-[10px] uppercase tracking-[0.35em] mb-6" style={{ fontFamily: 'JetBrains Mono' }}>
                <span className="live-dot" /> Limited Slots Available
              </p>
              <h2 className="text-5xl md:text-8xl font-black mb-6 leading-[0.9] tracking-tight" style={{ fontFamily: 'Oswald' }}>
                <span className="text-chrome">START YOUR</span><br />
                <span className="text-sheen drop-shadow-[0_0_40px_rgba(240,180,41,0.4)]">TRANSFORMATION</span>
              </h2>
              <p className="text-gray-400 mb-10 text-sm md:text-base leading-relaxed max-w-md mx-auto">
                First session is on us. Walk in, feel the energy, and decide if you're ready to become extraordinary.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                <Link to="/contact"><GoldBtn size="lg">Claim Free Trial</GoldBtn></Link>
                <Link to="/member"><GoldBtn size="lg" outline>Member Login</GoldBtn></Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/5 pt-14 pb-10 px-6">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 h-px w-2/3 bg-gradient-to-r from-transparent via-gold/60 to-transparent" />
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="flex items-center gap-4">
            <img src={gymLogo} alt="" className="w-14 h-14 rounded-full object-cover ring-1 ring-gold/40" />
            <div>
              <div className="text-lg font-black text-metal tracking-[0.15em]" style={{ fontFamily: 'Oswald' }}>GARODI EXCEL</div>
              <div className="text-[10px] text-gray-500 tracking-[0.3em] uppercase" style={{ fontFamily: 'JetBrains Mono' }}>Building Champions · Transforming Lives</div>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-x-8 gap-y-2 text-xs uppercase tracking-[0.2em] text-gray-500" style={{ fontFamily: 'Oswald' }}>
            {[['/trainers', 'Trainers'], ['/gallery', 'Gallery'], ['/achievements', 'Achievements'], ['/contact', 'Join Us'], ['/member', 'Member Portal']].map(([to, l]) => (
              <Link key={to} to={to} className="hover:text-gold transition-colors">{l}</Link>
            ))}
          </div>
        </div>
        <p className="text-center mt-10 text-[10px] tracking-[0.3em] uppercase text-gray-600" style={{ fontFamily: 'JetBrains Mono' }}>
          © {new Date().getFullYear()} Garodi Excel Multi Gym
        </p>
      </footer>
    </PageTransition>
  )
}
