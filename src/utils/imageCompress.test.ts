import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  estimateDataUrlBytes,
  PRODUCT_IMAGE_FALLBACK_DIMENSION,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_DIMENSION,
  PRODUCT_IMAGE_QUALITIES,
} from './imageCompress';

test('product image compression targets ~200 KB cap and max 800px dimension', () => {
  assert.equal(PRODUCT_IMAGE_MAX_DIMENSION, 800);
  assert.equal(PRODUCT_IMAGE_MAX_BYTES, 200 * 1024);
  assert.ok(PRODUCT_IMAGE_FALLBACK_DIMENSION >= 600 && PRODUCT_IMAGE_FALLBACK_DIMENSION < 800);
  assert.ok(PRODUCT_IMAGE_QUALITIES[0] >= 0.88, 'first JPEG quality step should preserve sharp labels');
});

test('computeScaledDimensions scales tall and wide photos proportionally to max 800px without upscaling', () => {
  // Tall bottle photo (1600x2400 -> 533x800)
  const tall = computeScaledDimensions(1600, 2400, PRODUCT_IMAGE_MAX_DIMENSION);
  assert.equal(tall.height, 800);
  assert.equal(tall.width, 533);

  // Wide product pack (2000x1000 -> 800x400)
  const wide = computeScaledDimensions(2000, 1000, PRODUCT_IMAGE_MAX_DIMENSION);
  assert.equal(wide.width, 800);
  assert.equal(wide.height, 400);

  // Already small image (500x600 -> stays 500x600, never upscaled)
  const small = computeScaledDimensions(500, 600, PRODUCT_IMAGE_MAX_DIMENSION);
  assert.equal(small.width, 500);
  assert.equal(small.height, 600);
});

test('estimateDataUrlBytes computes base64 payload byte size accurately', () => {
  // 4 base64 chars = 3 raw bytes
  const sample = 'data:image/jpeg;base64,' + 'A'.repeat(400);
  assert.equal(estimateDataUrlBytes(sample), 300);
});
