import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { GALLERY } from '@/data/gymData'
import { SectionTitle, PageTransition } from '@/components/shared'
import PublicNav from '@/components/PublicNav'

const CATS = ['All', 'Facility', 'Training', 'Events']

export default function Gallery() {
  const [cat, setCat] = useState('All')
  const [lightbox, setLightbox] = useState<number | null>(null)
  const filtered = GALLERY.filter(g => cat === 'All' || g.category === cat)

  return (
    <PageTransition>
      <PublicNav />
      <div className="min-h-screen pt-28 pb-24 px-6" style={{ background: '#060606' }}>
        <div className="fixed inset-0 pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(240,180,41,0.04) 0%, transparent 60%)'
        }} />

        <div className="max-w-7xl mx-auto relative z-10">
          <SectionTitle label="Our Facility" title="GALLERY" subtitle="A world-class environment built for peak performance and championship moments." />

          {/* Filter tabs */}
          <div className="flex gap-2 mb-10 justify-center flex-wrap">
            {CATS.map(c => (
              <button
                key={c}
                onClick={() => setCat(c)}
                className={`px-5 py-2 text-xs uppercase tracking-[0.15em] font-semibold border transition-all duration-200
                  ${cat === c ? 'bg-gold text-black border-gold' : 'border-gold/20 text-gray-400 hover:border-gold/50 hover:text-white'}`}
                style={{ fontFamily: 'Oswald' }}
              >
                {c}
              </button>
            ))}
          </div>

          {/* Masonry grid */}
          <motion.div layout className="columns-1 sm:columns-2 lg:columns-3 gap-3 space-y-3">
            <AnimatePresence>
              {filtered.map((img, i) => (
                <motion.div
                  key={img.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.4, delay: i * 0.05 }}
                  className="break-inside-avoid mb-3 relative group overflow-hidden cursor-pointer"
                  onClick={() => setLightbox(img.id)}
                >
                  <img
                    src={img.url} alt={img.caption}
                    className="w-full object-cover transition-transform duration-700 group-hover:scale-110"
                    style={{ aspectRatio: i % 3 === 0 ? '4/3' : i % 3 === 1 ? '3/4' : '16/9' }}
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all duration-300" />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end p-4"
                    style={{ background: 'linear-gradient(to top, rgba(6,6,6,0.9) 0%, transparent 50%)' }}>
                    <div>
                      <p className="text-white font-semibold text-sm" style={{ fontFamily: 'Oswald' }}>{img.caption}</p>
                      <p className="text-gold text-xs tracking-widest" style={{ fontFamily: 'JetBrains Mono' }}>{img.category}</p>
                    </div>
                  </div>
                  <div className="absolute inset-0 border border-transparent group-hover:border-gold/40 transition-all duration-300 pointer-events-none" />
                  <div className="absolute top-3 right-3 w-8 h-8 bg-gold/0 group-hover:bg-gold flex items-center justify-center transition-all duration-300 opacity-0 group-hover:opacity-100">
                    <span className="text-black text-sm">↗</span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {lightbox !== null && (() => {
          const img = GALLERY.find(g => g.id === lightbox)!
          const idx = GALLERY.findIndex(g => g.id === lightbox)
          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center"
              style={{ backgroundColor: 'rgba(0,0,0,0.95)', backdropFilter: 'blur(10px)' }}
              onClick={() => setLightbox(null)}
            >
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="relative max-w-5xl w-full px-4"
                onClick={e => e.stopPropagation()}
              >
                <img src={img.url} alt={img.caption} className="w-full max-h-[80vh] object-contain" />
                <div className="flex items-center justify-between mt-4">
                  <div>
                    <p className="text-white font-bold" style={{ fontFamily: 'Oswald' }}>{img.caption}</p>
                    <p className="text-gold text-xs tracking-widest" style={{ fontFamily: 'JetBrains Mono' }}>{img.category}</p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => setLightbox(GALLERY[(idx - 1 + GALLERY.length) % GALLERY.length].id)}
                      className="border border-gold/30 text-gold px-3 py-1.5 text-sm hover:bg-gold hover:text-black transition-all"
                    >←</button>
                    <button
                      onClick={() => setLightbox(GALLERY[(idx + 1) % GALLERY.length].id)}
                      className="border border-gold/30 text-gold px-3 py-1.5 text-sm hover:bg-gold hover:text-black transition-all"
                    >→</button>
                    <button onClick={() => setLightbox(null)} className="border border-red-500/30 text-red-400 px-3 py-1.5 text-sm hover:bg-red-500/20 transition-all">✕</button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )
        })()}
      </AnimatePresence>
    </PageTransition>
  )
}
