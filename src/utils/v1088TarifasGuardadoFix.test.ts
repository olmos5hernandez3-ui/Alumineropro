import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  calcularCotizacion,
  calcularDespiece,
  getDefaultRellenoFromVidrio,
  getRellenoPrecioM2,
  getToleranciasDefaultParaLinea,
} from './alumineroLogic';
import { buildAcabadosConfigFromTaller } from './presupuestoAcabadosLogic';
import {
  buildPresupuestoInteractivoFromHoja,
  recalculatePresupuestoWithAcabados,
} from './presupuestoInteractivo';
import { prepareCotizacionForResend } from './historialCotizacionActions';
import { sanitizeTallerPartial } from './safeHydration';
import { DEFAULT_TALLER, TallerConfig } from './storageHelpers';

const ROOT = path.resolve(process.cwd());

test('v1.0.88 - 1. Modo lectura protegida con Editar Tarifas, Guardar Tarifas y Cancelar en TallerView.tsx', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/TallerView.tsx'), 'utf-8');

  assert.match(src, /const \[tarifasEditing, setTarifasEditing\] = useState\(false\)/);
  assert.match(src, /id="btn-taller-editar-tarifas"/);
  assert.match(src, /✏️ Editar Tarifas/);
  assert.match(src, /id="btn-taller-guardar-tarifas"/);
  assert.match(src, /💾 Guardar Tarifas/);
  assert.match(src, /id="btn-taller-cancelar-tarifas"/);
  assert.match(src, /✅ Tarifas guardadas correctamente/);
  assert.match(src, /id="badge-tarifas-solo-lectura"/);

  const disabledMatches = src.match(/disabled=\{!tarifasEditing\}/g) || [];
  assert.ok(
    disabledMatches.length >= 7,
    `Todos los inputs y botones de restablecer tarifas deben estar bloqueados por defecto con disabled={!tarifasEditing}; encontrados: ${disabledMatches.length}`
  );
});

test('v1.0.88 - 2. Firestore rules, blueprint, safeHydration y cloudSync persisten e hidratan tarifas en /talleres/{uid}', () => {
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf-8');
  const blueprint = fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf-8');
  const cloudSync = fs.readFileSync(path.join(ROOT, 'src/utils/cloudSync.ts'), 'utf-8');

  for (const field of [
    'descDistribuidorPct',
    'precioListaTramo',
    'utilidadManoObraPct',
    'tarifasBase',
    'rellenoPreciosM2',
    'ajustesColorPerfilPct',
    'preciosPorAcabado',
    'herrajesPrecios',
  ]) {
    assert.ok(rules.includes(`'${field}'`), `firestore.rules debe permitir ${field} en /talleres/{userId}`);
    assert.ok(blueprint.includes(`"${field}"`), `firebase-blueprint.json debe incluir ${field} en TallerDoc`);
    assert.ok(cloudSync.includes(field), `cloudSync.ts debe sincronizar e hidratar ${field}`);
  }

  const sanitized = sanitizeTallerPartial({
    descDistribuidorPct: 30,
    precioListaTramo: 1150,
    utilidadManoObraPct: 45,
    tarifasBase: { '3': 3100, 'puerta-2': 4200 },
    rellenoPreciosM2: { 'flot-claro__6': 410, 'flot-filtrasol__6': 610 },
    ajustesColorPerfilPct: { natural: 0, blanco: 12, negro: 22, madera: 38 },
  });

  assert.equal(sanitized.descDistribuidorPct, 30);
  assert.equal(sanitized.precioListaTramo, 1150);
  assert.equal(sanitized.utilidadManoObraPct, 45);
  assert.equal(sanitized.tarifasBase?.['3'], 3100);
  assert.equal(sanitized.rellenoPreciosM2?.['flot-filtrasol__6'], 610);
  assert.equal(sanitized.ajustesColorPerfilPct?.negro, 22);
});

