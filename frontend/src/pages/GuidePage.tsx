import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Compass,
  Info,
  Layers,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { useReports } from '../context/ReportsContext'
import { cn } from '../utils/cn'

const CITIZEN_STEPS = [
  {
    step: '01',
    icon: Plus,
    title: 'Click "Report Issue"',
    description:
      'Use the glowing indigo Report Issue button in the top bar (or inside the Citizen Portal) to launch the submission modal from anywhere.',
  },
  {
    step: '02',
    icon: Camera,
    title: 'Describe & Attach a Photo',
    description:
      'Choose the closest category, write a clear title and description noting hazards or nearby landmarks (schools, hospitals, transit), and optionally upload a photo up to 5 MB.',
  },
  {
    step: '03',
    icon: MapPin,
    title: 'Pin the Exact Location',
    description:
      'Click "Use GPS" for automatic coordinates or click directly on the interactive OpenStreetMap to drop a pin. Add a street address or landmark for maintenance crews.',
  },
  {
    step: '04',
    icon: Compass,
    title: 'Track Progress by ID',
    description:
      'Every report gets a unique tracking code (e.g., CS-2026-1009). Search it in the Citizen Portal to inspect its status, priority breakdown, and admin notes.',
  },
]

const ADMIN_STEPS = [
  {
    step: '01',
    icon: ShieldCheck,
    title: 'Switch to Admin Role',
    description:
      'Use the Citizen / Admin pill toggle at the top of the floating sidebar to unlock administrator status updates, priority overrides, and resolution evidence tools.',
  },
  {
    step: '02',
    icon: BrainCircuit,
    title: 'Review Explainable Priority',
    description:
      'Open any report from the Admin Dashboard or Reports Queue to see the 0–100 score breakdown across safety severity, SLA risk, cluster density, age, and proximity.',
  },
  {
    step: '03',
    icon: Layers,
    title: 'Inspect Clusters & Duplicates',
    description:
      'Use the Interactive Map (toggle Clusters On/Off) and Intelligence Engine page to spot related complaints along the same corridor before dispatching crews.',
  },
  {
    step: '04',
    icon: ClipboardCheck,
    title: 'Update Status & Attach Proof',
    description:
      'Move reports from Open → Triaged → In Progress → Resolved, add notes, override any priority score with a reason, and upload resolution photos. Every action is logged.',
  },
]

