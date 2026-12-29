import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  deleteField,
  Timestamp,
  QuerySnapshot,
  DocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import {
  Product,
  ProductReview,
  ProductQuestion,
  NewsletterSubscriber,
  Category,
  Brand,
  Order,
  OrderItem,
  OrderTrackingSummary,
  PromoCode,
  CartItem,
  StoreSettings,
  ShippingAddress,
  OrderStatus,
  PaymentStatus,
  PaymentMethod,
  UserProfile,
} from '../types';
import { DEFAULT_STORE_SETTINGS, STARTER_CATEGORIES, STARTER_PRODUCTS } from '../data/initialData';
import { compressImageToJpg } from '../utils/imageCompressor';
import { buildProductSlug, mergePreviousSlugs } from '../utils/slug';

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function slugifyId(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item'
  );
}

export function sanitizeAddress(addr: ShippingAddress): ShippingAddress {
  const clean: ShippingAddress = {
    fullName: clampStr(addr.fullName, 120),
    email: clampStr(addr.email, 150),
    phone: clampStr(addr.phone, 30),
    address: clampStr(addr.address, 300),
    city: clampStr(addr.city, 80),
  };
  if (addr.state?.trim()) clean.state = clampStr(addr.state, 80);
  if (addr.zipCode?.trim()) clean.zipCode = clampStr(addr.zipCode, 20);
  if (addr.country?.trim()) clean.country = clampStr(addr.country, 80);
  return clean;
}

// =============================================================================
// Real-time Subscriptions (Resilient Auto-Recovery)
// =============================================================================

function isRecoverableWatchError(err: unknown): boolean {
  const code = String((err as any)?.code || '').toLowerCase();
  const message = String((err as any)?.message || err || '').toLowerCase();
  if (message.includes('internal assertion failed')) {
    return false;
  }
  return (
    message.includes('target id already exists') ||
    code === 'already-exists' ||
    code === 'aborted' ||
    code === 'unavailable' ||
    code === 'internal' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled'
  );
}

function resilientOnSnapshot<T>(
  label: string,
  attach: (
    onNext: (snap: T) => void,
    onErr: (err: unknown) => void
  ) => () => void,
  onSnapshotData: (snap: T) => void,
  onFatalError?: (err: unknown) => void,
  options?: { suppressErrorLog?: boolean }
): () => void {
  let active = true;
  let currentUnsub: (() => void) | null = null;
  let retryTimer: number | null = null;
  let retryCount = 0;
  const maxRetries = 6;

  const start = () => {
    if (!active || currentUnsub) return;
    currentUnsub = attach(
      (snap) => {
        retryCount = 0;
        onSnapshotData(snap);
      },
      (err) => {
        if (!active) return;
        if (currentUnsub) {
          try {
            currentUnsub();
          } catch {
            // Ignore cleanup failure on errored listener
          }
          currentUnsub = null;
        }
        if (isRecoverableWatchError(err) && retryCount < maxRetries) {
          retryCount += 1;
          const jitterMs = Math.floor(Math.random() * 350);
          const delayMs = Math.min(10000, 600 * Math.pow(2, retryCount - 1)) + jitterMs;
          retryTimer = window.setTimeout(() => {
            if (active) start();
          }, delayMs);
          return;
        }
        if (!options?.suppressErrorLog) {
          console.error(`${label} subscription error:`, err);
        }
        onFatalError?.(err);
      }
    );
  };

  if (typeof window !== 'undefined') {
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      start();
    }, 25);
  } else {
    start();
  }

  return () => {
    active = false;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (currentUnsub) {
      try {
        currentUnsub();
      } catch {
        // Ignore cleanup failure
      }
      currentUnsub = null;
    }
  };
}

export function subscribeProducts(
  onData: (products: Product[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'products'), orderBy('createdAt', 'desc'));
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Products',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list: Product[] = snap.docs.map((d) => {
        const data = d.data();
        const rawImages = Array.isArray(data.images)
          ? data.images
              .map(String)
              .map((u: string) => u.trim())
              .filter(Boolean)
          : [];
        const primaryImage = String(data.image || rawImages[0] || '').trim();
        const normalizedImages =
          rawImages.length > 0 ? rawImages : primaryImage ? [primaryImage] : [];
        return {
          id: d.id,
          name: String(data.name || ''),
          slug: String(data.slug || d.id),
          previousSlugs: Array.isArray(data.previousSlugs)
            ? data.previousSlugs.map(String).map((s) => s.trim()).filter(Boolean)
            : undefined,
          description: String(data.description || ''),
          price: Number(data.price || 0),
          originalPrice: data.originalPrice !== undefined ? Number(data.originalPrice) : undefined,
          category: String(data.category || ''),
          brand: data.brand ? String(data.brand) : undefined,
          image: primaryImage,
          images: normalizedImages,
          rating: Number(data.rating ?? 5),
          reviewsCount: Number(data.reviewsCount ?? 0),
          stock: Math.max(0, Math.floor(Number(data.stock ?? 0))),
          featured: Boolean(data.featured),
          active: data.active !== false,
          tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
          sku: data.sku ? String(data.sku) : undefined,
          size: data.size ? String(data.size) : undefined,
          variants: Array.isArray(data.variants)
            ? data.variants.map(String).map((v) => v.trim()).filter(Boolean)
            : undefined,
          specs: data.specs && typeof data.specs === 'object' ? data.specs : undefined,
          lastOrderId: data.lastOrderId ? String(data.lastOrderId) : undefined,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (!hasReceivedData) onData([]);
      onError?.(err);
    }
  );
}

export function subscribeCategories(
  onData: (categories: Category[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'categories'), orderBy('name', 'asc'));
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Categories',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list: Category[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          slug: String(data.slug || d.id),
          icon: String(data.icon || 'Package'),
          description: String(data.description || ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (!hasReceivedData) onData([]);
      onError?.(err);
    }
  );
}

export function subscribeBrands(
  onData: (brands: Brand[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'brands'), orderBy('name', 'asc'));
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Brands',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list: Brand[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          slug: String(data.slug || d.id),
          logo: data.logo ? String(data.logo) : undefined,
          description: data.description ? String(data.description) : undefined,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (!hasReceivedData) onData([]);
      onError?.(err);
    }
  );
}

export function subscribeReviews(
  onData: (reviews: ProductReview[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'reviews'), orderBy('createdAt', 'desc'));
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Reviews',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list: ProductReview[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          productId: String(data.productId || ''),
          reviewerName: String(data.reviewerName || 'Customer'),
          rating: Math.min(5, Math.max(1, Math.round(Number(data.rating || 5)))),
          comment: String(data.comment || ''),
          photos: Array.isArray(data.photos)
            ? data.photos
                .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
                .slice(0, 3)
            : undefined,
          userId: data.userId ? String(data.userId) : undefined,
          createdAt: toIsoString(data.createdAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (!hasReceivedData) onData([]);
      onError?.(err);
    }
  );
}

export function subscribeProductQuestions(
  onData: (questions: ProductQuestion[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'questions'), orderBy('createdAt', 'desc'));
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Questions',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list: ProductQuestion[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          productId: String(data.productId || ''),
          askerName: String(data.askerName || 'Customer'),
          question: String(data.question || ''),
          answer: typeof data.answer === 'string' && data.answer.trim() ? data.answer : undefined,
          answeredBy:
            typeof data.answeredBy === 'string' && data.answeredBy.trim()
              ? data.answeredBy
              : undefined,
          answeredAt: data.answeredAt ? toIsoString(data.answeredAt) : undefined,
          userId: data.userId ? String(data.userId) : undefined,
          createdAt: toIsoString(data.createdAt),
          updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
        };
      });
      onData(list);
    },
    (err) => {
      if (!hasReceivedData) onData([]);
      onError?.(err);
    }
  );
}

