import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Order, StoreSettings, User, UserProfile } from '../types';
import { formatCurrency } from '../utils/currency';
import { loadUserProfile } from '../services/storeService';
import { lockBodyScroll } from '../utils/scrollLock';
import {
  X,
  Package,
  Calendar,
  MapPin,
  Phone,
  Mail,
  LogOut,
  CheckCircle2,
  Clock,
  Truck,
  XCircle,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  orders: Order[];
  settings: StoreSettings;
  onLogout: () => void;
  onOpenFullOrderTracker?: () => void;
}

const OrderItemThumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  const trimmed = (src || '').trim();
  const isSafe =
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed);

  if (!trimmed || !isSafe || failed) {
    return (
      <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={trimmed}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
    />
  );
};

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  orders,
  settings,
  onLogout,
  onOpenFullOrderTracker,
}) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !currentUser?.id || !currentUser.emailVerified) {
      return;
    }
    let active = true;
    setProfileLoading(true);
    loadUserProfile(currentUser.id)
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch(() => {
        if (active) setProfile(null);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, currentUser?.id, currentUser?.emailVerified]);

  if (!isOpen || !currentUser || typeof document === 'undefined') return null;

  const initials = currentUser.name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const getStatusMeta = (status: Order['orderStatus']) => {
    switch (status) {
      case 'pending':
        return {
          label: 'Pending',
          classes: 'bg-amber-50 text-amber-800 border-amber-200',
          icon: <Clock className="w-3 h-3 text-amber-600 shrink-0" />,
        };
      case 'confirmed':
        return {
          label: 'Confirmed',
          classes: 'bg-indigo-50 text-indigo-800 border-indigo-200',
          icon: <CheckCircle2 className="w-3 h-3 text-indigo-600 shrink-0" />,
        };
      case 'processing':
        return {
          label: 'Processing',
          classes: 'bg-indigo-50 text-indigo-800 border-indigo-200',
          icon: <Package className="w-3 h-3 text-indigo-600 shrink-0" />,
        };
      case 'shipped':
        return {
          label: 'Shipped',
          classes: 'bg-sky-50 text-sky-800 border-sky-200',
          icon: <Truck className="w-3 h-3 text-sky-600 shrink-0" />,
        };
      case 'delivered':
        return {
          label: 'Delivered',
          classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          icon: <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />,
        };
      case 'cancelled':
        return {
          label: 'Cancelled',
          classes: 'bg-rose-50 text-rose-800 border-rose-200',
          icon: <XCircle className="w-3 h-3 text-rose-600 shrink-0" />,
        };
    }
  };

  const formatCreatedDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Date unavailable';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const totalSpent = orders
    .filter((o) => o.orderStatus !== 'cancelled')
    .reduce((sum, o) => sum + o.total, 0);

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
        aria-labelledby="user-profile-modal-title"
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        style={{
          maxHeight: '90vh',
          overscrollBehavior: 'contain',
        }}
        className="bg-white rounded-3xl max-w-2xl w-full flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            {currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-2xl border-2 border-indigo-500 object-cover shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 border-2 border-indigo-500 flex items-center justify-center text-indigo-700 font-black text-sm shrink-0">
                {initials || 'CU'}
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="user-profile-modal-title"
                className="text-base sm:text-lg font-extrabold text-slate-900 truncate"
              >
                {profile?.name || currentUser.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                <span className="inline-flex items-center gap-1 truncate">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{currentUser.email}</span>
                </span>
                {currentUser.emailVerified && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Verified Account</span>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close User Profile"
            className="p-2 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-200/60 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          data-modal-scrollable="true"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          style={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
          className="p-4 sm:p-6 space-y-6 flex-1 min-h-0 bg-slate-50/40"
        >
          {/* Account Summary & Saved Delivery Address */}
          <section
            aria-label="Account summary"
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
          >
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                <p className="text-[11px] font-semibold text-slate-500">Total Orders</p>
                <p className="text-lg font-black text-slate-900 tabular-nums mt-0.5">
                  {orders.length}
                </p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                <p className="text-[11px] font-semibold text-slate-500">Total Spent</p>
                <p className="text-lg font-black text-indigo-600 tabular-nums mt-0.5">
                  {formatCurrency(totalSpent)}
                </p>
              </div>
            </div>

            {profileLoading ? (
              <p className="text-xs text-slate-400">Loading saved delivery profile...</p>
            ) : profile?.savedAddress || profile?.phone ? (
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-800 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Saved Delivery Details</span>
                </p>
                {(profile.savedAddress?.phone || profile.phone) && (
                  <p className="flex items-center gap-1.5 text-slate-600 tabular-nums">
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{profile.savedAddress?.phone || profile.phone}</span>
                  </p>
                )}
                {profile.savedAddress && (
                  <p className="text-slate-500">
                    {profile.savedAddress.address}, {profile.savedAddress.city}
                  </p>
                )}
              </div>
            ) : null}
          </section>

          {/* Dedicated Order History Section */}
          <section aria-labelledby="profile-order-history-heading" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="profile-order-history-heading"
                  className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2"
                >
                  <Package className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Order History</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {orders.length} past {orders.length === 1 ? 'order' : 'orders'} with item breakdown
                </p>
              </div>

              {orders.length > 0 && onOpenFullOrderTracker && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullOrderTracker();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:underline transition"
                >
                  <span>Live Tracker &amp; Cancel</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>

            {orders.length === 0 ? (
              <div className="text-center py-10 px-4 bg-white rounded-2xl border border-slate-200">
                <Package className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
                <p className="text-sm font-bold text-slate-900">No past orders yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Your {settings.storeName} orders, statuses, and item breakdowns will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {orders.map((ord) => {
                  const statusMeta = getStatusMeta(ord.orderStatus);
                  const totalUnits = ord.items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);

                  return (
                    <article
                      key={ord.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs"
                    >
                      {/* Order Header: Number, Status, Creation Date & Total */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-100">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs sm:text-sm font-black text-indigo-600">
                              {ord.orderNumber}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${statusMeta.classes}`}
                            >
                              {statusMeta.icon}
                              <span>{statusMeta.label}</span>
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Created {formatCreatedDate(ord.createdAt)}</span>
                          </p>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">
                            Order Total ({totalUnits} {totalUnits === 1 ? 'item' : 'items'})
                          </span>
                          <span className="text-sm sm:text-base font-black text-slate-900 tabular-nums">
                            {formatCurrency(ord.total)}
                          </span>
                        </div>
                      </div>

                      {/* Individual Item Breakdown */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                          Item Breakdown
                        </p>
                        <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl bg-slate-50/70 overflow-hidden">
                          {ord.items.map((item, idx) => (
                            <li
                              key={`${ord.id}-${item.productId}-${idx}`}
                              className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <OrderItemThumb src={item.image} alt={item.productName} />
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900 truncate">
                                    {item.productName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    Qty {item.quantity} &times; {formatCurrency(item.price)}
                                  </p>
                                </div>
                              </div>
                              <span className="font-extrabold text-slate-900 shrink-0 tabular-nums">
                                {formatCurrency(item.price * item.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Order Cost Breakdown Footer */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 tabular-nums">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>Subtotal: {formatCurrency(ord.subtotal)}</span>
                          <span>
                            Shipping:{' '}
                            {ord.shippingFee > 0 ? formatCurrency(ord.shippingFee) : 'FREE'}
                          </span>
                          {ord.discount > 0 && (
                            <span className="text-emerald-700 font-semibold">
                              Discount: -{formatCurrency(ord.discount)}
                            </span>
                          )}
                        </div>
                        {ord.courierName && (
                          <span className="text-sky-700 font-semibold">
                            {ord.courierName}
                            {ord.trackingNumber ? ` · #${ord.trackingNumber}` : ''}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 transition"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
