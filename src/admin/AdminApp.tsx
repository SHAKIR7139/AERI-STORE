import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  linkWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider, OWNER_EMAIL } from '../firebase';
import {
  Product,
  ProductReview,
  ProductQuestion,
  NewsletterSubscriber,
  Category,
  Brand,
  Order,
  OrderStatus,
  PaymentStatus,
  StoreSettings,
  ProductDraft,
  BrandDraft,
  DraftImageItem,
  SyncLogEntry,
  ProductSyncStatus,
  PromoCode,
} from '../types';
import {
  DEFAULT_STORE_SETTINGS,
  STARTER_CATEGORIES,
  isSampleProduct,
} from '../data/initialData';
import {
  DEFAULT_BRANDS,
  getBrandDefinition,
  getMergedBrands,
  BrandLogoMark,
} from '../data/brands';
import {
  subscribeProducts,
  subscribeCategories,
  subscribeBrands,
  subscribeReviews,
  subscribeProductQuestions,
  subscribeNewsletterSubscribers,
  subscribeStoreSettings,
  subscribeAllOrders,
  saveProduct,
  uploadSingleProductImage,
  uploadBrandLogo,
  uploadStoreLogo,
  deleteProduct,
  deleteReview,
  answerProductQuestion,
  deleteProductQuestion,
  deleteNewsletterSubscriber,
  saveCategory,
  deleteCategory,
  saveBrand,
  deleteBrand,
  renameBrandAcrossProducts,
  clearBrandFromProducts,
  saveStoreSettings,
  updateOrderFulfillment,
  deleteOrder,
  deleteProductsBatch,
  updateProductsActiveBatch,
  seedStarterCatalog,
  subscribeProductCosts,
  saveProductCost,
  deleteProductCost,
} from '../services/storeService';
import { MediaImg } from '../components/MediaImg';
import { formatCurrency } from '../utils/currency';
import { syncDocumentFavicon } from '../utils/faviconSync';
import { formatWhatsAppTarget } from '../utils/storeSync';
import { buildProductSlug, mergePreviousSlugs } from '../utils/slug';
import { compressImageToJpg, formatBytes } from '../utils/imageCompressor';
import {
  getAllProductDrafts,
  saveProductDraft,
  deleteProductDraft,
  getAllBrandDrafts,
  saveBrandDraft,
  deleteBrandDraft,
  getAllSyncHistory,
  upsertSyncHistory,
  deleteSyncHistory,
  clearFailedDraftsAndHistory,
} from '../utils/offlineDrafts';
import {
  LayoutDashboard,
  Package,
  Tag,
  Award,
  ShoppingBag,
  Settings,
  Lock,
  LogOut,
  Plus,
  Search,
  Edit3,
  Trash2,
  Save,
  AlertTriangle,
  Phone,
  MapPin,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Eye,
  EyeOff,
  CheckCircle2,
  Download,
  Mail,
  ShieldCheck,
  Image as ImageIcon,
  X,
  ArrowRight,
  Store,
  Printer,
  Upload,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  Wifi,
  WifiOff,
  UploadCloud,
  Clock,
  XCircle,
  Truck,
  FileSpreadsheet,
  CheckSquare,
  Square,
  TrendingUp,
  Wallet,
  Landmark,
  Percent,
  Star,
  Users,
  MoreHorizontal,
  Copy,
  Volume2,
  VolumeX,
  Megaphone,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { PrintableOrderSummary } from './PrintableOrderSummary';
import { SyncStatusPage, DraftThumb, ProductStatusBadge } from './SyncStatusPage';
import { OwnerInstallAppButton } from './OwnerInstallAppButton';

type AdminTab = 'dashboard' | 'products' | 'categories' | 'brands' | 'orders' | 'reviews' | 'sync' | 'settings';

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const CATEGORY_ICON_OPTIONS = ['Package', 'Zap', 'Home', 'Heart', 'Cpu', 'Headphones', 'Watch'];

const isSafeImageInput = (url: string): boolean => {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  );
};

function getStatusColorClass(status: OrderStatus): string {
  switch (status) {
    case 'confirmed':
      return 'text-indigo-700';
    case 'shipped':
      return 'text-sky-700';
    case 'delivered':
      return 'text-emerald-700';
    case 'cancelled':
      return 'text-rose-700';
    default:
      return 'text-amber-700';
  }
}

function getStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'confirmed':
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
}

function getAuthErrorMessage(err: any): { message: string; needsConsoleEnable?: boolean } {
  const code = err?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return {
      message:
        'Email/Password sign-in is not enabled yet in your Firebase project. Enable Email/Password under Authentication -> Sign-in method in Firebase Console, or sign in with Google below.',
      needsConsoleEnable: true,
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return { message: 'Invalid email or password. Please check your credentials and try again.' };
  }
  if (code === 'auth/email-already-in-use') {
    return { message: 'An account with this email already exists. Switch to Sign In to log in with your password.' };
  }
  if (code === 'auth/weak-password') {
    return { message: 'Password must be at least 6 characters long.' };
  }
  if (code === 'auth/invalid-email') {
    return { message: 'Please enter a valid email address.' };
  }
  if (code === 'auth/too-many-requests') {
    return { message: 'Too many attempts. Please wait a moment and try again.' };
  }
  if (code === 'auth/popup-closed-by-user') {
    return { message: 'Sign-in popup was closed before completing.' };
  }
  return { message: err?.message || 'Authentication failed. Please try again.' };
}

