import {
  AlertTriangle,
  BrainCircuit,
  Compass,
  ExternalLink,
  Filter,
  Globe2,
  Layers,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  Minus,
  Mountain,
  Navigation,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  type ErrorEvent,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { CATEGORY_MAP, ISSUE_CATEGORIES } from '../../data/sampleData'
import type { GeoHotspotDTO } from '../../services/apiClient'
import type {
  InfrastructureReport,
  IssueCategorySlug,
  IssueCluster,
  ReportStatus,
} from '../../types/domain'
import { cn } from '../../utils/cn'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../ui/Badge'

export type TerraBaseLayer = 'satellite' | 'standard' | 'terrain'

export interface TerraPreset {
  id: 'earth' | 'asia' | 'india' | 'karnataka' | 'hassan' | 'bengaluru'
  label: string
  subtitle: string
  center: [number, number] // [lng, lat]
  zoom: number
  pitch: number
  bearing: number
}

const TERRA_PRESETS: TerraPreset[] = [
  {
    id: 'earth',
    label: 'Earth',
    subtitle: 'Global View',
    center: [78.9629, 20.5937],
    zoom: 1.55,
    pitch: 0,
    bearing: 0,
  },
  {
    id: 'asia',
    label: 'Asia',
    subtitle: 'Continental',
    center: [88.0, 28.0],
    zoom: 2.9,
    pitch: 12,
    bearing: 0,
  },
  {
    id: 'india',
    label: 'India',
    subtitle: 'Country',
    center: [78.9629, 21.5],
    zoom: 4.35,
    pitch: 18,
    bearing: 0,
  },
  {
    id: 'karnataka',
    label: 'Karnataka',
    subtitle: 'State',
    center: [76.2, 14.5],
    zoom: 6.4,
    pitch: 28,
    bearing: 0,
  },
  {
    id: 'hassan',
    label: 'Hassan',
    subtitle: 'District & City',
    center: [76.1004, 13.0068],
    zoom: 14.5,
    pitch: 58,
    bearing: -10,
  },
  {
    id: 'bengaluru',
    label: 'Bengaluru',
    subtitle: 'Metropolitan',
    center: [77.5946, 12.9716],
    zoom: 14.5,
    pitch: 60,
    bearing: 12,
  },
]

const LAYER_SOURCES: Record<
  TerraBaseLayer,
  { name: string; tiles: string[]; attribution: string; maxzoom: number; desc: string }
> = {
  satellite: {
    name: 'Satellite',
    tiles: [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    ],
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    maxzoom: 19,
    desc: 'Esri World Imagery',
  },
  standard: {
    name: 'Standard Map',
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    attribution: '© OpenStreetMap contributors',
    maxzoom: 19,
    desc: 'OpenStreetMap',
  },
  terrain: {
    name: 'Terrain',
    tiles: [
      'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
      'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
      'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
    ],
    attribution: '© OpenStreetMap, © OpenTopoMap',
    maxzoom: 17,
    desc: 'OpenTopoMap Relief',
  },
}

const BOUNDARIES_TILES = [
  'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
]

const TERRARIUM_DEM_TILES = [
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
]

interface NominatimResult {
  place_id: number
  display_name: string
  lat: string
  lon: string
}

const EMPTY_FC = {
  type: 'FeatureCollection' as const,
  features: [],
}

function buildGlobeStyle(
  baseLayer: TerraBaseLayer,
  showLabels: boolean,
  showTerrain3d: boolean
): StyleSpecification {
  const active = LAYER_SOURCES[baseLayer]
  const sources: StyleSpecification['sources'] = {
    basemap: {
      type: 'raster',
      tiles: active.tiles,
      tileSize: 256,
      attribution: active.attribution,
      maxzoom: active.maxzoom,
    },
    'civicsignal-clusters': {
      type: 'geojson',
      data: EMPTY_FC,
    },
    'civicsignal-reports': {
      type: 'geojson',
      data: EMPTY_FC,
    },
    'civicsignal-user-location': {
      type: 'geojson',
      data: EMPTY_FC,
    },
  }
  const layers: StyleSpecification['layers'] = [
    {
      id: 'basemap-layer',
      type: 'raster',
      source: 'basemap',
      paint: {
        'raster-fade-duration': 200,
      },
    },
  ]

  if (showLabels) {
    sources.boundaries = {
      type: 'raster',
      tiles: BOUNDARIES_TILES,
      tileSize: 256,
      attribution: 'Labels © Esri',
      maxzoom: 19,
    }
    layers.push({
      id: 'boundaries-layer',
      type: 'raster',
      source: 'boundaries',
      paint: {
        'raster-opacity': 0.92,
        'raster-fade-duration': 150,
      },
    })
  }

  // Always include P2c cluster & live report layers strictly ABOVE basemap/labels
  layers.push(
    {
      id: 'civicsignal-clusters-circle',
      type: 'circle',
      source: 'civicsignal-clusters',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 16, 10, 30, 14, 48],
        'circle-color': ['get', 'color'],
        'circle-opacity': 0.24,
        'circle-blur': 0.25,
      },
    },
    {
      id: 'civicsignal-clusters-ring',
      type: 'circle',
      source: 'civicsignal-clusters',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 16, 10, 30, 14, 48],
        'circle-color': 'transparent',
        'circle-stroke-width': 2,
        'circle-stroke-color': ['get', 'color'],
        'circle-stroke-opacity': 0.9,
      },
    },
    {
      id: 'civicsignal-reports-glow',
      type: 'circle',
      source: 'civicsignal-reports',
      paint: {
        'circle-radius': [
          'case',
          ['==', ['get', 'isSelected'], 1],
          24,
          ['==', ['get', 'isCritical'], 1],
          19,
          14,
        ],
        'circle-color': ['get', 'color'],
        'circle-opacity': [
          'case',
          ['==', ['get', 'isSelected'], 1],
          0.55,
          ['==', ['get', 'isCritical'], 1],
          0.4,
          0.26,
        ],
        'circle-blur': 0.3,
      },
    },
    {
      id: 'civicsignal-reports-dot',
      type: 'circle',
      source: 'civicsignal-reports',
      paint: {
        'circle-radius': ['case', ['==', ['get', 'isSelected'], 1], 11, 8.5],
        'circle-color': ['get', 'color'],
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#ffffff',
      },
    },
    {
      id: 'civicsignal-user-location-halo',
      type: 'circle',
      source: 'civicsignal-user-location',
      paint: {
        'circle-radius': 22,
        'circle-color': '#22d3ee',
        'circle-opacity': 0.28,
        'circle-blur': 0.35,
      },
    },
    {
      id: 'civicsignal-user-location-dot',
      type: 'circle',
      source: 'civicsignal-user-location',
      paint: {
        'circle-radius': 8,
        'circle-color': '#06b6d4',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#ffffff',
      },
    }
  )

  if (showTerrain3d) {
    sources['terrain-dem'] = {
      type: 'raster-dem',
      tiles: TERRARIUM_DEM_TILES,
      tileSize: 256,
      encoding: 'terrarium',
      maxzoom: 15,
      attribution: 'DEM © Mapzen / AWS Open Data',
    }
  }

  const style: StyleSpecification = {
    version: 8,
    projection: {
      type: 'globe',
    },
    sky: {
      'sky-color': '#050814',
      'horizon-color': '#38bdf8',
      'fog-color': '#1e1b4b',
      'sky-horizon-blend': 0.45,
      'horizon-fog-blend': 0.65,
      'fog-ground-blend': 0.75,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 8, 0.35, 12, 0],
    },
    sources,
    layers,
  }

  if (showTerrain3d) {
    style.terrain = {
      source: 'terrain-dem',
      exaggeration: 1.35,
    }
  }

  return style
}

