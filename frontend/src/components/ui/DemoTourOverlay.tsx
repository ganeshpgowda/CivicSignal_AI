import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Sparkles,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { cn } from '../../utils/cn'

interface TourStep {
  id: string
  route: string
  badge: string
  title: string
  caption: string
  durationMs: number
}

const PUBLIC_AND_SHARED_STEPS: TourStep[] = [
  {
    id: 'landing',
    route: '/',
    badge: '01 · Overview',
    title: 'CivicSignal AI — Live Platform',
    caption:
      'Turns scattered civic complaints into organized, explainable, and auditable city intelligence with an interactive 44-filament harmonic wave hero.',
    durationMs: 6500,
  },
  {
    id: 'guide',
    route: '/guide',
    badge: '02 · User Guide',
    title: 'Guided Onboarding & Transparency',
    caption:
      'Step-by-step guide explaining reporting workflows, privacy protections, offline drafts, and human-verified AI safeguards.',
    durationMs: 6000,
  },
  {
    id: 'login',
    route: '/login',
    badge: '03 · Secure Auth',
    title: 'Separate Citizen & Admin Sign-In',
    caption:
      'Backend-authoritative JWT + bcrypt authentication with strict Role-Based Access Control and distinct portal identities.',
    durationMs: 6000,
  },
]

const CITIZEN_STEPS: TourStep[] = [
  {
    id: 'citizen',
    route: '/citizen',
    badge: '04 · Citizen Hub',
    title: 'Privacy-Protected Citizen Reporting',
    caption:
      'Submit photo-backed, GPS-pinned reports with EN / ಕನ್ನಡ / हिन्दी voice dictation, offline drafts, QR codes, and achievement badges.',
    durationMs: 6500,
  },
  {
    id: 'map',
    route: '/map',
    badge: '05 · Interactive Map',
    title: 'Multi-Layer Civic Map',
    caption:
      'Live OpenStreetMap, Esri Satellite, Terrain, and Cycling layers with database-backed P2c cluster overlays and category/status filters.',
    durationMs: 6500,
  },
  {
    id: 'globe',
    route: '/globe',
    badge: '06 · Terra 3D Earth',
    title: 'Interactive 3D Satellite Globe',
    caption:
      'MapLibre GL JS native 3D globe with real Terrarium DEM relief, live DB pins, GPS Locate Me, data-quality checks, and explainable AI Insights.',
    durationMs: 7500,
  },
  {
    id: 'digital-twin',
    route: '/digital-twin',
    badge: '07 · Digital Twin',
    title: 'Infrastructure Time Machine',
    caption:
      'Replay issue history across time windows and inspect ward health alongside an explicitly labelled illustrative crew simulator.',
    durationMs: 6500,
  },
]

const ADMIN_EXTRA_STEPS: TourStep[] = [
  {
    id: 'admin',
    route: '/admin',
    badge: '08 · Admin Console',
    title: 'Municipal Command Center',
    caption:
      'Distinct cyan/violet command portal with full RBAC, live KPIs, exact coordinates, and no citizen report-creation clutter.',
    durationMs: 6500,
  },
  {
    id: 'intelligence',
    route: '/intelligence',
    badge: '09 · AI Intelligence',
    title: 'Duplicates & P2c Hotspots',
    caption:
      'Review TF-IDF + dHash + Haversine duplicate candidates and explainable recurring hotspots — human verification is always required.',
    durationMs: 6500,
  },
  {
    id: 'reports',
    route: '/reports',
    badge: '10 · Audit & Exports',
    title: 'Resolution Queue & Immutable Audit',
    caption:
      'Assign departments, override priority with mandatory reasons, upload verified resolution evidence, and export CSV / Excel / PDF reports.',
    durationMs: 6500,
  },
]

const OUTRO_STEP: TourStep = {
  id: 'outro',
  route: '/',
  badge: 'Finish',
  title: 'Team CivicNexus · OpenVerse ’26',
  caption:
    'Live end-to-end on Vercel + Render with 39/39 automated backend tests, zero leaked secrets, and honest AI transparency.',
  durationMs: 6000,
}

