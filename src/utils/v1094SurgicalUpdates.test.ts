import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  HOME_MODE_STORAGE_KEY,
  loadHomeMode,
  normalizeHomeMode,
  saveHomeMode,
} from './homeModeLogic';
import { shouldShowHomeGentleEstadoNotice } from './userEstadoLogic';
import { shouldShowAutomaticAssistantBubble } from './assistantUiHelpers';
import {
  APP_VERSION,
  APP_VERSION_HISTORY,
  APP_VERSION_LABEL,
  APP_VERSION_SHORT,
} from './appVersion';
import {
  QUICK_EXAMPLE_BUTTON_LABEL,
  shouldShowQuickExampleButton,
} from './freeQuoteLimitLogic';

const ROOT = process.cwd();

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
  };
}

test('v1.0.94 Req 1: Default home mode is Básico (easy) when localStorage has no preference, respecting manual switch to Experto (full)', () => {
  const emptyStorage = createMemoryStorage();
  assert.equal(loadHomeMode(emptyStorage), 'easy');
  assert.equal(loadHomeMode(null), 'easy');
  assert.equal(normalizeHomeMode(undefined), 'easy');
  assert.equal(normalizeHomeMode(''), 'easy');
  assert.equal(normalizeHomeMode('invalid'), 'easy');
  assert.equal(normalizeHomeMode('easy'), 'easy');
  assert.equal(normalizeHomeMode('full'), 'full');

  // Switching manually to Experto persists and is respected on reload
  assert.equal(saveHomeMode('full', emptyStorage), 'full');
  assert.equal(emptyStorage.getItem(HOME_MODE_STORAGE_KEY), 'full');
  assert.equal(loadHomeMode(emptyStorage), 'full');

  // Switching back to Básico persists
  assert.equal(saveHomeMode('easy', emptyStorage), 'easy');
  assert.equal(loadHomeMode(emptyStorage), 'easy');
});

