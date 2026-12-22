'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { LocateFixed } from 'lucide-react';
import { DOMBIVLI_CENTER, MUMBAI_FLOOD_ZONES } from '@/constants/mumbai';
import { getReadinessColor } from '@/constants/theme';
import { computeGeneralReadiness } from '@/lib/match';
import { Ambulance, GeoJsonLineString, HospitalWithCapacity, PickupLocation } from '@/types';

function createAmbIcon(isAvailable: boolean, isFocused = false) {
  const ring = isFocused ? '#FBBF24' : isAvailable ? '#38BDF8' : '#14B8A6';
  const bg = isFocused
    ? 'rgba(251,191,36,0.24)'
    : isAvailable
    ? 'rgba(14,165,233,0.18)'
    : 'rgba(20,184,166,0.20)';
  const size = isFocused ? 42 : 36;
  const svgSize = isFocused ? 25 : 22;
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:${size / 2}px;background:${bg};border:2.5px solid ${ring};box-shadow:0 0 0 ${isFocused ? 8 : 5}px ${bg},0 4px 14px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;">
      <svg width="${svgSize}" height="${svgSize}" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="2.5" y="6" width="16" height="15" rx="3.5" fill="#F8FAFC" stroke="#0B0E11" stroke-width="1.5"/>
        <path d="M18.5 9h3.5a2 2 0 0 1 1.7.95L25.5 13v6a2 2 0 0 1-2 2h-5V9z" fill="#E2E8F0" stroke="#0B0E11" stroke-width="1.5"/>
        <rect x="19.5" y="10.8" width="4" height="3.2" rx="0.8" fill="#0EA5E9"/>
        <rect x="9" y="9" width="3" height="9" rx="0.7" fill="#DC2626"/>
        <rect x="6" y="12" width="9" height="3" rx="0.7" fill="#DC2626"/>
        <circle cx="7.5" cy="21" r="2.2" fill="#0B0E11" stroke="#F8FAFC" stroke-width="1"/>
        <circle cx="20.5" cy="21" r="2.2" fill="#0B0E11" stroke="#F8FAFC" stroke-width="1"/>
      </svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function splitRouteAtClosestAmbulance(
  coords: [number, number][],
  ambulances: Ambulance[]
): { traveled: [number, number][]; remaining: [number, number][] } {
  if (coords.length < 3 || ambulances.length === 0) {
    return { traveled: [], remaining: coords };
  }
  const active = ambulances.filter((a) => a.status !== 'available');
  const pool = active.length > 0 ? active : [];
  if (pool.length === 0) return { traveled: [], remaining: coords };

  let bestIdx = 0;
  let bestDistSq = Infinity;
  let bestAmb: Ambulance | null = null;

  for (const a of pool) {
    for (let i = 0; i < coords.length; i++) {
      const dLat = coords[i][0] - a.lat;
      const dLng = coords[i][1] - a.lng;
      const dSq = dLat * dLat + dLng * dLng;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
        bestAmb = a;
      }
    }
  }
  if (!bestAmb || bestIdx <= 0 || bestDistSq > 0.0045 * 0.0045) {
    return { traveled: [], remaining: coords };
  }
  return {
    traveled: coords.slice(0, bestIdx + 1),
    remaining: [[bestAmb.lat, bestAmb.lng], ...coords.slice(bestIdx)],
  };
}

const AMB_ICON_AVAIL = createAmbIcon(true, false);
const AMB_ICON_BUSY = createAmbIcon(false, false);
const AMB_ICON_FOCUSED = createAmbIcon(false, true);

export interface HospitalMapProps {
  hospitals?: HospitalWithCapacity[];
  ambulances?: Ambulance[];
  focusAmbulanceId?: string | null;
  pickup?: PickupLocation | null;
  selectedHospitalId?: string | null;
  candidateIds?: string[];
  excludedHospitalIds?: string[];
  routeGeoJson?: GeoJsonLineString | null;
  pickupRouteGeoJson?: GeoJsonLineString | null;
  extraRoutes?: GeoJsonLineString[];
  monsoonMode?: boolean;
  onMapClick?: (lat: number, lng: number) => void;
  onSelectHospital?: (hospitalId: string) => void;
  heightClass?: string;
}

