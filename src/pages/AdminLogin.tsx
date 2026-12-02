import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import gymLogo from '@/imports/images.png'
import { PageTransition } from '@/components/shared'
import ParticleCanvas from '@/components/ParticleCanvas'
import { ApiError, changePassword, restoreSession, staffLogin } from '@/lib/api'

export default function AdminLogin() {
  const navigate = useNavigate()
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  // Accounts created by an admin start with a temporary password that must be replaced first.
  const [mustChange, setMustChange] = useState(false)
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')

  // Already signed in (refresh cookie still valid)? Go straight to the dashboard.
  useEffect(() => {
    restoreSession().then(u => {
      if (u?.type === 'STAFF' && !u.mustChangePassword) navigate('/admin/dashboard', { replace: true })
    })
  }, [navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setLoading(true)
    try {
      const signedIn = await staffLogin(user, pass)
      if (signedIn.mustChangePassword) setMustChange(true)
      else navigate('/admin/dashboard')
    } catch (ex) {
      setErr(ex instanceof ApiError ? ex.message : 'Login failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (newPass !== confirmPass) return setErr('The new passwords do not match.')
    setLoading(true)
    try {
      await changePassword(pass, newPass)
      navigate('/admin/dashboard')
    } catch (ex) {
      const details = ex instanceof ApiError && Array.isArray(ex.details) ? ` ${ex.details.join('. ')}.` : ''
      setErr(ex instanceof ApiError ? `${ex.message}.${details}`.replace('..', '.') : 'Could not change the password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <PageTransition>
      <ParticleCanvas />
      <div className="min-h-screen flex items-center justify-center px-4 relative" style={{ background: '#060606' }}>
        <div className="fixed inset-0 pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(240,100,41,0.04) 0%, transparent 60%)'
        }} />

        <Link to="/" className="absolute top-6 left-6 text-xs uppercase tracking-widest text-gray-500 hover:text-gold transition-colors flex items-center gap-2"
          style={{ fontFamily: 'JetBrains Mono' }}>
          ← Public Site
        </Link>

        <div className="w-full max-w-md relative z-10">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.8, type: 'spring', stiffness: 150 }} className="text-center mb-10">
            <motion.img animate={{ y: [-5, 5, -5] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
              src={gymLogo} alt="Logo"
              className="w-20 h-20 rounded-full object-cover mx-auto mb-5 ring-1 ring-gold/50 shadow-[0_0_50px_rgba(240,180,41,0.55)]" />
            <h1 className="text-4xl font-black text-white tracking-wide" style={{ fontFamily: 'Oswald' }}>ADMIN PORTAL</h1>
            <p className="text-xs tracking-[0.3em] mt-2 uppercase text-red-500/70" style={{ fontFamily: 'JetBrains Mono' }}>
              Authorized Personnel Only
            </p>
          </motion.div>

          <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.3, duration: 0.6 }}
            className="border border-red-500/20 p-8 relative overflow-hidden"
            style={{ backgroundColor: '#0d0d0d', boxShadow: '0 0 40px rgba(239,68,68,0.06)' }}>
            <div className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-red-500/40" />
            <div className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-red-500/40" />
            <div className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-red-500/40" />
            <div className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-red-500/40" />

            {mustChange ? (
              <form onSubmit={handleChangePassword} className="space-y-5">
                <p className="text-sm text-gray-300">
                  Welcome, <span className="text-white font-semibold">{user}</span>. Set a new password to continue (at least 12 characters, not containing your username).
                </p>
                <div>
                  <label className="text-xs uppercase tracking-[0.2em] text-red-400/80 font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>New password</label>
                  <input type="password" value={newPass} onChange={e => setNewPass(e.target.value)} required minLength={12} autoComplete="new-password" className="input-gold" />
                </div>
                <div>
                  <label className="text-xs uppercase tracking-[0.2em] text-red-400/80 font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>Confirm new password</label>
                  <input type="password" value={confirmPass} onChange={e => setConfirmPass(e.target.value)} required minLength={12} autoComplete="new-password" className="input-gold" />
                </div>
                {err && (
                  <motion.p initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                    className="text-red-400 text-xs border border-red-500/20 p-3" style={{ fontFamily: 'JetBrains Mono' }}>✕ {err}</motion.p>
                )}
                <button type="submit" disabled={loading}
                  className={`w-full bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-[0.15em] py-3.5 text-sm transition-all duration-200 ${loading ? 'opacity-60' : ''}`}
                  style={{ fontFamily: 'Oswald' }}>
                  {loading ? 'Saving...' : 'Set Password & Continue'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="text-xs uppercase tracking-[0.2em] text-red-400/80 font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>Username</label>
                  <input value={user} onChange={e => setUser(e.target.value)} placeholder="Admin username" required autoComplete="username" className="input-gold" />
                </div>
                <div>
                  <label className="text-xs uppercase tracking-[0.2em] text-red-400/80 font-semibold mb-2 block" style={{ fontFamily: 'JetBrains Mono' }}>Password</label>
                  <input type="password" value={pass} onChange={e => setPass(e.target.value)} placeholder="Password" required autoComplete="current-password" className="input-gold" />
                </div>
                {err && (
                  <motion.p initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                    className="text-red-400 text-xs border border-red-500/20 p-3" style={{ fontFamily: 'JetBrains Mono' }}>✕ {err}</motion.p>
                )}
                <button type="submit" disabled={loading}
                  className={`w-full bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-[0.15em] py-3.5 text-sm transition-all duration-200 ${loading ? 'opacity-60' : ''}`}
                  style={{ fontFamily: 'Oswald' }}>
                  {loading ? 'Authenticating...' : 'Access Admin Panel'}
                </button>
              </form>
            )}
          </motion.div>
        </div>
      </div>
    </PageTransition>
  )
}