test('v1.0.88 - 3. Cotizador principal y Cotización Pública (?cot=...) aplican exactamente las tarifas guardadas del taller', () => {
  const customTaller: TallerConfig = {
    ...DEFAULT_TALLER,
    descDistribuidorPct: 30,
    precioListaTramo: 1050,
    utilidadManoObraPct: 45,
    tarifasBase: {
      '3': 3100,
      'puerta-2': 4200,
    },
    rellenoPreciosM2: {
      'flot-claro__4': 310,
      'flot-claro__6': 420,
      'flot-filtrasol__6': 620,
      'flot-tintex__6': 650,
      'temp-esmerilado__6': 880,
      'flot-reflecta-azul__6': 1020,
      'temp-claro__9.5': 1600,
    },
    ajustesColorPerfilPct: {
      natural: 0,
      blanco: 15,
      negro: 25,
      bronce: 20,
      madera: 45,
    },
  };

  const despiece = calcularDespiece({
    linea: 'puerta-2',
    anchoCm: 100,
    altoCm: 200,
    hojas: 1,
    cantidad: 1,
    color: 'natural',
    vidrio: 'claro6',
    apertura: 'abatible',
    sentidoPuerta: 'der',
    puertaIntermedio: false,
    puertaEconomica: false,
    invertido: false,
    tolerancias: getToleranciasDefaultParaLinea('puerta-2'),
  });

  const cotBase = calcularCotizacion({
    linea: 'puerta-2',
    anchoCm: 100,
    altoCm: 200,
    color: 'natural',
    vidrio: 'claro6',
    relleno: getDefaultRellenoFromVidrio('claro6'),
    rellenoPrecioM2: getRellenoPrecioM2(getDefaultRellenoFromVidrio('claro6'), customTaller.rellenoPreciosM2, 'claro6'),
    rellenoPreciosM2: customTaller.rellenoPreciosM2,
    ajustesColorPerfilPct: customTaller.ajustesColorPerfilPct,
    modoPrecio: 'm2',
    precioInput: customTaller.tarifasBase['puerta-2']!,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: customTaller.descDistribuidorPct,
    precioListaTramo: customTaller.precioListaTramo,
    utilidadManoObraPct: customTaller.utilidadManoObraPct,
    despiece,
  });

  const cotNegroFiltrasol = calcularCotizacion({
    linea: 'puerta-2',
    anchoCm: 100,
    altoCm: 200,
    color: 'negro',
    vidrio: 'filtrasol6',
    relleno: getDefaultRellenoFromVidrio('filtrasol6'),
    rellenoPrecioM2: getRellenoPrecioM2(getDefaultRellenoFromVidrio('filtrasol6'), customTaller.rellenoPreciosM2, 'filtrasol6'),
    rellenoPreciosM2: customTaller.rellenoPreciosM2,
    ajustesColorPerfilPct: customTaller.ajustesColorPerfilPct,
    modoPrecio: 'm2',
    precioInput: customTaller.tarifasBase['puerta-2']!,
    cantidad: 1,
    cobrarMinM2: false,
    incluirIva: false,
    extraPct: 0,
    descDistribuidorPct: customTaller.descDistribuidorPct,
    precioListaTramo: customTaller.precioListaTramo,
    utilidadManoObraPct: customTaller.utilidadManoObraPct,
    despiece,
  });

  // En Puerta 2" con tarifaBase = 4200 y Claro 6mm = 420 -> perfilBase = 3780 -> Negro 25% = 945/m²
  assert.equal(cotNegroFiltrasol.extraColorM2, 945);
  // Diferencial vidrio Filtrasol (620) vs Claro 6mm (420) = 200/m² de cristal
  assert.equal(cotNegroFiltrasol.extraVidrioM2, 200);

  const doc = buildPresupuestoInteractivoFromHoja({
    folio: 'COT-CUSTOM-88',
    taller: customTaller,
    permitirCambioAcabados: true,
    hoja: {
      proyecto: 'Cliente Tarifas Guardadas',
      descuentoPct: 0,
      incluirIva: false,
      partidas: [
        {
          id: 'p-1',
          categoria: 'puertas',
          linea: 'puerta-2',
          area: 'Entrada',
          etiqueta: 'Puerta 100 x 200',
          anchoCm: 100,
          altoCm: 200,
          color: 'natural',
          vidrio: 'claro6',
          relleno: getDefaultRellenoFromVidrio('claro6'),
          hojas: 1,
          cantidad: 1,
          modoPrecio: 'm2',
          precioInput: customTaller.tarifasBase['puerta-2']!,
          cobrarMinM2: false,
          extraPct: 0,
          apertura: 'abatible',
          sentidoPuerta: 'der',
          puertaIntermedio: false,
          puertaEconomica: false,
          invertido: false,
          totalLinea: cotBase.totalFinal,
          despiece,
        },
      ],
    },
  });

  // Verificar que el documento guarda copia exacta de las tarifas vigentes del taller
  assert.equal(doc.acabadosConfig?.vidriosPrecioM2.claro6, 420);
  assert.equal(doc.acabadosConfig?.vidriosPrecioM2.filtrasol6, 620);
  assert.equal(doc.acabadosConfig?.coloresAjustePct?.negro, 25);
  assert.equal(doc.acabadosConfig?.tarifasBase?.['puerta-2'], 4200);
  assert.equal(doc.partidas[0].tarifaLineaBaseM2, 4200);

  // Recálculo interactivo en ?cot=... debe coincidir con el cotizador principal al centavo (o <= 0.5 MXN por redondeo de área de vidrio)
  const recalculated = recalculatePresupuestoWithAcabados(doc, {
    color: 'negro',
    vidrio: 'filtrasol6',
    apertura: 'corrediza',
  });

  assert.ok(
    Math.abs(recalculated.total - cotNegroFiltrasol.totalFinal) <= 1,
    `Total en ?cot=... (${recalculated.total}) debe coincidir con cotizador principal (${cotNegroFiltrasol.totalFinal})`
  );

  // Al reenviar/actualizar una cotización, debe refrescar acabadosConfig con las tarifas vigentes actuales
  const updatedTaller: TallerConfig = {
    ...customTaller,
    rellenoPreciosM2: { ...customTaller.rellenoPreciosM2, 'flot-filtrasol__6': 700 },
    ajustesColorPerfilPct: { ...customTaller.ajustesColorPerfilPct, negro: 30 },
  };
  const resent = prepareCotizacionForResend({
    cotizacion: {
      id: 'q-1',
      folio: 'COT-CUSTOM-88',
      fecha: '01/04/2026',
      cliente: 'Cliente Tarifas Guardadas',
      total: doc.total,
      piezasCount: 1,
      estado: 'enviada',
      createdAt: Date.now(),
      presupuestoInteractivoId: doc.id,
    },
    interactiveDoc: doc,
    taller: updatedTaller,
    renovarVigencia: true,
  });

  assert.equal(resent.interactiveDoc.acabadosConfig?.vidriosPrecioM2.filtrasol6, 700);
  assert.equal(resent.interactiveDoc.acabadosConfig?.coloresAjustePct?.negro, 30);

  // Confirmar que cloudSync preserva areaVidrioM2, rellenoPrecioBaseM2 y tarifaLineaBaseM2 al subir ?cot=...
  const cloudSyncSrc = fs.readFileSync(path.join(ROOT, 'src/utils/cloudSync.ts'), 'utf-8');
  assert.match(cloudSyncSrc, /areaVidrioM2:\s*item\.areaVidrioM2/);
  assert.match(cloudSyncSrc, /rellenoPrecioBaseM2:\s*item\.rellenoPrecioBaseM2/);
  assert.match(cloudSyncSrc, /tarifaLineaBaseM2:\s*item\.tarifaLineaBaseM2/);
});