function ClickCapture({ onMapClick }: { onMapClick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onMapClick?.(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function safeMoveMap(
  map: ReturnType<typeof useMap>,
  pts: [number, number][],
  overviewZoom: number,
  animate: boolean
) {
  const raw = map as unknown as { _mapPane?: HTMLElement; _container?: HTMLElement };
  if (!raw || !raw._mapPane || !raw._container) return;
  try {
    map.stop();
    if (pts.length >= 2) {
      map.fitBounds(pts, {
        paddingTopLeft: [56, 56],
        paddingBottomRight: [56, 68],
        maxZoom: 14,
        animate,
      });
    } else if (pts.length === 1) {
      map.setView(pts[0], 13, { animate });
    } else {
      map.setView([DOMBIVLI_CENTER.lat, DOMBIVLI_CENTER.lng], overviewZoom, { animate });
    }
  } catch {
    // Ignore Leaflet pan/zoom race if container unmounts mid-transition
  }
}

function FitBounds({
  pts,
  focusKey,
  overviewZoom = 12,
}: {
  pts: [number, number][];
  focusKey: string;
  overviewZoom?: number;
}) {
  const map = useMap();
  const lastKeyRef = useRef<string>('');
  useEffect(() => {
    if (!focusKey || focusKey === lastKeyRef.current) return;
    lastKeyRef.current = focusKey;
    safeMoveMap(map, pts, overviewZoom, false);
    return () => {
      try {
        map.stop();
      } catch {
        // ignore
      }
    };
  }, [map, focusKey, overviewZoom]);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        safeMoveMap(map, pts, overviewZoom, false);
      }}
      title="Re-center map"
      className="absolute top-3 right-3 z-[400] flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0E11]/90 border border-slate-700 text-[11px] font-semibold text-slate-200 hover:border-teal-400 cursor-pointer shadow-lg"
    >
      <LocateFixed className="w-3.5 h-3.5 text-teal-400" /> Center
    </button>
  );
}

