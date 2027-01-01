'use client'

import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export type RouteStop = {
  node_id: string
  name: string
  lat: number
  lng: number
  arrival_min: number
  window: [number, number]
  late_min?: number
  load: number
}

export type VehicleRoute = {
  vehicle_id: string
  total_load: number
  capacity: number
  distance_km: number
  duration_min: number
  stops: RouteStop[]
}

export type TrackingSource = 'hardware_gps' | 'otp_verified' | 'call_checkin' | 'dead_reckoning'

export type LiveVehicle = {
  vehicle_id: string
  lat: number
  lng: number
  speed_kmh: number
  ignition_on: boolean
  source: TrackingSource
  last_seen_sec: number
  alert_flag: 'SIGNAL_LOST_DEAD_ZONE' | 'ON_SCHEDULE'
  signal_status: string
  battery_status: string
  current_stop_index: number
  next_stop_index: number | null
  next_stop: { customer: string; lat: number; lng: number } | null
}

const VEHICLE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4']
const TRACKING_MARKERS: Record<TrackingSource, { color: string; label: string }> = {
  hardware_gps: { color: '#22c55e', label: 'Live Hardware GPS' },
  otp_verified: { color: '#8b5cf6', label: 'Customer OTP Checkpoint' },
  call_checkin: { color: '#f59e0b', label: 'Dispatcher Call Check-In' },
  dead_reckoning: { color: '#f97316', label: 'Dead-Reckoning Estimate' },
}

export default function RouteMap({
  routes,
  isBaseline,
  vehicles = [],
}: {
  routes: VehicleRoute[]
  isBaseline: boolean
  vehicles?: LiveVehicle[]
}) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)

 useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return

    const map = L.map(mapContainerRef.current).setView([9.08, 8.67], 6)

    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: '&copy; Esri &amp; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    layerGroupRef.current = L.layerGroup().addTo(map)
    mapInstanceRef.current = map

    return () => {
      map.remove()
      mapInstanceRef.current = null
    }
  }, [])

  useEffect(() => {
    const layerGroup = layerGroupRef.current
    const map = mapInstanceRef.current
    if (!layerGroup || !map) return

    layerGroup.clearLayers()
    const allCoords: L.LatLngExpression[] = []

    routes.forEach((route, vIdx) => {
      const color = isBaseline ? '#94a3b8' : VEHICLE_COLORS[vIdx % VEHICLE_COLORS.length]
      const latlngs: L.LatLngExpression[] = route.stops.map((s) => [s.lat, s.lng])
      allCoords.push(...latlngs)

      L.polyline(latlngs, {
        color,
        weight: isBaseline ? 3 : 4.5,
        opacity: 0.85,
        dashArray: isBaseline ? '6, 8' : undefined,
      }).addTo(layerGroup)

      route.stops.forEach((stop, sIdx) => {
        // Skip duplicate return-to-depot marker
        if (sIdx === route.stops.length - 1 && sIdx !== 0) return

        const isDepot = stop.node_id === 'DEPOT'
        const marker = L.circleMarker([stop.lat, stop.lng], {
          radius: isDepot ? 9 : 7,
          fillColor: isDepot ? '#f43f5e' : color,
          color: '#0f172a',
          weight: 2,
          fillOpacity: 1,
        })

        const hrs = Math.floor(stop.arrival_min / 60) + 8
        const mins = Math.round(stop.arrival_min % 60)
          .toString()
          .padStart(2, '0')

        marker.bindPopup(`
          <div style="font-family: sans-serif; color: #0f172a; min-width: 160px;">
            <strong>${isDepot ? '🏭 ' : `${sIdx}. `}${stop.name}</strong><br/>
            <span style="font-size: 12px;">Vehicle: <b>${route.vehicle_id}</b></span><br/>
            <span style="font-size: 12px;">ETA: <b>${hrs}:${mins}</b> | Load: ${stop.load}/${route.capacity}</span>
          </div>
        `)

        marker.addTo(layerGroup)
      })
    })

    vehicles.forEach((vehicle) => {
      const markerStyle = TRACKING_MARKERS[vehicle.source]
      allCoords.push([vehicle.lat, vehicle.lng])
      const marker = L.circleMarker([vehicle.lat, vehicle.lng], {
        radius: vehicle.source === 'hardware_gps' ? 11 : 9,
        fillColor: markerStyle.color,
        color: vehicle.source === 'dead_reckoning' ? '#f97316' : '#f8fafc',
        weight: 3,
        fillOpacity: 1,
        dashArray: vehicle.source === 'dead_reckoning' ? '4, 4' : undefined,
      })
      const popup = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = `${vehicle.vehicle_id} · ${markerStyle.label}`
      const status = document.createElement('p')
      status.textContent = `${vehicle.alert_flag} · ${vehicle.last_seen_sec}s since last update`
      popup.append(title, status)
      marker.bindPopup(popup).addTo(layerGroup)
    })

    if (allCoords.length > 0) {
      map.fitBounds(L.latLngBounds(allCoords), { padding: [35, 35] })
    }
  }, [routes, isBaseline, vehicles])

  return (
    <div 
      ref={mapContainerRef}
      className="w-full h-[460px] rounded-xl border border-slate-800 overflow-hidden z-0"
    />
  )
}