test('v1.0.94 Req 2a: In Free mode, automatic robot floating bubble is hidden by default until user taps the robot', () => {
  // Free mode before tapping robot -> suppressed
  assert.equal(
    shouldShowAutomaticAssistantBubble({
      proActive: false,
      hasInteractedWithRobot: false,
      open: false,
      avatarVisible: true,
      tipsEnabled: true,
      suppressAutoBubble: false,
    }),
    false
  );

  // Free mode after tapping robot -> allowed (when modal closed, tips enabled, not suppressed)
  assert.equal(
    shouldShowAutomaticAssistantBubble({
      proActive: false,
      hasInteractedWithRobot: true,
      open: false,
      avatarVisible: true,
      tipsEnabled: true,
      suppressAutoBubble: false,
    }),
    true
  );

  // PRO mode -> unchanged behavior
  assert.equal(
    shouldShowAutomaticAssistantBubble({
      proActive: true,
      hasInteractedWithRobot: false,
      open: false,
      avatarVisible: true,
      tipsEnabled: true,
      suppressAutoBubble: false,
    }),
    true
  );

  // Suppressed or modal open -> always false
  assert.equal(
    shouldShowAutomaticAssistantBubble({
      proActive: true,
      hasInteractedWithRobot: true,
      open: true,
      avatarVisible: true,
      tipsEnabled: true,
      suppressAutoBubble: false,
    }),
    false
  );

  const assistantSrc = fs.readFileSync(
    path.resolve(ROOT, 'src/components/FloatingAssistant.tsx'),
    'utf8'
  );
  assert.match(assistantSrc, /shouldShowAutomaticAssistantBubble\(/);
  assert.match(assistantSrc, /setHasInteractedWithRobot\(true\)/);
  assert.match(assistantSrc, /id="assistant-free-unlock-tip"/);
  assert.match(assistantSrc, /¡Estás a unos pasos de desbloquear tu versión gratuita!/);
});

test('v1.0.94 Req 2b: Main menu container applies pb-24 for both Básico and Experto to avoid overlap with floating install pill and robot', () => {
  const menuSrc = fs.readFileSync(
    path.resolve(ROOT, 'src/components/MainMenuView.tsx'),
    'utf8'
  );
  assert.match(
    menuSrc,
    /id="view-menu"[\s\S]*?className=\{`screen-animate pb-24/
  );
});

test('v1.0.94 Req 2c: In Básico mode, Bolsa de Materiales Estado selector is hidden on home screen and shown inside Bolsa de Materiales', () => {
  // Básico mode -> never shown above main screen
  assert.equal(
    shouldShowHomeGentleEstadoNotice({
      homeMode: 'easy',
      currentEstado: '',
      dismissed: false,
      hasQuickSelectHandler: true,
    }),
    false
  );

  // Experto mode without saved Estado -> shown if not dismissed
  assert.equal(
    shouldShowHomeGentleEstadoNotice({
      homeMode: 'full',
      currentEstado: '',
      dismissed: false,
      hasQuickSelectHandler: true,
    }),
    true
  );

  // Experto mode with saved Estado -> hidden
  assert.equal(
    shouldShowHomeGentleEstadoNotice({
      homeMode: 'full',
      currentEstado: 'Jalisco',
      dismissed: false,
      hasQuickSelectHandler: true,
    }),
    false
  );

  const menuSrc = fs.readFileSync(
    path.resolve(ROOT, 'src/components/MainMenuView.tsx'),
    'utf8'
  );
  assert.match(menuSrc, /shouldShowHomeGentleEstadoNotice\(\{/);

  const bolsaSrc = fs.readFileSync(
    path.resolve(ROOT, 'src/components/BolsaMaterialesView.tsx'),
    'utf8'
  );
  assert.match(bolsaSrc, /id="bolsa-gentle-estado-notice"/);
  assert.match(bolsaSrc, /id="sel-bolsa-quick-estado"/);

  const appSrc = fs.readFileSync(path.resolve(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(
    appSrc,
    /<BolsaMaterialesView[\s\S]*?onQuickSelectEstado=\{handleSaveQuickEstado\}/
  );
});

test('v1.0.94 Req 3: Uniform v1.0.94 version across header badge, footer, drawer, metadata, manifest, vite config, and Service Worker', () => {
  assert.equal(APP_VERSION, '1.0.94');
  assert.equal(APP_VERSION_SHORT, 'v1.0.94');
  assert.equal(APP_VERSION_LABEL, 'v1.0.94');
  assert.equal(APP_VERSION_HISTORY[0]?.version, '1.0.94');
  assert.equal(APP_VERSION_HISTORY[0]?.shortLabel, 'v1.0.94');

  const pkg = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.0.94');

  const manifest = JSON.parse(
    fs.readFileSync(path.resolve(ROOT, 'public/manifest.json'), 'utf8')
  );
  assert.equal(manifest.version, '1.0.94');

  const sw = fs.readFileSync(path.resolve(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /^const APP_VERSION = '1\.0\.94';/m);
  assert.match(sw, /const CACHE_NAME = `aluminero-pro-v\$\{APP_VERSION\}`;/);

  const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
  assert.match(html, /meta name="app-version" content="v1\.0\.94"/);
  assert.match(html, /manifest\.json\?v=1\.0\.94/);
  assert.match(html, /var expectedCache = 'aluminero-pro-v1\.0\.94';/);
  assert.match(html, /\/sw\.js\?v=1\.0\.94/);
  assert.equal(html.includes('1.0.93'), false);

  const viteCfg = fs.readFileSync(path.resolve(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /return '1\.0\.94';/);

  const topbarSrc = fs.readFileSync(
    path.resolve(ROOT, 'src/components/TopBarAndDrawer.tsx'),
    'utf8'
  );
  assert.match(topbarSrc, /id="topbar-version-badge"[\s\S]*?>\s*v\{APP_VERSION\}\s*<\/span>/);
  assert.match(topbarSrc, /id="drawer-app-version"[\s\S]*?Aluminero Pro • v\{APP_VERSION\}/);

  const appSrc = fs.readFileSync(path.resolve(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /id="app-main-footer"[\s\S]*?Aluminero Pro • v\{APP_VERSION\}/);
});

test('v1.0.94 Shielding: Quick Example free-only gating remains intact', () => {
  assert.equal(
    QUICK_EXAMPLE_BUTTON_LABEL,
    '⚡ Ver ejemplo rápido (Ventana 2.00 x 1.50 m)'
  );
  assert.equal(shouldShowQuickExampleButton({ proActive: false, hasHandler: true }), true);
  assert.equal(shouldShowQuickExampleButton({ proActive: true, hasHandler: true }), false);
});
