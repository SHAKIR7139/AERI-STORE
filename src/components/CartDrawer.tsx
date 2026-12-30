import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CartItem, Product, StoreSettings } from '../types';
import { X, Trash2, ShoppingBag, ArrowRight, Truck, Package, Plus, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../utils/currency';
import { lockBodyScroll } from '../utils/scrollLock';
import { MediaImg } from './MediaImg';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  allProducts?: Product[];
  settings: StoreSettings;
  onUpdateQuantity: (productId: string, delta: number, selectedVariant?: string) => void;
  onRemoveItem: (productId: string, selectedVariant?: string) => void;
  onAddUpsell?: (product: Product) => void;
  onProceedToCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  allProducts = [],
  settings,
  onUpdateQuantity,
  onRemoveItem,
  onAddUpsell,
  onProceedToCheckout,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  if (typeof document === 'undefined') return null;

  const baseShippingFee = settings.shipping.baseShippingFee;
  const freeShippingThreshold = settings.shipping.freeShippingThreshold;

  const subtotal = cartItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
  const shippingFee =
    subtotal >= freeShippingThreshold || cartItems.length === 0 ? 0 : baseShippingFee;
  const grandTotal = Math.max(0, subtotal + shippingFee);
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - subtotal);

  const hasDigitalPayment = Boolean(
    settings.payments.easypaisa.enabled ||
      settings.payments.jazzcash.enabled ||
      settings.payments.bankTransfer.enabled
  );

  const qtyUsedByProduct = new Map<string, number>();
  for (const ci of cartItems) {
    qtyUsedByProduct.set(
      ci.product.id,
      (qtyUsedByProduct.get(ci.product.id) || 0) + ci.quantity
    );
  }

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="cart-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }}
          className="z-50 bg-slate-900/60 backdrop-blur-xs flex justify-end"
        >
          <motion.div
            key="cart-drawer-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            style={{
              maxHeight: '100%',
              overscrollBehavior: 'contain',
            }}
            className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col justify-between"
          >
        {/* Header */}
        <div className="p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-slate-900 text-base">Your Cart</h2>
              <span className="text-[11px] font-semibold text-slate-400">
                {cartItems.reduce((sum, i) => sum + i.quantity, 0)} item(s) selected
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2.5 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-200/50 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart Items List */}
        <div
          data-modal-scrollable="true"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          style={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
          className="flex-1 min-h-0 p-6 space-y-4"
        >
          {cartItems.length > 0 && freeShippingThreshold > 0 && (() => {
            const pct = Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100));
            const unlocked = remainingForFreeShipping <= 0;
            return (
              <div
                className={`rounded-2xl p-3.5 border text-xs space-y-2 ${
                  unlocked
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-indigo-50 border-indigo-100 text-indigo-950'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                  )}
                  <span>
                    {unlocked ? (
                      <>
                        <strong>FREE Delivery</strong> unlocked on this order!
                      </>
                    ) : (
                      <>
                        Add <strong className="tabular-nums">{formatCurrency(remainingForFreeShipping)}</strong> more for{' '}
                        <strong>FREE delivery</strong>
                      </>
                    )}
                  </span>
                </div>
                <div className="w-full h-2 bg-white/80 rounded-full overflow-hidden border border-slate-200/70">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      unlocked ? 'bg-emerald-500' : 'bg-indigo-600'
                    }`}
                  />
                </div>
              </div>
            );
          })()}

          {cartItems.length === 0 ? (
            <div className="text-center py-16">
              <div className="w-16 h-16 bg-slate-100 rounded-3xl flex items-center justify-center mx-auto mb-4 text-slate-400">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-slate-800 text-base mb-1">Your cart is empty</h3>
              <p className="text-xs text-slate-500 mb-6">
                Explore the catalog to add items to your cart.
              </p>
              <button
                onClick={onClose}
                className="bg-indigo-600 text-white text-xs font-bold px-6 py-3 rounded-2xl hover:bg-indigo-700 transition"
              >
                Browse Catalog
              </button>
            </div>
          ) : (
            <AnimatePresence initial={false}>
            {cartItems.map((item) => {
              const itemKey = `${item.product.id}::${item.selectedVariant || ''}`;
              const totalQtyForProduct = qtyUsedByProduct.get(item.product.id) || item.quantity;
              return (
                <motion.div
                  key={itemKey}
                  layout
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 40, scale: 0.95 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex gap-4 items-center"
                >
                  {item.product.image ? (
                    <MediaImg
                      src={item.product.image}
                      alt={item.product.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 object-cover rounded-xl bg-white border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-indigo-50 border border-slate-200 flex items-center justify-center text-indigo-400 shrink-0">
                      <Package className="w-6 h-6" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-slate-900 text-xs truncate mb-0.5">
                      {item.product.name}
                    </h4>
                    {item.selectedVariant && (
                      <span className="inline-block text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md mb-1">
                        {item.selectedVariant}
                      </span>
                    )}
                    <p className="text-indigo-600 font-extrabold text-xs mb-2 tabular-nums">
                      {formatCurrency(item.product.price)}
                    </p>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-white">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQuantity(item.product.id, -1, item.selectedVariant)
                          }
                          className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 text-xs font-bold"
                        >
                          -
                        </button>
                        <span className="px-3 text-xs font-bold tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQuantity(item.product.id, 1, item.selectedVariant)
                          }
                          disabled={totalQtyForProduct >= item.product.stock}
                          className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 text-xs font-bold"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.product.id, item.selectedVariant)}
                        className="text-slate-400 hover:text-rose-500 p-1 transition"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
            </AnimatePresence>
          )}

          {/* Bundle / Upsell Recommendations */}
          {cartItems.length > 0 && onAddUpsell && (() => {
            const inCartIds = new Set(cartItems.map((ci) => ci.product.id));
            const cartCategories = new Set(
              cartItems.map((ci) => ci.product.category.toLowerCase())
            );
            const upsells = allProducts
              .filter((p) => p.active !== false && p.stock > 0 && !inCartIds.has(p.id))
              .sort((a, b) => {
                // Prioritize items that fit remaining free-shipping gap, then same category, then rating
                if (remainingForFreeShipping > 0) {
                  const aClosesGap = a.price >= remainingForFreeShipping * 0.5 && a.price <= remainingForFreeShipping * 1.4 ? 1 : 0;
                  const bClosesGap = b.price >= remainingForFreeShipping * 0.5 && b.price <= remainingForFreeShipping * 1.4 ? 1 : 0;
                  if (bClosesGap !== aClosesGap) return bClosesGap - aClosesGap;
                }
                const aSame = cartCategories.has(a.category.toLowerCase()) ? 1 : 0;
                const bSame = cartCategories.has(b.category.toLowerCase()) ? 1 : 0;
                if (bSame !== aSame) return bSame - aSame;
                return b.rating - a.rating;
              })
              .slice(0, 3);

            if (upsells.length === 0) return null;
            return (
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  Frequently Bought Together
                </p>
                <div className="space-y-2">
                  {upsells.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-xl p-2"
                    >
                      {p.image ? (
                        <MediaImg
                          src={p.image}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg object-cover bg-slate-100 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-400 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-bold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] font-black text-indigo-600 tabular-nums">
                          {formatCurrency(p.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddUpsell(p)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1 transition shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Footer Summary */}
        {cartItems.length > 0 && (
          <div className="p-6 border-t border-slate-200 bg-slate-50 space-y-4">
            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(subtotal)}
                </span>
              </div>

              <div className="flex justify-between">
                <span>Delivery Charges:</span>
                <span className="tabular-nums">
                  {shippingFee === 0 ? (
                    <strong className="text-emerald-600 font-bold">FREE</strong>
                  ) : (
                    formatCurrency(shippingFee)
                  )}
                </span>
              </div>

              <div className="flex justify-between text-base font-black text-slate-900 pt-2 border-t border-slate-200">
                <span>Total:</span>
                <span className="text-indigo-600 tabular-nums">{formatCurrency(grandTotal)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onProceedToCheckout();
              }}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3.5 rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
            >
              <span>
                {hasDigitalPayment ? 'Proceed to Checkout' : 'Checkout (Cash on Delivery)'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-indigo-500" />
                <span>
                  {hasDigitalPayment
                    ? `COD & Online • ${settings.shipping.estimatedDeliveryTime}`
                    : `Pay on Delivery • ${settings.shipping.estimatedDeliveryTime}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>7-Day Checking Warranty</span>
              </span>
            </div>
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
