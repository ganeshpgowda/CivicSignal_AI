import { useEffect, useRef } from 'react'

export type WaveTone = 'light' | 'dark' | 'slate'
export type WaveMotion = 'calm' | 'dynamic' | 'pause'

interface HarmonicWaveCanvasProps {
  tone?: WaveTone
  motion?: WaveMotion
  filaments?: number
  className?: string
}

/**
 * Renders 44 fine parametric harmonic ribbon filaments twisting across the hero canvas.
 * Inspired by architectural waveform sculpture — HiDPI crisp, zero dependencies,
 * mouse-reactive, and respects prefers-reduced-motion.
 */
export function HarmonicWaveCanvas({
  tone = 'light',
  motion = 'calm',
  filaments = 44,
  className = '',
}: HarmonicWaveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pointerRef = useRef({ x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      width = parent.clientWidth
      height = parent.clientHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      pointerRef.current.tx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
      pointerRef.current.ty = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    let rafId = 0
    let phase = 0
    let lastNow = performance.now()

    const strokeColor =
      tone === 'dark'
        ? (alpha: number) => `rgba(203, 213, 225, ${alpha.toFixed(3)})`
        : tone === 'slate'
          ? (alpha: number) => `rgba(99, 102, 241, ${alpha.toFixed(3)})`
          : (alpha: number) => `rgba(15, 23, 42, ${alpha.toFixed(3)})`

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000)
      lastNow = now

      const ptr = pointerRef.current
      ptr.x += (ptr.tx - ptr.x) * 0.045
      ptr.y += (ptr.ty - ptr.y) * 0.045

      const speed =
        reducedMotion || motion === 'pause' ? 0 : motion === 'dynamic' ? 1.15 : 0.36
      phase += dt * speed

      ctx.clearRect(0, 0, width, height)

      const centerY = height * (0.52 + (ptr.y - 0.5) * 0.05)
      const segments = 150
      const baseAmp = Math.min(height * 0.34, 215)
      const twistShift = (ptr.x - 0.5) * 0.65

      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      for (let i = 0; i < filaments; i++) {
        const u = i / Math.max(1, filaments - 1) // 0..1
        const centered = u - 0.5 // -0.5..0.5
        const alpha =
          tone === 'dark'
            ? 0.09 + (1 - Math.abs(centered) * 1.35) * 0.19
            : tone === 'slate'
              ? 0.11 + (1 - Math.abs(centered) * 1.2) * 0.22
              : 0.09 + (1 - Math.abs(centered) * 1.25) * 0.22

        ctx.beginPath()
        ctx.strokeStyle = strokeColor(Math.max(0.05, alpha))
        ctx.lineWidth = 0.72

        for (let s = 0; s <= segments; s++) {
          const t = s / segments // 0..1 horizontally
          const x = -20 + t * (width + 40)

          // Two harmonic crossing envelopes create the signature sculpted pinch nodes
          const envelope = Math.sin(t * Math.PI * 2.15 + phase * 0.75 + twistShift)
          const twist = Math.sin(t * Math.PI * 3.1 - phase * 0.55)
          const carrier =
            Math.sin(t * Math.PI * 2.0 + phase * 0.45) * baseAmp * 0.46 +
            Math.cos(t * Math.PI * 1.0 - phase * 0.3 + u * 0.35) * baseAmp * 0.18

          // Ribbon spread pinches neatly at zero-crossings and fans gracefully at peaks
          const ribbonSpread = centered * baseAmp * (0.95 * envelope + 0.45 * twist)
          const edgeTilt = (t - 0.5) * centered * 48
          const y = centerY + carrier + ribbonSpread + edgeTilt

          if (s === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }

      if (!reducedMotion && motion !== 'pause') {
        rafId = requestAnimationFrame(drawFrame)
      }
    }

    rafId = requestAnimationFrame(drawFrame)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [tone, motion, filaments])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  )
}
export default HarmonicWaveCanvas
