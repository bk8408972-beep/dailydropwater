import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { DeliveryZone, GeoPoint } from '../../types';
import {
  createHomePinIcon,
  escapeHtml,
  loadLeaflet,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  type LeafletCircle,
  type LeafletMap,
  type LeafletMarker,
} from '../../utils/leafletLoader';
import { DEFAULT_STORE_LAT, DEFAULT_STORE_LNG } from '../../utils/geo';

interface MapPinPickerProps {
  selectedPoint: GeoPoint | null;
  activeZones: DeliveryZone[];
  onSelectPoint: (point: GeoPoint) => void;
}

export function MapPinPicker({
  selectedPoint,
  activeZones,
  onSelectPoint,
}: MapPinPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<LeafletMarker | null>(null);
  const circlesRef = useRef<LeafletCircle[]>([]);
  const onSelectPointRef = useRef(onSelectPoint);
  onSelectPointRef.current = onSelectPoint;

  const [mapError, setMapError] = useState<string | null>(null);

  const initialCenter: [number, number] = selectedPoint
    ? [selectedPoint.lat, selectedPoint.lng]
    : activeZones[0]
      ? [activeZones[0].centerLat, activeZones[0].centerLng]
      : [DEFAULT_STORE_LAT, DEFAULT_STORE_LNG];

  useEffect(() => {
    let cancelled = false;
    setMapError(null);

    void loadLeaflet()
      .then((L) => {
        if (cancelled || !containerRef.current) return;
        const map = L.map(containerRef.current, {
          center: initialCenter,
          zoom: 13,
          zoomControl: true,
          attributionControl: false,
        });
        L.tileLayer(OSM_TILE_URL, {
          attribution: OSM_ATTRIBUTION,
          maxZoom: 19,
        }).addTo(map);

        mapRef.current = map;

        const pinIcon = createHomePinIcon(L, 'Delivery Pin');
        const marker = L.marker(initialCenter, {
          icon: pinIcon,
          draggable: true,
        }).addTo(map);
        markerRef.current = marker;

        marker.on?.('dragend', () => {
          const ll = marker.getLatLng?.();
          if (ll) {
            onSelectPointRef.current({
              lat: Number(ll.lat.toFixed(6)),
              lng: Number(ll.lng.toFixed(6)),
            });
          }
        });

        map.on?.('click', (e) => {
          const nextLat = Number(e.latlng.lat.toFixed(6));
          const nextLng = Number(e.latlng.lng.toFixed(6));
          marker.setLatLng([nextLat, nextLng]);
          onSelectPointRef.current({ lat: nextLat, lng: nextLng });
        });

        window.setTimeout(() => {
          map.invalidateSize();
        }, 120);
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(
            err instanceof Error
              ? err.message
              : 'Map could not load right now. Use Share Current Location instead.'
          );
        }
      });

    return () => {
      cancelled = true;
      for (const c of circlesRef.current) {
        c.remove();
      }
      circlesRef.current = [];
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Initialize map once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update active zone circles whenever activeZones change
  useEffect(() => {
    const map = mapRef.current;
    const L = window.L;
    if (!map || !L || !L.circle) return;

    for (const c of circlesRef.current) {
      c.remove();
    }
    circlesRef.current = [];

    for (const zone of activeZones) {
      const circle = L.circle([zone.centerLat, zone.centerLng], {
        radius: Math.max(100, zone.radiusKm * 1000),
        color: '#059669',
        fillColor: '#10B981',
        fillOpacity: 0.14,
        weight: 2,
      }).addTo(map);
      circle.bindPopup?.(
        `<strong>${escapeHtml(zone.name)}</strong><br/>Active radius: ${zone.radiusKm} km`
      );
      circlesRef.current.push(circle);
    }
  }, [activeZones]);

  // Sync marker position when selectedPoint updates externally (e.g. GPS button)
  useEffect(() => {
    if (!selectedPoint || !markerRef.current || !mapRef.current) return;
    markerRef.current.setLatLng([selectedPoint.lat, selectedPoint.lng]);
    mapRef.current.setView([selectedPoint.lat, selectedPoint.lng], 13);
  }, [selectedPoint?.lat, selectedPoint?.lng]);

  return (
    <div
      data-testid="checkout-map-pin-picker"
      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
    >
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700">
        <span className="flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>Tap anywhere on the map or drag pin to set delivery point</span>
        </span>
        {activeZones.length > 0 && (
          <span className="text-emerald-700 font-bold shrink-0">
            {activeZones.length} active {activeZones.length === 1 ? 'zone' : 'zones'}
          </span>
        )}
      </div>
      {mapError ? (
        <div className="p-4 text-xs text-amber-800 bg-amber-50 font-medium">
          {mapError}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="w-full h-52 bg-slate-100"
          aria-label="Interactive delivery location map"
        />
      )}
    </div>
  );
}
