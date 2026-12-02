import { useState, useEffect } from 'react'
import { NavLink, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import gymLogo from '@/imports/images.png'

const links = [
  { to: '/', label: 'Home' },
  { to: '/trainers', label: 'Trainers' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/achievements', label: 'Achievements' },
  { to: '/contact', label: 'Join Us' },
]

export default function PublicNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <motion.nav
        initial={{ y: -80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
        className={`fixed left-0 right-0 z-50 px-4 transition-all duration-500 ${scrolled ? 'top-3' : 'top-5'}`}
      >
        <div className={`glass max-w-7xl mx-auto pl-3 pr-3 md:pr-2 h-16 rounded-full flex items-center justify-between transition-all duration-500
          ${scrolled ? 'shadow-[0_20px_60px_-20px_rgba(240,180,41,0.35)]' : ''}`}
          style={{ backgroundColor: scrolled ? 'rgba(10,9,6,0.82)' : 'rgba(10,9,6,0.45)' }}>
          <Link to="/" className="flex items-center gap-3 group">
            <motion.img
              src={gymLogo} alt="GEG Logo"
              className="w-11 h-11 rounded-full object-cover ring-1 ring-gold/50 shadow-[0_0_20px_rgba(240,180,41,0.45)]"
              whileHover={{ scale: 1.1, rotate: 5 }}
              transition={{ type: 'spring', stiffness: 300 }}
            />
            <div className="leading-tight">
              <div className="text-gold text-sm font-black tracking-[0.15em]" style={{ fontFamily: 'Oswald, sans-serif' }}>GARODI EXCEL</div>
              <div className="text-white text-xs tracking-[0.3em]" style={{ fontFamily: 'JetBrains Mono, monospace' }}>MULTI GYM</div>
            </div>
          </Link>

          {/* Desktop links */}
          <div className="hidden md:flex items-center gap-1">
            {links.map(({ to, label }) => (
              <NavLink key={to} to={to} end={to === '/'}
                className={({ isActive }) =>
                  `px-4 py-2 rounded-full text-xs uppercase tracking-[0.15em] font-semibold transition-colors duration-200 relative
                  ${isActive ? 'text-gold' : 'text-gray-400 hover:text-white'}`
                }
                style={{ fontFamily: 'Oswald, sans-serif' }}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span layoutId="nav-pill"
                        className="absolute inset-0 rounded-full bg-gold/10 ring-1 ring-gold/40 shadow-[0_0_20px_rgba(240,180,41,0.25)]"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }} />
                    )}
                    <span className="relative">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>

          {/* Member portal — admin is intentionally not linked from the public site */}
          <div className="hidden md:flex items-center gap-3">
            <Link to="/member"
              className="shine-sweep text-xs uppercase tracking-[0.15em] px-5 py-2.5 rounded-full text-black font-bold shadow-[0_6px_24px_-6px_rgba(240,180,41,0.8)] transition-all duration-200"
              style={{ fontFamily: 'Oswald, sans-serif', background: 'linear-gradient(180deg, #ffe08a, #f0b429 50%, #c9921a)' }}>
              Member Portal
            </Link>
          </div>

          {/* Mobile hamburger */}
          <button onClick={() => setOpen(!open)} className="md:hidden text-gold p-2">
            <div className={`w-5 h-0.5 bg-gold mb-1 transition-all ${open ? 'rotate-45 translate-y-1.5' : ''}`} />
            <div className={`w-5 h-0.5 bg-gold mb-1 transition-all ${open ? 'opacity-0' : ''}`} />
            <div className={`w-5 h-0.5 bg-gold transition-all ${open ? '-rotate-45 -translate-y-1.5' : ''}`} />
          </button>
        </div>
      </motion.nav>

      {/* Mobile menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="glass fixed top-24 left-4 right-4 z-40 rounded-3xl py-4"
            style={{ backgroundColor: 'rgba(10,9,6,0.95)' }}
          >
            {[...links, { to: '/member', label: 'Member Portal' }].map(({ to, label }) => (
              <NavLink key={to} to={to} onClick={() => setOpen(false)}
                className="block px-6 py-3 text-sm uppercase tracking-widest text-gray-300 hover:text-gold transition-colors"
                style={{ fontFamily: 'Oswald, sans-serif' }}>
                {label}
              </NavLink>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
