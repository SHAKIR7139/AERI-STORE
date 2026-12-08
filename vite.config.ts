import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

const SITE_ORIGIN = 'https://aeri-store.vercel.app';
const STARTER_SLUGS = [
  'professional-hair-trimmer',
  'hair-straightener',
  'hair-dryer-2200w',
  'rechargeable-led-torch',
  'emergency-light-lantern',
  'cordless-telephone-set',
  'scientific-calculator',
  'mini-calculator-12-digit',
  'body-massager-gun',
  'face-massager-roller',
  'electric-kettle-1-7l',
  'beard-trimmer-shaver-combo',
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function syncSitemapPlugin(): Plugin {
  return {
    name: 'aeri-sitemap-sync',
    apply: 'build',
    async closeBundle() {
      const distSitemapPath = path.resolve(__dirname, 'dist', 'sitemap.xml');
      const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
      if (!fs.existsSync(configPath)) return;

      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        if (!config.projectId || !config.firestoreDatabaseId) return;

        const baseApi = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/${config.firestoreDatabaseId}/documents`;

        let hideSampleDemos = false;
        try {
          const settingsRes = await fetch(`${baseApi}/settings/store`, {
            signal: AbortSignal.timeout(3000),
          });
          if (settingsRes.ok) {
            const settingsJson = (await settingsRes.json()) as {
              fields?: {
                shipping?: {
                  mapValue?: {
                    fields?: {hideSampleDemos?: {booleanValue?: boolean}};
                  };
                };
              };
            };
            hideSampleDemos = Boolean(
              settingsJson.fields?.shipping?.mapValue?.fields?.hideSampleDemos?.booleanValue
            );
          }
        } catch {
          // Ignore settings lookup failure and keep defaults
        }

        const productsRes = await fetch(`${baseApi}/products?pageSize=200`, {
          signal: AbortSignal.timeout(3500),
        });
        if (!productsRes.ok) return;

        const productsJson = (await productsRes.json()) as {
          documents?: Array<{
            name?: string;
            updateTime?: string;
            fields?: {
              id?: {stringValue?: string};
              slug?: {stringValue?: string};
              active?: {booleanValue?: boolean};
            };
          }>;
        };

        const today = new Date().toISOString().slice(0, 10);
        const urlMap = new Map<string, string>();

        if (!hideSampleDemos) {
          for (const slug of STARTER_SLUGS) {
            urlMap.set(`${SITE_ORIGIN}/?product=${encodeURIComponent(slug)}`, today);
          }
        }

        for (const docItem of productsJson.documents || []) {
          const isActive = docItem.fields?.active?.booleanValue !== false;
          const docId = docItem.name?.split('/').pop() || '';
          const rawKey =
            docItem.fields?.slug?.stringValue?.trim() ||
            docItem.fields?.id?.stringValue?.trim() ||
            docId;
          if (!rawKey) continue;

          const url = `${SITE_ORIGIN}/?product=${encodeURIComponent(rawKey)}`;
          if (!isActive) {
            urlMap.delete(url);
            continue;
          }
          const lastmod = (docItem.updateTime || today).slice(0, 10);
          urlMap.set(url, lastmod);
        }

        if (urlMap.size === 0 && hideSampleDemos) {
          // Keep at least root URL if catalog is empty
        }

        const productEntries = Array.from(urlMap.entries())
          .map(
            ([loc, lastmod]) => `  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`
          )
          .join('\n');

        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_ORIGIN}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>${productEntries ? `\n${productEntries}` : ''}
</urlset>
`;
        fs.writeFileSync(distSitemapPath, xml, 'utf8');
      } catch {
        // Keep static public/sitemap.xml fallback intact
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), syncSitemapPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          admin: path.resolve(__dirname, 'admin.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
