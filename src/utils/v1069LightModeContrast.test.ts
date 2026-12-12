import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APP_VERSION, APP_VERSION_LABEL } from './appVersion';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('v1.0.74 version and Service Worker cache are synchronized', () => {
  assert.equal(APP_VERSION, '1.0.74');
  assert.equal(APP_VERSION_LABEL, 'v1.0.74');

  const sw = readRepoFile('public/sw.js');
  assert.match(sw, /^const APP_VERSION = '1\.0\.74';/m);
  assert.match(sw, /const CACHE_NAME = `aluminero-pro-v\$\{APP_VERSION\}`;/);

  const manifest = JSON.parse(readRepoFile('public/manifest.json'));
  assert.equal(manifest.version, '1.0.74');

  const pkg = JSON.parse(readRepoFile('package.json'));
  assert.equal(pkg.version, '1.0.74');

  const html = readRepoFile('index.html');
  assert.ok(html.includes('content="v1.0.74"'));
  assert.ok(html.includes('/sw.js?v=1.0.74'));
  assert.ok(html.includes("aluminero-pro-v1.0.74"));
});

test('Light Mode status bar metadata syncs apple-mobile-web-app-status-bar-style and colorScheme', () => {
  const html = readRepoFile('index.html');
  assert.ok(html.includes('apple-mobile-web-app-status-bar-style'));
  assert.ok(html.includes("theme === 'dark' ? 'black-translucent' : 'default'"));
  assert.ok(html.includes('document.documentElement.style.colorScheme = theme'));

  const app = readRepoFile('src/App.tsx');
  assert.ok(app.includes("resolvedTheme === 'dark' ? 'black-translucent' : 'default'"));
  assert.ok(app.includes('document.documentElement.style.colorScheme = resolvedTheme'));
});

test('Specific Light Mode contrast defects are fixed across MisLineasSelector, TrabajoView, BrandCatalogPreviewStrip, and index.css', () => {
  const misLineas = readRepoFile('src/components/MisLineasSelector.tsx');
  assert.ok(misLineas.includes('text-emerald-950 dark:text-emerald-100/90'));
  assert.ok(misLineas.includes('text-slate-900 dark:text-slate-200'));
  assert.ok(misLineas.includes('bg-emerald-50 text-emerald-950 dark:border-emerald-400/50 dark:bg-emerald-950/40'));

  const trabajo = readRepoFile('src/components/TrabajoView.tsx');
  assert.ok(trabajo.includes('text-slate-700 dark:text-sky-200'));
  assert.ok(trabajo.includes('text-slate-700 dark:text-slate-300'));
  assert.ok(trabajo.includes('bg-emerald-100 text-emerald-950 font-semibold dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-100'));

  const strip = readRepoFile('src/components/BrandCatalogPreviewStrip.tsx');
  assert.ok(strip.includes("isDark ? 'text-slate-200' : 'text-slate-600'"));

  const css = readRepoFile('src/index.css');
  assert.ok(css.includes('html[data-theme="light"] [class*="bg-[#0"]:not(.inv-segmented-tabs) .text-slate-400'));
  assert.ok(css.includes('html[data-theme="light"] [class*="bg-[#0"]:not(.inv-segmented-tabs) .text-slate-200'));
  assert.ok(css.includes('color-scheme: light;'));
});
