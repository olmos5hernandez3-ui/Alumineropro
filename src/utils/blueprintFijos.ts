export interface BlueprintFijoVerticalConfig {
  activo: boolean;
  alto: number;
  divisiones?: number;
}

export interface BlueprintFijoLateralConfig {
  activo: boolean;
  ancho: number;
  divisiones?: number;
}

export interface BlueprintRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BlueprintMainRect extends BlueprintRect {
  anchoCm: number;
  altoCm: number;
}

export interface BlueprintVerticalFijoRect extends BlueprintRect {
  altoCm: number;
  divisiones: number;
}

export interface BlueprintLateralFijoRect extends BlueprintRect {
  anchoCm: number;
  divisiones: number;
}

export interface BlueprintHorizontalSegment {
  x: number;
  w: number;
  cm: number;
  kind: 'izq' | 'main' | 'der';
}

export interface BlueprintVerticalSegment {
  y: number;
  h: number;
  cm: number;
  kind: 'sup' | 'main' | 'inf';
}

export interface BlueprintFijosLayout {
  hasAnyFijo: boolean;
  hasHorizontalFijos: boolean;
  hasVerticalFijos: boolean;
  mainRect: BlueprintMainRect;
  fijoSuperiorRect: BlueprintVerticalFijoRect | null;
  fijoInferiorRect: BlueprintVerticalFijoRect | null;
  fijoIzquierdoRect: BlueprintLateralFijoRect | null;
  fijoDerechoRect: BlueprintLateralFijoRect | null;
  horizontalSegments: BlueprintHorizontalSegment[];
  verticalSegments: BlueprintVerticalSegment[];
}

function round1Local(n: number): number {
  return Math.round(n * 10) / 10;
}

function clampDivisions(n: unknown): number {
  const num = Math.round(Number(n));
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(4, num);
}

/**
 * Calcula las proporciones geométricas y cotas parciales del Plano Técnico
 * cuando la pieza tiene fijos laterales (izquierdo/derecho) y/o fijo superior/inferior.
 * Garantiza que el área principal siempre conserve un espacio legible y proporcional.
 */
