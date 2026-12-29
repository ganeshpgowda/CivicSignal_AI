import { Box, Clock, Pause, Play, Sliders, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { IssueMap } from '../components/map/IssueMap'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { useReports } from '../context/ReportsContext'
import { computeCityHealthIndex, computeWardHealthScores } from '../services/healthService'

const TIME_WINDOWS = [
  { label: 'Last 6h', hours: 6 },
  { label: 'Last 12h', hours: 12 },
  { label: 'Last 24h', hours: 24 },
  { label: 'Last 48h', hours: 48 },
  { label: 'Last 7d', hours: 168 },
  { label: 'All Time', hours: 99999 },
]

export function DigitalTwinPage() {
  const { reports, clusters, setSelectedReportId } = useReports()
  const [windowIndex, setWindowIndex] = useState(TIME_WINDOWS.length - 1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [extraCrews, setExtraCrews] = useState(0)
  // Snapshot timestamp once per mount to keep render pure (avoids Date.now() during render)
  const [referenceTimeMs] = useState(() => Date.now())

  const currentWindow = TIME_WINDOWS[windowIndex]

  // Playback timer for Infrastructure Time Machine (#6)
  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(() => {
      setWindowIndex((prev) => {
        if (prev >= TIME_WINDOWS.length - 1) {
          setIsPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, 1200)
    return () => clearInterval(timer)
  }, [isPlaying])

  const visibleReports = useMemo(() => {
    if (currentWindow.hours >= 99999) return reports
    const cutoff = referenceTimeMs - currentWindow.hours * 3600 * 1000
    return reports.filter((r) => new Date(r.createdAt).getTime() >= cutoff)
  }, [reports, currentWindow, referenceTimeMs])

  const wardScores = useMemo(() => computeWardHealthScores(visibleReports), [visibleReports])
  const baseCityHealth = useMemo(() => computeCityHealthIndex(wardScores), [wardScores])
  // Illustrative what-if projection only (not an empirical/ML forecast)
  const illustrativeProjectedHealth = Math.min(100, baseCityHealth + extraCrews * 4)

  const timelineSeries = useMemo(() => {
    return TIME_WINDOWS.slice(0, -1).map((win) => {
      const cutoff = referenceTimeMs - win.hours * 3600 * 1000
      const subset = reports.filter((r) => new Date(r.createdAt).getTime() >= cutoff)
      return {
        window: win.label.replace('Last ', ''),
        reports: subset.length,
        critical: subset.filter((r) => r.assessment.level === 'critical').length,
      }
    })
  }, [reports, referenceTimeMs])

  return (
    <div className="space-y-6 animate-fade-in">
      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Twin Active Window"
          value={currentWindow.label}
          subtitle="Time Machine replay slice"
          icon={Clock}
          iconBg="bg-indigo-500/12"
          iconColor="text-indigo-600"
        />
        <StatCard
          title="Visible Incidents"
          value={visibleReports.length}
          subtitle={`of ${reports.length} total records`}
          icon={Box}
          iconBg="bg-violet-500/12"
          iconColor="text-violet-600"
        />
        <StatCard
          title="City Health Index"
          value={`${baseCityHealth}/100`}
          subtitle="Live computed from window"
          icon={Sliders}
          iconBg="bg-emerald-500/12"
          iconColor="text-emerald-600"
        />
        <StatCard
          title="Illustrative Projection"
          value={`${illustrativeProjectedHealth}/100`}
          subtitle={`+${extraCrews} crew scenario (not live data)`}
          icon={Users}
          iconBg="bg-sky-500/12"
          iconColor="text-sky-600"
        />
      </div>

      {/* Infrastructure Time Machine Controls (#6) */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Infrastructure Time Machine
            </h3>
            <p className="text-xs text-slate-600">
              Replay how community complaints accumulate over time across the city map.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              if (!isPlaying && windowIndex === TIME_WINDOWS.length - 1) {
                setWindowIndex(0)
              }
              setIsPlaying((p) => !p)
            }}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause Replay' : 'Play Timeline'}
          </Button>
        </div>

        <div className="mt-4">
          <input
            type="range"
            min={0}
            max={TIME_WINDOWS.length - 1}
            step={1}
            value={windowIndex}
            onChange={(e) => {
              setIsPlaying(false)
              setWindowIndex(Number(e.target.value))
            }}
            className="w-full cursor-pointer accent-indigo-600"
          />
          <div className="mt-1.5 flex justify-between text-[11px] font-medium text-slate-500">
            {TIME_WINDOWS.map((win, idx) => (
              <button
                key={win.label}
                type="button"
                onClick={() => {
                  setIsPlaying(false)
                  setWindowIndex(idx)
                }}
                className={`cursor-pointer ${
                  idx === windowIndex ? 'font-bold text-indigo-700' : 'hover:text-slate-900'
                }`}
              >
                {win.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Map Twin + Timeline Chart */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Live Map-Based Digital Twin"
            description="Open the Layers menu to toggle Satellite, Terrain, Cycling, Transit, or Raised 3D Tilt."
          />
          <div className="p-4">
            <IssueMap
              reports={visibleReports}
              clusters={clusters}
              showClusters
              heightClass="h-[440px]"
              onSelectReport={(id) => setSelectedReportId(id)}
            />
          </div>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Accumulation Trend"
              description="Reports & critical hazards by time horizon."
            />
            <div className="h-56 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineSeries} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="window" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="reports"
                    stroke="#4f46e5"
                    fill="#6366f1"
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="critical"
                    stroke="#e11d48"
                    fill="#fb7185"
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Crew Dispatch Simulator (Illustrative)
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Hypothetical scenario only (+4 pts/crew illustrative assumption — not an empirical
              prediction model):
            </p>
            <div className="mt-3 flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={6}
                value={extraCrews}
                onChange={(e) => setExtraCrews(Number(e.target.value))}
                className="flex-1 cursor-pointer accent-violet-600"
              />
              <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-700">
                +{extraCrews} crews
              </span>
            </div>
            <p className="mt-2.5 text-xs text-slate-700">
              Actual Calculated Index: <strong>{baseCityHealth}/100</strong> · Illustrative
              Projection:{' '}
              <strong className="text-emerald-700">{illustrativeProjectedHealth}/100</strong>.
            </p>
          </Card>
        </div>
      </div>
    </div>
  )
}
