import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CartItem, PaymentMethod, PromoCode, StoreSettings, User } from '../types';
import { FloatingLabelInput } from './FloatingLabelInput';
import {
  CheckCircle2,
  Truck,
  ArrowLeft,
  ArrowRight,
  Building,
  User as UserIcon,
  MapPin,
  AlertCircle,
  Phone,
  MessageCircle,
  ShoppingBag,
  Package,
  Tag,
  Wallet,
  Landmark,
  Copy,
  Check,
  FileText,
  Search,
  Printer,
  Download,
  ShieldCheck,
} from 'lucide-react';
import { formatCurrency } from '../utils/currency';
import { formatWhatsAppTarget } from '../utils/storeSync';
import { downloadOrderReceiptImage } from '../utils/receiptGenerator';
import { trackMetaPurchase } from '../utils/metaPixel';
import { MediaImg } from './MediaImg';
import {
  loadUserProfile,
  recordCodOrderToFirestore,
  sendOrderConfirmationEmail,
} from '../services/storeService';
import { StoreInfoSection } from './StorePoliciesPage';

interface CheckoutPageProps {
  cartItems: CartItem[];
  settings: StoreSettings;
  currentUser?: User | null;
  onOrderPlaced: () => void;
  onOrderCreated?: (orderId: string) => void;
  onOpenMyOrders?: () => void;
  onOpenTrackOrder?: () => void;
  onBackToStore: () => void;
  onOpenPolicy?: (section: StoreInfoSection) => void;
}

interface ConfirmedOrderSummary {
  orderId: string;
  orderNumber: string;
  items: {
    name: string;
    selectedVariant?: string;
    quantity: number;
    price: number;
    image: string;
  }[];
  subtotal: number;
  discount: number;
  promoCode?: string;
  deliveryCharges: number;
  total: number;
  paymentMethod: PaymentMethod;
  transactionId?: string;
  senderAccount?: string;
  customerNotes?: string;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  whatsappUrl: string;
}

