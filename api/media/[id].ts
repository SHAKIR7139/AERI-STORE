import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';

const DEFAULT_PROJECT_ID = 'gen-lang-client-0447055008';
const DEFAULT_DATABASE_ID =
  'ai-studio-aeristoreelectro-bb2883d2-2e53-46e2-b5e2-4c3c4766887e';

interface CachedMedia {
  mimeType: string;
  buffer: Buffer;
}

const MEDIA_CACHE = new Map<string, CachedMedia>();
const MEDIA_CACHE_MAX = 150;

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  let fileConfig: Record<string, unknown> = {};
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(currentDir, '..', '..', 'firebase-applet-config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          fileConfig = parsed as Record<string, unknown>;
          break;
        }
      }
    }
  } catch {
    // Fall back to env vars and non-secret defaults
  }

  return {
    projectId: (
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      (typeof fileConfig.projectId === 'string' ? fileConfig.projectId : '') ||
      DEFAULT_PROJECT_ID
    ).trim(),
    databaseId: (
      process.env.FIREBASE_DATABASE_ID ||
      process.env.VITE_FIREBASE_DATABASE_ID ||
      (typeof fileConfig.firestoreDatabaseId === 'string'
        ? fileConfig.firestoreDatabaseId
        : '') ||
      DEFAULT_DATABASE_ID
    ).trim(),
  };
}

function extractSafeId(
  req: IncomingMessage & { query?: Record<string, string | string[]> }
): string {
  const queryId = req.query?.id;
  if (typeof queryId === 'string' && queryId.trim()) {
    return queryId.trim().slice(0, 128);
  }
  if (Array.isArray(queryId) && queryId[0]) {
    return String(queryId[0]).trim().slice(0, 128);
  }
  const urlPath = (req.url || '').split('?')[0];
  const match = urlPath.match(/\/api\/media\/([a-zA-Z0-9_-]+)/);
  return match?.[1]?.slice(0, 128) || '';
}

export default async function handler(
  req: IncomingMessage & { query?: Record<string, string | string[]> },
  res: ServerResponse
) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method Not Allowed');
    return;
  }

  const id = extractSafeId(req);
  if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    res.statusCode = 400;
    res.end('Invalid media ID');
    return;
  }

  const cached = MEDIA_CACHE.get(id);
  if (cached) {
    MEDIA_CACHE.delete(id);
    MEDIA_CACHE.set(id, cached);
    res.statusCode = 200;
    res.setHeader('Content-Type', cached.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(req.method === 'HEAD' ? undefined : cached.buffer);
    return;
  }

  try {
    const { projectId, databaseId } = loadFirebaseConfig();
    const collectionName = id.startsWith('revmedia_') ? 'reviewMedia' : 'media';
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/${collectionName}/${encodeURIComponent(id)}`;

    const upstream = await fetch(firestoreUrl, {
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      res.statusCode = 404;
      res.end('Media not found');
      return;
    }

    const docJson = (await upstream.json()) as {
      fields?: {
        mimeType?: { stringValue?: string };
        data?: { stringValue?: string };
      };
    };

    const rawMime = String(docJson?.fields?.mimeType?.stringValue || 'image/jpeg');
    const mimeType = ['image/jpeg', 'image/png', 'image/webp'].includes(rawMime)
      ? rawMime
      : 'image/jpeg';
    const rawData = String(docJson?.fields?.data?.stringValue || '');
    if (!rawData) {
      res.statusCode = 404;
      res.end('Media data empty');
      return;
    }

    const cleanBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      res.statusCode = 404;
      res.end('Invalid media payload');
      return;
    }

    if (MEDIA_CACHE.size >= MEDIA_CACHE_MAX) {
      const oldestKey = MEDIA_CACHE.keys().next().value;
      if (oldestKey) MEDIA_CACHE.delete(oldestKey);
    }
    MEDIA_CACHE.set(id, { mimeType, buffer });

    res.statusCode = 200;
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(req.method === 'HEAD' ? undefined : buffer);
  } catch {
    res.statusCode = 500;
    res.end('Unable to load media');
  }
}
