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

function slugifyText(value: string): string {
  return (value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildProductSlug(name: string, brand?: string, fallbackId?: string): string {
  const nameSlug = slugifyText(name);
  const brandSlug = slugifyText(brand || '');

  let combined = nameSlug;
  if (!combined) {
    combined = brandSlug || slugifyText(fallbackId || 'product') || 'product';
  } else if (brandSlug && !`-${nameSlug}-`.includes(`-${brandSlug}-`)) {
    combined = `${brandSlug}-${nameSlug}`;
  }

  return combined.slice(0, 180).replace(/-+$/g, '') || 'product';
}

function toIsoDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function getDocLastmod(doc: FirestoreDoc): string {
  const candidates = [
    doc.fields?.updatedAt?.timestampValue,
    doc.updateTime,
    doc.createTime,
  ]
    .filter((v): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v)))
    .map((v) => v.slice(0, 10));

  if (candidates.length === 0) {
    return new Date().toISOString().slice(0, 10);
  }
  return candidates.reduce((latest, curr) => (curr > latest ? curr : latest));
}

function pickLatestDate(a: string | undefined, b: string): string {
  if (!a) return b;
  return b > a ? b : a;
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
    const lastmod = getDocLastmod(doc);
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
      'name',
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

  // Track ONLY categories and brands that have at least 1 live active product
  const liveCategoryLastmod = new Map<string, { slug: string; lastmod: string }>();
  const liveBrandLastmod = new Map<string, { slug: string; lastmod: string }>();

  // Index Firestore category/brand docs by slug and lowercase name so we can merge latest edit date
  const categoryDocDate = new Map<string, { slug: string; lastmod: string }>();
  for (const doc of categoryDocs) {
    const name = doc.fields?.name?.stringValue?.trim() || '';
    const slug = doc.fields?.slug?.stringValue?.trim() || slugifyText(name);
    if (!slug) continue;
    const lastmod = getDocLastmod(doc);
    categoryDocDate.set(slug.toLowerCase(), { slug, lastmod });
    if (name) categoryDocDate.set(name.toLowerCase(), { slug, lastmod });
  }

  const brandDocDate = new Map<string, { slug: string; lastmod: string }>();
  for (const doc of brandDocs) {
    const name = doc.fields?.name?.stringValue?.trim() || '';
    const slug = doc.fields?.slug?.stringValue?.trim() || slugifyText(name);
    if (!slug) continue;
    if (name && settingsMeta.hiddenBrands.has(name.toLowerCase())) continue;
    const lastmod = getDocLastmod(doc);
    brandDocDate.set(slug.toLowerCase(), { slug, lastmod });
    if (name) brandDocDate.set(name.toLowerCase(), { slug, lastmod });
  }

  // 1. Active Products (canonical slug derived from current name + brand)
  for (const doc of productDocs) {
    const isActive = doc.fields?.active?.booleanValue !== false;
    if (!isActive) continue;

    const docId = doc.name?.split('/').pop() || '';
    const id = doc.fields?.id?.stringValue?.trim() || docId;
    const name = doc.fields?.name?.stringValue?.trim() || '';
    const storedSlug = doc.fields?.slug?.stringValue?.trim() || '';
    const brandName = doc.fields?.brand?.stringValue?.trim() || '';
    const catName = doc.fields?.category?.stringValue?.trim() || '';
    const lastmod = getDocLastmod(doc);

    const canonicalSlug = buildProductSlug(name || storedSlug, brandName, id);
    if (canonicalSlug) {
      addEntry({
        loc: `${SITE_ORIGIN}/?product=${encodeURIComponent(canonicalSlug)}`,
        lastmod,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }

    if (catName) {
      const catKeyLower = catName.toLowerCase();
      const catSlugFromName = slugifyText(catName);
      const matchedCatDoc =
        categoryDocDate.get(catKeyLower) || categoryDocDate.get(catSlugFromName);
      const finalCatSlug = matchedCatDoc?.slug || catSlugFromName;
      if (finalCatSlug) {
        const mergedDate = pickLatestDate(matchedCatDoc?.lastmod, lastmod);
        const prev = liveCategoryLastmod.get(finalCatSlug.toLowerCase());
        liveCategoryLastmod.set(finalCatSlug.toLowerCase(), {
          slug: finalCatSlug,
          lastmod: pickLatestDate(prev?.lastmod, mergedDate),
        });
      }
    }

    if (brandName && !settingsMeta.hiddenBrands.has(brandName.toLowerCase())) {
      const brandKeyLower = brandName.toLowerCase();
      const brandSlugFromName = slugifyText(brandName);
      const matchedBrandDoc =
        brandDocDate.get(brandKeyLower) || brandDocDate.get(brandSlugFromName);
      const finalBrandSlug = matchedBrandDoc?.slug || brandSlugFromName;
      if (finalBrandSlug) {
        const mergedDate = pickLatestDate(matchedBrandDoc?.lastmod, lastmod);
        const prev = liveBrandLastmod.get(finalBrandSlug.toLowerCase());
        liveBrandLastmod.set(finalBrandSlug.toLowerCase(), {
          slug: finalBrandSlug,
          lastmod: pickLatestDate(prev?.lastmod, mergedDate),
        });
      }
    }
  }

  // 2. ONLY Categories that have at least 1 live product
  for (const cat of liveCategoryLastmod.values()) {
    addEntry({
      loc: `${SITE_ORIGIN}/?category=${encodeURIComponent(cat.slug)}`,
      lastmod: cat.lastmod,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  // 3. ONLY Brands that have at least 1 live product (and not hidden)
  for (const brand of liveBrandLastmod.values()) {
    addEntry({
      loc: `${SITE_ORIGIN}/?brand=${encodeURIComponent(brand.slug)}`,
      lastmod: brand.lastmod,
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
