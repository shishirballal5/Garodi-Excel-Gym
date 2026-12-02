import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import gymLogo from '@/imports/images.png'
import { GoldBtn, PageTransition } from '@/components/shared'
import { MEMBERS } from '@/data/gymData'
import ParticleCanvas from '@/components/ParticleCanvas'

export default function MemberLogin() {
  const navigate = useNavigate()
  const [id, setId] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setTimeout(() => {
      const member = MEMBERS.find(m => m.id === id.toUpperCase() && m.phone === phone)
      if (member) {
        sessionStorage.setItem('memberId', member.id)
        navigate('/member/dashboard')
      } else {
        setErr('Invalid Member ID or phone number.')
        setLoading(false)
      }
    }, 800)
  }

  return (
    <PageTransition>
      <ParticleCanvas />
      <div className="min-h-screen flex items-center justify-center px-4 relative" style={{ background: '#060606' }}>
        <div className="fixed inset-0 pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(240,180,41,0.07) 0%, transparent 60%)'
        }} />

        {/* Back to site */}
        <Link to="/" className="absolute top-6 left-6 text-xs uppercase tracking-widest text-gray-500 hover:text-gold transition-colors flex items-center gap-2"
          style={{ fontFamily: 'JetBrains Mono' }}>
          ← Public Site
        </Link>

        <div className="w-full max-w-md relative z-10">
          {/* Logo */}
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.8, type: 'spring', stiffness: 150 }}
            className="text-center mb-10"
          >
            <motion.img
              animate={{ y: [-5, 5, -5] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
              src={gymLogo} alt="Logo"
              className="w-24 h-24 rounded-full object-cover mx-auto mb-5 ring-1 ring-gold/50 shadow-[0_0_50px_rgba(240,180,41,0.55)]"
            />
            <h1 className="text-4xl font-black text-white tracking-wide" style={{ fontFamily: 'Oswald' }}>MEMBER PORTAL</h1>
            <p className="text-xs tracking-[0.3em] mt-2 uppercase" style={{ color: '#555', fontFamily: 'JetBrains Mono' }}>
              Garodi Excel Multi Gym
            </p>
          </motion.div>

          <motion.div
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.3, duration: 0.6 }}
            className="border border-gold/20 p-8 glow-gold-sm relative overflow-hidden"
            style={{ backgroundColor: '#0d0d0d' }}
          >
            {/* Corner accents */}
            <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-gold" />
            <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-gold" />
            <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-gold" />
            <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-gold" />

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="text-xs uppercase tracking-[0.2em] text-gold font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>
                  Member ID
                </label>
                <input value={id} onChange={e => setId(e.target.value)} placeholder="e.g. GEG001"
                  required className="input-gold" />
              </div>
              <div>
                <label className="text-xs uppercase tracking-[0.2em] text-gold font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>
                  Phone Number
                </label>
                <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit registered number"
                  required className="input-gold" />
              </div>

              {err && (
                <motion.p initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                  className="text-red-400 text-xs border border-red-500/20 p-3" style={{ fontFamily: 'JetBrains Mono' }}>
                  ✕ {err}
                </motion.p>
              )}

              <GoldBtn type="submit" size="lg" className={`w-full ${loading ? 'opacity-60 pointer-events-none' : ''}`}>
                {loading ? 'Verifying...' : 'Login to Portal'}
              </GoldBtn>
            </form>

            <div className="mt-6 pt-5 border-t border-gold/10 text-center">
              <p className="text-xs text-gray-600 mb-1" style={{ fontFamily: 'JetBrains Mono' }}>Demo credentials:</p>
              <p className="text-xs text-gray-400" style={{ fontFamily: 'JetBrains Mono' }}>
                ID: <span className="text-gold">GEG001</span> · Phone: <span className="text-gold">9876543210</span>
              </p>
            </div>
          </motion.div>

          <p className="text-center mt-6 text-xs text-gray-600">
            Not a member?{' '}
            <Link to="/contact" className="text-gold hover:underline">Join today →</Link>
          </p>
        </div>
      </div>
    </PageTransition>
  )
}
