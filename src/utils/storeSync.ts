import { Category, Product, StoreSettings } from '../types';
import {
  DEFAULT_STORE_SETTINGS,
  STARTER_CATEGORIES,
  STARTER_PRODUCTS,
  isSampleProduct,
} from '../data/initialData';

export interface ServerPublicState {
  customProducts: Product[];
  deletedProductIds: string[];
  samplesEnabled: boolean;
  customCategories: Category[];
  deletedCategoryIds: string[];
  settings: {
    storeName?: string;
    supportPhone?: string;
    baseShippingFee?: number;
    freeShippingThreshold?: number;
    customized?: boolean;
    updatedAt?: string;
  };
}

export async function fetchServerPublicState(): Promise<ServerPublicState | null> {
  try {
    const res = await fetch('/api/store/public', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as ServerPublicState;
  } catch {
    return null;
  }
}

export function mergeCatalogProducts(
  firestoreProducts: Product[],
  serverState: ServerPublicState | null,
  settings: StoreSettings
): Product[] {
  const deletedIds = new Set(serverState?.deletedProductIds || []);
  const samplesEnabled =
    settings.shipping.hideSampleDemos === true
      ? false
      : serverState !== null
      ? serverState.samplesEnabled
      : true;

  const map = new Map<string, Product>();

  const starterById = new Map(STARTER_PRODUCTS.map((sp) => [sp.id, sp]));

  for (const fp of firestoreProducts) {
    if (!deletedIds.has(fp.id) && (samplesEnabled || !isSampleProduct(fp))) {
      const starterMatch = starterById.get(fp.id);
      const imgs =
        fp.images && fp.images.length > 0
          ? fp.images
          : fp.image
          ? [fp.image]
          : [];
      map.set(fp.id, {
        ...fp,
        image: imgs[0] || fp.image,
        images: imgs,
        brand: fp.brand || starterMatch?.brand,
      });
    }
  }

  if (serverState?.customProducts) {
    for (const cp of serverState.customProducts) {
      if (!deletedIds.has(cp.id) && !map.has(cp.id) && (samplesEnabled || !isSampleProduct(cp))) {
        const imgs =
          cp.images && cp.images.length > 0
            ? cp.images
            : cp.image
            ? [cp.image]
            : [];
        map.set(cp.id, {
          ...cp,
          image: imgs[0] || cp.image,
          images: imgs,
        });
      }
    }
  }

  if (samplesEnabled && firestoreProducts.length === 0) {
    for (const sp of STARTER_PRODUCTS) {
      if (!deletedIds.has(sp.id) && !map.has(sp.id)) {
        map.set(sp.id, {
          ...sp,
          images: sp.images && sp.images.length > 0 ? sp.images : [sp.image],
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
}

export function mergeCatalogCategories(
  firestoreCategories: Category[],
  serverState: ServerPublicState | null
): Category[] {
  const deletedIds = new Set(serverState?.deletedCategoryIds || []);
  const byId = new Map<string, Category>();
  const seenNames = new Set<string>();

  for (const fc of firestoreCategories) {
    if (!deletedIds.has(fc.id)) {
      byId.set(fc.id, fc);
      seenNames.add(fc.name.toLowerCase());
    }
  }

  if (serverState?.customCategories) {
    for (const cc of serverState.customCategories) {
      if (!deletedIds.has(cc.id) && !byId.has(cc.id)) {
        byId.set(cc.id, cc);
        seenNames.add(cc.name.toLowerCase());
      }
    }
  }

  const samplesEnabled = serverState ? serverState.samplesEnabled : true;
  if (samplesEnabled && firestoreCategories.length === 0) {
    for (const sc of STARTER_CATEGORIES) {
      if (!deletedIds.has(sc.id) && !byId.has(sc.id) && !seenNames.has(sc.name.toLowerCase())) {
        byId.set(sc.id, sc);
        seenNames.add(sc.name.toLowerCase());
      }
    }
  }

  return Array.from(byId.values());
}

export function normalizeStoreName(name?: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'Aeri Store';
  return trimmed.replace(/Aeri\.Store/gi, 'Aeri Store');
}

export function mergeStoreSettings(
  firestoreSettings: StoreSettings,
  serverState: ServerPublicState | null
): StoreSettings {
  if (firestoreSettings?.updatedAt) {
    return {
      ...firestoreSettings,
      storeName: normalizeStoreName(firestoreSettings.storeName),
    };
  }
  if (!serverState?.settings) return firestoreSettings || DEFAULT_STORE_SETTINGS;
  const s = serverState.settings;
  if (!s.customized) {
    return {
      ...(firestoreSettings || DEFAULT_STORE_SETTINGS),
      storeName: normalizeStoreName((firestoreSettings || DEFAULT_STORE_SETTINGS).storeName),
    };
  }

  return {
    ...firestoreSettings,
    storeName: normalizeStoreName(s.storeName || firestoreSettings.storeName),
    supportPhone: s.supportPhone || firestoreSettings.supportPhone,
    shipping: {
      ...firestoreSettings.shipping,
      baseShippingFee:
        typeof s.baseShippingFee === 'number'
          ? s.baseShippingFee
          : firestoreSettings.shipping.baseShippingFee,
      freeShippingThreshold:
        typeof s.freeShippingThreshold === 'number'
          ? s.freeShippingThreshold
          : firestoreSettings.shipping.freeShippingThreshold,
      hideSampleDemos: !serverState.samplesEnabled,
    },
  };
}

export function formatWhatsAppTarget(rawPhone?: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '923462517558';
  if (digits.startsWith('0') && digits.length >= 10) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}