const ProductThumb: React.FC<{ src: string; alt: string; className?: string }> = ({
  src,
  alt,
  className = 'w-14 h-14',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || !isSafeImageInput(src) || failed) {
    return (
      <div
        className={`${className} rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0`}
      >
        <ImageIcon className="w-5 h-5" />
      </div>
    );
  }

  return (
    <MediaImg
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-xl object-cover bg-slate-100 border border-slate-200 shrink-0`}
    />
  );
};

export const AdminApp: React.FC = () => {
  // Firebase Auth & First-Visit Setup State
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [authCheckingRole, setAuthCheckingRole] = useState(false);

  const [authMode, setAuthMode] = useState<'login' | 'setup'>('login');
  const [emailInput, setEmailInput] = useState(OWNER_EMAIL);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);

  // Navigation & Feedback State
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    const validTabs: AdminTab[] = [
      'dashboard',
      'products',
      'categories',
      'brands',
      'orders',
      'reviews',
      'sync',
      'settings',
    ];
    return tabParam && validTabs.includes(tabParam as AdminTab)
      ? (tabParam as AdminTab)
      : 'dashboard';
  });
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);
  const handledShortcutAddRef = useRef(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Firestore Live Store State
  const [firestoreProducts, setFirestoreProducts] = useState<Product[]>([]);
  const [firestoreCategories, setFirestoreCategories] = useState<Category[]>([]);
  const [firestoreBrands, setFirestoreBrands] = useState<Brand[]>([]);
  const [firestoreReviews, setFirestoreReviews] = useState<ProductReview[]>([]);
  const [newsletterSubscribers, setNewsletterSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [firestoreSettings, setFirestoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [productCosts, setProductCosts] = useState<Record<string, number>>({});
  const [orders, setOrders] = useState<Order[]>([]);
  const [unreadOrderIds, setUnreadOrderIds] = useState<string[]>([]);
  const [orderSoundEnabled, setOrderSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aeri_owner_sound_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const ordersInitializedRef = useRef(false);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const orderSoundEnabledRef = useRef(orderSoundEnabled);
  const [loadingData, setLoadingData] = useState(true);

  // Products Manager State
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productBrandFilter, setProductBrandFilter] = useState('all');
  const [productLowStockOnly, setProductLowStockOnly] = useState(false);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodOldPrice, setProdOldPrice] = useState('');
  const [prodCostPrice, setProdCostPrice] = useState('');
  const [prodStock, setProdStock] = useState('10');
  const [prodSku, setProdSku] = useState('');
  const [prodSize, setProdSize] = useState('');
  const [prodVariantsInput, setProdVariantsInput] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodActive, setProdActive] = useState(true);
  const [prodSpecsRows, setProdSpecsRows] = useState<{ key: string; value: string }[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [isAddingNewBrand, setIsAddingNewBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [savingBrand, setSavingBrand] = useState(false);
  const [prodDraftImages, setProdDraftImages] = useState<DraftImageItem[]>([]);
  const [editingDraft, setEditingDraft] = useState<ProductDraft | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [compressingImages, setCompressingImages] = useState(false);
  const [compressProgressText, setCompressProgressText] = useState('');
  const [draggedImageIndex, setDraggedImageIndex] = useState<number | null>(null);
  const [dragOverImageIndex, setDragOverImageIndex] = useState<number | null>(null);
  const [prodDescription, setProdDescription] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const stockInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const productDraftIdRef = useRef<string>('');

  // Offline Drafts & Background Upload Queue State
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [drafts, setDrafts] = useState<ProductDraft[]>([]);
  const [brandDrafts, setBrandDrafts] = useState<BrandDraft[]>([]);
  const [syncHistory, setSyncHistory] = useState<SyncLogEntry[]>([]);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [syncBanner, setSyncBanner] = useState<{
    type: 'uploading' | 'success' | 'error' | 'offline';
    title: string;
    detail?: string;
    progress?: number;
  } | null>(null);

  const draftsRef = useRef<ProductDraft[]>([]);
  const brandDraftsRef = useRef<BrandDraft[]>([]);
  const isOnlineRef = useRef<boolean>(isOnline);
  const isSyncingRef = useRef<boolean>(false);
  const pendingQueueIdsRef = useRef<string[]>([]);
  const pendingBrandQueueIdsRef = useRef<string[]>([]);
  const bannerTimerRef = useRef<number | null>(null);

  // Categories Manager State
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catIcon, setCatIcon] = useState('Package');
  const [savingCategory, setSavingCategory] = useState(false);

  // Brands Manager State
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [editingBrandDraft, setEditingBrandDraft] = useState<BrandDraft | null>(null);
  const [editingBuiltinBrandName, setEditingBuiltinBrandName] = useState<string | null>(null);
  const [brandNameInput, setBrandNameInput] = useState('');
  const [brandDescInput, setBrandDescInput] = useState('');
  const [brandLogoItem, setBrandLogoItem] = useState<DraftImageItem | null>(null);
  const [brandLogoUrlInput, setBrandLogoUrlInput] = useState('');
  const [compressingBrandLogo, setCompressingBrandLogo] = useState(false);
  const [savingBrandForm, setSavingBrandForm] = useState(false);
  const [pendingDeleteBrand, setPendingDeleteBrand] = useState<
    | { kind: 'firestore'; brand: Brand }
    | { kind: 'draft'; draftId: string; name: string }
    | { kind: 'builtin'; name: string }
    | null
  >(null);
  const [clearDeletedBrandFromProducts, setClearDeletedBrandFromProducts] = useState(true);
  const [deletingBrand, setDeletingBrand] = useState(false);
  const brandLogoInputRef = useRef<HTMLInputElement | null>(null);

  // Dashboard Analytics & Orders State
  const [dashboardPeriod, setDashboardPeriod] = useState<'today' | '7d' | 'month' | 'all'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [printableOrder, setPrintableOrder] = useState<Order | null>(null);
  const [orderEditDrafts, setOrderEditDrafts] = useState<
    Record<
      string,
      {
        paymentStatus: PaymentStatus;
        courierName: string;
        trackingNumber: string;
        adminNotes: string;
      }
    >
  >({});

  // Reviews, Q&A & Subscribers State
  const [reviewsSubTab, setReviewsSubTab] = useState<'reviews' | 'questions' | 'subscribers'>('reviews');
  const [firestoreQuestions, setFirestoreQuestions] = useState<ProductQuestion[]>([]);
  const [questionDrafts, setQuestionDrafts] = useState<Record<string, string>>({});
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [previewReviewPhoto, setPreviewReviewPhoto] = useState<string | null>(null);
  const [reviewStarFilter, setReviewStarFilter] = useState<'all' | 5 | 4 | 3 | 2 | 1>('all');
  const [reviewSearch, setReviewSearch] = useState('');
  const [subscriberSearch, setSubscriberSearch] = useState('');
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [deletingSubscriberId, setDeletingSubscriberId] = useState<string | null>(null);

  // Store Settings Form State
  const [setStoreName, setSetStoreName] = useState(DEFAULT_STORE_SETTINGS.storeName);
  const [setStoreTagline, setSetStoreTagline] = useState(DEFAULT_STORE_SETTINGS.storeTagline);
  const [setWhatsapp, setSetWhatsapp] = useState(DEFAULT_STORE_SETTINGS.supportPhone);
  const [setSupportEmail, setSetSupportEmail] = useState(DEFAULT_STORE_SETTINGS.supportEmail);
  const [setBusinessAddress, setSetBusinessAddress] = useState(DEFAULT_STORE_SETTINGS.businessAddress);
  const [setDeliveryCharges, setSetDeliveryCharges] = useState(
    String(DEFAULT_STORE_SETTINGS.shipping.baseShippingFee)
  );
  const [setFreeShippingAmount, setSetFreeShippingAmount] = useState(
    String(DEFAULT_STORE_SETTINGS.shipping.freeShippingThreshold)
  );
  const [setEstimatedDeliveryTime, setSetEstimatedDeliveryTime] = useState(
    DEFAULT_STORE_SETTINGS.shipping.estimatedDeliveryTime
  );
  const [setDispatchOriginCity, setSetDispatchOriginCity] = useState(
    DEFAULT_STORE_SETTINGS.shipping.dispatchOriginCity
  );
  const [setCourierPartners, setSetCourierPartners] = useState(
    DEFAULT_STORE_SETTINGS.shipping.courierPartners
  );
  const [setDeliveryNotes, setSetDeliveryNotes] = useState(
    DEFAULT_STORE_SETTINGS.shipping.deliveryNotes
  );
  const [setLogo, setSetLogo] = useState('');
  const [uploadingStoreLogo, setUploadingStoreLogo] = useState(false);
  const storeLogoInputRef = useRef<HTMLInputElement | null>(null);
  const [payCodEnabled, setPayCodEnabled] = useState(true);
  const [payCodNotes, setPayCodNotes] = useState(DEFAULT_STORE_SETTINGS.payments.cod.handlingNotes);
  const [payEpEnabled, setPayEpEnabled] = useState(false);
  const [payEpNumber, setPayEpNumber] = useState('');
  const [payEpTitle, setPayEpTitle] = useState('');
  const [payEpInstructions, setPayEpInstructions] = useState(
    DEFAULT_STORE_SETTINGS.payments.easypaisa.instructions
  );
  const [payJcEnabled, setPayJcEnabled] = useState(false);
  const [payJcNumber, setPayJcNumber] = useState('');
  const [payJcTitle, setPayJcTitle] = useState('');
  const [payJcInstructions, setPayJcInstructions] = useState(
    DEFAULT_STORE_SETTINGS.payments.jazzcash.instructions
  );
  const [payBankEnabled, setPayBankEnabled] = useState(false);
  const [payBankName, setPayBankName] = useState('');
  const [payBankTitle, setPayBankTitle] = useState('');
  const [payBankNumber, setPayBankNumber] = useState('');
  const [payBankIban, setPayBankIban] = useState('');
  const [payBankInstructions, setPayBankInstructions] = useState(
    DEFAULT_STORE_SETTINGS.payments.bankTransfer.instructions
  );
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percent' | 'fixed'>('percent');
  const [newPromoValue, setNewPromoValue] = useState('');
  const [newPromoMinOrder, setNewPromoMinOrder] = useState('');
  const [setAnnouncementEnabled, setSetAnnouncementEnabled] = useState(false);
  const [setAnnouncementText, setSetAnnouncementText] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setErrorMsg(null);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const showError = (msg: string) => {
    setErrorMsg(msg);
    window.setTimeout(() => {
      setErrorMsg((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  // Check first-visit setup status
  useEffect(() => {
    fetch('/api/admin/owner-auth-status', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (data && data.claimed === false) {
          setAuthMode('setup');
        } else {
          setAuthMode('login');
        }
      })
      .catch(() => {
        setAuthMode('login');
      });
  }, []);

  // Verify admin privileges whenever Firebase Auth user changes
  const evaluateAdminAccess = async (user: FirebaseUser | null) => {
    setFbUser(user);
    if (!user) {
      setIsAuthorizedAdmin(false);
      setAuthReady(true);
      return;
    }

    if (!user.emailVerified) {
      setIsAuthorizedAdmin(false);
      setAuthReady(true);
      return;
    }

    setAuthCheckingRole(true);
    try {
      let authorized =
        user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();
      if (!authorized) {
        const snap = await getDoc(doc(db, 'admins', user.uid));
        authorized = snap.exists();
      }
      setIsAuthorizedAdmin(authorized);
    } catch {
      setIsAuthorizedAdmin(
        user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase() && user.emailVerified
      );
    } finally {
      setAuthCheckingRole(false);
      setAuthReady(true);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      void evaluateAdminAccess(user);
    });
    return () => unsub();
  }, []);

  const adminUid = fbUser?.uid || '';

  // Live Firestore subscriptions once authenticated & authorized
  useEffect(() => {
    if (!adminUid || !isAuthorizedAdmin) {
      setLoadingData(false);
      return;
    }

    setLoadingData(typeof navigator === 'undefined' ? true : navigator.onLine);
    let pLoaded = false;
    let cLoaded = false;
    let oLoaded = false;
    const checkDone = () => {
      if (pLoaded && cLoaded && oLoaded) setLoadingData(false);
    };
    const fallbackTimer = window.setTimeout(() => {
      setLoadingData(false);
    }, 3000);

    const unsubP = subscribeProducts(
      (list) => {
        setFirestoreProducts(list);
        pLoaded = true;
        checkDone();
      },
      () => {
        pLoaded = true;
        checkDone();
      }
    );

    const unsubC = subscribeCategories(
      (list) => {
        setFirestoreCategories(list);
        cLoaded = true;
        checkDone();
      },
      () => {
        cLoaded = true;
        checkDone();
      }
    );

    const unsubB = subscribeBrands((list) => {
      setFirestoreBrands(list);
    });

    const unsubR = subscribeReviews(
      (list) => {
        setFirestoreReviews(list);
      },
      () => {}
    );

    const unsubQ = subscribeProductQuestions(
      (list) => {
        setFirestoreQuestions(list);
      },
      () => {}
    );

    const unsubN = subscribeNewsletterSubscribers(
      (list) => {
        setNewsletterSubscribers(list);
      },
      () => {}
    );

    const unsubS = subscribeStoreSettings((s) => {
      setFirestoreSettings(s);
    });

    const unsubCosts = subscribeProductCosts((costsMap) => {
      setProductCosts(costsMap);
    });

    const playNewOrderChime = () => {
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(587.33, now);
        gain1.gain.setValueAtTime(0.001, now);
        gain1.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc1.connect(gain1).connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.28);

        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(880, now + 0.16);
        gain2.gain.setValueAtTime(0.001, now + 0.16);
        gain2.gain.exponentialRampToValueAtTime(0.16, now + 0.18);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc2.connect(gain2).connect(ctx.destination);
        osc2.start(now + 0.16);
        osc2.stop(now + 0.48);

        window.setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 650);
      } catch {
        // Audio playback unavailable
      }
    };

    const unsubO = subscribeAllOrders(
      (list) => {
        if (!ordersInitializedRef.current) {
          seenOrderIdsRef.current = new Set(list.map((o) => o.id));
          ordersInitializedRef.current = true;
        } else {
          const freshOrders = list.filter((o) => !seenOrderIdsRef.current.has(o.id));
          list.forEach((o) => seenOrderIdsRef.current.add(o.id));
          if (freshOrders.length > 0) {
            setUnreadOrderIds((prev) =>
              Array.from(new Set([...freshOrders.map((o) => o.id), ...prev]))
            );
            if (orderSoundEnabledRef.current) {
              playNewOrderChime();
            }
            const first = freshOrders[0];
            showToast(
              freshOrders.length === 1
                ? `New order received: ${first.orderNumber} (${formatCurrency(first.total)})`
                : `${freshOrders.length} new orders received!`
            );
          }
        }
        setOrders(list);
        oLoaded = true;
        checkDone();
      },
      () => {
        oLoaded = true;
        checkDone();
      }
    );

    return () => {
      window.clearTimeout(fallbackTimer);
      unsubP();
      unsubC();
      unsubB();
      unsubR();
      unsubQ();
      unsubN();
      unsubS();
      unsubCosts();
      unsubO();
    };
  }, [adminUid, isAuthorizedAdmin]);

  useEffect(() => {
    orderSoundEnabledRef.current = orderSoundEnabled;
    try {
      localStorage.setItem('aeri_owner_sound_enabled', orderSoundEnabled ? 'true' : 'false');
    } catch {
      // Ignore
    }
  }, [orderSoundEnabled]);

  useEffect(() => {
    void syncDocumentFavicon(firestoreSettings.logo);
  }, [firestoreSettings.logo]);

  // Keep refs synced
  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  useEffect(() => {
    brandDraftsRef.current = brandDrafts;
  }, [brandDrafts]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  const setTimedSyncBanner = (
    banner: {
      type: 'uploading' | 'success' | 'error' | 'offline';
      title: string;
      detail?: string;
      progress?: number;
    } | null,
    autoHideMs?: number
  ) => {
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setSyncBanner(banner);
    if (banner && autoHideMs) {
      bannerTimerRef.current = window.setTimeout(() => {
        setSyncBanner((prev) => (prev?.title === banner.title ? null : prev));
      }, autoHideMs);
    }
  };

  const updateDraftStateAndStorage = async (updated: ProductDraft) => {
    const nextList = [updated, ...draftsRef.current.filter((d) => d.id !== updated.id)].sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt)
    );
    draftsRef.current = nextList;
    setDrafts(nextList);
    await saveProductDraft(updated);

    const firstImg = updated.images[0];
    const logEntry: SyncLogEntry = {
      id: updated.id,
      entityType: 'product',
      productId: updated.id,
      productName: updated.productData.name,
      thumbnail: firstImg?.remoteUrl || firstImg?.thumbnailDataUrl,
      imageCount: updated.images.length,
      status: updated.syncStatus,
      progress: updated.progress,
      errorReason: updated.errorReason,
      attempts: updated.retryCount,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
    setSyncHistory((prev) => [logEntry, ...prev.filter((e) => e.id !== logEntry.id)]);
    await upsertSyncHistory(logEntry);
  };

  const updateBrandDraftStateAndStorage = async (updated: BrandDraft) => {
    const nextList = [updated, ...brandDraftsRef.current.filter((d) => d.id !== updated.id)].sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt)
    );
    brandDraftsRef.current = nextList;
    setBrandDrafts(nextList);
    await saveBrandDraft(updated);

    const logEntry: SyncLogEntry = {
      id: updated.id,
      entityType: 'brand',
      productId: updated.id,
      productName: updated.brandData.name,
      thumbnail: updated.logoItem?.remoteUrl || updated.logoItem?.thumbnailDataUrl || updated.brandData.logo,
      imageCount: updated.logoItem || updated.brandData.logo ? 1 : 0,
      status: updated.syncStatus,
      progress: updated.progress,
      errorReason: updated.errorReason,
      attempts: updated.retryCount,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
    setSyncHistory((prev) => [logEntry, ...prev.filter((e) => e.id !== logEntry.id)]);
    await upsertSyncHistory(logEntry);
  };

  const syncSingleDraftOnce = async (
    draftId: string,
    batchIdx: number,
    batchTotal: number
  ): Promise<{ ok: boolean; error?: string; wentOffline?: boolean }> => {
    const current = draftsRef.current.find((d) => d.id === draftId);
    if (!current) return { ok: true };

    if (!navigator.onLine) {
      const offlineDraft: ProductDraft = {
        ...current,
        syncStatus: 'offline',
        errorReason: undefined,
        updatedAt: new Date().toISOString(),
      };
      await updateDraftStateAndStorage(offlineDraft);
      return { ok: false, wentOffline: true, error: 'No internet connection.' };
    }

    const totalImages = current.images.length;
    const workingImages: DraftImageItem[] = current.images.map((img) => ({ ...img }));
    const uploadedUrls: string[] = [];

    for (let i = 0; i < totalImages; i++) {
      if (!navigator.onLine) {
        const offlineDraft: ProductDraft = {
          ...current,
          images: workingImages,
          syncStatus: 'offline',
          errorReason: undefined,
          updatedAt: new Date().toISOString(),
        };
        await updateDraftStateAndStorage(offlineDraft);
        return { ok: false, wentOffline: true, error: 'Internet connection lost.' };
      }

      const item = workingImages[i];
      if (item.remoteUrl) {
        item.status = 'uploaded';
        item.progress = 100;
        item.error = undefined;
        uploadedUrls.push(item.remoteUrl);
        continue;
      }

      if (!item.blob) {
        const msg = `Missing compressed image data for "${item.name}".`;
        item.status = 'failed';
        item.error = msg;
        return { ok: false, error: msg };
      }

      item.status = 'uploading';
      item.progress = item.progress || 0;
      item.error = undefined;

      const basePct = Math.round((i / Math.max(1, totalImages)) * 90);
      const uploadingSnapshot: ProductDraft = {
        ...current,
        images: workingImages.map((w) => ({ ...w })),
        syncStatus: 'uploading',
        currentImageIndex: i,
        progress: basePct,
        updatedAt: new Date().toISOString(),
      };
      draftsRef.current = [
        uploadingSnapshot,
        ...draftsRef.current.filter((d) => d.id !== draftId),
      ];
      setDrafts(draftsRef.current);

      setTimedSyncBanner({
        type: 'uploading',
        title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
        detail: `Uploading ${batchIdx + 1}/${batchTotal}: ${current.productData.name} · Photo ${i + 1}/${totalImages} (${item.progress}%)`,
        progress: basePct,
      });

      let lastUiEmit = 0;
      try {
        const url = await uploadSingleProductImage(
          item.blob,
          current.id,
          i,
          item.name,
          (pct) => {
            item.progress = pct;
            const nowMs = Date.now();
            if (pct === 100 || nowMs - lastUiEmit >= 120) {
              lastUiEmit = nowMs;
              const overallPct = Math.min(
                94,
                Math.round(((i + pct / 100) / Math.max(1, totalImages)) * 90)
              );
              const liveDraft: ProductDraft = {
                ...current,
                images: workingImages.map((w) => ({ ...w })),
                syncStatus: 'uploading',
                currentImageIndex: i,
                progress: overallPct,
                updatedAt: new Date().toISOString(),
              };
              draftsRef.current = [
                liveDraft,
                ...draftsRef.current.filter((d) => d.id !== draftId),
              ];
              setDrafts(draftsRef.current);
              setTimedSyncBanner({
                type: 'uploading',
                title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
                detail: `Uploading ${batchIdx + 1}/${batchTotal}: ${current.productData.name} · Photo ${i + 1}/${totalImages} (${pct}%)`,
                progress: overallPct,
              });
            }
          }
        );

        item.remoteUrl = url;
        item.status = 'uploaded';
        item.progress = 100;
        item.error = undefined;
        uploadedUrls.push(url);

        const checkpointPct = Math.round(((i + 1) / Math.max(1, totalImages)) * 92);
        await updateDraftStateAndStorage({
          ...current,
          images: workingImages.map((w) => ({ ...w })),
          syncStatus: 'uploading',
          currentImageIndex: i,
          progress: checkpointPct,
          updatedAt: new Date().toISOString(),
        });
      } catch (err: any) {
        const errMsg = err?.message || `Failed to upload photo ${i + 1}.`;
        item.status = 'failed';
        item.error = errMsg;

        if (!navigator.onLine) {
          await updateDraftStateAndStorage({
            ...current,
            images: workingImages.map((w) => ({ ...w })),
            syncStatus: 'offline',
            errorReason: undefined,
            updatedAt: new Date().toISOString(),
          });
          return { ok: false, wentOffline: true, error: errMsg };
        }

        await updateDraftStateAndStorage({
          ...current,
          images: workingImages.map((w) => ({ ...w })),
          syncStatus: 'uploading',
          currentImageIndex: i,
          errorReason: errMsg,
          updatedAt: new Date().toISOString(),
        });
        return { ok: false, error: errMsg };
      }
    }

    try {
      setTimedSyncBanner({
        type: 'uploading',
        title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
        detail: `Uploading ${batchIdx + 1}/${batchTotal}: Saving "${current.productData.name}" to store...`,
        progress: 96,
      });

      await saveProduct(
        {
          ...current.productData,
          image: uploadedUrls[0] || '',
          images: uploadedUrls,
        },
        current.isNew
      );

      await deleteProductDraft(current.id);
      const remaining = draftsRef.current.filter((d) => d.id !== current.id);
      draftsRef.current = remaining;
      setDrafts(remaining);

      const nowIso = new Date().toISOString();
      const publishedLog: SyncLogEntry = {
        id: current.id,
        entityType: 'product',
        productId: current.id,
        productName: current.productData.name,
        thumbnail: uploadedUrls[0] || undefined,
        imageCount: uploadedUrls.length,
        status: 'published',
        progress: 100,
        attempts: current.retryCount + 1,
        createdAt: current.createdAt,
        updatedAt: nowIso,
        syncedAt: nowIso,
      };
      setSyncHistory((prev) => [publishedLog, ...prev.filter((e) => e.id !== publishedLog.id)]);
      await upsertSyncHistory(publishedLog);

      return { ok: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to save product to Firestore.';
      if (!navigator.onLine) {
        await updateDraftStateAndStorage({
          ...current,
          images: workingImages,
          syncStatus: 'offline',
          errorReason: undefined,
          updatedAt: new Date().toISOString(),
        });
        return { ok: false, wentOffline: true, error: errMsg };
      }
      return { ok: false, error: errMsg };
    }
  };

  const syncSingleBrandDraftOnce = async (
    draftId: string,
    batchIdx: number,
    batchTotal: number
  ): Promise<{ ok: boolean; error?: string; wentOffline?: boolean }> => {
    const current = brandDraftsRef.current.find((d) => d.id === draftId);
    if (!current) return { ok: true };

    if (!navigator.onLine) {
      await updateBrandDraftStateAndStorage({
        ...current,
        syncStatus: 'offline',
        errorReason: undefined,
        updatedAt: new Date().toISOString(),
      });
      return { ok: false, wentOffline: true, error: 'No internet connection.' };
    }

    let workingLogo = current.logoItem ? { ...current.logoItem } : undefined;
    let finalLogoUrl = workingLogo?.remoteUrl || current.brandData.logo || '';

    if (workingLogo && !workingLogo.remoteUrl) {
      if (!workingLogo.blob) {
        const msg = `Missing compressed logo data for "${workingLogo.name}".`;
        workingLogo.status = 'failed';
        workingLogo.error = msg;
        return { ok: false, error: msg };
      }

      workingLogo.status = 'uploading';
      workingLogo.progress = Math.max(1, workingLogo.progress || 0);
      workingLogo.error = undefined;

      const snapshot: BrandDraft = {
        ...current,
        logoItem: { ...workingLogo },
        syncStatus: 'uploading',
        progress: workingLogo.progress,
        updatedAt: new Date().toISOString(),
      };
      brandDraftsRef.current = [snapshot, ...brandDraftsRef.current.filter((d) => d.id !== draftId)];
      setBrandDrafts(brandDraftsRef.current);

      setTimedSyncBanner({
        type: 'uploading',
        title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
        detail: `Uploading ${batchIdx + 1}/${batchTotal}: Brand "${current.brandData.name}" Logo (${workingLogo.progress}%)`,
        progress: workingLogo.progress,
      });

      let lastUiEmit = 0;
      try {
        const url = await uploadBrandLogo(
          workingLogo.blob,
          current.id,
          workingLogo.name,
          (pct) => {
            if (!workingLogo) return;
            workingLogo.progress = pct;
            const nowMs = Date.now();
            if (pct === 100 || nowMs - lastUiEmit >= 120) {
              lastUiEmit = nowMs;
              const overallPct = Math.min(92, Math.round(pct * 0.9));
              const liveDraft: BrandDraft = {
                ...current,
                logoItem: { ...workingLogo },
                syncStatus: 'uploading',
                progress: overallPct,
                updatedAt: new Date().toISOString(),
              };
              brandDraftsRef.current = [
                liveDraft,
                ...brandDraftsRef.current.filter((d) => d.id !== draftId),
              ];
              setBrandDrafts(brandDraftsRef.current);
              setTimedSyncBanner({
                type: 'uploading',
                title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
                detail: `Uploading ${batchIdx + 1}/${batchTotal}: Brand "${current.brandData.name}" Logo (${pct}%)`,
                progress: overallPct,
              });
            }
          }
        );

        workingLogo.remoteUrl = url;
        workingLogo.status = 'uploaded';
        workingLogo.progress = 100;
        workingLogo.error = undefined;
        finalLogoUrl = url;

        await updateBrandDraftStateAndStorage({
          ...current,
          logoItem: { ...workingLogo },
          syncStatus: 'uploading',
          progress: 92,
          updatedAt: new Date().toISOString(),
        });
      } catch (err: any) {
        const errMsg = err?.message || 'Failed to upload brand logo.';
        workingLogo.status = 'failed';
        workingLogo.error = errMsg;

        if (!navigator.onLine) {
          await updateBrandDraftStateAndStorage({
            ...current,
            logoItem: { ...workingLogo },
            syncStatus: 'offline',
            errorReason: undefined,
            updatedAt: new Date().toISOString(),
          });
          return { ok: false, wentOffline: true, error: errMsg };
        }

        await updateBrandDraftStateAndStorage({
          ...current,
          logoItem: { ...workingLogo },
          syncStatus: 'uploading',
          errorReason: errMsg,
          updatedAt: new Date().toISOString(),
        });
        return { ok: false, error: errMsg };
      }
    }

    try {
      setTimedSyncBanner({
        type: 'uploading',
        title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
        detail: `Uploading ${batchIdx + 1}/${batchTotal}: Saving Brand "${current.brandData.name}"...`,
        progress: 96,
      });

      await saveBrand(
        {
          id: current.id,
          name: current.brandData.name,
          slug: current.brandData.slug,
          description: current.brandData.description,
          logo: finalLogoUrl || undefined,
        },
        current.isNew
      );

      await deleteBrandDraft(current.id);
      const remaining = brandDraftsRef.current.filter((d) => d.id !== current.id);
      brandDraftsRef.current = remaining;
      setBrandDrafts(remaining);

      const nowIso = new Date().toISOString();
      const publishedLog: SyncLogEntry = {
        id: current.id,
        entityType: 'brand',
        productId: current.id,
        productName: current.brandData.name,
        thumbnail: finalLogoUrl || undefined,
        imageCount: finalLogoUrl ? 1 : 0,
        status: 'published',
        progress: 100,
        attempts: current.retryCount + 1,
        createdAt: current.createdAt,
        updatedAt: nowIso,
        syncedAt: nowIso,
      };
      setSyncHistory((prev) => [publishedLog, ...prev.filter((e) => e.id !== publishedLog.id)]);
      await upsertSyncHistory(publishedLog);

      return { ok: true };
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to save brand to Firestore.';
      if (!navigator.onLine) {
        await updateBrandDraftStateAndStorage({
          ...current,
          logoItem: workingLogo,
          syncStatus: 'offline',
          errorReason: undefined,
          updatedAt: new Date().toISOString(),
        });
        return { ok: false, wentOffline: true, error: errMsg };
      }
      return { ok: false, error: errMsg };
    }
  };

  const runSyncQueue = async () => {
    if (isSyncingRef.current) return;
    if (!navigator.onLine) {
      const offlineProducts = draftsRef.current.filter((d) => d.syncStatus === 'offline').length;
      const offlineBrands = brandDraftsRef.current.filter((d) => d.syncStatus === 'offline').length;
      const offlineTotal = offlineProducts + offlineBrands;
      if (offlineTotal > 0) {
        setTimedSyncBanner({
          type: 'offline',
          title: `${offlineTotal} ${offlineTotal === 1 ? 'draft' : 'drafts'} saved offline`,
          detail: 'Waiting for internet connection to upload automatically.',
        });
      }
      return;
    }

    isSyncingRef.current = true;
    setIsSyncingQueue(true);

    let publishedCount = 0;
    let failedCount = 0;
    let wentOffline = false;
    let processedCount = 0;

    try {
      while (pendingQueueIdsRef.current.length > 0 || pendingBrandQueueIdsRef.current.length > 0) {
        const batchTotal =
          processedCount + pendingQueueIdsRef.current.length + pendingBrandQueueIdsRef.current.length;

        const isBrandNext = pendingBrandQueueIdsRef.current.length > 0 && pendingQueueIdsRef.current.length === 0;
        const draftId = isBrandNext
          ? pendingBrandQueueIdsRef.current.shift()!
          : pendingQueueIdsRef.current.shift()!;

        const targetItem = isBrandNext
          ? brandDraftsRef.current.find((d) => d.id === draftId)
          : draftsRef.current.find((d) => d.id === draftId);
        if (!targetItem) continue;

        processedCount += 1;
        const maxAutoRetries = 3;
        let succeeded = false;
        let lastError = '';

        for (let attempt = 0; attempt <= maxAutoRetries; attempt++) {
          if (attempt > 0) {
            if (isBrandNext) {
              const latest = brandDraftsRef.current.find((d) => d.id === draftId);
              if (!latest) break;
              await updateBrandDraftStateAndStorage({
                ...latest,
                syncStatus: 'uploading',
                retryCount: attempt,
                errorReason: `Auto-retrying (${attempt}/${maxAutoRetries}): ${lastError}`,
                updatedAt: new Date().toISOString(),
              });
              setTimedSyncBanner({
                type: 'uploading',
                title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
                detail: `Brand "${latest.brandData.name}" — Auto-retrying (${attempt}/${maxAutoRetries})...`,
                progress: latest.progress,
              });
            } else {
              const latest = draftsRef.current.find((d) => d.id === draftId);
              if (!latest) break;
              await updateDraftStateAndStorage({
                ...latest,
                syncStatus: 'uploading',
                retryCount: attempt,
                errorReason: `Auto-retrying (${attempt}/${maxAutoRetries}): ${lastError}`,
                updatedAt: new Date().toISOString(),
              });
              setTimedSyncBanner({
                type: 'uploading',
                title: `Uploading ${batchTotal} item${batchTotal === 1 ? '' : 's'}...`,
                detail: `${latest.productData.name} — Auto-retrying (${attempt}/${maxAutoRetries})...`,
                progress: latest.progress,
              });
            }
            const backoffMs = attempt === 1 ? 1500 : attempt === 2 ? 2500 : 4000;
            await new Promise((res) => setTimeout(res, backoffMs));
          }

          const res = isBrandNext
            ? await syncSingleBrandDraftOnce(draftId, processedCount - 1, batchTotal)
            : await syncSingleDraftOnce(draftId, processedCount - 1, batchTotal);

          if (res.ok) {
            succeeded = true;
            publishedCount += 1;
            break;
          }
          if (res.wentOffline) {
            wentOffline = true;
            break;
          }
          lastError = res.error || 'Upload failed.';
        }

        if (wentOffline) {
          pendingQueueIdsRef.current = [];
          pendingBrandQueueIdsRef.current = [];
          break;
        }

        if (!succeeded) {
          failedCount += 1;
          if (isBrandNext) {
            const latest = brandDraftsRef.current.find((d) => d.id === draftId);
            if (latest) {
              await updateBrandDraftStateAndStorage({
                ...latest,
                syncStatus: 'failed',
                retryCount: maxAutoRetries,
                errorReason: lastError || 'Upload failed after 3 automatic retries.',
                updatedAt: new Date().toISOString(),
              });
            }
          } else {
            const latest = draftsRef.current.find((d) => d.id === draftId);
            if (latest) {
              await updateDraftStateAndStorage({
                ...latest,
                syncStatus: 'failed',
                retryCount: maxAutoRetries,
                errorReason: lastError || 'Upload failed after 3 automatic retries.',
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncingQueue(false);
    }

    if (wentOffline) {
      setTimedSyncBanner({
        type: 'offline',
        title: 'Internet disconnected — Drafts saved offline',
        detail: 'Pending products and brands will auto-upload as soon as internet returns.',
      });
    } else if (failedCount > 0) {
      setTimedSyncBanner({
        type: 'error',
        title: 'Upload Failed - Tap to Retry',
        detail:
          publishedCount > 0
            ? `${publishedCount} published, ${failedCount} failed after 3 auto-retries.`
            : `${failedCount} item${failedCount === 1 ? '' : 's'} failed after 3 auto-retries. Drafts are safely kept.`,
      });
    } else if (publishedCount > 0) {
      setTimedSyncBanner(
        {
          type: 'success',
          title: `${publishedCount} ${publishedCount === 1 ? 'Item' : 'Items'} Published Successfully`,
          detail: 'All uploaded items are now live on Aeri Store.',
        },
        6000
      );
    }
  };

  const enqueueDraftsForSync = (draftIds: string[]) => {
    const cleanIds = draftIds.filter(Boolean);
    if (cleanIds.length === 0) return;
    for (const id of cleanIds) {
      if (!pendingQueueIdsRef.current.includes(id)) {
        pendingQueueIdsRef.current.push(id);
      }
    }
    void runSyncQueue();
  };

  const enqueueBrandDraftsForSync = (draftIds: string[]) => {
    const cleanIds = draftIds.filter(Boolean);
    if (cleanIds.length === 0) return;
    for (const id of cleanIds) {
      if (!pendingBrandQueueIdsRef.current.includes(id)) {
        pendingBrandQueueIdsRef.current.push(id);
      }
    }
    void runSyncQueue();
  };

  const handleRetryDraft = async (draftId: string) => {
    const draft = draftsRef.current.find((d) => d.id === draftId);
    if (!draft) return;
    if (!navigator.onLine) {
      showError('Still offline. Connect to internet and tap Retry again.');
      return;
    }
    const resetDraft: ProductDraft = {
      ...draft,
      syncStatus: 'uploading',
      retryCount: 0,
      errorReason: undefined,
      images: draft.images.map((img) =>
        img.remoteUrl
          ? { ...img, status: 'uploaded', progress: 100, error: undefined }
          : { ...img, status: 'pending', progress: 0, error: undefined }
      ),
      updatedAt: new Date().toISOString(),
    };
    await updateDraftStateAndStorage(resetDraft);
    enqueueDraftsForSync([draftId]);
  };

  const handleRetryBrandDraft = async (draftId: string) => {
    const draft = brandDraftsRef.current.find((d) => d.id === draftId);
    if (!draft) return;
    if (!navigator.onLine) {
      showError('Still offline. Connect to internet and tap Retry again.');
      return;
    }
    const resetDraft: BrandDraft = {
      ...draft,
      syncStatus: 'uploading',
      retryCount: 0,
      errorReason: undefined,
      logoItem: draft.logoItem
        ? draft.logoItem.remoteUrl
          ? { ...draft.logoItem, status: 'uploaded', progress: 100, error: undefined }
          : { ...draft.logoItem, status: 'pending', progress: 0, error: undefined }
        : undefined,
      updatedAt: new Date().toISOString(),
    };
    await updateBrandDraftStateAndStorage(resetDraft);
    enqueueBrandDraftsForSync([draftId]);
  };

  const handleRetryAllFailed = async () => {
    const failedProducts = draftsRef.current.filter((d) => d.syncStatus === 'failed');
    const failedBrands = brandDraftsRef.current.filter((d) => d.syncStatus === 'failed');
    if (failedProducts.length === 0 && failedBrands.length === 0) return;
    if (!navigator.onLine) {
      showError('No internet connection. Connect to internet to retry.');
      return;
    }
    for (const d of failedProducts) {
      await updateDraftStateAndStorage({
        ...d,
        syncStatus: 'uploading',
        retryCount: 0,
        errorReason: undefined,
        images: d.images.map((img) =>
          img.remoteUrl
            ? { ...img, status: 'uploaded', progress: 100, error: undefined }
            : { ...img, status: 'pending', progress: 0, error: undefined }
        ),
        updatedAt: new Date().toISOString(),
      });
    }
    for (const b of failedBrands) {
      await updateBrandDraftStateAndStorage({
        ...b,
        syncStatus: 'uploading',
        retryCount: 0,
        errorReason: undefined,
        logoItem: b.logoItem
          ? b.logoItem.remoteUrl
            ? { ...b.logoItem, status: 'uploaded', progress: 100, error: undefined }
            : { ...b.logoItem, status: 'pending', progress: 0, error: undefined }
          : undefined,
        updatedAt: new Date().toISOString(),
      });
    }
    enqueueDraftsForSync(failedProducts.map((d) => d.id));
    enqueueBrandDraftsForSync(failedBrands.map((b) => b.id));
  };

  const handleClearFailedQueue = async () => {
    try {
      const { removedProductIds, removedBrandIds } = await clearFailedDraftsAndHistory();
      const removedProdSet = new Set(removedProductIds);
      const removedBrandSet = new Set(removedBrandIds);

      const nextDrafts = draftsRef.current.filter(
        (d) => d.syncStatus !== 'failed' && !removedProdSet.has(d.id)
      );
      const nextBrandDrafts = brandDraftsRef.current.filter(
        (b) => b.syncStatus !== 'failed' && !removedBrandSet.has(b.id)
      );
      draftsRef.current = nextDrafts;
      brandDraftsRef.current = nextBrandDrafts;
      setDrafts(nextDrafts);
      setBrandDrafts(nextBrandDrafts);
      setSyncHistory((prev) =>
        prev.filter(
          (e) =>
            e.status !== 'failed' && !removedProdSet.has(e.id) && !removedBrandSet.has(e.id)
        )
      );
      setSyncBanner((prev) => (prev?.type === 'error' ? null : prev));
      showToast('Failed upload queue cleared. You can add products fresh now.');
    } catch (err: any) {
      showError(err?.message || 'Failed to clear failed queue.');
    }
  };

  const handleSyncPendingNow = () => {
    if (!navigator.onLine) {
      showError('Currently offline. Connect to internet to sync pending drafts.');
      return;
    }
    const pendingProdIds = draftsRef.current
      .filter((d) => d.syncStatus === 'offline' || d.syncStatus === 'uploading')
      .map((d) => d.id);
    const pendingBrandIds = brandDraftsRef.current
      .filter((d) => d.syncStatus === 'offline' || d.syncStatus === 'uploading')
      .map((d) => d.id);
    if (pendingProdIds.length > 0) enqueueDraftsForSync(pendingProdIds);
    if (pendingBrandIds.length > 0) enqueueBrandDraftsForSync(pendingBrandIds);
  };

  // Load drafts & sync history from IndexedDB once authorized and wire online/offline auto-sync
  useEffect(() => {
    if (!fbUser || !isAuthorizedAdmin) return;

    let cancelled = false;
    const initOfflineSync = async () => {
      // One-time cleanup of legacy stuck failed drafts (e.g. pre-fix VGR Shaver upload)
      const STUCK_CLEANUP_KEY = 'aeri_cleared_stuck_failed_v1';
      try {
        if (typeof localStorage !== 'undefined' && !localStorage.getItem(STUCK_CLEANUP_KEY)) {
          await clearFailedDraftsAndHistory();
          localStorage.setItem(STUCK_CLEANUP_KEY, '1');
        }
      } catch {
        // Ignore cleanup errors
      }

      const [loadedDrafts, loadedBrandDrafts, loadedHistory] = await Promise.all([
        getAllProductDrafts(),
        getAllBrandDrafts(),
        getAllSyncHistory(),
      ]);
      if (cancelled) return;

      const normalizedDrafts = loadedDrafts.map((d) =>
        d.syncStatus === 'uploading'
          ? { ...d, syncStatus: 'offline' as const }
          : d
      );
      const normalizedBrandDrafts = loadedBrandDrafts.map((d) =>
        d.syncStatus === 'uploading'
          ? { ...d, syncStatus: 'offline' as const }
          : d
      );

      draftsRef.current = normalizedDrafts;
      brandDraftsRef.current = normalizedBrandDrafts;
      setDrafts(normalizedDrafts);
      setBrandDrafts(normalizedBrandDrafts);
      setSyncHistory(loadedHistory);

      const waitingProdIds = normalizedDrafts
        .filter((d) => d.syncStatus === 'offline')
        .map((d) => d.id);
      const waitingBrandIds = normalizedBrandDrafts
        .filter((d) => d.syncStatus === 'offline')
        .map((d) => d.id);

      const totalWaiting = waitingProdIds.length + waitingBrandIds.length;
      if (totalWaiting > 0) {
        if (navigator.onLine) {
          if (waitingProdIds.length > 0) enqueueDraftsForSync(waitingProdIds);
          if (waitingBrandIds.length > 0) enqueueBrandDraftsForSync(waitingBrandIds);
        } else {
          setTimedSyncBanner({
            type: 'offline',
            title: `${totalWaiting} ${totalWaiting === 1 ? 'draft' : 'drafts'} saved offline`,
            detail: 'Waiting for internet connection to auto-upload.',
          });
        }
      }
    };

    void initOfflineSync();

    const onOnline = () => {
      setIsOnline(true);
      isOnlineRef.current = true;
      const pendingProdIds = draftsRef.current
        .filter((d) => d.syncStatus === 'offline' || d.syncStatus === 'uploading')
        .map((d) => d.id);
      const pendingBrandIds = brandDraftsRef.current
        .filter((d) => d.syncStatus === 'offline' || d.syncStatus === 'uploading')
        .map((d) => d.id);
      if (pendingProdIds.length > 0 || pendingBrandIds.length > 0) {
        if (pendingProdIds.length > 0) enqueueDraftsForSync(pendingProdIds);
        if (pendingBrandIds.length > 0) enqueueBrandDraftsForSync(pendingBrandIds);
      } else if (
        draftsRef.current.some((d) => d.syncStatus === 'failed') ||
        brandDraftsRef.current.some((d) => d.syncStatus === 'failed')
      ) {
        setTimedSyncBanner({
          type: 'error',
          title: 'Upload Failed - Tap to Retry',
          detail: 'Internet is back. Tap Retry on failed items in Sync Status.',
        });
      } else {
        setTimedSyncBanner(null);
      }
    };

    const onOffline = () => {
      setIsOnline(false);
      isOnlineRef.current = false;
      const waitingCount =
        draftsRef.current.filter((d) => d.syncStatus === 'offline').length +
        brandDraftsRef.current.filter((d) => d.syncStatus === 'offline').length;
      setTimedSyncBanner({
        type: 'offline',
        title: 'Offline Mode Active',
        detail:
          waitingCount > 0
            ? `${waitingCount} draft(s) saved offline — will auto-upload when internet returns.`
            : 'You can still add products, brands, and logos offline; they will upload automatically when internet returns.',
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [fbUser, isAuthorizedAdmin]);

  // Keep settings form synced with Firestore
  useEffect(() => {
    setSetStoreName((firestoreSettings.storeName || 'Aeri Store').replace(/Aeri\.Store/gi, 'Aeri Store'));
    setSetStoreTagline(firestoreSettings.storeTagline || DEFAULT_STORE_SETTINGS.storeTagline);
    setSetWhatsapp(firestoreSettings.supportPhone || '03193976872');
    setSetSupportEmail(firestoreSettings.supportEmail || DEFAULT_STORE_SETTINGS.supportEmail);
    setSetBusinessAddress(firestoreSettings.businessAddress || DEFAULT_STORE_SETTINGS.businessAddress);
    setSetDeliveryCharges(String(firestoreSettings.shipping.baseShippingFee ?? 150));
    setSetFreeShippingAmount(String(firestoreSettings.shipping.freeShippingThreshold ?? 5000));
    setSetEstimatedDeliveryTime(
      firestoreSettings.shipping.estimatedDeliveryTime ||
        DEFAULT_STORE_SETTINGS.shipping.estimatedDeliveryTime
    );
    setSetDispatchOriginCity(
      firestoreSettings.shipping.dispatchOriginCity ||
        DEFAULT_STORE_SETTINGS.shipping.dispatchOriginCity
    );
    setSetCourierPartners(
      firestoreSettings.shipping.courierPartners ||
        DEFAULT_STORE_SETTINGS.shipping.courierPartners
    );
    setSetDeliveryNotes(
      firestoreSettings.shipping.deliveryNotes || DEFAULT_STORE_SETTINGS.shipping.deliveryNotes
    );
    setSetLogo(firestoreSettings.logo || '');
    setPayCodEnabled(firestoreSettings.payments?.cod?.enabled !== false);
    setPayCodNotes(
      firestoreSettings.payments?.cod?.handlingNotes ||
        DEFAULT_STORE_SETTINGS.payments.cod.handlingNotes
    );
    setPayEpEnabled(Boolean(firestoreSettings.payments?.easypaisa?.enabled));
    setPayEpNumber(firestoreSettings.payments?.easypaisa?.accountNumber || '');
    setPayEpTitle(firestoreSettings.payments?.easypaisa?.accountTitle || '');
    setPayEpInstructions(
      firestoreSettings.payments?.easypaisa?.instructions ||
        DEFAULT_STORE_SETTINGS.payments.easypaisa.instructions
    );
    setPayJcEnabled(Boolean(firestoreSettings.payments?.jazzcash?.enabled));
    setPayJcNumber(firestoreSettings.payments?.jazzcash?.accountNumber || '');
    setPayJcTitle(firestoreSettings.payments?.jazzcash?.accountTitle || '');
    setPayJcInstructions(
      firestoreSettings.payments?.jazzcash?.instructions ||
        DEFAULT_STORE_SETTINGS.payments.jazzcash.instructions
    );
    setPayBankEnabled(Boolean(firestoreSettings.payments?.bankTransfer?.enabled));
    setPayBankName(firestoreSettings.payments?.bankTransfer?.bankName || '');
    setPayBankTitle(firestoreSettings.payments?.bankTransfer?.accountTitle || '');
    setPayBankNumber(firestoreSettings.payments?.bankTransfer?.accountNumber || '');
    setPayBankIban(firestoreSettings.payments?.bankTransfer?.iban || '');
    setPayBankInstructions(
      firestoreSettings.payments?.bankTransfer?.instructions ||
        DEFAULT_STORE_SETTINGS.payments.bankTransfer.instructions
    );
    setPromoCodes(Array.isArray(firestoreSettings.promoCodes) ? firestoreSettings.promoCodes : []);
    setSetAnnouncementEnabled(Boolean(firestoreSettings.announcementEnabled));
    setSetAnnouncementText(firestoreSettings.announcementText || '');
  }, [firestoreSettings]);

  // Derived Dashboard & Catalog Metrics
  const totalSales = useMemo(
    () =>
      orders
        .filter((o) => o.orderStatus !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.total || 0), 0),
    [orders]
  );

  const profitSummary = useMemo(() => {
    let trackedRevenue = 0;
    let trackedCost = 0;
    let trackedUnits = 0;
    for (const order of orders) {
      if (order.orderStatus === 'cancelled') continue;
      for (const item of order.items) {
        const unitCost = productCosts[item.productId];
        if (unitCost !== undefined && Number.isFinite(unitCost) && unitCost >= 0) {
          const qty = Math.max(0, Number(item.quantity || 0));
          trackedRevenue += Number(item.price || 0) * qty;
          trackedCost += unitCost * qty;
          trackedUnits += qty;
        }
      }
    }
    const profit = trackedRevenue - trackedCost;
    const marginPct = trackedRevenue > 0 ? Math.round((profit / trackedRevenue) * 100) : 0;
    return {
      profit,
      marginPct,
      hasData: trackedUnits > 0,
      hasAnyCostPrice: Object.keys(productCosts).length > 0,
    };
  }, [orders, productCosts]);

  const filteredDashboardOrders = useMemo(() => {
    if (dashboardPeriod === 'all') return orders;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return orders.filter((o) => {
      const ts = new Date(o.createdAt).getTime();
      if (Number.isNaN(ts)) return false;
      if (dashboardPeriod === 'today') return ts >= startOfToday;
      if (dashboardPeriod === '7d') return ts >= sevenDaysAgo;
      return ts >= startOfMonth;
    });
  }, [orders, dashboardPeriod]);

  const periodValidOrders = useMemo(
    () => filteredDashboardOrders.filter((o) => o.orderStatus !== 'cancelled'),
    [filteredDashboardOrders]
  );

  const periodTotalSales = useMemo(
    () => periodValidOrders.reduce((sum, o) => sum + Number(o.total || 0), 0),
    [periodValidOrders]
  );

  const periodAvgOrderValue = useMemo(
    () => (periodValidOrders.length > 0 ? Math.round(periodTotalSales / periodValidOrders.length) : 0),
    [periodTotalSales, periodValidOrders]
  );

  const dashboardSalesChartData = useMemo(() => {
    const byDay = new Map<string, { dayKey: string; label: string; revenue: number; ordersCount: number }>();
    for (const o of periodValidOrders) {
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const dayKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-PK', { month: 'short', day: 'numeric' });
      const prev = byDay.get(dayKey) || { dayKey, label, revenue: 0, ordersCount: 0 };
      prev.revenue += Number(o.total || 0);
      prev.ordersCount += 1;
      byDay.set(dayKey, prev);
    }
    return Array.from(byDay.values())
      .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
      .slice(-14);
  }, [periodValidOrders]);

  const topSellingProducts = useMemo(() => {
    const map = new Map<
      string,
      { productId: string; productName: string; qty: number; revenue: number }
    >();
    for (const o of periodValidOrders) {
      for (const item of o.items || []) {
        const key = item.productId || item.productName;
        const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
        const revenue = Math.max(0, Number(item.price || 0)) * qty;
        const prev = map.get(key) || {
          productId: item.productId,
          productName: item.productName,
          qty: 0,
          revenue: 0,
        };
        prev.qty += qty;
        prev.revenue += revenue;
        map.set(key, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => (b.qty !== a.qty ? b.qty - a.qty : b.revenue - a.revenue))
      .slice(0, 5);
  }, [periodValidOrders]);

  const paymentMethodBreakdown = useMemo(() => {
    const summary: Record<
      'cod' | 'easypaisa' | 'jazzcash' | 'bank_transfer',
      { label: string; count: number; total: number }
    > = {
      cod: { label: 'Cash on Delivery', count: 0, total: 0 },
      easypaisa: { label: 'EasyPaisa', count: 0, total: 0 },
      jazzcash: { label: 'JazzCash', count: 0, total: 0 },
      bank_transfer: { label: 'Bank Transfer', count: 0, total: 0 },
    };
    for (const o of periodValidOrders) {
      const key = o.paymentMethod in summary ? o.paymentMethod : 'cod';
      summary[key].count += 1;
      summary[key].total += Number(o.total || 0);
    }
    return Object.entries(summary).map(([id, data]) => ({ id, ...data }));
  }, [periodValidOrders]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return firestoreReviews.filter((r) => {
      const starMatch =
        reviewStarFilter === 'all' ||
        Math.min(5, Math.max(1, Math.round(Number(r.rating || 5)))) === reviewStarFilter;
      const pName =
        firestoreProducts.find((p) => p.id === r.productId)?.name.toLowerCase() || '';
      const qMatch =
        !q ||
        r.reviewerName.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        pName.includes(q);
      return starMatch && qMatch;
    });
  }, [firestoreReviews, firestoreProducts, reviewStarFilter, reviewSearch]);

  const avgStoreRating = useMemo(() => {
    if (firestoreReviews.length === 0) return 0;
    const total = firestoreReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0);
    return total / firestoreReviews.length;
  }, [firestoreReviews]);

  const filteredSubscribers = useMemo(() => {
    const q = subscriberSearch.trim().toLowerCase();
    return newsletterSubscribers.filter((s) => !q || s.email.toLowerCase().includes(q));
  }, [newsletterSubscribers, subscriberSearch]);

  const unansweredQuestionsCount = useMemo(
    () => firestoreQuestions.filter((q) => !q.answer?.trim()).length,
    [firestoreQuestions]
  );

  const orderStatusSummary = useMemo(() => {
    const initial = {
      pending: { count: 0, total: 0 },
      confirmed: { count: 0, total: 0 },
      shipped: { count: 0, total: 0 },
      delivered: { count: 0, total: 0 },
      cancelled: { count: 0, total: 0 },
    };
    for (const order of orders) {
      const amount = Number(order.total || 0);
      if (order.orderStatus === 'pending') {
        initial.pending.count += 1;
        initial.pending.total += amount;
      } else if (order.orderStatus === 'confirmed') {
        initial.confirmed.count += 1;
        initial.confirmed.total += amount;
      } else if (order.orderStatus === 'shipped') {
        initial.shipped.count += 1;
        initial.shipped.total += amount;
      } else if (order.orderStatus === 'delivered') {
        initial.delivered.count += 1;
        initial.delivered.total += amount;
      } else if (order.orderStatus === 'cancelled') {
        initial.cancelled.count += 1;
        initial.cancelled.total += amount;
      }
    }
    return initial;
  }, [orders]);

  const LOW_STOCK_THRESHOLD = 4;

  const lowStockProducts = useMemo(
    () =>
      firestoreProducts
        .filter((p) => p.stock <= LOW_STOCK_THRESHOLD)
        .sort((a, b) => a.stock - b.stock),
    [firestoreProducts]
  );

  const sampleProductsInDb = useMemo(
    () => firestoreProducts.filter((p) => isSampleProduct(p)),
    [firestoreProducts]
  );

  const availableBrands = useMemo(
    () =>
      getMergedBrands(
        firestoreSettings.customBrands || [],
        firestoreProducts,
        firestoreBrands,
        firestoreSettings.hiddenBrands || []
      ),
    [
      firestoreSettings.customBrands,
      firestoreSettings.hiddenBrands,
      firestoreProducts,
      firestoreBrands,
    ]
  );

  interface CatalogCardItem {
    id: string;
    name: string;
    price: number;
    stock: number;
    category: string;
    brand?: string;
    sku?: string;
    size?: string;
    variants?: string[];
    imageSrc?: string;
    imageBlob?: Blob;
    photoCount: number;
    syncStatus: ProductSyncStatus;
    syncProgress: number;
    currentImageIndex: number;
    errorReason?: string;
    draft?: ProductDraft;
    product?: Product;
  }

  const filteredCatalogItems = useMemo<CatalogCardItem[]>(() => {
    const q = productSearch.trim().toLowerCase();
    const draftMap = new Map<string, ProductDraft>();
    for (const d of drafts) {
      draftMap.set(d.id, d);
    }

    const items: CatalogCardItem[] = [];

    // 1. Add active drafts that are new or overlaying Firestore products
    for (const d of drafts) {
      const firstImg = d.images[0];
      const existingProd = firestoreProducts.find((p) => p.id === d.id);
      items.push({
        id: d.id,
        name: d.productData.name,
        price: d.productData.price,
        stock: d.productData.stock,
        category: d.productData.category,
        brand: d.productData.brand,
        sku: d.productData.sku,
        size: d.productData.size,
        variants: d.productData.variants,
        imageSrc: firstImg?.remoteUrl || firstImg?.thumbnailDataUrl,
        imageBlob: firstImg?.blob,
        photoCount: d.images.length,
        syncStatus: d.syncStatus,
        syncProgress: d.progress,
        currentImageIndex: d.currentImageIndex,
        errorReason: d.errorReason,
        draft: d,
        product: existingProd,
      });
    }

    // 2. Add Firestore published products not currently overlaid by an active draft
    for (const p of firestoreProducts) {
      if (draftMap.has(p.id)) continue;
      items.push({
        id: p.id,
        name: p.name,
        price: p.price,
        stock: p.stock,
        category: p.category,
        brand: p.brand,
        sku: p.sku,
        size: p.size,
        variants: p.variants,
        imageSrc: p.images?.[0] || p.image,
        photoCount: p.images?.length || (p.image ? 1 : 0),
        syncStatus: 'published',
        syncProgress: 100,
        currentImageIndex: 0,
        product: p,
      });
    }

    return items.filter((item) => {
      const catMatch =
        productCategoryFilter === 'all' ||
        item.category.toLowerCase() === productCategoryFilter.toLowerCase();
      const brandMatch =
        productBrandFilter === 'all' ||
        (item.brand || '').trim().toLowerCase() === productBrandFilter.toLowerCase();
      const qMatch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.brand || '').toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.size || '').toLowerCase().includes(q) ||
        (item.variants || []).some((v) => v.toLowerCase().includes(q));
      const lowStockMatch = !productLowStockOnly || item.stock < 5;
      return catMatch && brandMatch && qMatch && lowStockMatch;
    });
  }, [
    drafts,
    firestoreProducts,
    productSearch,
    productCategoryFilter,
    productBrandFilter,
    productLowStockOnly,
  ]);

  const selectableProductIds = useMemo(
    () => filteredCatalogItems.filter((item) => Boolean(item.product && !item.draft)).map((item) => item.id),
    [filteredCatalogItems]
  );

  useEffect(() => {
    const validIds = new Set(firestoreProducts.map((p) => p.id));
    setSelectedProductIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [firestoreProducts]);

  const pendingSyncCount = useMemo(
    () =>
      drafts.filter((d) => d.syncStatus !== 'published').length +
      brandDrafts.filter((d) => d.syncStatus !== 'published').length,
    [drafts, brandDrafts]
  );
  const hasFailedDrafts = useMemo(
    () =>
      drafts.some((d) => d.syncStatus === 'failed') ||
      brandDrafts.some((d) => d.syncStatus === 'failed'),
    [drafts, brandDrafts]
  );
  const hasUploadingDrafts = useMemo(
    () =>
      drafts.some((d) => d.syncStatus === 'uploading') ||
      brandDrafts.some((d) => d.syncStatus === 'uploading'),
    [drafts, brandDrafts]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const statusMatch = orderStatusFilter === 'all' || o.orderStatus === orderStatusFilter;
      const qMatch =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        (o.shippingAddress?.city || '').toLowerCase().includes(q);
      return statusMatch && qMatch;
    });
  }, [orders, orderStatusFilter, orderSearch]);

  // Auth Handlers
  const handleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setNeedsConsoleEnable(false);

    const email = emailInput.trim();
    if (!email) {
      setAuthError('Please enter your owner email address.');
      return;
    }
    if (passwordInput.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, passwordInput);
      void fetch('/api/admin/owner-auth-claimed', { method: 'POST' }).catch(() => {});
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user).catch(() => {});
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch (err: any) {
      if (err?.code === 'auth/email-already-in-use') {
        setAuthMode('login');
      }
      const parsed = getAuthErrorMessage(err);
      setAuthError(parsed.message);
      setNeedsConsoleEnable(Boolean(parsed.needsConsoleEnable));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setNeedsConsoleEnable(false);

    const email = emailInput.trim();
    if (!email || !passwordInput) {
      setAuthError('Please enter both your email and password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, email, passwordInput);
      void fetch('/api/admin/owner-auth-claimed', { method: 'POST' }).catch(() => {});
      setPasswordInput('');
    } catch (err: any) {
      const parsed = getAuthErrorMessage(err);
      setAuthError(parsed.message);
      setNeedsConsoleEnable(Boolean(parsed.needsConsoleEnable));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      void fetch('/api/admin/owner-auth-claimed', { method: 'POST' }).catch(() => {});
    } catch (err: any) {
      setAuthError(getAuthErrorMessage(err).message);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleVerifyWithGoogleLink = async () => {
    if (!fbUser) return;
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      await linkWithPopup(fbUser, googleProvider);
      await fbUser.reload();
      await evaluateAdminAccess(auth.currentUser);
    } catch (err: any) {
      if (err?.code === 'auth/credential-already-in-use' || err?.code === 'auth/provider-already-linked') {
        try {
          await signInWithPopup(auth, googleProvider);
          await evaluateAdminAccess(auth.currentUser);
          return;
        } catch (innerErr: any) {
          setAuthError(getAuthErrorMessage(innerErr).message);
          return;
        }
      }
      setAuthError(getAuthErrorMessage(err).message);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setAuthNotice(null);
    const email = emailInput.trim();
    if (!email) {
      setAuthError('Enter your email above first, then click Forgot Password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthNotice(`Password reset link sent to ${email}.`);
    } catch (err: any) {
      setAuthError(getAuthErrorMessage(err).message);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setIsAuthorizedAdmin(false);
    setFbUser(null);
  };

  // Product Handlers
  const persistNewCustomBrand = async (rawBrand: string): Promise<string> => {
    const clean = rawBrand.trim().slice(0, 80);
    if (!clean) return '';

    const existingMatch = availableBrands.find(
      (b) => b.name.toLowerCase() === clean.toLowerCase()
    );
    if (existingMatch) {
      return existingMatch.name;
    }

    const slug =
      clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'brand';
    const brandId = `brand_${slug.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now().toString(36)}`;

    await saveBrand(
      {
        id: brandId,
        name: clean,
        slug,
      },
      true
    );

    const updatedCustomBrands = [
      ...(firestoreSettings.customBrands || []),
      clean,
    ].slice(0, 50);

    await saveStoreSettings({
      ...firestoreSettings,
      customBrands: updatedCustomBrands,
    });
    return clean;
  };

  const handleConfirmNewBrand = async () => {
    const trimmed = newBrandName.trim();
    if (!trimmed) {
      showError('Please enter a brand name.');
      return;
    }
    setSavingBrand(true);
    try {
      const savedName = await persistNewCustomBrand(trimmed);
      setProdBrand(savedName);
      setNewBrandName('');
      setIsAddingNewBrand(false);
      showToast(`Brand "${savedName}" added.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to add new brand.');
    } finally {
      setSavingBrand(false);
    }
  };

  const openAddProduct = () => {
    productDraftIdRef.current = `prod_${Date.now()}`;
    setEditingProduct(null);
    setEditingDraft(null);
    setProdName('');
    setProdPrice('');
    setProdOldPrice('');
    setProdCostPrice('');
    setProdStock('10');
    setProdSku('');
    setProdSize('');
    setProdVariantsInput('');
    setProdCategory(firestoreCategories[0]?.name || STARTER_CATEGORIES[0].name);
    setProdBrand(availableBrands[0]?.name || '');
    setProdFeatured(false);
    setProdActive(true);
    setProdSpecsRows([]);
    setIsAddingNewBrand(false);
    setNewBrandName('');
    setProdDraftImages([]);
    setImageUrlInput('');
    setCompressingImages(false);
    setCompressProgressText('');
    setDraggedImageIndex(null);
    setDragOverImageIndex(null);
    setProdDescription('');
    setIsProductModalOpen(true);
  };

  useEffect(() => {
    if (handledShortcutAddRef.current || !fbUser || loadingData) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'add') {
      handledShortcutAddRef.current = true;
      setActiveTab('products');
      openAddProduct();
      params.delete('action');
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`
      );
    }
  }, [fbUser, loadingData]);

  const openEditProduct = (p: Product, focusStock = false) => {
    productDraftIdRef.current = p.id;
    setEditingProduct(p);
    setEditingDraft(null);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdOldPrice(p.originalPrice ? String(p.originalPrice) : '');
    setProdCostPrice(productCosts[p.id] !== undefined ? String(productCosts[p.id]) : '');
    setProdStock(String(p.stock));
    setProdSku(p.sku || '');
    setProdSize(p.size || '');
    setProdVariantsInput(Array.isArray(p.variants) ? p.variants.join(', ') : '');
    setProdCategory(p.category);
    setProdBrand(p.brand || '');
    setProdFeatured(Boolean(p.featured));
    setProdActive(p.active !== false);
    setProdSpecsRows(
      p.specs && typeof p.specs === 'object'
        ? Object.entries(p.specs).map(([key, value]) => ({ key, value: String(value) }))
        : []
    );
    setIsAddingNewBrand(false);
    setNewBrandName('');
    const initialImgs =
      p.images && p.images.length > 0 ? p.images : p.image ? [p.image] : [];
    setProdDraftImages(
      initialImgs.map((url, idx) => ({
        id: `remote_${p.id}_${idx}_${Date.now()}`,
        name: `photo_${idx + 1}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        remoteUrl: url,
        thumbnailDataUrl: url,
        progress: 100,
        status: 'uploaded',
      }))
    );
    setImageUrlInput('');
    setCompressingImages(false);
    setCompressProgressText('');
    setDraggedImageIndex(null);
    setDragOverImageIndex(null);
    setProdDescription(p.description || '');
    setIsProductModalOpen(true);
    if (focusStock) {
      window.setTimeout(() => {
        stockInputRef.current?.focus();
        stockInputRef.current?.select();
      }, 80);
    }
  };

  const duplicateProduct = (p: Product) => {
    productDraftIdRef.current = `prod_${Date.now()}`;
    setEditingProduct(null);
    setEditingDraft(null);
    setProdName(`${p.name} (Copy)`);
    setProdPrice(String(p.price));
    setProdOldPrice(p.originalPrice ? String(p.originalPrice) : '');
    setProdCostPrice(productCosts[p.id] !== undefined ? String(productCosts[p.id]) : '');
    setProdStock(String(p.stock));
    setProdSku('');
    setProdSize(p.size || '');
    setProdVariantsInput(Array.isArray(p.variants) ? p.variants.join(', ') : '');
    setProdCategory(p.category);
    setProdBrand(p.brand || '');
    setProdFeatured(false);
    setProdActive(p.active !== false);
    setProdSpecsRows(
      p.specs && typeof p.specs === 'object'
        ? Object.entries(p.specs).map(([key, value]) => ({ key, value: String(value) }))
        : []
    );
    setIsAddingNewBrand(false);
    setNewBrandName('');
    const initialImgs =
      p.images && p.images.length > 0 ? p.images : p.image ? [p.image] : [];
    setProdDraftImages(
      initialImgs.map((url, idx) => ({
        id: `dup_${Date.now()}_${idx}`,
        name: `photo_${idx + 1}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        remoteUrl: url,
        thumbnailDataUrl: url,
        progress: 100,
        status: 'uploaded',
      }))
    );
    setImageUrlInput('');
    setCompressingImages(false);
    setCompressProgressText('');
    setDraggedImageIndex(null);
    setDragOverImageIndex(null);
    setProdDescription(p.description || '');
    setIsProductModalOpen(true);
  };

  const openEditDraft = (draft: ProductDraft) => {
    productDraftIdRef.current = draft.id;
    setEditingProduct(null);
    setEditingDraft(draft);
    setProdName(draft.productData.name);
    setProdPrice(String(draft.productData.price));
    setProdOldPrice(
      draft.productData.originalPrice ? String(draft.productData.originalPrice) : ''
    );
    setProdCostPrice(
      productCosts[draft.id] !== undefined ? String(productCosts[draft.id]) : ''
    );
    setProdStock(String(draft.productData.stock));
    setProdSku(draft.productData.sku || '');
    setProdSize(draft.productData.size || '');
    setProdVariantsInput(
      Array.isArray(draft.productData.variants) ? draft.productData.variants.join(', ') : ''
    );
    setProdCategory(draft.productData.category);
    setProdBrand(draft.productData.brand || '');
    setProdFeatured(Boolean(draft.productData.featured));
    setProdActive(draft.productData.active !== false);
    setProdSpecsRows(
      draft.productData.specs && typeof draft.productData.specs === 'object'
        ? Object.entries(draft.productData.specs).map(([key, value]) => ({
            key,
            value: String(value),
          }))
        : []
    );
    setIsAddingNewBrand(false);
    setNewBrandName('');
    setProdDraftImages(draft.images.map((img) => ({ ...img })));
    setImageUrlInput('');
    setCompressingImages(false);
    setCompressProgressText('');
    setDraggedImageIndex(null);
    setDragOverImageIndex(null);
    setProdDescription(draft.productData.description || '');
    setIsProductModalOpen(true);
  };

  const handleSelectImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const selectedFiles = Array.from(files);

    setCompressingImages(true);
    setCompressProgressText(`Optimizing 0/${selectedFiles.length}...`);
    const compressedItems: DraftImageItem[] = [];

    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        setCompressProgressText(`Optimizing ${i + 1}/${selectedFiles.length}...`);
        const res = await compressImageToJpg(file, {
          maxWidth: 800,
          maxBytes: 200 * 1024,
        });
        compressedItems.push({
          id: `local_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
          name: res.fileName,
          mimeType: 'image/jpeg',
          sizeBytes: res.sizeBytes,
          originalSizeBytes: res.originalSizeBytes,
          width: res.width,
          height: res.height,
          blob: res.blob,
          thumbnailDataUrl: res.thumbnailDataUrl,
          progress: 0,
          status: 'pending',
        });
      }

      setProdDraftImages((prev) => [...prev, ...compressedItems]);
      const totalSaved = compressedItems.reduce(
        (acc, it) => acc + Math.max(0, (it.originalSizeBytes || 0) - it.sizeBytes),
        0
      );
      showToast(
        `${compressedItems.length} photo${compressedItems.length === 1 ? '' : 's'} optimized to <=800px JPG (${
          totalSaved > 0 ? `saved ${formatBytes(totalSaved)}` : 'ready'
        }).`
      );
    } catch (err: any) {
      showError(err?.message || 'Failed to process selected images.');
    } finally {
      setCompressingImages(false);
      setCompressProgressText('');
      if (imageFileInputRef.current) {
        imageFileInputRef.current.value = '';
      }
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (!isSafeImageInput(trimmed)) {
      showError('Please enter a valid image URL (https://...) or path.');
      return;
    }
    setProdDraftImages((prev) => [
      ...prev,
      {
        id: `url_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: 'external_image.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        remoteUrl: trimmed,
        thumbnailDataUrl: trimmed,
        progress: 100,
        status: 'uploaded',
      },
    ]);
    setImageUrlInput('');
  };

  const handleRemoveProductImage = (indexToRemove: number) => {
    setProdDraftImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const reorderProductImages = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    setProdDraftImages((prev) => {
      if (fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const submitProductForm = async (allowWithoutPhoto: boolean) => {
    if (compressingImages) {
      showError('Please wait a second for photo compression to finish.');
      return;
    }

    const name = prodName.trim();
    const price = Number(prodPrice);
    const oldPrice = prodOldPrice.trim() ? Number(prodOldPrice) : undefined;
    const stock = Math.floor(Number(prodStock));
    const category = prodCategory.trim() || 'General';
    const sku = prodSku.trim() || undefined;
    const size = prodSize.trim() || undefined;
    const parsedVariants: string[] = Array.from(
      new Set<string>(
        prodVariantsInput
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      )
    ).slice(0, 12);
    const description = prodDescription.trim() || name;

    const pendingUrl = imageUrlInput.trim();
    if (pendingUrl && !isSafeImageInput(pendingUrl) && !allowWithoutPhoto) {
      showError('Please enter a valid image URL starting with https:// or http://.');
      return;
    }

    const combinedImages: DraftImageItem[] = allowWithoutPhoto
      ? []
      : [
          ...prodDraftImages,
          ...(pendingUrl && isSafeImageInput(pendingUrl)
            ? [
                {
                  id: `url_${Date.now()}`,
                  name: 'external_image.jpg',
                  mimeType: 'image/jpeg',
                  sizeBytes: 0,
                  remoteUrl: pendingUrl,
                  thumbnailDataUrl: pendingUrl,
                  progress: 100,
                  status: 'uploaded' as const,
                },
              ]
            : []),
        ];

    if (!name) {
      showError('Product name is required.');
      return;
    }
    if (!allowWithoutPhoto && combinedImages.length === 0) {
      showError('Add at least 1 photo, paste an Image URL, or click "Publish Without Photo".');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      showError('Please enter a valid price.');
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      showError('Please enter a valid stock quantity.');
      return;
    }

    setSavingProduct(true);
    try {
      let resolvedBrand = prodBrand.trim();
      if (isAddingNewBrand && newBrandName.trim()) {
        const cleanBrand = newBrandName.trim().slice(0, 80);
        if (navigator.onLine) {
          try {
            resolvedBrand = await persistNewCustomBrand(cleanBrand);
          } catch {
            resolvedBrand = cleanBrand;
          }
        } else {
          resolvedBrand = cleanBrand;
        }
        setProdBrand(resolvedBrand);
        setIsAddingNewBrand(false);
        setNewBrandName('');
      }

      const isNew = editingDraft ? editingDraft.isNew : !editingProduct;
      const productId =
        editingDraft?.id ||
        editingProduct?.id ||
        productDraftIdRef.current ||
        `prod_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;

      const previousSlug =
        editingDraft?.productData.slug || editingProduct?.slug || '';
      const nextSlug = buildProductSlug(name, resolvedBrand, productId);
      const nextPreviousSlugs = mergePreviousSlugs(
        editingDraft?.productData.previousSlugs || editingProduct?.previousSlugs,
        previousSlug,
        nextSlug
      );

      const productPayload: ProductDraft['productData'] = {
        id: productId,
        name,
        slug: nextSlug,
        ...(nextPreviousSlugs.length > 0 ? { previousSlugs: nextPreviousSlugs } : {}),
        description,
        price,
        originalPrice: oldPrice && oldPrice > price ? oldPrice : undefined,
        category,
        brand: resolvedBrand || undefined,
        rating: editingDraft?.productData.rating ?? editingProduct?.rating ?? 5,
        reviewsCount:
          editingDraft?.productData.reviewsCount ?? editingProduct?.reviewsCount ?? 0,
        stock,
        featured: prodFeatured,
        active: prodActive,
        tags:
          (editingDraft?.productData.tags?.length
            ? editingDraft.productData.tags
            : editingProduct?.tags?.length
            ? editingProduct.tags
            : [category, ...(resolvedBrand ? [resolvedBrand] : [])]),
        sku,
        size,
        variants: parsedVariants.length > 0 ? parsedVariants : undefined,
        specs: (() => {
          const cleanSpecs: Record<string, string> = {};
          for (const row of prodSpecsRows) {
            const k = row.key.trim().slice(0, 60);
            const v = row.value.trim().slice(0, 120);
            if (k && v) cleanSpecs[k] = v;
          }
          return Object.keys(cleanSpecs).length > 0 ? cleanSpecs : undefined;
        })(),
      };

      // If all images are already remote URLs or publishing without photo while online,
      // save directly to Firestore without touching Firebase Storage.
      const needsStorageUpload = combinedImages.some((img) => !img.remoteUrl);
      if (onlineNow && !needsStorageUpload) {
        const directUrls = combinedImages
          .map((img) => img.remoteUrl || '')
          .filter(Boolean);
        await saveProduct(
          {
            ...productPayload,
            image: directUrls[0] || '',
            images: directUrls,
          },
          isNew
        );

        const trimmedCost = prodCostPrice.trim();
        if (trimmedCost !== '') {
          const parsedCost = Number(trimmedCost);
          if (Number.isFinite(parsedCost) && parsedCost >= 0) {
            await saveProductCost(productId, parsedCost);
          }
        } else if (!isNew && productCosts[productId] !== undefined) {
          await deleteProductCost(productId);
        }

        await deleteProductDraft(productId);
        const remaining = draftsRef.current.filter((d) => d.id !== productId);
        draftsRef.current = remaining;
        setDrafts(remaining);

        const publishedLog: SyncLogEntry = {
          id: productId,
          entityType: 'product',
          productId,
          productName: name,
          thumbnail: directUrls[0] || undefined,
          imageCount: directUrls.length,
          status: 'published',
          progress: 100,
          attempts: 1,
          createdAt: editingDraft?.createdAt || nowIso,
          updatedAt: nowIso,
          syncedAt: nowIso,
        };
        setSyncHistory((prev) => [publishedLog, ...prev.filter((e) => e.id !== publishedLog.id)]);
        await upsertSyncHistory(publishedLog);

        setIsProductModalOpen(false);
        setEditingDraft(null);
        setEditingProduct(null);
        showToast(
          directUrls.length === 0
            ? `"${name}" published successfully (without photo)!`
            : `"${name}" published successfully!`
        );
        return;
      }

      const draft: ProductDraft = {
        id: productId,
        isNew,
        productData: productPayload,
        images: combinedImages.map((img) =>
          img.remoteUrl
            ? { ...img, status: 'uploaded', progress: 100, error: undefined }
            : { ...img, status: 'pending', progress: 0, error: undefined }
        ),
        syncStatus: onlineNow ? 'uploading' : 'offline',
        progress: 0,
        currentImageIndex: 0,
        retryCount: 0,
        createdAt: editingDraft?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      await updateDraftStateAndStorage(draft);
      if (onlineNow) {
        const trimmedCost = prodCostPrice.trim();
        if (trimmedCost !== '') {
          const parsedCost = Number(trimmedCost);
          if (Number.isFinite(parsedCost) && parsedCost >= 0) {
            void saveProductCost(productId, parsedCost);
          }
        } else if (!isNew && productCosts[productId] !== undefined) {
          void deleteProductCost(productId);
        }
      }
      setIsProductModalOpen(false);
      setEditingDraft(null);
      setEditingProduct(null);

      if (!onlineNow) {
        showToast(`"${name}" saved offline — will auto-upload when internet returns.`);
        setTimedSyncBanner({
          type: 'offline',
          title: 'Saved Offline - Waiting for Internet',
          detail: `"${name}" is stored safely on your device and will upload automatically once connected.`,
        });
      } else {
        enqueueDraftsForSync([draft.id]);
      }
    } catch (err: any) {
      showError(err?.message || 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitProductForm(false);
  };

  const handleDeleteDraft = async (draftId: string) => {
    try {
      await deleteProductDraft(draftId);
      await deleteSyncHistory(draftId);
      const remaining = draftsRef.current.filter((d) => d.id !== draftId);
      draftsRef.current = remaining;
      setDrafts(remaining);
      setSyncHistory((prev) => prev.filter((e) => e.id !== draftId));
      showToast('Offline draft removed.');
    } catch (err: any) {
      showError(err?.message || 'Failed to delete draft.');
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    try {
      await deleteProduct(product.id);
      await deleteProductCost(product.id);
      await deleteProductDraft(product.id);
      await deleteSyncHistory(product.id);
      setSelectedProductIds((prev) => prev.filter((id) => id !== product.id));
      showToast(`Deleted "${product.name}".`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete product.');
    }
  };

  const toggleSelectProduct = (productId: string) => {
    setConfirmBulkDelete(false);
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleSelectAllFilteredProducts = () => {
    setConfirmBulkDelete(false);
    if (selectableProductIds.length === 0) return;
    const allSelected = selectableProductIds.every((id) => selectedProductIds.includes(id));
    if (allSelected) {
      setSelectedProductIds((prev) => prev.filter((id) => !selectableProductIds.includes(id)));
    } else {
      setSelectedProductIds((prev) => Array.from(new Set([...prev, ...selectableProductIds])));
    }
  };

  const handleBulkSetActive = async (active: boolean) => {
    if (selectedProductIds.length === 0) return;
    setBulkProcessing(true);
    setConfirmBulkDelete(false);
    try {
      await updateProductsActiveBatch(selectedProductIds, active);
      showToast(
        `${selectedProductIds.length} product(s) marked ${active ? 'Active' : 'Inactive'}.`
      );
      setSelectedProductIds([]);
    } catch (err: any) {
      showError(err?.message || 'Failed to update selected products.');
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedProductIds.length === 0) return;
    if (!confirmBulkDelete) {
      setConfirmBulkDelete(true);
      return;
    }
    setBulkProcessing(true);
    try {
      const targetIds = [...selectedProductIds];
      await deleteProductsBatch(targetIds);
      await Promise.all(
        targetIds.map(async (id) => {
          await deleteProductDraft(id).catch(() => {});
          await deleteSyncHistory(id).catch(() => {});
        })
      );
      setSelectedProductIds([]);
      setConfirmBulkDelete(false);
      showToast(`Deleted ${targetIds.length} selected product(s).`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete selected products.');
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleSeedStarterCatalog = async () => {
    try {
      await seedStarterCatalog();
      showToast('Starter catalog (12 products & 4 categories) loaded into Firestore.');
    } catch (err: any) {
      showError(err?.message || 'Failed to load sample catalog.');
    }
  };

  const handleDeleteAllSamples = async () => {
    try {
      if (sampleProductsInDb.length > 0) {
        await deleteProductsBatch(sampleProductsInDb.map((p) => p.id));
      }
      await saveStoreSettings({
        ...firestoreSettings,
        shipping: {
          ...firestoreSettings.shipping,
          hideSampleDemos: true,
        },
      });
      showToast('All sample products removed from Firestore.');
    } catch (err: any) {
      showError(err?.message || 'Failed to remove sample products.');
    }
  };

  const handleQuickToggleFeatured = async (p: Product) => {
    try {
      await saveProduct({ ...p, featured: !p.featured }, false);
      showToast(
        !p.featured ? `"${p.name}" marked as Featured.` : `"${p.name}" removed from Featured.`
      );
    } catch (err: any) {
      showError(err?.message || 'Failed to update featured status.');
    }
  };

  const handleQuickToggleActive = async (p: Product) => {
    const nextActive = p.active === false;
    try {
      await saveProduct({ ...p, active: nextActive }, false);
      showToast(
        nextActive ? `"${p.name}" is now visible on Storefront.` : `"${p.name}" hidden from Storefront.`
      );
    } catch (err: any) {
      showError(err?.message || 'Failed to update product visibility.');
    }
  };

  const handleDeleteReview = async (rev: ProductReview) => {
    setDeletingReviewId(rev.id);
    try {
      await deleteReview(rev.id);
      showToast(`Deleted review by ${rev.reviewerName}.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete review.');
    } finally {
      setDeletingReviewId(null);
    }
  };

  const handleSaveQuestionAnswer = async (qItem: ProductQuestion) => {
    const draft = (questionDrafts[qItem.id] ?? qItem.answer ?? '').trim();
    if (!draft) {
      showError('Please type an answer before saving.');
      return;
    }
    setSavingQuestionId(qItem.id);
    try {
      await answerProductQuestion(qItem.id, draft, firestoreSettings.storeName || 'Aeri Store');
      setQuestionDrafts((prev) => {
        const next = { ...prev };
        delete next[qItem.id];
        return next;
      });
      showToast(`Reply saved for ${qItem.askerName}'s question.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to save reply.');
    } finally {
      setSavingQuestionId(null);
    }
  };

  const handleDeleteQuestion = async (qItem: ProductQuestion) => {
    setDeletingQuestionId(qItem.id);
    try {
      await deleteProductQuestion(qItem.id);
      showToast(`Deleted question by ${qItem.askerName}.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete question.');
    } finally {
      setDeletingQuestionId(null);
    }
  };

  const handleDeleteSubscriber = async (sub: NewsletterSubscriber) => {
    setDeletingSubscriberId(sub.id);
    try {
      await deleteNewsletterSubscriber(sub.id);
      showToast(`Removed subscriber ${sub.email}.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete subscriber.');
    } finally {
      setDeletingSubscriberId(null);
    }
  };

  const handleExportSubscribersCsv = () => {
    if (filteredSubscribers.length === 0) {
      showError('No newsletter subscribers to export.');
      return;
    }
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = ['Email', 'Source', 'Subscribed At'];
    const rows = filteredSubscribers.map((s) => [
      s.email,
      s.source,
      new Date(s.createdAt).toLocaleString(),
    ]);
    const csvContent = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(','))
      .join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aeri-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredSubscribers.length} subscriber(s) to CSV.`);
  };

  // Category Handlers
  const startEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatDesc(cat.description || '');
    setCatIcon(cat.icon || 'Package');
  };

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setCatName('');
    setCatDesc('');
    setCatIcon('Package');
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = catName.trim();
    if (!name) {
      showError('Category name is required.');
      return;
    }
    setSavingCategory(true);
    try {
      const isNew = !editingCategory;
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cat';
      await saveCategory(
        {
          id: editingCategory ? editingCategory.id : `cat_${slug}_${Date.now().toString(36)}`,
          name,
          slug,
          icon: catIcon || 'Package',
          description: catDesc.trim(),
        },
        isNew
      );
      resetCategoryForm();
      showToast(isNew ? `Category "${name}" added.` : `Category "${name}" updated.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to save category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    try {
      await deleteCategory(cat.id);
      if (editingCategory?.id === cat.id) resetCategoryForm();
      showToast(`Deleted category "${cat.name}".`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete category.');
    }
  };

  // Brands Manager Handlers (500px / 150KB compression + Offline Draft + Auto Upload)
  const resetBrandForm = () => {
    setEditingBrand(null);
    setEditingBrandDraft(null);
    setEditingBuiltinBrandName(null);
    setBrandNameInput('');
    setBrandDescInput('');
    setBrandLogoItem(null);
    setBrandLogoUrlInput('');
    if (brandLogoInputRef.current) {
      brandLogoInputRef.current.value = '';
    }
  };

  const startEditBrand = (brand: Brand) => {
    setEditingBrand(brand);
    setEditingBrandDraft(null);
    setEditingBuiltinBrandName(null);
    setBrandNameInput(brand.name);
    setBrandDescInput(brand.description || '');
    setBrandLogoUrlInput('');
    if (brand.logo) {
      setBrandLogoItem({
        id: `remote_brand_${brand.id}`,
        name: `${brand.slug || 'brand'}_logo.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        remoteUrl: brand.logo,
        thumbnailDataUrl: brand.logo,
        progress: 100,
        status: 'uploaded',
      });
    } else {
      setBrandLogoItem(null);
    }
  };

  const startEditBrandDraft = (draft: BrandDraft) => {
    setEditingBrand(null);
    setEditingBrandDraft(draft);
    setEditingBuiltinBrandName(null);
    setBrandNameInput(draft.brandData.name);
    setBrandDescInput(draft.brandData.description || '');
    setBrandLogoUrlInput('');
    setBrandLogoItem(draft.logoItem ? { ...draft.logoItem } : null);
  };

  const startEditBuiltinBrand = (defaultName: string) => {
    const existingFb = firestoreBrands.find(
      (b) => b.name.trim().toLowerCase() === defaultName.trim().toLowerCase()
    );
    if (existingFb) {
      startEditBrand(existingFb);
      return;
    }
    resetBrandForm();
    setEditingBuiltinBrandName(defaultName);
    setBrandNameInput(defaultName);
  };

  const getProductIdsByBrand = (brandName: string): string[] => {
    const target = brandName.trim().toLowerCase();
    if (!target) return [];
    return firestoreProducts
      .filter((p) => (p.brand || '').trim().toLowerCase() === target)
      .map((p) => p.id);
  };

  const handleSelectBrandLogoFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setCompressingBrandLogo(true);
    try {
      const res = await compressImageToJpg(file, {
        maxWidth: 500,
        maxHeight: 500,
        maxBytes: 150 * 1024,
      });
      setBrandLogoItem({
        id: `brand_logo_${Date.now()}`,
        name: res.fileName,
        mimeType: 'image/jpeg',
        sizeBytes: res.sizeBytes,
        originalSizeBytes: res.originalSizeBytes,
        width: res.width,
        height: res.height,
        blob: res.blob,
        thumbnailDataUrl: res.thumbnailDataUrl,
        progress: 0,
        status: 'pending',
      });
      setBrandLogoUrlInput('');
      showToast(`Brand logo optimized to ${formatBytes(res.sizeBytes)} JPG (<=500px).`);
    } catch (err: any) {
      showError(err?.message || 'Failed to optimize brand logo.');
    } finally {
      setCompressingBrandLogo(false);
      if (brandLogoInputRef.current) {
        brandLogoInputRef.current.value = '';
      }
    }
  };

  const handleApplyBrandLogoUrl = () => {
    const trimmed = brandLogoUrlInput.trim();
    if (!trimmed) return;
    if (!isSafeImageInput(trimmed)) {
      showError('Please enter a valid logo URL (https://...) or path.');
      return;
    }
    setBrandLogoItem({
      id: `brand_url_${Date.now()}`,
      name: 'brand_logo.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 0,
      remoteUrl: trimmed,
      thumbnailDataUrl: trimmed,
      progress: 100,
      status: 'uploaded',
    });
    setBrandLogoUrlInput('');
  };

  const handleSaveBrandForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (compressingBrandLogo) {
      showError('Please wait for brand logo compression to finish.');
      return;
    }
    const name = brandNameInput.trim();
    if (!name) {
      showError('Brand name is required.');
      return;
    }

    const pendingUrl = brandLogoUrlInput.trim();
    let finalLogoItem = brandLogoItem;
    if (!finalLogoItem && pendingUrl && isSafeImageInput(pendingUrl)) {
      finalLogoItem = {
        id: `brand_url_${Date.now()}`,
        name: 'brand_logo.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        remoteUrl: pendingUrl,
        thumbnailDataUrl: pendingUrl,
        progress: 100,
        status: 'uploaded',
      };
    }

    setSavingBrandForm(true);
    try {
      const slug =
        name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'brand';
      const isNew = editingBrandDraft ? editingBrandDraft.isNew : !editingBrand;
      const brandId =
        editingBrandDraft?.id ||
        editingBrand?.id ||
        `brand_${slug.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();
      const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;

      const previousName = (
        editingBrand?.name ||
        editingBrandDraft?.brandData.name ||
        editingBuiltinBrandName ||
        ''
      ).trim();
      const nameChanged =
        Boolean(previousName) && previousName.toLowerCase() !== name.toLowerCase();
      const casingChanged =
        Boolean(previousName) && previousName !== name;

      const draft: BrandDraft = {
        id: brandId,
        isNew,
        brandData: {
          id: brandId,
          name,
          slug,
          description: brandDescInput.trim() || undefined,
          logo: finalLogoItem?.remoteUrl || undefined,
        },
        logoItem: finalLogoItem
          ? finalLogoItem.remoteUrl
            ? { ...finalLogoItem, status: 'uploaded', progress: 100, error: undefined }
            : { ...finalLogoItem, status: 'pending', progress: 0, error: undefined }
          : undefined,
        syncStatus: onlineNow ? 'uploading' : 'offline',
        progress: 0,
        retryCount: 0,
        createdAt: editingBrandDraft?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      await updateBrandDraftStateAndStorage(draft);

      let updatedProductsCount = 0;
      if (onlineNow && (nameChanged || casingChanged)) {
        const targetLower = previousName.toLowerCase();
        const linkedProducts = firestoreProducts.filter(
          (p) => (p.brand || '').trim().toLowerCase() === targetLower
        );
        if (linkedProducts.length > 0) {
          await renameBrandAcrossProducts(linkedProducts, name);
          updatedProductsCount = linkedProducts.length;
        }
      }

      if (onlineNow) {
        const currentCustom = firestoreSettings.customBrands || [];
        const currentHidden = firestoreSettings.hiddenBrands || [];
        let settingsChanged = false;

        let nextCustom = currentCustom;
        if (previousName && (nameChanged || casingChanged)) {
          const hadOldInCustom = currentCustom.some(
            (b) => b.trim().toLowerCase() === previousName.toLowerCase()
          );
          if (hadOldInCustom) {
            nextCustom = currentCustom.map((b) =>
              b.trim().toLowerCase() === previousName.toLowerCase() ? name : b
            );
            settingsChanged = true;
          }
        }

        let nextHidden = currentHidden.filter(
          (b) => b.trim().toLowerCase() !== name.toLowerCase()
        );
        if (nextHidden.length !== currentHidden.length) {
          settingsChanged = true;
        }

        if (nameChanged) {
          const oldWasBuiltin = DEFAULT_BRANDS.some(
            (def) => def.name.toLowerCase() === previousName.toLowerCase()
          );
          if (
            oldWasBuiltin &&
            !nextHidden.some((b) => b.trim().toLowerCase() === previousName.toLowerCase())
          ) {
            nextHidden = [...nextHidden, previousName];
            settingsChanged = true;
          }
        }

        if (settingsChanged) {
          await saveStoreSettings({
            ...firestoreSettings,
            customBrands: nextCustom,
            hiddenBrands: nextHidden,
          });
        }
      }

      resetBrandForm();

      if (!onlineNow) {
        showToast(`Brand "${name}" saved offline — will auto-upload when internet returns.`);
        setTimedSyncBanner({
          type: 'offline',
          title: 'Saved Offline - Waiting for Internet',
          detail: `Brand "${name}" is saved locally and will upload automatically once online.`,
        });
      } else {
        enqueueBrandDraftsForSync([draft.id]);
        if (nameChanged || casingChanged) {
          showToast(
            updatedProductsCount > 0
              ? `Renamed "${previousName}" to "${name}" and updated ${updatedProductsCount} product${updatedProductsCount === 1 ? '' : 's'}.`
              : `Renamed "${previousName}" to "${name}".`
          );
        }
      }
    } catch (err: any) {
      showError(err?.message || 'Failed to save brand.');
    } finally {
      setSavingBrandForm(false);
    }
  };

  const handleDeleteBrandDraft = async (draftId: string) => {
    try {
      await deleteBrandDraft(draftId);
      await deleteSyncHistory(draftId);
      const remaining = brandDraftsRef.current.filter((d) => d.id !== draftId);
      brandDraftsRef.current = remaining;
      setBrandDrafts(remaining);
      setSyncHistory((prev) => prev.filter((e) => e.id !== draftId));
      if (editingBrandDraft?.id === draftId) resetBrandForm();
      showToast('Offline brand draft removed.');
    } catch (err: any) {
      showError(err?.message || 'Failed to delete brand draft.');
    }
  };

  const requestDeleteBrandDraft = (draft: BrandDraft) => {
    setClearDeletedBrandFromProducts(true);
    setPendingDeleteBrand({ kind: 'draft', draftId: draft.id, name: draft.brandData.name });
  };

  const requestDeleteBrand = (brand: Brand) => {
    setClearDeletedBrandFromProducts(true);
    setPendingDeleteBrand({ kind: 'firestore', brand });
  };

  const requestDeleteBuiltinBrand = (name: string) => {
    setClearDeletedBrandFromProducts(true);
    setPendingDeleteBrand({ kind: 'builtin', name });
  };

  const handleConfirmDeleteBrand = async () => {
    if (!pendingDeleteBrand) return;
    setDeletingBrand(true);
    try {
      const targetName =
        pendingDeleteBrand.kind === 'firestore'
          ? pendingDeleteBrand.brand.name
          : pendingDeleteBrand.name;
      const targetLower = targetName.trim().toLowerCase();

      if (pendingDeleteBrand.kind === 'draft') {
        await deleteBrandDraft(pendingDeleteBrand.draftId);
        await deleteSyncHistory(pendingDeleteBrand.draftId);
        const remaining = brandDraftsRef.current.filter((d) => d.id !== pendingDeleteBrand.draftId);
        brandDraftsRef.current = remaining;
        setBrandDrafts(remaining);
        setSyncHistory((prev) => prev.filter((e) => e.id !== pendingDeleteBrand.draftId));
        if (editingBrandDraft?.id === pendingDeleteBrand.draftId) resetBrandForm();
      } else if (pendingDeleteBrand.kind === 'firestore') {
        await deleteBrand(pendingDeleteBrand.brand.id);
        await deleteBrandDraft(pendingDeleteBrand.brand.id);
        await deleteSyncHistory(pendingDeleteBrand.brand.id);
        if (editingBrand?.id === pendingDeleteBrand.brand.id) resetBrandForm();
      } else if (editingBuiltinBrandName?.toLowerCase() === targetLower) {
        resetBrandForm();
      }

      // Clean up linked products if checked
      let clearedProductsCount = 0;
      if (clearDeletedBrandFromProducts) {
        const linkedProducts = firestoreProducts.filter(
          (p) => (p.brand || '').trim().toLowerCase() === targetLower
        );
        if (linkedProducts.length > 0) {
          await clearBrandFromProducts(linkedProducts);
          clearedProductsCount = linkedProducts.length;
        }
      }

      // Remove from customBrands and hide built-in default brands so they stay deleted
      const currentCustom = firestoreSettings.customBrands || [];
      const currentHidden = firestoreSettings.hiddenBrands || [];
      const nextCustom = currentCustom.filter((b) => b.trim().toLowerCase() !== targetLower);
      const isBuiltin = DEFAULT_BRANDS.some((def) => def.name.toLowerCase() === targetLower);
      let nextHidden = currentHidden;
      if (
        isBuiltin &&
        !currentHidden.some((b) => b.trim().toLowerCase() === targetLower)
      ) {
        const canonicalBuiltin =
          DEFAULT_BRANDS.find((def) => def.name.toLowerCase() === targetLower)?.name || targetName;
        nextHidden = [...currentHidden, canonicalBuiltin];
      }

      if (nextCustom.length !== currentCustom.length || nextHidden.length !== currentHidden.length) {
        await saveStoreSettings({
          ...firestoreSettings,
          customBrands: nextCustom,
          hiddenBrands: nextHidden,
        });
      }

      setPendingDeleteBrand(null);
      showToast(
        clearedProductsCount > 0
          ? `Deleted brand "${targetName}" and removed it from ${clearedProductsCount} product${clearedProductsCount === 1 ? '' : 's'}.`
          : `Deleted brand "${targetName}".`
      );
    } catch (err: any) {
      showError(err?.message || 'Failed to delete brand.');
    } finally {
      setDeletingBrand(false);
    }
  };

  const handleRestoreHiddenBuiltinBrands = async () => {
    try {
      await saveStoreSettings({
        ...firestoreSettings,
        hiddenBrands: [],
      });
      showToast('Built-in brands restored.');
    } catch (err: any) {
      showError(err?.message || 'Failed to restore built-in brands.');
    }
  };

  // Order Handlers
  const handleOrderStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    setUpdatingOrderId(orderId);
    try {
      await updateOrderFulfillment(orderId, { orderStatus: newStatus });
      showToast(`Order marked as ${newStatus}.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const getOrderDraft = (order: Order) =>
    orderEditDrafts[order.id] ?? {
      paymentStatus: order.paymentStatus,
      courierName: order.courierName || '',
      trackingNumber: order.trackingNumber || '',
      adminNotes: order.adminNotes || '',
    };

  const updateOrderDraftField = (
    order: Order,
    patch: Partial<{
      paymentStatus: PaymentStatus;
      courierName: string;
      trackingNumber: string;
      adminNotes: string;
    }>
  ) => {
    const base = getOrderDraft(order);
    setOrderEditDrafts((prev) => ({
      ...prev,
      [order.id]: { ...base, ...patch },
    }));
  };

  const handleSaveOrderFulfillment = async (order: Order) => {
    const draft = getOrderDraft(order);
    setUpdatingOrderId(order.id);
    try {
      await updateOrderFulfillment(order.id, {
        paymentStatus: draft.paymentStatus,
        courierName: draft.courierName.trim(),
        trackingNumber: draft.trackingNumber.trim(),
        adminNotes: draft.adminNotes.trim(),
      });
      setOrderEditDrafts((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      showToast(`Updated fulfillment details for ${order.orderNumber}.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to save order fulfillment details.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) {
      showError('No matching orders to export.');
      return;
    }
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Order Number',
      'Date',
      'Customer Name',
      'Phone',
      'Email',
      'City',
      'Address',
      'Items',
      'Subtotal',
      'Discount',
      'Promo Code',
      'Delivery Fee',
      'Total',
      'Payment Method',
      'Payment Status',
      'Transaction ID',
      'Sender Account',
      'Order Status',
      'Courier',
      'Tracking Number',
      'Customer Notes',
      'Admin Notes',
    ];
    const rows = filteredOrders.map((o) => [
      o.orderNumber,
      new Date(o.createdAt).toLocaleString(),
      o.customerName,
      o.customerPhone,
      o.customerEmail,
      o.shippingAddress?.city || '',
      o.shippingAddress?.address || '',
      o.items
        .map(
          (it) =>
            `${it.quantity}x ${it.productName}${it.selectedVariant ? ` (${it.selectedVariant})` : ''}`
        )
        .join(' | '),
      o.subtotal,
      o.discount || 0,
      o.promoCode || '',
      o.shippingFee,
      o.total,
      o.paymentMethod,
      o.paymentStatus,
      o.transactionId || '',
      o.senderAccount || '',
      o.orderStatus,
      o.courierName || '',
      o.trackingNumber || '',
      o.customerNotes || '',
      o.adminNotes || '',
    ]);
    const csvContent = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(','))
      .join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aeri-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredOrders.length} order(s) to CSV.`);
  };

  const handleDeleteOrder = async (order: Order) => {
    try {
      await deleteOrder(order.id);
      showToast(`Order ${order.orderNumber} deleted.`);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete order.');
    }
  };

  // Settings Handlers
  const handleSelectStoreLogoFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setUploadingStoreLogo(true);
    try {
      const compressed = await compressImageToJpg(file, {
        maxWidth: 500,
        maxHeight: 500,
        maxBytes: 150 * 1024,
      });
      const uploadedUrl = await uploadStoreLogo(compressed.blob, compressed.fileName);
      setSetLogo(uploadedUrl);
      await saveStoreSettings({
        ...firestoreSettings,
        storeName: setStoreName.trim() || firestoreSettings.storeName,
        logo: uploadedUrl,
      });
      showToast('Store logo uploaded and updated.');
    } catch (err: any) {
      showError(err?.message || 'Failed to upload store logo.');
    } finally {
      setUploadingStoreLogo(false);
      if (storeLogoInputRef.current) {
        storeLogoInputRef.current.value = '';
      }
    }
  };

  const handleAddPromoCode = () => {
    const cleanCode = newPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const value = Number(newPromoValue);
    const minOrder = newPromoMinOrder.trim() ? Number(newPromoMinOrder) : 0;
    if (!cleanCode || cleanCode.length < 3) {
      showError('Promo code must be at least 3 characters (letters/numbers).');
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      showError('Enter a valid discount value greater than 0.');
      return;
    }
    if (newPromoType === 'percent' && value > 95) {
      showError('Percentage discount cannot exceed 95%.');
      return;
    }
    if (promoCodes.some((p) => p.code === cleanCode)) {
      showError(`Promo code "${cleanCode}" already exists.`);
      return;
    }
    const nextPromo: PromoCode = {
      code: cleanCode,
      type: newPromoType,
      value: Math.round(value),
      ...(minOrder > 0 ? { minOrder: Math.round(minOrder) } : {}),
      active: true,
    };
    setPromoCodes((prev) => [...prev, nextPromo]);
    setNewPromoCode('');
    setNewPromoValue('');
    setNewPromoMinOrder('');
    showToast(`Promo "${cleanCode}" added — click Save All Settings to publish.`);
  };

  const handleTogglePromoCode = (code: string) => {
    setPromoCodes((prev) =>
      prev.map((p) => (p.code === code ? { ...p, active: !p.active } : p))
    );
  };

  const handleRemovePromoCode = (code: string) => {
    setPromoCodes((prev) => prev.filter((p) => p.code !== code));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const storeName = setStoreName.trim();
    const storeTagline = setStoreTagline.trim();
    const supportPhone = setWhatsapp.trim();
    const supportEmail = setSupportEmail.trim();
    const businessAddress = setBusinessAddress.trim();
    const baseShippingFee = Number(setDeliveryCharges);
    const freeShippingThreshold = Number(setFreeShippingAmount);
    const estimatedDeliveryTime = setEstimatedDeliveryTime.trim();
    const dispatchOriginCity = setDispatchOriginCity.trim();
    const courierPartners = setCourierPartners.trim();
    const deliveryNotes = setDeliveryNotes.trim();
    const logo = setLogo.trim();

    if (!storeName) {
      showError('Store name cannot be empty.');
      return;
    }
    if (!supportPhone || supportPhone.replace(/\D/g, '').length < 7) {
      showError('Please enter a valid WhatsApp number.');
      return;
    }
    if (!supportEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
      showError('Please enter a valid support email address.');
      return;
    }
    if (!Number.isFinite(baseShippingFee) || baseShippingFee < 0) {
      showError('Delivery charges must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(freeShippingThreshold) || freeShippingThreshold < 0) {
      showError('Free shipping amount must be 0 or greater.');
      return;
    }
    if (logo && !isSafeImageInput(logo)) {
      showError('Logo must be a valid image URL (https://...) or uploaded photo.');
      return;
    }

    setSavingSettings(true);
    try {
      await saveStoreSettings({
        ...firestoreSettings,
        storeName,
        logo: logo || undefined,
        storeTagline: storeTagline || DEFAULT_STORE_SETTINGS.storeTagline,
        supportPhone,
        supportEmail,
        businessAddress: businessAddress || DEFAULT_STORE_SETTINGS.businessAddress,
        shipping: {
          ...firestoreSettings.shipping,
          baseShippingFee,
          freeShippingThreshold,
          estimatedDeliveryTime:
            estimatedDeliveryTime || DEFAULT_STORE_SETTINGS.shipping.estimatedDeliveryTime,
          dispatchOriginCity:
            dispatchOriginCity || DEFAULT_STORE_SETTINGS.shipping.dispatchOriginCity,
          courierPartners:
            courierPartners || DEFAULT_STORE_SETTINGS.shipping.courierPartners,
          deliveryNotes:
            deliveryNotes || DEFAULT_STORE_SETTINGS.shipping.deliveryNotes,
        },
        payments: {
          cod: {
            enabled: payCodEnabled,
            maxCodAmount: firestoreSettings.payments?.cod?.maxCodAmount ?? 0,
            handlingNotes: payCodNotes.trim(),
          },
          easypaisa: {
            enabled: payEpEnabled,
            accountNumber: payEpNumber.trim(),
            accountTitle: payEpTitle.trim(),
            instructions: payEpInstructions.trim(),
          },
          jazzcash: {
            enabled: payJcEnabled,
            accountNumber: payJcNumber.trim(),
            accountTitle: payJcTitle.trim(),
            instructions: payJcInstructions.trim(),
          },
          bankTransfer: {
            enabled: payBankEnabled,
            bankName: payBankName.trim(),
            accountTitle: payBankTitle.trim(),
            accountNumber: payBankNumber.trim(),
            iban: payBankIban.trim(),
            instructions: payBankInstructions.trim(),
          },
        },
        promoCodes,
        announcementEnabled: setAnnouncementEnabled,
        announcementText: setAnnouncementText.trim().slice(0, 160),
      });
      showToast('All store, shipping, payment, announcement, and promo settings saved.');
    } catch (err: any) {
      showError(err?.message || 'Failed to save store settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  // =========================================================================
  // Auth Screens (Loading / Setup / Login / Email Verification / Access Denied)
  // =========================================================================
  if (!authReady || authCheckingRole) {
    return (
      <div className="min-h-screen bg-slate-50 font-sans flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Loading Owner Portal...</p>
        </div>
      </div>
    );
  }

  // Case 1: Logged in with Email+Password, awaiting email verification
  if (fbUser && !fbUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 font-sans flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Verify Owner Email</h1>
              <p className="text-xs text-slate-500">{fbUser.email}</p>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            Your password is set. To protect Firestore admin access, verify your owner email address
            before entering the dashboard.
          </p>

          {authError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-700">
              {authError}
            </div>
          )}

          {authNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-700">
              {authNotice}
            </div>
          )}

          <div className="space-y-2.5">
            {fbUser.email?.toLowerCase() === OWNER_EMAIL.toLowerCase() && (
              <button
                type="button"
                disabled={authSubmitting}
                onClick={handleVerifyWithGoogleLink}
                className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Instantly with Google</span>
              </button>
            )}

            <button
              type="button"
              disabled={authSubmitting}
              onClick={async () => {
                setAuthError(null);
                await fbUser.reload();
                await evaluateAdminAccess(auth.currentUser);
                if (!auth.currentUser?.emailVerified) {
                  setAuthError('Email is not verified yet. Check your inbox or verify with Google.');
                }
              }}
              className="w-full min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>I&apos;ve Verified — Continue</span>
            </button>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={authSubmitting}
                onClick={async () => {
                  try {
                    await sendEmailVerification(fbUser);
                    setAuthNotice(`Verification email resent to ${fbUser.email}.`);
                  } catch (err: any) {
                    setAuthError(getAuthErrorMessage(err).message);
                  }
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Resend Verification Email
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Signed in & verified, but NOT an admin
  if (fbUser && !isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 font-sans flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Owner Access Required</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Signed in as <span className="font-semibold text-slate-900">{fbUser.email}</span>, which
            does not have owner permissions for Aeri Store. Please sign in with the owner account{' '}
            <span className="font-semibold text-slate-900">{OWNER_EMAIL}</span>.
          </p>
          {authError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-700">
              {authError}
            </div>
          )}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={authSubmitting}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition disabled:opacity-60"
            >
              {authSubmitting ? 'Switching Account...' : `Continue with Google (${OWNER_EMAIL})`}
            </button>
            <button
              type="button"
              disabled={authSubmitting}
              onClick={handleLogout}
              className="w-full min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition disabled:opacity-60"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 3: Not signed in — First-visit password setup OR Email + Password login
  if (!fbUser) {
    return (
      <div className="min-h-screen bg-slate-50 font-sans flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Aeri Store Owner Portal
              </h1>
              <p className="text-xs text-slate-500">
                {authMode === 'setup'
                  ? 'First visit — set your owner password'
                  : 'Sign in with your email and password'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
                setAuthNotice(null);
              }}
              className={`min-h-[40px] text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                authMode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('setup');
                setAuthError(null);
                setAuthNotice(null);
              }}
              className={`min-h-[40px] text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                authMode === 'setup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Set First Password
            </button>
          </div>

          {authError && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-700 space-y-2">
              <p>{authError}</p>
              {needsConsoleEnable && (
                <p className="text-[11px] text-rose-800">
                  Firebase Console: Authentication &rarr; Sign-in method &rarr; Add new provider
                  &rarr; Email/Password &rarr; Enable.
                </p>
              )}
            </div>
          )}

          {authNotice && (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-700">
              {authNotice}
            </div>
          )}

          <form
            onSubmit={authMode === 'setup' ? handleSetupPassword : handleLogin}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Owner Email
              </label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="shakiraliaeri94@gmail.com"
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {authMode === 'setup' ? 'Create Password (min 6 chars)' : 'Password'}
                </label>
                {authMode === 'login' && (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password"
                  required
                  minLength={6}
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authMode === 'setup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter password"
                  required
                  minLength={6}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-transparent"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full min-h-[46px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>
                {authSubmitting
                  ? 'Please wait...'
                  : authMode === 'setup'
                  ? 'Set Password & Continue'
                  : 'Sign In to Admin Panel'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-2.5 text-slate-400">or</span>
            </div>
          </div>

          <button
            type="button"
            disabled={authSubmitting}
            onClick={handleGoogleSignIn}
            className="w-full min-h-[44px] bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold rounded-xl px-4 py-2.5 transition flex items-center justify-center gap-2.5 disabled:opacity-60"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Continue with Google ({OWNER_EMAIL})</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // Authenticated Standalone Admin Shell (Desktop Sidebar + Mobile Bottom Nav)
  // =========================================================================
  const navItems: {
    id: AdminTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<any>;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
    { id: 'products', label: 'Products', mobileLabel: 'Products', icon: Package },
    { id: 'categories', label: 'Categories', mobileLabel: 'Cats', icon: Tag },
    { id: 'brands', label: 'Brands', mobileLabel: 'Brands', icon: Award },
    { id: 'orders', label: 'Orders', mobileLabel: 'Orders', icon: ShoppingBag },
    { id: 'reviews', label: 'Reviews & Subs', mobileLabel: 'Reviews', icon: MessageSquare },
    { id: 'sync', label: 'Sync Status', mobileLabel: 'Sync', icon: UploadCloud },
    { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col lg:flex-row print:hidden">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-3">
          {firestoreSettings.logo && isSafeImageInput(firestoreSettings.logo) ? (
            <MediaImg
              src={firestoreSettings.logo}
              alt={firestoreSettings.storeName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Store className="w-4 h-4" />
            </div>
          )}
          <span className="font-bold text-base text-slate-900 truncate">
            {firestoreSettings.storeName || 'Aeri Store'}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-between transition whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'orders' && orders.filter((o) => o.orderStatus === 'pending').length > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {orders.filter((o) => o.orderStatus === 'pending').length}
                  </span>
                )}
                {item.id === 'products' && lowStockProducts.length > 0 && (
                  <span
                    title={`${lowStockProducts.length} product(s) nearing stock-out`}
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                      active
                        ? 'bg-white text-rose-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {lowStockProducts.length}
                  </span>
                )}
                {item.id === 'sync' && pendingSyncCount > 0 && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                      active
                        ? 'bg-white text-indigo-700'
                        : hasFailedDrafts
                        ? 'bg-rose-600 text-white'
                        : hasUploadingDrafts
                        ? 'bg-sky-600 text-white'
                        : 'bg-amber-400 text-amber-950'
                    }`}
                  >
                    {pendingSyncCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <OwnerInstallAppButton variant="menu" />
          <div className="text-xs text-slate-500 truncate">{fbUser.email}</div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div
        style={{ paddingBottom: 'calc(4.75rem + env(safe-area-inset-bottom))' }}
        className="flex-1 lg:pl-64 flex flex-col min-h-screen lg:!pb-8"
      >
        {/* Top Header */}
        <header
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
          className="sticky top-0 z-30 min-h-[56px] lg:min-h-[64px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/owner-icon-192.png?v=3"
              alt="Aeri Owner"
              className="lg:hidden w-8 h-8 rounded-lg border border-slate-200 bg-white object-contain shrink-0"
            />
            <h1 className="text-base lg:text-lg font-bold text-slate-900 truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <OwnerInstallAppButton variant="header" />
            <button
              type="button"
              onClick={() => setActiveTab('sync')}
              title="View Sync Status"
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                !isOnline
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : hasFailedDrafts
                  ? 'bg-rose-50 border-rose-300 text-rose-700'
                  : isSyncingQueue || hasUploadingDrafts
                  ? 'bg-sky-50 border-sky-300 text-sky-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              {!isOnline ? (
                <WifiOff className="w-3.5 h-3.5" />
              ) : isSyncingQueue || hasUploadingDrafts ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {!isOnline
                  ? 'Offline'
                  : hasFailedDrafts
                  ? 'Sync Failed'
                  : isSyncingQueue || hasUploadingDrafts
                  ? 'Syncing...'
                  : 'Online'}
              </span>
              {pendingSyncCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] tabular-nums">
                  {pendingSyncCount}
                </span>
              )}
            </button>

            {activeTab === 'products' && (
              <button
                type="button"
                onClick={openAddProduct}
                className="min-h-[40px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="lg:hidden min-h-[40px] min-w-[40px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-rose-600 flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sync Notification & Feedback Banners */}
        {(syncBanner || toastMsg || errorMsg) && (
          <div className="px-4 sm:px-6 pt-4 space-y-2.5">
            {syncBanner && (
              <div
                className={`p-3.5 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  syncBanner.type === 'uploading'
                    ? 'bg-sky-50 border-sky-200 text-sky-900'
                    : syncBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : syncBanner.type === 'error'
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {syncBanner.type === 'uploading' && (
                    <RefreshCw className="w-4 h-4 text-sky-600 animate-spin shrink-0 mt-0.5" />
                  )}
                  {syncBanner.type === 'success' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  )}
                  {syncBanner.type === 'error' && (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  {syncBanner.type === 'offline' && (
                    <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-bold">{syncBanner.title}</p>
                    {syncBanner.detail && (
                      <p className="text-[11px] opacity-90">{syncBanner.detail}</p>
                    )}
                    {syncBanner.type === 'uploading' &&
                      typeof syncBanner.progress === 'number' && (
                        <div className="w-full max-w-md h-1.5 bg-sky-200 rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full bg-sky-600 transition-all duration-200 rounded-full"
                            style={{ width: `${Math.max(4, Math.min(100, syncBanner.progress))}%` }}
                          />
                        </div>
                      )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {syncBanner.type === 'error' && (
                    <>
                      <button
                        type="button"
                        onClick={handleRetryAllFailed}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition"
                      >
                        Tap to Retry
                      </button>
                      <button
                        type="button"
                        onClick={handleClearFailedQueue}
                        className="px-3 py-1.5 bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 text-xs font-semibold rounded-xl transition"
                      >
                        Clear Queue
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('sync')}
                    className="px-3 py-1.5 bg-white/80 hover:bg-white border border-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition"
                  >
                    Sync Status
                  </button>
                  {syncBanner.type !== 'uploading' && (
                    <button
                      type="button"
                      onClick={() => setSyncBanner(null)}
                      aria-label="Dismiss notification"
                      className="p-1 text-slate-500 hover:text-slate-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {toastMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{toastMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Active Tab Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {loadingData ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 bg-white border border-slate-200 rounded-2xl animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {/* ==================== DASHBOARD ==================== */}
              {activeTab === 'dashboard' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500 mb-1">Total Orders</p>
                      <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                        {orders.length}
                      </p>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500 mb-1">Total Sales</p>
                      <p className="text-xl sm:text-2xl font-bold text-indigo-600 tabular-nums">
                        {formatCurrency(totalSales)}
                      </p>
                    </div>

                    <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <p className="text-xs font-medium text-emerald-700">Est. Profit</p>
                        {profitSummary.hasData && (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full tabular-nums">
                            {profitSummary.marginPct}%
                          </span>
                        )}
                      </div>
                      {profitSummary.hasData ? (
                        <p
                          className={`text-xl sm:text-2xl font-bold tabular-nums ${
                            profitSummary.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(profitSummary.profit)}
                        </p>
                      ) : (
                        <p className="text-xs font-semibold text-slate-500 pt-1 leading-snug">
                          {profitSummary.hasAnyCostPrice
                            ? 'No cost-tracked orders yet'
                            : 'Add cost prices in Products'}
                        </p>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500 mb-1">Total Products</p>
                      <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                        {firestoreProducts.length}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('low-stock-alerts');
                        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className={`text-left bg-white rounded-2xl p-4 sm:p-5 transition border ${
                        lowStockProducts.length > 0
                          ? 'border-rose-300 ring-1 ring-rose-100 hover:border-rose-400'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <p className="text-xs font-medium text-slate-500">
                          Low Stock (&le; {LOW_STOCK_THRESHOLD})
                        </p>
                        {lowStockProducts.length > 0 && (
                          <span className="text-[10px] font-bold uppercase tracking-wide bg-rose-600 text-white px-2 py-0.5 rounded-full">
                            Alert
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-2xl sm:text-3xl font-bold tabular-nums ${
                          lowStockProducts.length > 0 ? 'text-rose-600' : 'text-slate-900'
                        }`}
                      >
                        {lowStockProducts.length}
                      </p>
                    </button>
                  </div>

                  {/* Order Status Quantities Breakdown */}
                  <section aria-label="Order Status Quantities" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        Order Status Overview
                      </h2>
                      <div className="flex items-center gap-3">
                        {orderStatusSummary.shipped.count > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setOrderStatusFilter('shipped');
                              setActiveTab('orders');
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded-lg transition tabular-nums"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Shipped: {orderStatusSummary.shipped.count}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setOrderStatusFilter('all');
                            setActiveTab('orders');
                          }}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
                        >
                          Manage Orders &rarr;
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusFilter('pending');
                          setActiveTab('orders');
                        }}
                        className="text-left bg-white border border-amber-200 hover:border-amber-300 rounded-2xl p-4 sm:p-5 transition shadow-xs group"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-bold text-amber-800 uppercase tracking-wide">
                            Pending
                          </span>
                          <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <Clock className="w-4 h-4" />
                          </span>
                        </div>
                        <p className="text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums">
                          {orderStatusSummary.pending.count}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 mt-1 tabular-nums flex items-center justify-between gap-2">
                          <span>{formatCurrency(orderStatusSummary.pending.total)}</span>
                          <span className="text-amber-700 font-semibold opacity-0 group-hover:opacity-100 transition">
                            View &rarr;
                          </span>
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusFilter('confirmed');
                          setActiveTab('orders');
                        }}
                        className="text-left bg-white border border-indigo-200 hover:border-indigo-300 rounded-2xl p-4 sm:p-5 transition shadow-xs group"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-bold text-indigo-800 uppercase tracking-wide">
                            Confirmed
                          </span>
                          <span className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-4 h-4" />
                          </span>
                        </div>
                        <p className="text-2xl sm:text-3xl font-bold text-indigo-700 tabular-nums">
                          {orderStatusSummary.confirmed.count}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 mt-1 tabular-nums flex items-center justify-between gap-2">
                          <span>{formatCurrency(orderStatusSummary.confirmed.total)}</span>
                          <span className="text-indigo-700 font-semibold opacity-0 group-hover:opacity-100 transition">
                            View &rarr;
                          </span>
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusFilter('delivered');
                          setActiveTab('orders');
                        }}
                        className="text-left bg-white border border-emerald-200 hover:border-emerald-300 rounded-2xl p-4 sm:p-5 transition shadow-xs group"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
                            Delivered
                          </span>
                          <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4" />
                          </span>
                        </div>
                        <p className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
                          {orderStatusSummary.delivered.count}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 mt-1 tabular-nums flex items-center justify-between gap-2">
                          <span>{formatCurrency(orderStatusSummary.delivered.total)}</span>
                          <span className="text-emerald-700 font-semibold opacity-0 group-hover:opacity-100 transition">
                            View &rarr;
                          </span>
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusFilter('cancelled');
                          setActiveTab('orders');
                        }}
                        className="text-left bg-white border border-rose-200 hover:border-rose-300 rounded-2xl p-4 sm:p-5 transition shadow-xs group"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-bold text-rose-800 uppercase tracking-wide">
                            Cancelled
                          </span>
                          <span className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                            <XCircle className="w-4 h-4" />
                          </span>
                        </div>
                        <p className="text-2xl sm:text-3xl font-bold text-rose-700 tabular-nums">
                          {orderStatusSummary.cancelled.count}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500 mt-1 tabular-nums flex items-center justify-between gap-2">
                          <span>{formatCurrency(orderStatusSummary.cancelled.total)}</span>
                          <span className="text-rose-700 font-semibold opacity-0 group-hover:opacity-100 transition">
                            View &rarr;
                          </span>
                        </p>
                      </button>
                    </div>
                  </section>

                  {/* Sales Analytics & Period Filter */}
                  <section aria-label="Sales Analytics" className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                          <TrendingUp className="w-4 h-4" />
                        </span>
                        <div>
                          <h2 className="text-sm font-bold text-slate-900">Sales Analytics</h2>
                          <p className="text-xs text-slate-500">
                            Daily revenue &amp; order volume (excluding cancelled orders)
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'today', label: 'Today' },
                            { id: '7d', label: 'Last 7 Days' },
                            { id: 'month', label: 'This Month' },
                            { id: 'all', label: 'All Time' },
                          ] as const
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setDashboardPeriod(p.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                              dashboardPeriod === p.id
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <p className="text-[11px] font-medium text-slate-500">Period Revenue</p>
                        <p className="text-base sm:text-lg font-bold text-indigo-600 tabular-nums mt-0.5">
                          {formatCurrency(periodTotalSales)}
                        </p>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <p className="text-[11px] font-medium text-slate-500">Valid Orders</p>
                        <p className="text-base sm:text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                          {periodValidOrders.length}
                        </p>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <p className="text-[11px] font-medium text-slate-500">Avg. Order</p>
                        <p className="text-base sm:text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                          {formatCurrency(periodAvgOrderValue)}
                        </p>
                      </div>
                    </div>

                    {dashboardSalesChartData.length === 0 ? (
                      <div className="h-44 rounded-xl border border-dashed border-slate-200 flex items-center justify-center text-xs text-slate-500">
                        No non-cancelled orders in this time period yet.
                      </div>
                    ) : (
                      <div className="h-56 w-full pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={dashboardSalesChartData}
                            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              axisLine={false}
                              tickLine={false}
                              width={56}
                              tickFormatter={(val: number) =>
                                val >= 1000 ? `${Math.round(val / 1000)}k` : String(val)
                              }
                            />
                            <Tooltip
                              formatter={(value: number) => [formatCurrency(value), 'Revenue']}
                              contentStyle={{
                                borderRadius: '12px',
                                border: '1px solid #e2e8f0',
                                fontSize: '12px',
                              }}
                            />
                            <Bar dataKey="revenue" fill="#4f46e5" radius={[6, 6, 0, 0]} maxBarSize={42} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </section>

                  {/* Top-Selling Products & Payment Breakdown */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <section
                      aria-label="Top Selling Products"
                      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                            <Star className="w-4 h-4" />
                          </span>
                          <div>
                            <h2 className="text-sm font-bold text-slate-900">Top-Selling Products</h2>
                            <p className="text-[11px] text-slate-500">
                              Ranked by units sold in selected period
                            </p>
                          </div>
                        </div>
                      </div>

                      {topSellingProducts.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                          No sales recorded in this period yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {topSellingProducts.map((item, idx) => (
                            <div
                              key={item.productId || item.productName}
                              className="py-2.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-bold flex items-center justify-center shrink-0 tabular-nums">
                                  #{idx + 1}
                                </span>
                                <span className="font-semibold text-slate-900 truncate">
                                  {item.productName}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 shrink-0 tabular-nums">
                                <span className="text-slate-500 font-medium">{item.qty} sold</span>
                                <span className="font-bold text-indigo-600">
                                  {formatCurrency(item.revenue)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section
                      aria-label="Payment Method Breakdown"
                      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                          <Wallet className="w-4 h-4" />
                        </span>
                        <div>
                          <h2 className="text-sm font-bold text-slate-900">
                            Payment Method Breakdown
                          </h2>
                          <p className="text-[11px] text-slate-500">
                            Orders &amp; revenue by payment option
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        {paymentMethodBreakdown.map((pm) => (
                          <div
                            key={pm.id}
                            className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-slate-700 truncate">
                                {pm.label}
                              </span>
                              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                                {pm.count}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-slate-900 tabular-nums">
                              {formatCurrency(pm.total)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>

                  {firestoreProducts.length === 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Firestore Catalog Empty
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Load the 12 electronics sample products and 4 categories into Firestore so
                          you can edit or replace them.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSeedStarterCatalog}
                        className="min-h-[42px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition flex items-center gap-2 shrink-0 whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        <span>Load Sample Products</span>
                      </button>
                    </div>
                  )}

                  {/* Low Stock Notification Section */}
                  {lowStockProducts.length > 0 && (
                    <section
                      id="low-stock-alerts"
                      aria-label="Low Stock Notifications"
                      className="bg-white border border-rose-200 rounded-2xl overflow-hidden shadow-xs"
                    >
                      <div className="px-5 py-4 bg-rose-50/80 border-b border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h2 className="text-sm font-bold text-slate-900">
                                Low Stock Alerts
                              </h2>
                              <span className="text-[11px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-full tabular-nums">
                                {lowStockProducts.length}
                              </span>
                            </div>
                            <p className="text-xs text-rose-800">
                              Products at or below {LOW_STOCK_THRESHOLD} units remaining — replenish stock directly below.
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveTab('products')}
                          className="text-xs font-semibold text-rose-700 hover:text-rose-900 whitespace-nowrap self-start sm:self-auto"
                        >
                          Manage Products &rarr;
                        </button>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {lowStockProducts.map((product) => {
                          const isOutOfStock = product.stock === 0;
                          return (
                            <div
                              key={product.id}
                              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-rose-50/30 transition"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <ProductThumb
                                  src={product.image}
                                  alt={product.name}
                                  className="w-11 h-11"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 truncate">
                                    {product.name}
                                  </p>
                                  <p className="text-xs text-slate-500 truncate">
                                    {product.sku ? `SKU: ${product.sku} · ` : ''}
                                    {product.brand ? `${product.brand} · ` : ''}
                                    {product.category}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                <span
                                  className={`text-xs font-bold px-2.5 py-1 rounded-full border tabular-nums ${
                                    isOutOfStock
                                      ? 'bg-rose-600 border-rose-600 text-white'
                                      : 'bg-amber-50 border-amber-300 text-amber-800'
                                  }`}
                                >
                                  {isOutOfStock ? 'Out of Stock (0)' : `Only ${product.stock} left`}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => openEditProduct(product, true)}
                                  className="min-h-[38px] px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Replenish Stock</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Recent Orders */}
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-slate-900">Recent Orders</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
                      >
                        View All
                      </button>
                    </div>

                    {orders.length === 0 ? (
                      <div className="p-8 text-center">
                        <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-sm font-semibold text-slate-700">No orders yet</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Customer Cash on Delivery orders will appear here automatically.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {orders.slice(0, 6).map((order) => (
                          <div
                            key={order.id}
                            className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 transition"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                                <span className="font-mono tabular-nums">
                                  {order.orderNumber}
                                </span>
                                <span className="text-slate-300">&middot;</span>
                                <span className="truncate">{order.customerName}</span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 truncate">
                                {order.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 text-xs">
                              <span
                                className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(
                                  order.orderStatus
                                )}`}
                              >
                                {order.orderStatus}
                              </span>
                              <span className="font-bold text-slate-900 tabular-nums">
                                {formatCurrency(order.total)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ==================== PRODUCTS MANAGER ==================== */}
              {activeTab === 'products' && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row gap-3 md:items-center justify-between">
                    <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Search products by name, SKU, brand, category, or size..."
                          className="w-full min-h-[42px] pl-10 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>

                      <select
                        value={productBrandFilter}
                        onChange={(e) => setProductBrandFilter(e.target.value)}
                        aria-label="Filter admin products by brand"
                        className="min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      >
                        <option value="all">All Brands</option>
                        {availableBrands.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={productCategoryFilter}
                        onChange={(e) => setProductCategoryFilter(e.target.value)}
                        aria-label="Filter admin products by category"
                        className="min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      >
                        <option value="all">All Categories</option>
                        {Array.from(
                          new Set([
                            ...firestoreCategories.map((c) => c.name),
                            ...firestoreProducts.map((p) => p.category),
                          ])
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setProductLowStockOnly((prev) => !prev)}
                        aria-pressed={productLowStockOnly}
                        className={`min-h-[42px] px-3 py-2 text-xs font-bold rounded-xl border inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
                          productLowStockOnly
                            ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                            : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Low Stock (&lt;5)</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                            productLowStockOnly
                              ? 'bg-white/25 text-white'
                              : 'bg-rose-200/80 text-rose-800'
                          }`}
                        >
                          {lowStockProducts.length}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {selectableProductIds.length > 0 && (
                        <button
                          type="button"
                          onClick={handleSelectAllFilteredProducts}
                          className="min-h-[40px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap"
                        >
                          {selectableProductIds.every((id) => selectedProductIds.includes(id)) ? (
                            <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>
                            {selectableProductIds.every((id) => selectedProductIds.includes(id))
                              ? 'Unselect All'
                              : `Select All (${selectableProductIds.length})`}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleSeedStarterCatalog}
                        className="min-h-[40px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Load Samples</span>
                      </button>

                      {sampleProductsInDb.length > 0 && (
                        <button
                          type="button"
                          onClick={handleDeleteAllSamples}
                          className="min-h-[40px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Samples</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredCatalogItems.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                      <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                      <h3 className="text-sm font-bold text-slate-900">No products found</h3>
                      <p className="text-xs text-slate-500 mt-1 mb-4">
                        Add a new product (works online or offline) or load the starter catalog into Firestore.
                      </p>
                      <button
                        type="button"
                        onClick={openAddProduct}
                        className="min-h-[42px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add First Product</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-16">
                      {filteredCatalogItems.map((item) => {
                        const isLowStock = item.stock < 5;
                        const canSelect = Boolean(item.product && !item.draft);
                        const isSelected = selectedProductIds.includes(item.id);
                        const isInactive = item.product?.active === false;
                        return (
                          <div
                            key={item.id}
                            className={`bg-white border rounded-2xl p-4 flex flex-col gap-3 transition ${
                              isSelected
                                ? 'border-indigo-500 ring-2 ring-indigo-100'
                                : item.syncStatus === 'failed'
                                ? 'border-rose-300'
                                : item.syncStatus === 'uploading'
                                ? 'border-sky-300'
                                : item.syncStatus === 'offline'
                                ? 'border-amber-300'
                                : 'border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {canSelect && (
                                <button
                                  type="button"
                                  onClick={() => toggleSelectProduct(item.id)}
                                  aria-label={`Select ${item.name}`}
                                  className="p-1 text-slate-500 hover:text-indigo-600 shrink-0"
                                >
                                  {isSelected ? (
                                    <CheckSquare className="w-5 h-5 text-indigo-600" />
                                  ) : (
                                    <Square className="w-5 h-5" />
                                  )}
                                </button>
                              )}

                              <DraftThumb
                                src={item.imageSrc}
                                blob={item.imageBlob}
                                alt={item.name}
                                className="w-16 h-16"
                              />

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <h3 className="text-sm font-bold text-slate-900 truncate">
                                    {item.name}
                                  </h3>
                                  {isInactive && (
                                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 shrink-0">
                                      Hidden
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                                  {item.brand && (
                                    <>
                                      <span className="font-bold text-slate-700">{item.brand}</span>
                                      <span>&middot;</span>
                                    </>
                                  )}
                                  <span>{item.category}</span>
                                  {item.sku && (
                                    <>
                                      <span>&middot;</span>
                                      <span className="font-mono text-slate-700">SKU: {item.sku}</span>
                                    </>
                                  )}
                                  {item.size && (
                                    <>
                                      <span>&middot;</span>
                                      <span>Size: {item.size}</span>
                                    </>
                                  )}
                                  {item.photoCount > 1 && (
                                    <>
                                      <span>&middot;</span>
                                      <span className="font-semibold text-indigo-600 tabular-nums">
                                        {item.photoCount} photos
                                      </span>
                                    </>
                                  )}
                                </div>

                                {item.variants && item.variants.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1.5">
                                    {item.variants.map((v) => (
                                      <span
                                        key={v}
                                        className="text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 px-1.5 py-0.5 rounded"
                                      >
                                        {v}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center gap-3 mt-2">
                                  <span className="text-sm font-bold text-indigo-600 tabular-nums">
                                    {formatCurrency(item.price)}
                                  </span>

                                  <span
                                    className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-md ${
                                      isLowStock
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    Stock: {item.stock}
                                    {isLowStock ? ' (Low)' : ''}
                                  </span>
                                </div>
                                {productCosts[item.id] !== undefined && (
                                  <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-semibold tabular-nums">
                                    <span className="text-slate-500">
                                      Cost: {formatCurrency(productCosts[item.id])}
                                    </span>
                                    <span className="text-slate-300">&middot;</span>
                                    <span
                                      className={
                                        item.price - productCosts[item.id] >= 0
                                          ? 'text-emerald-700'
                                          : 'text-rose-600'
                                      }
                                    >
                                      Profit: {formatCurrency(item.price - productCosts[item.id])}
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-col gap-1.5 shrink-0">
                                {item.product && !item.draft && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleQuickToggleFeatured(item.product!)}
                                      title={
                                        item.product.featured
                                          ? 'Remove from Featured'
                                          : 'Mark as Featured'
                                      }
                                      aria-label={`Toggle featured for ${item.name}`}
                                      className={`min-h-[34px] min-w-[34px] p-1.5 rounded-xl border flex items-center justify-center transition ${
                                        item.product.featured
                                          ? 'bg-amber-50 border-amber-300 text-amber-600'
                                          : 'border-slate-200 text-slate-400 hover:text-amber-600 hover:border-amber-200'
                                      }`}
                                    >
                                      <Star
                                        className={`w-3.5 h-3.5 ${
                                          item.product.featured ? 'fill-amber-400' : ''
                                        }`}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleQuickToggleActive(item.product!)}
                                      title={
                                        item.product.active === false
                                          ? 'Show on Storefront'
                                          : 'Hide from Storefront'
                                      }
                                      aria-label={`Toggle visibility for ${item.name}`}
                                      className={`min-h-[34px] min-w-[34px] p-1.5 rounded-xl border flex items-center justify-center transition ${
                                        item.product.active === false
                                          ? 'bg-slate-200 border-slate-300 text-slate-700'
                                          : 'border-slate-200 text-slate-500 hover:text-indigo-600 hover:border-indigo-200'
                                      }`}
                                    >
                                      {item.product.active === false ? (
                                        <EyeOff className="w-3.5 h-3.5" />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5">
                                  {item.product && !item.draft && (
                                    <button
                                      type="button"
                                      onClick={() => duplicateProduct(item.product!)}
                                      title={`Duplicate ${item.name}`}
                                      aria-label={`Duplicate ${item.name}`}
                                      className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 flex items-center justify-center transition"
                                    >
                                      <Copy className="w-4 h-4" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      item.draft
                                        ? openEditDraft(item.draft)
                                        : item.product && openEditProduct(item.product)
                                    }
                                    aria-label={`Edit ${item.name}`}
                                    className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 flex items-center justify-center transition"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      item.draft
                                        ? handleDeleteDraft(item.draft.id)
                                        : item.product && handleDeleteProduct(item.product)
                                    }
                                    aria-label={`Delete ${item.name}`}
                                    className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center transition"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Status Badge & Live Upload Progress Bar on Every Product Card */}
                            <div className="pt-2.5 border-t border-slate-100 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <ProductStatusBadge
                                  status={item.syncStatus}
                                  progress={item.syncProgress}
                                  onRetry={
                                    item.syncStatus === 'failed'
                                      ? () => handleRetryDraft(item.id)
                                      : undefined
                                  }
                                />

                                {item.syncStatus === 'failed' && item.errorReason && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('sync')}
                                    className="text-[11px] font-semibold text-rose-700 hover:underline truncate max-w-[220px]"
                                    title={item.errorReason}
                                  >
                                    {item.errorReason}
                                  </button>
                                )}
                              </div>

                              {item.syncStatus === 'uploading' && (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] font-semibold text-sky-800">
                                    <span>
                                      Photo {Math.min(item.currentImageIndex + 1, item.photoCount)} of{' '}
                                      {item.photoCount}
                                    </span>
                                    <span className="tabular-nums">
                                      {Math.round(item.syncProgress)}%
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 bg-sky-100 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-sky-600 transition-all duration-200 rounded-full"
                                      style={{
                                        width: `${Math.max(4, Math.min(100, item.syncProgress))}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedProductIds.length > 0 && (
                    <div className="fixed bottom-20 lg:bottom-5 left-4 right-4 lg:left-72 z-40">
                      <div className="max-w-4xl mx-auto bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-xl border border-slate-700 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <CheckSquare className="w-4 h-4 text-indigo-400" />
                          <span>{selectedProductIds.length} product(s) selected</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={bulkProcessing}
                            onClick={() => void handleBulkSetActive(true)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition disabled:opacity-50"
                          >
                            Set Active
                          </button>
                          <button
                            type="button"
                            disabled={bulkProcessing}
                            onClick={() => void handleBulkSetActive(false)}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition disabled:opacity-50"
                          >
                            Set Inactive
                          </button>
                          <button
                            type="button"
                            disabled={bulkProcessing}
                            onClick={() => void handleBulkDeleteSelected()}
                            className={`px-3 py-1.5 rounded-lg text-white text-xs font-semibold transition disabled:opacity-50 ${
                              confirmBulkDelete
                                ? 'bg-rose-700 ring-2 ring-rose-300'
                                : 'bg-rose-600 hover:bg-rose-500'
                            }`}
                          >
                            {confirmBulkDelete ? 'Click Again to Delete' : 'Delete Selected'}
                          </button>
                          <button
                            type="button"
                            disabled={bulkProcessing}
                            onClick={() => {
                              setSelectedProductIds([]);
                              setConfirmBulkDelete(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ==================== CATEGORIES MANAGER ==================== */}
              {activeTab === 'categories' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <form
                    onSubmit={handleSaveCategory}
                    className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 self-start"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900">
                        {editingCategory ? 'Edit Category' : 'Add Category'}
                      </h2>
                      {editingCategory && (
                        <button
                          type="button"
                          onClick={resetCategoryForm}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Category Name *
                      </label>
                      <input
                        type="text"
                        value={catName}
                        onChange={(e) => setCatName(e.target.value)}
                        placeholder="e.g. Hair Care"
                        required
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Icon
                      </label>
                      <select
                        value={catIcon}
                        onChange={(e) => setCatIcon(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      >
                        {CATEGORY_ICON_OPTIONS.map((ic) => (
                          <option key={ic} value={ic}>
                            {ic}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Description
                      </label>
                      <textarea
                        rows={3}
                        value={catDesc}
                        onChange={(e) => setCatDesc(e.target.value)}
                        placeholder="Short category description..."
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingCategory}
                      className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {savingCategory
                          ? 'Saving...'
                          : editingCategory
                          ? 'Update Category'
                          : 'Add Category'}
                      </span>
                    </button>
                  </form>

                  <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden self-start">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="text-sm font-bold text-slate-900">
                        Categories ({firestoreCategories.length})
                      </h2>
                    </div>

                    {firestoreCategories.length === 0 ? (
                      <div className="p-8 text-center">
                        <Tag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-sm font-semibold text-slate-700">No categories yet</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Add a category on the left or load sample products from Products Manager.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {firestoreCategories.map((cat) => (
                          <div
                            key={cat.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {cat.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">
                                {cat.description || cat.slug}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditCategory(cat)}
                                aria-label={`Edit ${cat.name}`}
                                className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 flex items-center justify-center"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(cat)}
                                aria-label={`Delete ${cat.name}`}
                                className="min-h-[40px] min-w-[40px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-rose-600 flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ==================== BRANDS MANAGER ==================== */}
              {activeTab === 'brands' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <form
                    onSubmit={handleSaveBrandForm}
                    className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 self-start"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          {editingBrand || editingBrandDraft || editingBuiltinBrandName
                            ? 'Edit / Rename Brand'
                            : 'Add Brand'}
                        </h2>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Renaming updates linked products automatically. Logos auto-compress to &le;500px JPG.
                        </p>
                      </div>
                      {(editingBrand || editingBrandDraft || editingBuiltinBrandName) && (
                        <button
                          type="button"
                          onClick={resetBrandForm}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800 shrink-0"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Brand Name *
                      </label>
                      <input
                        type="text"
                        value={brandNameInput}
                        onChange={(e) => setBrandNameInput(e.target.value)}
                        placeholder="e.g. Samsung, Philips, Voyager (VGR)"
                        required
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          Brand Logo Image
                        </label>
                        <input
                          ref={brandLogoInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSelectBrandLogoFile(e.target.files)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={compressingBrandLogo}
                          onClick={() => brandLogoInputRef.current?.click()}
                          className="min-h-[36px] px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{compressingBrandLogo ? 'Optimizing...' : 'Upload Logo'}</span>
                        </button>
                      </div>

                      {brandLogoItem ? (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <DraftThumb
                              src={brandLogoItem.remoteUrl || brandLogoItem.thumbnailDataUrl}
                              blob={brandLogoItem.blob}
                              alt={brandNameInput || 'Brand logo'}
                              className="w-14 h-14 bg-white object-contain"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-800 truncate">
                                {brandLogoItem.name}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {brandLogoItem.sizeBytes > 0
                                  ? `${formatBytes(brandLogoItem.sizeBytes)} JPG`
                                  : 'Logo URL ready'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setBrandLogoItem(null)}
                            className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                            aria-label="Remove logo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => brandLogoInputRef.current?.click()}
                          className="w-full border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-xl p-4 text-center transition bg-slate-50/70 hover:bg-indigo-50/30"
                        >
                          <ImageIcon className="w-6 h-6 text-slate-400 mx-auto mb-1" />
                          <p className="text-xs font-semibold text-slate-700">
                            Click to choose Brand Logo
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Max 500px, max 150KB JPG &middot; Auto-uploads online
                          </p>
                        </button>
                      )}

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={brandLogoUrlInput}
                          onChange={(e) => setBrandLogoUrlInput(e.target.value)}
                          placeholder="Or paste logo URL (https://...)"
                          className="flex-1 min-h-[38px] px-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        <button
                          type="button"
                          onClick={handleApplyBrandLogoUrl}
                          className="min-h-[38px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition shrink-0"
                        >
                          Use URL
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Description (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={brandDescInput}
                        onChange={(e) => setBrandDescInput(e.target.value)}
                        placeholder="Short brand description..."
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingBrandForm || compressingBrandLogo}
                      className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl px-4 py-2.5 transition flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {compressingBrandLogo
                          ? 'Optimizing Logo...'
                          : savingBrandForm
                          ? 'Saving...'
                          : !isOnline
                          ? 'Save Brand Offline'
                          : editingBrand || editingBrandDraft || editingBuiltinBrandName
                          ? 'Update & Publish Brand'
                          : 'Add & Publish Brand'}
                      </span>
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-4">
                    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                        <h2 className="text-sm font-bold text-slate-900">
                          Store Brands ({brandDrafts.length + firestoreBrands.filter((b) => !brandDrafts.some((d) => d.id === b.id)).length})
                        </h2>
                        <span className="text-xs text-slate-500">
                          Synced with Storefront
                        </span>
                      </div>

                      {brandDrafts.length === 0 && firestoreBrands.length === 0 ? (
                        <div className="p-8 text-center">
                          <Award className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-semibold text-slate-700">No custom brand logos uploaded yet</p>
                          <p className="text-xs text-slate-500 mt-1">
                            Add a brand with logo on the left, or pick any default brand below to upload its logo.
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {brandDrafts.map((bd) => (
                            <div key={bd.id} className="p-4 space-y-2.5">
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <DraftThumb
                                    src={bd.logoItem?.remoteUrl || bd.logoItem?.thumbnailDataUrl || bd.brandData.logo}
                                    blob={bd.logoItem?.blob}
                                    alt={bd.brandData.name}
                                    className="w-12 h-12 bg-white"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-sm font-bold text-slate-900 truncate">
                                      {bd.brandData.name}
                                    </p>
                                    {bd.brandData.description && (
                                      <p className="text-xs text-slate-500 truncate mt-0.5">
                                        {bd.brandData.description}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => startEditBrandDraft(bd)}
                                    aria-label={`Edit ${bd.brandData.name}`}
                                    className="min-h-[38px] min-w-[38px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 flex items-center justify-center"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteBrandDraft(bd)}
                                    aria-label={`Delete ${bd.brandData.name}`}
                                    title={`Delete ${bd.brandData.name}`}
                                    className="min-h-[38px] min-w-[38px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-rose-600 flex items-center justify-center"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <ProductStatusBadge
                                  status={bd.syncStatus}
                                  progress={bd.progress}
                                  onRetry={bd.syncStatus === 'failed' ? () => handleRetryBrandDraft(bd.id) : undefined}
                                />
                                {bd.syncStatus === 'failed' && bd.errorReason && (
                                  <span className="text-[11px] font-semibold text-rose-700 truncate max-w-[220px]">
                                    {bd.errorReason}
                                  </span>
                                )}
                              </div>

                              {bd.syncStatus === 'uploading' && (
                                <div className="w-full h-1.5 bg-sky-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-sky-600 transition-all duration-200 rounded-full"
                                    style={{ width: `${Math.max(5, Math.min(100, bd.progress))}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          ))}

                          {firestoreBrands
                            .filter((b) => !brandDrafts.some((d) => d.id === b.id))
                            .map((brand) => (
                              <div key={brand.id} className="p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <BrandLogoMark
                                      brandName={brand.name}
                                      logoUrl={brand.logo}
                                      size="md"
                                      shape="rounded"
                                      className="w-12 h-12"
                                    />
                                    <div className="min-w-0">
                                      <p className="text-sm font-bold text-slate-900 truncate">
                                        {brand.name}
                                      </p>
                                      <p className="text-xs text-slate-500 truncate mt-0.5">
                                        {(() => {
                                          const count = getProductIdsByBrand(brand.name).length;
                                          const countLabel =
                                            count === 0
                                              ? 'No products'
                                              : `${count} product${count === 1 ? '' : 's'}`;
                                          return brand.description
                                            ? `${brand.description} · ${countLabel}`
                                            : `${brand.slug} · ${countLabel}`;
                                        })()}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => startEditBrand(brand)}
                                      aria-label={`Edit or rename ${brand.name}`}
                                      title={`Edit or rename ${brand.name}`}
                                      className="min-h-[38px] min-w-[38px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 flex items-center justify-center"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => requestDeleteBrand(brand)}
                                      aria-label={`Delete ${brand.name}`}
                                      title={`Delete ${brand.name}`}
                                      className="min-h-[38px] min-w-[38px] p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-rose-600 flex items-center justify-center"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>

                                <ProductStatusBadge status="published" progress={100} />
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    {/* Built-in Brands Management (Rename / Upload Logo / Delete) */}
                    {(() => {
                      const hiddenSet = new Set(
                        (firestoreSettings.hiddenBrands || []).map((b) => b.trim().toLowerCase())
                      );
                      const visibleBuiltins = DEFAULT_BRANDS.filter(
                        (def) =>
                          !hiddenSet.has(def.name.toLowerCase()) &&
                          !firestoreBrands.some(
                            (b) => b.name.trim().toLowerCase() === def.name.toLowerCase()
                          ) &&
                          !brandDrafts.some(
                            (d) => d.brandData.name.trim().toLowerCase() === def.name.toLowerCase()
                          )
                      );
                      const hiddenCount = (firestoreSettings.hiddenBrands || []).length;
                      return (
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                Built-in Brands ({visibleBuiltins.length})
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Edit to rename or upload a logo, or delete to hide from your store and sitemap.
                              </p>
                            </div>
                            {hiddenCount > 0 && (
                              <button
                                type="button"
                                onClick={handleRestoreHiddenBuiltinBrands}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 transition"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Restore Hidden ({hiddenCount})</span>
                              </button>
                            )}
                          </div>

                          {visibleBuiltins.length === 0 ? (
                            <p className="text-xs text-slate-500 py-2">
                              All built-in brands are either customized above or deleted.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {visibleBuiltins.map((def) => {
                                const linkedCount = getProductIdsByBrand(def.name).length;
                                return (
                                  <div
                                    key={def.name}
                                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <BrandLogoMark brandName={def.name} size="xs" />
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-slate-800 truncate">
                                          {def.name}
                                        </p>
                                        {linkedCount > 0 && (
                                          <p className="text-[11px] text-slate-500">
                                            {linkedCount} product{linkedCount === 1 ? '' : 's'}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => startEditBuiltinBrand(def.name)}
                                        aria-label={`Edit or rename ${def.name}`}
                                        title={`Edit or rename ${def.name}`}
                                        className="min-h-[32px] min-w-[32px] p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-indigo-600 flex items-center justify-center transition"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => requestDeleteBuiltinBrand(def.name)}
                                        aria-label={`Delete ${def.name}`}
                                        title={`Delete ${def.name}`}
                                        className="min-h-[32px] min-w-[32px] p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-rose-600 flex items-center justify-center transition"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {pendingDeleteBrand && (() => {
                    const targetName =
                      pendingDeleteBrand.kind === 'firestore'
                        ? pendingDeleteBrand.brand.name
                        : pendingDeleteBrand.name;
                    const linkedCount = getProductIdsByBrand(targetName).length;
                    return (
                      <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Delete brand ${targetName}`}
                        className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
                      >
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                              <Trash2 className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-slate-900">
                                Delete Brand &ldquo;{targetName}&rdquo;?
                              </h3>
                              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                {pendingDeleteBrand.kind === 'builtin'
                                  ? 'This built-in brand will be removed from your store filters, brand list, and sitemap. You can restore it later if needed.'
                                  : 'This brand will be permanently removed from your store, storefront filters, and sitemap.'}
                              </p>
                            </div>
                          </div>

                          {linkedCount > 0 && (
                            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={clearDeletedBrandFromProducts}
                                onChange={(e) => setClearDeletedBrandFromProducts(e.target.checked)}
                                className="mt-0.5 rounded border-amber-400 text-indigo-600 focus:ring-indigo-600"
                              />
                              <span className="text-xs text-amber-900 leading-relaxed">
                                Also remove &ldquo;{targetName}&rdquo; from{' '}
                                <strong>
                                  {linkedCount} linked product{linkedCount === 1 ? '' : 's'}
                                </strong>{' '}
                                so it does not keep appearing on the storefront.
                              </span>
                            </label>
                          )}

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              disabled={deletingBrand}
                              onClick={() => setPendingDeleteBrand(null)}
                              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-60"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deletingBrand}
                              onClick={handleConfirmDeleteBrand}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:opacity-60"
                            >
                              {deletingBrand ? 'Deleting...' : 'Delete Brand'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ==================== ORDERS LIST ==================== */}
              {activeTab === 'orders' && (
                <div className="space-y-4">
                  {unreadOrderIds.length > 0 && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-emerald-900">
                        {unreadOrderIds.length} new order{unreadOrderIds.length === 1 ? '' : 's'} received!
                      </span>
                      <button
                        type="button"
                        onClick={() => setUnreadOrderIds([])}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition"
                      >
                        Mark all read
                      </button>
                    </div>
                  )}

                  <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={orderSearch}
                          onChange={(e) => setOrderSearch(e.target.value)}
                          placeholder="Search by order #, customer name, phone, or city..."
                          className="w-full min-h-[42px] pl-10 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setOrderSoundEnabled((prev) => !prev)}
                        aria-pressed={orderSoundEnabled}
                        title={orderSoundEnabled ? 'Mute new order sound' : 'Unmute new order sound'}
                        className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition ${
                          orderSoundEnabled
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                            : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
                        }`}
                      >
                        {orderSoundEnabled ? (
                          <Volume2 className="w-4 h-4" />
                        ) : (
                          <VolumeX className="w-4 h-4" />
                        )}
                        <span>{orderSoundEnabled ? 'Sound On' : 'Muted'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportOrdersCsv}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition"
                      >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>Export CSV ({filteredOrders.length})</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {(['all', ...ORDER_STATUS_OPTIONS.map((s) => s.value)] as const).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setOrderStatusFilter(st)}
                            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap shrink-0 transition ${
                              orderStatusFilter === st
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {st}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {filteredOrders.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                      <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                      <h3 className="text-sm font-bold text-slate-900">No orders found</h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Orders submitted through the Customer Storefront checkout appear here in
                        real time.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredOrders.map((order) => {
                        const draft = getOrderDraft(order);
                        const isUnread = unreadOrderIds.includes(order.id);
                        const isDirty =
                          draft.paymentStatus !== order.paymentStatus ||
                          draft.courierName !== (order.courierName || '') ||
                          draft.trackingNumber !== (order.trackingNumber || '') ||
                          draft.adminNotes !== (order.adminNotes || '');

                        return (
                          <div
                            key={order.id}
                            className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3 transition ${
                              isUnread
                                ? 'border-emerald-400 ring-2 ring-emerald-100'
                                : 'border-slate-200'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-bold text-slate-900 tabular-nums">
                                  {order.orderNumber}
                                </span>
                                <span
                                  className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${getStatusBadgeClass(
                                    order.orderStatus
                                  )}`}
                                >
                                  {order.orderStatus}
                                </span>
                                <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                                  {order.paymentMethod.replace('_', ' ')}
                                </span>
                                <span className="text-slate-300">&middot;</span>
                                <span className="text-slate-500 tabular-nums">
                                  {new Date(order.createdAt).toLocaleString()}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setPrintableOrder(order)}
                                  aria-label={`Print summary for ${order.orderNumber}`}
                                  title="Print order summary"
                                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                                >
                                  <Printer className="w-3.5 h-3.5 text-indigo-600" />
                                  <span>Print Summary</span>
                                </button>

                                <select
                                  value={order.orderStatus}
                                  disabled={updatingOrderId === order.id}
                                  onChange={(e) =>
                                    handleOrderStatusChange(order.id, e.target.value as OrderStatus)
                                  }
                                  aria-label={`Status for ${order.orderNumber}`}
                                  className={`min-h-[38px] px-3 py-1.5 text-xs font-bold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 ${getStatusColorClass(
                                    order.orderStatus
                                  )}`}
                                >
                                  {ORDER_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteOrder(order)}
                                  aria-label={`Delete order ${order.orderNumber}`}
                                  className="min-h-[38px] min-w-[38px] p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div className="space-y-1.5">
                                <p className="font-bold text-sm text-slate-900">
                                  {order.customerName}
                                </p>
                                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                                  <a
                                    href={`tel:${order.customerPhone}`}
                                    className="inline-flex items-center gap-1 hover:text-indigo-600 font-medium"
                                  >
                                    <Phone className="w-3.5 h-3.5" />
                                    <span className="tabular-nums">{order.customerPhone}</span>
                                  </a>
                                  <a
                                    href={`https://wa.me/${formatWhatsAppTarget(order.customerPhone)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>WhatsApp</span>
                                  </a>
                                </div>
                                <p className="text-slate-600 flex items-start gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                                  <span>
                                    {order.shippingAddress?.address}
                                    {order.shippingAddress?.city
                                      ? `, ${order.shippingAddress.city}`
                                      : ''}
                                  </span>
                                </p>

                                {(order.transactionId || order.senderAccount) && (
                                  <div className="bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2 text-[11px] text-indigo-900 space-y-0.5">
                                    {order.transactionId && (
                                      <p>
                                        <span className="font-bold">TID / Ref:</span>{' '}
                                        <span className="font-mono">{order.transactionId}</span>
                                      </p>
                                    )}
                                    {order.senderAccount && (
                                      <p>
                                        <span className="font-bold">Sender:</span>{' '}
                                        {order.senderAccount}
                                      </p>
                                    )}
                                  </div>
                                )}

                                {order.customerNotes && (
                                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900">
                                    <span className="font-bold">Delivery Note:</span>{' '}
                                    {order.customerNotes}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5 md:text-right">
                                {order.items.map((item, idx) => (
                                  <div key={idx} className="text-slate-700">
                                    <span className="font-semibold tabular-nums">
                                      {item.quantity}x
                                    </span>{' '}
                                    {item.productName}
                                    {item.selectedVariant && (
                                      <span className="ml-1 inline-block text-[10px] font-bold bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">
                                        {item.selectedVariant}
                                      </span>
                                    )}{' '}
                                    <span className="text-slate-500 tabular-nums">
                                      ({formatCurrency(item.price * item.quantity)})
                                    </span>
                                  </div>
                                ))}
                                {order.discount > 0 && (
                                  <div className="text-emerald-700 font-semibold tabular-nums">
                                    Promo{order.promoCode ? ` (${order.promoCode})` : ''}: -
                                    {formatCurrency(order.discount)}
                                  </div>
                                )}
                                <div className="pt-1 text-slate-500 tabular-nums">
                                  Delivery:{' '}
                                  {order.shippingFee === 0
                                    ? 'FREE'
                                    : formatCurrency(order.shippingFee)}
                                </div>
                                <div className="text-sm font-bold text-indigo-600 tabular-nums">
                                  Total: {formatCurrency(order.total)}
                                </div>
                              </div>
                            </div>

                            {/* Payment Status, Courier Tracking & Internal Notes */}
                            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Payment Status
                                </label>
                                <select
                                  value={draft.paymentStatus}
                                  onChange={(e) =>
                                    updateOrderDraftField(order, {
                                      paymentStatus: e.target.value as PaymentStatus,
                                    })
                                  }
                                  className="w-full min-h-[36px] px-2.5 py-1 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                >
                                  <option value="pending">Pending</option>
                                  <option value="verification_pending">Verification Pending</option>
                                  <option value="paid">Paid</option>
                                  <option value="failed">Failed</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Courier Service
                                </label>
                                <input
                                  type="text"
                                  value={draft.courierName}
                                  onChange={(e) =>
                                    updateOrderDraftField(order, { courierName: e.target.value })
                                  }
                                  placeholder="e.g. TCS / Leopards / PostEx"
                                  className="w-full min-h-[36px] px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Tracking #
                                </label>
                                <input
                                  type="text"
                                  value={draft.trackingNumber}
                                  onChange={(e) =>
                                    updateOrderDraftField(order, {
                                      trackingNumber: e.target.value,
                                    })
                                  }
                                  placeholder="Consignment / Tracking ID"
                                  className="w-full min-h-[36px] px-2.5 py-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Admin Notes (Private)
                                </label>
                                <input
                                  type="text"
                                  maxLength={500}
                                  value={draft.adminNotes}
                                  onChange={(e) =>
                                    updateOrderDraftField(order, {
                                      adminNotes: e.target.value,
                                    })
                                  }
                                  placeholder="Internal note / dispatch memo"
                                  className="w-full min-h-[36px] px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                              </div>
                              <div>
                                <button
                                  type="button"
                                  disabled={!isDirty || updatingOrderId === order.id}
                                  onClick={() => void handleSaveOrderFulfillment(order)}
                                  className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>{isDirty ? 'Save Details' : 'Saved'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ==================== REVIEWS & NEWSLETTER SUBSCRIBERS ==================== */}
              {activeTab === 'reviews' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500">Customer Reviews</p>
                      <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                        {firestoreReviews.length}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500">Unanswered Q&amp;A</p>
                      <p
                        className={`text-2xl font-bold tabular-nums mt-1 ${
                          unansweredQuestionsCount > 0 ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      >
                        {unansweredQuestionsCount}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500">Store Rating Average</p>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-2xl font-bold text-amber-600 tabular-nums">
                          {firestoreReviews.length > 0 ? avgStoreRating.toFixed(1) : '—'}
                        </p>
                        <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-medium text-slate-500">Newsletter Subscribers</p>
                      <p className="text-2xl font-bold text-indigo-600 tabular-nums mt-1">
                        {newsletterSubscribers.length}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReviewsSubTab('reviews')}
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
                        reviewsSubTab === 'reviews'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Product Reviews ({firestoreReviews.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewsSubTab('questions')}
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
                        reviewsSubTab === 'questions'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Customer Q&amp;A ({firestoreQuestions.length})</span>
                      {unansweredQuestionsCount > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                            reviewsSubTab === 'questions'
                              ? 'bg-white text-indigo-700'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {unansweredQuestionsCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewsSubTab('subscribers')}
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition ${
                        reviewsSubTab === 'subscribers'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Users className="w-4 h-4" />
                      <span>Newsletter Subscribers ({newsletterSubscribers.length})</span>
                    </button>
                  </div>

                  {reviewsSubTab === 'reviews' ? (
                    <div className="space-y-4">
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={reviewSearch}
                            onChange={(e) => setReviewSearch(e.target.value)}
                            placeholder="Search by customer, product, or review text..."
                            className="w-full min-h-[40px] pl-10 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(['all', 5, 4, 3, 2, 1] as const).map((star) => (
                            <button
                              key={String(star)}
                              type="button"
                              onClick={() => setReviewStarFilter(star)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                reviewStarFilter === star
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {star === 'all' ? 'All Stars' : `${star}★`}
                            </button>
                          ))}
                        </div>
                      </div>

                      {filteredReviews.length === 0 ? (
                        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                          <MessageSquare className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-bold text-slate-900">No reviews found</p>
                          <p className="text-xs text-slate-500 mt-1">
                            Customer product reviews will appear here as soon as shoppers leave feedback.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {filteredReviews.map((rev) => {
                            const productObj = firestoreProducts.find((p) => p.id === rev.productId);
                            return (
                              <div
                                key={rev.id}
                                className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                              >
                                <div className="space-y-1.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-bold text-slate-900">
                                      {rev.reviewerName}
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                                      {Array.from({ length: 5 }).map((_, i) => (
                                        <Star
                                          key={i}
                                          className={`w-3.5 h-3.5 ${
                                            i < rev.rating
                                              ? 'fill-amber-400 text-amber-400'
                                              : 'text-slate-200'
                                          }`}
                                        />
                                      ))}
                                    </span>
                                    <span className="text-slate-300">&middot;</span>
                                    <span className="text-slate-500 tabular-nums">
                                      {new Date(rev.createdAt).toLocaleDateString()}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-indigo-600">
                                    Product: {productObj ? productObj.name : rev.productId}
                                  </p>
                                  <p className="text-xs text-slate-700 leading-relaxed">
                                    {rev.comment}
                                  </p>
                                  {Array.isArray(rev.photos) && rev.photos.length > 0 && (
                                    <div className="flex flex-wrap gap-2 pt-1.5">
                                      {rev.photos.slice(0, 3).map((photoUrl, photoIdx) => (
                                        <button
                                          key={`${rev.id}_admin_photo_${photoIdx}`}
                                          type="button"
                                          onClick={() => setPreviewReviewPhoto(photoUrl)}
                                          className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 hover:border-indigo-400 bg-slate-100 transition shrink-0"
                                          aria-label={`Preview review photo ${photoIdx + 1}`}
                                        >
                                          <MediaImg
                                            src={photoUrl}
                                            alt={`Review photo by ${rev.reviewerName}`}
                                            className="w-full h-full object-cover"
                                          />
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={deletingReviewId === rev.id}
                                  onClick={() => void handleDeleteReview(rev)}
                                  aria-label={`Delete review by ${rev.reviewerName}`}
                                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : reviewsSubTab === 'questions' ? (
                    <div className="space-y-3">
                      {firestoreQuestions.length === 0 ? (
                        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                          <MessageCircle className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-bold text-slate-900">
                            No customer questions yet
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            Shopper questions asked inside product views will appear here so you can reply.
                          </p>
                        </div>
                      ) : (
                        firestoreQuestions.map((qItem) => {
                          const productObj = firestoreProducts.find((p) => p.id === qItem.productId);
                          const draftValue = questionDrafts[qItem.id] ?? qItem.answer ?? '';
                          const isAnswered = Boolean(qItem.answer?.trim());
                          return (
                            <div
                              key={qItem.id}
                              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-bold text-slate-900">
                                      {qItem.askerName}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        isAnswered
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                                      }`}
                                    >
                                      {isAnswered ? 'Answered' : 'Needs Reply'}
                                    </span>
                                    <span className="text-slate-400 tabular-nums">
                                      {new Date(qItem.createdAt).toLocaleDateString()}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-indigo-600">
                                    Product: {productObj ? productObj.name : qItem.productId}
                                  </p>
                                  <p className="text-xs font-semibold text-slate-800 leading-relaxed">
                                    Q: {qItem.question}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={deletingQuestionId === qItem.id}
                                  onClick={() => void handleDeleteQuestion(qItem)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 self-start"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>

                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  maxLength={1000}
                                  value={draftValue}
                                  onChange={(e) =>
                                    setQuestionDrafts((prev) => ({
                                      ...prev,
                                      [qItem.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Type official store reply..."
                                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 resize-y"
                                />
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    disabled={savingQuestionId === qItem.id}
                                    onClick={() => void handleSaveQuestionAnswer(qItem)}
                                    className="min-h-[36px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    <span>
                                      {savingQuestionId === qItem.id
                                        ? 'Saving...'
                                        : isAnswered
                                        ? 'Update Answer'
                                        : 'Save Answer'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={subscriberSearch}
                            onChange={(e) => setSubscriberSearch(e.target.value)}
                            placeholder="Search subscriber emails..."
                            className="w-full min-h-[40px] pl-10 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleExportSubscribersCsv}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                          <span>Export Subscribers CSV</span>
                        </button>
                      </div>

                      {filteredSubscribers.length === 0 ? (
                        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                          <Mail className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-bold text-slate-900">
                            No newsletter subscribers yet
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            Email signups from the storefront footer will appear here automatically.
                          </p>
                        </div>
                      ) : (
                        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                          {filteredSubscribers.map((sub) => (
                            <div
                              key={sub.id}
                              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition"
                            >
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                  {sub.email}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  Joined {new Date(sub.createdAt).toLocaleString()}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={deletingSubscriberId === sub.id}
                                onClick={() => void handleDeleteSubscriber(sub)}
                                aria-label={`Remove ${sub.email}`}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {previewReviewPhoto && (
                    <div
                      onClick={() => setPreviewReviewPhoto(null)}
                      className="fixed inset-0 z-[80] bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-4"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Review photo preview"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewReviewPhoto(null)}
                        aria-label="Close review photo"
                        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
                      >
                        <X className="w-5 h-5" />
                      </button>
                      <MediaImg
                        src={previewReviewPhoto}
                        alt="Customer review photo enlarged"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain bg-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ==================== SYNC STATUS ==================== */}
              {activeTab === 'sync' && (
                <SyncStatusPage
                  isOnline={isOnline}
                  drafts={drafts}
                  brandDrafts={brandDrafts}
                  syncHistory={syncHistory}
                  publishedProducts={firestoreProducts}
                  publishedBrands={firestoreBrands}
                  isSyncing={isSyncingQueue}
                  onRetryDraft={handleRetryDraft}
                  onRetryBrandDraft={handleRetryBrandDraft}
                  onRetryAllFailed={handleRetryAllFailed}
                  onClearFailedQueue={handleClearFailedQueue}
                  onSyncPendingNow={handleSyncPendingNow}
                  onDeleteDraft={handleDeleteDraft}
                  onDeleteBrandDraft={handleDeleteBrandDraft}
                  onOpenDraftEdit={openEditDraft}
                  onOpenProductEdit={(p) => openEditProduct(p)}
                  onOpenBrandDraftEdit={(bd) => {
                    startEditBrandDraft(bd);
                    setActiveTab('brands');
                  }}
                  onOpenBrandEdit={(b) => {
                    startEditBrand(b);
                    setActiveTab('brands');
                  }}
                />
              )}

              {/* ==================== STORE SETTINGS ==================== */}
              {activeTab === 'settings' && (
                <form onSubmit={handleSaveSettings} className="space-y-6 max-w-3xl">
                  <OwnerInstallAppButton variant="card" />

                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                          <Megaphone className="w-4 h-4" />
                        </div>
                        <div>
                          <h2 className="text-base font-bold text-slate-900">
                            Top Announcement / Offer Bar
                          </h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Show a thin promo strip above the header on your storefront (e.g. Free Delivery above Rs. 5,000!).
                          </p>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none pt-1">
                        <input
                          type="checkbox"
                          checked={setAnnouncementEnabled}
                          onChange={(e) => setSetAnnouncementEnabled(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                        <span className="text-xs font-bold text-slate-700">
                          {setAnnouncementEnabled ? 'Enabled' : 'Off'}
                        </span>
                      </label>
                    </div>
                    <div>
                      <input
                        type="text"
                        maxLength={160}
                        value={setAnnouncementText}
                        onChange={(e) => setSetAnnouncementText(e.target.value)}
                        placeholder="e.g. Free delivery on orders above Rs. 5,000 — Same-day dispatch in Hyderabad!"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                      <p className="text-[11px] text-slate-400 mt-1 text-right tabular-nums">
                        {setAnnouncementText.length}/160
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Store Details &amp; Shipping</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Changes save directly to Firestore and update the Storefront header, footer,
                        checkout, and policy pages immediately.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Store Name *
                        </label>
                        <input
                          type="text"
                          value={setStoreName}
                          onChange={(e) => setSetStoreName(e.target.value)}
                          required
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          WhatsApp Number *
                        </label>
                        <input
                          type="text"
                          value={setWhatsapp}
                          onChange={(e) => setSetWhatsapp(e.target.value)}
                          placeholder="03193976872"
                          required
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Store Tagline
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={setStoreTagline}
                        onChange={(e) => setSetStoreTagline(e.target.value)}
                        placeholder="Short slogan shown on hero banner & footer"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Support Email *
                        </label>
                        <input
                          type="email"
                          maxLength={150}
                          value={setSupportEmail}
                          onChange={(e) => setSetSupportEmail(e.target.value)}
                          required
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Business Address
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={setBusinessAddress}
                          onChange={(e) => setSetBusinessAddress(e.target.value)}
                          placeholder="Hyderabad, Sindh, Pakistan"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Delivery Charges (PKR)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={setDeliveryCharges}
                          onChange={(e) => setSetDeliveryCharges(e.target.value)}
                          required
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Free Shipping Threshold (PKR)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={setFreeShippingAmount}
                          onChange={(e) => setSetFreeShippingAmount(e.target.value)}
                          required
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Estimated Delivery Time
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={setEstimatedDeliveryTime}
                          onChange={(e) => setSetEstimatedDeliveryTime(e.target.value)}
                          placeholder="Within 4 Days (Hyderabad Only)"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Dispatch Origin City
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={setDispatchOriginCity}
                          onChange={(e) => setSetDispatchOriginCity(e.target.value)}
                          placeholder="Hyderabad, Sindh"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Courier Partners
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={setCourierPartners}
                          onChange={(e) => setSetCourierPartners(e.target.value)}
                          placeholder="Local Express / TCS / Leopards"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Delivery Notes
                      </label>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={setDeliveryNotes}
                        onChange={(e) => setSetDeliveryNotes(e.target.value)}
                        placeholder="Delivery details shown in Shipping Policy & Checkout"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Store Logo (Upload from Device or Paste URL)
                      </label>
                      <input
                        ref={storeLogoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleSelectStoreLogoFile(e.target.files)}
                        className="hidden"
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        <ProductThumb src={setLogo} alt="Store logo preview" className="w-12 h-12" />
                        <button
                          type="button"
                          disabled={uploadingStoreLogo}
                          onClick={() => storeLogoInputRef.current?.click()}
                          className="min-h-[44px] px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                        >
                          <Upload className="w-4 h-4" />
                          <span>{uploadingStoreLogo ? 'Uploading...' : 'Upload Logo'}</span>
                        </button>
                        <input
                          type="text"
                          value={setLogo}
                          onChange={(e) => setSetLogo(e.target.value)}
                          placeholder="https://example.com/logo.png or uploaded media"
                          className="flex-1 min-w-[200px] min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Payment Accounts Configuration */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-slate-900">Payment Methods</h3>
                        <p className="text-xs text-slate-500">
                          Enable Cash on Delivery, EasyPaisa, JazzCash, or Bank Transfer on checkout.
                        </p>
                      </div>
                    </div>

                    {/* COD */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-sm font-bold text-slate-900">
                          Cash on Delivery (COD)
                        </span>
                        <input
                          type="checkbox"
                          checked={payCodEnabled}
                          onChange={(e) => setPayCodEnabled(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                      </label>
                      {payCodEnabled && (
                        <input
                          type="text"
                          value={payCodNotes}
                          onChange={(e) => setPayCodNotes(e.target.value)}
                          placeholder="COD handling notes shown to customers..."
                          className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      )}
                    </div>

                    {/* EasyPaisa */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-sm font-bold text-slate-900">EasyPaisa Wallet</span>
                        <input
                          type="checkbox"
                          checked={payEpEnabled}
                          onChange={(e) => setPayEpEnabled(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                      </label>
                      {payEpEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={payEpNumber}
                            onChange={(e) => setPayEpNumber(e.target.value)}
                            placeholder="EasyPaisa Mobile Number (e.g. 0345...)"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payEpTitle}
                            onChange={(e) => setPayEpTitle(e.target.value)}
                            placeholder="Account Title"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payEpInstructions}
                            onChange={(e) => setPayEpInstructions(e.target.value)}
                            placeholder="Customer payment instructions"
                            className="sm:col-span-2 w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                    </div>

                    {/* JazzCash */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-sm font-bold text-slate-900">JazzCash Wallet</span>
                        <input
                          type="checkbox"
                          checked={payJcEnabled}
                          onChange={(e) => setPayJcEnabled(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                      </label>
                      {payJcEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={payJcNumber}
                            onChange={(e) => setPayJcNumber(e.target.value)}
                            placeholder="JazzCash Mobile Number (e.g. 0300...)"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payJcTitle}
                            onChange={(e) => setPayJcTitle(e.target.value)}
                            placeholder="Account Title"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payJcInstructions}
                            onChange={(e) => setPayJcInstructions(e.target.value)}
                            placeholder="Customer payment instructions"
                            className="sm:col-span-2 w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                    </div>

                    {/* Bank Transfer */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                          <Landmark className="w-4 h-4 text-slate-500" />
                          <span>Bank Transfer / IBAN</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={payBankEnabled}
                          onChange={(e) => setPayBankEnabled(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                      </label>
                      {payBankEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={payBankName}
                            onChange={(e) => setPayBankName(e.target.value)}
                            placeholder="Bank Name (e.g. Meezan Bank / HBL)"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payBankTitle}
                            onChange={(e) => setPayBankTitle(e.target.value)}
                            placeholder="Account Title"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payBankNumber}
                            onChange={(e) => setPayBankNumber(e.target.value)}
                            placeholder="Account Number"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payBankIban}
                            onChange={(e) => setPayBankIban(e.target.value)}
                            placeholder="IBAN (Optional)"
                            className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                          <input
                            type="text"
                            value={payBankInstructions}
                            onChange={(e) => setPayBankInstructions(e.target.value)}
                            placeholder="Customer transfer instructions"
                            className="sm:col-span-2 w-full min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Promo Codes Manager */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <Percent className="w-4 h-4" />
                      </span>
                      <div>
                        <h3 className="text-base font-bold text-slate-900">Promo &amp; Discount Codes</h3>
                        <p className="text-xs text-slate-500">
                          Create percentage or fixed PKR coupons that customers can apply at checkout.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                      <input
                        type="text"
                        value={newPromoCode}
                        onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                        placeholder="Code (e.g. EID10)"
                        className="sm:col-span-2 min-h-[40px] px-3 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                      />
                      <select
                        value={newPromoType}
                        onChange={(e) =>
                          setNewPromoType(e.target.value === 'fixed' ? 'fixed' : 'percent')
                        }
                        className="min-h-[40px] px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                      >
                        <option value="percent">% Off</option>
                        <option value="fixed">PKR Off</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={newPromoValue}
                        onChange={(e) => setNewPromoValue(e.target.value)}
                        placeholder={newPromoType === 'percent' ? 'e.g. 10' : 'e.g. 500'}
                        className="min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        value={newPromoMinOrder}
                        onChange={(e) => setNewPromoMinOrder(e.target.value)}
                        placeholder="Min Order (0)"
                        className="min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                      />
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={handleAddPromoCode}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Promo Code</span>
                      </button>
                    </div>

                    {promoCodes.length > 0 && (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                        {promoCodes.map((promo) => (
                          <div
                            key={promo.code}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/50"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded">
                                {promo.code}
                              </span>
                              <span className="font-semibold text-indigo-700">
                                {promo.type === 'percent'
                                  ? `${promo.value}% OFF`
                                  : `${formatCurrency(promo.value)} OFF`}
                              </span>
                              {promo.minOrder ? (
                                <span className="text-slate-500">
                                  Min {formatCurrency(promo.minOrder)}
                                </span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleTogglePromoCode(promo.code)}
                                className={`px-2.5 py-1 rounded-lg font-semibold ${
                                  promo.active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {promo.active ? 'Active' : 'Paused'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemovePromoCode(promo.code)}
                                aria-label={`Delete promo ${promo.code}`}
                                className="p-1.5 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="min-h-[48px] px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingSettings ? 'Saving Settings...' : 'Save All Settings'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Quick Add Floating Action Button (Dashboard & Products) */}
      {(activeTab === 'dashboard' || activeTab === 'products') && (
        <button
          type="button"
          onClick={openAddProduct}
          aria-label="Add new product"
          style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
          className="lg:hidden fixed right-4 z-30 h-12 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 inline-flex items-center gap-1.5 transition"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      )}

      {/* Mobile Fixed 5-Slot Native App Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Admin Navigation"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5"
      >
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'products', label: 'Products', icon: Package },
            { id: 'orders', label: 'Orders', icon: ShoppingBag },
            { id: 'sync', label: 'Sync', icon: UploadCloud },
          ] as { id: AdminTab; label: string; icon: React.ComponentType<any> }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id && !isMobileMoreOpen;
          const pendingOrdersCount =
            item.id === 'orders'
              ? orders.filter((o) => o.orderStatus === 'pending').length
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setIsMobileMoreOpen(false);
                setActiveTab(item.id);
              }}
              className={`relative h-16 min-h-[56px] px-1 flex flex-col items-center justify-center gap-1 transition ${
                active ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'orders' && pendingOrdersCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 bg-indigo-600 text-white text-[9px] font-bold px-1 rounded-full leading-tight tabular-nums">
                    {pendingOrdersCount}
                  </span>
                )}
                {item.id === 'products' && lowStockProducts.length > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-rose-600 text-white text-[9px] font-bold px-1 rounded-full leading-tight tabular-nums">
                    {lowStockProducts.length}
                  </span>
                )}
                {item.id === 'sync' && pendingSyncCount > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2 text-[9px] font-bold px-1 rounded-full leading-tight tabular-nums ${
                      hasFailedDrafts
                        ? 'bg-rose-600 text-white'
                        : hasUploadingDrafts
                        ? 'bg-sky-600 text-white'
                        : 'bg-amber-400 text-amber-950'
                    }`}
                  >
                    {pendingSyncCount}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                {item.label}
              </span>
              {active && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-indigo-600" />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setIsMobileMoreOpen((prev) => !prev)}
          className={`relative h-16 min-h-[56px] px-1 flex flex-col items-center justify-center gap-1 transition ${
            isMobileMoreOpen || ['categories', 'brands', 'reviews', 'settings'].includes(activeTab)
              ? 'text-indigo-600'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
            More
          </span>
          {['categories', 'brands', 'reviews', 'settings'].includes(activeTab) && (
            <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-indigo-600" />
          )}
        </button>
      </nav>

      {/* Mobile "More" Slide-Up App Sheet */}
      {isMobileMoreOpen && (
        <div
          onClick={() => setIsMobileMoreOpen(false)}
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
            className="w-full bg-white rounded-t-3xl border-t border-slate-200 p-4 space-y-3 shadow-2xl"
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto" />
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/owner-icon-192.png?v=3"
                  alt="Aeri Owner"
                  className="w-9 h-9 rounded-xl border border-slate-200 bg-white object-contain shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {firestoreSettings.storeName || 'Aeri Store'} Owner
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{fbUser.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMoreOpen(false)}
                aria-label="Close menu"
                className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'categories', label: 'Categories', icon: Tag },
                  { id: 'brands', label: 'Brands', icon: Award },
                  { id: 'reviews', label: 'Reviews & Subs', icon: MessageSquare },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as { id: AdminTab; label: string; icon: React.ComponentType<any> }[]
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setIsMobileMoreOpen(false);
                    }}
                    className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2.5 transition ${
                      active
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <OwnerInstallAppButton variant="menu" />

            <button
              type="button"
              onClick={() => {
                setIsMobileMoreOpen(false);
                void handleLogout();
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {isProductModalOpen && (
        <div
          onClick={() => setIsProductModalOpen(false)}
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
            style={{
              maxHeight: '90vh',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              WebkitOverflowScrolling: 'touch',
            }}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg p-5 sm:p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setIsProductModalOpen(false);
                }}
                className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product Name *
                </label>
                <input
                  type="text"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="e.g. Professional Hair Trimmer"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Price (PKR) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Old Price (Optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={prodOldPrice}
                    onChange={(e) => setProdOldPrice(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-700 mb-1.5">
                    Cost Price (Private)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={prodCostPrice}
                    onChange={(e) => setProdCostPrice(e.target.value)}
                    placeholder="Only you see this"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-emerald-300 bg-emerald-50/40 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 tabular-nums"
                  />
                </div>
              </div>
              {prodPrice.trim() !== '' && prodCostPrice.trim() !== '' && (
                <p className="text-[11px] font-bold text-emerald-700 -mt-2 tabular-nums">
                  Est. profit per unit: {formatCurrency(Number(prodPrice) - Number(prodCostPrice))}
                  {Number(prodPrice) > 0
                    ? ` (${Math.round(((Number(prodPrice) - Number(prodCostPrice)) / Number(prodPrice)) * 100)}% margin)`
                    : ''}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Stock *
                  </label>
                  <input
                    ref={stockInputRef}
                    type="number"
                    min={0}
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    SKU (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    placeholder="e.g. VGR-099"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Size (Optional)
                  </label>
                  <input
                    type="text"
                    value={prodSize}
                    onChange={(e) => setProdSize(e.target.value)}
                    placeholder="e.g. Standard, M"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Variants / Colors / Editions (Optional, comma separated)
                </label>
                <input
                  type="text"
                  value={prodVariantsInput}
                  onChange={(e) => setProdVariantsInput(e.target.value)}
                  placeholder="e.g. Matte Black, Silver, Gold"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Category *
                  </label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    {Array.from(
                      new Set([
                        ...firestoreCategories.map((c) => c.name),
                        ...STARTER_CATEGORIES.map((c) => c.name),
                        ...(prodCategory ? [prodCategory] : []),
                      ])
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Select Brand
                  </label>
                  <div className="flex items-center gap-2">
                    {!isAddingNewBrand && prodBrand && (() => {
                      const bDef = getBrandDefinition(prodBrand, firestoreBrands);
                      return (
                        <BrandLogoMark
                          brandName={bDef.name}
                          logoUrl={bDef.logo}
                          size="sm"
                          shape="rounded"
                        />
                      );
                    })()}
                    <select
                      value={isAddingNewBrand ? '__add_new__' : prodBrand}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__add_new__') {
                          setIsAddingNewBrand(true);
                          setNewBrandName('');
                        } else {
                          setIsAddingNewBrand(false);
                          setProdBrand(val);
                        }
                      }}
                      className="flex-1 min-h-[44px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      <option value="">Select Brand</option>
                      {availableBrands.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                      <option value="__add_new__">+ Add New Brand</option>
                    </select>
                  </div>
                </div>
              </div>

              {isAddingNewBrand && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 space-y-2">
                  <label className="block text-xs font-bold text-indigo-900">
                    New Brand Name
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newBrandName}
                      onChange={(e) => setNewBrandName(e.target.value)}
                      placeholder="e.g. Dyson, Xiaomi, Sony..."
                      className="flex-1 min-w-[160px] min-h-[40px] px-3 py-1.5 text-sm bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    <button
                      type="button"
                      disabled={savingBrand}
                      onClick={handleConfirmNewBrand}
                      className="min-h-[40px] px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition disabled:opacity-60"
                    >
                      {savingBrand ? 'Adding...' : 'Add Brand'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingNewBrand(false);
                        setNewBrandName('');
                      }}
                      className="min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Product Images * ({prodDraftImages.length} selected)
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Auto-compressed to &le;800px JPG (&le;200KB). Works offline too. Drag to reorder.
                    </p>
                  </div>

                  <input
                    ref={imageFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => handleSelectImageFiles(e.target.files)}
                    className="hidden"
                  />

                  <button
                    type="button"
                    disabled={compressingImages}
                    onClick={() => imageFileInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {compressingImages ? compressProgressText || 'Optimizing...' : 'Add Images'}
                    </span>
                  </button>
                </div>

                {prodDraftImages.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {prodDraftImages.map((imgItem, idx) => (
                      <div
                        key={imgItem.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedImageIndex(idx);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverImageIndex !== idx) {
                            setDragOverImageIndex(idx);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedImageIndex !== null && draggedImageIndex !== idx) {
                            reorderProductImages(draggedImageIndex, idx);
                          }
                          setDraggedImageIndex(null);
                          setDragOverImageIndex(null);
                        }}
                        onDragEnd={() => {
                          setDraggedImageIndex(null);
                          setDragOverImageIndex(null);
                        }}
                        className={`bg-slate-50 border rounded-xl p-2 flex flex-col gap-1.5 cursor-grab active:cursor-grabbing transition ${
                          dragOverImageIndex === idx
                            ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40'
                            : idx === 0
                            ? 'border-indigo-300'
                            : 'border-slate-200'
                        } ${draggedImageIndex === idx ? 'opacity-50' : ''}`}
                      >
                        <div className="relative aspect-square rounded-lg overflow-hidden bg-white border border-slate-200">
                          <DraftThumb
                            src={imgItem.remoteUrl || imgItem.thumbnailDataUrl}
                            blob={imgItem.blob}
                            alt={`Product image ${idx + 1}`}
                            className="w-full h-full rounded-none border-0"
                          />
                          {idx === 0 && (
                            <span className="absolute top-1.5 left-1.5 bg-indigo-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs">
                              Main
                            </span>
                          )}
                          {imgItem.sizeBytes > 0 && (
                            <span className="absolute bottom-1.5 left-1.5 bg-slate-900/80 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums">
                              {formatBytes(imgItem.sizeBytes)} JPG
                            </span>
                          )}
                          <span
                            title="Drag to reorder"
                            className="absolute top-1.5 right-1.5 bg-white/90 text-slate-500 p-1 rounded-md border border-slate-200"
                          >
                            <GripVertical className="w-3 h-3" />
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => reorderProductImages(idx, idx - 1)}
                              aria-label="Move image left"
                              title="Move left"
                              className="p-1 rounded-md text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === prodDraftImages.length - 1}
                              onClick={() => reorderProductImages(idx, idx + 1)}
                              aria-label="Move image right"
                              title="Move right"
                              className="p-1 rounded-md text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleRemoveProductImage(idx)}
                              title="Remove photo"
                              className="p-1 rounded-md text-rose-600 hover:bg-rose-50 inline-flex items-center transition"
                              aria-label="Remove photo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => imageFileInputRef.current?.click()}
                    className="w-full border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-xl p-5 text-center transition bg-slate-50/70 hover:bg-indigo-50/30"
                  >
                    <ImageIcon className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
                    <p className="text-xs font-semibold text-slate-700">
                      Click &quot;Add Images&quot; to select 1 or more photos (works offline too)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Auto-compressed to max 800px JPG (&le;200KB)
                    </p>
                  </button>
                )}

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Or Paste Image URL (publishes immediately without Storage upload)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddImageUrl();
                        }
                      }}
                      placeholder="https://example.com/product-photo.jpg"
                      className="flex-1 min-h-[40px] px-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                    <button
                      type="button"
                      onClick={handleAddImageUrl}
                      className="min-h-[40px] px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition shrink-0"
                    >
                      Add URL
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={prodDescription}
                  onChange={(e) => setProdDescription(e.target.value)}
                  placeholder="Short product description..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                  <span className="text-xs font-semibold text-slate-800">Featured Product</span>
                  <input
                    type="checkbox"
                    checked={prodFeatured}
                    onChange={(e) => setProdFeatured(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                  <span className="text-xs font-semibold text-slate-800">
                    Visible on Storefront (Active)
                  </span>
                  <input
                    type="checkbox"
                    checked={prodActive}
                    onChange={(e) => setProdActive(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                </label>
              </div>

              {/* Product Specifications Key-Value Editor */}
              <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/70">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Specifications (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setProdSpecsRows((prev) =>
                        prev.length >= 25 ? prev : [...prev, { key: '', value: '' }]
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-indigo-700 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Spec</span>
                  </button>
                </div>

                {prodSpecsRows.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    e.g. Battery: 2000mAh, Warranty: 6 Months, Charging: Type-C
                  </p>
                ) : (
                  <div className="space-y-2">
                    {prodSpecsRows.map((row, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={60}
                          value={row.key}
                          onChange={(e) =>
                            setProdSpecsRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                            )
                          }
                          placeholder="Spec (e.g. Battery)"
                          className="w-2/5 min-h-[36px] px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        <input
                          type="text"
                          maxLength={120}
                          value={row.value}
                          onChange={(e) =>
                            setProdSpecsRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                            )
                          }
                          placeholder="Value (e.g. 2000mAh)"
                          className="flex-1 min-h-[36px] px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProdSpecsRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove spec row"
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsProductModalOpen(false);
                  }}
                  className="min-h-[44px] px-4 border border-slate-300 text-slate-700 text-sm font-semibold rounded-xl hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingProduct || compressingImages}
                  onClick={() => void submitProductForm(true)}
                  className="min-h-[44px] px-4 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-sm font-semibold rounded-xl transition flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Package className="w-4 h-4" />
                  <span>Publish Without Photo</span>
                </button>
                <button
                  type="submit"
                  disabled={savingProduct || compressingImages}
                  className="flex-1 min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {compressingImages
                      ? 'Optimizing...'
                      : savingProduct
                      ? 'Saving...'
                      : !isOnline
                      ? 'Save Offline Draft'
                      : 'Save & Publish'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PrintableOrderSummary
        order={printableOrder}
        settings={firestoreSettings}
        onClose={() => setPrintableOrder(null)}
      />
    </div>
  );
};
