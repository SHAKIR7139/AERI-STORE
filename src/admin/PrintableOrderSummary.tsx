import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Order, StoreSettings } from '../types';
import { formatCurrency } from '../utils/currency';
import { lockBodyScroll } from '../utils/scrollLock';
import {
  Printer,
  X,
  Check,
  Copy,
  Package,
  MapPin,
  Phone,
  Truck,
  User as UserIcon,
  Download,
} from 'lucide-react';
import { downloadOrderReceiptImage } from '../utils/receiptGenerator';

interface PrintableOrderSummaryProps {
  order: Order | null;
  settings: StoreSettings;
  onClose: () => void;
}

function formatPaymentMethod(method: Order['paymentMethod']): string {
  switch (method) {
    case 'cod':
      return 'Cash on Delivery (COD)';
    case 'easypaisa':
      return 'Easypaisa';
    case 'jazzcash':
      return 'JazzCash';
    case 'bank_transfer':
      return 'Bank Transfer';
    default:
      return String(method).toUpperCase();
  }
}

export const PrintableOrderSummary: React.FC<PrintableOrderSummaryProps> = ({
  order,
  settings,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloadedNote, setDownloadedNote] = useState<string | null>(null);
  const [printMode, setPrintMode] = useState<'slip' | 'label'>('slip');

  useEffect(() => {
    if (!order) return;
    return lockBodyScroll();
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  if (!order || typeof document === 'undefined') return null;

  const storeName = (settings.storeName || 'Aeri Store').replace(/Aeri\.Store/gi, 'Aeri Store');
  const supportPhone = settings.supportPhone || '03193976872';
  const businessAddress = settings.businessAddress || 'Hyderabad, Sindh, Pakistan';

  const buildReceiptData = () => ({
    storeName,
    supportPhone,
    businessAddress,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    phone: order.customerPhone,
    address: order.shippingAddress?.address || '',
    city: order.shippingAddress?.city || '',
    paymentLabel: formatPaymentMethod(order.paymentMethod),
    transactionId: order.transactionId,
    customerNotes: order.customerNotes,
    items: order.items.map((it) => ({
      name: it.productName,
      selectedVariant: it.selectedVariant,
      quantity: it.quantity,
      price: it.price,
    })),
    subtotal: order.subtotal,
    discount: order.discount,
    promoCode: order.promoCode,
    deliveryCharges: order.shippingFee,
    total: order.total,
  });

  const handleDownloadPng = () => {
    const ok = downloadOrderReceiptImage(buildReceiptData());
    if (ok) {
      setDownloadedNote(`Receipt image saved (Aeri-Receipt-${order.orderNumber}.png).`);
      window.setTimeout(() => setDownloadedNote(null), 3500);
    }
  };

  const handlePrint = () => {
    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }
    if (inIframe) {
      downloadOrderReceiptImage(buildReceiptData());
      setDownloadedNote(
        'Preview blocks browser print — receipt PNG downloaded automatically.'
      );
      window.setTimeout(() => setDownloadedNote(null), 4000);
      return;
    }
    try {
      window.print();
    } catch {
      handleDownloadPng();
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `${storeName} - ORDER FULFILLMENT SUMMARY`,
      `Order #: ${order.orderNumber}`,
      `Date: ${new Date(order.createdAt).toLocaleString()}`,
      `Status: ${order.orderStatus.toUpperCase()}`,
      `Payment: ${formatPaymentMethod(order.paymentMethod)} (${order.paymentStatus})`,
      ``,
      `CUSTOMER DETAILS`,
      `Name: ${order.customerName}`,
      `Phone: ${order.customerPhone}`,
      `Address: ${order.shippingAddress?.address || ''}${
        order.shippingAddress?.city ? `, ${order.shippingAddress.city}` : ''
      }`,
      ...(order.courierName ? [`Courier: ${order.courierName}`] : []),
      ...(order.trackingNumber ? [`Tracking #: ${order.trackingNumber}`] : []),
      ``,
      `ITEMS (${order.items.reduce((sum, i) => sum + i.quantity, 0)})`,
      ...order.items.map(
        (it, idx) =>
          `${idx + 1}. ${it.productName} — ${it.quantity} x ${formatCurrency(
            it.price
          )} = ${formatCurrency(it.price * it.quantity)}`
      ),
      ``,
      `Subtotal: ${formatCurrency(order.subtotal)}`,
      ...(order.discount > 0 ? [`Discount: -${formatCurrency(order.discount)}`] : []),
      `Delivery: ${order.shippingFee === 0 ? 'FREE' : formatCurrency(order.shippingFee)}`,
      `TOTAL: ${formatCurrency(order.total)}`,
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const totalUnits = order.items.reduce((sum, i) => sum + Number(i.quantity || 0), 0);

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto overscroll-contain print:static print:inset-auto print:bg-white print:p-0 print:block print:overflow-visible"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden print:max-w-none print:max-h-none print:shadow-none print:border-0 print:rounded-none print:overflow-visible"
      >
        {/* Screen-Only Action Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Order Fulfillment Summary</h2>
              <p className="text-[11px] text-slate-500 font-mono">{order.orderNumber}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Print layout"
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/80 border border-slate-200"
            >
              <button
                type="button"
                onClick={() => setPrintMode('slip')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition ${
                  printMode === 'slip'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Full Slip
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('label')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold transition ${
                  printMode === 'label'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Shipping Label
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copy Text</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span className="hidden sm:inline">Save Image</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close printable summary"
              className="min-h-[38px] min-w-[38px] p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {downloadedNote && (
          <div className="px-4 sm:px-6 py-2 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-700 print:hidden">
            {downloadedNote}
          </div>
        )}

        {/* Printable Document Content */}
        <div
          data-modal-scrollable="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-8 space-y-6 bg-white text-slate-900 print:overflow-visible print:p-6"
        >
          {printMode === 'label' ? (
            <div className="max-w-[384px] mx-auto border-2 border-slate-900 rounded-xl p-5 space-y-4 bg-white text-slate-900 print:max-w-[4in] print:rounded-none print:border-2">
              <div className="flex items-start justify-between gap-3 border-b-2 border-slate-900 pb-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    FROM
                  </p>
                  <p className="text-sm font-black uppercase tracking-tight text-slate-900">
                    {storeName}
                  </p>
                  <p className="text-[11px] text-slate-700 leading-snug">{businessAddress}</p>
                  <p className="text-[11px] font-bold text-slate-900 tabular-nums mt-0.5">
                    Tel: {supportPhone}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    ORDER #
                  </p>
                  <p className="text-xs font-mono font-black text-slate-900">{order.orderNumber}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {new Date(order.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <div className="space-y-1 border-b-2 border-slate-900 pb-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  TO (DELIVER TO)
                </p>
                <p className="text-base font-black text-slate-900 leading-tight">
                  {order.shippingAddress?.fullName || order.customerName}
                </p>
                <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                  {order.customerPhone}
                </p>
                <p className="text-xs font-semibold text-slate-800 leading-relaxed pt-0.5">
                  {order.shippingAddress?.address}
                </p>
                {(order.shippingAddress?.city || order.shippingAddress?.state) && (
                  <p className="text-sm font-black uppercase tracking-wide text-slate-900 pt-0.5">
                    {[order.shippingAddress?.city, order.shippingAddress?.state]
                      .filter(Boolean)
                      .join(', ')}
                    {order.shippingAddress?.zipCode ? ` ${order.shippingAddress.zipCode}` : ''}
                  </p>
                )}
              </div>

              <div
                className={`border-2 border-slate-900 rounded-lg p-3 text-center ${
                  order.paymentMethod === 'cod' && order.paymentStatus !== 'paid'
                    ? 'bg-slate-900 text-white print:bg-white print:text-slate-900'
                    : 'bg-emerald-50 text-emerald-950 border-emerald-700 print:bg-white print:text-slate-900 print:border-slate-900'
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-widest opacity-85">
                  {order.paymentMethod === 'cod' && order.paymentStatus !== 'paid'
                    ? 'COD — CASH TO COLLECT'
                    : `PAID (${formatPaymentMethod(order.paymentMethod)})`}
                </p>
                <p className="text-2xl font-black tabular-nums tracking-tight mt-0.5">
                  {order.paymentMethod === 'cod' && order.paymentStatus !== 'paid'
                    ? formatCurrency(order.total)
                    : 'PAID'}
                </p>
              </div>

              {(order.courierName || order.trackingNumber) && (
                <div className="flex items-center justify-between gap-2 text-[11px] border-b border-dashed border-slate-400 pb-2.5">
                  <span className="font-bold text-slate-700">
                    Courier: <strong className="text-slate-900">{order.courierName || '—'}</strong>
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {order.trackingNumber || ''}
                  </span>
                </div>
              )}

              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between font-bold uppercase tracking-wider text-slate-500 text-[10px]">
                  <span>Items Summary</span>
                  <span className="tabular-nums">Total Qty: {totalUnits}</span>
                </div>
                <ul className="space-y-1 text-slate-800 font-semibold">
                  {order.items.map((item, idx) => (
                    <li key={idx} className="flex justify-between gap-2">
                      <span className="truncate">
                        {item.productName}
                        {item.selectedVariant ? ` (${item.selectedVariant})` : ''}
                      </span>
                      <span className="font-black tabular-nums shrink-0">&times;{item.quantity}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {order.customerNotes && (
                <p className="text-[10px] text-slate-700 border-t border-dashed border-slate-400 pt-2">
                  <strong className="uppercase">Note:</strong> {order.customerNotes}
                </p>
              )}

              <p className="text-[10px] text-center font-bold uppercase tracking-wider text-slate-500 border-t border-slate-200 pt-2">
                Handle With Care &bull; Thank You For Shopping!
              </p>
            </div>
          ) : (
            <>
          {/* Store & Slip Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 uppercase">
                {storeName}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">{businessAddress}</p>
              <p className="text-xs text-slate-600">Support / WhatsApp: {supportPhone}</p>
            </div>

            <div className="sm:text-right space-y-1">
              <span className="inline-block px-2.5 py-1 bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider rounded-md print:border print:border-slate-900 print:text-slate-900 print:bg-transparent">
                Fulfillment &amp; Packing Summary
              </span>
              <p className="text-sm font-mono font-black text-slate-900 pt-1">
                {order.orderNumber}
              </p>
              <p className="text-[11px] text-slate-500">
                Order Date: {new Date(order.createdAt).toLocaleString()}
              </p>
            </div>
          </div>

          {/* Status & Payment Metadata Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs print:bg-white">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Order Status
              </span>
              <span className="font-extrabold uppercase text-slate-900 mt-0.5 block">
                {order.orderStatus}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Payment Method
              </span>
              <span className="font-bold text-slate-900 mt-0.5 block">
                {formatPaymentMethod(order.paymentMethod)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Payment Status
              </span>
              <span className="font-bold uppercase text-slate-900 mt-0.5 block">
                {order.paymentStatus.replace('_', ' ')}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Total Items
              </span>
              <span className="font-extrabold text-slate-900 mt-0.5 block tabular-nums">
                {totalUnits} unit{totalUnits === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Customer & Shipping Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-2">
                <UserIcon className="w-3.5 h-3.5" />
                <span>Customer Details</span>
              </div>
              <p className="text-sm font-extrabold text-slate-900">{order.customerName}</p>
              <p className="text-xs text-slate-700 flex items-center gap-1.5 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{order.customerPhone}</span>
              </p>
              {order.customerEmail && order.customerEmail !== 'cod-guest@aeri.store' && (
                <p className="text-xs text-slate-600 break-all">{order.customerEmail}</p>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-2">
                <MapPin className="w-3.5 h-3.5" />
                <span>Delivery Address</span>
              </div>
              <p className="text-sm font-extrabold text-slate-900">
                {order.shippingAddress?.fullName || order.customerName}
              </p>
              <p className="text-xs text-slate-700 leading-relaxed">
                {order.shippingAddress?.address}
                {order.shippingAddress?.city ? `, ${order.shippingAddress.city}` : ''}
                {order.shippingAddress?.state ? `, ${order.shippingAddress.state}` : ''}
                {order.shippingAddress?.zipCode ? ` ${order.shippingAddress.zipCode}` : ''}
              </p>
            </div>
          </div>

          {/* Dispatch / Courier Tracking Strip */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-2">
              <Truck className="w-3.5 h-3.5" />
              <span>Fulfillment &amp; Dispatch Tracking</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500">Courier Partner: </span>
                <span className="font-bold text-slate-900">
                  {order.courierName || '____________________________'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Tracking #: </span>
                <span className="font-mono font-bold text-slate-900">
                  {order.trackingNumber || '____________________________'}
                </span>
              </div>
            </div>

            {(order.customerNotes || order.adminNotes) && (
              <div className="pt-2 border-t border-slate-100 text-xs space-y-1">
                {order.customerNotes && (
                  <p className="text-slate-700">
                    <span className="font-bold">Customer Note:</span> {order.customerNotes}
                  </p>
                )}
                {order.adminNotes && (
                  <p className="text-slate-700">
                    <span className="font-bold">Admin Note:</span> {order.adminNotes}
                  </p>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-700">
              <span className="inline-flex items-center gap-2">
                <span className="w-3.5 h-3.5 border border-slate-500 rounded-xs inline-block" />
                Items Picked &amp; Verified
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3.5 h-3.5 border border-slate-500 rounded-xs inline-block" />
                Safely Packed
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3.5 h-3.5 border border-slate-500 rounded-xs inline-block" />
                Dispatched to Rider / Courier
              </span>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 print:bg-white">
              <Package className="w-3.5 h-3.5" />
              <span>Order Items</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500 bg-slate-50/50 print:bg-white">
                    <th className="py-2.5 px-4 font-bold w-10">#</th>
                    <th className="py-2.5 px-4 font-bold">Product</th>
                    <th className="py-2.5 px-4 font-bold text-right">Qty</th>
                    <th className="py-2.5 px-4 font-bold text-right">Unit Price</th>
                    <th className="py-2.5 px-4 font-bold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-3 px-4 text-slate-500 tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{item.productName}</p>
                        <p className="text-[10px] font-mono text-slate-400">
                          ID: {item.productId}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700 tabular-nums">
                        {formatCurrency(item.price)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                        {formatCurrency(item.price * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Totals */}
          <div className="flex justify-end">
            <div className="w-full sm:w-72 border border-slate-200 rounded-xl p-4 space-y-2 text-xs bg-slate-50/60 print:bg-white">
              <div className="flex justify-between text-slate-600">
                <span>Items Subtotal</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(order.subtotal)}
                </span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-semibold tabular-nums">
                    -{formatCurrency(order.discount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Delivery Charges</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {order.shippingFee === 0 ? 'FREE' : formatCurrency(order.shippingFee)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-300 flex justify-between text-sm font-black text-slate-900">
                <span>
                  {order.paymentMethod === 'cod' ? 'COD Amount to Collect' : 'Order Total'}
                </span>
                <span className="tabular-nums">{formatCurrency(order.total)}</span>
              </div>
            </div>
          </div>

          {/* Print Footer */}
          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              {storeName} &bull; {supportPhone}
            </span>
            <span>Printed on {new Date().toLocaleString()}</span>
          </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
