export interface Product {
  id: string;
  name: string;
  slug: string;
  previousSlugs?: string[];
  description: string;
  price: number;
  originalPrice?: number;
  category: string;
  brand?: string;
  image: string;
  images?: string[];
  rating: number;
  reviewsCount: number;
  stock: number;
  featured: boolean;
  active: boolean;
  tags: string[];
  sku?: string;
  size?: string;
  variants?: string[];
  specs?: Record<string, string>;
  lastOrderId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  photos?: string[];
  userId?: string;
  createdAt: string;
}

export interface ProductQuestion {
  id: string;
  productId: string;
  askerName: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  answeredAt?: string;
  userId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  source: 'footer';
  userId?: string;
  createdAt: string;
}

export type ProductSyncStatus = 'offline' | 'uploading' | 'published' | 'failed';

export interface DraftImageItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  width?: number;
  height?: number;
  remoteUrl?: string;
  blob?: Blob;
  thumbnailDataUrl?: string;
  progress: number;
  status: 'pending' | 'uploading' | 'uploaded' | 'failed';
  error?: string;
}

export interface ProductDraft {
  id: string;
  isNew: boolean;
  productData: {
    id: string;
    name: string;
    slug: string;
    previousSlugs?: string[];
    description: string;
    price: number;
    originalPrice?: number;
    category: string;
    brand?: string;
    rating: number;
    reviewsCount: number;
    stock: number;
    featured: boolean;
    active: boolean;
    tags: string[];
    sku?: string;
    size?: string;
    variants?: string[];
    specs?: Record<string, string>;
  };
  images: DraftImageItem[];
  syncStatus: 'offline' | 'uploading' | 'failed';
  progress: number;
  currentImageIndex: number;
  retryCount: number;
  errorReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncLogEntry {
  id: string;
  entityType?: 'product' | 'brand';
  productId: string;
  productName: string;
  thumbnail?: string;
  imageCount: number;
  status: ProductSyncStatus;
  progress: number;
  errorReason?: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  syncedAt?: string;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BrandDraft {
  id: string;
  isNew: boolean;
  brandData: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    logo?: string;
  };
  logoItem?: DraftImageItem;
  syncStatus: 'offline' | 'uploading' | 'failed';
  progress: number;
  retryCount: number;
  errorReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  description: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedVariant?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  image: string;
  price: number;
  quantity: number;
  selectedVariant?: string;
}

export interface ShippingAddress {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state?: string;
  zipCode?: string;
  country?: string;
}

export type PaymentMethod = 'easypaisa' | 'jazzcash' | 'bank_transfer' | 'cod';
export type PaymentStatus = 'pending' | 'verification_pending' | 'paid' | 'failed';
export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';

export interface Order {
  id: string;
  userId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  shippingAddress: ShippingAddress;
  transactionId?: string;
  senderAccount?: string;
  courierName?: string;
  trackingNumber?: string;
  customerNotes?: string;
  adminNotes?: string;
  promoCode?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface OrderTrackingSummary {
  id: string;
  orderId?: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  total: number;
  itemCount: number;
  itemsSummary: string;
  courierName?: string;
  trackingNumber?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ShippingSettings {
  baseShippingFee: number;
  freeShippingThreshold: number;
  estimatedDeliveryTime: string;
  dispatchOriginCity: string;
  courierPartners: string;
  deliveryNotes: string;
  hideSampleDemos?: boolean;
}

export interface PaymentGatewayConfig {
  easypaisa: {
    enabled: boolean;
    accountNumber: string;
    accountTitle: string;
    instructions: string;
  };
  jazzcash: {
    enabled: boolean;
    accountNumber: string;
    accountTitle: string;
    instructions: string;
  };
  bankTransfer: {
    enabled: boolean;
    bankName: string;
    accountTitle: string;
    accountNumber: string;
    iban: string;
    instructions: string;
  };
  cod: {
    enabled: boolean;
    maxCodAmount: number;
    handlingNotes: string;
  };
}

export interface PromoCode {
  id?: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrder?: number;
  active: boolean;
}

export interface StoreSettings {
  storeName: string;
  logo?: string;
  storeTagline: string;
  supportPhone: string;
  supportEmail: string;
  businessAddress: string;
  shipping: ShippingSettings;
  payments: PaymentGatewayConfig;
  customBrands?: string[];
  hiddenBrands?: string[];
  promoCodes?: PromoCode[];
  announcementEnabled?: boolean;
  announcementText?: string;
  updatedAt?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'admin';
  emailVerified: boolean;
  avatar?: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  savedAddress?: ShippingAddress;
  updatedAt?: string;
}