export interface TerraGlobeProps {
  reports?: InfrastructureReport[]
  clusters?: IssueCluster[]
  hotspots?: GeoHotspotDTO[]
  isLoadingReports?: boolean
  onSelectReport?: (reportId: string) => void
  onSwitchTo2D?: () => void
  className?: string
}

export function TerraGlobe({
  reports = [],
  clusters = [],
  hotspots = [],
  isLoadingReports = false,
  onSelectReport,
  onSwitchTo2D,
  className,
}: TerraGlobeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const htmlMarkersRef = useRef<MapLibreMarker[]>([])
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const googleMapsApiKey = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim()

  const [streetViewTarget, setStreetViewTarget] = useState<{
    label: string
    lat: number
    lng: number
  } | null>(null)

  const [baseLayer, setBaseLayer] = useState<TerraBaseLayer>('satellite')
  const [showLabels, setShowLabels] = useState(true)
  const [showTerrain3d, setShowTerrain3d] = useState(false)
  const [showClusters, setShowClusters] = useState(true)
  const [selectedCategory, setSelectedCategory] = useState<'all' | IssueCategorySlug>('all')
  const [selectedStatus, setSelectedStatus] = useState<'all' | ReportStatus>('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [insightsOpen, setInsightsOpen] = useState(false)
  const [tileErrorCount, setTileErrorCount] = useState(0)
  const [activeReportId, setActiveReportId] = useState<string | null>(null)
  const [autoRotate, setAutoRotate] = useState(false)
  const [layersOpen, setLayersOpen] = useState(false)
  const [activePreset, setActivePreset] = useState<TerraPreset['id']>('earth')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [geoResults, setGeoResults] = useState<NominatimResult[]>([])
  const [isSearchingGeo, setIsSearchingGeo] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [tileError, setTileError] = useState<string | null>(null)
  const [webglError, setWebglError] = useState<string | null>(null)
  const [bearing, setBearing] = useState(0)
  const [zoom, setZoom] = useState(1.55)
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: 20.59,
    lng: 78.96,
  })
  const [styleTick, setStyleTick] = useState(0)
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)

  const filteredReports = useMemo(
    () =>
      reports.filter((r) => {
        if (selectedCategory !== 'all' && r.category !== selectedCategory) return false
        if (selectedStatus !== 'all' && r.status !== selectedStatus) return false
        return true
      }),
    [reports, selectedCategory, selectedStatus]
  )

  const activeReport = useMemo(
    () => filteredReports.find((r) => r.id === activeReportId) ?? null,
    [filteredReports, activeReportId]
  )

  const liveStats = useMemo(() => {
    const open = filteredReports.filter(
      (r) => r.status === 'open' || r.status === 'triaged' || r.status === 'in_progress'
    ).length
    const critical = filteredReports.filter((r) => r.assessment.level === 'critical').length
    return { total: filteredReports.length, open, critical, clusters: clusters.length }
  }, [filteredReports, clusters])

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }, [])

  const flyToPreset = useCallback(
    (preset: TerraPreset) => {
      const map = mapRef.current
      if (!map) return
      setAutoRotate(false)
      setActivePreset(preset.id)
      setSearchFocused(false)
      setSearchQuery('')
      setGeoResults([])
      if (prefersReducedMotion) {
        map.jumpTo({
          center: preset.center,
          zoom: preset.zoom,
          pitch: preset.pitch,
          bearing: preset.bearing,
        })
      } else {
        map.flyTo({
          center: preset.center,
          zoom: preset.zoom,
          pitch: preset.pitch,
          bearing: preset.bearing,
          speed: 0.9,
          curve: 1.45,
          essential: true,
        })
      }
    },
    [prefersReducedMotion]
  )

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return TERRA_PRESETS
    return TERRA_PRESETS.filter(
      (p) => p.label.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q)
    )
  }, [searchQuery])

  const flyToLocation = useCallback(
    (lng: number, lat: number, label?: string, openStreetView = false) => {
      const map = mapRef.current
      if (!map) return
      setAutoRotate(false)
      setSearchFocused(false)
      const shortLabel = label ? (label.split(',')[0] ?? label) : `${lat.toFixed(4)}, ${lng.toFixed(4)}`
      if (label) setSearchQuery(shortLabel)
      if (openStreetView && isAdmin) {
        setStreetViewTarget({ label: shortLabel, lat, lng })
      }
      const targetZoom = openStreetView && isAdmin ? 17.8 : 15.8
      if (prefersReducedMotion) {
        map.jumpTo({ center: [lng, lat], zoom: targetZoom, pitch: 62, bearing: 0 })
      } else {
        map.flyTo({
          center: [lng, lat],
          zoom: targetZoom,
          pitch: 62,
          bearing: 0,
          speed: 0.95,
          curve: 1.4,
          essential: true,
        })
      }
    },
    [prefersReducedMotion, isAdmin]
  )

  const handleSearchKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (filteredPresets.length > 0 && searchQuery.trim().length > 0) {
      const p = filteredPresets[0]
      flyToLocation(p.center[0], p.center[1], p.label, true)
      return
    }
    if (geoResults.length > 0) {
      const top = geoResults[0]
      flyToLocation(Number(top.lon), Number(top.lat), top.display_name, true)
      return
    }
    const q = searchQuery.trim()
    if (q.length < 2) return
    setIsSearchingGeo(true)
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
      const res = await fetch(url)
      if (!res.ok) return
      const data = (await res.json()) as NominatimResult[]
      if (Array.isArray(data) && data.length > 0) {
        flyToLocation(Number(data[0].lon), Number(data[0].lat), data[0].display_name, true)
      }
    } catch {
      // ignore offline error
    } finally {
      setIsSearchingGeo(false)
    }
  }

  // Debounced OpenStreetMap Nominatim place search (free, zero API key)
  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 3 || !searchFocused) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setIsSearchingGeo(true)
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=4&q=${encodeURIComponent(q)}`
        const res = await fetch(url, { signal: controller.signal })
        if (!res.ok) return
        const data = (await res.json()) as NominatimResult[]
        setGeoResults(Array.isArray(data) ? data : [])
      } catch {
        // Silent fallback to local preset list when offline or aborted
      } finally {
        setIsSearchingGeo(false)
      }
    }, 420)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [searchQuery, searchFocused])

  // Gentle auto-rotation on global globe (respects reduced motion)
  useEffect(() => {
    if (!autoRotate || prefersReducedMotion) return
    let rafId = 0
    let lastTime = performance.now()
    const tick = (now: number) => {
      const map = mapRef.current
      if (map) {
        const dt = Math.min(0.05, (now - lastTime) / 1000)
        const c = map.getCenter()
        const speedDegPerSec = map.getZoom() > 5 ? 1.5 : 6.0
        map.setCenter([c.lng + speedDegPerSec * dt, c.lat])
      }
      lastTime = now
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [autoRotate, prefersReducedMotion])

  // Initialize MapLibre native 3D globe once
  useEffect(() => {
    const container = containerRef.current
    if (!container || mapRef.current) return

    let map: MapLibreMap | null = null
    try {
      map = new MapLibreMap({
        container,
        style: buildGlobeStyle('satellite', true, false),
        center: [78.9629, 20.5937],
        zoom: 1.55,
        pitch: 0,
        bearing: 0,
        minZoom: 1,
        maxZoom: 20,
        maxPitch: 75,
        attributionControl: false,
      })
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'WebGL is unavailable in this browser. Switch to the 2D Leaflet map.'
      queueMicrotask(() => {
        setWebglError(msg)
        setIsLoading(false)
      })
      return
    }

    mapRef.current = map
    map.addControl(
      new AttributionControl({ compact: true }),
      'bottom-right'
    )

    const clearLoading = () => {
      setIsLoading(false)
    }

    map.on('style.load', () => {
      clearLoading()
      setStyleTick((t) => t + 1)
    })
    map.once('render', clearLoading)
    map.on('load', () => {
      setIsLoading(false)
      setTileError(null)
    })

    // Safety fallback so slow/blocked external tiles never trap the UI behind a spinner
    const loadTimer = window.setTimeout(clearLoading, 2000)

    map.on('dragstart', () => setAutoRotate(false))

    map.on('move', () => {
      if (!map) return
      const c = map.getCenter()
      setCoords({ lat: Number(c.lat.toFixed(5)), lng: Number(c.lng.toFixed(5)) })
      setZoom(Number(map.getZoom().toFixed(2)))
      setBearing(Math.round(map.getBearing()))
    })

    let errorCount = 0
    map.on('error', (evt: ErrorEvent) => {
      const msg = evt?.error?.message ?? ''
      if (msg.toLowerCase().includes('tile') || msg.toLowerCase().includes('fetch')) {
        errorCount += 1
        setTileErrorCount(errorCount)
        if (errorCount >= 3) {
          setTileError(
            'Some satellite or label tiles could not be loaded. Check your internet connection or switch to another layer.'
          )
        }
      }
    })

    return () => {
      window.clearTimeout(loadTimer)
      map?.remove()
      mapRef.current = null
    }
  }, [])

  // Update style cleanly when user switches base layer or labels toggle
  const isFirstStyleRender = useRef(true)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (isFirstStyleRender.current) {
      isFirstStyleRender.current = false
      return
    }
    setTileError(null)
    map.setStyle(buildGlobeStyle(baseLayer, showLabels, showTerrain3d))
  }, [baseLayer, showLabels, showTerrain3d])

  // Keep live CivicSignal DB report points synced cleanly into the style's GeoJSON source
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const geojson = {
      type: 'FeatureCollection' as const,
      features: filteredReports
        .filter((r) => Number.isFinite(r.longitude) && Number.isFinite(r.latitude))
        .map((r) => ({
          type: 'Feature' as const,
          properties: {
            id: r.id,
            trackingCode: r.trackingCode,
            title: r.title,
            color: CATEGORY_MAP[r.category]?.color ?? '#6366f1',
            isCritical: r.assessment.level === 'critical' ? 1 : 0,
            isSelected: r.id === activeReportId ? 1 : 0,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [r.longitude, r.latitude],
          },
        })),
    }

    const pushData = () => {
      const src = map.getSource('civicsignal-reports') as GeoJSONSource | undefined
      if (src) src.setData(geojson)
    }

    pushData()
    map.on('style.load', pushData)
    return () => {
      map.off('style.load', pushData)
    }
  }, [filteredReports, activeReportId, styleTick])

  const showLabelPill = zoom >= 10

  // Render crisp 2-element MapLibre HTML pin markers (outer div untouched so MapLibre
  // controls globe positioning & horizon occlusion natively; inner badge holds visuals).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    for (const m of htmlMarkersRef.current) m.remove()
    htmlMarkersRef.current = []

    for (const report of filteredReports) {
      if (!Number.isFinite(report.longitude) || !Number.isFinite(report.latitude)) continue
      const color = CATEGORY_MAP[report.category]?.color ?? '#6366f1'
      const isSelected = report.id === activeReportId
      const isCritical = report.assessment.level === 'critical'

      // Outer container MUST NOT override `position` or `transform` — MapLibre owns it!
      const outer = document.createElement('div')
      outer.style.cursor = 'pointer'
      outer.title = `${report.trackingCode}: ${report.title}`
      outer.setAttribute('aria-label', `${report.trackingCode} ${report.title}`)

      const inner = document.createElement('div')
      inner.style.display = 'flex'
      inner.style.flexDirection = 'column'
      inner.style.alignItems = 'center'
      inner.style.gap = '3px'

      if (showLabelPill || isSelected) {
        const tag = document.createElement('span')
        tag.textContent = report.trackingCode
        tag.style.cssText =
          'padding:1px 6px;border-radius:9999px;background:rgba(5,8,20,0.88);border:1px solid rgba(255,255,255,0.35);color:#f8fafc;font:600 10px/1.3 ui-monospace,SFMono-Regular,monospace;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.45);'
        inner.appendChild(tag)
      }

      const pin = document.createElement('div')
      const size = isSelected ? 18 : isCritical ? 15 : 13
      pin.style.cssText = `width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 0 0 ${isSelected ? 5 : isCritical ? 4 : 2}px ${color}66,0 4px 14px rgba(0,0,0,0.55);`
      inner.appendChild(pin)

      outer.appendChild(inner)
      outer.addEventListener('click', (ev) => {
        ev.stopPropagation()
        setAutoRotate(false)
        setActiveReportId(report.id)
        if (prefersReducedMotion) {
          map.jumpTo({
            center: [report.longitude, report.latitude],
            zoom: Math.max(map.getZoom(), 17.2),
            pitch: 62,
          })
        } else {
          map.flyTo({
            center: [report.longitude, report.latitude],
            zoom: Math.max(map.getZoom(), 17.2),
            pitch: 62,
            speed: 1.0,
            curve: 1.35,
            essential: true,
          })
        }
      })

      const marker = new MapLibreMarker({ element: outer, anchor: 'bottom' })
        .setLngLat([report.longitude, report.latitude])
        .addTo(map)
      htmlMarkersRef.current.push(marker)
    }

    return () => {
      for (const m of htmlMarkersRef.current) m.remove()
      htmlMarkersRef.current = []
    }
  }, [filteredReports, activeReportId, showLabelPill, prefersReducedMotion, styleTick])

  // Bind click & hover cursor handlers on report points whenever the style reloads
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const dotLayerId = 'civicsignal-reports-dot'

    const onClick = (ev: MapLayerMouseEvent) => {
      const feature = ev.features?.[0]
      const id = feature?.properties?.id as string | undefined
      const geom = feature?.geometry
      if (!id || !geom || geom.type !== 'Point') return
      const [lng, lat] = geom.coordinates as [number, number]
      setAutoRotate(false)
      setActiveReportId(id)
      if (prefersReducedMotion) {
        map.jumpTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 17.2), pitch: 62 })
      } else {
        map.flyTo({
          center: [lng, lat],
          zoom: Math.max(map.getZoom(), 17.2),
          pitch: 62,
          speed: 1.0,
          curve: 1.35,
          essential: true,
        })
      }
    }
    const onEnter = () => {
      map.getCanvas().style.cursor = 'pointer'
    }
    const onLeave = () => {
      map.getCanvas().style.cursor = ''
    }

    map.on('click', dotLayerId, onClick)
    map.on('mouseenter', dotLayerId, onEnter)
    map.on('mouseleave', dotLayerId, onLeave)

    return () => {
      map.off('click', dotLayerId, onClick)
      map.off('mouseenter', dotLayerId, onEnter)
      map.off('mouseleave', dotLayerId, onLeave)
    }
  }, [styleTick, prefersReducedMotion, filteredReports.length])

  // Keep P2c DB-backed cluster/hotspot overlays synced cleanly into the style's GeoJSON source
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const geojson = {
      type: 'FeatureCollection' as const,
      features: showClusters
        ? clusters.map((c) => ({
            type: 'Feature' as const,
            properties: {
              id: c.id,
              label: c.label,
              count: c.reportIds.length,
              color: CATEGORY_MAP[c.category]?.color ?? '#8b5cf6',
            },
            geometry: {
              type: 'Point' as const,
              coordinates: [c.longitude, c.latitude],
            },
          }))
        : [],
    }

    const pushData = () => {
      const src = map.getSource('civicsignal-clusters') as GeoJSONSource | undefined
      if (src) src.setData(geojson)
    }

    pushData()
    map.on('style.load', pushData)
    return () => {
      map.off('style.load', pushData)
    }
  }, [clusters, showClusters, styleTick])

  // Sync user's live GPS location dot into the style's GeoJSON source
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const geojson = {
      type: 'FeatureCollection' as const,
      features: userLocation
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'Point' as const,
                coordinates: [userLocation.lng, userLocation.lat],
              },
            },
          ]
        : [],
    }
    const pushData = () => {
      const src = map.getSource('civicsignal-user-location') as GeoJSONSource | undefined
      if (src) src.setData(geojson)
    }
    pushData()
    map.on('style.load', pushData)
    return () => {
      map.off('style.load', pushData)
    }
  }, [userLocation, styleTick])

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocateError('Geolocation is not supported in this browser.')
      return
    }
    setLocating(true)
    setLocateError(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setUserLocation({ lat, lng })
        setLocating(false)
        setAutoRotate(false)
        const map = mapRef.current
        if (map) {
          if (prefersReducedMotion) {
            map.jumpTo({ center: [lng, lat], zoom: 17.2, pitch: 60 })
          } else {
            map.flyTo({
              center: [lng, lat],
              zoom: 17.2,
              pitch: 60,
              speed: 1.1,
              curve: 1.4,
              essential: true,
            })
          }
        }
      },
      () => {
        setLocating(false)
        setLocateError('Location permission denied or unavailable.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleZoomIn = () => {
    const map = mapRef.current
    if (!map) return
    map.zoomTo(Math.min(20, map.getZoom() + 1.25), {
      duration: prefersReducedMotion ? 0 : 320,
    })
  }

  const handleZoomOut = () => {
    const map = mapRef.current
    if (!map) return
    map.zoomTo(Math.max(1, map.getZoom() - 1.15), {
      duration: prefersReducedMotion ? 0 : 320,
    })
  }

  const handleResetNorth = () => {
    const map = mapRef.current
    if (!map) return
    map.easeTo({ bearing: 0, pitch: 0, duration: prefersReducedMotion ? 0 : 450 })
  }

  const handleResetGlobe = () => {
    flyToPreset(TERRA_PRESETS[0])
  }

  return (
    <div
      className={cn(
        'relative h-[calc(100vh-8.5rem)] min-h-[540px] w-full overflow-hidden rounded-3xl border border-white/15 bg-[#030510] shadow-[0_32px_90px_-20px_rgba(0,0,0,0.85)]',
        className
      )}
    >
      {/* Subtle deep-space starfield & atmospheric backdrop behind WebGL globe */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `
            radial-gradient(1.5px 1.5px at 14% 22%, rgba(255,255,255,0.65), transparent),
            radial-gradient(1px 1px at 28% 72%, rgba(224,231,255,0.55), transparent),
            radial-gradient(1.5px 1.5px at 46% 14%, rgba(255,255,255,0.6), transparent),
            radial-gradient(1px 1px at 66% 38%, rgba(165,180,252,0.5), transparent),
            radial-gradient(1.5px 1.5px at 82% 18%, rgba(255,255,255,0.7), transparent),
            radial-gradient(1px 1px at 90% 66%, rgba(186,230,253,0.5), transparent),
            radial-gradient(1px 1px at 8% 84%, rgba(255,255,255,0.45), transparent),
            radial-gradient(ellipse 65% 65% at 50% 50%, rgba(56,189,248,0.14) 0%, rgba(79,70,229,0.08) 42%, transparent 72%)
          `,
        }}
      />

      {/* Real WebGL MapLibre Globe Canvas */}
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {/* Loading Indicator */}
      {isLoading && !webglError && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#030510]/65 backdrop-blur-sm">
          <Loader2 className="h-8 w-8 animate-spin text-cyan-300" />
          <p className="mt-3 text-xs font-medium tracking-wide text-slate-200">
            Initializing Terra 3D Earth Globe…
          </p>
        </div>
      )}

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#050814]/90 p-6">
          <div className="liquid-glass-strong max-w-md space-y-3 rounded-2xl p-6 text-center text-slate-100">
            <AlertTriangle className="mx-auto h-8 w-8 text-amber-300" />
            <h3 className="text-base font-semibold">3D Globe Unavailable</h3>
            <p className="text-xs text-slate-300">{webglError}</p>
            {onSwitchTo2D && (
              <button
                type="button"
                onClick={onSwitchTo2D}
                className="liquid-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white"
              >
                <MapIcon className="h-3.5 w-3.5" />
                Open 2D Leaflet Map
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tile Warning Banner */}
      {tileError && !webglError && (
        <div className="absolute top-20 left-1/2 z-20 flex max-w-md -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-300/35 bg-[#0f172a]/80 px-4 py-2 text-xs text-amber-200 backdrop-blur-xl">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{tileError}</span>
          <button
            type="button"
            onClick={() => setTileError(null)}
            className="cursor-pointer rounded-full p-0.5 hover:bg-white/10"
            aria-label="Dismiss warning"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Top-Left: Floating Liquid-Glass Location Search */}
      <div className="absolute top-4 left-4 z-20 w-[calc(100%-6.5rem)] max-w-xs sm:w-72">
        <div className="flex items-center gap-2 rounded-2xl border border-white/20 bg-[#0b1124]/65 px-3 py-2 text-slate-100 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-2xl">
          <Search className="h-4 w-4 shrink-0 text-cyan-300" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={
              isAdmin
                ? 'Search location → opens Street View…'
                : 'Search region (Earth, India, Hassan…)'
            }
            aria-label="Search globe preset location"
            className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-white"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {searchFocused && (
          <div className="mt-2 overflow-hidden rounded-2xl border border-white/18 bg-[#0b1124]/82 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.55)] backdrop-blur-2xl">
            {filteredPresets.length === 0 && geoResults.length === 0 && !isSearchingGeo ? (
              <p className="px-3 py-2 text-xs text-slate-400">No matching locations.</p>
            ) : (
              <>
                {filteredPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onMouseDown={() => {
                      if (isAdmin && preset.id !== 'earth' && preset.id !== 'asia') {
                        flyToLocation(preset.center[0], preset.center[1], preset.label, true)
                      } else {
                        flyToPreset(preset)
                      }
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors',
                      activePreset === preset.id
                        ? 'bg-indigo-500/30 text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    )}
                  >
                    <span className="font-medium">{preset.label}</span>
                    <span className="text-[11px] text-slate-400">{preset.subtitle}</span>
                  </button>
                ))}
                {isSearchingGeo && (
                  <p className="px-3 py-1.5 text-[10px] text-cyan-300">Searching places…</p>
                )}
                {geoResults.length > 0 && (
                  <div className="mt-1 border-t border-white/10 pt-1">
                    <p className="px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Places (OpenStreetMap)
                    </p>
                    {geoResults.map((place) => (
                      <button
                        key={place.place_id}
                        type="button"
                        onMouseDown={() =>
                          flyToLocation(
                            Number(place.lon),
                            Number(place.lat),
                            place.display_name,
                            true
                          )
                        }
                        className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-[11px] text-slate-200 transition-colors hover:bg-white/10"
                      >
                        <span className="truncate">{place.display_name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Top-Right: Floating Liquid-Glass AI Insights, Filters, Layer Selector & 2D Fallback */}
      <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setInsightsOpen((v) => !v)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-medium shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-colors',
              insightsOpen
                ? 'border-cyan-300/50 bg-cyan-500/30 text-white'
                : 'border-white/20 bg-[#0b1124]/65 text-slate-100 hover:bg-white/15'
            )}
            aria-expanded={insightsOpen}
          >
            <BrainCircuit className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden sm:inline">AI Insights</span>
          </button>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-medium shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-colors',
              filtersOpen || selectedCategory !== 'all' || selectedStatus !== 'all'
                ? 'border-violet-300/45 bg-violet-500/35 text-white'
                : 'border-white/20 bg-[#0b1124]/65 text-slate-100 hover:bg-white/15'
            )}
            aria-expanded={filtersOpen}
          >
            <Filter className="h-3.5 w-3.5 text-violet-300" />
            <span className="hidden sm:inline">Filters</span>
          </button>
          {onSwitchTo2D && (
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="hidden cursor-pointer items-center gap-1.5 rounded-2xl border border-white/20 bg-[#0b1124]/65 px-3 py-2 text-xs font-medium text-slate-100 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-colors hover:bg-white/15 sm:inline-flex"
            >
              <MapIcon className="h-3.5 w-3.5 text-indigo-300" />
              2D Map
            </button>
          )}
          <button
            type="button"
            onClick={() => setLayersOpen((v) => !v)}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-medium shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-colors',
              layersOpen
                ? 'border-cyan-300/45 bg-indigo-500/35 text-white'
                : 'border-white/20 bg-[#0b1124]/65 text-slate-100 hover:bg-white/15'
            )}
            aria-expanded={layersOpen}
          >
            <Layers className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden sm:inline">Layers</span>
          </button>
        </div>

        {insightsOpen && (
          <div className="w-72 space-y-3 rounded-2xl border border-cyan-300/25 bg-[#0b1124]/86 p-3.5 text-xs text-slate-200 shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-2xl">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                <BrainCircuit className="h-3.5 w-3.5" />
                Stage 7 · Explainable AI Insights
              </p>
              <button
                type="button"
                onClick={() => setInsightsOpen(false)}
                className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close AI insights"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {activeReport ? (
              <div className="space-y-2.5">
                <div>
                  <p className="font-mono text-[10px] text-cyan-300">{activeReport.trackingCode}</p>
                  <p className="text-xs font-semibold text-white">{activeReport.title}</p>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                  <span className="text-[11px] text-slate-300">Priority Score</span>
                  <PriorityBadge
                    level={activeReport.assessment.level}
                    score={activeReport.assessment.score}
                  />
                </div>
                <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {activeReport.assessment.factors.map((f) => (
                    <div
                      key={f.label}
                      className="rounded-lg border border-white/8 bg-white/5 px-2.5 py-1.5"
                    >
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-100">
                        <span>{f.label}</span>
                        <span className="text-cyan-300">
                          {f.score}/{f.maxScore}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-400">{f.explanation}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-slate-400">
                  Similar candidates: {activeReport.assessment.duplicateCandidateIds.length} (human
                  review required — never auto-merged).
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-300">
                  Select a report pin to inspect its factor-by-factor explainable priority score.
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="rounded-lg border border-white/10 bg-white/5 p-2">
                    <span className="block text-slate-400">Observed Reports</span>
                    <span className="text-sm font-semibold text-white">{liveStats.total}</span>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/5 p-2">
                    <span className="block text-slate-400">Active Hotspots</span>
                    <span className="text-sm font-semibold text-violet-300">
                      {hotspots.length}
                    </span>
                  </div>
                </div>
                {hotspots[0] && (
                  <div className="rounded-xl border border-violet-300/20 bg-violet-500/10 p-2.5 text-[10px]">
                    <p className="font-semibold text-violet-200">{hotspots[0].label}</p>
                    <p className="mt-0.5 text-slate-300">{hotspots[0].explanation}</p>
                  </div>
                )}
              </div>
            )}

            <p className="rounded-lg border border-amber-300/20 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
              Observed database signals &amp; transparent scoring only. Not a verified defect or
              ML forecast — human review required.
            </p>
          </div>
        )}

        {filtersOpen && (
          <div className="w-64 space-y-3 rounded-2xl border border-white/18 bg-[#0b1124]/82 p-3.5 text-xs text-slate-200 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
            <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Category Filter
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={cn(
                  'cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium',
                  selectedCategory === 'all'
                    ? 'border-cyan-300/50 bg-indigo-500/35 text-white'
                    : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
                )}
              >
                All ({reports.length})
              </button>
              {ISSUE_CATEGORIES.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[11px]',
                    selectedCategory === cat.slug
                      ? 'border-cyan-300/50 bg-indigo-500/30 text-white'
                      : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10'
                  )}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat.color }} />
                  {cat.shortName}
                </button>
              ))}
            </div>

            <div className="border-t border-white/12 pt-2.5">
              <label className="mb-1.5 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Status
              </label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value as 'all' | ReportStatus)}
                className="h-8 w-full rounded-xl border border-white/15 bg-slate-900/75 px-2.5 text-xs text-slate-100 focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="triaged">Triaged</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          </div>
        )}

        {layersOpen && (
          <div className="w-64 space-y-3 rounded-2xl border border-white/18 bg-[#0b1124]/82 p-3.5 text-xs text-slate-200 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
            <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Base Imagery
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {(Object.keys(LAYER_SOURCES) as TerraBaseLayer[]).map((key) => {
                const src = LAYER_SOURCES[key]
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setBaseLayer(key)}
                    className={cn(
                      'flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors',
                      baseLayer === key
                        ? 'border-cyan-300/45 bg-indigo-500/28 text-white'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    )}
                  >
                    <span className="font-medium">{src.name}</span>
                    <span className="text-[10px] text-slate-400">{src.desc}</span>
                  </button>
                )
              })}
            </div>

            <div className="space-y-2 border-t border-white/12 pt-2.5">
              <label className="flex cursor-pointer items-center justify-between">
                <span>Clusters &amp; Hotspots (P2c)</span>
                <input
                  type="checkbox"
                  checked={showClusters}
                  onChange={(e) => setShowClusters(e.target.checked)}
                  className="h-4 w-4 accent-violet-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Boundaries &amp; Labels</span>
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="h-4 w-4 accent-cyan-400"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Mountain className="h-3.5 w-3.5 text-cyan-300" />
                  3D Terrain Relief (DEM)
                </span>
                <input
                  type="checkbox"
                  checked={showTerrain3d}
                  onChange={(e) => setShowTerrain3d(e.target.checked)}
                  className="h-4 w-4 accent-cyan-400"
                />
              </label>
              <p className="mt-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] text-slate-400">
                Real elevation via AWS Open Data Terrarium DEM. 3D extruded buildings require a vector tile source (not simulated).
              </p>

              {/* Stage 6: Satellite Imagery Freshness & Data Quality */}
              <div className="mt-2 space-y-1 rounded-lg border border-cyan-300/20 bg-cyan-500/8 px-2.5 py-2 text-[10px]">
                <p className="font-semibold tracking-wider text-cyan-200 uppercase">
                  Stage 6 · Data Quality
                </p>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Tile Stream</span>
                  <span className={tileErrorCount >= 3 ? 'text-amber-300' : 'text-emerald-300'}>
                    {tileErrorCount >= 3 ? `Degraded (${tileErrorCount} err)` : 'Healthy'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>DEM Terrain</span>
                  <span className={showTerrain3d ? 'text-cyan-300' : 'text-slate-400'}>
                    {showTerrain3d ? 'Active (Terrarium)' : 'Off'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>3D Buildings</span>
                  <span className="text-slate-400">Unavailable (no vector heights)</span>
                </div>
                <p className="pt-1 text-[9.5px] leading-snug text-slate-400">
                  {LAYER_SOURCES[baseLayer].desc} is a composite mosaic — capture date varies by
                  region (not real-time live video).
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Glass Report Preview Panel (when a marker is clicked) */}
      {activeReport && (
        <div className="absolute top-20 left-4 z-20 w-[calc(100%-2rem)] max-w-xs space-y-2.5 rounded-2xl border border-white/22 bg-[#0b1124]/82 p-4 text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-[11px] font-semibold text-cyan-300">
              {activeReport.trackingCode}
            </span>
            <button
              type="button"
              onClick={() => setActiveReportId(null)}
              className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Close report preview"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <h4 className="text-sm font-semibold text-white">{activeReport.title}</h4>
          <p className="text-[11px] text-slate-300">{activeReport.ward}</p>
          <div className="flex flex-wrap gap-1.5">
            <CategoryBadge category={activeReport.category} />
            <StatusBadge status={activeReport.status} />
            <PriorityBadge level={activeReport.assessment.level} score={activeReport.assessment.score} />
          </div>
          {onSelectReport && (
            <button
              type="button"
              onClick={() => onSelectReport(activeReport.id)}
              className="liquid-btn-primary inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white"
            >
              Open Full Details
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
          <a
            href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${activeReport.latitude},${activeReport.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/18 bg-white/8 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors hover:bg-white/15"
          >
            <Navigation className="h-3.5 w-3.5" />
            Open Street View at Pin
          </a>
        </div>
      )}

      {/* Bottom-Left: Live Stats, Navigation Presets & Telemetry */}
      <div className="absolute bottom-4 left-4 z-20 flex max-w-[calc(100%-6.5rem)] flex-col gap-2">
        <div className="hidden flex-wrap items-center gap-2 self-start rounded-xl border border-white/15 bg-[#0b1124]/65 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur-xl sm:flex">
          <span className="font-semibold text-white">
            {isLoadingReports ? 'Loading…' : `${liveStats.total} reports`}
          </span>
          <span className="text-slate-500">·</span>
          <span className="text-amber-300">{liveStats.open} open</span>
          <span className="text-slate-500">·</span>
          <span className="text-rose-300">{liveStats.critical} critical</span>
          <span className="text-slate-500">·</span>
          <span className="text-violet-300">{liveStats.clusters} clusters</span>
          {filteredReports.length > 0 && (
            <>
              <span className="text-slate-500">·</span>
              <button
                type="button"
                onClick={() => {
                  const map = mapRef.current
                  const valid = filteredReports.filter(
                    (r) => Number.isFinite(r.longitude) && Number.isFinite(r.latitude)
                  )
                  if (!map || valid.length === 0) return
                  setAutoRotate(false)
                  if (valid.length === 1) {
                    flyToLocation(valid[0].longitude, valid[0].latitude, valid[0].ward)
                    setActiveReportId(valid[0].id)
                    return
                  }
                  const lngs = valid.map((r) => r.longitude)
                  const lats = valid.map((r) => r.latitude)
                  map.fitBounds(
                    [
                      [Math.min(...lngs), Math.min(...lats)],
                      [Math.max(...lngs), Math.max(...lats)],
                    ],
                    {
                      padding: { top: 96, bottom: 130, left: 90, right: 110 },
                      maxZoom: 13.5,
                      duration: prefersReducedMotion ? 0 : 1200,
                    }
                  )
                  setActiveReportId(null)
                }}
                className="cursor-pointer rounded-md bg-cyan-400/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/35"
              >
                Show Marked Pins →
              </button>
            </>
          )}
          {hotspots.length > 0 && showClusters && (
            <>
              <span className="text-slate-500">·</span>
              <span className="text-[10px] text-slate-400">
                Observed DB density (requires human review)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/18 bg-[#0b1124]/65 p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.5)] backdrop-blur-2xl">
          <Sparkles className="ml-1.5 hidden h-3.5 w-3.5 shrink-0 text-violet-300 sm:block" />
          {TERRA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => flyToPreset(preset)}
              className={cn(
                'shrink-0 cursor-pointer rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-all',
                activePreset === preset.id
                  ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                  : 'text-slate-200 hover:bg-white/12'
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="hidden items-center gap-3 self-start rounded-xl border border-white/12 bg-[#0b1124]/55 px-3 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-xl sm:flex">
          <span className="inline-flex items-center gap-1 text-cyan-300">
            <Globe2 className="h-3 w-3" />
            Terra 3D · Stages 3–7
          </span>
          <span>
            {coords.lat.toFixed(5)}°, {coords.lng.toFixed(5)}°
          </span>
          <span>Z {zoom}</span>
          <span>{bearing}°</span>
        </div>
      </div>

      {/* Admin Search Street View Floating Liquid-Glass Panel */}
      {isAdmin && streetViewTarget && (
        <div className="absolute right-4 bottom-24 z-30 w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-2xl border border-cyan-300/35 bg-[#0b1124]/88 shadow-[0_28px_70px_rgba(0,0,0,0.75)] backdrop-blur-2xl sm:right-16">
          <div className="flex items-center justify-between gap-2 border-b border-white/12 px-4 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                <Navigation className="h-3 w-3" />
                Admin Street View Preview
              </p>
              <p className="truncate text-xs font-semibold text-white">{streetViewTarget.label}</p>
            </div>
            <button
              type="button"
              onClick={() => setStreetViewTarget(null)}
              aria-label="Close Street View preview"
              className="cursor-pointer rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative h-52 w-full bg-slate-950">
            <iframe
              title={`Street View preview for ${streetViewTarget.label}`}
              src={
                googleMapsApiKey
                  ? `https://www.google.com/maps/embed/v1/streetview?key=${encodeURIComponent(googleMapsApiKey)}&location=${streetViewTarget.lat},${streetViewTarget.lng}&heading=0&pitch=0&fov=80`
                  : `https://maps.google.com/maps?q=${streetViewTarget.lat},${streetViewTarget.lng}&z=18&t=k&output=embed`
              }
              className="h-full w-full border-0"
              loading="lazy"
              allowFullScreen
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>

          <div className="space-y-2 p-3">
            {!googleMapsApiKey && (
              <p className="text-[10px] leading-snug text-slate-400">
                Showing satellite close-up embed (no paid API key set). Set{' '}
                <code className="text-cyan-300">VITE_GOOGLE_MAPS_API_KEY</code> for embedded 360°
                panorama, or open live Street View below.
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-slate-400">
                {streetViewTarget.lat.toFixed(4)}°, {streetViewTarget.lng.toFixed(4)}°
              </span>
              <a
                href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${streetViewTarget.lat},${streetViewTarget.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                <ExternalLink className="h-3 w-3" />
                Open 360° Street View
              </a>
            </div>
          </div>
        </div>
      )}

      {/* GPS Status Toast */}
      {locateError && (
        <div className="absolute top-20 left-1/2 z-20 flex max-w-sm -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-300/35 bg-[#0f172a]/85 px-4 py-2 text-xs text-amber-200 backdrop-blur-xl">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{locateError}</span>
          <button
            type="button"
            onClick={() => setLocateError(null)}
            className="cursor-pointer rounded-full p-0.5 hover:bg-white/10"
            aria-label="Dismiss location error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Bottom-Right: GPS Locate, Auto-Rotate, Compass, Zoom & Reset Globe (cleared above floating AI Agent button) */}
      <div className="absolute right-4 bottom-24 z-20 flex flex-col gap-1.5">
        <a
          href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${userLocation?.lat ?? coords.lat},${userLocation?.lng ?? coords.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Open Google Street View at this location"
          aria-label="Open Google Street View"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-[#0b1124]/70 text-cyan-300 shadow-lg backdrop-blur-2xl transition-colors hover:bg-white/15"
        >
          <Navigation className="h-4 w-4" />
        </a>
        <button
          type="button"
          onClick={handleLocateMe}
          title="Locate my GPS position"
          aria-label="Locate my GPS position"
          className={cn(
            'flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border shadow-lg backdrop-blur-2xl transition-colors',
            userLocation
              ? 'border-cyan-300/60 bg-cyan-500/30 text-cyan-200'
              : 'border-white/20 bg-[#0b1124]/70 text-slate-100 hover:bg-white/15'
          )}
        >
          {locating ? (
            <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
          ) : (
            <LocateFixed className="h-4 w-4 text-cyan-300" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          title={autoRotate ? 'Pause Earth rotation' : 'Auto-rotate Earth'}
          aria-label={autoRotate ? 'Pause Earth rotation' : 'Auto-rotate Earth'}
          className={cn(
            'flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border shadow-lg backdrop-blur-2xl transition-colors',
            autoRotate
              ? 'border-cyan-300/50 bg-indigo-500/40 text-cyan-200'
              : 'border-white/20 bg-[#0b1124]/70 text-slate-100 hover:bg-white/15'
          )}
        >
          {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleResetNorth}
          title="Reset north & tilt"
          aria-label="Reset north and tilt"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-[#0b1124]/70 text-slate-100 shadow-lg backdrop-blur-2xl transition-colors hover:bg-white/15"
        >
          <Compass
            className="h-4 w-4 text-cyan-300 transition-transform"
            style={{ transform: `rotate(${-bearing}deg)` }}
          />
        </button>
        <button
          type="button"
          onClick={handleZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-[#0b1124]/70 text-slate-100 shadow-lg backdrop-blur-2xl transition-colors hover:bg-white/15"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-[#0b1124]/70 text-slate-100 shadow-lg backdrop-blur-2xl transition-colors hover:bg-white/15"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleResetGlobe}
          title="Reset to Earth globe view"
          aria-label="Reset globe view"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-[#0b1124]/70 text-slate-100 shadow-lg backdrop-blur-2xl transition-colors hover:bg-white/15"
        >
          <RotateCcw className="h-3.5 w-3.5 text-indigo-300" />
        </button>
      </div>
    </div>
  )
}
export default TerraGlobe
