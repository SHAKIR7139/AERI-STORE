import { extractMediaId, resolveMediaDataUrl } from './mediaUrl';

const DEFAULT_SVG_ICON = '/favicon.svg';
const DEFAULT_PNG_ICON = '/favicon.png';

function applyIconLinks(customHref: string | null) {
  if (typeof document === 'undefined') return;
  const head = document.head;
  if (!head) return;

  const existingCustom = head.querySelector<HTMLLinkElement>('link[data-aeri-custom-icon="true"]');

  if (customHref) {
    if (existingCustom) {
      existingCustom.href = customHref;
    } else {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.setAttribute('data-aeri-custom-icon', 'true');
      link.href = customHref;
      head.insertBefore(link, head.firstChild);
    }
    return;
  }

  if (existingCustom) {
    existingCustom.remove();
  }

  // Ensure default Aeri Store favicon links stay intact if removed
  if (!head.querySelector('link[rel="icon"][href="/favicon.svg"]')) {
    const svgLink = document.createElement('link');
    svgLink.rel = 'icon';
    svgLink.type = 'image/svg+xml';
    svgLink.href = DEFAULT_SVG_ICON;
    head.appendChild(svgLink);
  }
  if (!head.querySelector('link[rel="icon"][href="/favicon.png"]')) {
    const pngLink = document.createElement('link');
    pngLink.rel = 'icon';
    pngLink.type = 'image/png';
    pngLink.sizes = '192x192';
    pngLink.href = DEFAULT_PNG_ICON;
    head.appendChild(pngLink);
  }
}

export async function syncDocumentFavicon(logoUrl?: string): Promise<void> {
  const trimmed = (logoUrl || '').trim();
  if (!trimmed) {
    applyIconLinks(null);
    return;
  }

  const isSafe =
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp|svg\+xml);base64,/i.test(trimmed);

  if (!isSafe) {
    applyIconLinks(null);
    return;
  }

  const mediaId = extractMediaId(trimmed);
  if (mediaId) {
    const resolved = await resolveMediaDataUrl(mediaId);
    applyIconLinks(resolved || trimmed);
    return;
  }

  applyIconLinks(trimmed);
}