const LIFECYCLE = [
  { label: 'Open', desc: 'Newly submitted & awaiting review', tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  { label: 'Triaged', desc: 'Reviewed & queued for a crew', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { label: 'In Progress', desc: 'Maintenance team dispatched', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { label: 'Resolved', desc: 'Repair completed & logged', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
]

const PRIORITY_TIERS = [
  { level: 'Critical (80–100)', color: 'bg-rose-500', desc: 'Immediate safety hazard, major transit obstruction, or active potable water loss.' },
  { level: 'High (60–79)', color: 'bg-orange-500', desc: 'Urgent issue approaching SLA target or affecting schools, markets, or dark crossings.' },
  { level: 'Medium (38–59)', color: 'bg-amber-500', desc: 'Moderate impact issue queued for standard corridor maintenance.' },
  { level: 'Low (0–37)', color: 'bg-slate-400', desc: 'Minor wear or isolated amenity repair with no immediate hazard.' },
]

const FAQS = [
  {
    q: 'Are the AI predictions and scores real right now?',
    a: 'No — CivicSignal AI is intentionally transparent. Phase 1 uses clearly labeled sample data and a rule-based heuristic (keywords, category SLA weights, and 500m proximity) so you can test the entire workflow honestly. Real computer vision classification, embeddings, and PostGIS DBSCAN clustering are planned for Phases 2–3.',
  },
  {
    q: 'Can the AI automatically verify or close a report?',
    a: 'Never. By design, priority scores and duplicate flags are recommendations only. Only an administrator can change a report status, override a score (with a required reason), or mark an issue as resolved.',
  },
  {
    q: 'Where is a new report I submit stored?',
    a: 'In Phase 1, newly submitted reports, status updates, and uploaded photos live in your browser session memory. Refreshing or clicking "Reset sample data" in the sidebar restores the default dataset. Phase 2 connects this UI to FastAPI + PostgreSQL/PostGIS.',
  },
  {
    q: 'What makes a great infrastructure report?',
    a: 'Include a clear, daylight photo showing the issue in context, mention exact landmarks (e.g., "opposite Metro Exit B"), note whether it affects pedestrians or two-wheelers, and drop the map pin accurately.',
  },
  {
    q: 'Why does the app ask for my location?',
    a: 'Clicking "Use GPS" simply fills in the latitude and longitude fields for your report pin. If you decline GPS permission, you can still click anywhere on the OpenStreetMap widget to select a location manually.',
  },
]

export function GuidePage() {
  const { setIsNewReportOpen, setActiveRole } = useReports()
  const [roleTab, setRoleTab] = useState<'citizen' | 'admin'>('citizen')
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const steps = roleTab === 'citizen' ? CITIZEN_STEPS : ADMIN_STEPS

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Intro Hero */}
      <div className="liquid-glass-strong relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-12 h-56 w-56 rounded-full bg-indigo-400/20 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <span className="liquid-glass-tint inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-indigo-700">
              <BookOpen className="h-3.5 w-3.5" />
              User Guide &amp; Walkthrough
            </span>
            <h2 className="mt-3 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
              How to get the most out of CivicSignal AI
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Whether you&apos;re reporting a pothole in your neighborhood or triaging citywide
              infrastructure issues as an administrator, this guide walks you through every tool.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button onClick={() => setIsNewReportOpen(true)}>
              <Plus className="h-4 w-4" />
              Try Reporting an Issue
            </Button>
            <Link to="/map">
              <Button variant="outline">
                Open Map Explorer
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Role Walkthrough Tabs */}
      <Card>
        <CardHeader
          title="Step-by-Step Quick Start"
          description="Choose your role to see the exact workflow."
          action={
            <div className="liquid-glass-subtle inline-flex rounded-full p-1">
              <button
                type="button"
                onClick={() => setRoleTab('citizen')}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all',
                  roleTab === 'citizen' ? 'liquid-nav-active text-indigo-700' : 'text-slate-600'
                )}
              >
                <User className="h-3.5 w-3.5" />
                For Citizens
              </button>
              <button
                type="button"
                onClick={() => setRoleTab('admin')}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all',
                  roleTab === 'admin' ? 'liquid-nav-active text-indigo-700' : 'text-slate-600'
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                For Admins
              </button>
            </div>
          }
        />

        <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((item) => {
            const Icon = item.icon
            return (
              <div key={item.step} className="liquid-glass-subtle rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <div className="liquid-glass-tint flex h-10 w-10 items-center justify-center rounded-xl text-indigo-600">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <span className="font-display text-xs font-bold tracking-wider text-indigo-500">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.description}</p>
              </div>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/60 px-6 py-4 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            Want to test the other view right now?
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveRole(roleTab === 'citizen' ? 'admin' : 'citizen')}
            >
              Switch active role to {roleTab === 'citizen' ? 'Admin' : 'Citizen'}
            </Button>
            <Link to={roleTab === 'citizen' ? '/citizen' : '/admin'}>
              <Button size="sm" variant="secondary">
                Go to {roleTab === 'citizen' ? 'Citizen Portal' : 'Admin Dashboard'}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </Card>

      {/* Lifecycle + Priority Tiers */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Report Status Lifecycle"
            description="Every complaint follows a transparent, audited workflow."
          />
          <div className="space-y-3 p-6">
            {LIFECYCLE.map((stage, idx) => (
              <div
                key={stage.label}
                className="liquid-glass-subtle flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/80 text-[11px] font-bold text-indigo-600">
                    {idx + 1}
                  </span>
                  <span
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                      stage.tone
                    )}
                  >
                    {stage.label}
                  </span>
                </div>
                <span className="text-right text-xs text-slate-600">{stage.desc}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Understanding Priority Scores (0–100)"
            description="Explainable tiers used to surface urgent hazards first."
          />
          <div className="space-y-3 p-6">
            {PRIORITY_TIERS.map((tier) => (
              <div key={tier.level} className="liquid-glass-subtle rounded-2xl p-3.5">
                <div className="flex items-center gap-2">
                  <span className={cn('h-2.5 w-2.5 rounded-full', tier.color)} />
                  <span className="text-xs font-semibold text-slate-900">{tier.level}</span>
                </div>
                <p className="mt-1 pl-4.5 text-xs text-slate-600">{tier.desc}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Best Practices + FAQ */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Reporting Tips"
            description="Help crews find and fix issues faster."
          />
          <ul className="space-y-3 p-6 text-xs leading-relaxed text-slate-700">
            {[
              'Take photos in daylight from a safe distance so surrounding context is visible.',
              'Name nearby landmarks like bus bays, metro exits, schools, or junctions.',
              'Check the Map Explorer first to see if a similar report is already logged nearby.',
              'Avoid uploading personal IDs, license plates, or blurry night-only photos.',
            ].map((tip) => (
              <li key={tip} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          <div className="px-6 pb-6">
            <div className="liquid-glass-tint flex items-start gap-2 rounded-2xl p-3.5 text-[11px] text-indigo-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                Need to inspect the exact scoring weights? Visit the{' '}
                <Link to="/intelligence" className="font-semibold underline hover:text-indigo-700">
                  Intelligence Engine
                </Link>{' '}
                page.
              </span>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader
            title="Frequently Asked Questions"
            description="Honest answers about Phase 1 demo mode, privacy, and AI governance."
          />
          <div className="divide-y divide-white/60 px-6">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx
              return (
                <div key={faq.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 text-left text-sm font-semibold text-slate-900 transition-colors hover:text-indigo-700"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200',
                        isOpen && 'rotate-180 text-indigo-600'
                      )}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{faq.a}</p>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      </div>
    </div>
  )
}
