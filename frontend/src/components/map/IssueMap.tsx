import L from 'leaflet'
import {
  Building2,
  Compass,
  ExternalLink,
  Flame,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  TrainFront,
  TrafficCone,
  Wind,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { CATEGORY_MAP } from '../../data/sampleData'
import type { InfrastructureReport, IssueCluster } from '../../types/domain'
import { cn } from '../../utils/cn'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../ui/Badge'

export type BaseMapType = 'default' | 'satellite' | 'terrain' | 'cycling'

export interface MapOverlayState {
  transit: boolean
  traffic: boolean
  buildings3d: boolean
  airQuality: boolean
  wildfires: boolean
  clusters: boolean
}

const BASE_TILES: Record<
  BaseMapType,
  { name: string; url: string; attribution: string; labelsUrl?: string }
> = {
  default: {
    name: 'Default',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  satellite: {
    name: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    labelsUrl:
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
  },
  terrain: {
    name: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap &copy; OpenTopoMap',
  },
  cycling: {
    name: 'Cycling',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap &copy; CyclOSM',
  },
}

// Sample corridors used strictly as clearly-labeled demo overlays until a live API key is added
const DEMO_TRAFFIC_CORRIDORS: {
  name: string
  level: 'Heavy' | 'Moderate' | 'Clear'
  color: string
  coords: [number, number][]
}[] = [
  {
    name: 'MG Road Arterial (Demo)',
    level: 'Heavy',
    color: '#ef4444',
    coords: [
      [12.9762, 77.5965],
      [12.9756, 77.6066],
      [12.9735, 77.619],
      [12.9722, 77.6285],
    ],
  },
  {
    name: 'Indiranagar 100ft Rd (Demo)',
    level: 'Moderate',
    color: '#f59e0b',
    coords: [
      [12.9825, 77.6406],
      [12.9718, 77.6412],
      [12.9612, 77.6418],
    ],
  },
  {
    name: 'Cubbon Perimeter (Demo)',
    level: 'Clear',
    color: '#10b981',
    coords: [
      [12.979, 77.5905],
      [12.9765, 77.5929],
      [12.9705, 77.5948],
    ],
  },
]

const DEMO_AQI_STATIONS = [
  { id: 'aqi-1', name: 'MG Road Metro', aqi: 142, status: 'Moderate', color: '#f59e0b', pos: [12.9756, 77.6066] as [number, number] },
  { id: 'aqi-2', name: 'Indiranagar 100ft', aqi: 96, status: 'Satisfactory', color: '#84cc16', pos: [12.9718, 77.6412] as [number, number] },
  { id: 'aqi-3', name: 'Koramangala 4th Blk', aqi: 178, status: 'Poor', color: '#ef4444', pos: [12.9345, 77.6245] as [number, number] },
  { id: 'aqi-4', name: 'Cubbon Park', aqi: 54, status: 'Good', color: '#10b981', pos: [12.9765, 77.5929] as [number, number] },
]

const DEMO_WILDFIRE_ZONES = [
  {
    id: 'wf-1',
    name: 'Dry Brush Advisory (Demo)',
    pos: [12.948, 77.665] as [number, number],
    radius: 650,
    note: 'Simulated thermal advisory — connect NASA FIRMS or Google Wildfire API for live alerts.',
  },
]

function createCategoryIcon(color: string, isCritical: boolean) {
  const pulseRing = isCritical
    ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:${color};opacity:0.28;"></span>`
    : ''
  return L.divIcon({
    className: 'custom-marker-pin',
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;">
        ${pulseRing}
        <div style="position:relative;width:22px;height:22px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.28);"></div>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  })
}

const PICKER_ICON = L.divIcon({
  className: 'custom-marker-pin',
  html: `<div style="width:24px;height:24px;border-radius:9999px;background:#4f46e5;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(79,70,229,0.45);"></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

function MapClickHandler({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onSelect(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)))
    },
  })
  return null
}

function ResizeFix({ buildings3d }: { buildings3d: boolean }) {
  const map = useMap()
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize()
    }, 200)
    return () => clearTimeout(timer)
  }, [map, buildings3d])
  return null
}

function GoogleControls({
  onLocate,
  onStreetViewCenter,
}: {
  onLocate: () => void
  onStreetViewCenter: (lat: number, lng: number) => void
}) {
  const map = useMap()
  return (
    <div className="pointer-events-auto absolute right-3 bottom-5 z-[450] flex flex-col gap-2">
      <button
        type="button"
        onClick={() => {
          const c = map.getCenter()
          onStreetViewCenter(c.lat, c.lng)
        }}
        title="Open Google Street View at map center"
        className="liquid-glass-strong flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-amber-600 transition-transform hover:scale-105"
      >
        <Compass className="h-4.5 w-4.5" />
      </button>
      <button
        type="button"
        onClick={() => {
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition((pos) => {
              map.flyTo([pos.coords.latitude, pos.coords.longitude], 15)
            })
          }
          onLocate()
        }}
        title="My Location"
        className="liquid-glass-strong flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-700 transition-transform hover:scale-105 hover:text-indigo-600"
      >
        <LocateFixed className="h-4 w-4" />
      </button>
      <div className="liquid-glass-strong flex flex-col overflow-hidden rounded-full">
        <button
          type="button"
          onClick={() => map.zoomIn()}
          title="Zoom in"
          className="flex h-8 w-9 cursor-pointer items-center justify-center text-slate-700 hover:bg-white/60"
        >
          <Plus className="h-4 w-4" />
        </button>
        <div className="h-px bg-white/70" />
        <button
          type="button"
          onClick={() => map.zoomOut()}
          title="Zoom out"
          className="flex h-8 w-9 cursor-pointer items-center justify-center text-slate-700 hover:bg-white/60"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

interface IssueMapProps {
  reports: InfrastructureReport[]
  clusters?: IssueCluster[]
  showClusters?: boolean
  heightClass?: string
  center?: [number, number]
  zoom?: number
  onSelectReport?: (reportId: string) => void
  pickerLocation?: [number, number] | null
  onPickLocation?: (lat: number, lng: number) => void
  /** Shows the Google Maps-style floating Layers & Map Details picker */
  showGoogleControls?: boolean
  initialBaseMap?: BaseMapType
}

export function IssueMap({
  reports,
  clusters = [],
  showClusters = true,
  heightClass = 'h-[420px]',
  center = [12.9635, 77.6195],
  zoom = 13,
  onSelectReport,
  pickerLocation,
  onPickLocation,
  showGoogleControls = true,
  initialBaseMap = 'default',
}: IssueMapProps) {
  const [baseMap, setBaseMap] = useState<BaseMapType>(initialBaseMap)
  const [layersOpen, setLayersOpen] = useState(false)
  const [streetViewCoords, setStreetViewCoords] = useState<[number, number] | null>(null)
  const [overlays, setOverlays] = useState<MapOverlayState>({
    transit: false,
    traffic: false,
    buildings3d: false,
    airQuality: false,
    wildfires: false,
    clusters: showClusters,
  })
  const [prevShowClusters, setPrevShowClusters] = useState(showClusters)
  if (showClusters !== prevShowClusters) {
    setPrevShowClusters(showClusters)
    setOverlays((prev) => ({ ...prev, clusters: showClusters }))
  }

  const iconCache = useMemo(() => {
    const map = new Map<string, L.DivIcon>()
    for (const report of reports) {
      const key = `${report.category}-${report.assessment.level === 'critical'}`
      if (!map.has(key)) {
        map.set(
          key,
          createCategoryIcon(
            CATEGORY_MAP[report.category].color,
            report.assessment.level === 'critical'
          )
        )
      }
    }
    return map
  }, [reports])

  const activeTile = BASE_TILES[baseMap]
  const toggleOverlay = (key: keyof MapOverlayState) =>
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }))

  const activeDemoBadges = [
    overlays.traffic && 'Traffic (Demo)',
    overlays.airQuality && 'Air Quality (Demo)',
    overlays.wildfires && 'Wildfires (Demo)',
    overlays.buildings3d && 'Raised Tilt View',
  ].filter(Boolean) as string[]

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-2xl border border-white/80 shadow-[0_10px_30px_-10px_rgba(30,41,59,0.14)]',
        heightClass
      )}
    >
      {/* Perspective wrapper for Raised Buildings 3D-style tilt */}
      <div
        className="h-full w-full transition-transform duration-500 ease-out"
        style={
          overlays.buildings3d
            ? {
                perspective: '1100px',
                transform: 'perspective(1100px) rotateX(22deg) scale(1.12)',
                transformOrigin: 'center 65%',
              }
            : undefined
        }
      >
        <MapContainer
          center={center}
          zoom={zoom}
          scrollWheelZoom
          zoomControl={false}
          className="h-full w-full"
        >
          <ResizeFix buildings3d={overlays.buildings3d} />

          {/* Base Layer */}
          <TileLayer key={baseMap} attribution={activeTile.attribution} url={activeTile.url} />

          {/* Satellite labels overlay */}
          {activeTile.labelsUrl && <TileLayer url={activeTile.labelsUrl} opacity={0.9} />}

          {/* Public Transport / Transit Overlay */}
          {overlays.transit && (
            <TileLayer
              url="https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png"
              attribution="&copy; memomaps.de (ÖPNV Transit)"
              opacity={0.78}
            />
          )}

          {/* Traffic Corridor Demo Overlay */}
          {overlays.traffic &&
            DEMO_TRAFFIC_CORRIDORS.map((corridor) => (
              <Polyline
                key={corridor.name}
                positions={corridor.coords}
                pathOptions={{ color: corridor.color, weight: 6, opacity: 0.85 }}
              >
                <Popup>
                  <div className="p-3 text-xs">
                    <p className="font-semibold text-slate-900">{corridor.name}</p>
                    <p className="mt-0.5 text-slate-600">
                      Congestion: <strong>{corridor.level}</strong>
                    </p>
                    <p className="mt-1 text-[10px] text-amber-700">
                      Demo overlay — add VITE_GOOGLE_MAPS_API_KEY for live Google Traffic.
                    </p>
                  </div>
                </Popup>
              </Polyline>
            ))}

          {/* Air Quality (AQI) Demo Overlay */}
          {overlays.airQuality &&
            DEMO_AQI_STATIONS.map((st) => (
              <CircleMarker
                key={st.id}
                center={st.pos}
                radius={28}
                pathOptions={{
                  color: st.color,
                  fillColor: st.color,
                  fillOpacity: 0.28,
                  weight: 2,
                }}
              >
                <Popup>
                  <div className="p-3 text-xs">
                    <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                      Air Quality Station (Demo)
                    </p>
                    <p className="mt-0.5 font-semibold text-slate-900">{st.name}</p>
                    <p className="mt-1">
                      AQI: <strong style={{ color: st.color }}>{st.aqi}</strong> ({st.status})
                    </p>
                    <p className="mt-1 text-[10px] text-amber-700">
                      Sample reading until OpenAQ / Google Air Quality API is connected.
                    </p>
                  </div>
                </Popup>
              </CircleMarker>
            ))}

          {/* Wildfire / Thermal Advisory Demo Overlay */}
          {overlays.wildfires &&
            DEMO_WILDFIRE_ZONES.map((zone) => (
              <Circle
                key={zone.id}
                center={zone.pos}
                radius={zone.radius}
                pathOptions={{
                  color: '#ea580c',
                  fillColor: '#f97316',
                  fillOpacity: 0.22,
                  weight: 2,
                  dashArray: '6 4',
                }}
              >
                <Popup>
                  <div className="p-3 text-xs">
                    <p className="flex items-center gap-1 font-semibold text-orange-700">
                      <Flame className="h-3.5 w-3.5" />
                      {zone.name}
                    </p>
                    <p className="mt-1 text-slate-600">{zone.note}</p>
                  </div>
                </Popup>
              </Circle>
            ))}

          {onPickLocation && <MapClickHandler onSelect={onPickLocation} />}
          {pickerLocation && <Marker position={pickerLocation} icon={PICKER_ICON} />}

          {/* Incident Clusters */}
          {overlays.clusters &&
            clusters.map((cluster) => (
              <Circle
                key={cluster.id}
                center={[cluster.latitude, cluster.longitude]}
                radius={cluster.radiusMeters}
                pathOptions={{
                  color: CATEGORY_MAP[cluster.category].color,
                  fillColor: CATEGORY_MAP[cluster.category].color,
                  fillOpacity: 0.1,
                  weight: 1.5,
                  dashArray: '5 5',
                }}
              >
                <Popup>
                  <div className="p-3.5">
                    <p className="text-[11px] font-semibold tracking-wide text-indigo-600 uppercase">
                      Cluster · {cluster.id}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{cluster.label}</p>
                    <p className="mt-1 text-xs text-slate-600">{cluster.summary}</p>
                    <p className="mt-2 text-xs font-medium text-slate-500">
                      {cluster.reportIds.length} grouped reports · {cluster.radiusMeters}m radius
                    </p>
                  </div>
                </Popup>
              </Circle>
            ))}

          {/* Issue Markers */}
          {reports.map((report) => {
            const icon = iconCache.get(
              `${report.category}-${report.assessment.level === 'critical'}`
            )
            const gMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${report.latitude},${report.longitude}`
            const streetViewUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${report.latitude},${report.longitude}`

            return (
              <Marker key={report.id} position={[report.latitude, report.longitude]} icon={icon}>
                <Popup>
                  <div className="w-64 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">
                        {report.trackingCode}
                      </span>
                      <PriorityBadge
                        level={report.assessment.level}
                        score={report.assessment.score}
                      />
                    </div>
                    <p className="mt-1.5 text-sm font-semibold leading-snug text-slate-900">
                      {report.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{report.address}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <CategoryBadge category={report.category} />
                      <StatusBadge status={report.status} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-1.5">
                      <a
                        href={streetViewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white/80 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-white"
                      >
                        <Compass className="h-3 w-3 text-amber-600" />
                        Street View
                      </a>
                      <a
                        href={gMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white/80 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-white"
                      >
                        <Navigation className="h-3 w-3 text-indigo-600" />
                        Directions
                      </a>
                    </div>
                    {onSelectReport && (
                      <button
                        type="button"
                        onClick={() => onSelectReport(report.id)}
                        className="liquid-btn-primary mt-2 w-full cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Inspect Report &amp; Reasoning
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>
            )
          })}

          {showGoogleControls && (
            <GoogleControls
              onLocate={() => {}}
              onStreetViewCenter={(lat, lng) => setStreetViewCoords([lat, lng])}
            />
          )}
        </MapContainer>
      </div>

      {/* Active Demo Overlay Legend Strip */}
      {activeDemoBadges.length > 0 && (
        <div className="pointer-events-none absolute top-3 left-3 z-[450] flex flex-wrap gap-1.5">
          {activeDemoBadges.map((label) => (
            <span
              key={label}
              className="liquid-glass-strong rounded-full px-2.5 py-1 text-[10px] font-semibold text-slate-800"
            >
              {label}
            </span>
          ))}
        </div>
      )}

      {/* Google Maps-style Floating Layers Button & Drawer */}
      {showGoogleControls && (
        <div className="pointer-events-auto absolute bottom-5 left-3 z-[460]">
          {!layersOpen ? (
            <button
              type="button"
              onClick={() => setLayersOpen(true)}
              className="liquid-glass-strong flex cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition-transform hover:scale-[1.02]"
            >
              <Layers className="h-4 w-4 text-indigo-600" />
              Layers
            </button>
          ) : (
            <div className="liquid-glass-strong w-72 rounded-3xl p-4 animate-fade-in">
              <div className="flex items-center justify-between pb-2.5">
                <span className="text-xs font-bold tracking-wide text-slate-800 uppercase">
                  Map Type &amp; Details
                </span>
                <button
                  type="button"
                  onClick={() => setLayersOpen(false)}
                  className="cursor-pointer rounded-full p-1 text-slate-500 hover:bg-white/70"
                  aria-label="Close layers menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Base Map Types */}
              <div className="grid grid-cols-4 gap-1.5 border-b border-white/70 pb-3">
                {(Object.keys(BASE_TILES) as BaseMapType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setBaseMap(type)}
                    className={cn(
                      'cursor-pointer rounded-xl border px-1.5 py-2 text-[10px] font-semibold transition-all',
                      baseMap === type
                        ? 'liquid-btn-primary text-white'
                        : 'border-white/75 bg-white/55 text-slate-700 hover:bg-white/85'
                    )}
                  >
                    {BASE_TILES[type].name}
                  </button>
                ))}
              </div>

              {/* Map Details / Overlays */}
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {[
                  { key: 'transit' as const, label: 'Transit', icon: TrainFront, live: true },
                  { key: 'traffic' as const, label: 'Traffic', icon: TrafficCone, live: false },
                  { key: 'buildings3d' as const, label: 'Raised 3D', icon: Building2, live: true },
                  { key: 'airQuality' as const, label: 'Air Quality', icon: Wind, live: false },
                  { key: 'wildfires' as const, label: 'Wildfires', icon: Flame, live: false },
                  { key: 'clusters' as const, label: 'Clusters', icon: MapPin, live: true },
                ].map((item) => {
                  const Icon = item.icon
                  const active = overlays[item.key]
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleOverlay(item.key)}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-medium transition-all',
                        active
                          ? 'border-indigo-300 bg-indigo-50/90 text-indigo-800 shadow-xs'
                          : 'border-white/70 bg-white/45 text-slate-700 hover:bg-white/80'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                      {!item.live && (
                        <span className="ml-auto text-[8px] font-bold text-amber-600 uppercase">
                          Demo
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              <p className="mt-3 text-[10px] leading-snug text-slate-500">
                Satellite, Terrain, Cycling &amp; Transit use live free tiles. Traffic, AQI &amp;
                Wildfires show sample overlays until Google / NASA API keys are configured in{' '}
                <code>.env</code>.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Street View Launch Popover */}
      {streetViewCoords && (
        <div className="pointer-events-auto absolute top-3 right-3 z-[470] w-72 rounded-2xl p-4 liquid-glass-strong animate-fade-in">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Compass className="h-4 w-4 text-amber-600" />
                Google Street View
              </p>
              <p className="mt-1 font-mono text-[10px] text-slate-500">
                {streetViewCoords[0].toFixed(5)}, {streetViewCoords[1].toFixed(5)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStreetViewCoords(null)}
              className="cursor-pointer rounded-full p-1 text-slate-400 hover:bg-white/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
            Inline Street View panoramas require <code>VITE_GOOGLE_MAPS_API_KEY</code>. You can
            open this exact spot directly in Google Street View right now:
          </p>
          <a
            href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${streetViewCoords[0]},${streetViewCoords[1]}`}
            target="_blank"
            rel="noreferrer"
            className="liquid-btn-primary mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-white"
          >
            Open Street View
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </div>
  )
}