function getPaymentMethodTitle(method: PaymentMethod): string {
  switch (method) {
    case 'easypaisa':
      return 'EasyPaisa Transfer';
    case 'jazzcash':
      return 'JazzCash Transfer';
    case 'bank_transfer':
      return 'Bank Transfer';
    default:
      return 'Cash on Delivery (COD)';
  }
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  cartItems,
  settings,
  currentUser,
  onOrderPlaced,
  onOrderCreated,
  onOpenMyOrders,
  onOpenTrackOrder,
  onBackToStore,
  onOpenPolicy,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [saveProfileAddress, setSaveProfileAddress] = useState(true);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [transactionId, setTransactionId] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [copiedAccountKey, setCopiedAccountKey] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrderSummary | null>(null);
  const [receiptStatus, setReceiptStatus] = useState<string | null>(null);
  const [loadedFromLastOrder, setLoadedFromLastOrder] = useState(false);
  const prefilledUidRef = useRef<string | null>(null);

  // Auto-fill guest / repeat COD customer details saved on this device
  useEffect(() => {
    try {
      const raw = localStorage.getItem('aeri_last_checkout_customer_v1');
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        fullName?: string;
        phone?: string;
        address?: string;
        city?: string;
      };
      if (saved && (saved.fullName || saved.phone || saved.address || saved.city)) {
        setName((prev) => prev || saved.fullName || '');
        setPhone((prev) => prev || saved.phone || '');
        setAddress((prev) => prev || saved.address || '');
        setCity((prev) => prev || saved.city || '');
        setLoadedFromLastOrder(true);
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  // Auto-fill signed-in user's saved profile details
  useEffect(() => {
    if (!currentUser?.id || !currentUser.emailVerified) return;
    if (prefilledUidRef.current === currentUser.id) return;
    prefilledUidRef.current = currentUser.id;

    let cancelled = false;
    loadUserProfile(currentUser.id)
      .then((profile) => {
        if (cancelled) return;
        const saved = profile?.savedAddress;
        setName((prev) => prev || saved?.fullName || profile?.name || currentUser.name || '');
        setPhone((prev) => prev || saved?.phone || profile?.phone || '');
        setAddress((prev) => prev || saved?.address || '');
        setCity((prev) => prev || saved?.city || '');
      })
      .catch(() => {
        if (cancelled) return;
        setName((prev) => prev || currentUser.name || '');
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.emailVerified, currentUser?.name]);

  const availableMethods = useMemo<PaymentMethod[]>(() => {
    const list: PaymentMethod[] = [];
    if (settings.payments.cod.enabled !== false) {
      list.push('cod');
    }
    if (settings.payments.easypaisa.enabled) list.push('easypaisa');
    if (settings.payments.jazzcash.enabled) list.push('jazzcash');
    if (settings.payments.bankTransfer.enabled) list.push('bank_transfer');
    if (list.length === 0) list.push('cod');
    return list;
  }, [settings.payments]);

  useEffect(() => {
    if (!availableMethods.includes(paymentMethod)) {
      setPaymentMethod(availableMethods[0]);
    }
  }, [availableMethods, paymentMethod]);

  const whatsappDisplayNumber = settings.supportPhone?.trim() || '03193976872';
  const whatsappTargetNumber = formatWhatsAppTarget(whatsappDisplayNumber);

  const baseShippingFee = settings.shipping.baseShippingFee;
  const freeShippingThreshold = settings.shipping.freeShippingThreshold;

  const subtotal = cartItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  const discount = useMemo(() => {
    if (!appliedPromo || subtotal <= 0) return 0;
    if (appliedPromo.minOrder && subtotal < appliedPromo.minOrder) return 0;
    const rawDiscount =
      appliedPromo.type === 'fixed'
        ? appliedPromo.value
        : Math.round((subtotal * appliedPromo.value) / 100);
    return Math.max(0, Math.min(subtotal, rawDiscount));
  }, [appliedPromo, subtotal]);

  const deliveryCharges =
    cartItems.length === 0 || subtotal >= freeShippingThreshold ? 0 : baseShippingFee;
  const grandTotal = Math.max(0, subtotal - discount + deliveryCharges);

  const handleApplyPromo = () => {
    setPromoError(null);
    const normalized = promoInput.trim().toUpperCase();
    if (!normalized) {
      setPromoError('Enter a promo code first.');
      return;
    }
    const list = settings.promoCodes || [];
    const match = list.find(
      (p) => p.active !== false && p.code.trim().toUpperCase() === normalized
    );
    if (!match) {
      setPromoError('Invalid or expired promo code.');
      return;
    }
    if (match.minOrder && subtotal < match.minOrder) {
      setPromoError(`Minimum order of ${formatCurrency(match.minOrder)} required for ${match.code}.`);
      return;
    }
    setAppliedPromo(match);
    setPromoInput(match.code.toUpperCase());
  };

  const handleCopyValue = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedAccountKey(key);
    window.setTimeout(() => {
      setCopiedAccountKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const buildWhatsAppUrl = (order: Omit<ConfirmedOrderSummary, 'whatsappUrl'>): string => {
    const itemsText = order.items
      .map((it, idx) => {
        const variantPart = it.selectedVariant ? ` (${it.selectedVariant})` : '';
        return `${idx + 1}. ${it.name}${variantPart}\n   Qty: ${it.quantity} | Price: ${formatCurrency(
          it.price
        )} | Subtotal: ${formatCurrency(it.price * it.quantity)}`;
      })
      .join('\n');

    const lines = [
      `*New Order - ${settings.storeName}*`,
      `Order #: ${order.orderNumber}`,
      `Payment Method: ${getPaymentMethodTitle(order.paymentMethod)}`,
      ...(order.transactionId ? [`Transaction ID: ${order.transactionId}`] : []),
      ...(order.senderAccount ? [`Sender Account: ${order.senderAccount}`] : []),
      ``,
      `*Order Items:*`,
      itemsText,
      ``,
      ...(order.discount > 0
        ? [
            `Promo (${order.promoCode || 'DISCOUNT'}): -${formatCurrency(order.discount)}`,
          ]
        : []),
      `Delivery Charges: ${
        order.deliveryCharges === 0 ? 'FREE' : formatCurrency(order.deliveryCharges)
      }`,
      `*Total Payable: ${formatCurrency(order.total)}*`,
      ``,
      `*Customer Details:*`,
      `Name: ${order.customerName}`,
      `Phone: ${order.phone}`,
      `Address: ${order.address}`,
      `City: ${order.city}`,
      ...(order.customerNotes ? [`Notes: ${order.customerNotes}`] : []),
    ];

    return `https://wa.me/${whatsappTargetNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const openWhatsAppLink = (url: string) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (cartItems.length === 0) {
      setFormError('Your cart is empty. Please add a product first.');
      return;
    }

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanAddress = address.trim();
    const cleanCity = city.trim();
    const cleanTid = transactionId.trim();
    const cleanSender = senderAccount.trim();
    const cleanNotes = customerNotes.trim();

    if (!cleanName) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
      setFormError('Please enter a valid phone number.');
      return;
    }
    if (!cleanAddress || cleanAddress.length < 5) {
      setFormError('Please enter your complete delivery address.');
      return;
    }
    if (!cleanCity) {
      setFormError('Please enter your city.');
      return;
    }
    if (paymentMethod !== 'cod' && !cleanTid) {
      setFormError(
        `Please enter your ${getPaymentMethodTitle(paymentMethod)} Transaction ID (TID) after sending payment.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const effectivePromoCode =
        appliedPromo && discount > 0 ? appliedPromo.code.toUpperCase() : undefined;

      const res = await recordCodOrderToFirestore({
        customerName: cleanName,
        customerEmail: currentUser?.email || undefined,
        phone: cleanPhone,
        address: cleanAddress,
        city: cleanCity,
        items: cartItems.map((ci) => ({
          productId: ci.product.id,
          productName: ci.product.name,
          image: ci.product.image,
          price: ci.product.price,
          quantity: ci.quantity,
          selectedVariant: ci.selectedVariant,
        })),
        subtotal,
        discount,
        promoCode: effectivePromoCode,
        deliveryCharges,
        total: grandTotal,
        paymentMethod,
        transactionId: paymentMethod !== 'cod' ? cleanTid : undefined,
        senderAccount: paymentMethod !== 'cod' && cleanSender ? cleanSender : undefined,
        customerNotes: cleanNotes || undefined,
        saveAddressToProfile: Boolean(currentUser?.emailVerified && saveProfileAddress),
      });

      onOrderCreated?.(res.id);

      const orderSummary: Omit<ConfirmedOrderSummary, 'whatsappUrl'> = {
        orderId: res.id,
        orderNumber: res.orderNumber,
        items: cartItems.map((ci) => ({
          name: ci.product.name,
          selectedVariant: ci.selectedVariant,
          quantity: ci.quantity,
          price: ci.product.price,
          image: ci.product.image,
        })),
        subtotal,
        discount,
        promoCode: effectivePromoCode,
        deliveryCharges,
        total: grandTotal,
        paymentMethod,
        transactionId: paymentMethod !== 'cod' ? cleanTid : undefined,
        senderAccount: paymentMethod !== 'cod' && cleanSender ? cleanSender : undefined,
        customerNotes: cleanNotes || undefined,
        customerName: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        city: cleanCity,
      };

      const whatsappUrl = buildWhatsAppUrl(orderSummary);

      void fetch('/api/whatsapp-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          orderNumber: res.orderNumber,
          customerName: cleanName,
          phone: cleanPhone,
          address: cleanAddress,
          city: cleanCity,
          items: cartItems.map((ci) => ({
            productId: ci.product.id,
            productName: ci.product.name,
            selectedVariant: ci.selectedVariant,
            quantity: ci.quantity,
            price: ci.product.price,
          })),
          subtotal,
          discount,
          promoCode: effectivePromoCode,
          deliveryCharges,
          total: grandTotal,
          paymentMethod,
        }),
      }).catch(() => {});

      void sendOrderConfirmationEmail({
        orderNumber: res.orderNumber,
        customerName: cleanName,
        customerEmail: currentUser?.email || undefined,
        customerPhone: cleanPhone,
        address: cleanAddress,
        city: cleanCity,
        paymentMethod,
        subtotal,
        discount,
        shippingFee: deliveryCharges,
        total: grandTotal,
        promoCode: effectivePromoCode,
        items: cartItems.map((ci) => ({
          productName: ci.product.name,
          quantity: ci.quantity,
          price: ci.product.price,
          selectedVariant: ci.selectedVariant,
        })),
        storeName: settings.storeName,
        supportEmail: settings.supportEmail,
        supportPhone: settings.supportPhone,
      });

      trackMetaPurchase({
        orderNumber: res.orderNumber,
        total: grandTotal,
        items: cartItems,
      });
      try {
        localStorage.setItem(
          'aeri_last_checkout_customer_v1',
          JSON.stringify({
            fullName: cleanName,
            phone: cleanPhone,
            address: cleanAddress,
            city: cleanCity,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
      openWhatsAppLink(whatsappUrl);
      setConfirmedOrder({ ...orderSummary, whatsappUrl });
      onOrderPlaced();
    } catch (err: any) {
      setFormError(
        err?.message || 'Unable to place your order right now. Please check your items and retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    return (
      <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-xl mx-auto bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-200 text-center"
        >
          <motion.div
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.1 }}
            className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4"
          >
            <CheckCircle2 className="w-10 h-10" />
          </motion.div>

          <h1 className="text-xl sm:text-2xl font-black text-slate-900 mb-2">
            {confirmedOrder.paymentMethod === 'cod'
              ? 'Your order is confirmed, you will pay cash on delivery'
              : 'Your order has been placed & payment is awaiting verification'}
          </h1>
          <p className="text-xs text-slate-500 mb-6">
            Order{' '}
            <button
              type="button"
              onClick={() => handleCopyValue('orderNumber', confirmedOrder.orderNumber)}
              className="inline-flex items-center gap-1 font-mono font-bold text-indigo-600 hover:underline"
              title="Copy Order Number"
            >
              <span>{confirmedOrder.orderNumber}</span>
              {copiedAccountKey === 'orderNumber' ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>{' '}
            has been placed &bull; WhatsApp ({whatsappDisplayNumber})
          </p>

          <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200 text-left text-xs space-y-3 mb-6">
            <div className="space-y-1 border-b border-slate-200 pb-3">
              <p className="font-bold text-slate-900">{confirmedOrder.customerName}</p>
              <p className="text-slate-600">Phone: {confirmedOrder.phone}</p>
              <p className="text-slate-600">
                Address: {confirmedOrder.address}, {confirmedOrder.city}
              </p>
              <p className="text-indigo-700 font-bold pt-1">
                Payment: {getPaymentMethodTitle(confirmedOrder.paymentMethod)}
                {confirmedOrder.transactionId ? ` (TID: ${confirmedOrder.transactionId})` : ''}
              </p>
              {confirmedOrder.customerNotes && (
                <p className="text-slate-500 italic">Note: {confirmedOrder.customerNotes}</p>
              )}
            </div>

            <div className="space-y-1.5">
              {confirmedOrder.items.map((it, idx) => (
                <div key={idx} className="flex justify-between gap-3 text-slate-700">
                  <span>
                    {it.quantity}x {it.name}
                    {it.selectedVariant ? ` (${it.selectedVariant})` : ''}
                  </span>
                  <span className="font-semibold tabular-nums shrink-0">
                    {formatCurrency(it.price * it.quantity)}
                  </span>
                </div>
              ))}
              {confirmedOrder.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold pt-1">
                  <span>Promo ({confirmedOrder.promoCode || 'Discount'}):</span>
                  <span className="tabular-nums">-{formatCurrency(confirmedOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-500 pt-1">
                <span>Delivery Charges:</span>
                <span className="tabular-nums">
                  {confirmedOrder.deliveryCharges === 0
                    ? 'FREE'
                    : formatCurrency(confirmedOrder.deliveryCharges)}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-between font-black text-sm text-slate-900">
              <span>Total Payable:</span>
              <span className="text-indigo-600 tabular-nums">
                {formatCurrency(confirmedOrder.total)}
              </span>
            </div>
          </div>

          {receiptStatus && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 print:hidden">
              {receiptStatus}
            </div>
          )}

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 justify-center print:hidden">
            <button
              type="button"
              onClick={() => {
                const ok = downloadOrderReceiptImage({
                  storeName: settings.storeName,
                  supportPhone: whatsappDisplayNumber,
                  businessAddress: settings.businessAddress,
                  orderNumber: confirmedOrder.orderNumber,
                  customerName: confirmedOrder.customerName,
                  phone: confirmedOrder.phone,
                  address: confirmedOrder.address,
                  city: confirmedOrder.city,
                  paymentLabel: getPaymentMethodTitle(confirmedOrder.paymentMethod),
                  transactionId: confirmedOrder.transactionId,
                  customerNotes: confirmedOrder.customerNotes,
                  items: confirmedOrder.items,
                  subtotal: confirmedOrder.subtotal,
                  discount: confirmedOrder.discount,
                  promoCode: confirmedOrder.promoCode,
                  deliveryCharges: confirmedOrder.deliveryCharges,
                  total: confirmedOrder.total,
                });
                if (ok) {
                  setReceiptStatus(`Receipt image downloaded (Aeri-Receipt-${confirmedOrder.orderNumber}.png).`);
                }
              }}
              className="bg-white hover:bg-slate-50 text-slate-800 font-bold px-4 py-3.5 rounded-xl text-xs transition inline-flex items-center justify-center gap-2 border border-slate-200"
            >
              <Download className="w-4 h-4 text-indigo-600" />
              <span>Download Receipt</span>
            </button>
            <button
              type="button"
              onClick={() => {
                let inIframe = false;
                try {
                  inIframe = window.self !== window.top;
                } catch {
                  inIframe = true;
                }
                if (inIframe) {
                  downloadOrderReceiptImage({
                    storeName: settings.storeName,
                    supportPhone: whatsappDisplayNumber,
                    businessAddress: settings.businessAddress,
                    orderNumber: confirmedOrder.orderNumber,
                    customerName: confirmedOrder.customerName,
                    phone: confirmedOrder.phone,
                    address: confirmedOrder.address,
                    city: confirmedOrder.city,
                    paymentLabel: getPaymentMethodTitle(confirmedOrder.paymentMethod),
                    transactionId: confirmedOrder.transactionId,
                    customerNotes: confirmedOrder.customerNotes,
                    items: confirmedOrder.items,
                    subtotal: confirmedOrder.subtotal,
                    discount: confirmedOrder.discount,
                    promoCode: confirmedOrder.promoCode,
                    deliveryCharges: confirmedOrder.deliveryCharges,
                    total: confirmedOrder.total,
                  });
                  setReceiptStatus(
                    'Preview window blocks browser print — receipt image has been downloaded so you can save or print it directly.'
                  );
                  return;
                }
                try {
                  window.print();
                } catch {
                  downloadOrderReceiptImage({
                    storeName: settings.storeName,
                    supportPhone: whatsappDisplayNumber,
                    businessAddress: settings.businessAddress,
                    orderNumber: confirmedOrder.orderNumber,
                    customerName: confirmedOrder.customerName,
                    phone: confirmedOrder.phone,
                    address: confirmedOrder.address,
                    city: confirmedOrder.city,
                    paymentLabel: getPaymentMethodTitle(confirmedOrder.paymentMethod),
                    transactionId: confirmedOrder.transactionId,
                    customerNotes: confirmedOrder.customerNotes,
                    items: confirmedOrder.items,
                    subtotal: confirmedOrder.subtotal,
                    discount: confirmedOrder.discount,
                    promoCode: confirmedOrder.promoCode,
                    deliveryCharges: confirmedOrder.deliveryCharges,
                    total: confirmedOrder.total,
                  });
                  setReceiptStatus('Receipt image downloaded for printing.');
                }
              }}
              className="bg-white hover:bg-slate-50 text-slate-800 font-bold px-4 py-3.5 rounded-xl text-xs transition inline-flex items-center justify-center gap-2 border border-slate-200"
            >
              <Printer className="w-4 h-4 text-indigo-600" />
              <span>Print Receipt</span>
            </button>
            {onOpenMyOrders && (
              <button
                type="button"
                onClick={onOpenMyOrders}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-5 py-3.5 rounded-xl text-xs transition inline-flex items-center justify-center gap-2 shadow-md"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>My Orders (Track / Cancel)</span>
              </button>
            )}
            {onOpenTrackOrder && (
              <button
                type="button"
                onClick={onOpenTrackOrder}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-5 py-3.5 rounded-xl text-xs transition inline-flex items-center justify-center gap-2 border border-slate-200"
              >
                <Search className="w-4 h-4 text-indigo-600" />
                <span>Track Order</span>
              </button>
            )}
            <a
              href={confirmedOrder.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-3.5 rounded-xl text-xs transition inline-flex items-center justify-center gap-2 shadow-md"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Send on WhatsApp ({whatsappDisplayNumber})</span>
            </a>
            <button
              type="button"
              onClick={onBackToStore}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-3.5 rounded-xl text-xs transition shadow-md"
            >
              Continue Shopping
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const renderPaymentAccountDetails = () => {
    if (paymentMethod === 'cod') {
      return (
        <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl text-xs text-indigo-950 flex items-center gap-3">
          <Truck className="w-5 h-5 text-indigo-600 shrink-0" />
          <div>
            <p className="font-bold">Payment Method: Cash on Delivery (COD)</p>
            <p className="text-[11px] text-indigo-800 mt-0.5">
              {settings.payments.cod.handlingNotes ||
                'Pay in cash directly to the courier rider on delivery.'}
            </p>
          </div>
        </div>
      );
    }

    const isEp = paymentMethod === 'easypaisa';
    const isJc = paymentMethod === 'jazzcash';
    const cfg = isEp
      ? settings.payments.easypaisa
      : isJc
      ? settings.payments.jazzcash
      : settings.payments.bankTransfer;

    return (
      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-bold text-slate-900">
              Send {formatCurrency(grandTotal)} to {getPaymentMethodTitle(paymentMethod)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">{cfg.instructions}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
          {paymentMethod === 'bank_transfer' && settings.payments.bankTransfer.bankName && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Bank:</span>
              <span className="font-bold text-slate-900">
                {settings.payments.bankTransfer.bankName}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Account Title:</span>
            <span className="font-bold text-slate-900">{cfg.accountTitle || 'Aeri Store'}</span>
          </div>
          {cfg.accountNumber && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Account #:</span>
              <button
                type="button"
                onClick={() => handleCopyValue('acctNum', cfg.accountNumber)}
                className="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-600 hover:underline"
              >
                <span>{cfg.accountNumber}</span>
                {copiedAccountKey === 'acctNum' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}
          {paymentMethod === 'bank_transfer' && settings.payments.bankTransfer.iban && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">IBAN:</span>
              <button
                type="button"
                onClick={() => handleCopyValue('iban', settings.payments.bankTransfer.iban)}
                className="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-600 hover:underline break-all text-right"
              >
                <span>{settings.payments.bankTransfer.iban}</span>
                {copiedAccountKey === 'iban' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Transaction ID (TID) *
            </label>
            <input
              type="text"
              maxLength={100}
              value={transactionId}
              onChange={(e) => {
                setTransactionId(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="e.g. 1234567890"
              className="w-full min-h-[42px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Sender Account / Phone (Optional)
            </label>
            <input
              type="text"
              maxLength={100}
              value={senderAccount}
              onChange={(e) => setSenderAccount(e.target.value)}
              placeholder="e.g. 03001234567"
              className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-600 mb-6 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Store</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Checkout
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Review your order summary above and enter your delivery details below
            </p>
          </div>
          <div className="inline-flex items-center gap-2 bg-indigo-50 text-indigo-700 border border-indigo-200 px-3.5 py-2 rounded-2xl text-xs font-bold self-start">
            <Truck className="w-4 h-4 text-indigo-600" />
            <span>
              {availableMethods.length > 1
                ? 'COD & Online Transfer'
                : 'Cash on Delivery'}
            </span>
          </div>
        </div>

        {cartItems.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-slate-200 max-w-md mx-auto">
            <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h2 className="text-base font-bold text-slate-900 mb-1">Your cart is empty</h2>
            <p className="text-xs text-slate-500 mb-5">
              Add a product to your cart or click Buy Now on any item to place an order.
            </p>
            <button
              type="button"
              onClick={onBackToStore}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 py-3 rounded-xl text-xs transition"
            >
              Browse Products
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirmOrder} className="flex flex-col gap-6">
            {/* Order Summary (Top) */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs"
            >
              <h2 className="text-base font-bold text-slate-900 mb-4 pb-3 border-b border-slate-100">
                Order Summary ({cartItems.reduce((sum, i) => sum + i.quantity, 0)} items)
              </h2>

              <div className="space-y-3 max-h-72 overflow-y-auto pr-1 mb-4 divide-y divide-slate-100">
                {cartItems.map((item) => (
                  <div
                    key={`${item.product.id}::${item.selectedVariant || ''}`}
                    className="pt-3 first:pt-0 flex gap-3 items-center"
                  >
                    {item.product.image ? (
                      <MediaImg
                        src={item.product.image}
                        alt={item.product.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 object-cover rounded-xl bg-slate-100 border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-slate-200 flex items-center justify-center text-indigo-400 shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0 text-xs">
                      <p className="font-bold text-slate-900 truncate">{item.product.name}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-500 mt-0.5">
                        {item.selectedVariant && (
                          <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold px-1.5 py-0.5 rounded">
                            {item.selectedVariant}
                          </span>
                        )}
                        <span>
                          Qty: {item.quantity} &times; {formatCurrency(item.product.price)}
                        </span>
                      </div>
                    </div>
                    <span className="font-bold text-xs text-slate-900 shrink-0 tabular-nums">
                      {formatCurrency(item.product.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Promo Code Input */}
              <div className="mb-4 pt-3 border-t border-slate-100">
                <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                  Promo / Discount Code
                </label>
                {appliedPromo ? (
                  <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                      <Tag className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        {appliedPromo.code} applied (
                        {appliedPromo.type === 'fixed'
                          ? formatCurrency(appliedPromo.value)
                          : `${appliedPromo.value}%`}{' '}
                        off)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                        setPromoError(null);
                      }}
                      className="text-xs font-bold text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={30}
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        if (promoError) setPromoError(null);
                      }}
                      placeholder="Enter promo code (if you have one)"
                      className="flex-1 min-h-[40px] px-3 py-2 text-xs font-mono uppercase bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                )}
                {promoError && (
                  <p className="text-[11px] font-semibold text-rose-600 mt-1">{promoError}</p>
                )}
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(subtotal)}
                  </span>
                </div>

                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Discount ({appliedPromo?.code})</span>
                    <span className="tabular-nums">-{formatCurrency(discount)}</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>Delivery Charges</span>
                  <span className="tabular-nums">
                    {deliveryCharges === 0 ? (
                      <strong className="text-emerald-600 font-bold">FREE</strong>
                    ) : (
                      formatCurrency(deliveryCharges)
                    )}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-200 flex justify-between font-black text-sm text-slate-900">
                  <span>Total Payable</span>
                  <span className="text-indigo-600 tabular-nums">{formatCurrency(grandTotal)}</span>
                </div>
              </div>

              {freeShippingThreshold > 0 && subtotal < freeShippingThreshold && (
                <div className="mt-3 p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-[11px] text-indigo-900 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      Add <strong className="tabular-nums">{formatCurrency(freeShippingThreshold - subtotal)}</strong> more for FREE delivery
                    </span>
                    <span className="tabular-nums text-indigo-700 font-bold">
                      {Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100))}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white overflow-hidden">
                    <div
                      style={{
                        width: `${Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100))}%`,
                      }}
                      className="h-full bg-indigo-600 rounded-full transition-all"
                    />
                  </div>
                </div>
              )}

              {/* Trust Badges Strip */}
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { icon: Truck, label: 'Cash on Delivery', sub: 'Pay at doorstep' },
                  { icon: ShieldCheck, label: '7-Day Warranty', sub: 'Checking guarantee' },
                  { icon: CheckCircle2, label: 'Original Products', sub: 'Quality checked' },
                  { icon: MessageCircle, label: 'WhatsApp Support', sub: 'Fast reply' },
                ].map(({ icon: Icon, label, sub }) => (
                  <div
                    key={label}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
                  >
                    <Icon className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-900 leading-tight truncate">
                        {label}
                      </p>
                      <p className="text-[10px] text-slate-500 leading-tight truncate">{sub}</p>
                    </div>
                  </div>
                ))}
              </div>

              {onOpenPolicy && (
                <p className="mt-3 text-[11px] text-slate-500 leading-relaxed">
                  Hyderabad delivery within 4 days &middot; 7-Day Checking Warranty.{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('shipping')}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    Shipping
                  </button>{' '}
                  &amp;{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('returns')}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    Return &amp; Warranty Policy
                  </button>
                  .
                </p>
              )}
            </motion.div>

            {/* Delivery Details & Payment Method (Bottom) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4"
            >
              <div className="pb-3 border-b border-slate-100 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Delivery Details</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fill in your shipping information and choose how you want to pay.
                  </p>
                </div>
                {loadedFromLastOrder && (
                  <div className="inline-flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold px-2.5 py-1 rounded-lg">
                    <span>Saved from your last order</span>
                    <button
                      type="button"
                      onClick={() => {
                        setName('');
                        setPhone('');
                        setAddress('');
                        setCity('');
                        setLoadedFromLastOrder(false);
                        try {
                          localStorage.removeItem('aeri_last_checkout_customer_v1');
                        } catch {
                          // Ignore
                        }
                      }}
                      className="text-rose-600 hover:underline font-bold"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-2 text-xs font-semibold text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1">
                <FloatingLabelInput
                  label="Name *"
                  icon={<UserIcon className="w-4 h-4" />}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  required
                />

                <FloatingLabelInput
                  label="Phone Number *"
                  type="tel"
                  icon={<Phone className="w-4 h-4" />}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  required
                />

                <FloatingLabelInput
                  label="Complete Address *"
                  icon={<MapPin className="w-4 h-4" />}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  required
                />

                <FloatingLabelInput
                  label="City *"
                  icon={<Building className="w-4 h-4" />}
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  required
                />

                <div className="flex flex-wrap items-center gap-1.5 pb-2">
                  <span className="text-[10px] font-semibold text-slate-400 mr-0.5">Quick city:</span>
                  {['Hyderabad', 'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Multan'].map((c) => {
                    const active = city.trim().toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setCity(c);
                          if (formError) setFormError(null);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                          active
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>

                <FloatingLabelInput
                  label="Delivery Notes (Optional)"
                  icon={<FileText className="w-4 h-4" />}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  maxLength={500}
                />
              </div>

              {currentUser?.emailVerified && (
                <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveProfileAddress}
                    onChange={(e) => setSaveProfileAddress(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Save these delivery details to my account for future orders</span>
                </label>
              )}

              {/* Payment Method Selector */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <p className="text-xs font-bold text-slate-900">Select Payment Method</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {availableMethods.map((method) => {
                    const active = paymentMethod === method;
                    const Icon =
                      method === 'cod'
                        ? Truck
                        : method === 'bank_transfer'
                        ? Landmark
                        : Wallet;
                    const label =
                      method === 'cod'
                        ? 'Cash on Delivery'
                        : method === 'easypaisa'
                        ? 'EasyPaisa'
                        : method === 'jazzcash'
                        ? 'JazzCash'
                        : 'Bank Transfer';
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(method);
                          if (formError) setFormError(null);
                        }}
                        className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                          active
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={paymentMethod}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {renderPaymentAccountDetails()}
                  </motion.div>
                </AnimatePresence>
              </div>

              <motion.button
                type="submit"
                whileHover={{ scale: 1.01, y: -1 }}
                whileTap={{ scale: 0.98 }}
                disabled={submitting}
                className="btn-shimmer w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold py-4 px-3 sm:px-6 rounded-2xl text-xs sm:text-sm transition flex items-center justify-center gap-1 sm:gap-2 shadow-lg shadow-indigo-600/25"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span className="text-center leading-tight">
                  {submitting
                    ? 'Confirming Order...'
                    : `Confirm Order (${formatCurrency(grandTotal)})`}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </motion.button>
            </motion.div>
          </form>
        )}
      </div>
    </div>
  );
};
