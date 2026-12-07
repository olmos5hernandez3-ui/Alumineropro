import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO_PERFILES, LINEAS_CONFIG, LineaId } from './alumineroLogic';
import { buildUnifiedCatalogItems } from './catalogFilterHelpers';
import { MODULACION_SERIES } from './modulacionLogic';
import { OFFICIAL_CATALOG_2026 } from './officialCatalog2026';
import {
  catalogItemMatchesMisLineas,
  filterAndSortLineaIds,
  filterAndSortLineas,
  filterAndSortModulacionSeries,
  filterAndSortPerfilesCatalogo,
  filterAndSortUnifiedCatalog,
  loadMisLineas,
  MIS_LINEAS_OPTIONS,
  MIS_LINEAS_STORAGE_KEY,
  sanitizeMisLineas,
  saveMisLineas,
  WorkLineId,
} from './misLineasLogic';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('MIS_LINEAS_STORAGE_KEY is alumpro_mis_lineas and persists cleanly', () => {
  assert.equal(MIS_LINEAS_STORAGE_KEY, 'alumpro_mis_lineas');
  const storage = createMemoryStorage();

  assert.deepEqual(loadMisLineas(storage), []);

  const saved = saveMisLineas(
    ['linea-2', 'linea-3', 'serie-1400', 'linea-3' as WorkLineId],
    storage
  );
  assert.deepEqual(saved, ['linea-2', 'linea-3', 'serie-1400']);
  assert.equal(
    storage.getItem('alumpro_mis_lineas'),
    JSON.stringify(['linea-2', 'linea-3', 'serie-1400'])
  );
  assert.deepEqual(loadMisLineas(storage), ['linea-2', 'linea-3', 'serie-1400']);

  // Handles corrupted or unknown entries gracefully
  storage.setItem('alumpro_mis_lineas', JSON.stringify(['linea-3', 'invalid-xyz', 123, 'serie-8500']));
  assert.deepEqual(loadMisLineas(storage), ['linea-3', 'serie-8500']);

  storage.setItem('alumpro_mis_lineas', '{bad-json');
  assert.deepEqual(loadMisLineas(storage), []);
  assert.deepEqual(sanitizeMisLineas(null), []);
});

test('MIS_LINEAS_OPTIONS covers all requested example lines and series', () => {
  const ids = new Set(MIS_LINEAS_OPTIONS.map((o) => o.id));
  for (const required of [
    'linea-2',
    'linea-3',
    'serie-1400',
    'serie-3500',
    'serie-8500',
    'linea-espanola',
    'canceles-bano',
  ] as WorkLineId[]) {
    assert.equal(ids.has(required), true, `Missing required option ${required}`);
  }
});

test('filterAndSortLineas filters to selected lines and prioritizes them when showAll=true', () => {
  const windowLines = Object.values(LINEAS_CONFIG).filter((l) => l.categoria === 'ventanas');

  // Empty selection: unfiltered
  const emptyRes = filterAndSortLineas(windowLines, [], false);
  assert.equal(emptyRes.isFiltered, false);
  assert.equal(emptyRes.items.length, windowLines.length);

  // Selected Línea 2" and Serie 1400, showAll=false
  const filteredRes = filterAndSortLineas(windowLines, ['linea-2', 'serie-1400'], false);
  assert.equal(filteredRes.isFiltered, true);
  assert.equal(filteredRes.fellBackToAll, false);
  assert.deepEqual(
    filteredRes.items.map((l) => l.id),
    ['2', '1400']
  );
  assert.equal(filteredRes.hiddenCount, windowLines.length - 2);

  // Selected Línea 2" and Serie 1400, showAll=true -> selected appear FIRST
  const showAllRes = filterAndSortLineas(windowLines, ['linea-2', 'serie-1400'], true);
  assert.equal(showAllRes.isFiltered, false);
  assert.equal(showAllRes.items.length, windowLines.length);
  assert.deepEqual(
    showAllRes.items.slice(0, 2).map((l) => l.id),
    ['2', '1400']
  );

  // Category fallback: user only selected window lines, opens doors category -> never empty
  const doorLines = Object.values(LINEAS_CONFIG).filter((l) => l.categoria === 'puertas');
  const doorFallback = filterAndSortLineas(doorLines, ['linea-3', 'serie-1400'], false);
  assert.equal(doorFallback.fellBackToAll, true);
  assert.equal(doorFallback.items.length, doorLines.length);
});

