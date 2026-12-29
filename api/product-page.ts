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
  arrayValue?: {
    values?: Array<{ stringValue?: string }>;
  };
}

interface FirestoreDoc {
  name?: string;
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

function slugifyText(text: string): string {
  return (text || '')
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchActiveProducts(): Promise<
  Array<{
    id: string;
    name: string;
    slug: string;
    canonicalSlug: string;
    previousSlugs: string[];
  }>
> {
  const { projectId, databaseId, apiKey } = loadFirebaseConfig();
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
  const candidateUrls = apiKey
    ? [`${runQueryUrl}?key=${encodeURIComponent(apiKey)}`, runQueryUrl]
    : [runQueryUrl];

  const items: Array<{
    id: string;
    name: string;
    slug: string;
    canonicalSlug: string;
    previousSlugs: string[];
  }> = [];
  let lastDocName: string | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId: 'products' }],
      select: {
        fields: [
          { fieldPath: 'id' },
          { fieldPath: 'name' },
          { fieldPath: 'slug' },
          { fieldPath: 'brand' },
          { fieldPath: 'previousSlugs' },
          { fieldPath: 'active' },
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
      throw new Error(`Firestore products query failed with HTTP ${res?.status ?? 'unknown'}`);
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

      if (doc.fields?.active?.booleanValue === false) continue;

      const docId = doc.name.split('/').pop() || '';
      const id = doc.fields?.id?.stringValue?.trim() || docId;
      const name = doc.fields?.name?.stringValue?.trim() || '';
      const brand = doc.fields?.brand?.stringValue?.trim() || '';
      const slug = doc.fields?.slug?.stringValue?.trim() || '';
      const canonicalSlug = buildProductSlug(name || slug, brand, id);
      const prevVals = doc.fields?.previousSlugs?.arrayValue?.values || [];
      const previousSlugs = prevVals
        .map((v) => (v.stringValue || '').trim().toLowerCase())
        .filter(Boolean);

      items.push({ id, name, slug, canonicalSlug, previousSlugs });
    }

    if (docsInPage < PAGE_SIZE || !pageLastName) break;
    lastDocName = pageLastName;
  }

  return items;
}

async function loadIndexHtml(): Promise<string> {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(currentDir, '..', 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
    path.resolve(currentDir, '..', 'index.html'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf8');
      }
    } catch {
      // Continue trying next candidate
    }
  }

  // Last-resort fetch of static built index.html (no ?product= param, avoids rewrite loop)
  const fallbackRes = await fetchWithTimeout(`${SITE_ORIGIN}/index.html`, {
    method: 'GET',
    headers: { Accept: 'text/html' },
  });
  if (fallbackRes.ok) {
    return await fallbackRes.text();
  }
  throw new Error('Could not load index.html');
}

function injectProductHeadMeta(
  html: string,
  productName: string,
  canonicalSlug: string
): string {
  const title = `${escapeHtml(productName)} Price in Pakistan | AERI STORE`;
  const canonicalUrl = `${SITE_ORIGIN}/product/${encodeURIComponent(canonicalSlug)}`;
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${title}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${title}" />`
    );
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');

  const rawUrl = req.url || '/';
  const parsedUrl = new URL(rawUrl, SITE_ORIGIN);
  const pathMatch = parsedUrl.pathname.match(/^\/product\/([^/?#]+)/i);
  const isCleanPath = parsedUrl.searchParams.get('clean') === '1' || Boolean(pathMatch);
  const requestedProduct = (
    parsedUrl.searchParams.get('slug') ||
    (pathMatch ? decodeURIComponent(pathMatch[1]) : '') ||
    parsedUrl.searchParams.get('product') ||
    ''
  ).trim();

  try {
    if (requestedProduct) {
      const products = await fetchActiveProducts();
      const targetLower = requestedProduct.toLowerCase();
      const matched = products.find(
        (p) =>
          p.canonicalSlug.toLowerCase() === targetLower ||
          p.slug.toLowerCase() === targetLower ||
          p.id === requestedProduct ||
          p.previousSlugs.includes(targetLower)
      );

      if (matched && (!isCleanPath || matched.canonicalSlug !== requestedProduct)) {
        res.statusCode = 301;
        res.setHeader(
          'Location',
          `${SITE_ORIGIN}/product/${encodeURIComponent(matched.canonicalSlug)}`
        );
        res.end();
        return;
      }

      if (!matched && !isCleanPath) {
        // Legacy query URL with no matching active product: redirect to clean storefront home
        res.statusCode = 301;
        res.setHeader('Location', `${SITE_ORIGIN}/`);
        res.end();
        return;
      }

      const rawHtml = await loadIndexHtml();
      const html = matched
        ? injectProductHeadMeta(rawHtml, matched.name, matched.canonicalSlug)
        : rawHtml;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(req.method === 'HEAD' ? undefined : html);
      return;
    }

    const html = await loadIndexHtml();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(req.method === 'HEAD' ? undefined : html);
  } catch (err) {
    console.error('Product page redirect fallback:', err);
    try {
      const html = await loadIndexHtml();
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(req.method === 'HEAD' ? undefined : html);
    } catch {
      res.statusCode = 302;
      res.setHeader('Location', `${SITE_ORIGIN}/`);
      res.end();
    }
  }
}
