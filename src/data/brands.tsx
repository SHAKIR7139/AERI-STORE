import React, { useEffect, useState } from 'react';
import { Brand, Product } from '../types';
import { MediaImg } from '../components/MediaImg';

export interface BrandDefinition {
  id?: string;
  name: string;
  shortCode: string;
  logo?: string;
  description?: string;
  badgeClass: string;
  ringClass: string;
}

export const DEFAULT_BRANDS: BrandDefinition[] = [
  {
    name: 'Voyager (VGR)',
    shortCode: 'VGR',
    badgeClass: 'bg-slate-900 text-amber-400',
    ringClass: 'ring-amber-200',
  },
  {
    name: 'Kemei',
    shortCode: 'KM',
    badgeClass: 'bg-indigo-700 text-white',
    ringClass: 'ring-indigo-200',
  },
  {
    name: 'Panasonic',
    shortCode: 'PN',
    badgeClass: 'bg-blue-700 text-white',
    ringClass: 'ring-blue-200',
  },
  {
    name: 'Philips',
    shortCode: 'PH',
    badgeClass: 'bg-sky-600 text-white',
    ringClass: 'ring-sky-200',
  },
  {
    name: 'Haier',
    shortCode: 'HR',
    badgeClass: 'bg-cyan-700 text-white',
    ringClass: 'ring-cyan-200',
  },
  {
    name: 'Geemy',
    shortCode: 'GM',
    badgeClass: 'bg-emerald-700 text-white',
    ringClass: 'ring-emerald-200',
  },
  {
    name: 'Nova',
    shortCode: 'NV',
    badgeClass: 'bg-violet-700 text-white',
    ringClass: 'ring-violet-200',
  },
  {
    name: 'Wahl',
    shortCode: 'WH',
    badgeClass: 'bg-rose-700 text-white',
    ringClass: 'ring-rose-200',
  },
  {
    name: 'Braun',
    shortCode: 'BR',
    badgeClass: 'bg-stone-800 text-amber-300',
    ringClass: 'ring-stone-200',
  },
  {
    name: 'Remington',
    shortCode: 'RM',
    badgeClass: 'bg-red-700 text-white',
    ringClass: 'ring-red-200',
  },
  {
    name: 'Dawlance',
    shortCode: 'DW',
    badgeClass: 'bg-teal-700 text-white',
    ringClass: 'ring-teal-200',
  },
  {
    name: 'LG',
    shortCode: 'LG',
    badgeClass: 'bg-pink-700 text-white',
    ringClass: 'ring-pink-200',
  },
  {
    name: 'Samsung',
    shortCode: 'SM',
    badgeClass: 'bg-blue-900 text-white',
    ringClass: 'ring-blue-200',
  },
];

const CUSTOM_PALETTES = [
  { badgeClass: 'bg-indigo-600 text-white', ringClass: 'ring-indigo-200' },
  { badgeClass: 'bg-emerald-600 text-white', ringClass: 'ring-emerald-200' },
  { badgeClass: 'bg-amber-600 text-white', ringClass: 'ring-amber-200' },
  { badgeClass: 'bg-purple-700 text-white', ringClass: 'ring-purple-200' },
  { badgeClass: 'bg-slate-800 text-white', ringClass: 'ring-slate-200' },
];

export function getBrandDefinition(
  brandName: string,
  firestoreBrands: Brand[] = []
): BrandDefinition {
  const normalized = brandName.trim().toLowerCase();
  const fbMatch = firestoreBrands.find((b) => b.name.trim().toLowerCase() === normalized);
  const defaultMatch = DEFAULT_BRANDS.find((b) => b.name.toLowerCase() === normalized);

  if (defaultMatch) {
    return {
      ...defaultMatch,
      id: fbMatch?.id,
      logo: fbMatch?.logo,
      description: fbMatch?.description,
    };
  }

  const resolvedName = fbMatch?.name?.trim() || brandName.trim();
  const words = resolvedName.split(/\s+/).filter(Boolean);
  const shortCode =
    words.length >= 2
      ? `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase()
      : resolvedName.slice(0, 3).toUpperCase() || 'BR';
  const hash = normalized.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette = CUSTOM_PALETTES[hash % CUSTOM_PALETTES.length];

  return {
    id: fbMatch?.id,
    name: resolvedName,
    shortCode,
    logo: fbMatch?.logo,
    description: fbMatch?.description,
    badgeClass: palette.badgeClass,
    ringClass: palette.ringClass,
  };
}

export function getMergedBrands(
  customBrands: string[] = [],
  products: Pick<Product, 'brand'>[] = [],
  firestoreBrands: Brand[] = [],
  hiddenBrands: string[] = []
): BrandDefinition[] {
  const map = new Map<string, BrandDefinition>();
  const hiddenSet = new Set(
    hiddenBrands.map((b) => (b || '').trim().toLowerCase()).filter(Boolean)
  );

  // 1. Firestore Brands first (preserving uploaded logos & custom names)
  for (const fb of firestoreBrands) {
    const clean = (fb.name || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) {
      map.set(key, getBrandDefinition(clean, firestoreBrands));
    }
  }

  // 2. Built-in Default Brands (skipping any deleted/hidden by the owner)
  for (const def of DEFAULT_BRANDS) {
    const key = def.name.toLowerCase();
    if (hiddenSet.has(key)) continue;
    if (!map.has(key)) {
      map.set(key, getBrandDefinition(def.name, firestoreBrands));
    }
  }

  // 3. Legacy customBrands strings from settings (skipping hidden)
  for (const custom of customBrands) {
    const clean = custom.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (hiddenSet.has(key)) continue;
    if (!map.has(key)) {
      map.set(key, getBrandDefinition(clean, firestoreBrands));
    }
  }

  // 4. Any brand names referenced directly on products
  for (const p of products) {
    const clean = (p.brand || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) {
      map.set(key, getBrandDefinition(clean, firestoreBrands));
    }
  }

  return Array.from(map.values());
}

export const BrandLogoMark: React.FC<{
  brandName: string;
  logoUrl?: string;
  active?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  shape?: 'rounded' | 'circle';
  className?: string;
}> = ({ brandName, logoUrl, active = false, size = 'md', shape = 'rounded', className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const meta = getBrandDefinition(brandName);
  const sizeClass =
    size === 'xs'
      ? 'w-5 h-5 text-[8px]'
      : size === 'sm'
      ? 'w-7 h-7 text-[9px]'
      : size === 'lg'
      ? 'w-14 h-14 text-sm'
      : 'w-9 h-9 text-[11px]';
  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl';

  if (logoUrl && !imgFailed) {
    return (
      <span
        className={`${sizeClass} ${radiusClass} bg-white border overflow-hidden flex items-center justify-center shrink-0 p-0.5 transition ${
          active ? 'border-white ring-2 ring-white/50 shadow-xs' : 'border-slate-200'
        } ${className}`}
      >
        <MediaImg
          src={logoUrl}
          alt={brandName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${radiusClass} font-black tracking-tight flex items-center justify-center shrink-0 ring-1 transition ${
        active
          ? 'bg-white text-indigo-700 ring-white/40 shadow-xs'
          : `${meta.badgeClass} ${meta.ringClass}`
      } ${className}`}
    >
      {meta.shortCode}
    </span>
  );
};
