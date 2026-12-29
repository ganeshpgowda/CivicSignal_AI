import { useEffect } from 'react'

let audioCtx: AudioContext | null = null

function playGlassCrackSound() {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) return
    if (!audioCtx) audioCtx = new AudioCtor()
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume()
    }

    const now = audioCtx.currentTime
    // Short filtered noise burst for the initial crisp snap
    const bufferSize = Math.floor(audioCtx.sampleRate * 0.14)
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 2.8)
      data[i] = (Math.random() * 2 - 1) * env
    }

    const noise = audioCtx.createBufferSource()
    noise.buffer = buffer

    const filter = audioCtx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.setValueAtTime(3400, now)

    const gain = audioCtx.createGain()
    gain.gain.setValueAtTime(0.08, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(audioCtx.destination)
    noise.start(now)

    // Two tiny crystalline tinkle overtones
    ;[4200, 6100].forEach((freq, idx) => {
      if (!audioCtx) return
      const osc = audioCtx.createOscillator()
      const oscGain = audioCtx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq + Math.random() * 500, now + idx * 0.025)
      oscGain.gain.setValueAtTime(0.022, now + idx * 0.025)
      oscGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.16 + idx * 0.05)
      osc.connect(oscGain)
      oscGain.connect(audioCtx.destination)
      osc.start(now + idx * 0.025)
      osc.stop(now + 0.22 + idx * 0.05)
    })
  } catch {
    // Ignore audio errors on restricted environments
  }
}

function createSpiderwebSvg(w: number, h: number, cx: number, cy: number): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  svg.setAttribute('width', String(w))
  svg.setAttribute('height', String(h))
  svg.classList.add('glass-crack-svg')

  const rays = 9
  const rayAngles: number[] = []
  const maxR = Math.hypot(w, h)

  for (let i = 0; i < rays; i++) {
    const angle = (Math.PI * 2 * i) / rays + (Math.random() - 0.5) * 0.35
    rayAngles.push(angle)
    const midR = maxR * (0.28 + Math.random() * 0.15)
    const mx = cx + Math.cos(angle + (Math.random() - 0.5) * 0.12) * midR
    const my = cy + Math.sin(angle + (Math.random() - 0.5) * 0.12) * midR
    const ex = cx + Math.cos(angle) * maxR
    const ey = cy + Math.sin(angle) * maxR

    const path = document.createElementNS(svgNS, 'path')
    path.setAttribute('d', `M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${mx.toFixed(1)} ${my.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`)
    path.setAttribute('stroke', 'rgba(255,255,255,0.95)')
    path.setAttribute('stroke-width', '1.4')
    path.setAttribute('fill', 'none')
    svg.appendChild(path)
  }

  // Concentric stress crack rings
  ;[0.22, 0.48].forEach((frac) => {
    const r = Math.min(w, h) * frac + 8
    const pts = rayAngles
      .map((a) => `${(cx + Math.cos(a) * r * (0.82 + Math.random() * 0.32)).toFixed(1)},${(cy + Math.sin(a) * r * (0.82 + Math.random() * 0.32)).toFixed(1)}`)
      .join(' ')
    const poly = document.createElementNS(svgNS, 'polygon')
    poly.setAttribute('points', pts)
    poly.setAttribute('stroke', 'rgba(255,255,255,0.78)')
    poly.setAttribute('stroke-width', '1')
    poly.setAttribute('fill', 'none')
    svg.appendChild(poly)
  })

  return svg
}