export default function HospitalMapInner({
  hospitals = [],
  ambulances = [],
  focusAmbulanceId = null,
  pickup = null,
  selectedHospitalId = null,
  candidateIds = [],
  excludedHospitalIds = [],
  routeGeoJson = null,
  pickupRouteGeoJson = null,
  extraRoutes = [],
  monsoonMode = false,
  onMapClick,
  onSelectHospital,
  heightClass = 'h-[500px]',
}: HospitalMapProps) {
  const routeLatLngs = useMemo<[number, number][]>(
    () => (routeGeoJson?.coordinates || []).map(([lng, lat]) => [lat, lng]),
    [routeGeoJson]
  );
  const pickupRouteLatLngs = useMemo<[number, number][]>(
    () => (pickupRouteGeoJson?.coordinates || []).map(([lng, lat]) => [lat, lng]),
    [pickupRouteGeoJson]
  );

  const pickupRouteSplit = useMemo(
    () => splitRouteAtClosestAmbulance(pickupRouteLatLngs, ambulances),
    [pickupRouteLatLngs, ambulances]
  );

  const hospRouteSplit = useMemo(
    () =>
      pickupRouteLatLngs.length < 2
        ? splitRouteAtClosestAmbulance(routeLatLngs, ambulances)
        : { traveled: [], remaining: routeLatLngs },
    [routeLatLngs, pickupRouteLatLngs.length, ambulances]
  );

  const focusedAmb = useMemo(
    () => (focusAmbulanceId ? ambulances.find((a) => a.id === focusAmbulanceId) || null : null),
    [focusAmbulanceId, ambulances]
  );

  const fitPts = useMemo<[number, number][]>(() => {
    // Explicit ambulance click-to-locate overrides overview/mission bounds
    if (focusedAmb) {
      return [[focusedAmb.lat, focusedAmb.lng]];
    }
    const pts: [number, number][] = [];
    if (pickup) pts.push([pickup.lat, pickup.lng]);
    if (routeLatLngs.length >= 2) pts.push(routeLatLngs[0], routeLatLngs[routeLatLngs.length - 1]);
    if (pickupRouteLatLngs.length >= 2) pts.push(pickupRouteLatLngs[0]);
    // In Overview mode (no focused pickup/route), frame all hospitals & ambulances tightly
    if (pts.length === 0) {
      hospitals.forEach((h) => pts.push([h.hospital.lat, h.hospital.lng]));
      ambulances.forEach((a) => pts.push([a.lat, a.lng]));
    }
    return pts;
  }, [focusedAmb, pickup, routeLatLngs, pickupRouteLatLngs, hospitals, ambulances]);

  const candSet = useMemo(() => new Set(candidateIds), [candidateIds]);
  const exclSet = useMemo(() => new Set(excludedHospitalIds), [excludedHospitalIds]);

  const focusKey = useMemo(
    () =>
      focusedAmb
        ? `amb:${focusedAmb.id}:${focusedAmb.lat.toFixed(3)},${focusedAmb.lng.toFixed(3)}`
        : `${pickup ? `${pickup.lat.toFixed(3)},${pickup.lng.toFixed(3)}` : 'overview'}|${selectedHospitalId || 'none'}|${routeLatLngs.length > 0 ? 1 : 0}|${pickup ? 0 : hospitals.length}`,
    [focusedAmb, pickup?.lat, pickup?.lng, selectedHospitalId, routeLatLngs.length, hospitals.length]
  );

  return (
    <div className={`tayyar-map relative w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-800 bg-[#0B0E11]`}>
      <MapContainer
        center={pickup ? [pickup.lat, pickup.lng] : [DOMBIVLI_CENTER.lat, DOMBIVLI_CENTER.lng]}
        zoom={13}
        className="w-full h-full"
        scrollWheelZoom
      >
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickCapture onMapClick={onMapClick} />
        <FitBounds pts={fitPts} focusKey={focusKey} />

        {monsoonMode &&
          MUMBAI_FLOOD_ZONES.map((z) => (
            <Circle
              key={z.id}
              center={[z.lat, z.lng]}
              radius={z.radiusKm * 1000}
              pathOptions={{
                color: '#38BDF8',
                fillColor: '#0EA5E9',
                fillOpacity: 0.2,
                weight: 1.5,
                dashArray: '6 5',
              }}
            >
              <Tooltip direction="center" opacity={0.9}>
                <span className="text-[11px] font-semibold">
                  Flood Zone: {z.name} (×{z.penaltyMultiplier})
                </span>
              </Tooltip>
            </Circle>
          ))}

        {/* Optional secondary active mission routes (used on Overview map) */}
        {extraRoutes.map((r, i) => {
          const pts = (r?.coordinates || []).map(([lng, lat]) => [lat, lng] as [number, number]);
          if (pts.length < 2) return null;
          return (
            <Polyline
              key={`extra-route-${i}`}
              positions={pts}
              pathOptions={{ color: '#14B8A6', weight: 3, opacity: 0.55, dashArray: '6 6' }}
            />
          );
        })}

        {/* Ambulance -> Patient dashed route (gray traveled + sky-blue remaining) */}
        {pickupRouteSplit.traveled.length >= 2 && (
          <Polyline
            positions={pickupRouteSplit.traveled}
            pathOptions={{ color: '#64748B', weight: 4, opacity: 0.72, dashArray: '6 6' }}
          />
        )}
        {pickupRouteSplit.remaining.length >= 2 && (
          <Polyline
            positions={pickupRouteSplit.remaining}
            pathOptions={{ color: '#38BDF8', weight: 4, opacity: 0.92, dashArray: '8 7' }}
          />
        )}

        {/* Patient/Amb -> Hospital route (gray traveled + glowing teal remaining) */}
        {hospRouteSplit.traveled.length >= 2 && (
          <Polyline
            positions={hospRouteSplit.traveled}
            pathOptions={{ color: '#64748B', weight: 4.5, opacity: 0.78 }}
          />
        )}
        {hospRouteSplit.remaining.length >= 2 && (
          <>
            <Polyline positions={hospRouteSplit.remaining} pathOptions={{ color: '#14B8A6', weight: 9, opacity: 0.24 }} />
            <Polyline positions={hospRouteSplit.remaining} pathOptions={{ color: '#2DD4BF', weight: 4.5, opacity: 0.96 }} />
          </>
        )}

        {/* Hospitals colored by readiness */}
        {hospitals.map((entry) => {
          const { hospital, capacity } = entry;
          const readiness = computeGeneralReadiness(entry);
          const isSelected = hospital.id === selectedHospitalId;
          const isCand = candSet.has(hospital.id);
          const isExcl = exclSet.has(hospital.id);
          const fill = isExcl ? '#475569' : getReadinessColor(readiness, hospital.feedStatus);

          return (
            <CircleMarker
              key={hospital.id}
              center={[hospital.lat, hospital.lng]}
              radius={isSelected ? 12 : isCand ? 9.5 : 7}
              pathOptions={{
                color: isSelected ? '#FFFFFF' : isCand ? '#2DD4BF' : isExcl ? '#EF4444' : '#090D12',
                weight: isSelected ? 3 : isCand ? 2.5 : 1.5,
                fillColor: fill,
                fillOpacity: isExcl ? 0.45 : 0.94,
              }}
              eventHandlers={{ click: () => onSelectHospital?.(hospital.id) }}
            >
              <Popup>
                <div style={{ minWidth: 185, lineHeight: 1.45 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{hospital.shortName}</div>
                  <div style={{ fontSize: 11, color: '#94A3B8', marginBottom: 5 }}>
                    {hospital.area} • {hospital.type} •{' '}
                    <span style={{ color: fill, fontWeight: 600 }}>
                      {hospital.feedStatus === 'none' ? 'Call to confirm' : `Readiness ${readiness}`}
                    </span>
                  </div>
                  {hospital.feedStatus !== 'none' ? (
                    <div style={{ fontSize: 11.5, color: '#CBD5E1' }}>
                      <div>ICU free: <b>{capacity.icuFree}</b> • Vent: <b>{capacity.ventFree}</b></div>
                      <div>ER load: <b>{capacity.erLoad}%</b></div>
                      <div>
                        C:{capacity.specialists.cardiologist} N:{capacity.specialists.neurosurgeon} T:{capacity.specialists.trauma} O:{capacity.specialists.obstetric}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: '#F87171', fontWeight: 600 }}>
                      No live feed — call {hospital.phone || 'ER desk'}
                    </div>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}

        {/* Live Ambulance Google-Maps-style SVG avatars */}
        {ambulances.map((a) => {
          const isFocused = a.id === focusAmbulanceId;
          return (
            <Marker
              key={`${a.id}-${isFocused ? 'f' : 'n'}`}
              position={[a.lat, a.lng]}
              icon={isFocused ? AMB_ICON_FOCUSED : a.status === 'available' ? AMB_ICON_AVAIL : AMB_ICON_BUSY}
              zIndexOffset={isFocused ? 900 : 500}
            >
              <Tooltip permanent={isFocused} direction="top" offset={[0, isFocused ? -22 : -18]}>
                <span style={{ fontSize: 10.5, fontWeight: 700 }}>
                  {a.callsign} ({a.status})
                </span>
              </Tooltip>
            </Marker>
          );
        })}

        {/* Patient pickup pin (clean hover tooltip — no clunky white permanent box blocking the map!) */}
        {pickup && (
          <CircleMarker
            center={[pickup.lat, pickup.lng]}
            radius={10}
            pathOptions={{ color: '#FFFFFF', weight: 3, fillColor: '#DC2626', fillOpacity: 1 }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={0.96}>
              <span style={{ fontSize: 11, fontWeight: 600 }}>Pickup: {pickup.label}</span>
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
      {/* Clean bottom-left legend */}
      <div className="absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-2.5 px-2.5 py-1 rounded-lg bg-[#0B0E11]/88 border border-slate-800 text-[10px] font-medium text-slate-300 pointer-events-none">
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />Ready</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />Busy</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />Critical</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-500" />No feed</span>
        {ambulances.length > 0 && (
          <span className="inline-flex items-center gap-1 pl-1.5 border-l border-slate-700"><span className="w-2 h-2 rounded-full bg-sky-400 border border-white" />Unit</span>
        )}
      </div>
    </div>
  );
}
