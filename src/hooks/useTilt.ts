import { useRef, useCallback } from 'react'

export function useTilt(maxDeg = 12) {
  const ref = useRef<HTMLDivElement>(null)

  const onMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = (e.clientX - cx) / (rect.width / 2)
    const dy = (e.clientY - cy) / (rect.height / 2)
    el.style.transform = `perspective(800px) rotateX(${-dy * maxDeg}deg) rotateY(${dx * maxDeg}deg) scale3d(1.04,1.04,1.04)`
    el.style.transition = 'transform 0.08s linear'
    const shine = el.querySelector<HTMLDivElement>('.tilt-shine')
    if (shine) {
      shine.style.background = `radial-gradient(circle at ${((dx + 1) / 2) * 100}% ${((dy + 1) / 2) * 100}%, rgba(240,180,41,0.18) 0%, transparent 60%)`
    }
  }, [maxDeg])

  const onLeave = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.transform = 'perspective(800px) rotateX(0deg) rotateY(0deg) scale3d(1,1,1)'
    el.style.transition = 'transform 0.5s ease'
    const shine = el.querySelector<HTMLDivElement>('.tilt-shine')
    if (shine) shine.style.background = 'transparent'
  }, [])

  return { ref, onMove, onLeave }
}
