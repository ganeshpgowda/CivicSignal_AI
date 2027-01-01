import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ClipboardCheck,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PublicNav } from '../components/layout/PublicNav'
import { Button } from '../components/ui/Button'
import {
  HarmonicWaveCanvas,
  type WaveMotion,
  type WaveTone,
} from '../components/ui/HarmonicWaveCanvas'
import { useReports } from '../context/ReportsContext'
import { useTheme } from '../context/ThemeContext'
import { cn } from '../utils/cn'

const CAPABILITIES = [
  {
    icon: MapPin,
    title: 'Citizen Geo-Reporting',
    description:
      'Submit potholes, water leaks, broken streetlights, or overflowing waste with photos, voice dictation (EN/KN/HI), and map pins.',
  },
  {
    icon: Layers,
    title: 'Duplicate & Cluster Detection',
    description:
      'Haversine proximity + TF-IDF cosine similarity + ImageHash link related incidents along the same corridor automatically.',
  },
  {
    icon: BrainCircuit,
    title: 'Explainable Priority Scoring',
    description:
      'Every 0–100 score breaks down safety severity, SLA risk, cluster density, age, and critical proximity — never a black box.',
  },
  {
    icon: ClipboardCheck,
    title: 'Audited Resolution Tracking',
    description:
      'Track reports through Open → Triaged → In Progress → Resolved with before/after sliders, QR codes, and human verification.',
  },
]

const ENGINE_STEPS = [
  { step: '01', title: 'Ingest Report', detail: 'Photo, voice/text, category & GPS validated.' },
  { step: '02', title: 'Deduplicate', detail: 'ImageHash, TF-IDF cosine & Haversine match.' },
  { step: '03', title: 'Cluster Hotspots', detail: 'DBSCAN groups repeated corridor incidents.' },
  { step: '04', title: 'Score Explainably', detail: '0–100 priority with full factor breakdown.' },
  { step: '05', title: 'Human Review', detail: 'Admins verify, override, and close with proof.' },
]