export function subscribeNewsletterSubscribers(
  onData: (subscribers: NewsletterSubscriber[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'newsletterSubscribers'), orderBy('createdAt', 'desc'));
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Newsletter subscribers',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list: NewsletterSubscriber[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          email: String(data.email || ''),
          source: 'footer',
          userId: data.userId ? String(data.userId) : undefined,
          createdAt: toIsoString(data.createdAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (!hasReceivedData) onData([]);
      onError?.(err);
    }
  );
}

export function subscribeStoreSettings(
  onData: (settings: StoreSettings) => void
): () => void {
  const ref = doc(db, 'settings', 'store');
  let hasReceivedData = false;
  return resilientOnSnapshot<DocumentSnapshot<DocumentData>>(
    'Store settings',
    (onNext, onErr) => onSnapshot(ref, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      if (!snap.exists()) {
        onData(DEFAULT_STORE_SETTINGS);
        return;
      }
      const data = snap.data();
      onData({
        storeName: String(data.storeName || DEFAULT_STORE_SETTINGS.storeName).replace(
          /Aeri\.Store/gi,
          'Aeri Store'
        ),
        logo: data.logo ? String(data.logo) : undefined,
        storeTagline: String(data.storeTagline || DEFAULT_STORE_SETTINGS.storeTagline),
        supportPhone: String(data.supportPhone || DEFAULT_STORE_SETTINGS.supportPhone),
        supportEmail: String(data.supportEmail || DEFAULT_STORE_SETTINGS.supportEmail),
        businessAddress: String(data.businessAddress || DEFAULT_STORE_SETTINGS.businessAddress),
        shipping: {
          ...DEFAULT_STORE_SETTINGS.shipping,
          ...(data.shipping || {}),
        },
        payments: {
          easypaisa: {
            ...DEFAULT_STORE_SETTINGS.payments.easypaisa,
            ...(data.payments?.easypaisa || {}),
          },
          jazzcash: {
            ...DEFAULT_STORE_SETTINGS.payments.jazzcash,
            ...(data.payments?.jazzcash || {}),
          },
          bankTransfer: {
            ...DEFAULT_STORE_SETTINGS.payments.bankTransfer,
            ...(data.payments?.bankTransfer || {}),
          },
          cod: {
            ...DEFAULT_STORE_SETTINGS.payments.cod,
            ...(data.payments?.cod || {}),
          },
        },
        customBrands: Array.isArray(data.customBrands)
          ? data.customBrands.map(String).map((b) => b.trim()).filter(Boolean)
          : [],
        hiddenBrands: Array.isArray(data.hiddenBrands)
          ? data.hiddenBrands.map(String).map((b) => b.trim()).filter(Boolean)
          : [],
        promoCodes: Array.isArray(data.promoCodes)
          ? data.promoCodes
              .filter((p: any) => p && typeof p === 'object' && p.code)
              .map((p: any): PromoCode => ({
                code: String(p.code).trim().toUpperCase(),
                type: p.type === 'fixed' ? 'fixed' : 'percent',
                value: Math.max(0, Number(p.value || 0)),
                minOrder: p.minOrder !== undefined ? Math.max(0, Number(p.minOrder)) : undefined,
                active: p.active !== false,
              }))
          : [],
        announcementEnabled: data.announcementEnabled === true,
        announcementText: data.announcementText ? String(data.announcementText) : '',
        updatedAt: toIsoString(data.updatedAt),
      });
    },
    () => {
      if (!hasReceivedData) onData(DEFAULT_STORE_SETTINGS);
    }
  );
}

export function subscribeMyOrders(
  userId: string,
  onData: (orders: Order[]) => void
): () => void {
  const q = query(
    collection(db, 'orders'),
    where('userId', '==', userId)
  );
  let hasReceivedData = false;
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'My orders',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      hasReceivedData = true;
      const list = snap.docs
        .map(mapOrderDoc)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {
      if (!hasReceivedData) onData([]);
    }
  );
}

