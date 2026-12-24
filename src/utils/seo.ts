import { Product, ProductReview, StoreSettings } from '../types';
import { buildProductSlug } from './slug';

const DEFAULT_SITE_ORIGIN = 'https://aeri-store.vercel.app';
const DEFAULT_OG_IMAGE = `${DEFAULT_SITE_ORIGIN}/og-banner.jpg`;
const DEFAULT_DESCRIPTION =
  'Shop original hair trimmers, electric shavers, straighteners, LED torches & currency checkers in Hyderabad with fast Cash on Delivery.';

function getSiteOrigin(): string {
  if (typeof window === 'undefined') return DEFAULT_SITE_ORIGIN;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return window.location.origin;
  }
  return DEFAULT_SITE_ORIGIN;
}

function toAbsoluteImageUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('data:')) {
    return DEFAULT_OG_IMAGE;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${DEFAULT_SITE_ORIGIN}${normalizedPath}`;
}

function clampDescription(raw: string, fallback = DEFAULT_DESCRIPTION): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  if (clean.length <= 158) return clean;
  return `${clean.slice(0, 155).trimEnd()}...`;
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonicalUrl(url: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function setJsonLd(id: string, payload: Record<string, unknown> | null): void {
  if (typeof document === 'undefined') return;
  const selector = `script[type="application/ld+json"][data-aeri-seo="${id}"]`;
  const existing = document.head.querySelector<HTMLScriptElement>(selector);
  if (!payload) {
    existing?.remove();
    return;
  }
  const script = existing || document.createElement('script');
  script.type = 'application/ld+json';
  script.setAttribute('data-aeri-seo', id);
  script.textContent = JSON.stringify(payload);
  if (!existing) {
    document.head.appendChild(script);
  }
}

export function applyHomeSeo(settings?: StoreSettings): void {
  if (typeof document === 'undefined') return;
  const storeName = (settings?.storeName || 'Aeri Store').trim();
  const title = `${storeName} — Trimmers, Shavers & Smart Gadgets`;
  const description = DEFAULT_DESCRIPTION;
  const canonical = `${getSiteOrigin()}/`;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', 'index, follow');
  setCanonicalUrl(canonical);
  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', canonical);
  setMetaTag('property', 'og:image', DEFAULT_OG_IMAGE);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', DEFAULT_OG_IMAGE);
  setJsonLd('product', null);
}

export function applyPolicySeo(
  sectionTitle: string,
  sectionDescription: string,
  pageKey: string,
  settings?: StoreSettings
): void {
  if (typeof document === 'undefined') return;
  const storeName = (settings?.storeName || 'Aeri Store').trim();
  const title = `${sectionTitle} — ${storeName}`;
  const description = clampDescription(sectionDescription);
  const canonical = `${DEFAULT_SITE_ORIGIN}/?page=${encodeURIComponent(pageKey)}`;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', 'index, follow');
  setCanonicalUrl(canonical);
  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', canonical);
  setMetaTag('property', 'og:image', DEFAULT_OG_IMAGE);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', DEFAULT_OG_IMAGE);
  setJsonLd('product', null);
}

export function applyCategorySeo(
  categoryName: string,
  categorySlug: string,
  settings?: StoreSettings
): void {
  if (typeof document === 'undefined') return;
  const storeName = (settings?.storeName || 'Aeri Store').trim();
  const title = `${categoryName} in Pakistan | ${storeName.toUpperCase()}`;
  const description = clampDescription(
    `Shop ${categoryName} online at ${storeName} in Hyderabad with fast Cash on Delivery and 7-day checking warranty.`
  );
  const canonical = `${DEFAULT_SITE_ORIGIN}/?category=${encodeURIComponent(categorySlug)}`;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', 'index, follow');
  setCanonicalUrl(canonical);
  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', canonical);
  setMetaTag('property', 'og:image', DEFAULT_OG_IMAGE);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', DEFAULT_OG_IMAGE);
  setJsonLd('product', null);
}

export function applyBrandSeo(
  brandName: string,
  brandSlug: string,
  settings?: StoreSettings
): void {
  if (typeof document === 'undefined') return;
  const storeName = (settings?.storeName || 'Aeri Store').trim();
  const title = `${brandName} Products in Pakistan | ${storeName.toUpperCase()}`;
  const description = clampDescription(
    `Browse original ${brandName} products at ${storeName} in Hyderabad with Cash on Delivery and 7-day checking warranty.`
  );
  const canonical = `${DEFAULT_SITE_ORIGIN}/?brand=${encodeURIComponent(brandSlug)}`;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', 'index, follow');
  setCanonicalUrl(canonical);
  setMetaTag('property', 'og:type', 'website');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', canonical);
  setMetaTag('property', 'og:image', DEFAULT_OG_IMAGE);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', DEFAULT_OG_IMAGE);
  setJsonLd('product', null);
}

export function applyCheckoutSeo(settings?: StoreSettings): void {
  if (typeof document === 'undefined') return;
  const storeName = (settings?.storeName || 'Aeri Store').trim();
  document.title = `Checkout — ${storeName}`;
  setMetaTag('name', 'robots', 'noindex, nofollow');
  setJsonLd('product', null);
}

export function applyProductSeo(
  product: Product,
  productReviews: ProductReview[],
  settings?: StoreSettings
): void {
  if (typeof document === 'undefined') return;
  const storeName = (settings?.storeName || 'Aeri Store').trim();
  const canonicalSlug = buildProductSlug(product.name, product.brand, product.id);
  const productUrl = `${DEFAULT_SITE_ORIGIN}/?product=${encodeURIComponent(canonicalSlug)}`;
  const title = `${product.name.trim()} Price in Pakistan | AERI STORE`;
  const rawDesc =
    product.description?.trim() ||
    `Buy ${product.name} online at ${storeName} in Hyderabad with Cash on Delivery and 7-day checking warranty.`;
  const description = clampDescription(rawDesc);

  const imageList = (
    product.images && product.images.length > 0 ? product.images : [product.image]
  )
    .map((img) => toAbsoluteImageUrl(img))
    .filter((url, idx, arr) => arr.indexOf(url) === idx);
  const primaryImage = imageList[0] || DEFAULT_OG_IMAGE;

  document.title = title;
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', 'index, follow');
  setCanonicalUrl(productUrl);
  setMetaTag('property', 'og:type', 'product');
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:url', productUrl);
  setMetaTag('property', 'og:image', primaryImage);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', primaryImage);

  const shippingFee = Math.max(0, Number(settings?.shipping?.baseShippingFee ?? 150));
  const freeThreshold = Math.max(0, Number(settings?.shipping?.freeShippingThreshold ?? 5000));
  const effectiveShipping =
    freeThreshold > 0 && product.price >= freeThreshold ? 0 : shippingFee;

  const productSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description,
    image: imageList,
    sku: (product.sku || product.id).trim(),
    category: product.category,
    url: productUrl,
    brand: {
      '@type': 'Brand',
      name: (product.brand || storeName).trim(),
    },
    offers: {
      '@type': 'Offer',
      url: productUrl,
      priceCurrency: 'PKR',
      price: Number(product.price || 0).toFixed(2),
      availability:
        product.stock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: {
        '@type': 'Organization',
        name: storeName,
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: String(effectiveShipping),
          currency: 'PKR',
        },
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'PK',
        },
      },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'PK',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 7,
        returnMethod: 'https://schema.org/ReturnByMail',
      },
    },
  };

  if (productReviews.length > 0) {
    const sum = productReviews.reduce(
      (acc, r) => acc + Math.min(5, Math.max(1, Number(r.rating || 0))),
      0
    );
    const avg = Math.round((sum / productReviews.length) * 10) / 10;
    productSchema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: avg,
      reviewCount: productReviews.length,
      bestRating: 5,
      worstRating: 1,
    };
    productSchema.review = productReviews.slice(0, 5).map((r) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: r.reviewerName || 'Verified Customer',
      },
      datePublished: (r.createdAt || '').slice(0, 10) || undefined,
      reviewBody: r.comment,
      reviewRating: {
        '@type': 'Rating',
        ratingValue: Math.min(5, Math.max(1, Number(r.rating || 5))),
        bestRating: 5,
        worstRating: 1,
      },
    }));
  }

  setJsonLd('product', productSchema);
}

export function clearProductJsonLd(): void {
  setJsonLd('product', null);
}

export function clearProductSeo(settings?: StoreSettings): void {
  applyHomeSeo(settings);
}

export function syncCatalogItemListSchema(products: Product[]): void {
  if (typeof document === 'undefined') return;
  const active = products.filter((p) => p.active !== false).slice(0, 24);
  if (active.length === 0) {
    setJsonLd('itemlist', null);
    return;
  }

  setJsonLd('itemlist', {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Aeri Store Featured Products',
    numberOfItems: active.length,
    itemListElement: active.map((p, index) => {
      const canonicalSlug = buildProductSlug(p.name, p.brand, p.id);
      const url = `${DEFAULT_SITE_ORIGIN}/?product=${encodeURIComponent(canonicalSlug)}`;
      return {
        '@type': 'ListItem',
        position: index + 1,
        url,
        item: {
          '@type': 'Product',
          name: p.name,
          url,
          image: toAbsoluteImageUrl(p.images?.[0] || p.image),
          sku: (p.sku || p.id).trim(),
          offers: {
            '@type': 'Offer',
            url,
            priceCurrency: 'PKR',
            price: Number(p.price || 0).toFixed(2),
            availability:
              p.stock > 0
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            itemCondition: 'https://schema.org/NewCondition',
          },
        },
      };
    }),
  });
}

export function syncFaqPageSchema(
  items: { question: string; answer: string }[] | null
): void {
  if (typeof document === 'undefined') return;
  if (!items || items.length === 0) {
    setJsonLd('faq', null);
    return;
  }

  setJsonLd('faq', {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  });
}
