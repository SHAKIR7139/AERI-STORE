import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Order, StoreSettings } from '../types';
import { formatCurrency } from '../utils/currency';
import { formatWhatsAppTarget } from '../utils/storeSync';
import { cancelMyOrder } from '../services/storeService';
import { lockBodyScroll } from '../utils/scrollLock';
import { MediaImg } from './MediaImg';
import {
  X,
  Package,
  Truck,
  MapPin,
  Phone,
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  XCircle,
} from 'lucide-react';

interface MyOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  settings: StoreSettings;
  onOpenTrackOrder?: () => void;
}

export const MyOrdersModal: React.FC<MyOrdersModalProps> = ({
  isOpen,
  onClose,
  orders,
  settings,
  onOpenTrackOrder,
}) => {
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<Order | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmCancelOrder(null);
      setIsCancelling(false);
      setErrorMessage(null);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const whatsappDisplayNumber = settings.supportPhone?.trim() || '03193976872';
  const whatsappUrl = `https://wa.me/${formatWhatsAppTarget(whatsappDisplayNumber)}`;

  const getStatusBadge = (status: Order['orderStatus']) => {
    switch (status) {
      case 'pending':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'confirmed':
      case 'processing':
        return 'bg-indigo-100 text-indigo-800 border-indigo-200';
      case 'shipped':
        return 'bg-sky-100 text-sky-800 border-sky-200';
      case 'delivered':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'cancelled':
        return 'bg-rose-600 text-white border-rose-600';
    }
  };

  const getStatusLabel = (status: Order['orderStatus']) => {
    switch (status) {
      case 'pending':
        return 'Pending';
      case 'confirmed':
        return 'Confirmed';
      case 'processing':
        return 'Processing';
      case 'shipped':
        return 'Shipped';
      case 'delivered':
        return 'Delivered';
      case 'cancelled':
        return 'Cancelled';
    }
  };

  const getPaymentMethodLabel = (method: Order['paymentMethod']) => {
    switch (method) {
      case 'cod':
        return 'Cash on Delivery';
      case 'easypaisa':
        return 'EasyPaisa';
      case 'jazzcash':
        return 'JazzCash';
      case 'bank_transfer':
        return 'Bank Transfer';
    }
  };

  const getTrackingStepIndex = (status: Order['orderStatus']) => {
    switch (status) {
      case 'pending':
        return 0;
      case 'confirmed':
      case 'processing':
        return 1;
      case 'shipped':
        return 2;
      case 'delivered':
        return 3;
      default:
        return -1;
    }
  };

  const handleConfirmCancel = async () => {
    if (!confirmCancelOrder || isCancelling) return;
    setIsCancelling(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await cancelMyOrder(confirmCancelOrder.id);
      setConfirmCancelOrder(null);
      setSuccessMessage('Your order has been cancelled successfully');
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.toLowerCase().includes('whatsapp') || msg.toLowerCase().includes('permission')) {
        setErrorMessage('Cannot cancel this order, please contact on WhatsApp');
      } else {
        setErrorMessage(msg || 'Could not cancel order. Please try again.');
      }
      setConfirmCancelOrder(null);
    } finally {
      setIsCancelling(false);
    }
  };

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
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        style={{
          maxHeight: '90vh',
          overscrollBehavior: 'contain',
        }}
        className="bg-white rounded-3xl max-w-3xl w-full flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200 relative"
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Order History</h2>
              <p className="text-xs text-slate-500">
                {orders.length} previous {orders.length === 1 ? 'purchase' : 'purchases'} &bull; Live status tracking
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenTrackOrder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTrackOrder();
                }}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-xs font-bold text-indigo-600 transition whitespace-nowrap"
              >
                Track Another Order #
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Order History"
              className="p-2 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-200/60 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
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
          className="p-4 sm:p-6 space-y-4 flex-1 min-h-0 bg-slate-50/40"
        >
          {successMessage && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold text-emerald-800">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessMessage(null)}
                className="text-emerald-600 hover:text-emerald-900 p-1"
                aria-label="Dismiss success message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold text-rose-800">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-rose-600 hover:text-rose-900 p-1"
                aria-label="Dismiss error message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {orders.length === 0 ? (
            <div className="text-center py-14 bg-white rounded-2xl border border-slate-200">
              <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-900">No orders yet</h3>
              <p className="text-xs text-slate-500 mt-1 px-4">
                Orders you place on {settings.storeName} will appear here for live tracking.
              </p>
              {onOpenTrackOrder && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTrackOrder();
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Track Order by #</span>
                </button>
              )}
            </div>
          ) : (
            orders.map((ord) => {
              const canCancel =
                ord.orderStatus === 'pending' || ord.orderStatus === 'confirmed';

              return (
                <div
                  key={ord.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-black text-indigo-600">
                          {ord.orderNumber}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${getStatusBadge(
                            ord.orderStatus
                          )}`}
                        >
                          {getStatusLabel(ord.orderStatus)}
                        </span>
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-slate-100 text-slate-700 border-slate-200">
                          {getPaymentMethodLabel(ord.paymentMethod)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Placed on {new Date(ord.createdAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        Total
                      </span>
                      <span className="text-base font-black text-slate-900 tabular-nums">
                        {formatCurrency(ord.total)}
                      </span>
                    </div>
                  </div>

                  {/* Live Order Status Progress */}
                  {ord.orderStatus !== 'cancelled' && (
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                      <div className="grid grid-cols-4 gap-2 text-center">
                        {[
                          { label: 'Placed', step: 0 },
                          { label: ord.orderStatus === 'processing' ? 'Processing' : 'Confirmed', step: 1 },
                          { label: 'Shipped', step: 2 },
                          { label: 'Delivered', step: 3 },
                        ].map((stage) => {
                          const currentIdx = getTrackingStepIndex(ord.orderStatus);
                          const isDone = currentIdx >= stage.step;
                          const isCurrent = currentIdx === stage.step;
                          return (
                            <div key={stage.step} className="space-y-1.5">
                              <div
                                className={`h-1.5 rounded-full transition-colors ${
                                  isDone ? 'bg-indigo-600' : 'bg-slate-200'
                                }`}
                              />
                              <p
                                className={`text-[10px] font-bold leading-tight ${
                                  isCurrent
                                    ? 'text-indigo-700'
                                    : isDone
                                    ? 'text-slate-700'
                                    : 'text-slate-400'
                                }`}
                              >
                                {stage.label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(ord.courierName || ord.trackingNumber) && (
                    <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 flex items-center gap-2.5 text-xs text-sky-900">
                      <Truck className="w-4 h-4 text-sky-600 shrink-0" />
                      <div>
                        <span className="font-bold">
                          Dispatched via {ord.courierName || 'Courier'}
                        </span>
                        {ord.trackingNumber && (
                          <p className="font-mono text-[11px] text-sky-800 mt-0.5">
                            Tracking #: <strong>{ord.trackingNumber}</strong>
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {ord.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MediaImg
                            src={item.image}
                            alt={item.productName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">{item.productName}</p>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              {item.selectedVariant && (
                                <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold px-1.5 py-0.5 rounded">
                                  {item.selectedVariant}
                                </span>
                              )}
                              <span>
                                {item.quantity} x {formatCurrency(item.price)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="font-bold text-slate-900 shrink-0 tabular-nums">
                          {formatCurrency(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                    {ord.discount > 0 && (
                      <div className="flex items-center justify-between text-xs text-emerald-700 font-semibold px-2.5 pt-1">
                        <span>Discount ({ord.promoCode || 'Promo'})</span>
                        <span className="tabular-nums">-{formatCurrency(ord.discount)}</span>
                      </div>
                    )}
                    {ord.transactionId && (
                      <div className="text-[11px] text-slate-600 px-2.5">
                        Transaction ID: <span className="font-mono font-bold">{ord.transactionId}</span>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                    <p className="font-bold text-slate-800 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>Delivery Details</span>
                    </p>
                    <p>{ord.shippingAddress.fullName}</p>
                    <p className="flex items-center gap-1 text-slate-500">
                      <Phone className="w-3 h-3" /> {ord.customerPhone}
                    </p>
                    <p className="text-slate-500">
                      {ord.shippingAddress.address}, {ord.shippingAddress.city}
                    </p>
                  </div>

                  {/* Cancel Order Action / WhatsApp Message */}
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    {canCancel ? (
                      <>
                        <p className="text-[11px] text-slate-500">
                          You can cancel this order before it is shipped.
                        </p>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelOrder(ord)}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition min-h-[40px]"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Cancel Order</span>
                        </button>
                      </>
                    ) : (
                      <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                        <p className="text-xs font-semibold text-slate-600">
                          Cannot cancel this order, please contact on WhatsApp
                        </p>
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg transition shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp Support</span>
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Confirmation Popup */}
        {confirmCancelOrder && (
          <div
            onClick={() => !isCancelling && setConfirmCancelOrder(null)}
            className="absolute inset-0 z-20 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200 text-center space-y-4 animate-in zoom-in-95 duration-150"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-slate-900">
                  Are you sure you want to cancel this order?
                </h3>
                <p className="text-xs text-slate-500">
                  Order <span className="font-mono font-bold text-slate-700">{confirmCancelOrder.orderNumber}</span> ({formatCurrency(confirmCancelOrder.total)})
                </p>
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => setConfirmCancelOrder(null)}
                  className="flex-1 min-h-[42px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition disabled:opacity-50"
                >
                  No
                </button>
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={handleConfirmCancel}
                  className="flex-1 min-h-[42px] px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition shadow-md disabled:opacity-50"
                >
                  {isCancelling ? 'Cancelling...' : 'Yes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
