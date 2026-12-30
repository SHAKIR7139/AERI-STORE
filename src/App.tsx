import React, { useState, useEffect, useMemo, useRef } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, OWNER_EMAIL } from './firebase';
import {
  Product,
  ProductReview,
  ProductQuestion,
  Category,
  Brand,
  Order,
  CartItem,
  User,
  StoreSettings,
} from './types';
import { DEFAULT_STORE_SETTINGS } from './data/initialData';
import {
  subscribeProducts,
  subscribeCategories,
  subscribeBrands,
  subscribeReviews,
  subscribeProductQuestions,
  submitProductReview,
  submitProductQuestion,
  subscribeNewsletter,
  subscribeStoreSettings,
  subscribeMyOrders,
  subscribeOrdersByIds,
} from './services/storeService';
import {
  fetchServerPublicState,
  mergeCatalogProducts,
  mergeCatalogCategories,
  mergeStoreSettings,
  ServerPublicState,
} from './utils/storeSync';
import { trackMetaAddToCart, trackMetaInitiateCheckout } from './utils/metaPixel';
import { syncDocumentFavicon } from './utils/faviconSync';
import {
  applyHomeSeo,
  applyPolicySeo,
  applyCategorySeo,
  applyBrandSeo,
  applyCheckoutSeo,
} from './utils/seo';
import { Navbar } from './components/Navbar';
import { Storefront } from './components/Storefront';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutPage } from './components/CheckoutPage';
import { AuthModal } from './components/AuthModal';
import { MyOrdersModal } from './components/MyOrdersModal';
import { TrackOrderModal } from './components/TrackOrderModal';
import { UserProfileModal } from './components/UserProfileModal';
import { WishlistModal } from './components/WishlistModal';
import { StorePoliciesPage, StoreInfoSection } from './components/StorePoliciesPage';
import { FloatingWhatsAppButton } from './components/WhatsAppButton';
import { BackToTopButton } from './components/BackToTopButton';
import { AeriStoreLogo } from './components/AeriStoreLogo';
import { StoreInstallButton } from './components/StoreInstallButton';
import { CheckCircle2 } from 'lucide-react';

const HASH_TO_POLICY: Record<string, StoreInfoSection> = {
  '#about': 'about',
  '#shipping-policy': 'shipping',
  '#return-policy': 'returns',
  '#privacy-policy': 'privacy',
  '#terms': 'terms',
  '#faq': 'faq',
};

const POLICY_TO_HASH: Record<StoreInfoSection, string> = {
  about: '#about',
  shipping: '#shipping-policy',
  returns: '#return-policy',
  privacy: '#privacy-policy',
  terms: '#terms',
  faq: '#faq',
};

const VALID_POLICY_PAGES = new Set<StoreInfoSection>([
  'about',
  'shipping',
  'returns',
  'privacy',
  'terms',
  'faq',
]);

