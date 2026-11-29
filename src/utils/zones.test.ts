import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeliveryZone, Order, RiderRecord } from '../types';
import {
  checkRiderGeoFence,
  doesOrderMatchRiderZone,
  evaluateCustomerAgainstZones,
  normalizeDeliveryZonesMap,
  OUTSIDE_ACTIVE_ZONES_MESSAGE,
  RIDER_OUTSIDE_ZONE_BANNER,
  slugifyZoneId,
  validateDeliveryZoneDraft,
} from './zones';
import { pickBestOnlineRiderForAutoAssign } from './storeSettings';

const TOLICHOWKI: DeliveryZone = {
  id: 'tolichowki',
  name: 'Tolichowki',
  centerLat: 17.3984,
  centerLng: 78.4146,
  radiusKm: 3,
  isActive: true,
  createdAt: 1000,
};

const MANIKONDA: DeliveryZone = {
  id: 'manikonda',
  name: 'Manikonda',
  centerLat: 17.405,
  centerLng: 78.382,
  radiusKm: 2.5,
  isActive: true,
  createdAt: 2000,
};

const INACTIVE_GACHIBOWLI: DeliveryZone = {
  id: 'gachibowli',
  name: 'Gachibowli',
  centerLat: 17.4401,
  centerLng: 78.3489,
  radiusKm: 4,
  isActive: false,
  createdAt: 3000,
};

test('validateDeliveryZoneDraft defaults radius to 3 km and rejects invalid coordinates', () => {
  const valid = validateDeliveryZoneDraft({
    name: '  Manikonda  ',
    centerLat: '17.405',
    centerLng: '78.382',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.name, 'Manikonda');
    assert.equal(valid.value.radiusKm, 3);
    assert.equal(valid.value.isActive, true);
  }

  const badLat = validateDeliveryZoneDraft({
    name: 'Invalid',
    centerLat: 120,
    centerLng: 78.3,
    radiusKm: 3,
  });
  assert.equal(badLat.ok, false);
});

test('slugifyZoneId handles unlimited 50+ zones with unique keys', () => {
  const existing: string[] = [];
  for (let i = 1; i <= 55; i++) {
    const id = slugifyZoneId(`Zone ${i}`, existing);
    assert.equal(existing.includes(id), false);
    existing.push(id);
  }
  assert.equal(existing.length, 55);
  assert.equal(slugifyZoneId('Tolichowki', ['tolichowki']), 'tolichowki_2');
});

test('evaluateCustomerAgainstZones matches nearest active zone across 50+ zones and blocks inactive or far pins', () => {
  // Build 55 active zones + 1 inactive zone to confirm unlimited scale
  const manyZones: DeliveryZone[] = [TOLICHOWKI, MANIKONDA, INACTIVE_GACHIBOWLI];
  for (let i = 0; i < 52; i++) {
    manyZones.push({
      id: `extra_zone_${i}`,
      name: `Area ${i + 1}`,
      centerLat: 18.0 + i * 0.1,
      centerLng: 79.0 + i * 0.1,
      radiusKm: 3,
      isActive: true,
      createdAt: 4000 + i,
    });
  }

  // Customer inside Manikonda
  const inManikonda = evaluateCustomerAgainstZones(
    { lat: 17.406, lng: 78.383 },
    manyZones
  );
  assert.equal(inManikonda.withinAnyActiveZone, true);
  assert.equal(inManikonda.blocked, false);
  assert.equal(inManikonda.matchedZoneName, 'Manikonda');
  assert.equal(inManikonda.matchedZoneId, 'manikonda');

  // Customer inside INACTIVE Gachibowli zone must be blocked
  const inInactive = evaluateCustomerAgainstZones(
    { lat: 17.4401, lng: 78.3489 },
    manyZones
  );
  assert.equal(inInactive.withinAnyActiveZone, false);
  assert.equal(inInactive.blocked, true);
  assert.equal(inInactive.modalMessage, OUTSIDE_ACTIVE_ZONES_MESSAGE);

  // Customer far outside all active zones must be blocked with exact message
  const farAway = evaluateCustomerAgainstZones(
    { lat: 17.7, lng: 78.7 },
    manyZones
  );
  assert.equal(farAway.withinAnyActiveZone, false);
  assert.equal(farAway.blocked, true);
  assert.equal(
    farAway.modalMessage,
    'Sorry, we currently deliver only within our active service zones.'
  );
});