export function subscribeOrdersByIds(
  orderIds: string[],
  onData: (orders: Order[]) => void
): () => void {
  const uniqueIds = Array.from(
    new Set(
      orderIds
        .map((id) => id.trim())
        .filter((id) => /^[a-zA-Z0-9_-]{4,128}$/.test(id))
    )
  ).slice(0, 25);

  if (uniqueIds.length === 0) {
    onData([]);
    return () => {};
  }

  const orderMap = new Map<string, Order>();

  const emit = () => {
    const sorted = Array.from(orderMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    onData(sorted);
  };

  const unsubs = uniqueIds.map((id) =>
    resilientOnSnapshot<DocumentSnapshot<DocumentData>>(
      `Order (${id})`,
      (onNext, onErr) => onSnapshot(doc(db, 'orders', id), onNext, onErr),
      (snap) => {
        if (snap.exists()) {
          orderMap.set(id, mapOrderDoc(snap));
        } else {
          orderMap.delete(id);
        }
        emit();
      },
      () => {
        orderMap.delete(id);
        emit();
      },
      { suppressErrorLog: true }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function subscribeAllOrders(
  onData: (orders: Order[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'All orders',
    (onNext, onErr) => onSnapshot(q, onNext, onErr),
    (snap) => {
      onData(snap.docs.map(mapOrderDoc));
    },
    (err) => {
      onError?.(err);
    }
  );
}

function mapOrderDoc(d: any): Order {
  const data = d.data();
  return {
    id: d.id,
    userId: String(data.userId || ''),
    orderNumber: String(data.orderNumber || ''),
    customerName: String(data.customerName || ''),
    customerEmail: String(data.customerEmail || ''),
    customerPhone: String(data.customerPhone || ''),
    items: Array.isArray(data.items) ? data.items : [],
    subtotal: Number(data.subtotal || 0),
    discount: Number(data.discount || 0),
    shippingFee: Number(data.shippingFee || 0),
    total: Number(data.total || 0),
    paymentMethod: data.paymentMethod as PaymentMethod,
    paymentStatus: data.paymentStatus as PaymentStatus,
    orderStatus: data.orderStatus as OrderStatus,
    shippingAddress: data.shippingAddress,
    transactionId: data.transactionId ? String(data.transactionId) : undefined,
    senderAccount: data.senderAccount ? String(data.senderAccount) : undefined,
    courierName: data.courierName ? String(data.courierName) : undefined,
    trackingNumber: data.trackingNumber ? String(data.trackingNumber) : undefined,
    customerNotes: data.customerNotes ? String(data.customerNotes) : undefined,
    adminNotes: data.adminNotes ? String(data.adminNotes) : undefined,
    promoCode: data.promoCode ? String(data.promoCode) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function computeOrderLookupId(orderNumber: string, phone: string): Promise<string> {
  const normOrder = (orderNumber || '').trim().toUpperCase();
  const phoneDigits = (phone || '').replace(/\D/g, '');
  const last7 = phoneDigits.slice(-7);
  if (!normOrder || last7.length < 7) return '';
  const input = `${normOrder}::${last7}`;

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x811c9dc5) >>> 0;
  }
  return `idx_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function buildItemsSummary(items: { productName: string; quantity: number; selectedVariant?: string }[]): string {
  const joined = items
    .map((it) => {
      const label = it.selectedVariant ? `${it.productName} (${it.selectedVariant})` : it.productName;
      return `${it.quantity}x ${label}`;
    })
    .join(', ');
  return clampStr(joined || 'Order items', 480) || 'Order items';
}

export async function lookupOrderStatus(
  orderNumber: string,
  phone: string
): Promise<OrderTrackingSummary | null> {
  const cleanOrder = orderNumber.trim().toUpperCase();
  const cleanDigits = phone.replace(/\D/g, '');
  if (!cleanOrder || cleanDigits.length < 7) {
    throw new Error('Please enter a valid Order Number and Phone Number (at least 7 digits).');
  }
  const lookupId = await computeOrderLookupId(cleanOrder, cleanDigits);
  if (!lookupId || lookupId.length < 16) return null;

  const snap = await getDoc(doc(db, 'orderStatusIndex', lookupId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id: snap.id,
    orderId: String(data.orderId || ''),
    orderNumber: String(data.orderNumber || cleanOrder),
    orderStatus: (data.orderStatus || 'pending') as OrderStatus,
    paymentStatus: (data.paymentStatus || 'pending') as PaymentStatus,
    paymentMethod: (data.paymentMethod || 'cod') as PaymentMethod,
    total: Number(data.total || 0),
    itemCount: Math.max(1, Math.floor(Number(data.itemCount || 1))),
    itemsSummary: String(data.itemsSummary || ''),
    courierName: data.courierName ? String(data.courierName) : undefined,
    trackingNumber: data.trackingNumber ? String(data.trackingNumber) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// =============================================================================
// Customer Actions
// =============================================================================

export async function loadUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      name: String(data.name || ''),
      email: String(data.email || ''),
      phone: data.phone ? String(data.phone) : undefined,
      savedAddress: data.savedAddress as ShippingAddress | undefined,
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  uid: string,
  profile: { name: string; email: string; phone?: string; savedAddress?: ShippingAddress }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      uid,
      name: clampStr(profile.name, 120) || 'Customer',
      email: clampStr(profile.email, 150),
      updatedAt: serverTimestamp(),
    };
    if (profile.phone?.trim()) payload.phone = clampStr(profile.phone, 30);
    if (profile.savedAddress) payload.savedAddress = sanitizeAddress(profile.savedAddress);
    await setDoc(doc(db, 'users', uid), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface PlaceOrderInput {
  cartItems: CartItem[];
  shippingAddress: ShippingAddress;
  paymentMethod: PaymentMethod;
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  transactionId?: string;
  senderAccount?: string;
  customerNotes?: string;
  saveAddressToProfile?: boolean;
}

export async function placeCustomerOrder(input: PlaceOrderInput): Promise<Order> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with your Google account before placing an order.');
  }
  if (input.cartItems.length === 0) {
    throw new Error('Your cart is empty.');
  }

  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const orderNumber = `AERI-${Math.floor(100000 + Math.random() * 900000)}`;
  const cleanAddr = sanitizeAddress(input.shippingAddress);
  const paymentStatus: PaymentStatus =
    input.paymentMethod === 'cod' ? 'pending' : 'verification_pending';

  const orderPayload: Record<string, unknown> = {
    id: orderId,
    userId: currentUser.uid,
    orderNumber,
    customerName: cleanAddr.fullName,
    customerEmail: cleanAddr.email,
    customerPhone: cleanAddr.phone,
    items: input.cartItems.slice(0, 50).map((ci) => ({
      productId: ci.product.id,
      productName: clampStr(ci.product.name, 160),
      image: clampStr(ci.product.image, 2000),
      price: Number(ci.product.price),
      quantity: Math.max(1, Math.floor(ci.quantity)),
    })),
    subtotal: Number(input.subtotal),
    discount: Number(input.discount),
    shippingFee: Number(input.shippingFee),
    total: Number(input.total),
    paymentMethod: input.paymentMethod,
    paymentStatus,
    orderStatus: 'pending' as OrderStatus,
    shippingAddress: cleanAddr,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.transactionId?.trim()) {
    orderPayload.transactionId = clampStr(input.transactionId, 100);
  }
  if (input.senderAccount?.trim()) {
    orderPayload.senderAccount = clampStr(input.senderAccount, 100);
  }
  if (input.customerNotes?.trim()) {
    orderPayload.customerNotes = clampStr(input.customerNotes, 500);
  }

  try {
    await runTransaction(db, async (tx) => {
      // 1. Read all product docs first (Firestore requirement)
      const productSnaps = await Promise.all(
        input.cartItems.map((ci) => tx.get(doc(db, 'products', ci.product.id)))
      );

      // 2. Validate stock & active status
      const stockUpdates: { id: string; newStock: number }[] = [];
      for (let i = 0; i < input.cartItems.length; i++) {
        const ci = input.cartItems[i];
        const snap = productSnaps[i];
        if (!snap.exists()) {
          throw new Error(`Product "${ci.product.name}" is no longer available.`);
        }
        const pData = snap.data();
        if (pData.active === false) {
          throw new Error(`Product "${ci.product.name}" is currently unavailable.`);
        }
        const available = Math.floor(Number(pData.stock ?? 0));
        if (available < ci.quantity) {
          throw new Error(
            available === 0
              ? `"${ci.product.name}" is out of stock.`
              : `Only ${available} unit(s) left for "${ci.product.name}".`
          );
        }
        stockUpdates.push({
          id: ci.product.id,
          newStock: available - Math.floor(ci.quantity),
        });
      }

      // 3. Create order document
      tx.set(doc(db, 'orders', orderId), orderPayload);

      // 4. Atomically decrement product stock with lastOrderId
      for (const upd of stockUpdates) {
        tx.update(doc(db, 'products', upd.id), {
          stock: upd.newStock,
          lastOrderId: orderId,
          updatedAt: serverTimestamp(),
        });
      }
    });

    if (input.saveAddressToProfile) {
      await saveUserProfile(currentUser.uid, {
        name: cleanAddr.fullName,
        email: cleanAddr.email,
        phone: cleanAddr.phone,
        savedAddress: cleanAddr,
      });
    }

    return {
      id: orderId,
      userId: currentUser.uid,
      orderNumber,
      customerName: cleanAddr.fullName,
      customerEmail: cleanAddr.email,
      customerPhone: cleanAddr.phone,
      items: orderPayload.items as any,
      subtotal: input.subtotal,
      discount: input.discount,
      shippingFee: input.shippingFee,
      total: input.total,
      paymentMethod: input.paymentMethod,
      paymentStatus,
      orderStatus: 'pending',
      shippingAddress: cleanAddr,
      transactionId: input.transactionId?.trim() || undefined,
      senderAccount: input.senderAccount?.trim() || undefined,
      customerNotes: input.customerNotes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
  } catch (err: any) {
    // Re-throw friendly stock/validation errors directly; wrap Firestore permission errors
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function recordCodOrderToFirestore(input: {
  customerName: string;
  customerEmail?: string;
  phone: string;
  address: string;
  city: string;
  items: {
    productId: string;
    productName: string;
    image: string;
    price: number;
    quantity: number;
    selectedVariant?: string;
  }[];
  subtotal: number;
  discount?: number;
  promoCode?: string;
  deliveryCharges: number;
  total: number;
  paymentMethod?: PaymentMethod;
  transactionId?: string;
  senderAccount?: string;
  customerNotes?: string;
  saveAddressToProfile?: boolean;
}): Promise<{ id: string; orderNumber: string }> {
  const randomToken =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);
  const orderId = `ord_${Date.now()}_${randomToken}`;
  const orderNumber = `AERI-${Math.floor(100000 + Math.random() * 900000)}`;
  const currentUser = auth.currentUser;
  const isVerifiedSignedIn = Boolean(currentUser?.emailVerified);
  const userId = isVerifiedSignedIn && currentUser ? currentUser.uid : 'guest';
  const email =
    clampStr(input.customerEmail, 150) ||
    currentUser?.email?.trim() ||
    'guest@aeri.store';

  const paymentMethod: PaymentMethod = input.paymentMethod || 'cod';
  const paymentStatus: PaymentStatus =
    paymentMethod === 'cod' ? 'pending' : 'verification_pending';

  const cleanAddr = sanitizeAddress({
    fullName: input.customerName,
    email,
    phone: input.phone,
    address: input.address,
    city: input.city,
  });

  const normalizedItems: OrderItem[] = input.items.slice(0, 50).map((it) => ({
    productId: clampStr(it.productId || 'item', 128) || 'item',
    productName: clampStr(it.productName, 160),
    image: clampStr(it.image || '/favicon.ico', 2000) || '/favicon.ico',
    price: Math.max(0, Number(it.price || 0)),
    quantity: Math.max(1, Math.floor(Number(it.quantity || 1))),
    ...(it.selectedVariant?.trim() ? { selectedVariant: clampStr(it.selectedVariant, 60) } : {}),
  }));

  const payload: Record<string, unknown> = {
    id: orderId,
    userId,
    orderNumber,
    customerName: cleanAddr.fullName,
    customerEmail: cleanAddr.email,
    customerPhone: cleanAddr.phone,
    items: normalizedItems,
    subtotal: Math.max(0, Number(input.subtotal || 0)),
    discount: Math.max(0, Number(input.discount || 0)),
    shippingFee: Math.max(0, Number(input.deliveryCharges || 0)),
    total: Math.max(0, Number(input.total || 0)),
    paymentMethod,
    paymentStatus,
    orderStatus: 'pending',
    shippingAddress: cleanAddr,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.promoCode?.trim()) {
    payload.promoCode = clampStr(input.promoCode.toUpperCase(), 40);
  }
  if (input.transactionId?.trim()) {
    payload.transactionId = clampStr(input.transactionId, 100);
  }
  if (input.senderAccount?.trim()) {
    payload.senderAccount = clampStr(input.senderAccount, 100);
  }
  if (input.customerNotes?.trim()) {
    payload.customerNotes = clampStr(input.customerNotes, 500);
  }

  const lookupId = await computeOrderLookupId(orderNumber, cleanAddr.phone);
  const totalItemCount = Math.max(
    1,
    normalizedItems.reduce((sum, it) => sum + it.quantity, 0)
  );

  // Aggregate total requested qty per unique productId
  const qtyByProductId = new Map<string, { qty: number; name: string }>();
  for (const it of normalizedItems) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(it.productId)) continue;
    const prev = qtyByProductId.get(it.productId);
    qtyByProductId.set(it.productId, {
      qty: (prev?.qty || 0) + it.quantity,
      name: it.productName,
    });
  }
  const uniqueProductEntries = Array.from(qtyByProductId.entries());

  try {
    await runTransaction(db, async (tx) => {
      // 1. Read all product docs before writing
      const productSnaps = await Promise.all(
        uniqueProductEntries.map(([pid]) => tx.get(doc(db, 'products', pid)))
      );

      // 2. Validate active/stock on existing Firestore products
      const stockUpdates: { id: string; newStock: number }[] = [];
      for (let i = 0; i < uniqueProductEntries.length; i++) {
        const [pid, meta] = uniqueProductEntries[i];
        const snap = productSnaps[i];
        if (!snap.exists()) {
          if (pid.startsWith('sample-')) {
            continue;
          }
          throw new Error(`"${meta.name}" is no longer available.`);
        }
        const pData = snap.data();
        if (pData.active === false) {
          throw new Error(`"${meta.name}" is currently unavailable.`);
        }
        const available = Math.floor(Number(pData.stock ?? 0));
        if (available < meta.qty) {
          throw new Error(
            available === 0
              ? `"${meta.name}" is out of stock.`
              : `Only ${available} unit(s) left for "${meta.name}".`
          );
        }
        stockUpdates.push({
          id: pid,
          newStock: available - meta.qty,
        });
      }

      // 3. Create order document
      tx.set(doc(db, 'orders', orderId), payload);

      // 4. Create PII-free public order lookup index
      if (lookupId && lookupId.length >= 16) {
        tx.set(doc(db, 'orderStatusIndex', lookupId), {
          id: lookupId,
          orderId,
          orderNumber,
          orderStatus: 'pending',
          paymentStatus,
          paymentMethod,
          total: Number(payload.total),
          itemCount: totalItemCount,
          itemsSummary: buildItemsSummary(normalizedItems),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Atomically decrement product stock
      for (const upd of stockUpdates) {
        tx.update(doc(db, 'products', upd.id), {
          stock: upd.newStock,
          lastOrderId: orderId,
          updatedAt: serverTimestamp(),
        });
      }
    });

    if (input.saveAddressToProfile && isVerifiedSignedIn && currentUser) {
      await saveUserProfile(currentUser.uid, {
        name: cleanAddr.fullName,
        email: cleanAddr.email,
        phone: cleanAddr.phone,
        savedAddress: cleanAddr,
      }).catch(() => {});
    }

    return { id: orderId, orderNumber };
  } catch (err: any) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function cancelMyOrder(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const orderRef = doc(db, 'orders', orderId);
    const initialSnap = await getDoc(orderRef);
    if (!initialSnap.exists()) {
      throw new Error('Order not found.');
    }
    const initialData = initialSnap.data();
    const lookupId = await computeOrderLookupId(
      String(initialData.orderNumber || ''),
      String(initialData.customerPhone || '')
    );

    await runTransaction(db, async (tx) => {
      const txOrderSnap = await tx.get(orderRef);
      if (!txOrderSnap.exists()) {
        throw new Error('Order not found.');
      }
      const orderData = txOrderSnap.data();
      const currentStatus = String(orderData.orderStatus || 'pending');
      if (currentStatus !== 'pending' && currentStatus !== 'confirmed') {
        throw new Error('Cannot cancel this order, please contact on WhatsApp');
      }

      const rawItems = Array.isArray(orderData.items) ? orderData.items : [];
      const qtyByProductId = new Map<string, number>();
      for (const it of rawItems) {
        const pid = String(it?.productId || '').trim();
        const qty = Math.max(1, Math.floor(Number(it?.quantity || 0)));
        if (!pid || !/^[a-zA-Z0-9_-]{1,128}$/.test(pid)) continue;
        qtyByProductId.set(pid, (qtyByProductId.get(pid) || 0) + qty);
      }
      const productEntries = Array.from(qtyByProductId.entries());

      const indexRef = lookupId ? doc(db, 'orderStatusIndex', lookupId) : null;
      const [indexSnap, ...productSnaps] = await Promise.all([
        indexRef ? tx.get(indexRef) : Promise.resolve(null),
        ...productEntries.map(([pid]) => tx.get(doc(db, 'products', pid))),
      ]);

      tx.update(orderRef, {
        orderStatus: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      if (indexSnap && indexSnap.exists() && indexRef) {
        tx.update(indexRef, {
          orderStatus: 'cancelled',
          updatedAt: serverTimestamp(),
        });
      }

      for (let i = 0; i < productEntries.length; i++) {
        const [, restoreQty] = productEntries[i];
        const pSnap = productSnaps[i];
        if (!pSnap.exists()) continue;
        const currentStock = Math.max(0, Math.floor(Number(pSnap.data().stock ?? 0)));
        const safeDelta = Math.min(999, Math.max(1, restoreQty));
        tx.update(pSnap.ref, {
          stock: currentStock + safeDelta,
          lastOrderId: orderId,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Cannot cancel') || err.message === 'Order not found.')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitOrderTransactionRef(
  orderId: string,
  transactionId: string,
  senderAccount: string
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      transactionId: clampStr(transactionId, 100),
      senderAccount: clampStr(senderAccount, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function uploadReviewPhoto(fileOrBlob: File | Blob, productId: string): Promise<string> {
  const safeProductId = clampStr(productId, 128);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(safeProductId)) {
    throw new Error('Invalid product selected for review photo.');
  }

  const compressed = await compressImageToJpg(fileOrBlob, {
    maxWidth: 720,
    maxHeight: 720,
    maxBytes: 120 * 1024,
  });
  const base64Data = await blobToBase64(compressed.blob);
  if (!base64Data || base64Data.length > 250000 || compressed.blob.size > 180000) {
    throw new Error('Review photo is too large after compression. Please pick a smaller image.');
  }

  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
  const mediaId = `revmedia_${Date.now()}_${rand}`;

  try {
    await setDoc(doc(db, 'reviewMedia', mediaId), {
      id: mediaId,
      productId: safeProductId,
      mimeType: 'image/jpeg',
      data: base64Data,
      sizeBytes: Math.max(1, Math.round(compressed.blob.size)),
      createdAt: serverTimestamp(),
    });
    return `/api/media/${mediaId}`;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviewMedia/${mediaId}`);
  }
}

export async function submitProductReview(input: {
  productId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  photos?: string[];
}): Promise<ProductReview> {
  const productId = clampStr(input.productId, 128);
  const reviewerName = clampStr(input.reviewerName, 80);
  const comment = clampStr(input.comment, 1000);
  const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating))));
  const cleanPhotos = Array.isArray(input.photos)
    ? input.photos
        .map((u) => clampStr(u, 2000))
        .filter((u) => u.startsWith('/api/media/revmedia_') || u.startsWith('https://'))
        .slice(0, 3)
    : [];

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
    throw new Error('Invalid product selected for review.');
  }
  if (!reviewerName) {
    throw new Error('Please enter your name.');
  }
  if (!comment) {
    throw new Error('Please write a review comment.');
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('Please select a rating between 1 and 5 stars.');
  }

  const randomToken =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
  const reviewId = `rev_${Date.now()}_${randomToken}`;
  const userId = auth.currentUser?.uid || 'guest';

  const payload: Record<string, unknown> = {
    id: reviewId,
    productId,
    reviewerName,
    rating,
    comment,
    userId,
    createdAt: serverTimestamp(),
    ...(cleanPhotos.length > 0 ? { photos: cleanPhotos } : {}),
  };

  try {
    await setDoc(doc(db, 'reviews', reviewId), payload);
    return {
      id: reviewId,
      productId,
      reviewerName,
      rating,
      comment,
      ...(cleanPhotos.length > 0 ? { photos: cleanPhotos } : {}),
      userId,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }
}

