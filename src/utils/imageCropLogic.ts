import {
  CATALOG_CROP_MAX_WIDTH,
  CATALOG_CROP_PADDING_PX,
  normalizeBox2dToPixels,
} from './catalogImporterLogic';

export type CropAspectRatio = '1:1' | '4:3';
export type CropFilterMode = 'none' | 'clean-white' | 'technical-lines';
export type CropResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

export interface CropRectNorm {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const CROP_MIN_ZOOM = 1;
export const CROP_MAX_ZOOM = 4;

export function getAspectRatioValue(aspect: CropAspectRatio): number {
  return aspect === '4:3' ? 4 / 3 : 1;
}

export function clampZoom(zoom: number, min: number = CROP_MIN_ZOOM, max: number = CROP_MAX_ZOOM): number {
  if (!Number.isFinite(zoom)) return min;
  return Math.max(min, Math.min(max, Math.round(zoom * 100) / 100));
}

export function computePinchZoom(
  startZoom: number,
  startDistance: number,
  currentDistance: number
): number {
  if (!Number.isFinite(startDistance) || startDistance <= 4 || !Number.isFinite(currentDistance)) {
    return clampZoom(startZoom);
  }
  return clampZoom(startZoom * (currentDistance / startDistance));
}

export function computeCropOutputDimensions(
  aspect: CropAspectRatio,
  maxWidth: number = CATALOG_CROP_MAX_WIDTH
): { width: number; height: number } {
  const safeMaxW = Math.max(64, Math.round(Number(maxWidth) || CATALOG_CROP_MAX_WIDTH));
  if (aspect === '4:3') {
    return {
      width: safeMaxW,
      height: Math.round((safeMaxW * 3) / 4),
    };
  }
  return {
    width: safeMaxW,
    height: safeMaxW,
  };
}

function fitAspectBoxAroundCenterPx(
  cxPx: number,
  cyPx: number,
  targetWpx: number,
  targetHpx: number,
  naturalW: number,
  naturalH: number,
  aspect: CropAspectRatio
): CropRectNorm {
  const ratio = getAspectRatioValue(aspect);
  const maxW = Math.min(naturalW, naturalH * ratio);
  const maxH = maxW / ratio;

  let wPx = Math.max(targetWpx, targetHpx * ratio);
  let hPx = wPx / ratio;

  if (wPx > maxW) {
    wPx = maxW;
    hPx = maxH;
  }
  if (hPx > maxH) {
    hPx = maxH;
    wPx = maxW;
  }

  const minPx = Math.min(32, maxW, maxH);
  if (wPx < minPx) {
    wPx = minPx;
    hPx = wPx / ratio;
  }

  let xPx = cxPx - wPx / 2;
  let yPx = cyPx - hPx / 2;
  xPx = Math.max(0, Math.min(naturalW - wPx, xPx));
  yPx = Math.max(0, Math.min(naturalH - hPx, yPx));

  return {
    x: xPx / naturalW,
    y: yPx / naturalH,
    width: wPx / naturalW,
    height: hPx / naturalH,
  };
}

export function createInitialCropRect(
  naturalWidth: number,
  naturalHeight: number,
  aspect: CropAspectRatio,
  initialBox2d?: [number, number, number, number]
): CropRectNorm {
  const nw = Math.max(2, Number(naturalWidth) || 100);
  const nh = Math.max(2, Number(naturalHeight) || 100);

  if (initialBox2d) {
    const px = normalizeBox2dToPixels(initialBox2d, nw, nh, CATALOG_CROP_PADDING_PX);
    if (px) {
      const cx = px.sx + px.sw / 2;
      const cy = px.sy + px.sh / 2;
      return fitAspectBoxAroundCenterPx(cx, cy, px.sw, px.sh, nw, nh, aspect);
    }
  }

  const ratio = getAspectRatioValue(aspect);
  const maxW = Math.min(nw, nh * ratio);
  const wPx = maxW * 0.86;
  const hPx = wPx / ratio;
  return fitAspectBoxAroundCenterPx(nw / 2, nh / 2, wPx, hPx, nw, nh, aspect);
}

export function adaptCropRectToAspect(
  rect: CropRectNorm,
  naturalWidth: number,
  naturalHeight: number,
  nextAspect: CropAspectRatio
): CropRectNorm {
  const nw = Math.max(2, Number(naturalWidth) || 100);
  const nh = Math.max(2, Number(naturalHeight) || 100);
  const cxPx = (rect.x + rect.width / 2) * nw;
  const cyPx = (rect.y + rect.height / 2) * nh;
  const currentArea = Math.max(1, rect.width * nw * rect.height * nh);
  const ratio = getAspectRatioValue(nextAspect);
  const targetWpx = Math.sqrt(currentArea * ratio);
  const targetHpx = targetWpx / ratio;
  return fitAspectBoxAroundCenterPx(cxPx, cyPx, targetWpx, targetHpx, nw, nh, nextAspect);
}

export function moveCropRect(rect: CropRectNorm, dxNorm: number, dyNorm: number): CropRectNorm {
  const maxX = Math.max(0, 1 - rect.width);
  const maxY = Math.max(0, 1 - rect.height);
  return {
    ...rect,
    x: Math.max(0, Math.min(maxX, rect.x + dxNorm)),
    y: Math.max(0, Math.min(maxY, rect.y + dyNorm)),
  };
}

export function resizeCropRect(
  rect: CropRectNorm,
  handle: CropResizeHandle,
  dxNorm: number,
  dyNorm: number,
  naturalWidth: number,
  naturalHeight: number,
  aspect: CropAspectRatio,
  minEdgePx: number = 36
): CropRectNorm {
  const nw = Math.max(2, Number(naturalWidth) || 100);
  const nh = Math.max(2, Number(naturalHeight) || 100);
  const ratio = getAspectRatioValue(aspect);

  const leftPx = rect.x * nw;
  const topPx = rect.y * nh;
  const rightPx = (rect.x + rect.width) * nw;
  const bottomPx = (rect.y + rect.height) * nh;

  const anchorX = handle === 'nw' || handle === 'sw' ? rightPx : leftPx;
  const anchorY = handle === 'nw' || handle === 'ne' ? bottomPx : topPx;

  const movedX = (handle === 'nw' || handle === 'sw' ? leftPx : rightPx) + dxNorm * nw;
  const movedY = (handle === 'nw' || handle === 'ne' ? topPx : bottomPx) + dyNorm * nh;

  const availW = handle === 'nw' || handle === 'sw' ? anchorX : nw - anchorX;
  const availH = handle === 'nw' || handle === 'ne' ? anchorY : nh - anchorY;
  const maxW = Math.max(1, Math.min(availW, availH * ratio));

  const rawW = handle === 'nw' || handle === 'sw' ? anchorX - movedX : movedX - anchorX;
  const rawH = handle === 'nw' || handle === 'ne' ? anchorY - movedY : movedY - anchorY;

  // Blend horizontal & vertical pointer intent so corner dragging feels responsive
  const candidateW = Math.abs(dxNorm * nw) >= Math.abs(dyNorm * nh) ? rawW : rawH * ratio;
  const minW = Math.min(maxW, Math.max(minEdgePx, minEdgePx * ratio));
  const finalW = Math.max(minW, Math.min(maxW, candidateW));
  const finalH = finalW / ratio;

  const nextLeft = handle === 'nw' || handle === 'sw' ? anchorX - finalW : anchorX;
  const nextTop = handle === 'nw' || handle === 'ne' ? anchorY - finalH : anchorY;

  return {
    x: Math.max(0, Math.min(1, nextLeft / nw)),
    y: Math.max(0, Math.min(1, nextTop / nh)),
    width: Math.max(0.01, Math.min(1, finalW / nw)),
    height: Math.max(0.01, Math.min(1, finalH / nh)),
  };
}

export function cropRectToPixelBounds(
  rect: CropRectNorm,
  naturalWidth: number,
  naturalHeight: number
): { sx: number; sy: number; sw: number; sh: number } {
  const nw = Math.max(1, Math.round(naturalWidth));
  const nh = Math.max(1, Math.round(naturalHeight));
  const sx = Math.max(0, Math.min(nw - 1, Math.round(rect.x * nw)));
  const sy = Math.max(0, Math.min(nh - 1, Math.round(rect.y * nh)));
  const sw = Math.max(1, Math.min(nw - sx, Math.round(rect.width * nw)));
  const sh = Math.max(1, Math.min(nh - sy, Math.round(rect.height * nh)));
  return { sx, sy, sw, sh };
}
