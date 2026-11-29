import React, { useState } from 'react';
import {
  Camera,
  Copy,
  History,
  MapPin,
  Phone,
  Plus,
  Radar,
  ShieldBan,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { DeliveryZone, Order, RiderRecord } from '../../types';
import {
  clearRiderCompletedHistory,
  ownerDeleteOrder,
  ownerDeleteRider,
  ownerPatchRider,
  ownerSaveRider,
} from '../../services/firebaseDb';
import { sanitizePhone10, sanitizeTextInput } from '../../utils/security';
import {
  formatRupees,
  formatTimestamp,
  getNextRiderId,
  getStatusLabel,
  isSafeImageDataUrl,
} from '../../utils/domain';
import { formatRelativeTime, isValidGeoPoint } from '../../utils/geo';
import {
  buildPhoneCallUrl,
  copyPhoneNumber,
  formatDisplayPhone10,
} from '../../utils/androidIntents';
import { computeRiderStats, getRiderCompletedOrders } from '../../utils/riderStats';
import { getOrderPaymentBadge } from '../../utils/payment';
import { formatFloorLiftSummary } from '../../utils/storeSettings';
import { formatOrderIdLabel } from '../../utils/orderSequence';
import { LiveFleetMap } from './LiveFleetMap';

interface RidersTabProps {
  riders: RiderRecord[];
  orders: Order[];
  deliveryZones?: DeliveryZone[];
  onNotify: (msg: string) => void;
}

export function RidersTab({
  riders,
  orders,
  deliveryZones = [],
  onNotify,
}: RidersTabProps) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [newRiderActive, setNewRiderActive] = useState(true);
  const [assignedZoneId, setAssignedZoneId] = useState('');
  const [updatingZoneRiderId, setUpdatingZoneRiderId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [zoomSelfie, setZoomSelfie] = useState<{
    name: string;
    id: string;
    src: string;
    time?: number | null;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [focusedRiderId, setFocusedRiderId] = useState<string | null>(null);
  const [historyRider, setHistoryRider] = useState<RiderRecord | null>(null);
  const [confirmClearHistoryRider, setConfirmClearHistoryRider] =
    useState<RiderRecord | null>(null);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);

  const nextId = getNextRiderId(riders);

  const handleConfirmClearRiderHistory = async (rider: RiderRecord) => {
    setClearingHistory(true);
    try {
      const res = await clearRiderCompletedHistory(orders, rider.id);
      setConfirmClearHistoryRider(null);
      if (res.deletedOrders === 0) {
        onNotify(`No completed orders to clear for ${rider.name} (${rider.id}).`);
      } else {
        onNotify(
          `Cleared ${res.deletedOrders} completed ${
            res.deletedOrders === 1 ? 'order' : 'orders'
          } for ${rider.name} (${rider.id}). Financial archive saved (${res.archiveId}).`
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to clear rider history.'
      );
    } finally {
      setClearingHistory(false);
    }
  };

  const handleDeleteIndividualOrder = async (orderId: string) => {
    setDeletingOrderId(orderId);
    try {
      await ownerDeleteOrder(orderId);
      setConfirmDeleteOrderId(null);
      onNotify(`Deleted order ${orderId}.`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to delete order.'
      );
    } finally {
      setDeletingOrderId(null);
    }
  };

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = sanitizeTextInput(name, 80);
    const digits = sanitizePhone10(mobile);
    const trimmedPassword = password.trim();

    if (trimmedName.length < 2) {
      setFormError('Enter rider full name.');
      return;
    }
    if (!/^\d{10}$/.test(digits)) {
      setFormError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (trimmedPassword.length < 4) {
      setFormError('Password must be at least 4 characters.');
      return;
    }

    const selectedZone =
      deliveryZones.find((z) => z.id === assignedZoneId) ?? null;
    if (deliveryZones.length > 0 && !selectedZone) {
      setFormError('Select a fixed Assigned Zone for this rider.');
      return;
    }

    setSaving(true);
    try {
      const id = getNextRiderId(riders);
      const record: RiderRecord = {
        id,
        name: trimmedName,
        mobile: digits,
        password: trimmedPassword,
        isActive: newRiderActive,
        isOnline: false,
        assignedZoneId: selectedZone?.id ?? null,
        assignedZoneName: selectedZone?.name ?? null,
        lastSelfie: null,
        dutyOnTime: null,
        createdAt: Date.now(),
      };
      await ownerSaveRider(record);
      setName('');
      setMobile('');
      setPassword('');
      setNewRiderActive(true);
      setAssignedZoneId('');
      onNotify(
        selectedZone
          ? `Added Rider ${trimmedName} (${id}) locked to Zone: ${selectedZone.name}.`
          : `Added Rider ${trimmedName} with ID ${id}.`
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to create rider.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAssignRiderZone = async (rider: RiderRecord, nextZoneId: string) => {
    const selectedZone = deliveryZones.find((z) => z.id === nextZoneId) ?? null;
    setUpdatingZoneRiderId(rider.id);
    try {
      await ownerPatchRider(rider.id, {
        assignedZoneId: selectedZone?.id ?? null,
        assignedZoneName: selectedZone?.name ?? null,
      });
      onNotify(
        selectedZone
          ? `Locked Rider ${rider.name} (${rider.id}) to Zone: ${selectedZone.name}.`
          : `Cleared assigned zone for Rider ${rider.name} (${rider.id}).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to update rider zone.'
      );
    } finally {
      setUpdatingZoneRiderId(null);
    }
  };

  const handleToggleActive = async (rider: RiderRecord) => {
    try {
      const nextActive = !rider.isActive;
      await ownerPatchRider(rider.id, {
        isActive: nextActive,
        ...(nextActive ? {} : { isOnline: false }),
      });
      onNotify(
        nextActive
          ? `Unblocked Rider ${rider.name} (${rider.id}).`
          : `Blocked Rider ${rider.name} (${rider.id}).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to update rider status.'
      );
    }
  };

  const handleDeleteRider = async (rider: RiderRecord) => {
    try {
      await ownerDeleteRider(rider.id);
      setConfirmDeleteId(null);
      onNotify(`Removed Rider ${rider.name} (${rider.id}).`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to remove rider.'
      );
    }
  };

  return (
    <section aria-label="Riders and Live Duty" className="space-y-6">
      {/* Embedded Live Fleet Map for all Duty-ON riders */}
      <LiveFleetMap
        riders={riders}
        focusedRiderId={focusedRiderId}
        onFocusRider={setFocusedRiderId}
      />

      {/* Manage Riders — Register Rider with Fixed Assigned Zone */}
      <div
        data-testid="owner-manage-riders-section"
        className="bg-white rounded-2xl border border-slate-200 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Manage Riders — Add Delivery Rider
            </h2>
            <p className="text-xs text-slate-500">
              Next auto-assigned Rider ID:{' '}
              <strong className="font-mono text-blue-700">{nextId}</strong> · Each rider
              is strictly locked to their Assigned Zone.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddRider}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label
              htmlFor="new-rider-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Rider Name
            </label>
            <input
              id="new-rider-name"
              data-testid="new-rider-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mohammed Imran"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-rider-mobile"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Phone Number (10 Digits)
            </label>
            <input
              id="new-rider-mobile"
              data-testid="new-rider-mobile-input"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              value={mobile}
              onChange={(e) =>
                setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
              }
              placeholder="9848012345"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-rider-password"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Login Password
            </label>
            <input
              id="new-rider-password"
              data-testid="new-rider-password-input"
              type="text"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 4 characters"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label
              htmlFor="new-rider-zone"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Assigned Zone
            </label>
            <select
              id="new-rider-zone"
              data-testid="new-rider-zone-select"
              required={deliveryZones.length > 0}
              value={assignedZoneId}
              onChange={(e) => setAssignedZoneId(e.target.value)}
              className="w-full min-h-[44px] pl-3 pr-8 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-700"
            >
              <option value="">
                {deliveryZones.length === 0
                  ? 'Create a Delivery Zone first'
                  : 'Select Assigned Zone…'}
              </option>
              {deliveryZones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name} ({zone.radiusKm} km{zone.isActive ? '' : ' · Inactive'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="new-rider-status"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Status
            </label>
            <select
              id="new-rider-status"
              data-testid="new-rider-status-select"
              value={newRiderActive ? 'active' : 'inactive'}
              onChange={(e) => setNewRiderActive(e.target.value === 'active')}
              className="w-full min-h-[44px] pl-3 pr-8 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-700"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            data-testid="add-rider-submit-btn"
            className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Adding…' : `Add ${nextId}`}</span>
          </button>
        </form>

        {formError && (
          <p role="alert" className="text-xs text-red-600 font-semibold mt-2">
            {formError}
          </p>
        )}
      </div>

      {/* Live Riders & Duty Selfie Directory */}
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 mb-3">
          Riders &amp; Live Duty Selfies ({riders.length})
        </h2>

        {riders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
            <p className="font-semibold text-slate-900">No riders added yet.</p>
            <p className="text-sm text-slate-500 mt-1">
              Add your first rider above to generate ID DD001 and enable live
              order dispatch.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {riders.map((rider) => {
              const hasSelfie = isSafeImageDataUrl(rider.lastSelfie);
              const stats = computeRiderStats(orders, rider.id);
              const completedCount = getRiderCompletedOrders(orders, rider.id).length;

              return (
                <article
                  key={rider.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    {hasSelfie ? (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomSelfie({
                            name: rider.name,
                            id: rider.id,
                            src: rider.lastSelfie!,
                            time: rider.dutyOnTime,
                          })
                        }
                        aria-label={`View full duty selfie for ${rider.name}`}
                        className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-200 shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                      >
                        <img
                          src={rider.lastSelfie!}
                          alt={`${rider.name} duty selfie`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="w-20 h-20 rounded-2xl bg-slate-100 text-slate-400 flex flex-col items-center justify-center shrink-0 text-[11px] font-medium text-center p-1">
                        <Camera className="w-5 h-5 mb-1" aria-hidden="true" />
                        <span>No Selfie</span>
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700">
                          {rider.id}
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            !rider.isActive
                              ? 'text-red-600'
                              : rider.isOnline
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {!rider.isActive
                            ? 'Blocked'
                            : rider.isOnline
                              ? 'Duty ON'
                              : 'Duty OFF'}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                        {rider.name}
                      </h3>
                      <p className="text-xs text-slate-600 tabular-nums mt-0.5">
                        Mobile: {rider.mobile} · Pass: {rider.password}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Duty Check-In: {formatTimestamp(rider.dutyOnTime)}
                      </p>
                      {rider.isOnline && (
                        <p className="text-xs font-semibold text-cyan-700 mt-0.5 tabular-nums">
                          Live GPS:{' '}
                          {isValidGeoPoint(rider.liveLocation)
                            ? formatRelativeTime(rider.liveLocation.updatedAt)
                            : 'Waiting for rider GPS…'}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          data-testid={`owner-rider-zone-badge-${rider.id}`}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${
                            rider.assignedZoneName
                              ? 'bg-blue-50 border-blue-200 text-blue-900'
                              : 'bg-amber-50 border-amber-300 text-amber-900'
                          }`}
                        >
                          <Radar className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>
                            Assigned Zone: {rider.assignedZoneName || 'Unassigned'}
                          </span>
                        </span>

                        {deliveryZones.length > 0 && (
                          <select
                            aria-label={`Change assigned zone for ${rider.name}`}
                            data-testid={`owner-rider-zone-select-${rider.id}`}
                            disabled={updatingZoneRiderId === rider.id}
                            value={rider.assignedZoneId ?? ''}
                            onChange={(e) =>
                              void handleAssignRiderZone(rider, e.target.value)
                            }
                            className="min-h-[30px] pl-2 pr-6 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-blue-700 disabled:opacity-60"
                          >
                            <option value="">Change Zone…</option>
                            {deliveryZones.map((zone) => (
                              <option key={zone.id} value={zone.id}>
                                {zone.name} ({zone.radiusKm} km)
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Rider-wise Performance & COD Cash Summary */}
                  <div
                    data-testid={`owner-rider-stats-${rider.id}`}
                    className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center"
                  >
                    <div>
                      <p className="text-[10px] font-semibold text-slate-500 uppercase">
                        Assigned
                      </p>
                      <p className="font-display text-base font-extrabold text-slate-900 tabular-nums">
                        {stats.assignedCount}
                      </p>
                    </div>
                    <div className="border-x border-slate-200">
                      <p className="text-[10px] font-semibold text-slate-500 uppercase">
                        Delivered
                      </p>
                      <p className="font-display text-base font-extrabold text-emerald-700 tabular-nums">
                        {stats.totalDeliveredCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-slate-500 uppercase">
                        COD Cash
                      </p>
                      <p className="font-display text-base font-extrabold text-blue-800 tabular-nums">
                        {formatRupees(stats.totalCodCashCollected)}
                      </p>
                    </div>
                  </div>

                  {/* Rider History & Clear History (Owner-only) */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid={`owner-rider-history-btn-${rider.id}`}
                      onClick={() => {
                        setConfirmDeleteOrderId(null);
                        setHistoryRider(rider);
                      }}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Order History ({stats.assignedCount})</span>
                    </button>
                    <button
                      type="button"
                      disabled={completedCount === 0}
                      data-testid={`owner-clear-rider-history-btn-${rider.id}`}
                      onClick={() => setConfirmClearHistoryRider(rider)}
                      className="min-h-[38px] px-3 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Clear History ({completedCount})</span>
                    </button>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {rider.isOnline && isValidGeoPoint(rider.liveLocation) && (
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedRiderId(rider.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="min-h-[40px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Focus Map</span>
                        </button>
                      )}
                      <a
                        href={buildPhoneCallUrl(rider.mobile)}
                        className="min-h-[40px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-bold tabular-nums flex items-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                        <span>Call {formatDisplayPhone10(rider.mobile)}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => void copyPhoneNumber(rider.mobile, onNotify)}
                        aria-label={`Copy phone number for ${rider.name}`}
                        className="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                        <span>Copy Number</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleActive(rider)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                          rider.isActive
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-900'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {rider.isActive ? (
                          <>
                            <ShieldBan className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Block Rider</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>
                    </div>

                    {confirmDeleteId === rider.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDeleteRider(rider)}
                          className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rider.id)}
                        aria-label={`Delete rider ${rider.name}`}
                        className="min-h-[40px] px-2.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center cursor-pointer"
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

      {/* Selfie Lightbox */}
      {zoomSelfie && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rider Duty Selfie Preview"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="font-display font-bold text-slate-900">
                  {zoomSelfie.name} ({zoomSelfie.id})
                </p>
                <p className="text-xs text-slate-500">
                  Duty ON: {formatTimestamp(zoomSelfie.time)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomSelfie(null)}
                aria-label="Close selfie preview"
                className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomSelfie.src}
              alt={`${zoomSelfie.name} live duty selfie`}
              className="w-full aspect-square object-cover"
            />
          </div>
        </div>
      )}

      {/* Owner-only Rider Order History Modal */}
      {historyRider && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Order history for ${historyRider.name}`}
          data-testid="owner-rider-history-modal"
        >
          <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {historyRider.name} ({historyRider.id}) — Order History
                </h3>
                <p className="text-xs text-slate-500">
                  Owner can inspect or delete individual orders with confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryRider(null)}
                aria-label="Close rider order history"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
              {(() => {
                const riderOrders = orders
                  .filter((o) => o.assignedRiderId === historyRider.id)
                  .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
                if (riderOrders.length === 0) {
                  return (
                    <p className="text-sm text-slate-500 text-center py-8">
                      No orders assigned to {historyRider.name} yet.
                    </p>
                  );
                }
                return riderOrders.map((ord) => {
                  const badge = getOrderPaymentBadge(ord);
                  const floorSummary = formatFloorLiftSummary(ord);
                  return (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 font-semibold tabular-nums flex flex-wrap items-center gap-1.5">
                            <span
                              data-testid={`owner-history-order-id-${ord.id}`}
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 font-display font-extrabold text-xs"
                            >
                              {formatOrderIdLabel(ord)}
                            </span>
                            <span>· {formatTimestamp(ord.createdAt)}</span>
                          </p>
                          <p className="text-sm font-bold text-slate-900 truncate mt-1">
                            {ord.customerName} · {getStatusLabel(ord.status)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-display text-base font-extrabold text-blue-800 tabular-nums">
                            {formatRupees(ord.totalAmount)}
                          </p>
                          <span
                            className={`inline-block text-[10px] font-extrabold px-2 py-0.5 rounded ${
                              badge.kind === 'upi_pending'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {badge.label}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700">
                        {ord.items.map((i) => `${i.quantity} × ${i.name}`).join(' · ')}
                      </p>
                      {floorSummary && (
                        <p className="text-[11px] font-semibold text-slate-600">
                          Floor &amp; Lift: {floorSummary}
                        </p>
                      )}
                      <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                        {confirmDeleteOrderId === ord.id ? (
                          <>
                            <span className="text-xs font-semibold text-red-700">
                              Delete this order?
                            </span>
                            <button
                              type="button"
                              disabled={deletingOrderId === ord.id}
                              onClick={() => void handleDeleteIndividualOrder(ord.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                            >
                              {deletingOrderId === ord.id ? 'Deleting…' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrderId(null)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOrderId(ord.id)}
                            className="min-h-[34px] px-2.5 rounded-lg text-red-600 hover:bg-red-50 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Delete Order</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Owner-only Clear Rider History Confirmation Modal */}
      {confirmClearHistoryRider && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm clear rider history"
          data-testid="owner-clear-rider-history-modal"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-red-200 p-5 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Clear Completed History for {confirmClearHistoryRider.name}?
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed">
              This will archive financial totals to Firebase backups and permanently clear
              all <strong>Delivered</strong> and <strong>Rejected</strong> orders for{' '}
              <strong>
                {confirmClearHistoryRider.name} ({confirmClearHistoryRider.id})
              </strong>
              . Active or pending deliveries will NOT be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => setConfirmClearHistoryRider(null)}
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingHistory}
                data-testid="confirm-clear-rider-history-btn"
                onClick={() =>
                  void handleConfirmClearRiderHistory(confirmClearHistoryRider)
                }
                className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm cursor-pointer disabled:opacity-60"
              >
                {clearingHistory ? 'Archiving & Clearing…' : 'Confirm Clear History'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
