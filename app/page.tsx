'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import type { VehicleRoute } from './RouteMap'

const RouteMap = dynamic(() => import('./RouteMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[440px] rounded-xl border border-slate-800 bg-slate-900/40 flex items-center justify-center text-xs text-slate-400">
      Loading Lagos geospatial canvas...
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
}

type DispatchOptimizationResponse = {
  baseline: EvalSummary
  optimized: EvalSummary
  savings: {
    distance_saved_km: number
    percent_improvement: number
  }
  parsed_nodes_count: number
  driver_manifests: DriverManifest[]
}

export default function OptiRouteDispatchPage() {
  const [depotLandmark, setDepotLandmark] = useState('Ikeja')
  const [ordersText, setOrdersText] = useState('')
  const [vehicleCapacity, setVehicleCapacity] = useState(100)
  const [numVehicles, setNumVehicles] = useState(3)
  const [iterations, setIterations] = useState(2500)
  const [startTime, setStartTime] = useState('07:30')
  const [trafficFactor, setTrafficFactor] = useState(1.35)

  const [viewMode, setViewMode] = useState<'optimized' | 'baseline'>('optimized')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copiedVehicle, setCopiedVehicle] = useState<string | null>(null)
  const [result, setResult] = useState<DispatchOptimizationResponse | null>(null)
  

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

  useEffect(() => {
    async function loadSampleOrders() {
      try {
        const res = await fetch(`${apiUrl}/preset/lagos-orders`)
        if (!res.ok) throw new Error('Could not load Lagos sample dispatch orders.')
        const data = await res.json()
        setDepotLandmark(data.depot_landmark)
        setOrdersText(data.orders_text)
        setVehicleCapacity(data.vehicle_capacity)
        setNumVehicles(data.num_vehicles)
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to connect to OptiRoute API.')
      }
    }
    loadSampleOrders()
  }, [apiUrl])

  function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const content = ev.target?.result
      if (typeof content === 'string') {
        setOrdersText(content)
      }
    }
    reader.readAsText(file)
  }

  async function runDispatchOptimization() {
    if (!ordersText.trim()) return
    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`${apiUrl}/optimize-dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({
          orders_text: ordersText,
          depot_landmark: depotLandmark,
          vehicle_capacity: vehicleCapacity,
          num_vehicles: numVehicles,
          iterations,
          start_time: startTime,
          traffic_factor: trafficFactor,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Dispatch optimization failed.')
      setResult(data)
      setViewMode('optimized')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Solver error.')
    } finally {
      setLoading(false)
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
      <header className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-900">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Opti<span className="text-indigo-500">Route</span>{' '}
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 align-middle">
              Lagos Fleet Dispatch
            </span>
          </h1>
          <p className="text-xs text-slate-400">
            Landmark Geocoding + CVRPTW Solver + 1-Click WhatsApp Voice-Navigation Manifests for Riders
          </p>
        </div>

        <button
          onClick={runDispatchOptimization}
          disabled={loading || !ordersText.trim()}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/40 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-500/20 transition cursor-pointer"
        >
          {loading ? 'Geocoding & Optimizing...' : '⚡ Optimize Lagos Dispatch'}
        </button>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Bulk Order Paste / CSV Upload & Fleet Sliders */}
        <aside className="lg:col-span-5 space-y-5">
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">Daily Delivery Orders</h2>
              <label className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 cursor-pointer transition">
                📄 Upload CSV
                <input type="file" accept=".csv,.txt" onChange={handleCsvUpload} className="hidden" />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Starting Depot Landmark</label>
                <input
                  type="text"
                  value={depotLandmark}
                  onChange={(e) => setDepotLandmark(e.target.value)}
                  placeholder="e.g., Ikeja, Apapa, Yaba"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Fleet Size (Bikes/Vans)</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={numVehicles}
                  onChange={(e) => setNumVehicles(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Dispatch Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Lagos Traffic Condition</label>
                <select
                  value={trafficFactor}
                  onChange={(e) => setTrafficFactor(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value={0.9}>Early Morning / Free Flow (0.9x)</option>
                  <option value={1.0}>Normal Midday Flow (1.0x)</option>
                  <option value={1.45}>Lagos Rush Hour / Hold-up (1.45x)</option>
                  <option value={1.85}>Heavy Gridlock / Rain (1.85x)</option>
                </select>
              </div>
            </div>


            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Format: Customer | Phone | Lagos Landmark | Weight (kg) | Window</span>
              </div>
              <textarea
                rows={10}
                value={ordersText}
                onChange={(e) => setOrdersText(e.target.value)}
                placeholder="Chinedu Electronics | 0803-441-2210 | Computer Village Ikeja | 20 | Morning"
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-[11px] font-mono text-slate-200 focus:outline-none focus:border-indigo-500 leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs pt-1">
              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Max Load / Vehicle</span>
                  <span className="text-slate-200 font-semibold">{vehicleCapacity} kg</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={300}
                  step={10}
                  value={vehicleCapacity}
                  onChange={(e) => setVehicleCapacity(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Solver Iterations</span>
                  <span className="text-slate-200 font-semibold">{iterations}</span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={5000}
                  step={500}
                  value={iterations}
                  onChange={(e) => setIterations(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </aside>
        {/* Right Panel: Interactive Lagos Map, Savings KPIs & Driver WhatsApp Manifests */}
        <section className="lg:col-span-7 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          {result && activeEval && (
            <div className="grid grid-cols-3 gap-4">
                           <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
                <span className="text-[11px] text-slate-400">
                  {viewMode === 'optimized' ? 'Optimized Distance' : 'Unoptimized Baseline'}
                </span>
                <p className="text-xl font-bold text-slate-100 mt-1">
                  {activeEval.total_distance_km} km
                </p>
                <span
                  className={`text-[11px] ${
                    viewMode === 'optimized' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {viewMode === 'optimized'
                    ? `Saved ${result.savings.distance_saved_km} km (${result.savings.percent_improvement}%)`
                    : `+${result.savings.distance_saved_km} km excess vs. optimized`}
                </span>
              </div>


              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
                <span className="text-[11px] text-slate-400">Constraint Status</span>
                <p
                  className={`text-xl font-bold mt-1 ${
                    activeEval.feasible ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {activeEval.feasible ? '100% Feasible' : 'Soft Penalty'}
                </p>
                <span className="text-[11px] text-slate-500">
                  {result.parsed_nodes_count - 1} Deliveries Mapped
                </span>
              </div>

              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
                <span className="text-[11px] text-slate-400">Active Fleet</span>
                <p className="text-xl font-bold text-indigo-400 mt-1">
                  {activeEval.routes.length} / {numVehicles}
                </p>
                <span className="text-[11px] text-slate-500">
                  Est. Time: {Math.round(activeEval.total_duration_min)} mins
                </span>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">Lagos Fleet Route Topology</h2>
              {result && (
                <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-1 text-xs">
                  <button
                    onClick={() => setViewMode('optimized')}
                    className={`px-3 py-1 rounded-md font-medium transition cursor-pointer ${
                      viewMode === 'optimized'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Optimized ({result.optimized.total_distance_km} km)
                  </button>
                  <button
                    onClick={() => setViewMode('baseline')}
                    className={`px-3 py-1 rounded-md font-medium transition cursor-pointer ${
                      viewMode === 'baseline'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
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
            />
          </div>

          {/* 1-Click WhatsApp Driver Manifest Cards */}
          {result && result.driver_manifests && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-200">
                  📲 Driver WhatsApp Manifests &amp; Voice-Navigation Links
                </h3>
                <span className="text-[11px] text-slate-400">
                  Zero app required for riders
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {result.driver_manifests.map((m) => (
                  <div
                    key={m.vehicle_id}
                    className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-3"
                  >
                    <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap bg-slate-950 p-3 rounded-lg border border-slate-800/80 max-h-52 overflow-y-auto">
                      {m.whatsapp_text}
                    </pre>

                                        <div className="grid grid-cols-3 gap-2">
                      <button
                        onClick={() => copyManifest(m)}
                        className="py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold rounded-lg transition cursor-pointer"
                      >
                        {copiedVehicle === m.vehicle_id ? '✓ Copied!' : '📋 Copy'}
                      </button>

                                           <a
                        href={`https://wa.me/${encodeURIComponent(m.whatsapp_text)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold rounded-lg text-center transition"
                      >
                        💬 WhatsApp
                      </a>


                                          <a
                        href={`${['https://', 'https://whatsapp.com', '/send?text='].join('')}${encodeURIComponent(m.whatsapp_text)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold rounded-lg text-center transition"
                      >
                        💬 WhatsApp
                      </a>

                    </div>

                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