function slugifySeoParam(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function CustomerStorefrontApp() {
  const initialQueryParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const rawPageParam = initialQueryParams?.get('page')?.trim().toLowerCase() || '';
  const initialQueryPolicy = VALID_POLICY_PAGES.has(rawPageParam as StoreInfoSection)
    ? (rawPageParam as StoreInfoSection)
    : undefined;
  const initialHashSection =
    typeof window !== 'undefined' ? HASH_TO_POLICY[window.location.hash] : undefined;
  const initialPolicySection = initialQueryPolicy || initialHashSection;

  const [currentView, setCurrentView] = useState<'storefront' | 'checkout' | 'policy'>(
    initialPolicySection ? 'policy' : 'storefront'
  );
  const [policySection, setPolicySection] = useState<StoreInfoSection>(
    initialPolicySection || 'shipping'
  );

  const [searchQuery, setSearchQuery] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('search') || '';
  });
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedBrand, setSelectedBrand] = useState('all');
  const appliedInitialCategoryRef = useRef(false);
  const appliedInitialBrandRef = useRef(false);

  const [firestoreProducts, setFirestoreProducts] = useState<Product[]>([]);
  const [firestoreCategories, setFirestoreCategories] = useState<Category[]>([]);
  const [firestoreBrands, setFirestoreBrands] = useState<Brand[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [questions, setQuestions] = useState<ProductQuestion[]>([]);
  const [firestoreSettings, setFirestoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [serverPublic, setServerPublic] = useState<ServerPublicState | null>(null);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authOrders, setAuthOrders] = useState<Order[]>([]);
  const [trackedOrders, setTrackedOrders] = useState<Order[]>([]);
  const [trackedOrderIds, setTrackedOrderIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aeri_my_order_ids_v1');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('aeri_cart_v3');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aeri_wishlist_v1');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isMyOrdersOpen, setIsMyOrdersOpen] = useState(false);
  const [isTrackOrderOpen, setIsTrackOrderOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [cartToast, setCartToast] = useState<string | null>(null);
  const cartToastTimerRef = useRef<number | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterStatus, setNewsletterStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Sync cart
  useEffect(() => {
    localStorage.setItem('aeri_cart_v3', JSON.stringify(cartItems));
  }, [cartItems]);

  // Sync locally tracked order IDs
  useEffect(() => {
    try {
      localStorage.setItem('aeri_my_order_ids_v1', JSON.stringify(trackedOrderIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [trackedOrderIds]);

  // Sync wishlist IDs in localStorage
  useEffect(() => {
    try {
      localStorage.setItem('aeri_wishlist_v1', JSON.stringify(wishlistIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [wishlistIds]);

  // Firebase Auth listener (Preserved Login System)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setAuthOrders([]);
        setAuthReady(true);
        return;
      }

      let isAdmin =
        fbUser.emailVerified &&
        fbUser.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();

      if (!isAdmin && fbUser.emailVerified) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
          if (adminSnap.exists()) isAdmin = true;
        } catch {
          // Not an admin
        }
      }

      setCurrentUser({
        id: fbUser.uid,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Customer',
        email: fbUser.email || '',
        role: isAdmin ? 'admin' : 'customer',
        emailVerified: fbUser.emailVerified,
        avatar: fbUser.photoURL || undefined,
      });
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  // Live Firestore & Backend Store Sync
  useEffect(() => {
    const syncPublicState = async () => {
      const data = await fetchServerPublicState();
      if (data) setServerPublic(data);
    };

    syncPublicState();
    const onFocus = () => {
      syncPublicState();
    };
    window.addEventListener('focus', onFocus);

    const unsubProducts = subscribeProducts(setFirestoreProducts);
    const unsubCategories = subscribeCategories(setFirestoreCategories);
    const unsubBrands = subscribeBrands(setFirestoreBrands);
    const unsubReviews = subscribeReviews(setReviews);
    const unsubQuestions = subscribeProductQuestions(setQuestions);
    const unsubSettings = subscribeStoreSettings(setFirestoreSettings);

    return () => {
      window.removeEventListener('focus', onFocus);
      unsubProducts();
      unsubCategories();
      unsubBrands();
      unsubReviews();
      unsubQuestions();
      unsubSettings();
    };
  }, []);

  const settings = useMemo(
    () => mergeStoreSettings(firestoreSettings, serverPublic),
    [firestoreSettings, serverPublic]
  );

  const products = useMemo(() => {
    const rawProducts = mergeCatalogProducts(firestoreProducts, serverPublic, settings);
    const statsByProduct = new Map<string, { sum: number; count: number }>();
    for (const review of reviews) {
      if (!review.productId) continue;
      const entry = statsByProduct.get(review.productId) || { sum: 0, count: 0 };
      entry.sum += Math.min(5, Math.max(1, Number(review.rating || 0)));
      entry.count += 1;
      statsByProduct.set(review.productId, entry);
    }
    return rawProducts.map((product) => {
      const stats = statsByProduct.get(product.id);
      const count = stats ? stats.count : 0;
      const averageRating = count > 0 ? Math.round((stats!.sum / count) * 10) / 10 : 0;
      return {
        ...product,
        rating: averageRating,
        reviewsCount: count,
      };
    });
  }, [firestoreProducts, serverPublic, settings, reviews]);

  const categories = useMemo(
    () => mergeCatalogCategories(firestoreCategories, serverPublic),
    [firestoreCategories, serverPublic]
  );

  // Resolve initial ?category=<slugOrName> once catalog categories load
  useEffect(() => {
    if (appliedInitialCategoryRef.current || typeof window === 'undefined') return;
    const rawCat = new URLSearchParams(window.location.search).get('category')?.trim();
    if (!rawCat) {
      appliedInitialCategoryRef.current = true;
      return;
    }
    const target = rawCat.toLowerCase();
    const targetSlug = slugifySeoParam(rawCat);
    const match = categories.find(
      (c) =>
        c.name.trim().toLowerCase() === target ||
        (c.slug || '').trim().toLowerCase() === targetSlug ||
        slugifySeoParam(c.name) === targetSlug
    );
    if (match) {
      setSelectedCategory(match.name);
      appliedInitialCategoryRef.current = true;
    }
  }, [categories]);

  // Resolve initial ?brand=<slugOrName> once brands/products load
  useEffect(() => {
    if (appliedInitialBrandRef.current || typeof window === 'undefined') return;
    const rawBrand = new URLSearchParams(window.location.search).get('brand')?.trim();
    if (!rawBrand) {
      appliedInitialBrandRef.current = true;
      return;
    }
    const target = rawBrand.toLowerCase();
    const targetSlug = slugifySeoParam(rawBrand);
    const hiddenSet = new Set(
      (settings.hiddenBrands || []).map((b) => b.trim().toLowerCase())
    );
    const fbMatch = firestoreBrands.find(
      (b) =>
        !hiddenSet.has(b.name.trim().toLowerCase()) &&
        (b.name.trim().toLowerCase() === target ||
          (b.slug || '').trim().toLowerCase() === targetSlug ||
          slugifySeoParam(b.name) === targetSlug)
    );
    if (fbMatch) {
      setSelectedBrand(fbMatch.name);
      appliedInitialBrandRef.current = true;
      return;
    }
    const prodMatch = products.find((p) => {
      const b = (p.brand || '').trim();
      return (
        b &&
        !hiddenSet.has(b.toLowerCase()) &&
        (b.toLowerCase() === target || slugifySeoParam(b) === targetSlug)
      );
    });
    if (prodMatch?.brand) {
      setSelectedBrand(prodMatch.brand);
      appliedInitialBrandRef.current = true;
    }
  }, [firestoreBrands, products, settings.hiddenBrands]);

  // Sync browser page title, favicon & view-level SEO metadata
  useEffect(() => {
    void syncDocumentFavicon(settings.logo);
    if (currentView === 'checkout') {
      applyCheckoutSeo(settings);
      return;
    }
    if (currentView === 'policy') {
      const policyMeta: Record<StoreInfoSection, { title: string; desc: string }> = {
        about: {
          title: 'About Us',
          desc: `Learn about ${settings.storeName || 'Aeri Store'} — original trimmers, shavers, straighteners, LED torches and smart gadgets in Hyderabad.`,
        },
        shipping: {
          title: 'Shipping Policy',
          desc: `Fast local delivery in Hyderabad with Cash on Delivery and free shipping details from ${settings.storeName || 'Aeri Store'}.`,
        },
        returns: {
          title: 'Return & Warranty Policy',
          desc: '7-day checking warranty with replacement or refund within 2 days at Aeri Store.',
        },
        privacy: {
          title: 'Privacy Policy',
          desc: 'How Aeri Store protects your personal information, order data, and browser preferences.',
        },
        terms: {
          title: 'Terms & Conditions',
          desc: 'Terms of service, pricing, delivery, and order policies for shopping at Aeri Store.',
        },
        faq: {
          title: 'Frequently Asked Questions',
          desc: 'Answers about delivery times, shipping fees, Cash on Delivery, tracking, and 7-day warranty at Aeri Store.',
        },
      };
      const meta = policyMeta[policySection];
      applyPolicySeo(meta.title, meta.desc, policySection, settings);
      return;
    }
    if (selectedCategory !== 'all') {
      const matchedCat = categories.find(
        (c) => c.name.trim().toLowerCase() === selectedCategory.trim().toLowerCase()
      );
      applyCategorySeo(
        matchedCat?.name || selectedCategory,
        matchedCat?.slug || slugifySeoParam(selectedCategory),
        settings
      );
      return;
    }
    if (selectedBrand !== 'all') {
      const matchedBrand = firestoreBrands.find(
        (b) => b.name.trim().toLowerCase() === selectedBrand.trim().toLowerCase()
      );
      applyBrandSeo(
        matchedBrand?.name || selectedBrand,
        matchedBrand?.slug || slugifySeoParam(selectedBrand),
        settings
      );
      return;
    }
    applyHomeSeo(settings);
  }, [settings, currentView, policySection, selectedCategory, selectedBrand, categories, firestoreBrands]);

  // Keep cart items aligned with live catalog and aggregate stock limit per productId
  useEffect(() => {
    setCartItems((prev) => {
      const remainingByProduct = new Map<string, number>();
      const updated: CartItem[] = [];
      for (const ci of prev) {
        const live = products.find((p) => p.id === ci.product.id);
        if (!live || live.active === false || live.stock <= 0) continue;
        const remaining =
          remainingByProduct.has(live.id)
            ? remainingByProduct.get(live.id)!
            : live.stock;
        if (remaining <= 0) continue;
        const clampedQty = Math.min(ci.quantity, remaining);
        remainingByProduct.set(live.id, remaining - clampedQty);
        updated.push({
          ...ci,
          product: live,
          quantity: clampedQty,
        });
      }
      return updated;
    });
  }, [products]);

  // Private authenticated customer order history listener
  useEffect(() => {
    if (!currentUser?.id || !currentUser.emailVerified) {
      setAuthOrders([]);
      return;
    }
    const unsub = subscribeMyOrders(currentUser.id, setAuthOrders);
    return () => unsub();
  }, [currentUser?.id, currentUser?.emailVerified]);

  const trackedOrderIdsKey = useMemo(() => trackedOrderIds.join('|'), [trackedOrderIds]);

  // Device-tracked order listener (waits for authReady to avoid startup teardown churn)
  useEffect(() => {
    if (!authReady) return;
    if (trackedOrderIds.length === 0) {
      setTrackedOrders([]);
      return;
    }
    const unsub = subscribeOrdersByIds(trackedOrderIds, setTrackedOrders);
    return () => unsub();
  }, [authReady, trackedOrderIdsKey, currentUser?.id]);

  const myOrders = useMemo(() => {
    const byId = new Map<string, Order>();
    for (const o of trackedOrders) byId.set(o.id, o);
    for (const o of authOrders) byId.set(o.id, o);
    return Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }, [authOrders, trackedOrders]);

  const wishlistProducts = useMemo(() => {
    const activeById = new Map<string, Product>();
    for (const product of products) {
      if (product.active !== false) {
        activeById.set(product.id, product);
      }
    }
    return wishlistIds
      .map((id) => activeById.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [products, wishlistIds]);

  const showToastMessage = (message: string) => {
    if (cartToastTimerRef.current) {
      window.clearTimeout(cartToastTimerRef.current);
    }
    setCartToast(message);
    cartToastTimerRef.current = window.setTimeout(() => {
      setCartToast(null);
    }, 2400);
  };

  const handleToggleWishlist = (productId: string) => {
    setWishlistIds((prev) => {
      if (prev.includes(productId)) {
        showToastMessage('Removed from Wishlist');
        return prev.filter((id) => id !== productId);
      }
      showToastMessage('Saved to Wishlist');
      return [productId, ...prev];
    });
  };

  const handleClearWishlist = () => {
    setWishlistIds([]);
  };

  const upsertCartItem = (
    prev: CartItem[],
    product: Product,
    quantity: number,
    selectedVariant?: string
  ): CartItem[] => {
    const cleanVariant = selectedVariant?.trim() || undefined;
    const totalUsedOtherVariants = prev
      .filter(
        (i) => i.product.id === product.id && (i.selectedVariant || '') !== (cleanVariant || '')
      )
      .reduce((sum, i) => sum + i.quantity, 0);
    const maxAllowedForLine = Math.max(0, product.stock - totalUsedOtherVariants);
    if (maxAllowedForLine <= 0) return prev;

    const existing = prev.find(
      (i) => i.product.id === product.id && (i.selectedVariant || '') === (cleanVariant || '')
    );
    if (existing) {
      const nextQty = Math.min(maxAllowedForLine, existing.quantity + quantity);
      return prev.map((i) =>
        i.product.id === product.id && (i.selectedVariant || '') === (cleanVariant || '')
          ? { ...i, product, selectedVariant: cleanVariant, quantity: nextQty }
          : i
      );
    }
    return [
      ...prev,
      {
        product,
        quantity: Math.min(maxAllowedForLine, quantity),
        ...(cleanVariant ? { selectedVariant: cleanVariant } : {}),
      },
    ];
  };

  const handleAddToCart = (product: Product, quantity: number = 1, selectedVariant?: string) => {
    if (product.stock <= 0) return;
    setCartItems((prev) => upsertCartItem(prev, product, quantity, selectedVariant));
    trackMetaAddToCart(product, quantity);
    showToastMessage(
      selectedVariant ? `Added to Cart (${selectedVariant})` : 'Added to Cart'
    );
  };

  const handleBuyNow = (product: Product, quantity: number = 1, selectedVariant?: string) => {
    if (product.stock <= 0) return;
    const nextCart = upsertCartItem(cartItems, product, quantity, selectedVariant);
    setCartItems(nextCart);
    trackMetaAddToCart(product, quantity);
    trackMetaInitiateCheckout(nextCart);
    setIsCartOpen(false);
    setCurrentView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateQuantity = (productId: string, delta: number, selectedVariant?: string) => {
    const cleanVariant = selectedVariant?.trim() || '';
    setCartItems((prev) => {
      const totalOther = prev
        .filter((i) => i.product.id === productId && (i.selectedVariant || '') !== cleanVariant)
        .reduce((sum, i) => sum + i.quantity, 0);
      return prev
        .map((i) => {
          if (i.product.id === productId && (i.selectedVariant || '') === cleanVariant) {
            const maxAllowed = Math.max(0, i.product.stock - totalOther);
            const newQty = Math.min(maxAllowed, i.quantity + delta);
            return newQty > 0 ? { ...i, quantity: newQty } : null;
          }
          return i;
        })
        .filter((x): x is CartItem => x !== null);
    });
  };

  const handleRemoveItem = (productId: string, selectedVariant?: string) => {
    const cleanVariant = selectedVariant?.trim() || '';
    setCartItems((prev) =>
      prev.filter(
        (i) => !(i.product.id === productId && (i.selectedVariant || '') === cleanVariant)
      )
    );
  };

  const handleOrderPlaced = () => {
    setCartItems([]);
  };

  const handleOrderCreated = (orderId: string) => {
    setTrackedOrderIds((prev) => [orderId, ...prev.filter((id) => id !== orderId)].slice(0, 25));
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = newsletterEmail.trim().toLowerCase();
    if (normalized.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setNewsletterStatus({
        type: 'error',
        message: 'Please enter a valid email address.',
      });
      return;
    }

    try {
      const savedRaw = localStorage.getItem('aeri_newsletter_emails_v1');
      const savedList: string[] = savedRaw ? JSON.parse(savedRaw) : [];
      if (Array.isArray(savedList) && savedList.includes(normalized)) {
        setNewsletterEmail('');
        setNewsletterStatus({
          type: 'success',
          message: 'You are already subscribed for store updates.',
        });
        return;
      }
    } catch {
      // Ignore storage read errors
    }

    setNewsletterSubmitting(true);
    setNewsletterStatus(null);
    try {
      await subscribeNewsletter(normalized);
      try {
        const savedRaw = localStorage.getItem('aeri_newsletter_emails_v1');
        const savedList: string[] = savedRaw ? JSON.parse(savedRaw) : [];
        const nextList = Array.isArray(savedList)
          ? Array.from(new Set([normalized, ...savedList])).slice(0, 20)
          : [normalized];
        localStorage.setItem('aeri_newsletter_emails_v1', JSON.stringify(nextList));
      } catch {
        // Ignore storage write errors
      }
      setNewsletterEmail('');
      setNewsletterStatus({
        type: 'success',
        message: `Thank you for subscribing! Store updates will be sent to ${normalized}.`,
      });
    } catch (err: any) {
      const rawMessage = err instanceof Error ? err.message : '';
      const friendlyMessage =
        rawMessage && !rawMessage.startsWith('{')
          ? rawMessage
          : 'Unable to subscribe right now. Please try again.';
      setNewsletterStatus({
        type: 'error',
        message: friendlyMessage,
      });
    } finally {
      setNewsletterSubmitting(false);
    }
  };

  const totalCartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);

  const openPolicySection = (section: StoreInfoSection) => {
    setPolicySection(section);
    setCurrentView('policy');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/?page=${encodeURIComponent(section)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const goBackToStore = () => {
    setCurrentView('storefront');
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.delete('page');
      params.delete('product');
      const nextSearch = params.toString();
      const basePath = /^\/product\//i.test(window.location.pathname)
        ? '/'
        : window.location.pathname;
      const nextUrl = `${basePath}${nextSearch ? `?${nextSearch}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onHashChange = () => {
      const matched = HASH_TO_POLICY[window.location.hash];
      if (matched) {
        setPolicySection(matched);
        setCurrentView('policy');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased selection:bg-indigo-500 selection:text-white flex flex-col justify-between overflow-x-clip">
      <div>
        <AnimatePresence>
          {settings.announcementEnabled && settings.announcementText?.trim() && (
            <motion.div
              key="announcement-bar"
              role="region"
              aria-label="Store announcement"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="bg-indigo-700 text-white text-[11px] sm:text-xs font-bold overflow-hidden print:hidden"
            >
              <div className="py-1.5 px-4 text-center leading-snug tracking-wide">
                {settings.announcementText.trim()}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <Navbar
          cartCount={totalCartCount}
          onOpenCart={() => setIsCartOpen(true)}
          currentUser={currentUser}
          onOpenAuth={() => setIsAuthOpen(true)}
          onLogout={handleLogout}
          onOpenMyOrders={() => setIsMyOrdersOpen(true)}
          myOrdersCount={myOrders.length}
          recentOrders={myOrders}
          onOpenWishlist={() => setIsWishlistOpen(true)}
          wishlistCount={wishlistProducts.length}
          onOpenProfile={() => setIsProfileOpen(true)}
          onOpenTrackOrder={() => setIsTrackOrderOpen(true)}
          searchQuery={searchQuery}
          setSearchQuery={(q) => {
            setSearchQuery(q);
            if (q.trim() && currentView !== 'storefront') {
              goBackToStore();
            }
          }}
          products={products}
          onSelectProduct={(product) => {
            if (currentView !== 'storefront') {
              goBackToStore();
            }
            setQuickViewProduct(product);
          }}
          onViewAllSearchResults={() => {
            if (currentView !== 'storefront') {
              goBackToStore();
            }
          }}
          settings={settings}
          onGoHome={goBackToStore}
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={currentView === 'policy' ? `policy-${policySection}` : currentView}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {currentView === 'checkout' ? (
              <CheckoutPage
                cartItems={cartItems}
                settings={settings}
                currentUser={currentUser}
                onOrderPlaced={handleOrderPlaced}
                onOrderCreated={handleOrderCreated}
                onOpenMyOrders={() => setIsMyOrdersOpen(true)}
                onOpenTrackOrder={() => setIsTrackOrderOpen(true)}
                onBackToStore={goBackToStore}
                onOpenPolicy={openPolicySection}
              />
            ) : currentView === 'policy' ? (
              <StorePoliciesPage
                activeSection={policySection}
                onSelectSection={openPolicySection}
                onBackToStore={goBackToStore}
                settings={settings}
              />
            ) : (
              <Storefront
                products={products}
                categories={categories}
                brands={firestoreBrands}
                reviews={reviews}
                questions={questions}
                currentUserName={currentUser?.name}
                settings={settings}
                loading={false}
                categoriesLoading={false}
                searchQuery={searchQuery}
                onClearSearch={() => setSearchQuery('')}
                selectedCategory={selectedCategory}
                setSelectedCategory={setSelectedCategory}
                selectedBrand={selectedBrand}
                setSelectedBrand={setSelectedBrand}
                onAddToCart={handleAddToCart}
                onBuyNow={handleBuyNow}
                onSubmitReview={submitProductReview}
                onSubmitQuestion={submitProductQuestion}
                onOpenPolicy={openPolicySection}
                externalSelectedProduct={quickViewProduct}
                onClearExternalSelectedProduct={() => setQuickViewProduct(null)}
                wishlistIds={wishlistIds}
                onToggleWishlist={handleToggleWishlist}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Customer-Only Footer */}
      <footer className="bg-slate-900 text-slate-300 text-xs py-10 border-t border-slate-800 mt-auto print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Column 1: Brand & Contact */}
            <div className="space-y-2.5">
              <div>
                <AeriStoreLogo
                  variant="footer"
                  logoUrl={settings.logo}
                  storeName={settings.storeName}
                />
              </div>
              <p className="text-slate-400 text-xs leading-relaxed max-w-sm">
                {settings.storeTagline ||
                  'Original Electronics & Mobile Accessories with fast delivery and honest service.'}
              </p>
              <div className="pt-1 space-y-1 text-xs text-slate-400">
                {(() => {
                  const phone = (settings.supportPhone || '03193976872').trim();
                  const digits = phone.replace(/\D/g, '');
                  const waDigits = digits.startsWith('0')
                    ? `92${digits.slice(1)}`
                    : digits || '923193976872';
                  const email = settings.supportEmail || 'aeristore.support@gmail.com';
                  return (
                    <>
                      <p>
                        WhatsApp:{' '}
                        <a
                          href={`https://wa.me/${waDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-white font-semibold hover:text-indigo-300 transition tabular-nums"
                        >
                          {phone}
                        </a>
                      </p>
                      <p>
                        Email:{' '}
                        <a
                          href={`mailto:${email}`}
                          className="text-white font-semibold hover:text-indigo-300 transition"
                        >
                          {email}
                        </a>
                      </p>
                    </>
                  );
                })()}
                <p>
                  Location: {settings.businessAddress || 'Hyderabad, Sindh, Pakistan'} &middot; Morning to Night
                </p>
              </div>
            </div>

            {/* Column 2: Store Policies, FAQ & About Us */}
            <div className="space-y-2.5">
              <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                Customer Policies &amp; Info
              </h3>
              <ul className="space-y-1.5 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => openPolicySection('about')}
                    className="text-slate-300 hover:text-white hover:underline transition text-left"
                  >
                    About Us
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openPolicySection('shipping')}
                    className="text-slate-300 hover:text-white hover:underline transition text-left"
                  >
                    Shipping Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openPolicySection('returns')}
                    className="text-slate-300 hover:text-white hover:underline transition text-left"
                  >
                    Return &amp; Warranty Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openPolicySection('privacy')}
                    className="text-slate-300 hover:text-white hover:underline transition text-left"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openPolicySection('terms')}
                    className="text-slate-300 hover:text-white hover:underline transition text-left"
                  >
                    Terms &amp; Conditions
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openPolicySection('faq')}
                    className="text-slate-300 hover:text-white hover:underline transition text-left"
                  >
                    FAQ
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setIsTrackOrderOpen(true)}
                    className="text-indigo-300 hover:text-white hover:underline transition text-left font-bold"
                  >
                    Track Order by #
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 3: Delivery & Payments */}
            <div className="space-y-2.5">
              <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                Delivery &amp; Payments
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-400 tabular-nums">
                <li>
                  Dispatch: {settings.shipping.dispatchOriginCity || 'Hyderabad, Sindh'} (
                  {settings.shipping.estimatedDeliveryTime || 'Within 4 Days'})
                </li>
                <li>
                  Delivery Charges:{' '}
                  {settings.shipping.baseShippingFee === 0
                    ? 'FREE'
                    : `Rs. ${Number(settings.shipping.baseShippingFee || 0).toLocaleString()}`}
                  {settings.shipping.freeShippingThreshold > 0
                    ? ` (FREE above Rs. ${Number(
                        settings.shipping.freeShippingThreshold
                      ).toLocaleString()})`
                    : ''}
                </li>
                <li>Warranty: 7-Day Checking Warranty (Replace or Refund in 2 days)</li>
                <li>
                  Payments:{' '}
                  {(() => {
                    const list: string[] = [];
                    if (settings.payments?.cod?.enabled !== false) list.push('COD');
                    if (settings.payments?.easypaisa?.enabled) list.push('EasyPaisa');
                    if (settings.payments?.jazzcash?.enabled) list.push('JazzCash');
                    if (settings.payments?.bankTransfer?.enabled) {
                      list.push(settings.payments.bankTransfer.bankName || 'Bank Transfer');
                    }
                    return list.length > 0 ? list.join(' · ') : 'Cash on Delivery (COD)';
                  })()}
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-md">
              <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                Newsletter
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Subscribe for new arrivals, restocks, and store updates.
              </p>
            </div>

            <div className="w-full md:max-w-md">
              <form
                onSubmit={handleNewsletterSubmit}
                className="flex flex-col sm:flex-row gap-2"
                noValidate
              >
                <label htmlFor="footer-newsletter-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="footer-newsletter-email"
                  type="email"
                  required
                  maxLength={150}
                  value={newsletterEmail}
                  onChange={(e) => {
                    setNewsletterEmail(e.target.value);
                    if (newsletterStatus) setNewsletterStatus(null);
                  }}
                  placeholder="Enter your email address"
                  className="flex-1 min-w-0 rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400"
                />
                <button
                  type="submit"
                  disabled={newsletterSubmitting}
                  className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold px-5 py-2.5 rounded-xl transition whitespace-nowrap shrink-0"
                >
                  {newsletterSubmitting ? 'Subscribing...' : 'Subscribe'}
                </button>
              </form>
              {newsletterStatus && (
                <p
                  role={newsletterStatus.type === 'error' ? 'alert' : 'status'}
                  className={`mt-2 text-xs font-semibold flex items-center gap-1.5 ${
                    newsletterStatus.type === 'success'
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {newsletterStatus.type === 'success' && (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{newsletterStatus.message}</span>
                </p>
              )}
            </div>
          </div>

          <div className="pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
            <span>
              &copy; {new Date().getFullYear()} {settings.storeName}. All rights reserved.
            </span>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <StoreInstallButton />
              <span>{settings.businessAddress || 'Hyderabad, Sindh, Pakistan'}</span>
            </div>
          </div>
        </div>
      </footer>

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cartItems={cartItems}
        allProducts={products}
        settings={settings}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onAddUpsell={(p) => handleAddToCart(p, 1, p.variants?.[0])}
        onProceedToCheckout={() => {
          trackMetaInitiateCheckout(cartItems);
          setIsCartOpen(false);
          setCurrentView('checkout');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />

      <MyOrdersModal
        isOpen={isMyOrdersOpen}
        onClose={() => setIsMyOrdersOpen(false)}
        orders={myOrders}
        settings={settings}
        onOpenTrackOrder={() => setIsTrackOrderOpen(true)}
      />

      <TrackOrderModal
        isOpen={isTrackOrderOpen}
        onClose={() => setIsTrackOrderOpen(false)}
        settings={settings}
      />

      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        currentUser={currentUser}
        orders={myOrders}
        settings={settings}
        onLogout={handleLogout}
        onOpenFullOrderTracker={() => setIsMyOrdersOpen(true)}
      />

      <WishlistModal
        isOpen={isWishlistOpen}
        onClose={() => setIsWishlistOpen(false)}
        products={wishlistProducts}
        onRemoveProduct={(productId) =>
          setWishlistIds((prev) => prev.filter((id) => id !== productId))
        }
        onClearAll={handleClearWishlist}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        onViewProduct={(product) => {
          if (currentView !== 'storefront') {
            goBackToStore();
          }
          setQuickViewProduct(product);
        }}
      />

      <AnimatePresence>
        {cartToast && (
          <motion.div
            key={cartToast}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 24, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed bottom-20 sm:bottom-5 left-1/2 -translate-x-1/2 z-[60] pointer-events-none px-4 w-full max-w-sm flex justify-center"
          >
            <div className="bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl border border-slate-700/80 flex items-center gap-2 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{cartToast}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="print:hidden">
        <BackToTopButton />
        <FloatingWhatsAppButton />
      </div>
    </div>
    </MotionConfig>
  );
}

export default function App() {
  return <CustomerStorefrontApp />;
}
