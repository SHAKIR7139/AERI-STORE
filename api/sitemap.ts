import type { IncomingMessage, ServerResponse } from 'node:http';
import firebaseConfig from '../firebase-applet-config.json';

const SITE_ORIGIN = 'https://aeri-store.vercel.app';
const PAGE_SIZE = 500;
const MAX_PAGES = 20;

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

async function fetchAllActiveProductsFromFirestore(): Promise<
  Array<{ loc: string; lastmod: string }>
> {
  const projectId = firebaseConfig.projectId || '';
  const databaseId = firebaseConfig.firestoreDatabaseId || '';
  const apiKey = firebaseConfig.apiKey || '';
  if (!projectId || !databaseId) {
    throw new Error('Missing Firebase project configuration');
  }

  const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery${
    apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''
  }`;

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

    const res = await fetch(queryUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ structuredQuery }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`Firestore runQuery failed with HTTP ${res.status}`);
    }

    const rows = (await res.json()) as FirestoreRunQueryRow[];
    let docsInPage = 0;
    let pageLastName: string | null = null;

    for (const row of rows) {
      const doc = row.document;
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
  const latestProductDate = entries.reduce(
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
    <lastmod>${escapeXml(latestProductDate)}</lastmod>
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
    console.error('Dynamic sitemap error:', err);
    res.statusCode = 500;
    res.end(
      req.method === 'HEAD'
        ? undefined
        : '<?xml version="1.0" encoding="UTF-8"?><error>Unable to generate sitemap</error>'
    );
  }
}
