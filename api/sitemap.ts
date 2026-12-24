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
const POLICY_PAGES = ['about', 'shipping', 'returns', 'privacy', 'terms', 'faq'] as const;

interface FirestoreField {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: {
    values?: Array<{ stringValue?: string }>;
  };
}

interface FirestoreDoc {
  name?: string;
  createTime?: string;
  updateTime?: string;
  fields?: Record<string, FirestoreField | undefined>;
}

interface FirestoreRunQueryRow {
  document?: FirestoreDoc;
}

interface FirebaseRestConfig {
  projectId: string;
  databaseId: string;
  apiKey: string;
}

interface SitemapEntry {
  loc: string;
  lastmod: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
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

function slugifyValue(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toIsoDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function runCollectionQuery(
  baseDocsUrl: string,
  apiKey: string,
  collectionId: string,
  fieldPaths: string[]
): Promise<FirestoreDoc[]> {
  const runQueryUrl = `${baseDocsUrl}:runQuery`;
  const candidateUrls = apiKey
    ? [`${runQueryUrl}?key=${encodeURIComponent(apiKey)}`, runQueryUrl]
    : [runQueryUrl];

  const results: FirestoreDoc[] = [];
  let lastDocName: string | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId }],
      select: {
        fields: fieldPaths.map((fieldPath) => ({ fieldPath })),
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
      const attempt = await fetchWithTimeout(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ structuredQuery }),
      });
      if (attempt.ok) {
        res = attempt;
        break;
      }
      res = attempt;
    }

    if (!res || !res.ok) {
      throw new Error(
        `Firestore ${collectionId} runQuery failed with HTTP ${res?.status ?? 'unknown'}`
      );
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
      results.push(doc);
    }

    if (docsInPage < PAGE_SIZE || !pageLastName) break;
    lastDocName = pageLastName;
  }

  return results;
}

async function fetchStoreSettingsMeta(
  baseDocsUrl: string,
  apiKey: string
): Promise<{ lastmod: string; hiddenBrands: Set<string> }> {
  const settingsUrl = `${baseDocsUrl}/settings/store`;
  const candidateUrls = apiKey
    ? [`${settingsUrl}?key=${encodeURIComponent(apiKey)}`, settingsUrl]
    : [settingsUrl];

  for (const targetUrl of candidateUrls) {
    const attempt = await fetchWithTimeout(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!attempt.ok) continue;

    const doc = (await attempt.json()) as FirestoreDoc;
    const lastmod = toIsoDate(
      doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
    );
    const hiddenValues = doc.fields?.hiddenBrands?.arrayValue?.values || [];
    const hiddenBrands = new Set(
      hiddenValues
        .map((v) => (v.stringValue || '').trim().toLowerCase())
        .filter(Boolean)
    );
    return { lastmod, hiddenBrands };
  }

  return {
    lastmod: new Date().toISOString().slice(0, 10),
    hiddenBrands: new Set<string>(),
  };
}