export async function submitProductQuestion(input: {
  productId: string;
  askerName: string;
  question: string;
}): Promise<ProductQuestion> {
  const productId = clampStr(input.productId, 128);
  const askerName = clampStr(input.askerName, 80);
  const question = clampStr(input.question, 500);

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
    throw new Error('Invalid product selected.');
  }
  if (!askerName) {
    throw new Error('Please enter your name.');
  }
  if (question.length < 3) {
    throw new Error('Please enter a short question (at least 3 characters).');
  }

  const randomToken =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
  const questionId = `q_${Date.now()}_${randomToken}`;
  const userId = auth.currentUser?.uid || 'guest';

  try {
    await setDoc(doc(db, 'questions', questionId), {
      id: questionId,
      productId,
      askerName,
      question,
      userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      id: questionId,
      productId,
      askerName,
      question,
      userId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `questions/${questionId}`);
  }
}

export async function answerProductQuestion(
  questionId: string,
  rawAnswer: string,
  answeredBy = 'Aeri Store'
): Promise<void> {
  const cleanId = clampStr(questionId, 128);
  const cleanAnswer = clampStr(rawAnswer, 1000);
  const cleanBy = clampStr(answeredBy, 80) || 'Aeri Store';
  if (!cleanAnswer) {
    throw new Error('Please type an answer before saving.');
  }
  const path = `questions/${cleanId}`;
  try {
    await updateDoc(doc(db, 'questions', cleanId), {
      answer: cleanAnswer,
      answeredBy: cleanBy,
      answeredAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function subscribeNewsletter(rawEmail: string): Promise<NewsletterSubscriber> {
  const email = clampStr(rawEmail, 150).toLowerCase();
  if (email.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }

  const randomToken =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
  const subscriberId = `sub_${Date.now()}_${randomToken}`;
  const userId = auth.currentUser?.uid || 'guest';

  const payload = {
    id: subscriberId,
    email,
    source: 'footer' as const,
    userId,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'newsletterSubscribers', subscriberId), payload);
    return {
      id: subscriberId,
      email,
      source: 'footer',
      userId,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `newsletterSubscribers/${subscriberId}`);
  }
}

// =============================================================================
// Owner / Admin Actions
// =============================================================================

export async function saveProduct(
  product: Omit<Product, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const id = isNew
    ? product.id || `prod_${Date.now()}`
    : product.id;
  const path = `products/${id}`;
  const slug = buildProductSlug(product.name, product.brand, id);
  const cleanPreviousSlugs = mergePreviousSlugs(
    product.previousSlugs,
    product.slug && product.slug !== slug ? product.slug : undefined,
    slug
  );

  const cleanImages = (product.images || [])
    .map((u) => clampStr(u, 2000))
    .filter(Boolean);
  const primaryImage = cleanImages[0] || clampStr(product.image, 2000);
  const finalImages =
    cleanImages.length > 0 ? cleanImages : primaryImage ? [primaryImage] : [];

  const basePayload: Record<string, unknown> = {
    id,
    name: clampStr(product.name, 160),
    slug,
    description: clampStr(product.description, 3000) || product.name,
    price: Math.max(0, Number(product.price)),
    category: clampStr(product.category, 80) || 'General',
    image: primaryImage,
    images: finalImages,
    rating: Math.min(5, Math.max(0, Number(product.rating ?? 5))),
    reviewsCount: Math.max(0, Math.floor(Number(product.reviewsCount ?? 0))),
    stock: Math.max(0, Math.floor(Number(product.stock ?? 0))),
    featured: Boolean(product.featured),
    active: product.active !== false,
    tags: (product.tags || []).slice(0, 10).map((t) => clampStr(t, 50)).filter(Boolean),
    updatedAt: serverTimestamp(),
  };

  if (cleanPreviousSlugs.length > 0) {
    basePayload.previousSlugs = cleanPreviousSlugs;
  }

  if (product.originalPrice && Number(product.originalPrice) > 0) {
    basePayload.originalPrice = Math.max(0, Number(product.originalPrice));
  }
  if (product.brand?.trim()) {
    basePayload.brand = clampStr(product.brand, 80);
  }
  if (product.sku?.trim()) {
    basePayload.sku = clampStr(product.sku, 64);
  }
  if (product.size?.trim()) {
    basePayload.size = clampStr(product.size, 80);
  }
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const cleanVariants = product.variants
      .map((v) => clampStr(v, 60))
      .filter(Boolean)
      .slice(0, 12);
    if (cleanVariants.length > 0) {
      basePayload.variants = cleanVariants;
    }
  }
  if (product.specs && Object.keys(product.specs).length > 0) {
    const cleanSpecs: Record<string, string> = {};
    Object.entries(product.specs)
      .slice(0, 25)
      .forEach(([k, v]) => {
        if (k.trim()) cleanSpecs[clampStr(k, 60)] = clampStr(String(v), 120);
      });
    if (Object.keys(cleanSpecs).length > 0) {
      basePayload.specs = cleanSpecs;
    }
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    return Promise.race([
      promise.finally(() => {
        if (timer) clearTimeout(timer);
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
  };

  try {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('No internet connection. Product saved offline.');
    }
    if (isNew) {
      basePayload.createdAt = serverTimestamp();
      await withTimeout(
        setDoc(doc(db, 'products', id), basePayload),
        20000,
        'Firestore save timed out. Please check your internet connection and retry.'
      );
    } else {
      const updatePayload: Record<string, any> = { ...basePayload };
      delete updatePayload.id;
      if (!updatePayload.originalPrice) updatePayload.originalPrice = deleteField();
      if (!updatePayload.brand) updatePayload.brand = deleteField();
      if (!updatePayload.sku) updatePayload.sku = deleteField();
      if (!updatePayload.size) updatePayload.size = deleteField();
      if (!updatePayload.variants) updatePayload.variants = deleteField();
      if (!updatePayload.specs) updatePayload.specs = deleteField();
      await withTimeout(
        updateDoc(doc(db, 'products', id), updatePayload),
        20000,
        'Firestore update timed out. Please check your internet connection and retry.'
      );
    }
  } catch (err: any) {
    if (err instanceof Error && (err.message.includes('timed out') || err.message.includes('No internet'))) {
      throw err;
    }
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode image into base64.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read image data for upload.'));
    reader.readAsDataURL(blob);
  });
}

async function uploadSingleImageToFolder(
  fileOrBlob: File | Blob,
  folder: 'products' | 'brands' | 'settings',
  entityId: string,
  imageIndex: number,
  fileName: string,
  onPercent?: (percent: number) => void
): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('No internet connection.');
  }
  if (!auth.currentUser) {
    throw new Error('Admin not signed in. Please sign in again to upload images.');
  }

  onPercent?.(10);

  // Ensure image is compressed to JPEG <= 200KB so Firestore /media storage is fast & clean
  let finalBlob = fileOrBlob;
  if (finalBlob.size > 320 * 1024 || finalBlob.type !== 'image/jpeg') {
    const compressed = await compressImageToJpg(finalBlob, {
      maxWidth: folder === 'products' ? 800 : 500,
      maxHeight: folder === 'products' ? 1600 : 500,
      maxBytes: 200 * 1024,
    });
    finalBlob = compressed.blob;
  }

  onPercent?.(35);
  const base64Data = await blobToBase64(finalBlob);
  if (!base64Data || base64Data.length > 600000 || finalBlob.size > 500000) {
    throw new Error(`Compressed image "${fileName}" exceeds 500KB limit. Please try a smaller photo.`);
  }

  const safeEntityId =
    (entityId || `${folder}_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) ||
    folder;
  const rand = Math.random().toString(36).slice(2, 8);
  const mediaId = `media_${Date.now()}_${imageIndex}_${rand}`;

  onPercent?.(65);

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      setDoc(doc(db, 'media', mediaId), {
        id: mediaId,
        folder,
        entityId: safeEntityId,
        mimeType: 'image/jpeg',
        data: base64Data,
        sizeBytes: Math.max(1, Math.round(finalBlob.size)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).finally(() => {
        if (timer) clearTimeout(timer);
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Upload timed out for "${fileName}". Check internet and retry.`)),
          25000
        );
      }),
    ]);
  } catch (err: any) {
    if (err instanceof Error && err.message.includes('timed out')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `media/${mediaId}`);
  }

  onPercent?.(100);
  return `/api/media/${mediaId}`;
}

