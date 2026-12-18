import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  QUICK_EXAMPLE_BUTTON_LABEL,
  QUICK_EXAMPLE_WINDOW_PRESET,
  shouldRenderMarcoPerimetralL3Card,
  shouldShowQuickExampleButton,
} from './freeQuoteLimitLogic';
import { APP_VERSION, APP_VERSION_HISTORY, APP_VERSION_LABEL, APP_VERSION_SHORT } from './appVersion';

const ROOT = process.cwd();

test('v1.0.93 Req 1: Quick Example button renders ONLY in Free mode (!proActive) and is hidden for any PRO or Vitalicio plan', () => {
  assert.equal(
    QUICK_EXAMPLE_BUTTON_LABEL,
    '⚡ Ver ejemplo rápido (Ventana 2.00 x 1.50 m)'
  );

  // Free user with handler -> visible
  assert.equal(shouldShowQuickExampleButton({ proActive: false, hasHandler: true }), true);
  // Free user without handler -> hidden
  assert.equal(shouldShowQuickExampleButton({ proActive: false, hasHandler: false }), false);
  // Any PRO / Vitalicio / Cortesía / Socio Fundador active (proActive === true) -> never rendered
  assert.equal(shouldShowQuickExampleButton({ proActive: true, hasHandler: true }), false);
  assert.equal(shouldShowQuickExampleButton({ proActive: true, hasHandler: false }), false);

  // Verify App.tsx and MainMenuView.tsx enforce !proActive gating
  const appSrc = fs.readFileSync(path.resolve(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /onOpenQuickExample=\{!proActive \? handleOpenQuickExample : undefined\}/);

  const menuSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/MainMenuView.tsx'), 'utf8');
  assert.match(menuSrc, /const showQuickExampleButton = shouldShowQuickExampleButton\(\{/);
  assert.match(menuSrc, /\{showQuickExampleButton && onOpenQuickExample && \(/);
});

test('v1.0.93 Req 2: Quick Example view omits duplicate dark MarcoPerimetralL3OptimizationCard while preserving profile table and light Tramos 6.10 block', () => {
  // Inside Quick Example demo (Ventana Línea 3" corrediza 2.00 x 1.50 m) -> dark duplicate card MUST NOT render
  assert.equal(
    shouldRenderMarcoPerimetralL3Card({
      isDemoExample: true,
      linea: QUICK_EXAMPLE_WINDOW_PRESET.linea,
      apertura: QUICK_EXAMPLE_WINDOW_PRESET.apertura,
    }),
    false
  );

  // Outside Quick Example demo (normal Línea 3" corrediza) -> consolidated behavior preserved
  assert.equal(
    shouldRenderMarcoPerimetralL3Card({
      isDemoExample: false,
      linea: '3',
      apertura: 'corrediza',
    }),
    true
  );

  // Other lines/openings -> false
  assert.equal(
    shouldRenderMarcoPerimetralL3Card({
      isDemoExample: false,
      linea: '2',
      apertura: 'corrediza',
    }),
    false
  );

  // Verify TrabajoView.tsx gates MarcoPerimetralL3OptimizationCard with !isDemoExample
  // while preserving both the profile table and Tramos610AcomodadosSection
  const trabajoSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/TrabajoView.tsx'), 'utf8');
  assert.match(trabajoSrc, /shouldRenderMarcoPerimetralL3Card\(\{/);
  assert.match(trabajoSrc, /\{!isDemoExample && marcoL3Opt && marcoL3Opt\.perfilesMarco\.length > 0 && \(/);
  assert.match(trabajoSrc, /<Tramos610AcomodadosSection/);
  assert.match(trabajoSrc, /id="trabajo-tramos-610-acomodados"/);
  assert.match(trabajoSrc, /despiece\.perfiles\.map/);
});

test('v1.0.93 Req 3: Global version is synchronized to 1.0.93 across UI, config, manifest, index.html, vite.config, and Service Worker', () => {
  assert.equal(APP_VERSION, '1.0.93');
  assert.equal(APP_VERSION_SHORT, 'v93');
  assert.equal(APP_VERSION_LABEL, 'v1.0.93');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.93');

  const pkg = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.93');

  const manifest = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.93');

  const sw = fs.readFileSync(path.resolve(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /^const APP_VERSION = '1\.0\.93';/m);
  assert.match(sw, /const CACHE_NAME = `aluminero-pro-v\$\{APP_VERSION\}`;/);

  const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
  assert.match(html, /meta name="app-version" content="v1\.0\.93"/);
  assert.match(html, /manifest\.json\?v=1\.0\.93/);
  assert.match(html, /var expectedCache = 'aluminero-pro-v1\.0\.93';/);
  assert.match(html, /\/sw\.js\?v=1\.0\.93/);

  const viteCfg = fs.readFileSync(path.resolve(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /return '1\.0\.93';/);
});
