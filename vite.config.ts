import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {build, defineConfig, loadEnv, type Plugin} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readSharedAppVersion(): string {
  try {
    const src = fs.readFileSync(path.resolve(__dirname, 'src/utils/appVersion.ts'), 'utf-8');
    const match = src.match(/export\s+const\s+APP_VERSION(?:\s*:\s*string)?\s*=\s*['"]([^'"]+)['"]/);
    if (match && match[1]) return match[1].trim();
  } catch {
    // fallback if file cannot be read
  }
  return '1.0.97';
}

function injectVersionIntoSw(swContent: string, version: string): string {
  return swContent.replace(
    /^const\s+APP_VERSION\s*=\s*['"][^'"]+['"];/m,
    `const APP_VERSION = '${version}';`
  );
}

function createAppVersionSyncPlugin(): Plugin {
  return {
    name: 'aluminero-app-version-sync',
    transformIndexHtml(html) {
      const version = readSharedAppVersion();
      return html
        .replace(
          /(<meta\s+name=["']app-version["']\s+content=["'])[^"']*(["']\s*\/?>)/i,
          `$1v${version}$2`
        )
        .replace(
          /(<link\s+rel=["']manifest["']\s+href=["']\/manifest\.json\?v=)[^"']*(["']\s*\/?>)/i,
          `$1${version}$2`
        )
        .replace(
          /(expectedCache\s*=\s*['"])(?:aluminero-pro-v|alumineropro-v)[^'"]*(['"])/gi,
          `$1alumineropro-v${version}$2`
        )
        .replace(
          /(aluminero_last_app_version_v1['"]\)\s*!==\s*['"])[^'"]*(['"])/gi,
          `$1${version}$2`
        )
        .replace(
          /(\/sw\.js\?v=)[^'"\s)]+/gi,
          `$1${version}`
        );
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (cleanUrl !== '/sw.js') {
          next();
          return;
        }
        try {
          const version = readSharedAppVersion();
          const swPath = path.resolve(__dirname, 'public/sw.js');
          const raw = fs.readFileSync(swPath, 'utf-8');
          const synced = injectVersionIntoSw(raw, version);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(synced);
        } catch {
          next();
        }
      });
    },
    closeBundle(error?: Error) {
      if (error) return;
      const version = readSharedAppVersion();
      const distSw = path.resolve(__dirname, 'dist/sw.js');
      if (fs.existsSync(distSw)) {
        const raw = fs.readFileSync(distSw, 'utf-8');
        const synced = injectVersionIntoSw(raw, version);
        if (synced !== raw) {
          fs.writeFileSync(distSw, synced, 'utf-8');
        }
      }
    },
  };
}

function createSingleFilePlugin(): Plugin {
  return {
    name: 'aluminero-singlefile',
    apply: 'build',
    enforce: 'post',
    config() {
      return {
        build: {
          assetsInlineLimit: 100_000_000,
          cssCodeSplit: false,
          modulePreload: false,
          rollupOptions: {
            output: {
              codeSplitting: false,
            },
          },
        },
      };
    },
    generateBundle(_opts, bundle) {
      const htmlKey = Object.keys(bundle).find((k) => k.endsWith('.html'));
      if (!htmlKey) return;
      const htmlAsset = bundle[htmlKey];
      if (!htmlAsset || htmlAsset.type !== 'asset') return;

      let html = String(htmlAsset.source);
      // /_aistudio-iframe.js no existe en Cloudflare: el _redirects devolvía el index.html completo como JS.
      html = html.replace(/<script[^>]*_aistudio-iframe\.js[^>]*><\/script>\s*/gi, '');

      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type === 'asset' && fileName.endsWith('.css')) {
          const css = String(item.source).replace(/<\/style/gi, '<\\/style');
          const linkRe = new RegExp(`<link[^>]+href=["'][^"']*${fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`, 'i');
          if (linkRe.test(html)) {
            html = html.replace(linkRe, () => `<style>${css}</style>`);
          } else {
            html = html.replace('</head>', () => `<style>${css}</style></head>`);
          }
          delete bundle[fileName];
        }
      }

      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type === 'chunk' && item.isEntry) {
          const js = item.code
            .replace(/\b__VITE_PRELOAD__\b/g, 'void 0')
            .replace(/<\/script/gi, '<\\/script');
          const scriptRe = new RegExp(`<script[^>]+src=["'][^"']*${fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*><\\/script>`, 'i');
          // Elimina la referencia externa del <head> e inserta el módulo al final de <body>
          // para garantizar que #root ya exista en el DOM en cualquier navegador o hosting (Cloudflare Pages).
          if (scriptRe.test(html)) {
            html = html.replace(scriptRe, () => '');
          }
          if (/<\/body>/i.test(html)) {
            html = html.replace(/<\/body>/i, () => `<script type="module">${js}</script>\n  </body>`);
          } else {
            html += `<script type="module">${js}</script>`;
          }
          delete bundle[fileName];
        }
      }

      htmlAsset.source = html;
    },
  };
}

