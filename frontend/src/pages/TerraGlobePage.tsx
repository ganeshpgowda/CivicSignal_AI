import { Loader2 } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { useReports } from '../context/ReportsContext'

const TerraGlobe = lazy(() => import('../components/map/TerraGlobe'))

export function TerraGlobePage() {
  const navigate = useNavigate()
  const { reports, clusters, geoHotspots, isLoadingReports, setSelectedReportId } = useReports()

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Terra 3D Interactive Globe
          </h1>
          <p className="text-xs text-slate-500">
            Stages 3–7 · Live DB pins &amp; P2c clusters, DEM terrain, imagery data-quality monitor &amp; explainable AI insights
          </p>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="liquid-glass flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col items-center justify-center rounded-3xl">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
            <p className="mt-3 text-xs font-medium text-slate-600">
              Loading 3D globe bundle…
            </p>
          </div>
        }
      >
        <TerraGlobe
          reports={reports}
          clusters={clusters}
          hotspots={geoHotspots}
          isLoadingReports={isLoadingReports}
          onSelectReport={(id) => setSelectedReportId(id)}
          onSwitchTo2D={() => navigate('/map')}
        />
      </Suspense>
    </div>
  )
}
export default TerraGlobePage
