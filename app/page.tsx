'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import dynamic from 'next/dynamic'
import type { LiveVehicle, TrackingSource, VehicleRoute } from './RouteMap'

const RouteMap = dynamic(() => import('./RouteMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[440px] w-full items-center justify-center rounded-xl border border-slate-800 bg-slate-900/40 text-xs text-slate-400">
      Loading nationwide geospatial canvas...
    </div>
  ),
})

type EvalSummary = {
  total_distance_km: number
  total_duration_min: number
  capacity_violation: number
  tw_violation_min: number
  feasible: boolean
  objective_energy: number
  routes: VehicleRoute[]
}

type DriverManifest = {
  vehicle_id: string
  whatsapp_text: string
  google_maps_url: string
  stops_otp: { stop_index: number; customer: string; otp: string }[]
}

type DispatchOptimizationResponse = {
  baseline: EvalSummary
  optimized: EvalSummary
  savings: {
    distance_saved_km: number
    percent_improvement: number
  }
  parsed_nodes_count: number
  fleet_size: number
  driver_manifests: DriverManifest[]
}

type RegionalPreset = {
  id: 'south_west' | 'north_central' | 'south_south' | 'south_east' | 'north_west' | 'north_east'
  label: string
  depot_landmark: string
  vehicle_capacity: number
  num_vehicles: number
  orders_text: string
}

const TRACKING_SOURCE_LABELS: Record<TrackingSource, string> = {
  hardware_gps: '🛰️ Hardwired GPS',
  otp_verified: '🔐 Customer OTP',
  call_checkin: '📞 Call Check-In',
  dead_reckoning: '🧭 Dead-Reckoning Estimate',
}

const TRACKING_SOURCE_STYLES: Record<TrackingSource, string> = {
  hardware_gps: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  otp_verified: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  call_checkin: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  dead_reckoning: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
}