function triggerRealGlassBreak(button: HTMLElement, clientX: number, clientY: number) {
  const rect = button.getBoundingClientRect()
  if (rect.width < 8 || rect.height < 8) return

  const cx = Math.max(0, Math.min(rect.width, clientX - rect.left))
  const cy = Math.max(0, Math.min(rect.height, clientY - rect.top))
  const isPrimary = button.classList.contains('liquid-btn-primary')
  const computed = window.getComputedStyle(button)
  const bgStyle = computed.backgroundImage !== 'none' ? computed.backgroundImage : computed.backgroundColor

  playGlassCrackSound()

  // Overlay locked directly to the button's exact rectangle
  const overlay = document.createElement('div')
  overlay.className = 'real-glass-break-overlay'
  overlay.style.left = `${rect.left}px`
  overlay.style.top = `${rect.top}px`
  overlay.style.width = `${rect.width}px`
  overlay.style.height = `${rect.height}px`
  overlay.style.borderRadius = computed.borderRadius

  // Brief spiderweb crack flash
  const crackLayer = document.createElement('div')
  crackLayer.className = 'glass-crack-layer'
  crackLayer.appendChild(createSpiderwebSvg(rect.width, rect.height, cx, cy))
  overlay.appendChild(crackLayer)

  // Slice the button into 10 radial glass wedges radiating from the impact point
  const slices = 10
  const maxDim = Math.max(rect.width, rect.height) * 1.6
  for (let i = 0; i < slices; i++) {
    const a1 = (Math.PI * 2 * i) / slices + (Math.random() - 0.5) * 0.14
    const a2 = (Math.PI * 2 * (i + 1)) / slices + (Math.random() - 0.5) * 0.14
    const midA = (a1 + a2) / 2

    const p1x = ((cx + Math.cos(a1) * maxDim) / rect.width) * 100
    const p1y = ((cy + Math.sin(a1) * maxDim) / rect.height) * 100
    const p2x = ((cx + Math.cos(a2) * maxDim) / rect.width) * 100
    const p2y = ((cy + Math.sin(a2) * maxDim) / rect.height) * 100
    const ocx = (cx / rect.width) * 100
    const ocy = (cy / rect.height) * 100

    const shard = document.createElement('div')
    shard.className = isPrimary ? 'real-glass-wedge real-glass-wedge-primary' : 'real-glass-wedge'
    shard.style.background = bgStyle
    shard.style.borderRadius = computed.borderRadius
    shard.style.clipPath = `polygon(${ocx.toFixed(1)}% ${ocy.toFixed(1)}%, ${p1x.toFixed(1)}% ${p1y.toFixed(1)}%, ${p2x.toFixed(1)}% ${p2y.toFixed(1)}%)`

    const force = 28 + Math.random() * 54
    const tx = Math.cos(midA) * force
    const ty = Math.sin(midA) * force + 65 + Math.random() * 55 // gravity pull
    const rot = (Math.random() - 0.5) * 95
    const rotX = (Math.random() - 0.5) * 65

    shard.style.setProperty('--tx', `${tx.toFixed(1)}px`)
    shard.style.setProperty('--ty', `${ty.toFixed(1)}px`)
    shard.style.setProperty('--rot', `${rot.toFixed(1)}deg`)
    shard.style.setProperty('--rotX', `${rotX.toFixed(1)}deg`)
    shard.style.animationDelay = `${(0.05 + Math.random() * 0.04).toFixed(3)}s`

    overlay.appendChild(shard)
  }

  // Tiny flying diamond dust splinters from impact center
  for (let i = 0; i < 12; i++) {
    const splinter = document.createElement('span')
    splinter.className = 'glass-splinter'
    const angle = Math.random() * Math.PI * 2
    const dist = 35 + Math.random() * 85
    splinter.style.left = `${cx}px`
    splinter.style.top = `${cy}px`
    splinter.style.width = `${3 + Math.random() * 6}px`
    splinter.style.height = `${2 + Math.random() * 5}px`
    splinter.style.setProperty('--tx', `${(Math.cos(angle) * dist).toFixed(1)}px`)
    splinter.style.setProperty('--ty', `${(Math.sin(angle) * dist + 45).toFixed(1)}px`)
    splinter.style.setProperty('--rot', `${((Math.random() - 0.5) * 380).toFixed(1)}deg`)
    overlay.appendChild(splinter)
  }

  // Brief fracture recoil on the real button
  button.classList.remove('btn-glass-recoil')
  void button.offsetWidth
  button.classList.add('btn-glass-recoil')

  document.body.appendChild(overlay)
  window.setTimeout(() => {
    overlay.remove()
    button.classList.remove('btn-glass-recoil')
  }, 820)
}

/**
 * Global realistic glass-break physics triggered on any button click/tap.
 * Uses spiderweb SVG fractures, button-matched radial wedge shards, gravity,
 * and a subtle synthesized crystal snap (respects prefers-reduced-motion).
 */
export function GlassShatterFX() {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReduced) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      const button = target.closest('button, [role="button"]') as HTMLElement | null
      if (!button || button.hasAttribute('disabled')) return

      triggerRealGlassBreak(button, event.clientX, event.clientY)
    }

    document.addEventListener('pointerdown', handlePointerDown, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [])

  return null
}
