import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Product } from '../types';
import { formatCurrency } from '../utils/currency';
import { lockBodyScroll } from '../utils/scrollLock';
import { MediaImg } from './MediaImg';
import {
  X,
  Star,
  ShoppingBag,
  Zap,
  Check,
  Package,
  Scale,
  Trash2,
} from 'lucide-react';

interface CompareProductsModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onRemoveProduct: (productId: string) => void;
  onClearAll: () => void;
  onAddToCart: (product: Product, quantity?: number) => void;
  onBuyNow: (product: Product, quantity?: number) => void;
  onViewProduct?: (product: Product) => void;
}

const isSafeImageUrl = (url: string): boolean => {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  );
};

const CompareThumb: React.FC<{ src: string; alt: string; outOfStock?: boolean }> = ({
  src,
  alt,
  outOfStock,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || !isSafeImageUrl(src) || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-100 via-indigo-50 to-slate-200 flex flex-col items-center justify-center p-3 text-slate-400">
        <Package className="w-7 h-7 text-indigo-300 mb-1" />
        <span className="text-[11px] font-semibold text-slate-500 text-center line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <MediaImg
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${outOfStock ? 'opacity-60 grayscale' : ''}`}
    />
  );
};

export const CompareProductsModal: React.FC<CompareProductsModalProps> = ({
  isOpen,
  onClose,
  products,
  onRemoveProduct,
  onClearAll,
  onAddToCart,
  onBuyNow,
  onViewProduct,
}) => {
  const [highlightDifferences, setHighlightDifferences] = useState(true);
  const [addedId, setAddedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const specKeys = useMemo(() => {
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const p of products) {
      if (!p.specs) continue;
      for (const key of Object.keys(p.specs)) {
        if (!seen.has(key)) {
          seen.add(key);
          keys.push(key);
        }
      }
    }
    return keys;
  }, [products]);

  const hasAnySize = useMemo(
    () => products.some((p) => Boolean(p.size && p.size.trim())),
    [products]
  );

  const lowestPrice = useMemo(() => {
    if (products.length < 2) return null;
    const prices = products.map((p) => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min < max ? min : null;
  }, [products]);

  const highestRating = useMemo(() => {
    if (products.length < 2) return null;
    const rated = products.filter((p) => p.reviewsCount > 0);
    if (rated.length === 0) return null;
    const ratings = products.map((p) => (p.reviewsCount > 0 ? p.rating : 0));
    const max = Math.max(...ratings);
    const min = Math.min(...ratings);
    return max > min && max > 0 ? max : null;
  }, [products]);

  const rowHasDifference = (values: string[]) => {
    if (!highlightDifferences || products.length < 2) return false;
    return new Set(values.map((v) => v.trim().toLowerCase())).size > 1;
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const priceDiffers = rowHasDifference(products.map((p) => String(p.price)));
  const ratingDiffers = rowHasDifference(
    products.map((p) => (p.reviewsCount > 0 ? p.rating.toFixed(1) : '0.0'))
  );
  const categoryDiffers = rowHasDifference(products.map((p) => p.category || '—'));
  const brandDiffers = rowHasDifference(products.map((p) => p.brand || '—'));
  const stockDiffers = rowHasDifference(
    products.map((p) =>
      p.stock <= 0 ? 'Out of Stock' : p.stock <= 3 ? `Low (${p.stock})` : 'In Stock'
    )
  );
  const sizeDiffers = rowHasDifference(products.map((p) => p.size || '—'));

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
      }}
      className="z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="compare-modal-title"
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        style={{
          maxHeight: '92vh',
          overscrollBehavior: 'contain',
        }}
        className="bg-white rounded-3xl max-w-5xl w-full flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 id="compare-modal-title" className="text-base sm:text-lg font-extrabold text-slate-900">
                Compare Products
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {products.length} {products.length === 1 ? 'product' : 'products'} selected (up to 4)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {products.length >= 2 && (
              <button
                type="button"
                onClick={() => setHighlightDifferences((prev) => !prev)}
                aria-pressed={highlightDifferences}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                  highlightDifferences
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {highlightDifferences ? 'Differences Highlighted' : 'Highlight Differences'}
              </button>
            )}

            {products.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close product comparison"
              className="p-2 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-200/60 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Comparison Content */}
        <div
          data-modal-scrollable="true"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          style={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
          className="flex-1 min-h-0"
        >
          {products.length === 0 ? (
            <div className="p-10 sm:p-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Scale className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">No products selected</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Select two or more products from the storefront to compare their specifications, prices, and customer ratings side by side.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition"
              >
                Browse Products
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 align-top bg-white">
                    <th className="sticky left-0 z-10 bg-white w-32 sm:w-44 min-w-[120px] sm:min-w-[176px] p-3 sm:p-4 text-xs font-bold text-slate-500 border-r border-slate-100 align-bottom">
                      <span>Product</span>
                      {products.length === 1 && (
                        <p className="mt-1 text-[11px] font-normal text-amber-700">
                          Select 1 more product to compare side by side.
                        </p>
                      )}
                    </th>

                    {products.map((product) => {
                      const outOfStock = product.stock <= 0;
                      return (
                        <th
                          key={product.id}
                          className="min-w-[190px] sm:min-w-[220px] p-3 sm:p-4 font-normal align-top border-r border-slate-100 last:border-r-0"
                        >
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => onRemoveProduct(product.id)}
                              aria-label={`Remove ${product.name} from comparison`}
                              title="Remove from comparison"
                              className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-white/95 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 flex items-center justify-center transition shadow-xs"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>

                            <div
                              onClick={() => {
                                if (onViewProduct) {
                                  onClose();
                                  onViewProduct(product);
                                }
                              }}
                              className={`aspect-4/3 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 mb-3 ${
                                onViewProduct ? 'cursor-pointer hover:opacity-95 transition' : ''
                              }`}
                            >
                              <CompareThumb
                                src={product.images?.[0] || product.image}
                                alt={product.name}
                                outOfStock={outOfStock}
                              />
                            </div>

                            {product.brand && (
                              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide truncate">
                                {product.brand}
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                if (onViewProduct) {
                                  onClose();
                                  onViewProduct(product);
                                }
                              }}
                              className="text-left text-xs sm:text-sm font-extrabold text-slate-900 hover:text-indigo-600 transition line-clamp-2 mt-0.5"
                            >
                              {product.name}
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 text-xs">
                  {/* Price Row */}
                  <tr className={priceDiffers ? 'bg-indigo-50/35' : 'bg-white'}>
                    <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                      Price
                    </th>
                    {products.map((product) => {
                      const isBestPrice = lowestPrice !== null && product.price === lowestPrice;
                      return (
                        <td
                          key={product.id}
                          className="p-3 sm:p-4 border-r border-slate-100 last:border-r-0 align-top"
                        >
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-sm sm:text-base font-black text-slate-900 tabular-nums">
                              {formatCurrency(product.price)}
                            </span>
                            {product.originalPrice && product.originalPrice > product.price && (
                              <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                {formatCurrency(product.originalPrice)}
                              </span>
                            )}
                          </div>
                          {isBestPrice && (
                            <p className="text-[11px] font-bold text-emerald-700 mt-1">
                              Lowest Price
                            </p>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* Rating Row */}
                  <tr className={ratingDiffers ? 'bg-indigo-50/35' : 'bg-white'}>
                    <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                      Customer Rating
                    </th>
                    {products.map((product) => {
                      const isTopRated =
                        highestRating !== null &&
                        product.reviewsCount > 0 &&
                        product.rating === highestRating;
                      return (
                        <td
                          key={product.id}
                          className="p-3 sm:p-4 border-r border-slate-100 last:border-r-0 align-top"
                        >
                          <div className="flex items-center gap-1.5">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((starVal) => (
                                <Star
                                  key={starVal}
                                  className={`w-3.5 h-3.5 ${
                                    product.reviewsCount > 0 &&
                                    starVal <= Math.round(product.rating)
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-300'
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {product.reviewsCount > 0 ? product.rating.toFixed(1) : '0.0'}
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              ({product.reviewsCount})
                            </span>
                          </div>
                          {isTopRated && (
                            <p className="text-[11px] font-bold text-amber-700 mt-1">
                              Highest Rated
                            </p>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {/* Category Row */}
                  <tr className={categoryDiffers ? 'bg-indigo-50/35' : 'bg-white'}>
                    <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                      Category
                    </th>
                    {products.map((product) => (
                      <td
                        key={product.id}
                        className="p-3 sm:p-4 text-slate-700 font-medium border-r border-slate-100 last:border-r-0"
                      >
                        {product.category || '—'}
                      </td>
                    ))}
                  </tr>

                  {/* Brand Row */}
                  <tr className={brandDiffers ? 'bg-indigo-50/35' : 'bg-white'}>
                    <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                      Brand
                    </th>
                    {products.map((product) => (
                      <td
                        key={product.id}
                        className="p-3 sm:p-4 text-slate-700 font-medium border-r border-slate-100 last:border-r-0"
                      >
                        {product.brand || '—'}
                      </td>
                    ))}
                  </tr>

                  {/* Availability Row */}
                  <tr className={stockDiffers ? 'bg-indigo-50/35' : 'bg-white'}>
                    <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                      Availability
                    </th>
                    {products.map((product) => {
                      const outOfStock = product.stock <= 0;
                      return (
                        <td
                          key={product.id}
                          className={`p-3 sm:p-4 font-semibold border-r border-slate-100 last:border-r-0 tabular-nums ${
                            outOfStock
                              ? 'text-rose-600'
                              : product.stock <= 3
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {outOfStock
                            ? 'Out of Stock'
                            : product.stock <= 3
                            ? `Only ${product.stock} left`
                            : `In Stock (${product.stock})`}
                        </td>
                      );
                    })}
                  </tr>

                  {/* Size Row (if any product specifies a size) */}
                  {hasAnySize && (
                    <tr className={sizeDiffers ? 'bg-indigo-50/35' : 'bg-white'}>
                      <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                        Size
                      </th>
                      {products.map((product) => (
                        <td
                          key={product.id}
                          className="p-3 sm:p-4 text-slate-700 font-medium border-r border-slate-100 last:border-r-0"
                        >
                          {product.size || '—'}
                        </td>
                      ))}
                    </tr>
                  )}

                  {/* Dynamic Specs Section Header */}
                  {specKeys.length > 0 && (
                    <tr className="bg-slate-50">
                      <th
                        colSpan={products.length + 1}
                        className="px-3 sm:px-4 py-2.5 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider"
                      >
                        Specifications
                      </th>
                    </tr>
                  )}

                  {specKeys.map((specKey) => {
                    const values = products.map((p) => p.specs?.[specKey]?.trim() || '—');
                    const differs = rowHasDifference(values);
                    return (
                      <tr key={specKey} className={differs ? 'bg-indigo-50/35' : 'bg-white'}>
                        <th className="sticky left-0 z-10 bg-inherit p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100">
                          {specKey}
                        </th>
                        {products.map((product, idx) => (
                          <td
                            key={product.id}
                            className="p-3 sm:p-4 text-slate-700 font-medium border-r border-slate-100 last:border-r-0"
                          >
                            {values[idx]}
                          </td>
                        ))}
                      </tr>
                    );
                  })}

                  {/* Overview / Description */}
                  <tr className="bg-white">
                    <th className="sticky left-0 z-10 bg-white p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100 align-top">
                      Description
                    </th>
                    {products.map((product) => (
                      <td
                        key={product.id}
                        className="p-3 sm:p-4 text-slate-600 leading-relaxed border-r border-slate-100 last:border-r-0 align-top"
                      >
                        <p className="line-clamp-4">{product.description || '—'}</p>
                      </td>
                    ))}
                  </tr>

                  {/* Action Row */}
                  <tr className="bg-slate-50/60">
                    <th className="sticky left-0 z-10 bg-slate-50 p-3 sm:p-4 font-bold text-slate-700 border-r border-slate-100 align-middle">
                      Quick Actions
                    </th>
                    {products.map((product) => {
                      const outOfStock = product.stock <= 0;
                      const isAdded = addedId === product.id;
                      return (
                        <td
                          key={product.id}
                          className="p-3 sm:p-4 border-r border-slate-100 last:border-r-0 align-middle"
                        >
                          {outOfStock ? (
                            <span className="inline-block text-xs font-bold text-slate-400">
                              Currently Unavailable
                            </span>
                          ) : (
                            <div className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onAddToCart(product, 1);
                                  setAddedId(product.id);
                                  setTimeout(() => setAddedId(null), 1400);
                                }}
                                className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                  isAdded
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Added</span>
                                  </>
                                ) : (
                                  <>
                                    <ShoppingBag className="w-3.5 h-3.5" />
                                    <span>Add to Cart</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onBuyNow(product, 1);
                                  onClose();
                                }}
                                className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs"
                              >
                                <Zap className="w-3.5 h-3.5" />
                                <span>Buy Now</span>
                              </button>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
