import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Product } from '../types';
import { formatCurrency } from '../utils/currency';
import { lockBodyScroll } from '../utils/scrollLock';
import { MediaImg } from './MediaImg';
import {
  X,
  Heart,
  ShoppingBag,
  Zap,
  Check,
  Package,
  Star,
  Trash2,
} from 'lucide-react';

interface WishlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onRemoveProduct: (productId: string) => void;
  onClearAll: () => void;
  onAddToCart: (product: Product, quantity?: number) => void;
  onBuyNow: (product: Product, quantity?: number) => void;
  onViewProduct: (product: Product) => void;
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

const WishlistThumb: React.FC<{ src: string; alt: string; outOfStock?: boolean }> = ({
  src,
  alt,
  outOfStock,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || !isSafeImageUrl(src) || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-100 via-indigo-50 to-slate-200 flex items-center justify-center text-slate-400">
        <Package className="w-6 h-6 text-indigo-300" />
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

export const WishlistModal: React.FC<WishlistModalProps> = ({
  isOpen,
  onClose,
  products,
  onRemoveProduct,
  onClearAll,
  onAddToCart,
  onBuyNow,
  onViewProduct,
}) => {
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

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
      }}
      className="z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wishlist-modal-title"
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        style={{
          maxHeight: '90vh',
          overscrollBehavior: 'contain',
        }}
        className="bg-white rounded-3xl max-w-3xl w-full flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5 fill-rose-500 text-rose-500" />
            </div>
            <div>
              <h2 id="wishlist-modal-title" className="text-base sm:text-lg font-extrabold text-slate-900">
                My Wishlist
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {products.length} saved {products.length === 1 ? 'item' : 'items'} &bull; Saved in this browser
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {products.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close My Wishlist"
              className="p-2 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-200/60 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          data-modal-scrollable="true"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          style={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
          className="p-4 sm:p-6 flex-1 min-h-0 bg-slate-50/40"
        >
          {products.length === 0 ? (
            <div className="text-center py-14 bg-white rounded-2xl border border-slate-200 px-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-400 flex items-center justify-center mx-auto mb-3">
                <Heart className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Your wishlist is empty</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                Click the heart icon on any product card to save items you like and revisit them anytime.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition"
              >
                Explore Products
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {products.map((product) => {
                const outOfStock = product.stock <= 0;
                const isAdded = addedId === product.id;

                return (
                  <div
                    key={product.id}
                    className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewProduct(product);
                        }}
                        className="w-20 h-20 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 hover:opacity-95 transition"
                        aria-label={`View ${product.name}`}
                      >
                        <WishlistThumb
                          src={product.images?.[0] || product.image}
                          alt={product.name}
                          outOfStock={outOfStock}
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {product.brand && (
                            <span className="font-bold text-slate-700 uppercase tracking-wide">
                              {product.brand}
                            </span>
                          )}
                          {product.brand && <span aria-hidden="true">&middot;</span>}
                          <span className="font-semibold text-indigo-600">{product.category}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onViewProduct(product);
                          }}
                          className="text-left text-sm font-bold text-slate-900 hover:text-indigo-600 transition line-clamp-2 mt-0.5"
                        >
                          {product.name}
                        </button>

                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
                          <span className="text-sm font-black text-slate-900 tabular-nums">
                            {formatCurrency(product.price)}
                          </span>
                          {product.originalPrice && product.originalPrice > product.price && (
                            <span className="text-[11px] text-slate-400 line-through tabular-nums">
                              {formatCurrency(product.originalPrice)}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 tabular-nums">
                            <Star
                              className={`w-3 h-3 ${
                                product.reviewsCount > 0
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300'
                              }`}
                            />
                            <span>
                              {product.reviewsCount > 0 ? product.rating.toFixed(1) : '0.0'}
                            </span>
                            {product.reviewsCount > 0 && (
                              <span className="text-slate-400 font-medium">
                                ({product.reviewsCount})
                              </span>
                            )}
                          </span>
                        </div>

                        <p
                          className={`text-[11px] font-semibold mt-1 tabular-nums ${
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
                            ? `Only ${product.stock} left in stock`
                            : `In Stock (${product.stock})`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                      {!outOfStock && (
                        <button
                          type="button"
                          onClick={() => {
                            onAddToCart(product, 1);
                            setAddedId(product.id);
                            setTimeout(() => setAddedId(null), 1400);
                          }}
                          className={`flex-1 sm:flex-initial px-3.5 py-2.5 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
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
                      )}

                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => {
                          if (outOfStock) return;
                          onBuyNow(product, 1);
                          onClose();
                        }}
                        aria-label={`Quick Buy ${product.name}`}
                        title={
                          outOfStock
                            ? 'Out of stock'
                            : 'Add to cart and go immediately to checkout'
                        }
                        className={`flex-1 sm:flex-initial px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs ${
                          outOfStock
                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                            : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 shrink-0" />
                        <span>Quick Buy</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveProduct(product.id)}
                        aria-label={`Remove ${product.name} from wishlist`}
                        title="Remove from wishlist"
                        className="p-2.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