async function requestDispatchOptimization(
  apiUrl: string,
  preset: RegionalPreset,
  iterations: number,
  startTime: string,
  trafficFactor: number,
): Promise<DispatchOptimizationResponse> {
  const res = await fetch(`${apiUrl}/optimize-dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orders_text: preset.orders_text,
      depot_landmark: preset.depot_landmark,
      vehicle_capacity: preset.vehicle_capacity,
      num_vehicles: preset.num_vehicles,
      iterations,
      start_time: startTime,
      traffic_factor: trafficFactor,
    }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.detail || 'Dispatch optimization failed.')
  return data
}

async function requestLiveTelemetry(apiUrl: string): Promise<LiveVehicle[]> {
  const res = await fetch(`${apiUrl}/telemetry/live`)
  const data: { vehicles: LiveVehicle[] } = await res.json()
  if (!res.ok) throw new Error('Could not refresh live fleet telemetry.')
  return data.vehicles
}

export default function NaijaRouteDispatchPage() {
  const [depotLandmark, setDepotLandmark] = useState('Ikeja')
  const [ordersText, setOrdersText] = useState('')
  const [vehicleCapacity, setVehicleCapacity] = useState(100)
  const [numVehicles, setNumVehicles] = useState(3)
  const [iterations, setIterations] = useState(2500)
  const [startTime, setStartTime] = useState('07:30')
  const [trafficFactor, setTrafficFactor] = useState(1.35)
  const [regionalPresets, setRegionalPresets] = useState<RegionalPreset[]>([])
  const [selectedRegion, setSelectedRegion] = useState<RegionalPreset['id']>('south_west')

  const [viewMode, setViewMode] = useState<'optimized' | 'baseline'>('optimized')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copiedVehicle, setCopiedVehicle] = useState<string | null>(null)
  const [result, setResult] = useState<DispatchOptimizationResponse | null>(null)
  const [liveVehicles, setLiveVehicles] = useState<LiveVehicle[]>([])
  const [telemetryError, setTelemetryError] = useState<string | null>(null)
  const [telemetryActionLoading, setTelemetryActionLoading] = useState(false)

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

  useEffect(() => {
    let cancelled = false
    async function loadDefaultRegion() {
      try {
        const res = await fetch(`${apiUrl}/preset/regions`)
        if (!res.ok) throw new Error('Could not load regional dispatch presets.')
        const data: RegionalPreset[] = await res.json()
        const defaultPreset = data.find((preset) => preset.id === 'south_west')
        if (!defaultPreset) throw new Error('The South-West dispatch preset is unavailable.')
        if (cancelled) return
        setRegionalPresets(data)
        setSelectedRegion(defaultPreset.id)
        setDepotLandmark(defaultPreset.depot_landmark)
        setOrdersText(defaultPreset.orders_text)
        setVehicleCapacity(defaultPreset.vehicle_capacity)
        setNumVehicles(defaultPreset.num_vehicles)
        setLoading(true)
        const optimized = await requestDispatchOptimization(
          apiUrl,
          defaultPreset,
          2500,
          '07:30',
          1.35,
        )
        if (cancelled) return
        setResult(optimized)
        setViewMode('optimized')
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load the default dispatch region.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadDefaultRegion()
    return () => {
      cancelled = true
    }
  }, [apiUrl])

  useEffect(() => {
    let cancelled = false
    async function refreshLiveVehicles() {
      try {
        const vehicles = await requestLiveTelemetry(apiUrl)
        if (!cancelled) {
          setLiveVehicles(vehicles)
          setTelemetryError(null)
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setTelemetryError(err instanceof Error ? err.message : 'Live fleet telemetry is unavailable.')
        }
      }
    }

    void refreshLiveVehicles()
    const intervalId = window.setInterval(refreshLiveVehicles, 15000)
    return () => {
      cancelled = true
      window.clearInterval(intervalId)
    }
  }, [apiUrl, result])

  function applyPreset(preset: RegionalPreset) {
    setSelectedRegion(preset.id)
    setDepotLandmark(preset.depot_landmark)
    setOrdersText(preset.orders_text)
    setVehicleCapacity(preset.vehicle_capacity)
    setNumVehicles(preset.num_vehicles)
    setResult(null)
    setError(null)
  }

  function handleCsvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result
      if (typeof content === 'string') setOrdersText(content)
    }
    reader.readAsText(file)
  }

  async function runDispatchOptimization(preset?: RegionalPreset) {
    const dispatchPreset = preset ?? {
      id: selectedRegion,
      label: 'Current Dispatch',
      depot_landmark: depotLandmark,
      vehicle_capacity: vehicleCapacity,
      num_vehicles: numVehicles,
      orders_text: ordersText,
    }
    if (!dispatchPreset.orders_text.trim()) return
    setLoading(true)
    setError(null)

    try {
      const data = await requestDispatchOptimization(
        apiUrl,
        dispatchPreset,
        iterations,
        startTime,
        trafficFactor,
      )
      setResult(data)
      setViewMode('optimized')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Solver error.')
    } finally {
      setLoading(false)
    }
  }

  function handleRegionChange(e: ChangeEvent<HTMLSelectElement>) {
    const preset = regionalPresets.find((item) => item.id === e.target.value)
    if (!preset) return
    applyPreset(preset)
    void runDispatchOptimization(preset)
  }

  async function simulateTelemetry(mode: TrackingSource) {
    setTelemetryActionLoading(true)
    setTelemetryError(null)
    try {
      const res = await fetch(`${apiUrl}/telemetry/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      const data: { vehicles: LiveVehicle[]; detail?: string } = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Telemetry simulation failed.')
      setLiveVehicles(data.vehicles)
    } catch (err: unknown) {
      setTelemetryError(err instanceof Error ? err.message : 'Telemetry simulation failed.')
    } finally {
      setTelemetryActionLoading(false)
    }
  }

  async function logStopCheckIn(vehicle: LiveVehicle) {
    if (vehicle.next_stop_index === null || !vehicle.next_stop) {
      setTelemetryError(`No unconfirmed stop is available for ${vehicle.vehicle_id}.`)
      return
    }
    const enteredOtp = window.prompt(
      `Enter the 4-digit customer OTP for ${vehicle.next_stop.customer}. Leave blank for dispatcher call check-in.`,
    )
    if (enteredOtp === null) return

    const otpCode = enteredOtp.trim()
    const source = otpCode ? 'otp_verified' : 'call_checkin'
    setTelemetryActionLoading(true)
    setTelemetryError(null)
    try {
      const res = await fetch(`${apiUrl}/telemetry/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicle_id: vehicle.vehicle_id,
          stop_index: vehicle.next_stop_index,
          otp_code: otpCode,
          lat: vehicle.next_stop.lat,
          lng: vehicle.next_stop.lng,
          source,
        }),
      })
      const data: { detail?: string } = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Stop check-in was not accepted.')
      setLiveVehicles(await requestLiveTelemetry(apiUrl))
    } catch (err: unknown) {
      setTelemetryError(err instanceof Error ? err.message : 'Stop check-in was not accepted.')
    } finally {
      setTelemetryActionLoading(false)
    }
  }

  function copyManifest(manifest: DriverManifest) {
    navigator.clipboard.writeText(manifest.whatsapp_text)
    setCopiedVehicle(manifest.vehicle_id)
    setTimeout(() => setCopiedVehicle(null), 2000)
  }

  const activeEval = result ? result[viewMode] : null

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-[1000] border-b border-slate-800 bg-slate-950/95 px-6 py-4 shadow-xl shadow-black/20 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-sm font-black text-white shadow-lg shadow-indigo-500/20">
              NR
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight">
                NaijaRoute <span className="text-indigo-400">— Nigeria Fleet Control Tower</span>
              </h1>
              <p className="mt-1 text-[11px] text-slate-400">
                140+ Nigerian Cities &amp; Hubs • Multi-Vehicle CVRPTW Solver • WhatsApp Voice-Nav Manifests
              </p>
            </div>
          </div>
          <button
            onClick={() => runDispatchOptimization()}
            disabled={loading || !ordersText.trim()}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-indigo-600/40"
          >
            {loading ? 'Geocoding & Optimizing...' : '⚡ Optimize Fleet Dispatch'}
          </button>

          <nav aria-label="6-zone regional corridor selector" className="flex w-full items-center gap-3">
            <label htmlFor="regional-corridor" className="shrink-0 text-[11px] font-medium text-slate-400">
              6-Zone Corridor
            </label>
            <select
              id="regional-corridor"
              value={selectedRegion}
              onChange={handleRegionChange}
              disabled={loading || regionalPresets.length === 0}
              className="min-w-0 max-w-full cursor-pointer rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-[11px] font-medium text-slate-200 focus:border-indigo-500 focus:outline-none disabled:cursor-wait disabled:opacity-60"
            >
              {regionalPresets.length === 0 && <option value="south_west">Loading regional zones...</option>}
              {regionalPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-12">
        <aside className="space-y-5 lg:col-span-5">
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">Daily Delivery Orders</h2>
              <label className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-indigo-300 transition hover:bg-slate-700">
                📄 Upload CSV
                <input type="file" accept=".csv,.txt" onChange={handleCsvUpload} className="hidden" />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Starting Depot Landmark</label>
                <input
                  type="text"
                  value={depotLandmark}
                  onChange={(e) => setDepotLandmark(e.target.value)}
                  placeholder="e.g., Ikeja, Garki, Kano"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Fleet Size (Vehicles)</label>
                                <input
                  type="number"
                  min={1}
                  max={10}
                  value={numVehicles}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(10, Number(e.target.value) || 1))
                    setNumVehicles(val)
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                />

              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Dispatch Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Regional Traffic Condition</label>
                <select
                  value={trafficFactor}
                  onChange={(e) => setTrafficFactor(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  <option value={0.9}>Early Morning / Free Flow (0.9x)</option>
                  <option value={1.0}>Normal Midday Flow (1.0x)</option>
                  <option value={1.45}>Rush Hour / Hold-up (1.45x)</option>
                  <option value={1.85}>Heavy Gridlock / Rain (1.85x)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                <span>Format: Customer | Phone | Nigerian Landmark | Weight (kg) | Window</span>
              </div>
              <textarea
                rows={10}
                value={ordersText}
                onChange={(e) => setOrdersText(e.target.value)}
                placeholder="Customer | 0803-441-2210 | Computer Village Ikeja | 20 | Morning"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1 text-xs">
              <div>
                <div className="mb-1 flex justify-between text-slate-400">
                  <span>Max Load / Vehicle</span>
                  <span className="font-semibold text-slate-200">{vehicleCapacity} kg</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={1000}
                  step={10}
                  value={vehicleCapacity}
                  onChange={(e) => setVehicleCapacity(Number(e.target.value))}
                  className="w-full cursor-pointer accent-indigo-500"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-slate-400">
                  <span>Solver Iterations</span>
                  <span className="font-semibold text-slate-200">{iterations}</span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={5000}
                  step={500}
                  value={iterations}
                  onChange={(e) => setIterations(Number(e.target.value))}
                  className="w-full cursor-pointer accent-indigo-500"
                />
              </div>
            </div>
          </div>
        </aside>

        <section className="space-y-6 lg:col-span-7">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {result && activeEval && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <span className="text-[11px] text-slate-400">
                  {viewMode === 'optimized' ? 'Optimized Distance' : 'Unoptimized Baseline'}
                </span>
                <p className="mt-1 text-xl font-bold text-slate-100">{activeEval.total_distance_km} km</p>
                <span className={`text-[11px] ${viewMode === 'optimized' ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {viewMode === 'optimized'
                    ? `Saved ${result.savings.distance_saved_km} km (${result.savings.percent_improvement}%)`
                    : `+${result.savings.distance_saved_km} km excess vs. optimized`}
                </span>
                {viewMode === 'optimized' ? (
                  <p className="mt-2 text-[11px] text-emerald-300">
                    Est. fuel saved: ₦
                    {Math.round((result.savings.distance_saved_km / 6.5) * 1050).toLocaleString()} (
                    {(result.savings.distance_saved_km / 6.5).toFixed(2)} L)
                  </p>
                ) : (
                  <p className="mt-2 text-[11px] text-amber-300">
                    Extra fuel burn: +₦
                    {Math.round((result.savings.distance_saved_km / 6.5) * 1050).toLocaleString()} (+
                    {(result.savings.distance_saved_km / 6.5).toFixed(2)} L)
                  </p>
                )}
                <p className="mt-1 text-[10px] text-slate-500">₦1,050/L at 6.5 km/L fleet average</p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <span className="text-[11px] text-slate-400">Constraint Status</span>
                <p className={`mt-1 text-xl font-bold ${activeEval.feasible ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {activeEval.feasible ? '100% Feasible' : 'Soft Penalty'}
                </p>
                <span className="text-[11px] text-slate-500">
                  {result.parsed_nodes_count - 1} Deliveries Mapped
                </span>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <span className="text-[11px] text-slate-400">Active Fleet</span>
                <p className="mt-1 text-xl font-bold text-indigo-400">
                  {activeEval.routes.length} / {result.fleet_size}
                </p>
                <span className="text-[11px] text-slate-500">
                  Est. Time: {Math.round(activeEval.total_duration_min)} mins
                </span>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">Nationwide Fleet Route Topology</h2>
              {result && (
                <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
                  <button
                    onClick={() => setViewMode('optimized')}
                    className={`cursor-pointer rounded-md px-3 py-1 font-medium transition ${
                      viewMode === 'optimized' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Optimized ({result.optimized.total_distance_km} km)
                  </button>
                  <button
                    onClick={() => setViewMode('baseline')}
                    className={`cursor-pointer rounded-md px-3 py-1 font-medium transition ${
                      viewMode === 'baseline' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Unoptimized ({result.baseline.total_distance_km} km)
                  </button>
                </div>
              )}
            </div>
            <RouteMap
              routes={activeEval ? activeEval.routes : []}
              isBaseline={viewMode === 'baseline'}
              vehicles={liveVehicles}
            />
          </div>

          <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-200">Live Fleet Status &amp; Checkpoint Drawer</h3>
                <p className="mt-1 text-[11px] text-slate-400">
                  GPS and checkpoint status refresh every 15 seconds. Call check-ins work without driver data.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={telemetryActionLoading || liveVehicles.length === 0}
                  onClick={() => void simulateTelemetry('hardware_gps')}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-300 disabled:opacity-50"
                >
                  🛰️ Simulate GPS
                </button>
                <button
                  type="button"
                  disabled={telemetryActionLoading || liveVehicles.length === 0}
                  onClick={() => void simulateTelemetry('dead_reckoning')}
                  className="rounded-lg border border-orange-500/30 bg-orange-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-orange-300 disabled:opacity-50"
                >
                  🧭 Simulate Dead Zone
                </button>
                <button
                  type="button"
                  disabled={telemetryActionLoading || liveVehicles.length === 0}
                  onClick={() => void simulateTelemetry('otp_verified')}
                  className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-violet-300 disabled:opacity-50"
                >
                  🔐 Simulate OTP
                </button>
              </div>
            </div>

            {telemetryError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                {telemetryError}
              </div>
            )}

            {liveVehicles.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                No active vehicle telemetry is available yet. Optimize a dispatch to open its checkpoint manifest.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {liveVehicles.map((vehicle) => (
                  <article
                    key={vehicle.vehicle_id}
                    className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/70 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-100">{vehicle.vehicle_id}</h4>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                          TRACKING_SOURCE_STYLES[vehicle.source]
                        }`}
                      >
                        {TRACKING_SOURCE_LABELS[vehicle.source]}
                      </span>
                    </div>
                    <div
                      className={`rounded-md px-2.5 py-1.5 text-[10px] ${
                        vehicle.alert_flag === 'SIGNAL_LOST_DEAD_ZONE'
                          ? 'bg-rose-500/10 text-rose-300'
                          : 'bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      {vehicle.alert_flag} · Last update {vehicle.last_seen_sec}s ago
                    </div>
                    <div className="grid grid-cols-1 gap-1 text-[10px] text-slate-400 sm:grid-cols-2">
                      <p>Signal: {vehicle.signal_status}</p>
                      <p>Battery: {vehicle.battery_status}</p>
                      <p>
                        Position: {vehicle.lat.toFixed(4)}, {vehicle.lng.toFixed(4)}
                      </p>
                      <p>Next stop: {vehicle.next_stop?.customer ?? 'Route complete'}</p>
                    </div>
                    <button
                      type="button"
                      disabled={telemetryActionLoading || vehicle.next_stop_index === null}
                      onClick={() => void logStopCheckIn(vehicle)}
                      className="w-full rounded-lg bg-indigo-600/90 px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                    >
                      ✓ Log Stop Check-In / Verify OTP
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          {result && result.driver_manifests.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-200">
                  📲 Driver WhatsApp Manifests &amp; Voice-Navigation Links
                </h3>
                <span className="text-[11px] text-slate-400">Zero app required for drivers</span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {result.driver_manifests.map((manifest) => {
                  const route = result.optimized.routes.find(
                    (optimizedRoute) => optimizedRoute.vehicle_id === manifest.vehicle_id,
                  )
                  return (
                    <div
                      key={manifest.vehicle_id}
                      className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
                    >
                      {route && (
                        <div className="flex flex-wrap gap-2">
                          <span className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2.5 py-1 text-[10px] font-medium text-indigo-200">
                            Total Load / Capacity: {route.total_load} / {route.capacity} kg
                          </span>
                          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-[10px] font-medium text-slate-300">
                            Distance: {route.distance_km} km
                          </span>
                        </div>
                      )}
                      <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800/80 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                        {manifest.whatsapp_text}
                      </pre>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          onClick={() => copyManifest(manifest)}
                          className="cursor-pointer rounded-lg bg-slate-800 py-2 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-700"
                        >
                          {copiedVehicle === manifest.vehicle_id ? '✓ Copied!' : '📋 Copy'}
                        </button>
                        <a
                          href={manifest.google_maps_url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-indigo-500/30 bg-indigo-600/20 py-2 text-center text-[11px] font-semibold text-indigo-300 transition hover:bg-indigo-600/30"
                        >
                          🗺️ Map Route
                        </a>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(manifest.whatsapp_text)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-emerald-600 py-2 text-center text-[11px] font-semibold text-white transition hover:bg-emerald-500"
                        >
                          💬 WhatsApp
                        </a>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
