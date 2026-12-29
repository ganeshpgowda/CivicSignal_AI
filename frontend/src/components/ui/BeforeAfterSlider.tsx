import { MoveHorizontal } from 'lucide-react'
import { useState } from 'react'

interface BeforeAfterSliderProps {
  beforeUrl: string
  afterUrl: string
  beforeLabel?: string
  afterLabel?: string
}

/**
 * Interactive draggable before/after photo comparison slider for
 * human verification of completed infrastructure repairs.
 */
export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = 'Before (Reported)',
  afterLabel = 'After (Resolution)',
}: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(50)

  return (
    <div className="space-y-2">
      <div className="relative h-60 w-full overflow-hidden rounded-2xl border border-white/80 bg-slate-100 select-none">
        {/* After (full base) */}
        <img
          src={afterUrl}
          alt={afterLabel}
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />

        {/* Before (clipped overlay) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeUrl}
            alt={beforeLabel}
            className="h-full w-full object-cover"
            draggable={false}
          />
        </div>

        {/* Labels */}
        <span className="liquid-glass-strong pointer-events-none absolute top-3 left-3 rounded-full px-2.5 py-1 text-[10px] font-semibold text-slate-800">
          {beforeLabel}
        </span>
        <span className="liquid-glass-strong pointer-events-none absolute top-3 right-3 rounded-full px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
          {afterLabel}
        </span>

        {/* Divider handle */}
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(15,23,42,0.5)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white bg-indigo-600 text-white shadow-lg">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>

        {/* Range control */}
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="Compare before and after images"
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <p className="text-center text-[11px] text-slate-500">
        Drag slider horizontally to compare reported damage vs. uploaded repair evidence.
      </p>
    </div>
  )
}
