import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { OrderTrackingSummary, StoreSettings } from '../types';
import { lookupOrderStatus } from '../services/storeService';
import { formatCurrency } from '../utils/currency';
import { formatWhatsAppTarget } from '../utils/storeSync';
import { lockBodyScroll } from '../utils/scrollLock';
import {
  X,
  Search,
  Package,
  Truck,
  Phone,
  Hash,
  AlertCircle,
  MessageCircle,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react';

interface TrackOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
}

export const TrackOrderModal: React.FC<TrackOrderModalProps> = ({
  isOpen,
  onClose,
  settings,
}) => {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrderTrackingSummary | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const whatsappDisplayNumber = settings.supportPhone?.trim() || '03193976872';
  const whatsappUrl = `https://wa.me/${formatWhatsAppTarget(whatsappDisplayNumber)}`;

  const getStepIndex = (status: OrderTrackingSummary['orderStatus']) => {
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

  const getStatusBadge = (status: OrderTrackingSummary['orderStatus']) => {
    switch (status) {
      case 'confirmed':
      case 'processing':
        return 'bg-indigo-100 text-indigo-800 border-indigo-200';
      case 'shipped':
        return 'bg-sky-100 text-sky-800 border-sky-200';
      case 'delivered':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'cancelled':
        return 'bg-rose-600 text-white border-rose-600';
      default:
        return 'bg-amber-100 text-amber-800 border-amber-200';
    }
  };

  const getPaymentLabel = (method: OrderTrackingSummary['paymentMethod']) => {
    switch (method) {
      case 'easypaisa':
        return 'EasyPaisa';
      case 'jazzcash':
        return 'JazzCash';
      case 'bank_transfer':
        return 'Bank Transfer';
      default:
        return 'Cash on Delivery (COD)';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setResult(null);
    setSearched(false);

    const cleanOrder = orderNumber.trim().toUpperCase();
    const digits = phone.replace(/\D/g, '');
    if (!cleanOrder) {
      setError('Please enter your Order Number (e.g. AERI-123456).');
      return;
    }
    if (digits.length < 7) {
      setError('Please enter the phone number used when placing the order.');
      return;
    }

    setLoading(true);
    try {
      const found = await lookupOrderStatus(cleanOrder, digits);
      setResult(found);
      setSearched(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to check order status right now. Please try again.');
    } finally {
      setLoading(false);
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
        className="bg-white rounded-3xl max-w-lg w-full flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200"
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Track Your Order</h2>
              <p className="text-xs text-slate-500">
                Enter your Order # and Phone Number to check live delivery progress
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Track Order"
            className="p-2 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-200/60 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          data-modal-scrollable="true"
          style={{
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
          className="p-4 sm:p-6 space-y-4 flex-1 min-h-0"
        >
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Order Number *
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={orderNumber}
                  onChange={(e) => {
                    setOrderNumber(e.target.value.toUpperCase());
                    if (error) setError(null);
                  }}
                  placeholder="AERI-123456"
                  className="w-full min-h-[42px] pl-9 pr-3.5 py-2 text-xs font-mono uppercase bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Phone Number *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="03XXXXXXXXX"
                  className="w-full min-h-[42px] pl-9 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs font-semibold text-rose-700">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-sm"
            >
              <Search className="w-4 h-4" />
              <span>{loading ? 'Checking Status...' : 'Track Order Status'}</span>
            </button>
          </form>

          {searched && !result && !error && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-center space-y-2">
              <Package className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-xs font-bold text-slate-800">
                No order matched that Order # and Phone Number
              </p>
              <p className="text-[11px] text-slate-500">
                Double-check your Order Number (e.g. AERI-123456) and phone digits, or message us on WhatsApp.
              </p>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2 rounded-xl transition mt-1"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Ask on WhatsApp ({whatsappDisplayNumber})</span>
              </a>
            </div>
          )}

          {result && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-black text-indigo-600">
                      {result.orderNumber}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${getStatusBadge(
                        result.orderStatus
                      )}`}
                    >
                      {result.orderStatus}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>Placed {new Date(result.createdAt).toLocaleString()}</span>
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Total
                  </span>
                  <span className="text-sm font-black text-slate-900 tabular-nums">
                    {formatCurrency(result.total)}
                  </span>
                </div>
              </div>

              {result.orderStatus === 'cancelled' ? (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-rose-800">
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>This order has been cancelled.</span>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-3">
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      { label: 'Placed', step: 0 },
                      {
                        label: result.orderStatus === 'processing' ? 'Processing' : 'Confirmed',
                        step: 1,
                      },
                      { label: 'Shipped', step: 2 },
                      { label: 'Delivered', step: 3 },
                    ].map((st) => {
                      const currentIdx = getStepIndex(result.orderStatus);
                      const isDone = currentIdx >= st.step;
                      const isCurrent = currentIdx === st.step;
                      return (
                        <div key={st.step} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full ${
                              isDone ? 'bg-indigo-600' : 'bg-slate-200'
                            }`}
                          />
                          <p
                            className={`text-[10px] font-bold ${
                              isCurrent
                                ? 'text-indigo-700'
                                : isDone
                                ? 'text-slate-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {st.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(result.courierName || result.trackingNumber) && (
                <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 flex items-center gap-2.5 text-xs text-sky-900">
                  <Truck className="w-4 h-4 text-sky-600 shrink-0" />
                  <div>
                    <p className="font-bold">
                      Courier: {result.courierName || 'Assigned Courier'}
                    </p>
                    {result.trackingNumber && (
                      <p className="font-mono text-[11px] text-sky-800">
                        Tracking #: <strong>{result.trackingNumber}</strong>
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>Payment:</span>
                  <span className="font-bold text-slate-900">
                    {getPaymentLabel(result.paymentMethod)} ({result.paymentStatus.replace('_', ' ')})
                  </span>
                </div>
                <div className="pt-1.5 border-t border-slate-100">
                  <span className="text-[11px] font-bold text-slate-500 block mb-0.5">
                    Items ({result.itemCount})
                  </span>
                  <p className="text-slate-800 font-medium">{result.itemsSummary}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Live synced status
                </span>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Need help?</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
