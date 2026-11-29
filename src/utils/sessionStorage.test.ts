import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearSavedCustomerLocation,
  CUSTOMER_VERIFIED_LOCATION_STORAGE_KEY,
  hasCustomerAddressChanged,
  loadSavedCustomerLocation,
  saveVerifiedCustomerLocation,
  type StorageLike,
} from './sessionStorage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

test('saveVerifiedCustomerLocation persists GPS, address, and matched zone and loads cleanly', () => {
  const storage = createMemoryStorage();
  const saved = saveVerifiedCustomerLocation(
    {
      lat: 17.39944123,
      lng: 78.40746199,
      address: '  Flat 204, Green View Apartments, Tolichowki  ',
      deliveryZoneId: 'tolichowki',
      deliveryZoneName: 'Tolichowki',
      areaName: 'Tolichowki, Hyderabad',
    },
    storage,
    1700000000000
  );

  assert.ok(saved);
  assert.equal(saved.lat, 17.399441);
  assert.equal(saved.lng, 78.407462);
  assert.equal(saved.address, 'Flat 204, Green View Apartments, Tolichowki');
  assert.equal(saved.deliveryZoneId, 'tolichowki');
  assert.equal(saved.deliveryZoneName, 'Tolichowki');
  assert.equal(saved.verifiedAt, 1700000000000);

  const loaded = loadSavedCustomerLocation(storage);
  assert.deepEqual(loaded, saved);

  clearSavedCustomerLocation(storage);
  assert.equal(loadSavedCustomerLocation(storage), null);
});

test('loadSavedCustomerLocation rejects corrupted or out-of-range coordinates', () => {
  const storage = createMemoryStorage();
  storage.setItem(
    CUSTOMER_VERIFIED_LOCATION_STORAGE_KEY,
    JSON.stringify({ lat: 999, lng: 78.4, address: 'Bad', deliveryZoneId: 'z1' })
  );
  assert.equal(loadSavedCustomerLocation(storage), null);

  storage.setItem(CUSTOMER_VERIFIED_LOCATION_STORAGE_KEY, '{not-json');
  assert.equal(loadSavedCustomerLocation(storage), null);
});

test('hasCustomerAddressChanged detects new addresses while ignoring minor casing/whitespace edits', () => {
  assert.equal(hasCustomerAddressChanged('', 'Flat 204, Green View'), false);
  assert.equal(
    hasCustomerAddressChanged(
      'Flat 204, Green View Apartments',
      '  flat 204,   green view apartments '
    ),
    false
  );
  assert.equal(
    hasCustomerAddressChanged(
      'Flat 204, Green View Apartments',
      'Plot 55, Manikonda Main Road'
    ),
    true
  );
});
