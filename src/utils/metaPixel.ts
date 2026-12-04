import { CartItem, Product } from '../types';

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
  }
}

function trackMetaEvent(eventName: string, params?: Record<string, unknown>) {
  try {
    if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
      if (params) {
        window.fbq('track', eventName, params);
      } else {
        window.fbq('track', eventName);
      }
    }
  } catch {
    // Ignore blocked or unavailable pixel calls
  }
}

export function trackMetaViewContent(product: Product) {
  trackMetaEvent('ViewContent', {
    content_ids: [product.id],
    content_name: product.name,
    content_category: product.category,
    content_type: 'product',
    value: Number(product.price) || 0,
    currency: 'PKR',
  });
}

export function trackMetaAddToCart(product: Product, quantity: number = 1) {
  const qty = Math.max(1, Number(quantity) || 1);
  trackMetaEvent('AddToCart', {
    content_ids: [product.id],
    content_name: product.name,
    content_type: 'product',
    value: (Number(product.price) || 0) * qty,
    currency: 'PKR',
  });
}

export function trackMetaInitiateCheckout(items: CartItem[]) {
  if (!items || items.length === 0) return;
  const numItems = items.reduce((sum, item) => sum + Math.max(1, item.quantity), 0);
  const totalValue = items.reduce(
    (sum, item) => sum + (Number(item.product.price) || 0) * Math.max(1, item.quantity),
    0
  );
  trackMetaEvent('InitiateCheckout', {
    content_ids: items.map((item) => item.product.id),
    content_type: 'product',
    num_items: numItems,
    value: totalValue,
    currency: 'PKR',
  });
}

export function trackMetaPurchase(params: {
  orderNumber: string;
  total: number;
  items: CartItem[];
}) {
  const numItems = params.items.reduce((sum, item) => sum + Math.max(1, item.quantity), 0);
  trackMetaEvent('Purchase', {
    content_ids: params.items.map((item) => item.product.id),
    content_type: 'product',
    num_items: numItems,
    value: Number(params.total) || 0,
    currency: 'PKR',
    order_id: params.orderNumber,
  });
}
