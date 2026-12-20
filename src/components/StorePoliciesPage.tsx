import React, { useEffect, useState } from 'react';
import { syncFaqPageSchema } from '../utils/seo';
import {
  ArrowLeft,
  Truck,
  RotateCcw,
  ShieldCheck,
  FileText,
  Store,
  HelpCircle,
  Mail,
  ChevronDown,
} from 'lucide-react';
import { StoreSettings } from '../types';
import {
  AERI_WHATSAPP_CHAT_URL,
  AERI_WHATSAPP_NUMBER,
  WhatsAppLogo,
} from './WhatsAppButton';

export type StoreInfoSection = 'about' | 'shipping' | 'returns' | 'privacy' | 'terms' | 'faq';

interface StorePoliciesPageProps {
  activeSection: StoreInfoSection;
  onSelectSection: (section: StoreInfoSection) => void;
  onBackToStore: () => void;
  settings: StoreSettings;
}

const SECTION_TABS: {
  id: StoreInfoSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'about', label: 'About Us', icon: Store },
  { id: 'shipping', label: 'Shipping Policy', icon: Truck },
  { id: 'returns', label: 'Return & Warranty', icon: RotateCcw },
  { id: 'privacy', label: 'Privacy Policy', icon: ShieldCheck },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'faq', label: 'FAQ', icon: HelpCircle },
];

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const StorePoliciesPage: React.FC<StorePoliciesPageProps> = ({
  activeSection,
  onSelectSection,
  onBackToStore,
  settings,
}) => {
  const whatsappNumber = (settings.supportPhone || AERI_WHATSAPP_NUMBER).trim();
  const rawDigits = whatsappNumber.replace(/\D/g, '');
  const waTarget = rawDigits.startsWith('0') ? `92${rawDigits.slice(1)}` : rawDigits || '923193976872';
  const whatsappHref = rawDigits ? `https://wa.me/${waTarget}` : AERI_WHATSAPP_CHAT_URL;
  const contactEmail = settings.supportEmail || 'aeristore.support@gmail.com';
  const storeLocation = settings.businessAddress || 'Hyderabad, Sindh, Pakistan';
  const storeName = settings.storeName || 'Aeri Store';
  const deliveryFee = Math.max(0, Number(settings.shipping.baseShippingFee ?? 150));
  const freeShippingThreshold = Math.max(0, Number(settings.shipping.freeShippingThreshold ?? 5000));
  const deliveryEta = settings.shipping.estimatedDeliveryTime || 'Within 4 Days (Hyderabad Only)';
  const dispatchOrigin = settings.shipping.dispatchOriginCity || 'Hyderabad, Sindh';
  const courierPartners = settings.shipping.courierPartners || 'Local Express Courier';
  const deliveryNotes =
    settings.shipping.deliveryNotes ||
    `Delivering from ${dispatchOrigin} (${deliveryEta}). Rs. ${deliveryFee.toLocaleString()} fee${
      freeShippingThreshold > 0
        ? `, FREE on orders above Rs. ${freeShippingThreshold.toLocaleString()}`
        : ''
    }.`;

  const acceptedPayments: string[] = [];
  if (settings.payments?.cod?.enabled !== false) acceptedPayments.push('Cash on Delivery (COD)');
  if (settings.payments?.easypaisa?.enabled) acceptedPayments.push('EasyPaisa');
  if (settings.payments?.jazzcash?.enabled) acceptedPayments.push('JazzCash');
  if (settings.payments?.bankTransfer?.enabled) {
    acceptedPayments.push(
      settings.payments.bankTransfer.bankName
        ? `${settings.payments.bankTransfer.bankName} Transfer`
        : 'Bank Transfer'
    );
  }
  const acceptedPaymentsText =
    acceptedPayments.length > 0 ? acceptedPayments.join(', ') : 'Cash on Delivery (COD)';

  const faqItems: FaqItem[] = [
    {
      id: 'delivery-area-time',
      question: 'Where and how fast do you deliver?',
      answer: `We dispatch from ${dispatchOrigin} (${storeLocation}). Estimated delivery time is ${deliveryEta} via ${courierPartners}.`,
    },
    {
      id: 'delivery-charges',
      question: 'What are the delivery charges and when is shipping free?',
      answer:
        freeShippingThreshold > 0
          ? `Delivery charges are Rs. ${deliveryFee.toLocaleString()} per order. Delivery is FREE on all orders above Rs. ${freeShippingThreshold.toLocaleString()}.`
          : `Delivery charges are Rs. ${deliveryFee.toLocaleString()} per order.`,
    },
    {
      id: 'payment-methods',
      question: 'What payment methods do you accept?',
      answer: `We accept ${acceptedPaymentsText}.`,
    },
    {
      id: 'timings',
      question: 'Support timings?',
      answer: 'Our team processes orders and provides WhatsApp support from Morning to Night.',
    },
    {
      id: 'how-to-order',
      question: 'How can I place an order?',
      answer: `You can order directly through the ${storeName} website by adding items to your cart or clicking Buy Now, or message us on WhatsApp at ${whatsappNumber}.`,
    },
    {
      id: 'order-tracking',
      question: 'How do I track my order or receive dispatch updates?',
      answer:
        'You can track any order using the Track Order button in the header with your Order # and phone number, and we also share WhatsApp dispatch updates.',
    },
    {
      id: 'warranty-coverage',
      question: 'What does your 7-Day Checking Warranty cover?',
      answer: `All products carry a 7-Day Checking Warranty. If a product has a manufacturing defect, contact us within 7 days on WhatsApp at ${whatsappNumber} and choose Replace (new product) or Refund (money back). Unboxing video is not compulsory.`,
    },
    {
      id: 'how-to-return',
      question: 'How fast are refunds processed?',
      answer: `Approved refunds are sent within 2 days via your original payment method (${acceptedPaymentsText}).`,
    },
    {
      id: 'contact-hours',
      question: 'How can I reach customer support?',
      answer: `Reach our customer support team from Morning to Night on WhatsApp at ${whatsappNumber} or via email at ${contactEmail}.`,
    },
  ];

  const [openFaqIds, setOpenFaqIds] = useState<string[]>([
    'delivery-area-time',
    'payment-methods',
    'timings',
    'warranty-coverage',
  ]);

  const allFaqsExpanded = openFaqIds.length === faqItems.length;

  const toggleFaq = (id: string) => {
    setOpenFaqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleAllFaqs = () => {
    setOpenFaqIds(allFaqsExpanded ? [] : faqItems.map((item) => item.id));
  };

  useEffect(() => {
    if (activeSection === 'faq') {
      syncFaqPageSchema(faqItems);
    } else {
      syncFaqPageSchema(null);
    }
    return () => {
      syncFaqPageSchema(null);
    };
  }, [activeSection, storeName, whatsappNumber, contactEmail, deliveryFee, freeShippingThreshold, deliveryEta, dispatchOrigin, courierPartners, acceptedPaymentsText]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      {/* Top Navigation & Page Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition min-h-[36px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to {storeName}</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 text-balance">
            Store Policies &amp; Information
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Hyderabad&apos;s trusted online Electronics &amp; Mobile Accessories store &middot; Transparent delivery, warranty &amp; support terms
          </p>
        </div>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold rounded-xl transition whitespace-nowrap shrink-0 shadow-xs"
        >
          <WhatsAppLogo className="w-4 h-4" />
          <span>Chat on WhatsApp - {whatsappNumber}</span>
        </a>
      </div>

      {/* Horizontal Policy Tabs */}
      <div
        role="tablist"
        aria-label="Store policies navigation"
        className="flex items-center gap-1.5 p-1.5 bg-slate-100 border border-slate-200 rounded-xl overflow-x-auto"
      >
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectSection(tab.id)}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Policy Content Card */}
      <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        {activeSection === 'about' && (
          <div className="space-y-6">
            <header className="space-y-2 pb-5 border-b border-slate-200">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                About Us
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                About {storeName}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-3xl">
                {storeName} is Hyderabad&apos;s trusted online shop specializing in Electronics and Mobile Accessories. We operate exclusively online with no physical shop, allowing us to focus on fast doorstep delivery and responsive service across Hyderabad.
              </p>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-3xl">
                Our mission is straightforward: provide original products, fair prices, fast delivery, and honest customer service. We accept Cash on Delivery (COD), EasyPaisa, and Meezan Bank Transfer, backed by full WhatsApp support from morning to night.
              </p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Delivery Coverage
                </h3>
                <p className="text-sm font-bold text-slate-900">{dispatchOrigin}</p>
                <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
                  {deliveryNotes}
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Accepted Payments
                </h3>
                <p className="text-sm font-bold text-slate-900">{acceptedPaymentsText}</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pay conveniently at checkout via {acceptedPaymentsText}.
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Support &amp; Hours
                </h3>
                <p className="text-sm font-bold text-slate-900">Full WhatsApp Support</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Available daily from morning to night for product guidance, order updates, and 7-Day Checking Warranty assistance.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="font-bold text-slate-900">WhatsApp Support</p>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo-600 hover:underline font-semibold tabular-nums"
                >
                  {whatsappNumber}
                </a>
              </div>
              <div>
                <p className="font-bold text-slate-900">Email</p>
                <a
                  href={`mailto:${contactEmail}`}
                  className="text-indigo-600 hover:underline font-semibold"
                >
                  {contactEmail}
                </a>
              </div>
              <div>
                <p className="font-bold text-slate-900">Location &amp; Timing</p>
                <p className="text-slate-600">{storeLocation} &middot; Morning to Night</p>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'shipping' && (
          <div className="space-y-6">
            <header className="space-y-2 pb-5 border-b border-slate-200">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                Shipping Policy
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Shipping Policy &mdash; {storeName}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                {deliveryNotes}
              </p>
            </header>

            <dl className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 p-4 bg-white">
                <dt className="text-xs font-bold text-slate-900">Dispatch Origin &amp; Area</dt>
                <dd className="sm:col-span-2 text-sm text-slate-700">
                  {dispatchOrigin} ({storeLocation})
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 p-4 bg-slate-50/60">
                <dt className="text-xs font-bold text-slate-900">Delivery Time</dt>
                <dd className="sm:col-span-2 text-sm text-slate-700 tabular-nums">
                  {deliveryEta}
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 p-4 bg-white">
                <dt className="text-xs font-bold text-slate-900">Courier Partners</dt>
                <dd className="sm:col-span-2 text-sm text-slate-700">
                  {courierPartners}
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 p-4 bg-slate-50/60">
                <dt className="text-xs font-bold text-slate-900">Delivery Charges</dt>
                <dd className="sm:col-span-2 text-sm font-semibold text-slate-900 tabular-nums">
                  {deliveryFee === 0 ? 'FREE' : `Rs. ${deliveryFee.toLocaleString()} per order`}
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 p-4 bg-white">
                <dt className="text-xs font-bold text-slate-900">Free Delivery</dt>
                <dd className="sm:col-span-2 text-sm font-semibold text-emerald-700 tabular-nums">
                  {freeShippingThreshold > 0
                    ? `FREE delivery on all orders above Rs. ${freeShippingThreshold.toLocaleString()}.`
                    : 'Flat shipping rate applies on all orders.'}
                </dd>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 p-4 bg-slate-50/60">
                <dt className="text-xs font-bold text-slate-900">Order Tracking</dt>
                <dd className="sm:col-span-2 text-sm text-slate-700">
                  Track anytime with your Order # and phone number, plus receive WhatsApp dispatch updates.
                </dd>
              </div>
            </dl>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-700">
              <p>Need help with a shipment or delivery update? Reach our team anytime.</p>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-indigo-600 hover:underline tabular-nums"
                >
                  WhatsApp: {whatsappNumber}
                </a>
                <a
                  href={`mailto:${contactEmail}`}
                  className="font-bold text-indigo-600 hover:underline"
                >
                  {contactEmail}
                </a>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'returns' && (
          <div className="space-y-6">
            <header className="space-y-2 pb-5 border-b border-slate-200">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                Return &amp; Warranty Policy
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Return &amp; Warranty Policy &mdash; {storeName}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                Every order at {storeName} is backed by a{' '}
                <strong>7-Day Checking Warranty</strong>. Before dispatch, we will send you a video of your product on WhatsApp so you can shop with complete confidence.
              </p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900">7-Day Checking Warranty &amp; Pre-Dispatch Video</h3>
                <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
                  <li>
                    <strong>Pre-Dispatch Video:</strong> Before dispatch, we send you a real video of your product on WhatsApp.
                  </li>
                  <li>
                    <strong>Manufacturing Defects Covered:</strong> If your product has a manufacturing defect, contact us within <strong>7 days</strong> of delivery on WhatsApp at{' '}
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-indigo-600 hover:underline tabular-nums"
                    >
                      {whatsappNumber}
                    </a>
                    .
                  </li>
                  <li>
                    <strong>No Compulsory Video:</strong> Unboxing video is not compulsory to claim warranty support.
                  </li>
                </ul>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900">Your Choice: Replace or Refund</h3>
                <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
                  <li>
                    <strong>Replace (New Product):</strong> Get a brand-new replacement unit dispatched to your address.
                  </li>
                  <li>
                    <strong>Refund (Money Back):</strong> Receive your full refund within{' '}
                    <strong>2 days</strong> via your original payment method (COD / EasyPaisa / Meezan Bank).
                  </li>
                  <li>
                    <strong>Sale Items Covered:</strong> Sale products carry the exact same 7-Day Checking Warranty.
                  </li>
                </ul>
              </section>
            </div>

            <div className="pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Checking Conditions
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc pl-4">
                  <li>Product must be unused and free from customer damage</li>
                  <li>Original box and accessories should be included</li>
                </ul>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Fast 2-Day Refund
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  Approved refunds are issued within <strong>2 days</strong> directly to your COD, EasyPaisa, or Meezan Bank account.
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Customer-First Support
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  Unboxing video is not compulsory. Simply message us on WhatsApp with your order details from morning to night.
                </p>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'privacy' && (
          <div className="space-y-6">
            <header className="space-y-2 pb-5 border-b border-slate-200">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                Privacy Policy
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Privacy Policy &mdash; {storeName}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                We respect your privacy and protect your personal details across every order placed with {storeName}.
              </p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Information We Collect</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  We only collect your Name, Phone Number, Email Address, and Delivery Address so we can fulfill and deliver your orders accurately.
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Strict Non-Sharing Commitment</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  We never sell, rent, trade, or share customer information with any third party.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">How We Use Your Information</h3>
              <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                <li>To process, confirm, and deliver your orders</li>
                <li>To send dispatch notifications and order updates on WhatsApp</li>
                <li>To respond to your questions and warranty or support requests</li>
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-5 text-sm text-slate-700">
              <div className="space-y-1">
                <h3 className="font-bold text-slate-900">Cookies</h3>
                <p className="leading-relaxed">
                  Our website uses cookies solely to remember your cart and improve your browsing experience.
                </p>
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-slate-900">Data Deletion Requests</h3>
                <p className="leading-relaxed">
                  You may request deletion of your personal data at any time by messaging us on WhatsApp at{' '}
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-indigo-600 hover:underline tabular-nums"
                  >
                    {whatsappNumber}
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'terms' && (
          <div className="space-y-6">
            <header className="space-y-2 pb-5 border-b border-slate-200">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                Terms &amp; Conditions
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Terms &amp; Conditions &mdash; {storeName}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                Welcome to {storeName}. By ordering from {storeName}, you agree to our{' '}
                <button
                  type="button"
                  onClick={() => onSelectSection('shipping')}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Shipping
                </button>
                ,{' '}
                <button
                  type="button"
                  onClick={() => onSelectSection('returns')}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Return &amp; Warranty
                </button>
                , and{' '}
                <button
                  type="button"
                  onClick={() => onSelectSection('privacy')}
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Privacy Policies
                </button>
                .
              </p>
            </header>

            <ol className="divide-y divide-slate-200">
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">01. Website Eligibility &amp; Legal Use</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  You must be 18+ or order with a parent or legal guardian. This website may only be used for lawful purposes.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">02. Products &amp; Descriptions</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  We sell Electronics and Mobile Accessories and strive to ensure every photo, price, and description is accurate. Product images are for reference purposes, and the actual product may vary slightly in appearance or packaging.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">03. Order Acceptance &amp; Cancellations</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  Submitting an order does not guarantee final confirmation. We reserve the right to cancel any order if an item is out of stock, listed at an incorrect price, or if payment cannot be verified.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">04. Payments</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  We accept {acceptedPaymentsText}.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">05. Delivery</h3>
                <p className="text-sm text-slate-700 leading-relaxed tabular-nums">
                  {deliveryNotes}
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">06. Warranty &amp; Pre-Dispatch Verification</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  All products include a 7-Day Checking Warranty covering manufacturing defects (choose Replace or Refund within 2 days). Before dispatch, we send a product video on WhatsApp for transparency, and unboxing video is not compulsory.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">07. Return &amp; Warranty Policy</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  All replacements and refunds are governed by our{' '}
                  <button
                    type="button"
                    onClick={() => onSelectSection('returns')}
                    className="font-bold text-indigo-600 hover:underline"
                  >
                    Return &amp; Warranty Policy
                  </button>
                  .
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">08. Intellectual Property</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  The {storeName} logo, product photographs, and written content are the exclusive property of {storeName}. Copying, reproducing, or redistributing any content without permission is strictly prohibited.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <h3 className="text-sm font-bold text-slate-900">09. Offers &amp; Promotions</h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  All promotional offers and discounts are valid for a limited time and only while stock lasts.
                </p>
              </li>
              <li className="py-3.5 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900">10. Contact Us</h3>
                <div className="text-sm text-slate-700 space-y-1">
                  <p>
                    WhatsApp:{' '}
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-indigo-600 hover:underline tabular-nums"
                    >
                      {whatsappNumber}
                    </a>
                  </p>
                  <p>
                    Email:{' '}
                    <a
                      href={`mailto:${contactEmail}`}
                      className="font-bold text-indigo-600 hover:underline"
                    >
                      {contactEmail}
                    </a>
                  </p>
                  <p>Location: {storeLocation}</p>
                  <p>Support Hours: Morning to Night</p>
                </div>
              </li>
            </ol>

            <p className="pt-2 text-sm font-semibold text-slate-900">
              Thank you for shopping with {storeName}.
            </p>
          </div>
        )}

        {activeSection === 'faq' && (
          <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-slate-200">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  Frequently Asked Questions
                </p>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  FAQ &mdash; {storeName}
                </h2>
                <p className="text-sm text-slate-700">
                  Clear answers regarding Hyderabad delivery, payments, ordering, warranty, and returns.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleAllFaqs}
                className="self-start sm:self-auto px-3.5 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 whitespace-nowrap shrink-0 transition"
              >
                {allFaqsExpanded ? 'Collapse All' : 'Expand All'}
              </button>
            </header>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {faqItems.map((item) => {
                const isOpen = openFaqIds.includes(item.id);
                return (
                  <div key={item.id} className="bg-white">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleFaq(item.id)}
                      className="w-full px-4 sm:px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition min-h-[44px]"
                    >
                      <span className="text-sm font-bold text-slate-900">{item.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-indigo-600' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 sm:px-5 pb-4 text-sm text-slate-700 leading-relaxed tabular-nums">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-700">
              <p>Still have a question? Contact us directly from morning to night.</p>
              <a
                href={`mailto:${contactEmail}`}
                className="inline-flex items-center gap-1.5 font-bold text-indigo-600 hover:underline shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{contactEmail}</span>
              </a>
            </div>
          </div>
        )}

        {/* Chat on WhatsApp CTA shown at the end of every policy page */}
        <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-slate-900">
              Questions or ready to place an order?
            </p>
            <p className="text-xs text-slate-500">
              Fast WhatsApp support available daily from Morning to Night.
            </p>
          </div>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs sm:text-sm font-bold rounded-xl transition whitespace-nowrap shrink-0 shadow-sm shadow-emerald-950/15"
          >
            <WhatsAppLogo className="w-4 h-4 shrink-0" />
            <span>Chat on WhatsApp - {whatsappNumber}</span>
          </a>
        </div>
      </article>
    </div>
  );
};
