export function slugifyText(text: string): string {
  return (text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Generates the canonical URL slug from a product's current name and brand.
 * Prepends the brand slug only if the brand token is not already inside the name slug.
 */
export function buildProductSlug(
  name: string,
  brand?: string,
  fallbackId?: string
): string {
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

/**
 * Tracks previous slugs (newest first, deduplicated, capped at 20)
 * so old URLs can permanently 301 redirect to the current canonical slug.
 */
export function mergePreviousSlugs(
  existing: string[] | undefined,
  oldSlug: string | undefined,
  newSlug: string
): string[] {
  const cleanNew = (newSlug || '').trim().toLowerCase();
  const seen = new Set<string>();
  const result: string[] = [];

  const pushSlug = (raw?: string) => {
    const clean = (raw || '').trim().toLowerCase().slice(0, 180);
    if (!clean || clean === cleanNew || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };

  pushSlug(oldSlug);
  if (Array.isArray(existing)) {
    for (const s of existing) {
      pushSlug(s);
      if (result.length >= 20) break;
    }
  }

  return result.slice(0, 20);
}