export async function uploadSingleProductImage(
  fileOrBlob: File | Blob,
  productId: string,
  imageIndex: number,
  fileName: string,
  onPercent?: (percent: number) => void
): Promise<string> {
  return uploadSingleImageToFolder(fileOrBlob, 'products', productId, imageIndex, fileName, onPercent);
}

export async function uploadBrandLogo(
  fileOrBlob: File | Blob,
  brandId: string,
  fileName: string,
  onPercent?: (percent: number) => void
): Promise<string> {
  return uploadSingleImageToFolder(fileOrBlob, 'brands', brandId, 0, fileName, onPercent);
}

export async function uploadStoreLogo(
  fileOrBlob: File | Blob,
  fileName: string,
  onPercent?: (percent: number) => void
): Promise<string> {
  return uploadSingleImageToFolder(fileOrBlob, 'settings', 'store', 0, fileName, onPercent);
}

export async function uploadProductImages(
  files: File[],
  productId: string,
  onProgress?: (completed: number, total: number) => void
): Promise<string[]> {
  if (!files.length) return [];
  const uploadedUrls: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!file.type.startsWith('image/')) {
      throw new Error(`"${file.name}" is not a valid image file.`);
    }
    const url = await uploadSingleProductImage(file, productId, i, file.name);
    uploadedUrls.push(url);
    onProgress?.(i + 1, files.length);
  }
  return uploadedUrls;
}