export function DemoTourOverlay() {
  const { user, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [isOpen, setIsOpen] = useState(false)
  const [isPlaying, setIsPlaying] = useState(true)
  const [stepIndex, setStepIndex] = useState(0)

  const steps = useMemo<TourStep[]>(() => {
    if (!isAuthenticated) {
      return [...PUBLIC_AND_SHARED_STEPS, OUTRO_STEP]
    }
    if (user?.role === 'admin') {
      return [...PUBLIC_AND_SHARED_STEPS.slice(0, 1), ...CITIZEN_STEPS, ...ADMIN_EXTRA_STEPS, OUTRO_STEP]
    }
    return [...PUBLIC_AND_SHARED_STEPS.slice(0, 1), ...CITIZEN_STEPS, OUTRO_STEP]
  }, [isAuthenticated, user?.role])

  const safeIndex = Math.min(stepIndex, steps.length - 1)
  const currentStep = steps[safeIndex]

  const goToStep = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(steps.length - 1, idx))
      setStepIndex(clamped)
      const target = steps[clamped]
      if (target && location.pathname !== target.route) {
        navigate(target.route)
      }
    },
    [steps, navigate, location.pathname]
  )

  const handleStart = () => {
    setIsOpen(true)
    setIsPlaying(true)
    setStepIndex(0)
    const first = steps[0]
    if (first && location.pathname !== first.route) {
      navigate(first.route)
    }
  }

  const handleClose = () => {
    setIsOpen(false)
    setIsPlaying(false)
  }

  // Auto-advance timer while playing
  useEffect(() => {
    if (!isOpen || !isPlaying || !currentStep) return
    const timer = window.setTimeout(() => {
      if (safeIndex < steps.length - 1) {
        goToStep(safeIndex + 1)
      } else {
        setIsPlaying(false)
      }
    }, currentStep.durationMs)
    return () => window.clearTimeout(timer)
  }, [isOpen, isPlaying, safeIndex, steps.length, currentStep, goToStep])

  // Compact launcher shown on Landing Page only (keeps dashboards uncluttered)
  if (!isOpen) {
    if (location.pathname !== '/') return null
    return (
      <button
        type="button"
        onClick={handleStart}
        className="liquid-glass-strong fixed bottom-5 left-5 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full border border-indigo-400/35 px-4 py-2.5 text-xs font-semibold text-slate-900 shadow-xl transition-transform hover:scale-[1.03] dark:text-white"
      >
        <Sparkles className="h-4 w-4 text-indigo-500 dark:text-cyan-300" />
        Start Demo Tour
      </button>
    )
  }

  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 100)

  return (
    <div
      role="region"
      aria-label="Interactive demo tour"
      className="fixed bottom-5 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-3xl border border-white/22 bg-[#070b18]/88 text-slate-100 shadow-[0_28px_80px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
    >
      {/* Progress Bar */}
      <div className="h-1 w-full bg-white/10">
        <div
          className="h-full bg-gradient-to-r from-indigo-400 via-violet-400 to-cyan-300 transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/30 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-cyan-200 uppercase">
              <Sparkles className="h-3 w-3" />
              {currentStep.badge}
            </span>
            <h3 className="mt-1.5 text-sm font-bold text-white">{currentStep.title}</h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close demo tour"
            className="cursor-pointer rounded-full p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-slate-300">{currentStep.caption}</p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goToStep(idx)}
                aria-label={`Go to step ${idx + 1}: ${s.title}`}
                className={cn(
                  'h-1.5 cursor-pointer rounded-full transition-all',
                  idx === safeIndex ? 'w-5 bg-cyan-300' : 'w-1.5 bg-white/25 hover:bg-white/50'
                )}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => goToStep(safeIndex - 1)}
              aria-label="Previous tour step"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/8 text-slate-200 transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              disabled={safeIndex === steps.length - 1}
              onClick={() => goToStep(safeIndex + 1)}
              aria-label="Next tour step"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/8 text-slate-200 transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
export default DemoTourOverlay