test('doesOrderMatchRiderZone strictly locks riders to their Owner-assigned zone', () => {
  const manikondaRider: Pick<RiderRecord, 'assignedZoneId' | 'assignedZoneName'> = {
    assignedZoneId: 'manikonda',
    assignedZoneName: 'Manikonda',
  };
  const tolichowkiOrder: Pick<Order, 'deliveryZoneId' | 'deliveryZoneName'> = {
    deliveryZoneId: 'tolichowki',
    deliveryZoneName: 'Tolichowki',
  };
  const manikondaOrder: Pick<Order, 'deliveryZoneId' | 'deliveryZoneName'> = {
    deliveryZoneId: 'manikonda',
    deliveryZoneName: 'Manikonda',
  };

  assert.equal(doesOrderMatchRiderZone(manikondaOrder, manikondaRider), true);
  assert.equal(doesOrderMatchRiderZone(tolichowkiOrder, manikondaRider), false);
  // Rider locked to a zone cannot view untagged orders
  assert.equal(doesOrderMatchRiderZone({}, manikondaRider), false);
  // Unassigned rider cannot poach zone-tagged orders
  assert.equal(doesOrderMatchRiderZone(manikondaOrder, {}), false);
});

test('checkRiderGeoFence triggers alert banner when a Manikonda rider enters Tolichowki', () => {
  const manikondaRider = {
    assignedZoneId: 'manikonda',
    assignedZoneName: 'Manikonda',
  };

  // Rider physically inside Manikonda (~0.15 km from center)
  const inside = checkRiderGeoFence(
    { lat: 17.406, lng: 78.383 },
    manikondaRider,
    [TOLICHOWKI, MANIKONDA]
  );
  assert.equal(inside.hasAssignedZone, true);
  assert.equal(inside.insideZone, true);
  assert.equal(inside.outsideZone, false);
  assert.equal(inside.bannerMessage, null);

  // Manikonda rider physically enters Tolichowki (~3.53 km from Manikonda center, radius is 2.5 km)
  const outside = checkRiderGeoFence(
    { lat: 17.3984, lng: 78.4146 },
    manikondaRider,
    [TOLICHOWKI, MANIKONDA]
  );
  assert.equal(outside.hasAssignedZone, true);
  assert.equal(outside.insideZone, false);
  assert.equal(outside.outsideZone, true);
  assert.equal(outside.bannerMessage, RIDER_OUTSIDE_ZONE_BANNER);
});

test('pickBestOnlineRiderForAutoAssign respects assigned zone and live rider geo-fence', () => {
  const riders: RiderRecord[] = [
    {
      id: 'DD001',
      name: 'Tolichowki Rider',
      mobile: '9848000001',
      password: 'pass',
      isActive: true,
      isOnline: true,
      assignedZoneId: 'tolichowki',
      assignedZoneName: 'Tolichowki',
      liveLocation: { lat: 17.3984, lng: 78.4146, updatedAt: Date.now() },
      createdAt: 1,
    },
    {
      id: 'DD002',
      name: 'Manikonda Rider OutOfZone',
      mobile: '9848000002',
      password: 'pass',
      isActive: true,
      isOnline: true,
      assignedZoneId: 'manikonda',
      assignedZoneName: 'Manikonda',
      // Physically outside Manikonda (in Tolichowki)
      liveLocation: { lat: 17.3984, lng: 78.4146, updatedAt: Date.now() },
      createdAt: 2,
    },
    {
      id: 'DD003',
      name: 'Manikonda Rider InZone',
      mobile: '9848000003',
      password: 'pass',
      isActive: true,
      isOnline: true,
      assignedZoneId: 'manikonda',
      assignedZoneName: 'Manikonda',
      liveLocation: { lat: 17.4055, lng: 78.3825, updatedAt: Date.now() },
      createdAt: 3,
    },
  ];

  const pickedForManikonda = pickBestOnlineRiderForAutoAssign(
    riders,
    [],
    { deliveryZoneId: 'manikonda', deliveryZoneName: 'Manikonda' },
    [TOLICHOWKI, MANIKONDA]
  );
  assert.equal(pickedForManikonda?.id, 'DD003');

  const pickedForTolichowki = pickBestOnlineRiderForAutoAssign(
    riders,
    [],
    { deliveryZoneId: 'tolichowki', deliveryZoneName: 'Tolichowki' },
    [TOLICHOWKI, MANIKONDA]
  );
  assert.equal(pickedForTolichowki?.id, 'DD001');
});

test('normalizeDeliveryZonesMap sorts active zones first and alphabetically', () => {
  const normalized = normalizeDeliveryZonesMap({
    b: { name: 'Manikonda', centerLat: 17.405, centerLng: 78.382, radiusKm: 3, isActive: true },
    a: { name: 'Gachibowli', centerLat: 17.44, centerLng: 78.35, radiusKm: 3, isActive: false },
    c: { name: 'Attapur', centerLat: 17.36, centerLng: 78.43, radiusKm: 4, isActive: true },
  });
  assert.deepEqual(
    normalized.map((z) => z.name),
    ['Attapur', 'Manikonda', 'Gachibowli']
  );
});
