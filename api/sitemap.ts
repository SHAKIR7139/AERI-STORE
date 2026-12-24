import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';

const SITE_ORIGIN = 'https://aeri-store.vercel.app';
const DEFAULT_PROJECT_ID = 'gen-lang-client-0447055008';
const DEFAULT_DATABASE_ID =
  'ai-studio-aeristoreelectro-bb2883d2-2e53-46e2-b5e2-4c3c4766887e';
const PAGE_SIZE = 500;
const MAX_PAGES = 20;
const REQUEST_TIMEOUT_MS = 8000;

interface FirestoreField {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreRunQueryRow {
  document?: {
    name?: string;
    createTime?: string;
    updateTime?: string;
    fields?: {
      id?: FirestoreField;
      slug?: FirestoreField;
      active?: FirestoreField;
      updatedAt?: FirestoreField;
    };
  };
}

interface FirebaseRestConfig {
  projectId: string;
  databaseId: string;
  apiKey: string;
}

function loadFirebaseConfig(): FirebaseRestConfig {
  let fileConfig: Record<string, unknown> = {};

  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(currentDir, '..', 'firebase-applet-config.json'),
      path.resolve(currentDir, 'firebase-applet-config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          fileConfig = parsed as Record<string, unknown>;
          break;
        }
      }
    }
  } catch {
    // Fall back to environment variables and non-secret project defaults
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    (typeof fileConfig.projectId === 'string' ? fileConfig.projectId : '') ||
    DEFAULT_PROJECT_ID;

  const databaseId =
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    (typeof fileConfig.firestoreDatabaseId === 'string'
      ? fileConfig.firestoreDatabaseId
      : '') ||
    DEFAULT_DATABASE_ID;

  const apiKey =
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    (typeof fileConfig.apiKey === 'string' ? fileConfig.apiKey : '') ||
    '';

  return {
    projectId: projectId.trim(),
    databaseId: databaseId.trim(),
    apiKey: apiKey.trim(),
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

async function fetchJsonWithTimeout(
  url: string,
  body: Record<string, unknown>
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAllActiveProductsFromFirestore(): Promise<
  Array<{ loc: string; lastmod: string }>
> {
  const { projectId, databaseId, apiKey } = loadFirebaseConfig();
  if (!projectId || !databaseId) {
    throw new Error('Missing Firebase project or database ID');
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  // Try with API key when present, and fall back without query key if rejected
  const candidateUrls = apiKey
    ? [`${baseUrl}?key=${encodeURIComponent(apiKey)}`, baseUrl]
    : [baseUrl];

  const urlMap = new Map<string, string>();
  let lastDocName: string | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId: 'products' }],
      select: {
        fields: [
          { fieldPath: 'id' },
          { fieldPath: 'slug' },
          { fieldPath: 'active' },
          { fieldPath: 'updatedAt' },
        ],
      },
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      limit: PAGE_SIZE,
    };

    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastDocName }],
        before: false,
      };
    }

    let res: Response | null = null;
    for (const targetUrl of candidateUrls) {
      const attempt = await fetchJsonWithTimeout(targetUrl, { structuredQuery });
      if (attempt.ok) {
        res = attempt;
        break;
      }
      res = attempt;
    }

    if (!res || !res.ok) {
      throw new Error(`Firestore runQuery failed with HTTP ${res?.status ?? 'unknown'}`);
    }

    const rows = (await res.json()) as FirestoreRunQueryRow[];
    if (!Array.isArray(rows)) break;

    let docsInPage = 0;
    let pageLastName: string | null = null;

    for (const row of rows) {
      const doc = row?.document;
      if (!doc?.name) continue;
      docsInPage += 1;
      pageLastName = doc.name;

      const isActive = doc.fields?.active?.booleanValue !== false;
      if (!isActive) continue;

      const docId = doc.name.split('/').pop() || '';
      const slugOrId =
        doc.fields?.slug?.stringValue?.trim() ||
        doc.fields?.id?.stringValue?.trim() ||
        docId;
      if (!slugOrId) continue;

      const loc = `${SITE_ORIGIN}/?product=${encodeURIComponent(slugOrId)}`;
      const lastmod = toIsoDate(
        doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
      );
      urlMap.set(loc, lastmod);
    }

    if (docsInPage < PAGE_SIZE || !pageLastName) break;
    lastDocName = pageLastName;
  }

  return Array.from(urlMap.entries()).map(([loc, lastmod]) => ({ loc, lastmod }));
}

function buildSitemapXml(entries: Array<{ loc: string; lastmod: string }>): string {
  const today = new Date().toISOString().slice(0, 10);
  const latestDate = entries.reduce(
    (latest, item) => (item.lastmod > latest ? item.lastmod : latest),
    today
  );

  const productXml = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_ORIGIN}/</loc>
    <lastmod>${escapeXml(latestDate)}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>${productXml ? `\n${productXml}` : ''}
</urlset>
`;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');

  try {
    const entries = await fetchAllActiveProductsFromFirestore();
    const xml = buildSitemapXml(entries);
    res.statusCode = 200;
    res.end(req.method === 'HEAD' ? undefined : xml);
  } catch (err) {
    console.error('Dynamic sitemap Firestore fallback:', err);
    const fallbackXml = buildSitemapXml([]);
    res.statusCode = 200;
    res.end(req.method === 'HEAD' ? undefined : fallbackXml);
  }
}