export async function deleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCategory(
  category: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const slug = slugifyId(category.slug || category.name).slice(0, 100);
  const id = isNew ? category.id || `cat_${slug}_${Date.now().toString(36)}` : category.id;
  const path = `categories/${id}`;

  const payload: Record<string, unknown> = {
    id,
    name: clampStr(category.name, 80),
    slug,
    icon: clampStr(category.icon || 'Package', 40),
    description: clampStr(category.description, 300),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      payload.createdAt = serverTimestamp();
      await setDoc(doc(db, 'categories', id), payload);
    } else {
      const updatePayload = { ...payload };
      delete updatePayload.id;
      await updateDoc(doc(db, 'categories', id), updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveBrand(
  brand: Omit<Brand, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const slug = slugifyId(brand.slug || brand.name).slice(0, 100);
  const id = isNew
    ? brand.id || `brand_${slug.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now().toString(36)}`
    : brand.id;
  const path = `brands/${id}`;

  const payload: Record<string, unknown> = {
    id,
    name: clampStr(brand.name, 80),
    slug,
    updatedAt: serverTimestamp(),
  };

  const cleanLogo = clampStr(brand.logo, 2000);
  const cleanDesc = clampStr(brand.description, 500);
  if (cleanLogo) payload.logo = cleanLogo;
  if (cleanDesc) payload.description = cleanDesc;

  const withTimeout = <T,>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    return Promise.race([
      promise.finally(() => {
        if (timer) clearTimeout(timer);
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
  };

  try {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('No internet connection. Brand saved offline.');
    }
    if (isNew) {
      payload.createdAt = serverTimestamp();
      await withTimeout(
        setDoc(doc(db, 'brands', id), payload),
        20000,
        'Firestore brand save timed out. Please check your internet connection and retry.'
      );
    } else {
      const updatePayload: Record<string, any> = { ...payload };
      delete updatePayload.id;
      if (!cleanLogo) updatePayload.logo = deleteField();
      if (!cleanDesc) updatePayload.description = deleteField();
      await withTimeout(
        updateDoc(doc(db, 'brands', id), updatePayload),
        20000,
        'Firestore brand update timed out. Please check your internet connection and retry.'
      );
    }
  } catch (err: any) {
    if (err instanceof Error && (err.message.includes('timed out') || err.message.includes('No internet'))) {
      throw err;
    }
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteBrand(brandId: string): Promise<void> {
  const path = `brands/${brandId}`;
  try {
    await deleteDoc(doc(db, 'brands', brandId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveStoreSettings(settings: StoreSettings): Promise<void> {
  const path = 'settings/store';
  const payload: Record<string, unknown> = {
    storeName:
      clampStr(settings.storeName, 100).replace(/Aeri\.Store/gi, 'Aeri Store') ||
      'Aeri Store',
    storeTagline: clampStr(settings.storeTagline, 200),
    supportPhone: clampStr(settings.supportPhone, 30),
    supportEmail: clampStr(settings.supportEmail, 150),
    businessAddress: clampStr(settings.businessAddress, 300),
    shipping: {
      baseShippingFee: Math.max(0, Number(settings.shipping.baseShippingFee || 0)),
      freeShippingThreshold: Math.max(0, Number(settings.shipping.freeShippingThreshold || 0)),
      estimatedDeliveryTime: clampStr(settings.shipping.estimatedDeliveryTime, 80),
      dispatchOriginCity: clampStr(settings.shipping.dispatchOriginCity, 100),
      courierPartners: clampStr(settings.shipping.courierPartners, 200),
      deliveryNotes: clampStr(settings.shipping.deliveryNotes, 400),
      hideSampleDemos: Boolean(settings.shipping.hideSampleDemos),
    },
    payments: {
      easypaisa: {
        enabled: Boolean(settings.payments.easypaisa.enabled),
        accountNumber: clampStr(settings.payments.easypaisa.accountNumber, 30),
        accountTitle: clampStr(settings.payments.easypaisa.accountTitle, 100),
        instructions: clampStr(settings.payments.easypaisa.instructions, 300),
      },
      jazzcash: {
        enabled: Boolean(settings.payments.jazzcash.enabled),
        accountNumber: clampStr(settings.payments.jazzcash.accountNumber, 30),
        accountTitle: clampStr(settings.payments.jazzcash.accountTitle, 100),
        instructions: clampStr(settings.payments.jazzcash.instructions, 300),
      },
      bankTransfer: {
        enabled: Boolean(settings.payments.bankTransfer.enabled),
        bankName: clampStr(settings.payments.bankTransfer.bankName, 80),
        accountTitle: clampStr(settings.payments.bankTransfer.accountTitle, 100),
        accountNumber: clampStr(settings.payments.bankTransfer.accountNumber, 50),
        iban: clampStr(settings.payments.bankTransfer.iban, 50),
        instructions: clampStr(settings.payments.bankTransfer.instructions, 300),
      },
      cod: {
        enabled: Boolean(settings.payments.cod.enabled),
        maxCodAmount: Math.max(0, Number(settings.payments.cod.maxCodAmount || 0)),
        handlingNotes: clampStr(settings.payments.cod.handlingNotes, 300),
      },
    },
    announcementEnabled: Boolean(settings.announcementEnabled),
    announcementText: clampStr(settings.announcementText, 160),
    updatedAt: serverTimestamp(),
  };

  if (settings.logo?.trim()) {
    payload.logo = clampStr(settings.logo, 2000);
  }
  if (Array.isArray(settings.customBrands) && settings.customBrands.length > 0) {
    const seen = new Set<string>();
    const cleanBrands: string[] = [];
    for (const raw of settings.customBrands) {
      const clean = clampStr(raw, 80);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cleanBrands.push(clean);
      }
      if (cleanBrands.length >= 50) break;
    }
    if (cleanBrands.length > 0) {
      payload.customBrands = cleanBrands;
    }
  }
  if (Array.isArray(settings.hiddenBrands) && settings.hiddenBrands.length > 0) {
    const seenHidden = new Set<string>();
    const cleanHidden: string[] = [];
    for (const raw of settings.hiddenBrands) {
      const clean = clampStr(raw, 80);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seenHidden.has(key)) {
        seenHidden.add(key);
        cleanHidden.push(clean);
      }
      if (cleanHidden.length >= 50) break;
    }
    if (cleanHidden.length > 0) {
      payload.hiddenBrands = cleanHidden;
    }
  }
  if (Array.isArray(settings.promoCodes) && settings.promoCodes.length > 0) {
    const seenCodes = new Set<string>();
    const cleanPromos: PromoCode[] = [];
    for (const rawPromo of settings.promoCodes) {
      const code = clampStr(rawPromo?.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!code || seenCodes.has(code)) continue;
      seenCodes.add(code);
      cleanPromos.push({
        code,
        type: rawPromo.type === 'fixed' ? 'fixed' : 'percent',
        value: Math.max(0, Number(rawPromo.value || 0)),
        ...(rawPromo.minOrder && Number(rawPromo.minOrder) > 0
          ? { minOrder: Math.max(0, Number(rawPromo.minOrder)) }
          : {}),
        active: rawPromo.active !== false,
      });
      if (cleanPromos.length >= 20) break;
    }
    if (cleanPromos.length > 0) {
      payload.promoCodes = cleanPromos;
    }
  }

  try {
    await setDoc(doc(db, 'settings', 'store'), payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteProductsBatch(productIds: string[]): Promise<void> {
  if (productIds.length === 0) return;
  try {
    const chunkSize = 450;
    for (let i = 0; i < productIds.length; i += chunkSize) {
      const chunk = productIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'products', id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'products');
  }
}

export async function updateProductsActiveBatch(
  productIds: string[],
  active: boolean
): Promise<void> {
  if (productIds.length === 0) return;
  try {
    const chunkSize = 450;
    for (let i = 0; i < productIds.length; i += chunkSize) {
      const chunk = productIds.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.update(doc(db, 'products', id), {
          active,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'products');
  }
}

export async function renameBrandAcrossProducts(
  productsToUpdate: Array<{ id: string; name: string; slug: string; previousSlugs?: string[] }>,
  newBrandName: string
): Promise<void> {
  const cleanName = clampStr(newBrandName, 80);
  if (productsToUpdate.length === 0 || !cleanName) return;
  try {
    const chunkSize = 450;
    for (let i = 0; i < productsToUpdate.length; i += chunkSize) {
      const chunk = productsToUpdate.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const nextSlug = buildProductSlug(item.name, cleanName, item.id);
        const updateData: Record<string, any> = {
          brand: cleanName,
          slug: nextSlug,
          updatedAt: serverTimestamp(),
        };
        if (nextSlug !== item.slug) {
          const nextPrev = mergePreviousSlugs(item.previousSlugs, item.slug, nextSlug);
          if (nextPrev.length > 0) {
            updateData.previousSlugs = nextPrev;
          }
        }
        batch.update(doc(db, 'products', item.id), updateData);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'products');
  }
}

export async function clearBrandFromProducts(
  productsToUpdate: Array<{ id: string; name: string; slug: string; previousSlugs?: string[] }>
): Promise<void> {
  if (productsToUpdate.length === 0) return;
  try {
    const chunkSize = 450;
    for (let i = 0; i < productsToUpdate.length; i += chunkSize) {
      const chunk = productsToUpdate.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const nextSlug = buildProductSlug(item.name, '', item.id);
        const updateData: Record<string, any> = {
          brand: deleteField(),
          slug: nextSlug,
          updatedAt: serverTimestamp(),
        };
        if (nextSlug !== item.slug) {
          const nextPrev = mergePreviousSlugs(item.previousSlugs, item.slug, nextSlug);
          if (nextPrev.length > 0) {
            updateData.previousSlugs = nextPrev;
          }
        }
        batch.update(doc(db, 'products', item.id), updateData);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'products');
  }
}

export async function updateOrderFulfillment(
  orderId: string,
  updates: {
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    courierName?: string;
    trackingNumber?: string;
    adminNotes?: string;
  }
): Promise<void> {
  const path = `orders/${orderId}`;
  const orderRef = doc(db, 'orders', orderId);

  try {
    const initialSnap = await getDoc(orderRef);
    if (!initialSnap.exists()) {
      throw new Error('Order not found.');
    }
    const initialData = initialSnap.data();
    const lookupId = await computeOrderLookupId(
      String(initialData.orderNumber || ''),
      String(initialData.customerPhone || '')
    );

    await runTransaction(db, async (tx) => {
      const txOrderSnap = await tx.get(orderRef);
      if (!txOrderSnap.exists()) {
        throw new Error('Order not found.');
      }
      const orderData = txOrderSnap.data();
      const prevStatus = String(orderData.orderStatus || 'pending') as OrderStatus;
      const nextStatus = updates.orderStatus || prevStatus;
      const shouldRestoreStock = prevStatus !== 'cancelled' && nextStatus === 'cancelled';
      const shouldDeductStock = prevStatus === 'cancelled' && nextStatus !== 'cancelled';

      const rawItems = Array.isArray(orderData.items) ? orderData.items : [];
      const qtyByProductId = new Map<string, number>();
      if (shouldRestoreStock || shouldDeductStock) {
        for (const it of rawItems) {
          const pid = String(it?.productId || '').trim();
          const qty = Math.max(1, Math.floor(Number(it?.quantity || 0)));
          if (!pid || !/^[a-zA-Z0-9_-]{1,128}$/.test(pid)) continue;
          qtyByProductId.set(pid, (qtyByProductId.get(pid) || 0) + qty);
        }
      }
      const productEntries = Array.from(qtyByProductId.entries());
      const indexRef = lookupId ? doc(db, 'orderStatusIndex', lookupId) : null;

      const [indexSnap, ...productSnaps] = await Promise.all([
        indexRef ? tx.get(indexRef) : Promise.resolve(null),
        ...productEntries.map(([pid]) => tx.get(doc(db, 'products', pid))),
      ]);

      const orderUpdatePayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (updates.orderStatus) orderUpdatePayload.orderStatus = updates.orderStatus;
      if (updates.paymentStatus) orderUpdatePayload.paymentStatus = updates.paymentStatus;
      if (updates.courierName !== undefined) {
        orderUpdatePayload.courierName = clampStr(updates.courierName, 80);
      }
      if (updates.trackingNumber !== undefined) {
        orderUpdatePayload.trackingNumber = clampStr(updates.trackingNumber, 80);
      }
      if (updates.adminNotes !== undefined) {
        orderUpdatePayload.adminNotes = clampStr(updates.adminNotes, 500);
      }

      tx.update(orderRef, orderUpdatePayload);

      if (indexRef) {
        if (indexSnap && indexSnap.exists()) {
          const indexUpdates: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (updates.orderStatus) indexUpdates.orderStatus = updates.orderStatus;
          if (updates.paymentStatus) indexUpdates.paymentStatus = updates.paymentStatus;
          if (updates.courierName !== undefined) {
            indexUpdates.courierName = clampStr(updates.courierName, 80);
          }
          if (updates.trackingNumber !== undefined) {
            indexUpdates.trackingNumber = clampStr(updates.trackingNumber, 80);
          }
          tx.update(indexRef, indexUpdates);
        }
      }

      if (shouldRestoreStock || shouldDeductStock) {
        for (let i = 0; i < productEntries.length; i++) {
          const [, deltaQty] = productEntries[i];
          const pSnap = productSnaps[i];
          if (!pSnap.exists()) continue;
          const currentStock = Math.max(0, Math.floor(Number(pSnap.data().stock ?? 0)));
          const nextStock = shouldRestoreStock
            ? currentStock + deltaQty
            : Math.max(0, currentStock - deltaQty);
          tx.update(pSnap.ref, {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteOrder(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteReview(reviewId: string): Promise<void> {
  const path = `reviews/${reviewId}`;
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteProductQuestion(questionId: string): Promise<void> {
  const path = `questions/${questionId}`;
  try {
    await deleteDoc(doc(db, 'questions', questionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteNewsletterSubscriber(subscriberId: string): Promise<void> {
  const path = `newsletterSubscribers/${subscriberId}`;
  try {
    await deleteDoc(doc(db, 'newsletterSubscribers', subscriberId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function sendOrderConfirmationEmail(payload: {
  orderNumber: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  address: string;
  city: string;
  paymentMethod: string;
  subtotal: number;
  discount?: number;
  shippingFee: number;
  total: number;
  promoCode?: string;
  items: { productName: string; quantity: number; price: number; selectedVariant?: string }[];
  storeName?: string;
  supportEmail?: string;
  supportPhone?: string;
}): Promise<void> {
  try {
    await fetch('/api/orders/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking notification failure should never break order placement
  }
}

export async function seedStarterCatalog(): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const cat of STARTER_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), {
        ...cat,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const prod of STARTER_PRODUCTS) {
      batch.set(doc(db, 'products', prod.id), {
        ...prod,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'settings', 'store'), {
      ...DEFAULT_STORE_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export function subscribeProductCosts(
  onData: (costsByProductId: Record<string, number>) => void
): () => void {
  const path = 'productCosts';
  return resilientOnSnapshot<QuerySnapshot<DocumentData>>(
    'Product costs',
    (onNext, onErr) => onSnapshot(collection(db, path), onNext, onErr),
    (snap) => {
      const next: Record<string, number> = {};
      snap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const cost = Number(d?.costPrice);
        if (Number.isFinite(cost) && cost >= 0) {
          next[docSnap.id] = cost;
        }
      });
      onData(next);
    },
    () => {
      onData({});
    }
  );
}

export async function saveProductCost(productId: string, costPrice: number): Promise<void> {
  const safeId = clampStr(productId, 128).replace(/[\\/]/g, '').trim();
  if (!safeId) return;
  const numericCost = Math.max(0, Number(costPrice || 0));
  const path = `productCosts/${safeId}`;
  try {
    await setDoc(doc(db, 'productCosts', safeId), {
      productId: safeId,
      costPrice: numericCost,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteProductCost(productId: string): Promise<void> {
  const safeId = clampStr(productId, 128).replace(/[\\/]/g, '').trim();
  if (!safeId) return;
  try {
    await deleteDoc(doc(db, 'productCosts', safeId));
  } catch {
    // Non-blocking cleanup
  }
}

