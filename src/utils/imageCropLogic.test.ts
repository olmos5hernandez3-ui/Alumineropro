import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptCropRectToAspect,
  clampZoom,
  computeCropOutputDimensions,
  computePinchZoom,
  createInitialCropRect,
  cropRectToPixelBounds,
  moveCropRect,
  resizeCropRect,
} from './imageCropLogic';

test('initial crop rect preserves exact 1:1 and 4:3 pixel aspect ratios', () => {
  const rectSquare = createInitialCropRect(1200, 800, '1:1');
  const pxSquare = cropRectToPixelBounds(rectSquare, 1200, 800);
  assert.ok(Math.abs(pxSquare.sw - pxSquare.sh) <= 2);

  const rect43 = createInitialCropRect(800, 1200, '4:3');
  const px43 = cropRectToPixelBounds(rect43, 800, 1200);
  const ratio43 = px43.sw / px43.sh;
  assert.ok(Math.abs(ratio43 - 4 / 3) < 0.02);
});

test('initial crop rect centers around provided Gemini box_2d', () => {
  // box_2d [ymin, xmin, ymax, xmax] around top-left quadrant
  const rect = createInitialCropRect(1000, 1000, '1:1', [100, 100, 300, 300]);
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  assert.ok(Math.abs(centerX - 0.2) < 0.02);
  assert.ok(Math.abs(centerY - 0.2) < 0.02);
});

test('moving and resizing crop rect stays clamped and aspect-locked', () => {
  const initial = createInitialCropRect(1000, 1000, '1:1');
  const moved = moveCropRect(initial, 5, -5);
  assert.ok(moved.x >= 0 && moved.x + moved.width <= 1.0001);
  assert.ok(moved.y >= 0 && moved.y + moved.height <= 1.0001);

  const resized = resizeCropRect(initial, 'se', -0.2, -0.2, 1000, 1000, '1:1');
  assert.ok(resized.width < initial.width);
  assert.ok(Math.abs(resized.width - resized.height) < 0.005);

  const adapted = adaptCropRectToAspect(resized, 1000, 1000, '4:3');
  const px = cropRectToPixelBounds(adapted, 1000, 1000);
  assert.ok(Math.abs(px.sw / px.sh - 4 / 3) < 0.03);
});

test('output dimensions cap width to 320px for 1:1 and 4:3 and pinch zoom clamps 1..4', () => {
  assert.deepEqual(computeCropOutputDimensions('1:1', 320), { width: 320, height: 320 });
  assert.deepEqual(computeCropOutputDimensions('4:3', 320), { width: 320, height: 240 });
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(8), 4);
  assert.equal(computePinchZoom(1.5, 100, 200), 3);
  assert.equal(computePinchZoom(3, 100, 200), 4);
});
