import type { DeliveryZone, GeoPoint, Order, RiderRecord } from '../types';
import { calculateHaversineKm, isValidGeoPoint, TOLICHOWKI_CENTER } from './geo';

export const DEFAULT_ZONE_RADIUS_KM = 3;
export const OUTSIDE_ACTIVE_ZONES_MESSAGE =
  'Sorry, we currently deliver only within our active service zones.';
export const RIDER_OUTSIDE_ZONE_BANNER =
  'You are outside your assigned delivery zone. Return to your zone to receive orders.';

export interface DeliveryZoneDraft {
  name: string;
  centerLat: number | string;
  centerLng: number | string;
  radiusKm?: number | string;
  isActive?: boolean;
}

export type DeliveryZoneValidationResult =
  | {
      ok: true;
      value: {
        name: string;
        centerLat: number;
        centerLng: number;
        radiusKm: number;
        isActive: boolean;
      };
    }
  | { ok: false; error: string };

export function sanitizeZoneName(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

export function sanitizeZoneRadiusKm(
  raw: unknown,
  fallback: number = DEFAULT_ZONE_RADIUS_KM
): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(Math.min(100, Math.max(0.2, num)) * 10) / 10;
}

export function slugifyZoneId(
  name: string,
  existingIds?: Iterable<string>
): string {
  const base =
    sanitizeZoneName(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'zone';

  if (!existingIds) return base;
  const taken = new Set(Array.from(existingIds, (id) => id.toLowerCase()));
  if (!taken.has(base)) return base;

  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export function validateDeliveryZoneDraft(
  draft: DeliveryZoneDraft
): DeliveryZoneValidationResult {
  const name = sanitizeZoneName(draft.name);
  if (name.length < 2) {
    return { ok: false, error: 'Enter a valid Zone Name (e.g. Tolichowki, Manikonda).' };
  }

  const lat = Number(draft.centerLat);
  const lng = Number(draft.centerLng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return {
      ok: false,
      error: 'Enter valid Center Latitude (-90 to 90) and Center Longitude (-180 to 180).',
    };
  }

  const rawRadius =
    draft.radiusKm === undefined || draft.radiusKm === ''
      ? DEFAULT_ZONE_RADIUS_KM
      : Number(draft.radiusKm);
  if (!Number.isFinite(rawRadius) || rawRadius < 0.2 || rawRadius > 100) {
    return {
      ok: false,
      error: 'Delivery Radius must be between 0.2 km and 100 km.',
    };
  }

  return {
    ok: true,
    value: {
      name,
      centerLat: Number(lat.toFixed(6)),
      centerLng: Number(lng.toFixed(6)),
      radiusKm: Math.round(rawRadius * 10) / 10,
      isActive: draft.isActive !== false,
    },
  };
}

export function normalizeDeliveryZonesMap(
  raw: Record<string, Partial<DeliveryZone>> | null | undefined
): DeliveryZone[] {
  if (!raw || typeof raw !== 'object') return [];
  const list: DeliveryZone[] = [];
  for (const [key, item] of Object.entries(raw)) {
    if (!item || typeof item !== 'object') continue;
    const lat = Number(item.centerLat);
    const lng = Number(item.centerLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const name = sanitizeZoneName(String(item.name || key));
    if (!name) continue;
    list.push({
      id: item.id || key,
      name,
      centerLat: Number(lat.toFixed(6)),
      centerLng: Number(lng.toFixed(6)),
      radiusKm: sanitizeZoneRadiusKm(item.radiusKm, DEFAULT_ZONE_RADIUS_KM),
      isActive: item.isActive !== false,
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : 0,
      updatedAt:
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : undefined,
    });
  }
  return list.sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function createDefaultTolichowkiZone(
  centerLat: number = TOLICHOWKI_CENTER.lat,
  centerLng: number = TOLICHOWKI_CENTER.lng,
  radiusKm: number = DEFAULT_ZONE_RADIUS_KM,
  nowMs: number = Date.now()
): DeliveryZone {
  return {
    id: 'tolichowki',
    name: 'Tolichowki',
    centerLat: Number(centerLat.toFixed(6)),
    centerLng: Number(centerLng.toFixed(6)),
    radiusKm: sanitizeZoneRadiusKm(radiusKm, DEFAULT_ZONE_RADIUS_KM),
    isActive: true,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

export interface MultiZoneCheckResult {
  withinAnyActiveZone: boolean;
  blocked: boolean;
  activeZoneCount: number;
  matchedZone: DeliveryZone | null;
  matchedZoneId: string | null;
  matchedZoneName: string | null;
  nearestZone: DeliveryZone | null;
  distanceKm: number;
  maxRadiusKm: number;
  formattedDistance: string;
  modalMessage: string;
}

/**
 * Checks a customer's GPS coordinate (or selected map pin) against all Active delivery zones
 * using the Haversine distance formula.
 * - If inside one or more active zones, returns the nearest matching active zone.
 * - If outside all active zones (or zero active zones exist), blocks checkout with the exact notice.
 */
export function evaluateCustomerAgainstZones(
  point: GeoPoint,
  zones: DeliveryZone[]
): MultiZoneCheckResult {
  const activeZones = zones.filter(
    (z) =>
      z.isActive !== false &&
      isValidGeoPoint({ lat: z.centerLat, lng: z.centerLng }) &&
      Number.isFinite(z.radiusKm) &&
      z.radiusKm > 0
  );

  let matchedZone: DeliveryZone | null = null;
  let matchedRawDistance = Infinity;
  let nearestZone: DeliveryZone | null = null;
  let nearestRawDistance = Infinity;

  for (const zone of activeZones) {
    const dist = calculateHaversineKm(
      zone.centerLat,
      zone.centerLng,
      point.lat,
      point.lng
    );

    if (dist < nearestRawDistance) {
      nearestRawDistance = dist;
      nearestZone = zone;
    }

    if (dist <= zone.radiusKm && dist < matchedRawDistance) {
      matchedRawDistance = dist;
      matchedZone = zone;
    }
  }

  if (matchedZone) {
    const distanceKm = Math.round(matchedRawDistance * 100) / 100;
    return {
      withinAnyActiveZone: true,
      blocked: false,
      activeZoneCount: activeZones.length,
      matchedZone,
      matchedZoneId: matchedZone.id,
      matchedZoneName: matchedZone.name,
      nearestZone: matchedZone,
      distanceKm,
      maxRadiusKm: matchedZone.radiusKm,
      formattedDistance: `${distanceKm.toFixed(2)} km`,
      modalMessage: '',
    };
  }

  const distanceKm = Number.isFinite(nearestRawDistance)
    ? Math.round(nearestRawDistance * 100) / 100
    : 0;
  const maxRadiusKm = nearestZone?.radiusKm ?? DEFAULT_ZONE_RADIUS_KM;

  return {
    withinAnyActiveZone: false,
    blocked: true,
    activeZoneCount: activeZones.length,
    matchedZone: null,
    matchedZoneId: null,
    matchedZoneName: null,
    nearestZone,
    distanceKm,
    maxRadiusKm,
    formattedDistance: Number.isFinite(nearestRawDistance)
      ? `${distanceKm.toFixed(2)} km`
      : '—',
    modalMessage: OUTSIDE_ACTIVE_ZONES_MESSAGE,
  };
}

function normalizeZoneCompare(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Resolves a rider's fixed Owner-assigned DeliveryZone from the live DeliveryZones list.
 */
export function resolveRiderAssignedZone(
  rider: Pick<RiderRecord, 'assignedZoneId' | 'assignedZoneName'> | null | undefined,
  zones: DeliveryZone[]
): DeliveryZone | null {
  if (!rider) return null;
  const targetId = normalizeZoneCompare(rider.assignedZoneId);
  const targetName = normalizeZoneCompare(rider.assignedZoneName);
  if (!targetId && !targetName) return null;

  if (targetId) {
    const byId = zones.find((z) => normalizeZoneCompare(z.id) === targetId);
    if (byId) return byId;
  }
  if (targetName) {
    const byName = zones.find((z) => normalizeZoneCompare(z.name) === targetName);
    if (byName) return byName;
  }
  return null;
}

/**
 * Strict zone-lock matching between an Order and a Rider's Owner-assigned zone.
 * - If the rider has an assigned zone, ONLY orders tagged with that exact zone match.
 * - If the order is tagged with a zone and the rider has no assigned zone, returns false.
 * - Only untagged legacy orders match an unassigned rider (backward compatibility).
 */
export function doesOrderMatchRiderZone(
  order: Pick<Order, 'deliveryZoneId' | 'deliveryZoneName'>,
  rider: Pick<RiderRecord, 'assignedZoneId' | 'assignedZoneName'> | null | undefined
): boolean {
  if (!rider) return false;
  const riderZoneId = normalizeZoneCompare(rider.assignedZoneId);
  const riderZoneName = normalizeZoneCompare(rider.assignedZoneName);
  const orderZoneId = normalizeZoneCompare(order.deliveryZoneId);
  const orderZoneName = normalizeZoneCompare(order.deliveryZoneName);

  const riderHasZone = Boolean(riderZoneId || riderZoneName);
  const orderHasZone = Boolean(orderZoneId || orderZoneName);

  if (riderHasZone) {
    if (!orderHasZone) return false;
    if (riderZoneId && orderZoneId && riderZoneId === orderZoneId) return true;
    if (riderZoneName && orderZoneName && riderZoneName === orderZoneName) return true;
    return false;
  }

  // Rider has no assigned zone yet: never allow seeing/accepting zone-tagged orders
  return !orderHasZone;
}

export interface RiderGeoFenceStatus {
  hasAssignedZone: boolean;
  assignedZone: DeliveryZone | null;
  assignedZoneLabel: string | null;
  hasGps: boolean;
  insideZone: boolean;
  outsideZone: boolean;
  distanceKm: number | null;
  radiusKm: number | null;
  bannerMessage: string | null;
}

/**
 * Checks a rider's live phone GPS against their Owner-assigned delivery zone center & radius.
 * When the rider physically leaves their assigned zone radius, returns outsideZone=true
 * and the exact geo-fence alert banner so order alerts are automatically paused/muted.
 */
export function checkRiderGeoFence(
  riderCoords: GeoPoint | null | undefined,
  rider: Pick<RiderRecord, 'assignedZoneId' | 'assignedZoneName'> | null | undefined,
  zones: DeliveryZone[]
): RiderGeoFenceStatus {
  const assignedZone = resolveRiderAssignedZone(rider, zones);
  const assignedZoneLabel =
    assignedZone?.name ?? (rider?.assignedZoneName?.trim() || null);
  const hasGps = isValidGeoPoint(riderCoords);

  if (!assignedZone) {
    return {
      hasAssignedZone: Boolean(assignedZoneLabel),
      assignedZone: null,
      assignedZoneLabel,
      hasGps,
      insideZone: true,
      outsideZone: false,
      distanceKm: null,
      radiusKm: null,
      bannerMessage: null,
    };
  }

  if (!hasGps || !riderCoords) {
    return {
      hasAssignedZone: true,
      assignedZone,
      assignedZoneLabel: assignedZone.name,
      hasGps: false,
      insideZone: true,
      outsideZone: false,
      distanceKm: null,
      radiusKm: assignedZone.radiusKm,
      bannerMessage: null,
    };
  }

  const rawDistance = calculateHaversineKm(
    assignedZone.centerLat,
    assignedZone.centerLng,
    riderCoords.lat,
    riderCoords.lng
  );
  const distanceKm = Math.round(rawDistance * 100) / 100;
  const insideZone = rawDistance <= assignedZone.radiusKm;
  const outsideZone = !insideZone;

  return {
    hasAssignedZone: true,
    assignedZone,
    assignedZoneLabel: assignedZone.name,
    hasGps: true,
    insideZone,
    outsideZone,
    distanceKm,
    radiusKm: assignedZone.radiusKm,
    bannerMessage: outsideZone ? RIDER_OUTSIDE_ZONE_BANNER : null,
  };
}
