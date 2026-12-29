import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

const resolvedMediaCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string | null>>();

export function extractMediaId(src?: string): string | null {
  const trimmed = (src || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/(?:^|\/)api\/media\/([a-zA-Z0-9_-]+)(?:[?#].*)?$/);
  return match?.[1] || null;
}

export async function resolveMediaDataUrl(mediaId: string): Promise<string | null> {
  if (!mediaId || !/^[a-zA-Z0-9_-]{1,128}$/.test(mediaId)) return null;

  const cached = resolvedMediaCache.get(mediaId);
  if (cached) return cached;

  const existingPromise = inFlightRequests.get(mediaId);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    try {
      const collectionName = mediaId.startsWith('revmedia_') ? 'reviewMedia' : 'media';
      const snap = await getDoc(doc(db, collectionName, mediaId));
      if (!snap.exists()) return null;

      const docData = snap.data() as { mimeType?: string; data?: string };
      const rawMime = String(docData?.mimeType || 'image/jpeg');
      const mimeType = ['image/jpeg', 'image/png', 'image/webp'].includes(rawMime)
        ? rawMime
        : 'image/jpeg';
      const rawPayload = String(docData?.data || '').trim();
      if (!rawPayload) return null;

      const dataUrl = rawPayload.startsWith('data:image/')
        ? rawPayload
        : `data:${mimeType};base64,${rawPayload}`;

      resolvedMediaCache.set(mediaId, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(mediaId);
    }
  })();

  inFlightRequests.set(mediaId, promise);
  return promise;
}
