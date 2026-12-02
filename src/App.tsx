import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import Home from '@/pages/Home'
import Trainers from '@/pages/Trainers'
import Gallery from '@/pages/Gallery'
import Achievements from '@/pages/Achievements'
import Contact from '@/pages/Contact'
import MemberLogin from '@/pages/MemberLogin'
import MemberDashboard from '@/pages/MemberDashboard'

// Admin is split into its own chunk so it isn't shipped in the public site bundle.
const AdminLogin = lazy(() => import('@/pages/AdminLogin'))
const AdminDashboard = lazy(() => import('@/pages/AdminDashboard'))

export default function App() {
  return (
    <BrowserRouter>
      <AnimatePresence mode="wait">
        <Routes>
          {/* Public site */}
          <Route path="/" element={<Home />} />
          <Route path="/trainers" element={<Trainers />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/achievements" element={<Achievements />} />
          <Route path="/contact" element={<Contact />} />

          {/* Member portal */}
          <Route path="/member" element={<MemberLogin />} />
          <Route path="/member/dashboard" element={<MemberDashboard />} />

          {/* Admin portal */}
          <Route path="/admin" element={<Suspense fallback={null}><AdminLogin /></Suspense>} />
          <Route path="/admin/dashboard/*" element={<Suspense fallback={null}><AdminDashboard /></Suspense>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AnimatePresence>
    </BrowserRouter>
  )
}