function createStandaloneDevEndpoint(): Plugin {
  let buildingPromise: Promise<string> | null = null;

  return {
    name: 'aluminero-standalone-dev-endpoint',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__aluminero_single.html', async (_req, res, next) => {
        try {
          if (!buildingPromise) {
            buildingPromise = (async () => {
              const outDir = path.resolve(__dirname, '.singlefile-cache');
              // El servidor de desarrollo corre con NODE_ENV=development; sin esto el archivo único
              // se compilaba con React en modo desarrollo (jsxDEV, ~3.3 MB y más lento).
              const prevNodeEnv = process.env.NODE_ENV;
              process.env.NODE_ENV = 'production';
              const env = loadEnv('production', __dirname, '');
              const geminiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
              try {
              await build({
                configFile: false,
                root: __dirname,
                mode: 'production',
                logLevel: 'silent',
                define: {
                  'process.env.GEMINI_API_KEY': JSON.stringify(geminiKey),
                },
                plugins: [react(), tailwindcss(), createSingleFilePlugin()],
                resolve: {
                  alias: {
                    '@': path.resolve(__dirname, '.'),
                  },
                },
                build: {
                  outDir,
                  emptyOutDir: true,
                  write: true,
                },
              });
              } finally {
                if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
                else process.env.NODE_ENV = prevNodeEnv;
              }
              const builtFile = path.join(outDir, 'index.html');
              return fs.readFileSync(builtFile, 'utf-8');
            })();
          }
          const builtHtml = await buildingPromise;
          buildingPromise = null;
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('X-Aluminero-Single', '1');
          res.setHeader('Cache-Control', 'no-store');
          res.end(builtHtml);
        } catch (err) {
          buildingPromise = null;
          next(err);
        }
      });
    },
  };
}

export default defineConfig(({mode}) => {
  const isSingleFile = process.env.SINGLE_FILE === '1';
  const env = loadEnv(mode, __dirname, '');
  const geminiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
  return {
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(geminiKey),
    },
    plugins: [
      react(),
      tailwindcss(),
      createAppVersionSyncPlugin(),
      ...(isSingleFile ? [createSingleFilePlugin()] : []),
      createStandaloneDevEndpoint(),
      // Copies src/assets into dist/ and removes unused AI Studio upload scratch files from dist/
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const aiStudioJunk = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(aiStudioJunk)) {
            fs.rmSync(aiStudioJunk, {recursive: true, force: true});
          }
        },
      },
    ],
    build: isSingleFile
      ? {
          sourcemap: false,
          target: 'es2020',
        }
      : {
          sourcemap: false,
          target: 'es2020',
          assetsInlineLimit: 4096,
          cssCodeSplit: true,
          chunkSizeWarningLimit: 750,
          modulePreload: {
            resolveDependencies(_filename, deps) {
              return deps.filter(
                (dep) =>
                  !dep.includes('vendor-pdf') &&
                  !dep.includes('vendor-charts') &&
                  !dep.includes('AdminDashboardView') &&
                  !dep.includes('VideoTutorialesView') &&
                  !dep.includes('chunk-catalogo') &&
                  !dep.includes('chunk-pdf-scanner')
              );
            },
          },
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.includes('node_modules')) {
                  if (id.includes('react-dom') || id.includes('react/') || id.includes('scheduler')) {
                    return 'vendor-react';
                  }
                  if (id.includes('firebase') || id.includes('@firebase')) {
                    return 'vendor-firebase';
                  }
                  if (id.includes('jspdf') || id.includes('pdfjs-dist') || id.includes('html2canvas')) {
                    return 'vendor-pdf';
                  }
                  if (id.includes('recharts') || id.includes('d3-')) {
                    return 'vendor-charts';
                  }
                  if (id.includes('lucide-react') || id.includes('qrcode')) {
                    return 'vendor-ui';
                  }
                  return undefined;
                }
                if (id.includes('/components/AdminCatalogImporterTab')) {
                  return 'chunk-pdf-scanner';
                }
                if (id.includes('/components/AdminDashboardView')) {
                  return 'chunk-admin';
                }
                if (
                  id.includes('/utils/officialCatalog2026') ||
                  id.includes('/utils/extrusionesNacionalData') ||
                  id.includes('/components/NotasAndCatalogoViews')
                ) {
                  return 'chunk-catalogo';
                }
                if (
                  id.includes('/components/HojaCotizacionView') ||
                  id.includes('/components/HistorialCotizacionesView') ||
                  id.includes('/components/LevantamientoRapido')
                ) {
                  return 'chunk-cotizacion';
                }
                if (
                  id.includes('/components/ModulacionCortesView') ||
                  id.includes('/components/VidrioOptimizerView') ||
                  id.includes('/components/InventarioView') ||
                  id.includes('/components/TallerView')
                ) {
                  return 'chunk-herramientas';
                }
                if (
                  id.includes('/components/VideoTutorialesView') ||
                  id.includes('/components/PortalProveedoresView') ||
                  id.includes('/components/BolsaMaterialesView')
                ) {
                  return 'chunk-comunidad';
                }
                return undefined;
              },
            },
          },
        },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: process.env.DISABLE_HMR === 'true' ? false : undefined,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