export function computeBlueprintFijosLayout(input: {
  anchoCm: number;
  altoCm: number;
  innerX: number;
  innerY: number;
  innerW: number;
  innerH: number;
  fijoSuperior?: BlueprintFijoVerticalConfig | null;
  fijoInferior?: BlueprintFijoVerticalConfig | null;
  fijoIzquierdo?: BlueprintFijoLateralConfig | null;
  fijoDerecho?: BlueprintFijoLateralConfig | null;
}): BlueprintFijosLayout {
  const safeW = Math.max(20, Number(input.anchoCm) || 120);
  const safeH = Math.max(20, Number(input.altoCm) || 100);
  const { innerX, innerY, innerW, innerH } = input;

  const rawSupCm =
    input.fijoSuperior?.activo && Number(input.fijoSuperior.alto) > 0
      ? round1Local(Number(input.fijoSuperior.alto))
      : 0;
  const rawInfCm =
    input.fijoInferior?.activo && Number(input.fijoInferior.alto) > 0
      ? round1Local(Number(input.fijoInferior.alto))
      : 0;
  const rawIzqCm =
    input.fijoIzquierdo?.activo && Number(input.fijoIzquierdo.ancho) > 0
      ? round1Local(Number(input.fijoIzquierdo.ancho))
      : 0;
  const rawDerCm =
    input.fijoDerecho?.activo && Number(input.fijoDerecho.ancho) > 0
      ? round1Local(Number(input.fijoDerecho.ancho))
      : 0;

  // Validar que los fijos dejen al menos 15% del claro total para el cuerpo principal
  let supCm = rawSupCm;
  let infCm = rawInfCm;
  const maxVertFijosCm = round1Local(safeH * 0.75);
  if (supCm + infCm > maxVertFijosCm && supCm + infCm > 0) {
    const scale = maxVertFijosCm / (supCm + infCm);
    supCm = supCm > 0 ? Math.max(5, round1Local(supCm * scale)) : 0;
    infCm = infCm > 0 ? Math.max(5, round1Local(infCm * scale)) : 0;
  }

  let izqCm = rawIzqCm;
  let derCm = rawDerCm;
  const maxHorizFijosCm = round1Local(safeW * 0.75);
  if (izqCm + derCm > maxHorizFijosCm && izqCm + derCm > 0) {
    const scale = maxHorizFijosCm / (izqCm + derCm);
    izqCm = izqCm > 0 ? Math.max(5, round1Local(izqCm * scale)) : 0;
    derCm = derCm > 0 ? Math.max(5, round1Local(derCm * scale)) : 0;
  }

  const mainAnchoCm = Math.max(10, round1Local(safeW - izqCm - derCm));
  const mainAltoCm = Math.max(10, round1Local(safeH - supCm - infCm));

  const hasSup = supCm > 0;
  const hasInf = infCm > 0;
  const hasIzq = izqCm > 0;
  const hasDer = derCm > 0;

  // Alturas en píxeles proporcionales dentro del marco interior
  const minVertPx = 24;
  const maxSingleVertPx = innerH * 0.42;
  let supH = hasSup
    ? Math.max(minVertPx, Math.min(maxSingleVertPx, (supCm / safeH) * innerH))
    : 0;
  let infH = hasInf
    ? Math.max(minVertPx, Math.min(maxSingleVertPx, (infCm / safeH) * innerH))
    : 0;
  const minMainH = Math.min(innerH * 0.45, 76);
  if (supH + infH > innerH - minMainH && supH + infH > 0) {
    const scale = (innerH - minMainH) / (supH + infH);
    supH *= scale;
    infH *= scale;
  }
  supH = Math.round(supH);
  infH = Math.round(infH);

  const centerY = innerY + supH;
  const centerH = Math.max(24, innerH - supH - infH);
  const infY = centerY + centerH;

  // Anchos en píxeles proporcionales dentro del marco interior
  const minHorizPx = 28;
  const maxSingleHorizPx = innerW * 0.4;
  let izqW = hasIzq
    ? Math.max(minHorizPx, Math.min(maxSingleHorizPx, (izqCm / safeW) * innerW))
    : 0;
  let derW = hasDer
    ? Math.max(minHorizPx, Math.min(maxSingleHorizPx, (derCm / safeW) * innerW))
    : 0;
  const minMainW = Math.min(innerW * 0.45, 92);
  if (izqW + derW > innerW - minMainW && izqW + derW > 0) {
    const scale = (innerW - minMainW) / (izqW + derW);
    izqW *= scale;
    derW *= scale;
  }
  izqW = Math.round(izqW);
  derW = Math.round(derW);

  const mainX = innerX + izqW;
  const mainW = Math.max(32, innerW - izqW - derW);
  const derX = mainX + mainW;

  const fijoSuperiorRect: BlueprintVerticalFijoRect | null = hasSup
    ? {
        x: innerX,
        y: innerY,
        w: innerW,
        h: supH,
        altoCm: supCm,
        divisiones: clampDivisions(input.fijoSuperior?.divisiones),
      }
    : null;

  const fijoInferiorRect: BlueprintVerticalFijoRect | null = hasInf
    ? {
        x: innerX,
        y: infY,
        w: innerW,
        h: infH,
        altoCm: infCm,
        divisiones: clampDivisions(input.fijoInferior?.divisiones),
      }
    : null;

  const fijoIzquierdoRect: BlueprintLateralFijoRect | null = hasIzq
    ? {
        x: innerX,
        y: centerY,
        w: izqW,
        h: centerH,
        anchoCm: izqCm,
        divisiones: clampDivisions(input.fijoIzquierdo?.divisiones),
      }
    : null;

  const fijoDerechoRect: BlueprintLateralFijoRect | null = hasDer
    ? {
        x: derX,
        y: centerY,
        w: derW,
        h: centerH,
        anchoCm: derCm,
        divisiones: clampDivisions(input.fijoDerecho?.divisiones),
      }
    : null;

  const horizontalSegments: BlueprintHorizontalSegment[] = [];
  if (fijoIzquierdoRect) {
    horizontalSegments.push({
      x: fijoIzquierdoRect.x,
      w: fijoIzquierdoRect.w,
      cm: fijoIzquierdoRect.anchoCm,
      kind: 'izq',
    });
  }
  horizontalSegments.push({
    x: mainX,
    w: mainW,
    cm: mainAnchoCm,
    kind: 'main',
  });
  if (fijoDerechoRect) {
    horizontalSegments.push({
      x: fijoDerechoRect.x,
      w: fijoDerechoRect.w,
      cm: fijoDerechoRect.anchoCm,
      kind: 'der',
    });
  }

  const verticalSegments: BlueprintVerticalSegment[] = [];
  if (fijoSuperiorRect) {
    verticalSegments.push({
      y: fijoSuperiorRect.y,
      h: fijoSuperiorRect.h,
      cm: fijoSuperiorRect.altoCm,
      kind: 'sup',
    });
  }
  verticalSegments.push({
    y: centerY,
    h: centerH,
    cm: mainAltoCm,
    kind: 'main',
  });
  if (fijoInferiorRect) {
    verticalSegments.push({
      y: fijoInferiorRect.y,
      h: fijoInferiorRect.h,
      cm: fijoInferiorRect.altoCm,
      kind: 'inf',
    });
  }

  const hasHorizontalFijos = hasIzq || hasDer;
  const hasVerticalFijos = hasSup || hasInf;

  return {
    hasAnyFijo: hasHorizontalFijos || hasVerticalFijos,
    hasHorizontalFijos,
    hasVerticalFijos,
    mainRect: {
      x: mainX,
      y: centerY,
      w: mainW,
      h: centerH,
      anchoCm: mainAnchoCm,
      altoCm: mainAltoCm,
    },
    fijoSuperiorRect,
    fijoInferiorRect,
    fijoIzquierdoRect,
    fijoDerechoRect,
    horizontalSegments,
    verticalSegments,
  };
}