export function LandingPage() {
  const { reports, clusters } = useReports()
  const { theme, setTheme } = useTheme()
  const [waveToneOverride, setWaveToneOverride] = useState<WaveTone | null>(null)
  const [waveMotion, setWaveMotion] = useState<WaveMotion>('calm')
  const waveTone: WaveTone = waveToneOverride ?? (theme === 'dark' ? 'dark' : 'light')

  const resolvedCount = reports.filter((r) => r.status === 'resolved').length
  const criticalCount = reports.filter((r) => r.assessment.level === 'critical').length
  const topReports = [...reports].sort((a, b) => b.assessment.score - a.assessment.score).slice(0, 3)

  const handleToneSelect = (next: WaveTone) => {
    setWaveToneOverride(next)
    if (next === 'dark') setTheme('dark')
    else if (next === 'light') setTheme('light')
  }

  return (
    <div className="bg-subtle-grid relative min-h-screen overflow-x-clip text-slate-900">
      {/* Floating 3D Liquid Glass Spheres behind the interface */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="glass-sphere-3d animate-float-slow absolute -top-20 right-[8%] h-72 w-72 rounded-full" />
        <div
          className="glass-sphere-3d animate-float-slow absolute top-28 left-[4%] h-52 w-52 rounded-full"
          style={{ animationDelay: '-6s' }}
        />
        <div
          className="glass-sphere-3d animate-float-slow absolute right-[18%] bottom-6 h-44 w-44 rounded-full"
          style={{ animationDelay: '-10s' }}
        />
      </div>

      <PublicNav />

      {/* Flagship Split Hero with 44-Filament Harmonic Wave Background */}
      <section className="relative overflow-hidden">
        {/* Live 60fps Harmonic Ribbon Canvas */}
        <div className="pointer-events-none absolute inset-0 -z-0 opacity-90">
          <HarmonicWaveCanvas tone={waveTone} motion={waveMotion} filaments={44} />
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-4 pt-14 pb-12 sm:px-6 sm:pt-20 sm:pb-16 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="liquid-glass-tint inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              OpenVerse &apos;26 · Urban Infrastructure Intelligence
            </span>

            <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
              Turn scattered civic reports into{' '}
              <span className="bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-500 bg-clip-text text-transparent">
                actionable city intelligence
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              A transparent, human-verified platform uniting citizens and municipal operations —
              with explainable priority scoring, voice reporting, QR tracking, and a live
              Digital Twin.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/login?role=admin">
                <Button size="lg" className="w-full sm:w-auto">
                  Admin Login &amp; Command
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login?role=citizen">
                <Button variant="outline" size="lg" className="w-full sm:w-auto">
                  <Users className="h-4 w-4" />
                  Citizen Portal
                </Button>
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Human-verified AI
              </span>
              <span className="flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-indigo-600" />
                EN / ಕನ್ನಡ / हिन्दी Voice
              </span>
              <span className="flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-violet-600" />
                OpenStreetMap + Satellite
              </span>
            </div>
          </div>

          {/* Live 3D Glass Command Preview Card */}
          <div className="lg:col-span-5" style={{ perspective: '1200px' }}>
            <div className="liquid-glass-strong liquid-glass-3d-hover rounded-[2rem] p-5 transition-transform duration-300 sm:p-6">
              <div className="flex items-center justify-between border-b border-white/60 pb-3.5">
                <div>
                  <p className="text-[11px] font-semibold tracking-wider text-indigo-600 uppercase">
                    Live Intelligence Snapshot
                  </p>
                  <p className="text-sm font-semibold text-slate-900">Priority Queue Preview</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Active
                </span>
              </div>

              {/* Mini KPI Grid */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
                <div className="liquid-glass-subtle rounded-2xl p-3.5">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Reports
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-slate-900">
                    {reports.length}
                  </p>
                </div>
                <div className="liquid-glass-subtle rounded-2xl p-3.5">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Critical
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-rose-600">
                    {criticalCount}
                  </p>
                </div>
                <div className="liquid-glass-subtle rounded-2xl p-3.5">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Clusters
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-indigo-600">
                    {clusters.length}
                  </p>
                </div>
                <div className="liquid-glass-subtle rounded-2xl p-3.5">
                  <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                    Resolved
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-emerald-600">
                    {resolvedCount}
                  </p>
                </div>
              </div>

              {/* Top Priority List */}
              <div className="mt-4 space-y-2">
                {topReports.map((r) => (
                  <div
                    key={r.id}
                    className="liquid-glass-subtle flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">{r.title}</p>
                      <p className="text-[10px] font-mono text-slate-500">
                        {r.trackingCode} · {r.ward}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      {r.assessment.score}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-center text-[10px] text-slate-500">
                Sample demonstration data · Updated live as you report
              </p>
            </div>
          </div>
        </div>

        {/* Architectural Harmonic Telemetry & Control Bar */}
        <div className="relative z-10 mx-auto mt-12 flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <p className="font-mono text-[10px] font-medium tracking-[0.2em] text-slate-500 uppercase">
            44 Harmonic Filaments &nbsp;&middot;&nbsp; Twist: Sculpted &nbsp;&middot;&nbsp; BLR &middot; 12.97&deg; N
          </p>

          <div className="liquid-glass inline-flex flex-wrap items-center gap-1 rounded-full p-1 text-[11px] font-medium">
            {(['light', 'dark', 'slate'] as WaveTone[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleToneSelect(t)}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 capitalize transition-colors',
                  waveTone === t
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {t}
              </button>
            ))}
            <span className="mx-1 h-4 w-px bg-slate-300/60" />
            {(['calm', 'dynamic', 'pause'] as WaveMotion[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setWaveMotion(m)}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 capitalize transition-colors',
                  waveMotion === m
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Platform Capabilities
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold text-slate-900">
            Designed for clarity, accountability, and speed
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
            Every workflow connects seamlessly from field capture to audited resolution without
            hidden automation or fabricated predictions.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon
            return (
              <div
                key={cap.title}
                className="liquid-glass rounded-3xl p-6 transition-all duration-200 hover:-translate-y-0.5"
              >
                <div className="liquid-glass-tint flex h-11 w-11 items-center justify-center rounded-2xl text-indigo-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900">{cap.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{cap.description}</p>
              </div>
            )
          })}
        </div>
      </section>

      {/* Intelligence Engine Workflow */}
      <section id="intelligence" className="py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="liquid-glass-strong rounded-[2rem] p-6 sm:p-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold tracking-wider text-violet-600 uppercase">
                  Core Differentiator
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
                  The Infrastructure Intelligence Engine
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Transparent scoring, duplicate awareness, and geographic clustering with mandatory
                  human-in-the-loop governance.
                </p>
              </div>
              <Link to="/guide">
                <Button variant="secondary" size="sm">
                  Read User Guide
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-5">
              {ENGINE_STEPS.map((item) => (
                <div key={item.step} className="liquid-glass-subtle rounded-2xl p-4">
                  <span className="font-display text-[11px] font-bold tracking-wider text-indigo-600">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-1.5 text-sm font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="px-4 pt-4 pb-8 sm:px-6 lg:px-8">
        <div className="liquid-glass-subtle mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 rounded-full px-6 py-4 text-xs text-slate-600 sm:flex-row">
          <p className="font-medium">CivicSignal AI · Built for OpenVerse &apos;26</p>
          <div className="flex items-center gap-5">
            <Link to="/login?role=citizen" className="hover:text-indigo-600">
              Citizen Login
            </Link>
            <Link to="/login?role=admin" className="hover:text-indigo-600">
              Admin Login
            </Link>
            <Link to="/guide" className="hover:text-indigo-600">
              Guide
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