async function buildDynamicSitemapEntries(): Promise<SitemapEntry[]> {
  const { projectId, databaseId, apiKey } = loadFirebaseConfig();
  if (!projectId || !databaseId) {
    throw new Error('Missing Firebase project or database ID');
  }

  const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;

  const [productsRes, categoriesRes, brandsRes, settingsRes] = await Promise.allSettled([
    runCollectionQuery(baseDocsUrl, apiKey, 'products', [
      'id',
      'slug',
      'brand',
      'category',
      'active',
      'updatedAt',
    ]),
    runCollectionQuery(baseDocsUrl, apiKey, 'categories', [
      'id',
      'name',
      'slug',
      'updatedAt',
    ]),
    runCollectionQuery(baseDocsUrl, apiKey, 'brands', [
      'id',
      'name',
      'slug',
      'updatedAt',
    ]),
    fetchStoreSettingsMeta(baseDocsUrl, apiKey),
  ]);

  const productDocs = productsRes.status === 'fulfilled' ? productsRes.value : [];
  const categoryDocs = categoriesRes.status === 'fulfilled' ? categoriesRes.value : [];
  const brandDocs = brandsRes.status === 'fulfilled' ? brandsRes.value : [];
  const settingsMeta =
    settingsRes.status === 'fulfilled'
      ? settingsRes.value
      : { lastmod: new Date().toISOString().slice(0, 10), hiddenBrands: new Set<string>() };

  if (
    productsRes.status === 'rejected' &&
    categoriesRes.status === 'rejected' &&
    brandsRes.status === 'rejected' &&
    settingsRes.status === 'rejected'
  ) {
    throw productsRes.reason || new Error('All Firestore sitemap queries failed');
  }

  const entryMap = new Map<string, SitemapEntry>();
  const addEntry = (entry: SitemapEntry) => {
    const existing = entryMap.get(entry.loc);
    if (!existing || entry.lastmod > existing.lastmod) {
      entryMap.set(entry.loc, entry);
    }
  };

  // 1. Active Products + track brands/categories referenced on active products
  const seenCategoryKeys = new Set<string>();
  const seenBrandKeys = new Set<string>();

  for (const doc of productDocs) {
    const isActive = doc.fields?.active?.booleanValue !== false;
    if (!isActive) continue;

    const docId = doc.name?.split('/').pop() || '';
    const slugOrId =
      doc.fields?.slug?.stringValue?.trim() ||
      doc.fields?.id?.stringValue?.trim() ||
      docId;
    const lastmod = toIsoDate(
      doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
    );

    if (slugOrId) {
      addEntry({
        loc: `${SITE_ORIGIN}/?product=${encodeURIComponent(slugOrId)}`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  }

  // 2. Categories from Firestore
  for (const doc of categoryDocs) {
    const name = doc.fields?.name?.stringValue?.trim() || '';
    const slug = doc.fields?.slug?.stringValue?.trim() || slugifyValue(name);
    if (!slug) continue;
    seenCategoryKeys.add(slug.toLowerCase());
    if (name) seenCategoryKeys.add(name.toLowerCase());

    const lastmod = toIsoDate(
      doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
    );
    addEntry({
      loc: `${SITE_ORIGIN}/?category=${encodeURIComponent(slug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  // Ensure any category used directly on an active product also appears
  for (const doc of productDocs) {
    if (doc.fields?.active?.booleanValue === false) continue;
    const catName = doc.fields?.category?.stringValue?.trim() || '';
    const catSlug = slugifyValue(catName);
    if (!catSlug) continue;
    if (seenCategoryKeys.has(catSlug.toLowerCase()) || seenCategoryKeys.has(catName.toLowerCase())) {
      continue;
    }
    seenCategoryKeys.add(catSlug.toLowerCase());
    const lastmod = toIsoDate(
      doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
    );
    addEntry({
      loc: `${SITE_ORIGIN}/?category=${encodeURIComponent(catSlug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  // 3. Brands from Firestore (excluding any hidden/deleted default brand names)
  for (const doc of brandDocs) {
    const name = doc.fields?.name?.stringValue?.trim() || '';
    const slug = doc.fields?.slug?.stringValue?.trim() || slugifyValue(name);
    if (!slug) continue;
    if (name && settingsMeta.hiddenBrands.has(name.toLowerCase())) continue;
    seenBrandKeys.add(slug.toLowerCase());
    if (name) seenBrandKeys.add(name.toLowerCase());

    const lastmod = toIsoDate(
      doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
    );
    addEntry({
      loc: `${SITE_ORIGIN}/?brand=${encodeURIComponent(slug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  // Ensure any brand referenced directly on an active product also appears
  for (const doc of productDocs) {
    if (doc.fields?.active?.booleanValue === false) continue;
    const brandName = doc.fields?.brand?.stringValue?.trim() || '';
    const brandSlug = slugifyValue(brandName);
    if (!brandSlug) continue;
    if (settingsMeta.hiddenBrands.has(brandName.toLowerCase())) continue;
    if (seenBrandKeys.has(brandSlug.toLowerCase()) || seenBrandKeys.has(brandName.toLowerCase())) {
      continue;
    }
    seenBrandKeys.add(brandSlug.toLowerCase());
    const lastmod = toIsoDate(
      doc.fields?.updatedAt?.timestampValue || doc.updateTime || doc.createTime
    );
    addEntry({
      loc: `${SITE_ORIGIN}/?brand=${encodeURIComponent(brandSlug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  // 4. Crawlable Store Info & Policy Pages (lastmod synced with settings/store)
  for (const page of POLICY_PAGES) {
    addEntry({
      loc: `${SITE_ORIGIN}/?page=${encodeURIComponent(page)}`,
      lastmod: settingsMeta.lastmod,
      changefreq: 'monthly',
      priority: '0.5',
    });
  }

  return Array.from(entryMap.values());
}

function buildSitemapXml(entries: SitemapEntry[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const latestDate = entries.reduce(
    (latest, item) => (item.lastmod > latest ? item.lastmod : latest),
    today
  );

  const entriesXml = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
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
  </url>${entriesXml ? `\n${entriesXml}` : ''}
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
    const entries = await buildDynamicSitemapEntries();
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