test('filterAndSortLineaIds and filterAndSortModulacionSeries match expected entries', () => {
  const invLineas: LineaId[] = ['3', '2', '1400', 'europea', 'cancel-bano', 'puerta-abatible'];
  const invFiltered = filterAndSortLineaIds(invLineas, ['canceles-bano', 'serie-1400'], false);
  assert.deepEqual(invFiltered.items, ['1400', 'cancel-bano']);
  assert.equal(invFiltered.isFiltered, true);

  const modFiltered = filterAndSortModulacionSeries(
    MODULACION_SERIES,
    ['linea-3', 'serie-1400'],
    false
  );
  assert.deepEqual(
    modFiltered.items.map((s) => s.id),
    ['linea-3', 'serie-1400']
  );
});

test('filterAndSortPerfilesCatalogo filters workshop profiles to selected families', () => {
  const res = filterAndSortPerfilesCatalogo(CATALOGO_PERFILES, ['serie-1400'], false);
  assert.equal(res.isFiltered, true);
  assert.ok(res.items.length > 0 && res.items.length < CATALOGO_PERFILES.length);
  assert.equal(
    res.items.every((p) => p.familia === 'serie1400' || p.id.includes('1400')),
    true
  );
});

test('filterAndSortUnifiedCatalog narrows hundreds of catalog profiles to only selected series', () => {
  const allItems = buildUnifiedCatalogItems(OFFICIAL_CATALOG_2026, [], []);
  const allProfiles = allItems.filter((it) => it.mainCategory === 'perfiles');

  // Filter strictly to Serie 3500 and Serie 8500
  const filtered = filterAndSortUnifiedCatalog(allItems, ['serie-3500', 'serie-8500'], false);
  const filteredProfiles = filtered.items.filter((it) => it.mainCategory === 'perfiles');

  assert.equal(filtered.isFiltered, true);
  assert.ok(filteredProfiles.length > 0, 'Should include 3500 and 8500 profiles');
  assert.ok(
    filteredProfiles.length < allProfiles.length / 2,
    `Expected significant reduction in profiles (${filteredProfiles.length} vs ${allProfiles.length})`
  );

  // Verify specific known entries match/exclude properly
  const profile3501 = allItems.find((it) => it.clave === '3501');
  const profile8500 = allItems.find((it) => it.clave === '68500');
  const profile1400 = allItems.find((it) => it.clave === '73971');
  assert.ok(profile3501 && profile8500 && profile1400);

  assert.equal(catalogItemMatchesMisLineas(profile3501, ['serie-3500', 'serie-8500']), true);
  assert.equal(catalogItemMatchesMisLineas(profile8500, ['serie-3500', 'serie-8500']), true);
  assert.equal(catalogItemMatchesMisLineas(profile1400, ['serie-3500', 'serie-8500']), false);

  // When showAll=true, all items are returned with matching ones first
  const showAll = filterAndSortUnifiedCatalog(allItems, ['serie-3500', 'serie-8500'], true);
  assert.equal(showAll.items.length, allItems.length);
  assert.equal(catalogItemMatchesMisLineas(showAll.items[0], ['serie-3500', 'serie-8500']), true);

  // Regression: selecting Línea 3", Serie 1400, and Canceles de Baño must NOT match Mosquiteros or EuroAlum profiles
  const threeLineFilter = filterAndSortUnifiedCatalog(
    allItems,
    ['linea-3', 'serie-1400', 'canceles-bano'],
    false
  );
  const threeLineProfiles = threeLineFilter.items.filter((it) => it.mainCategory === 'perfiles');
  const leakedMosquitero = threeLineProfiles.filter((it) =>
    /mosquiter/i.test(`${it.subfamilia} ${it.linea} ${it.nombre}`)
  );
  const leakedEuroAlum = threeLineProfiles.filter((it) =>
    /euroalum/i.test(`${it.subfamilia} ${it.linea} ${it.nombre}`)
  );
  assert.equal(leakedMosquitero.length, 0, 'Mosquiteros should be excluded when unchecked');
  assert.equal(leakedEuroAlum.length, 0, 'EuroAlum should be excluded when unchecked');
});