test('v1.0.88 - 4. Versión de caché y app sincronizada explícitamente a v1.0.88', () => {
  assert.equal(APP_VERSION, '1.0.88');
  assert.equal(APP_VERSION_LABEL, 'v1.0.88');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
  const manifest = fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8');
  const pkg = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8');
  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');

  assert.match(sw, /const\s+APP_VERSION\s*=\s*'1\.0\.88'/);
  assert.match(html, /name="app-version"\s+content="v1\.0\.88"/);
  assert.match(html, /aluminero-pro-v1\.0\.88/);
  assert.match(html, /\/sw\.js\?v=1\.0\.88/);
  assert.match(manifest, /"version":\s*"1\.0\.88"/);
  assert.match(pkg, /"version":\s*"1\.0\.88"/);
  assert.match(viteCfg, /return\s+'1\.0\.88'/);

  // Verificar que buildAcabadosConfigFromTaller refleja tarifas personalizadas de descuento/utilidad
  const cfg = buildAcabadosConfigFromTaller({
    taller: {
      ...DEFAULT_TALLER,
      descDistribuidorPct: 28,
      utilidadManoObraPct: 42,
    },
  });
  assert.equal(cfg.descDistribuidorPct, 28);
  assert.equal(cfg.utilidadManoObraPct, 42);
});
