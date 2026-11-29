import React, { useMemo, useState } from 'react';
import {
  Check,
  LocateFixed,
  MapPin,
  Pencil,
  Plus,
  Radar,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { DeliveryZone, RiderRecord } from '../../types';
import {
  ownerDeleteDeliveryZone,
  ownerPatchDeliveryZone,
  ownerSaveDeliveryZone,
} from '../../services/firebaseDb';
import {
  DEFAULT_ZONE_RADIUS_KM,
  sanitizeZoneRadiusKm,
  slugifyZoneId,
  validateDeliveryZoneDraft,
} from '../../utils/zones';

interface DeliveryZonesSectionProps {
  zones: DeliveryZone[];
  riders: RiderRecord[];
  onNotify: (msg: string) => void;
}

export function DeliveryZonesSection({
  zones,
  riders,
  onNotify,
}: DeliveryZonesSectionProps) {
  const [zoneName, setZoneName] = useState('');
  const [centerLat, setCenterLat] = useState('');
  const [centerLng, setCenterLng] = useState('');
  const [radiusKm, setRadiusKm] = useState(String(DEFAULT_ZONE_RADIUS_KM));
  const [locatingGps, setLocatingGps] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [busyZoneId, setBusyZoneId] = useState<string | null>(null);
  const [editingRadiusId, setEditingRadiusId] = useState<string | null>(null);
  const [editRadiusValue, setEditRadiusValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeCount = useMemo(
    () => zones.filter((z) => z.isActive).length,
    [zones]
  );

  const riderCountByZone = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of riders) {
      const key = (r.assignedZoneId || r.assignedZoneName || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [riders]);

  const filteredZones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return zones;
    return zones.filter(
      (z) =>
        z.name.toLowerCase().includes(q) ||
        z.id.toLowerCase().includes(q)
    );
  }, [zones, searchQuery]);

  const handleUseCurrentGps = () => {
    setFormError(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setFormError('Device GPS is not supported in this browser.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCenterLat(pos.coords.latitude.toFixed(6));
        setCenterLng(pos.coords.longitude.toFixed(6));
        setLocatingGps(false);
        onNotify('Auto-filled Center Latitude & Longitude from current device GPS.');
      },
      (err) => {
        setLocatingGps(false);
        setFormError(
          err.code === err.PERMISSION_DENIED
            ? 'GPS permission denied. Allow location access or enter Lat/Lng manually.'
            : 'Could not read current GPS location right now. Please retry or enter manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validated = validateDeliveryZoneDraft({
      name: zoneName,
      centerLat,
      centerLng,
      radiusKm,
      isActive: true,
    });

    if (!validated.ok) {
      setFormError(validated.error);
      return;
    }

    setAdding(true);
    try {
      const id = slugifyZoneId(
        validated.value.name,
        zones.map((z) => z.id)
      );
      const now = Date.now();
      const newZone: DeliveryZone = {
        id,
        name: validated.value.name,
        centerLat: validated.value.centerLat,
        centerLng: validated.value.centerLng,
        radiusKm: validated.value.radiusKm,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      await ownerSaveDeliveryZone(newZone);
      setZoneName('');
      setCenterLat('');
      setCenterLng('');
      setRadiusKm(String(DEFAULT_ZONE_RADIUS_KM));
      onNotify(
        `Added Delivery Zone "${newZone.name}" (${newZone.radiusKm} km radius, Active).`
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save delivery zone.'
      );
    } finally {
      setAdding(false);
    }
  };

  const handleToggleZoneActive = async (zone: DeliveryZone) => {
    setBusyZoneId(zone.id);
    try {
      const nextActive = !zone.isActive;
      await ownerPatchDeliveryZone(zone.id, { isActive: nextActive });
      onNotify(
        `Zone "${zone.name}" is now ${nextActive ? 'ACTIVE' : 'INACTIVE'}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to update zone status.'
      );
    } finally {
      setBusyZoneId(null);
    }
  };

  const handleSaveZoneRadius = async (zone: DeliveryZone) => {
    const clean = sanitizeZoneRadiusKm(editRadiusValue, zone.radiusKm);
    setBusyZoneId(zone.id);
    try {
      await ownerPatchDeliveryZone(zone.id, { radiusKm: clean });
      setEditingRadiusId(null);
      setEditRadiusValue('');
      onNotify(`Updated "${zone.name}" delivery radius to ${clean} km.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to update zone radius.'
      );
    } finally {
      setBusyZoneId(null);
    }
  };

  const handleDeleteZone = async (zone: DeliveryZone) => {
    setBusyZoneId(zone.id);
    try {
      await ownerDeleteDeliveryZone(zone.id);
      setConfirmDeleteId(null);
      onNotify(`Deleted delivery zone "${zone.name}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to delete delivery zone.'
      );
    } finally {
      setBusyZoneId(null);
    }
  };

  return (
    <section
      aria-label="Delivery Zones"
      data-testid="owner-delivery-zones-section"
      className="space-y-6"
    >
      {/* Add New Zone Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
              <Radar className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Delivery Zones — Add New Zone</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Add unlimited delivery zones (50+ supported) synced live in Firebase
              Realtime Database. Customers are automatically matched to the nearest
              Active zone at checkout.
            </p>
          </div>

          <button
            type="button"
            disabled={locatingGps}
            data-testid="zone-use-gps-btn"
            onClick={handleUseCurrentGps}
            className="min-h-[42px] px-4 rounded-xl bg-cyan-50 hover:bg-cyan-100 border border-cyan-300 text-cyan-950 font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <LocateFixed className="w-4 h-4 text-cyan-700 shrink-0" aria-hidden="true" />
            <span>
              {locatingGps ? 'Reading Device GPS…' : 'Use Current GPS Location'}
            </span>
          </button>
        </div>

        <form
          onSubmit={handleAddZone}
          data-testid="owner-add-zone-form"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div className="sm:col-span-2 lg:col-span-1">
            <label
              htmlFor="new-zone-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Zone Name
            </label>
            <input
              id="new-zone-name"
              data-testid="zone-name-input"
              type="text"
              required
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="e.g. Tolichowki, Manikonda"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-zone-lat"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Center Latitude
            </label>
            <input
              id="new-zone-lat"
              data-testid="zone-lat-input"
              type="number"
              step="any"
              required
              value={centerLat}
              onChange={(e) => setCenterLat(e.target.value)}
              placeholder="17.398400"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-zone-lng"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Center Longitude
            </label>
            <input
              id="new-zone-lng"
              data-testid="zone-lng-input"
              type="number"
              step="any"
              required
              value={centerLng}
              onChange={(e) => setCenterLng(e.target.value)}
              placeholder="78.414600"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-zone-radius"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Delivery Radius (km)
            </label>
            <input
              id="new-zone-radius"
              data-testid="zone-radius-input"
              type="number"
              min={0.2}
              max={100}
              step={0.1}
              required
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              placeholder="3"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-700"
            />
          </div>

          <button
            type="submit"
            disabled={adding}
            data-testid="zone-submit-btn"
            className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{adding ? 'Adding Zone…' : 'Add New Zone'}</span>
          </button>
        </form>

        {formError && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {formError}
          </p>
        )}
      </div>

      {/* Scrollable Saved Zones Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Saved Delivery Zones ({zones.length})
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              {activeCount} Active · {zones.length - activeCount} Inactive
            </p>
          </div>

          {zones.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved zones…"
                aria-label="Search saved delivery zones"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-700"
              />
            </div>
          )}
        </div>

        {filteredZones.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <MapPin className="w-8 h-8 text-slate-400 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-800">
              {zones.length === 0
                ? 'No delivery zones created yet.'
                : 'No zones match your search.'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {zones.length === 0
                ? 'Add your first zone above (e.g. Tolichowki or Manikonda) to enable multi-zone delivery.'
                : 'Try clearing the search box to see all saved zones.'}
            </p>
          </div>
        ) : (
          <div
            data-testid="owner-zones-list"
            className="max-h-[560px] overflow-y-auto pr-1 space-y-3 scroll-touch"
          >
            {filteredZones.map((zone) => {
              const busy = busyZoneId === zone.id;
              const isEditingRadius = editingRadiusId === zone.id;
              const assignedRidersCount =
                riderCountByZone.get(zone.id.toLowerCase()) ??
                riderCountByZone.get(zone.name.toLowerCase()) ??
                0;

              return (
                <article
                  key={zone.id}
                  data-testid={`owner-zone-item-${zone.id}`}
                  className={`rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                    zone.isActive
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-50/80 border-slate-200 opacity-85'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-base font-extrabold text-slate-900">
                        {zone.name}
                      </h4>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                          zone.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {zone.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-bold tabular-nums">
                        {zone.radiusKm} km radius
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                        · {assignedRidersCount}{' '}
                        {assignedRidersCount === 1 ? 'rider' : 'riders'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 font-mono tabular-nums">
                      Center GPS: {zone.centerLat.toFixed(6)}, {zone.centerLng.toFixed(6)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Active / Inactive Toggle Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={zone.isActive}
                      disabled={busy}
                      data-testid={`zone-toggle-${zone.id}`}
                      onClick={() => void handleToggleZoneActive(zone)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                        zone.isActive
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                      }`}
                    >
                      <span>{zone.isActive ? 'Active: ON' : 'Inactive: OFF'}</span>
                    </button>

                    {/* Edit Radius Inline Control */}
                    {isEditingRadius ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0.2}
                          max={100}
                          step={0.1}
                          aria-label={`Edit radius for ${zone.name}`}
                          data-testid={`zone-edit-radius-input-${zone.id}`}
                          value={editRadiusValue}
                          onChange={(e) => setEditRadiusValue(e.target.value)}
                          className="w-20 min-h-[38px] px-2.5 rounded-xl border border-blue-400 bg-white text-xs font-bold tabular-nums text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`zone-save-radius-btn-${zone.id}`}
                          onClick={() => void handleSaveZoneRadius(zone)}
                          className="min-h-[38px] px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingRadiusId(null);
                            setEditRadiusValue('');
                          }}
                          aria-label="Cancel editing radius"
                          className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={`zone-edit-radius-btn-${zone.id}`}
                        onClick={() => {
                          setEditingRadiusId(zone.id);
                          setEditRadiusValue(String(zone.radiusKm));
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit Radius</span>
                      </button>
                    )}

                    {/* Delete Zone */}
                    {confirmDeleteId === zone.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`zone-confirm-delete-btn-${zone.id}`}
                          onClick={() => void handleDeleteZone(zone)}
                          className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={`zone-delete-btn-${zone.id}`}
                        onClick={() => setConfirmDeleteId(zone.id)}
                        aria-label={`Delete zone ${zone.name}`}
                        className="min-h-[38px] px-2.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
