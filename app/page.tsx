'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import type { VehicleRoute } from './RouteMap'

const RouteMap = dynamic(() => import('./RouteMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[460px] rounded-xl border border-slate-800 bg-slate-900/40 flex items-center justify-center text-xs text-slate-400">
      Loading geospatial canvas...
    </div>
  ),
})

type DeliveryNodeInput = {
  id: string
  name: string
  lat: number
  lng: number
  demand: number
  window_start: number
  window_end: number
  service_time: number
}

type EvalSummary = {
  total_distance_km: number
  total_duration_min: number
  capacity_violation: number
  tw_violation_min: number
  feasible: boolean
  objective_energy: number
  routes: VehicleRoute[]
}

type OptimizationResponse = {
  baseline: EvalSummary
  optimized: EvalSummary
  savings: {
    distance_saved_km: number
    percent_improvement: number
  }
  convergence: { step: number; energy: number }[]
}

export default function OptiRouteDashboard() {
  const [nodes, setNodes] = useState<DeliveryNodeInput[]>([])
  const [vehicleCapacity, setVehicleCapacity] = useState(100)
  const [numVehicles, setNumVehicles] = useState(3)
  const [iterations, setIterations] = useState(2500)
  const [viewMode, setViewMode] = useState<'optimized' | 'baseline'>('optimized')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<OptimizationResponse | null>(null)

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'

  useEffect(() => {
    async function loadPreset() {
      try {
        const res = await fetch(`${apiUrl}/preset/lagos`)
        if (!res.ok) throw new Error('Could not load Lagos preset network.')
        const data = await res.json()
        setNodes(data.nodes)
        setVehicleCapacity(data.vehicle_capacity)
        setNumVehicles(data.num_vehicles)
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to reach solver API.')
      }
    }
    loadPreset()
  }, [apiUrl])

  async function runOptimization() {
    if (nodes.length === 0) return
    setLoading(true)
    setError(null)

    try {
      const res = await fetch(`${apiUrl}/optimize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodes,
          vehicle_capacity: vehicleCapacity,
          num_vehicles: numVehicles,
          iterations,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Optimization failed.')
      setResult(data)
      setViewMode('optimized')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Solver error.')
    } finally {
      setLoading(false)
    }
  }

  const activeEval = result ? result[viewMode] : null

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-900">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Opti<span className="text-indigo-500">Route</span>
          </h1>
          <p className="text-xs text-slate-400">
            Capacitated Vehicle Routing with Time Windows (CVRPTW) — Simulated Annealing + 2-Opt Engine
          </p>
        </div>

        <button
          onClick={runOptimization}
          disabled={loading || nodes.length === 0}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/40 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-500/20 transition cursor-pointer"
        >
          {loading ? 'Solving NP-Hard Routes...' : '⚡ Run CVRPTW Solver'}
        </button>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Solver Hyperparameters & Node Demands */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-200">Fleet & Solver Parameters</h2>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Fleet Size (Vehicles)</span>
                  <span className="text-slate-200 font-semibold">{numVehicles} Trucks</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={5}
                  value={numVehicles}
                  onChange={(e) => setNumVehicles(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Max Payload Capacity (Q)</span>
                  <span className="text-slate-200 font-semibold">{vehicleCapacity} Units</span>
                </div>
                <input
                  type="range"
                  min={70}
                  max={180}
                  step={10}
                  value={vehicleCapacity}
                  onChange={(e) => setVehicleCapacity(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Annealing Iterations</span>
                  <span className="text-slate-200 font-semibold">{iterations.toLocaleString()}</span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={6000}
                  step={500}
                  value={iterations}
                  onChange={(e) => setIterations(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Lagos Hubs & Payloads List */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">
                Lagos Metro Nodes ({nodes.length})
              </h2>
              <span className="text-[11px] text-slate-400">
                Total Demand: {nodes.reduce((acc, n) => acc + n.demand, 0)}u
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {nodes.map((n) => (
                <div
                  key={n.id}
                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950 border border-slate-800/80"
                >
                  <div>
                    <span className="font-medium text-slate-200">{n.name}</span>
                    <span className="block text-[10px] text-slate-500">
                      Window: {Math.floor(n.window_start / 60) + 8}:00 –{' '}
                      {Math.floor(n.window_end / 60) + 8}:00
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      n.id === 'DEPOT'
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {n.id === 'DEPOT' ? 'DEPOT' : `${n.demand}u`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
        {/* Right Panel: Interactive Map, Benchmarks & Route Manifests */}
        <section className="lg:col-span-8 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          {/* KPI Benchmark Strip */}
          {result && activeEval && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
                <span className="text-[11px] text-slate-400">Total Fleet Distance</span>
                <p className="text-xl font-bold text-slate-100 mt-1">
                  {activeEval.total_distance_km} km
                </p>
                <span className="text-[11px] text-emerald-400">
                  -{result.savings.distance_saved_km} km ({result.savings.percent_improvement}%)
                </span>
              </div>

              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
                <span className="text-[11px] text-slate-400">Objective Energy</span>
                <p className="text-xl font-bold text-indigo-400 mt-1">
                  {activeEval.objective_energy}
                </p>
                <span className="text-[11px] text-slate-500">
                  Baseline: {result.baseline.objective_energy}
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
                  TW Late: {activeEval.tw_violation_min}m
                </span>
              </div>

              <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
                <span className="text-[11px] text-slate-400">Active Fleet</span>
                <p className="text-xl font-bold text-slate-100 mt-1">
                  {activeEval.routes.length} / {numVehicles}
                </p>
                <span className="text-[11px] text-slate-500">
                  Total Time: {Math.round(activeEval.total_duration_min)}m
                </span>
              </div>
            </div>
          )}

          {/* Baseline vs. Optimized Map Toggle */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-200">
                Geospatial Route Topology (Lagos Metro)
              </h2>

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
                    Simulated Annealing ({result.optimized.total_distance_km} km)
                  </button>
                  <button
                    onClick={() => setViewMode('baseline')}
                    className={`px-3 py-1 rounded-md font-medium transition cursor-pointer ${
                      viewMode === 'baseline'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Greedy Baseline ({result.baseline.total_distance_km} km)
                  </button>
                </div>
              )}
            </div>

            <RouteMap
              routes={activeEval ? activeEval.routes : []}
              isBaseline={viewMode === 'baseline'}
            />
          </div>

          {/* Per-Vehicle Turn-by-Turn Manifest */}
          {activeEval && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {activeEval.routes.map((route) => (
                <div
                  key={route.vehicle_id}
                  className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="font-semibold text-xs text-indigo-400">{route.vehicle_id}</span>
                    <span className="text-[11px] text-slate-400">
                      {route.distance_km} km • Load {route.total_load}/{route.capacity}
                    </span>
                  </div>

                  <ol className="space-y-1.5 text-[11px] text-slate-300">
                    {route.stops.map((s, idx) => (
                      <li key={idx} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {idx === 0 || idx === route.stops.length - 1 ? '🏭' : `${idx}.`} {s.name}
                        </span>
                        <span className="text-slate-500 shrink-0">
                          {Math.floor(s.arrival_min / 60) + 8}:
                          {Math.round(s.arrival_min % 60)
                            .toString()
                            .padStart(2, '0')}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
