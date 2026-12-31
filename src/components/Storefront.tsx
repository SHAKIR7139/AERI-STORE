import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Product, ProductReview, ProductQuestion, Category, Brand, StoreSettings } from '../types';
import {
  Star,
  ShoppingBag,
  Eye,
  Check,
  ArrowRight,
  Filter,
  Sparkles,
  X,
  Truck,
  Package,
  Clock,
  Zap,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  MessageCircle,
  Scale,
  Heart,
  ZoomIn,
  PenLine,
  CheckCircle2,
  Share2,
  Tag,
  HelpCircle,
  Send,
} from 'lucide-react';
import { formatCurrency } from '../utils/currency';
import { lockBodyScroll } from '../utils/scrollLock';
import { trackMetaViewContent } from '../utils/metaPixel';
import {
  applyProductSeo,
  clearProductSeo,
  clearProductJsonLd,
  syncCatalogItemListSchema,
} from '../utils/seo';
import { getBrandDefinition, getMergedBrands, BrandLogoMark } from '../data/brands';
import { buildProductSlug } from '../utils/slug';
import { MediaImg } from './MediaImg';
import { StoreInfoSection } from './StorePoliciesPage';
import { AeriStoreLogo } from './AeriStoreLogo';
import { CompareProductsModal } from './CompareProductsModal';
import { ReviewRatingsChart } from './ReviewRatingsChart';
import { WriteReviewModal } from './WriteReviewModal';
import { ImageZoomLightbox } from './ImageZoomLightbox';
import { submitProductReview, submitProductQuestion } from '../services/storeService';
import { STARTER_PRODUCTS } from '../data/initialData';
import heroBannerImg from '../assets/images/hero_aeri_appliances_v3_1796999098256.jpg';

interface StorefrontProps {
  products: Product[];
  categories: Category[];
  brands?: Brand[];
  reviews?: ProductReview[];
  questions?: ProductQuestion[];
  currentUserName?: string;
  settings: StoreSettings;
  loading: boolean;
  categoriesLoading: boolean;
  searchQuery: string;
  onClearSearch?: () => void;
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  selectedBrand: string;
  setSelectedBrand: (brand: string) => void;
  onAddToCart: (product: Product, quantity?: number, selectedVariant?: string) => void;
  onBuyNow: (product: Product, quantity?: number, selectedVariant?: string) => void;
  onSubmitReview?: (input: {
    productId: string;
    reviewerName: string;
    rating: number;
    comment: string;
    photos?: string[];
  }) => Promise<ProductReview>;
  onSubmitQuestion?: (input: {
    productId: string;
    askerName: string;
    question: string;
  }) => Promise<ProductQuestion>;
  onOpenPolicy?: (section: StoreInfoSection) => void;
  externalSelectedProduct?: Product | null;
  onClearExternalSelectedProduct?: () => void;
  wishlistIds?: string[];
  onToggleWishlist?: (productId: string) => void;
}

const isSafeImageUrl = (url: string): boolean => {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  );
};

const ProductImageBox: React.FC<{
  src: string;
  alt: string;
  outOfStock?: boolean;
  className?: string;
  objectFitClass?: string;
  disableGroupScale?: boolean;
  style?: React.CSSProperties;
}> = ({
  src,
  alt,
  outOfStock,
  className = '',
  objectFitClass = 'object-cover',
  disableGroupScale = false,
  style,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || !isSafeImageUrl(src) || failed) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-slate-100 via-indigo-50 to-slate-200 flex flex-col items-center justify-center p-4 text-slate-400 ${className}`}
      >
        <Package className="w-8 h-8 text-indigo-300 mb-1.5" />
        <span className="text-[11px] font-semibold text-slate-500 text-center line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <MediaImg
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={style}
      className={`w-full h-full ${objectFitClass} ${
        disableGroupScale
          ? 'transition-transform duration-150 ease-out will-change-transform'
          : 'group-hover:scale-105 transition duration-500'
      } ${outOfStock ? 'opacity-60 grayscale' : ''} ${className}`}
    />
  );
};

const HoverZoomCardMedia: React.FC<{
  src: string;
  alt: string;
  outOfStock?: boolean;
  children?: React.ReactNode;
}> = ({ src, alt, outOfStock, children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });

  const updateOriginFromPointer = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    updateOriginFromPointer(e.clientX, e.clientY);
    setIsZoomed(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if ((e.target as HTMLElement)?.closest('button')) {
      if (isZoomed) setIsZoomed(false);
      return;
    }
    updateOriginFromPointer(e.clientX, e.clientY);
    if (!isZoomed) setIsZoomed(true);
  };

  const handlePointerLeave = () => {
    setIsZoomed(false);
  };

  return (
    <div
      ref={containerRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative aspect-4/3 bg-slate-100 overflow-hidden rounded-xl mb-3 sm:cursor-zoom-in"
    >
      <div
        className={`w-full h-full transition-transform duration-300 ease-out motion-reduce:transition-none ${
          isZoomed ? 'scale-100' : 'group-hover:scale-105'
        }`}
      >
        <ProductImageBox
          src={src}
          alt={alt}
          outOfStock={outOfStock}
          disableGroupScale
          style={{
            transform: isZoomed ? 'scale(1.85)' : 'scale(1)',
            transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
          }}
        />
      </div>

      {children}

      <div
        className={`hidden sm:flex items-center gap-1 pointer-events-none absolute bottom-2 left-2 z-10 px-2 py-1 rounded-lg bg-slate-900/70 text-white text-[10px] font-semibold transition-opacity duration-150 ${
          isZoomed ? 'opacity-0' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <ZoomIn className="w-3 h-3" />
        <span>Hover to zoom</span>
      </div>

      <span className="hidden sm:inline-flex items-center gap-1 pointer-events-none absolute bottom-2 right-2 z-10 bg-white/95 text-slate-900 px-2.5 py-1.5 rounded-lg text-[11px] font-bold shadow-sm border border-slate-200 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
        <Eye className="w-3 h-3 text-indigo-600" />
        <span>Quick View</span>
      </span>
    </div>
  );
};

export const Storefront: React.FC<StorefrontProps> = ({
  products,
  categories,
  brands = [],
  reviews = [],
  questions = [],
  currentUserName = '',
  settings,
  loading,
  categoriesLoading,
  searchQuery,
  onClearSearch,
  selectedCategory,
  setSelectedCategory,
  selectedBrand,
  setSelectedBrand,
  onAddToCart,
  onBuyNow,
  onSubmitReview,
  onSubmitQuestion,
  onOpenPolicy,
  externalSelectedProduct,
  onClearExternalSelectedProduct,
  wishlistIds = [],
  onToggleWishlist,
}) => {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string>('');
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [modalQuantity, setModalQuantity] = useState<number>(1);
  const [activeImageIndex, setActiveImageIndex] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'rating'>('featured');
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [priceRange, setPriceRange] = useState<'all' | 'under-1500' | '1500-3500' | 'over-3500'>('all');
  const [addedAnimationId, setAddedAnimationId] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState<boolean>(false);
  const [reviewSuccess, setReviewSuccess] = useState<boolean>(false);
  const [reviewStarFilter, setReviewStarFilter] = useState<number | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [zoomGallery, setZoomGallery] = useState<{
    images: string[];
    index: number;
    alt: string;
  } | null>(null);
  const [modalHoverZoom, setModalHoverZoom] = useState(false);
  const [modalZoomOrigin, setModalZoomOrigin] = useState<{ x: number; y: number }>({
    x: 50,
    y: 50,
  });
  const modalImgBoxRef = useRef<HTMLDivElement | null>(null);
  const [qaName, setQaName] = useState<string>(currentUserName || '');
  const [qaText, setQaText] = useState<string>('');
  const [qaSubmitting, setQaSubmitting] = useState<boolean>(false);
  const [qaError, setQaError] = useState<string>('');
  const [qaSuccess, setQaSuccess] = useState<boolean>(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState<boolean>(false);
  const [compareNotice, setCompareNotice] = useState<string | null>(null);
  const [sampleNotice, setSampleNotice] = useState<string | null>(null);
  const sampleNoticeTimeoutRef = useRef<number | null>(null);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aeri_recently_viewed_v1');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const compareNoticeTimeoutRef = useRef<number | null>(null);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const deepLinkedHandledRef = useRef<boolean>(false);
  const seoProductOpenRef = useRef<boolean>(false);

  const openProductModal = (product: Product) => {
    setSelectedProduct(product);
    setModalQuantity(1);
    setActiveImageIndex(0);
    setReviewStarFilter(null);
    setModalHoverZoom(false);
    setZoomGallery(null);
    setRecentlyViewedIds((prev) => {
      const next = [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 8);
      try {
        localStorage.setItem('aeri_recently_viewed_v1', JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
    requestAnimationFrame(() => {
      modalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      modalScrollRef.current
        ?.querySelector<HTMLElement>('[data-modal-right-scroll="true"]')
        ?.scrollTo({ top: 0, behavior: 'smooth' });
    });
    if (typeof window !== 'undefined') {
      const canonicalSlug = buildProductSlug(product.name, product.brand, product.id);
      window.history.replaceState(null, '', `/product/${encodeURIComponent(canonicalSlug)}`);
    }
  };

  const closeProductModal = () => {
    setSelectedProduct(null);
    setLightboxPhoto(null);
    setZoomGallery(null);
    setModalHoverZoom(false);
    if (typeof window !== 'undefined' && /^\/product\//i.test(window.location.pathname)) {
      window.history.replaceState(null, '', '/');
    }
  };

  useEffect(() => {
    if (!externalSelectedProduct) return;
    openProductModal(externalSelectedProduct);
    onClearExternalSelectedProduct?.();
  }, [externalSelectedProduct, onClearExternalSelectedProduct]);

  useEffect(() => {
    if (!selectedProduct) return;
    return lockBodyScroll();
  }, [selectedProduct]);

  useEffect(() => {
    if (!selectedProduct) {
      setIsReviewModalOpen(false);
      setSelectedVariant('');
      setShareCopied(false);
      setQaError('');
      setQaSuccess(false);
      return;
    }
    setIsReviewModalOpen(false);
    setReviewSuccess(false);
    setReviewStarFilter(null);
    setShareCopied(false);
    setQaError('');
    setQaSuccess(false);
    setQaText('');
    setQaName((prev) => prev || currentUserName || '');
    setSelectedVariant(
      selectedProduct.variants && selectedProduct.variants.length > 0
        ? selectedProduct.variants[0]
        : ''
    );
    trackMetaViewContent(selectedProduct);
  }, [selectedProduct?.id, currentUserName]);

  // Only show active products on the public storefront
  const visibleProducts = products.filter((p) => p.active !== false);

  // Open Quick View automatically for clean /product/<slug>, legacy ?product=<slug>, or #product-<id>
  useEffect(() => {
    if (deepLinkedHandledRef.current || visibleProducts.length === 0 || typeof window === 'undefined') {
      return;
    }
    const cleanMatch = window.location.pathname.match(/^\/product\/([^/?#]+)/i);
    const cleanPathSlug = cleanMatch ? decodeURIComponent(cleanMatch[1]).trim() : '';
    const params = new URLSearchParams(window.location.search);
    const paramId = params.get('product')?.trim();
    const hashId = window.location.hash.startsWith('#product-')
      ? window.location.hash.slice('#product-'.length).trim()
      : '';
    const targetId = cleanPathSlug || paramId || hashId;
    if (!targetId) {
      deepLinkedHandledRef.current = true;
      return;
    }
    const normalizedTarget = targetId.toLowerCase();
    const found = visibleProducts.find((p) => {
      const canonicalSlug = buildProductSlug(p.name, p.brand, p.id).toLowerCase();
      return (
        canonicalSlug === normalizedTarget ||
        (p.slug || '').toLowerCase() === normalizedTarget ||
        p.id === targetId ||
        (Array.isArray(p.previousSlugs) &&
          p.previousSlugs.some((old) => old.toLowerCase() === normalizedTarget))
      );
    });
    if (found) {
      deepLinkedHandledRef.current = true;
      const canonicalSlug = buildProductSlug(found.name, found.brand, found.id);
      const canonicalPath = `/product/${encodeURIComponent(canonicalSlug)}`;
      if (window.location.pathname !== canonicalPath || Boolean(paramId)) {
        window.history.replaceState(null, '', canonicalPath);
      }
      setSelectedProduct(found);
      setModalQuantity(1);
      setActiveImageIndex(0);
    }
  }, [visibleProducts]);

  const activeSelectedProduct = selectedProduct
    ? visibleProducts.find((p) => p.id === selectedProduct.id) || selectedProduct
    : null;
  const selectedProductReviews = activeSelectedProduct
    ? reviews.filter((r) => r.productId === activeSelectedProduct.id)
    : [];
  const selectedProductQuestions = activeSelectedProduct
    ? questions.filter((q) => q.productId === activeSelectedProduct.id)
    : [];
  const displayedProductReviews =
    reviewStarFilter === null
      ? selectedProductReviews
      : selectedProductReviews.filter(
          (r) => Math.min(5, Math.max(1, Math.round(Number(r.rating || 0)))) === reviewStarFilter
        );

  useEffect(() => {
    syncCatalogItemListSchema(visibleProducts);
    return () => {
      syncCatalogItemListSchema([]);
    };
  }, [products]);

  useEffect(() => {
    if (activeSelectedProduct) {
      seoProductOpenRef.current = true;
      applyProductSeo(activeSelectedProduct, selectedProductReviews, settings);
      return;
    }
    if (seoProductOpenRef.current) {
      seoProductOpenRef.current = false;
      clearProductSeo(settings);
    }
  }, [activeSelectedProduct, selectedProductReviews.length, settings]);

  useEffect(() => {
    return () => {
      clearProductJsonLd();
    };
  }, []);
  const compareProducts = compareIds
    .map((id) => visibleProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));
  const mergedBrands = getMergedBrands(
    settings.customBrands || [],
    visibleProducts,
    brands,
    settings.hiddenBrands || []
  );
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const isSearching = normalizedSearch.length > 0;

  const filteredProducts = visibleProducts.filter((p) => {
    const matchesCategory =
      selectedCategory === 'all' ||
      p.category.trim().toLowerCase() === selectedCategory.trim().toLowerCase();
    const matchesBrand =
      selectedBrand === 'all' ||
      (p.brand || '').trim().toLowerCase() === selectedBrand.trim().toLowerCase();
    const matchesSearch =
      normalizedSearch === '' ||
      p.name.toLowerCase().includes(normalizedSearch) ||
      p.category.toLowerCase().includes(normalizedSearch) ||
      (p.brand || '').toLowerCase().includes(normalizedSearch) ||
      p.description.toLowerCase().includes(normalizedSearch) ||
      (Array.isArray(p.tags) &&
        p.tags.some((t) => t.toLowerCase().includes(normalizedSearch)));
    const matchesDeals =
      !onlyDeals || Boolean(p.originalPrice && Number(p.originalPrice) > Number(p.price));
    const matchesInStock = !onlyInStock || p.stock > 0;
    const matchesPrice =
      priceRange === 'all' ||
      (priceRange === 'under-1500' && p.price < 1500) ||
      (priceRange === '1500-3500' && p.price >= 1500 && p.price <= 3500) ||
      (priceRange === 'over-3500' && p.price > 3500);
    return (
      matchesCategory &&
      matchesBrand &&
      matchesSearch &&
      matchesDeals &&
      matchesInStock &&
      matchesPrice
    );
  });
  const hasActiveFilters =
    onlyDeals ||
    onlyInStock ||
    priceRange !== 'all' ||
    selectedBrand !== 'all' ||
    selectedCategory !== 'all';

  const sortedProducts = [...filteredProducts].sort((a, b) => {
    if (sortBy === 'price-asc') {
      if (a.price !== b.price) return a.price - b.price;
      return b.rating - a.rating;
    }
    if (sortBy === 'price-desc') {
      if (b.price !== a.price) return b.price - a.price;
      return b.rating - a.rating;
    }
    if (sortBy === 'rating') {
      if (b.rating !== a.rating) return b.rating - a.rating;
      return b.reviewsCount - a.reviewsCount;
    }
    return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
  });

  const popularPick =
    [...visibleProducts].sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (b.reviewsCount !== a.reviewsCount) return b.reviewsCount - a.reviewsCount;
      const stockDiff = (b.stock > 0 ? 1 : 0) - (a.stock > 0 ? 1 : 0);
      if (stockDiff !== 0) return stockDiff;
      const featDiff = (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      if (featDiff !== 0) return featDiff;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    })[0] || null;

  const handleQuickAdd = (p: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    if (p.stock <= 0) return;
    onAddToCart(p, 1, p.variants?.[0]);
    setAddedAnimationId(p.id);
    setTimeout(() => setAddedAnimationId(null), 1500);
  };

  const handleQuickBuyNow = (p: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    if (p.stock <= 0) return;
    onBuyNow(p, 1, p.variants?.[0]);
  };

  const scrollToCatalog = () => {
    const el = document.getElementById('catalog');
    if (!el) return;
    const header = document.querySelector('header');
    const headerHeight = header ? header.getBoundingClientRect().height : 96;
    const targetTop = Math.max(
      0,
      el.getBoundingClientRect().top + window.scrollY - headerHeight - 16
    );
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  useEffect(() => {
    return () => {
      if (compareNoticeTimeoutRef.current) {
        window.clearTimeout(compareNoticeTimeoutRef.current);
      }
    };
  }, []);

  const showCompareNotice = (message: string) => {
    setCompareNotice(message);
    if (compareNoticeTimeoutRef.current) {
      window.clearTimeout(compareNoticeTimeoutRef.current);
    }
    compareNoticeTimeoutRef.current = window.setTimeout(() => {
      setCompareNotice(null);
    }, 2600);
  };

  const handleToggleCompare = (product: Product, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCompareIds((prev) => {
      if (prev.includes(product.id)) {
        return prev.filter((id) => id !== product.id);
      }
      if (prev.length >= 4) {
        showCompareNotice('You can compare up to 4 products at once.');
        return prev;
      }
      return [...prev, product.id];
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16 font-sans text-slate-900">
      {/* ================================================================= */}
      {/* SECTION 1: DARAZ-STYLE HERO BANNER (Shown when not actively searching) */}
      {/* ================================================================= */}
      {!isSearching && (
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Primary Hero Campaign Banner */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch"
          >
            <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                  className="mb-3"
                >
                  <AeriStoreLogo
                    variant="home"
                    logoUrl={settings.logo}
                    storeName={settings.storeName}
                  />
                </motion.div>
                <motion.h1
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                  className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 leading-tight tracking-tight text-balance"
                >
                  Smart Tech &amp; <span className="text-indigo-600">Home Essentials</span>
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="text-slate-500 text-xs sm:text-sm mt-3 leading-relaxed"
                >
                  {settings.storeTagline}. Order directly online with fast Cash on Delivery across
                  your city.
                </motion.p>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="mt-6 flex flex-wrap items-center gap-3"
              >
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03, y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setSelectedCategory('all');
                    setSelectedBrand('all');
                    requestAnimationFrame(() => scrollToCatalog());
                  }}
                  className="btn-shimmer bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-6 py-3.5 rounded-xl transition-colors shadow-md shadow-indigo-600/20 flex items-center gap-2 whitespace-nowrap"
                >
                  <span>Shop All Products</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Cash on Delivery</span>
                </div>
              </motion.div>
            </div>

            <div className="md:col-span-6 relative aspect-[4/3] md:aspect-auto md:min-h-[260px] bg-indigo-50 overflow-hidden">
              {!heroImgFailed ? (
                <img
                  src={heroBannerImg}
                  alt="Aeri Store hair trimmers, electric shavers, straighteners, LED torches, and currency checkers"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover object-center animate-hero-ken-burns"
                />
              ) : (
                <div className="w-full h-full bg-white flex items-center justify-center p-6 border-t md:border-t-0 md:border-l border-slate-100">
                  <AeriStoreLogo variant="home" />
                </div>
              )}
            </div>
          </motion.div>

          {/* Right Side Highlights: COD & Popular Pick */}
          <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
            {/* Popular Pick Card (Never Infinite Loading) */}
            <motion.div
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              transition={{ duration: 0.5, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider">
                  Popular Pick
                </span>
                <Sparkles className="w-4 h-4 text-indigo-500" />
              </div>

              {loading ? (
                <div className="space-y-2.5 animate-pulse">
                  <div className="h-24 bg-slate-100 rounded-2xl" />
                  <div className="h-3.5 bg-slate-100 rounded w-2/3" />
                </div>
              ) : popularPick ? (
                <div
                  onClick={() => openProductModal(popularPick)}
                  className="cursor-pointer group flex items-center gap-3.5"
                >
                  <div className="w-20 h-20 rounded-2xl bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                    <ProductImageBox
                      src={popularPick.images?.[0] || popularPick.image}
                      alt={popularPick.name}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 line-clamp-2 group-hover:text-indigo-600 transition">
                      {popularPick.name}
                    </p>
                    <p className="text-sm font-black text-indigo-600 mt-1 tabular-nums">
                      {formatCurrency(popularPick.price)}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                      <span>
                        {popularPick.stock > 0 ? `${popularPick.stock} in stock` : 'Out of Stock'}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold tabular-nums">
                        <Star
                          className={`w-3 h-3 ${
                            popularPick.reviewsCount > 0
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                        <span>
                          {popularPick.reviewsCount > 0
                            ? `${popularPick.rating.toFixed(1)} (${popularPick.reviewsCount})`
                            : '0.0'}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 py-2 text-slate-500">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-800">No popular picks yet</p>
                    <p className="text-[11px] text-slate-500">
                      Featured items will appear here soon.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>

            {/* Delivery & COD Promise Card */}
            <motion.div
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              transition={{ duration: 0.5, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="bg-indigo-600 rounded-3xl p-5 text-white flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-100">
                  Cash on Delivery
                </span>
                <Truck className="w-4 h-4 text-indigo-100" />
              </div>
              <div className="mt-2 space-y-2">
                <div>
                  <p className="text-lg font-black tracking-tight">
                    {settings.shipping.estimatedDeliveryTime}
                  </p>
                  <p className="text-xs text-indigo-100 mt-1">
                    Rs. {settings.shipping.baseShippingFee} fee &middot; Free over{' '}
                    <span className="font-bold text-white tabular-nums">
                      {formatCurrency(settings.shipping.freeShippingThreshold)}
                    </span>
                  </p>
                </div>
                {onOpenPolicy && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-semibold text-indigo-100">
                    <button
                      type="button"
                      onClick={() => onOpenPolicy('shipping')}
                      className="underline underline-offset-2 hover:text-white transition"
                    >
                      Shipping Policy
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPolicy('returns')}
                      className="underline underline-offset-2 hover:text-white transition"
                    >
                      7-Day Warranty
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPolicy('faq')}
                      className="underline underline-offset-2 hover:text-white transition"
                    >
                      FAQ
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </div>
      </section>
      )}

      {/* ================================================================= */}
      {/* SECTION 2: SHOP BY BRANDS (COMPACT, JUST ABOVE CATEGORIES)        */}
      {/* ================================================================= */}
      {!isSearching && (
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-0 pb-4"
        >
          <div className="bg-white rounded-3xl border border-slate-200 p-3 sm:p-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2.5">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Shop by Brands
                </h2>
                {selectedBrand !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedBrand('all')}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    Show All
                  </button>
                )}
              </div>
              <span className="text-xs text-slate-500 font-medium tabular-nums">
                {mergedBrands.length} {mergedBrands.length === 1 ? 'brand' : 'brands'}
              </span>
            </div>

            <div className="flex items-stretch gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedBrand('all')}
                className={`w-[70px] sm:w-[76px] shrink-0 px-1.5 py-1.5 rounded-xl border transition flex flex-col items-center justify-center gap-1 text-center ${
                  selectedBrand === 'all'
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-12 h-12 rounded-2xl text-xs font-black flex items-center justify-center shrink-0 ${
                    selectedBrand === 'all'
                      ? 'bg-white text-indigo-700'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  ALL
                </span>
                <span className="text-[11px] font-bold leading-tight line-clamp-1">
                  All Brands
                </span>
              </button>

              {mergedBrands.map((brand) => {
                const isSelected = selectedBrand.toLowerCase() === brand.name.toLowerCase();
                return (
                  <button
                    key={brand.name}
                    type="button"
                    onClick={() => {
                      const next = isSelected ? 'all' : brand.name;
                      setSelectedBrand(next);
                      if (next !== 'all') {
                        setTimeout(scrollToCatalog, 50);
                      }
                    }}
                    className={`w-[70px] sm:w-[76px] shrink-0 px-1.5 py-1.5 rounded-xl border transition flex flex-col items-center justify-center gap-1 text-center ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-white hover:border-indigo-300'
                    }`}
                  >
                    <BrandLogoMark
                      brandName={brand.name}
                      logoUrl={brand.logo}
                      active={isSelected}
                      size="lg"
                      shape="rounded"
                      className="w-12 h-12"
                    />
                    <span className="text-[11px] font-bold leading-tight line-clamp-1 w-full">
                      {brand.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.section>
      )}

      {/* ================================================================= */}
      {/* SECTION 3: DARAZ-STYLE CATEGORIES ROW                             */}
      {/* ================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 ${
          isSearching ? 'pt-5' : 'pt-0'
        }`}
      >
        <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">Categories</h2>
            {!categoriesLoading && (
              <span className="text-xs text-slate-500 font-medium tabular-nums">
                {categories.length} {categories.length === 1 ? 'category' : 'categories'}
              </span>
            )}
          </div>

          {categoriesLoading ? (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-10 w-28 bg-slate-100 rounded-xl animate-pulse shrink-0"
                />
              ))}
            </div>
          ) : categories.length === 0 ? (
            <div className="py-3 px-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-600">No categories yet</p>
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
              >
                View All Products
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition shrink-0 ${
                  selectedCategory === 'all'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All Products ({visibleProducts.length})
              </button>

              {categories.map((cat) => {
                const count = visibleProducts.filter(
                  (p) => p.category.toLowerCase() === cat.name.toLowerCase()
                ).length;
                const isSelected = selectedCategory.toLowerCase() === cat.name.toLowerCase();
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition shrink-0 flex items-center gap-2 ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span>{cat.name}</span>
                    <span
                      className={`text-[10px] tabular-nums ${
                        isSelected ? 'text-indigo-100' : 'text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </motion.section>

      {/* ================================================================= */}
      {/* SECTION 3: ALL PRODUCTS GRID                                      */}
      {/* ================================================================= */}
      <main id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-28 sm:scroll-mt-32">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-slate-900">
                {selectedCategory === 'all' ? 'All Products' : selectedCategory}
              </h2>
              {selectedBrand !== 'all' && (
                <span className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold px-2.5 py-0.5 rounded-lg">
                  <span>{selectedBrand}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedBrand('all')}
                    aria-label={`Clear ${selectedBrand} filter`}
                    className="hover:text-indigo-900"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {sortedProducts.length} {sortedProducts.length === 1 ? 'product' : 'products'} available
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setOnlyDeals((prev) => !prev)}
              aria-pressed={onlyDeals}
              className={`inline-flex items-center gap-1.5 text-xs font-bold rounded-xl px-3 py-2 border transition cursor-pointer ${
                onlyDeals
                  ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300 hover:text-rose-600'
              }`}
            >
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span>On Sale</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyInStock((prev) => !prev)}
              aria-pressed={onlyInStock}
              className={`inline-flex items-center gap-1.5 text-xs font-bold rounded-xl px-3 py-2 border transition cursor-pointer ${
                onlyInStock
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-700'
              }`}
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>In Stock Only</span>
            </button>

            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              aria-label="Filter by brand"
              className="bg-white text-slate-800 text-xs font-bold rounded-xl px-3.5 py-2 border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer"
            >
              <option value="all">All Brands</option>
              {mergedBrands.map((brand) => (
                <option key={brand.name} value={brand.name}>
                  Brand: {brand.name}
                </option>
              ))}
            </select>

            <select
              value={priceRange}
              onChange={(e) =>
                setPriceRange(
                  e.target.value as 'all' | 'under-1500' | '1500-3500' | 'over-3500'
                )
              }
              aria-label="Filter by price range"
              className="bg-white text-slate-800 text-xs font-bold rounded-xl px-3.5 py-2 border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer"
            >
              <option value="all">All Prices</option>
              <option value="under-1500">Under Rs. 1,500</option>
              <option value="1500-3500">Rs. 1,500 – 3,500</option>
              <option value="over-3500">Over Rs. 3,500</option>
            </select>

            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400" />
              <label
                htmlFor="storefront-sort-select"
                className="text-xs text-slate-500 font-semibold hidden sm:inline"
              >
                Sort:
              </label>
              <select
                id="storefront-sort-select"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as 'featured' | 'price-asc' | 'price-desc' | 'rating'
                  )
                }
                aria-label="Sort products"
                className="bg-white text-slate-800 text-xs font-bold rounded-xl px-3.5 py-2 border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 cursor-pointer"
              >
                <option value="featured">Featured First</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Highest Average Rating</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setOnlyDeals(false);
                  setOnlyInStock(false);
                  setPriceRange('all');
                  setSelectedBrand('all');
                  setSelectedCategory('all');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-xl px-3 py-2 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        </div>

        {isSearching && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 px-4 py-3 rounded-2xl text-xs text-indigo-900 font-medium">
            <span>
              Showing results for: <strong className="font-bold">"{searchQuery.trim()}"</strong> (
              {sortedProducts.length} {sortedProducts.length === 1 ? 'item' : 'items'})
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {selectedBrand !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedBrand('all')}
                  className="text-indigo-600 font-bold hover:underline"
                >
                  All Brands
                </button>
              )}
              {selectedCategory !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="text-indigo-600 font-bold hover:underline"
                >
                  All Categories
                </button>
              )}
              {onClearSearch && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="inline-flex items-center gap-1 bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 font-bold px-3 py-1.5 rounded-xl transition"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear Search</span>
                </button>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="bg-white rounded-2xl border border-slate-200 h-72 sm:h-80 animate-pulse p-3 sm:p-4"
              >
                <div className="bg-slate-200 aspect-4/3 rounded-xl mb-3" />
                <div className="bg-slate-200 h-4 w-3/4 rounded mb-2" />
                <div className="bg-slate-100 h-3 w-1/2 rounded" />
              </div>
            ))}
          </div>
        ) : visibleProducts.length === 0 ? (
          /* Clean Coming Soon State + Card Layout Preview */
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 text-center shadow-xs">
              <div className="w-16 h-16 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-center mx-auto mb-4 text-indigo-600">
                <Clock className="w-8 h-8" />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-indigo-600 block mb-1">
                {settings.storeName}
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 mb-2">
                Coming Soon
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                Our catalog is being stocked with fresh smart home gadgets and electronics. New
                products will appear right here with Cash on Delivery.
              </p>
            </div>
          </div>
        ) : sortedProducts.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 sm:p-10 text-center border border-slate-200 max-w-md mx-auto my-8 shadow-xs">
            <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3 text-slate-400">
              <ShoppingBag className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {isSearching
                ? `No products found for '${searchQuery.trim()}'`
                : 'No matching products'}
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              {isSearching && (selectedCategory !== 'all' || selectedBrand !== 'all')
                ? 'No matches for current filters. Try clearing search or viewing all brands and categories.'
                : isSearching
                ? 'Try a different product name, brand, category, or clear your search.'
                : 'Try adjusting your brand or category filter.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {isSearching && onClearSearch && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="bg-indigo-600 text-white text-xs font-bold px-5 py-2.5 rounded-xl hover:bg-indigo-700 transition inline-flex items-center gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear Search</span>
                </button>
              )}
              {selectedBrand !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedBrand('all')}
                  className={`text-xs font-bold px-5 py-2.5 rounded-xl transition ${
                    isSearching
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  Show All Brands
                </button>
              )}
              {selectedCategory !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`text-xs font-bold px-5 py-2.5 rounded-xl transition ${
                    isSearching || selectedBrand !== 'all'
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  Show All Categories
                </button>
              )}
              {(onlyDeals || onlyInStock || priceRange !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlyDeals(false);
                    setOnlyInStock(false);
                    setPriceRange('all');
                  }}
                  className="bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold px-5 py-2.5 rounded-xl transition"
                >
                  Reset Quick Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Responsive Daraz-Style Product Grid (Mobile 2-col -> 3-col -> 4-col Desktop) */
          <>
          {sampleNotice && (
            <div
              role="status"
              className="mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-800 flex items-center justify-between gap-2"
            >
              <span>{sampleNotice}</span>
              <button
                type="button"
                onClick={() => setSampleNotice(null)}
                aria-label="Dismiss notice"
                className="text-amber-700 hover:text-amber-900 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-5 items-stretch">
            {sortedProducts.map((product, idx) => {
              const outOfStock = product.stock <= 0;
              const isCompared = compareIds.includes(product.id);
              const isWishlisted = wishlistIds.includes(product.id);
              return (
                <motion.article
                  key={product.id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.06 }}
                  whileHover={{
                    y: -6,
                    scale: 1.015,
                    transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                  }}
                  whileTap={{ scale: 0.985, transition: { duration: 0.1 } }}
                  transition={{
                    duration: 0.42,
                    delay: Math.min(idx * 0.045, 0.36),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={() => openProductModal(product)}
                  className="group bg-white rounded-2xl border border-slate-200 shadow-xs hover:border-indigo-200 hover:shadow-xl hover:shadow-slate-900/10 transition-colors transition-shadow duration-300 ease-out will-change-transform flex flex-col justify-between cursor-pointer overflow-hidden p-2 sm:p-3 box-border w-full h-full"
                >
                  <div>
                    {/* Product Image (Hover-to-Zoom Inspection) */}
                    <HoverZoomCardMedia
                      src={product.images?.[0] || product.image}
                      alt={product.name}
                      outOfStock={outOfStock}
                    >
                      {onToggleWishlist && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWishlist(product.id);
                          }}
                          aria-pressed={isWishlisted}
                          aria-label={
                            isWishlisted
                              ? `Remove ${product.name} from wishlist`
                              : `Save ${product.name} to wishlist`
                          }
                          title={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                          className={`absolute top-1.5 left-1.5 sm:top-2 sm:left-2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full border shadow-xs flex items-center justify-center transition ${
                            isWishlisted
                              ? 'bg-white border-rose-200 text-rose-500'
                              : 'bg-white/95 hover:bg-white border-slate-200 text-slate-600 hover:text-rose-500'
                          }`}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                              isWishlisted ? 'fill-rose-500 text-rose-500' : ''
                            }`}
                          />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => handleToggleCompare(product, e)}
                        aria-pressed={isCompared}
                        aria-label={
                          isCompared
                            ? `Remove ${product.name} from comparison`
                            : `Add ${product.name} to comparison`
                        }
                        title={isCompared ? 'Remove from compare' : 'Compare product'}
                        className={`absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-20 inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-bold border shadow-xs transition whitespace-nowrap ${
                          isCompared
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white/95 hover:bg-white border-slate-200 text-slate-700 hover:text-indigo-600'
                        }`}
                      >
                        {isCompared ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : (
                          <Scale className="w-3 h-3 shrink-0" />
                        )}
                        <span className="hidden sm:inline">{isCompared ? 'Comparing' : 'Compare'}</span>
                      </button>

                      {!outOfStock && product.stock < 5 && (
                        <span className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 sm:group-hover:hidden z-20 inline-flex items-center gap-1 bg-rose-600 text-white text-[9px] sm:text-[10px] font-extrabold px-1.5 sm:px-2 py-0.5 rounded-md shadow-sm tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse shrink-0" />
                          <span>Only {product.stock} left!</span>
                        </span>
                      )}
                    </HoverZoomCardMedia>

                    {/* Product Info: Brand · Category · Rating, Name, Price, Stock */}
                    <div className="pb-2.5 sm:pb-3">
                      <div className="flex items-center justify-between gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] text-slate-500 mb-1">
                        <span className="font-semibold text-indigo-600 truncate">
                          {product.category}
                        </span>
                        <span className="inline-flex items-center gap-0.5 sm:gap-1 text-amber-600 font-bold shrink-0 tabular-nums">
                          <Star
                            className={`w-3 h-3 ${
                              product.reviewsCount > 0
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                          <span>
                            {product.reviewsCount > 0 ? product.rating.toFixed(1) : '0.0'}
                          </span>
                          {product.reviewsCount > 0 && (
                            <span className="hidden sm:inline text-slate-400 font-medium">
                              ({product.reviewsCount})
                            </span>
                          )}
                        </span>
                      </div>

                      {product.brand && (
                        <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide text-slate-600 truncate mb-0.5">
                          {product.brand}
                        </p>
                      )}

                      <h3 className="font-bold text-slate-900 text-[11px] sm:text-sm leading-snug line-clamp-2 min-h-[2rem] sm:min-h-[2.25rem] group-hover:text-indigo-600 transition">
                        {product.name}
                      </h3>

                      <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-1 sm:gap-1.5">
                        <span className="text-xs sm:text-base font-black text-slate-900 tabular-nums">
                          {formatCurrency(product.price)}
                        </span>
                        {product.originalPrice && product.originalPrice > product.price && (
                          <>
                            <span className="text-[10px] sm:text-[11px] text-slate-400 line-through tabular-nums">
                              {formatCurrency(product.originalPrice)}
                            </span>
                            <span className="text-[9px] sm:text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1 sm:px-1.5 py-0.5 rounded-md tabular-nums">
                              Save {formatCurrency(product.originalPrice - product.price)}
                            </span>
                          </>
                        )}
                      </div>

                      {!outOfStock && product.stock < 5 ? (
                        <div className="mt-1.5 inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 text-rose-700 text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-lg tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                          <span>Only {product.stock} left in stock!</span>
                        </div>
                      ) : (
                        <p
                          className={`text-[10px] sm:text-[11px] font-semibold mt-1 tabular-nums ${
                            outOfStock ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {outOfStock ? 'Out of Stock' : `In Stock (${product.stock})`}
                        </p>
                      )}

                      {product.variants && product.variants.length > 0 && (
                        <p className="text-[10px] font-semibold text-indigo-600 mt-0.5 truncate">
                          Options: {product.variants.slice(0, 3).join(', ')}
                          {product.variants.length > 3 ? ` +${product.variants.length - 3}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons: Add to Cart + Buy Now (Equal width, stacked neatly on narrow 2-col mobile) */}
                  <div className="pt-2 sm:pt-2.5 border-t border-slate-100 flex flex-col min-[480px]:flex-row gap-1.5 sm:gap-2 w-full box-border mt-auto">
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={(e) => handleQuickAdd(product, e)}
                      className={`flex-1 min-w-0 overflow-hidden rounded-xl text-[11px] sm:text-[13px] leading-none font-bold py-[9px] sm:py-[10px] px-[6px] transition flex items-center justify-center gap-1 whitespace-nowrap ${
                        outOfStock
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : addedAnimationId === product.id
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'
                      }`}
                    >
                      {outOfStock ? (
                        <span>Sold Out</span>
                      ) : addedAnimationId === product.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0 xl:inline-block" />
                          <span>Added</span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag className="w-3.5 h-3.5 shrink-0 hidden max-[479px]:inline-block xl:inline-block" />
                          <span>Add to Cart</span>
                        </>
                      )}
                    </button>

                    {!outOfStock && (
                      <button
                        type="button"
                        onClick={(e) => handleQuickBuyNow(product, e)}
                        className="flex-1 min-w-0 overflow-hidden rounded-xl text-[11px] sm:text-[13px] leading-none font-bold py-[9px] sm:py-[10px] px-[6px] bg-indigo-600 hover:bg-indigo-700 text-white transition flex items-center justify-center gap-1 whitespace-nowrap shadow-xs"
                      >
                        <Zap className="w-3.5 h-3.5 shrink-0 hidden max-[479px]:inline-block xl:inline-block" />
                        <span>Buy Now</span>
                      </button>
                    )}
                  </div>
                </motion.article>
              );
            })}

            {/* Show 1 clearly labeled Sample Preview card when only 1 real product is displayed */}
            {sortedProducts.length === 1 &&
              !isSearching &&
              selectedCategory === 'all' &&
              selectedBrand === 'all' &&
              !onlyDeals &&
              !onlyInStock &&
              priceRange === 'all' &&
              settings.shipping.hideSampleDemos !== true &&
              (() => {
                const sample =
                  STARTER_PRODUCTS.find((sp) => sp.id !== sortedProducts[0].id) ||
                  STARTER_PRODUCTS[0];
                const triggerSampleNotice = (e?: React.MouseEvent) => {
                  e?.stopPropagation();
                  if (sampleNoticeTimeoutRef.current) {
                    window.clearTimeout(sampleNoticeTimeoutRef.current);
                  }
                  setSampleNotice(
                    'Yeh sirf sample product preview hai — Owner Portal se apna 2nd real product add karte hi yeh khud hat jayega.'
                  );
                  sampleNoticeTimeoutRef.current = window.setTimeout(() => {
                    setSampleNotice(null);
                  }, 4200);
                };
                return (
                  <motion.article
                    key={`preview-${sample.id}`}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.06 }}
                    whileHover={{
                      y: -6,
                      scale: 1.015,
                      transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                    }}
                    whileTap={{ scale: 0.985, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.42, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                    onClick={triggerSampleNotice}
                    className="group bg-white rounded-2xl border border-dashed border-amber-300 shadow-xs hover:border-amber-400 hover:shadow-xl hover:shadow-slate-900/10 transition-colors transition-shadow duration-300 ease-out will-change-transform flex flex-col justify-between cursor-pointer overflow-hidden p-2 sm:p-3 box-border w-full h-full"
                  >
                    <div>
                      <HoverZoomCardMedia
                        src={sample.images?.[0] || sample.image}
                        alt={`${sample.name} (Sample)`}
                      >
                        <span className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 z-20 bg-amber-500 text-white text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-md shadow-xs">
                          Sample
                        </span>
                      </HoverZoomCardMedia>

                      <div className="pb-2.5 sm:pb-3">
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] text-slate-500 mb-1">
                          <span className="font-semibold text-indigo-600 truncate">
                            {sample.category}
                          </span>
                          <span className="inline-flex items-center gap-0.5 sm:gap-1 text-amber-600 font-bold shrink-0 tabular-nums">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            <span>{sample.rating.toFixed(1)}</span>
                          </span>
                        </div>

                        {sample.brand && (
                          <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide text-slate-600 truncate mb-0.5">
                            {sample.brand}
                          </p>
                        )}

                        <h3 className="font-bold text-slate-900 text-[11px] sm:text-sm leading-snug line-clamp-2 min-h-[2rem] sm:min-h-[2.25rem]">
                          {sample.name}
                        </h3>

                        <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline gap-1 sm:gap-1.5">
                          <span className="text-xs sm:text-base font-black text-slate-900 tabular-nums">
                            {formatCurrency(sample.price)}
                          </span>
                          {sample.originalPrice && sample.originalPrice > sample.price && (
                            <>
                              <span className="text-[10px] sm:text-[11px] text-slate-400 line-through tabular-nums">
                                {formatCurrency(sample.originalPrice)}
                              </span>
                              <span className="text-[9px] sm:text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1 sm:px-1.5 py-0.5 rounded-md tabular-nums">
                                Save {formatCurrency(sample.originalPrice - sample.price)}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-[10px] sm:text-[11px] font-semibold mt-1 text-amber-700">
                          Sample Preview Item
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 sm:pt-2.5 border-t border-slate-100 flex flex-col min-[480px]:flex-row gap-1.5 sm:gap-2 w-full box-border mt-auto">
                      <button
                        type="button"
                        onClick={triggerSampleNotice}
                        className="flex-1 min-w-0 overflow-hidden rounded-xl text-[11px] sm:text-[13px] leading-none font-bold py-[9px] sm:py-[10px] px-[6px] bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition flex items-center justify-center gap-1 whitespace-nowrap"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0 hidden max-[479px]:inline-block xl:inline-block" />
                        <span>Add to Cart</span>
                      </button>
                      <button
                        type="button"
                        onClick={triggerSampleNotice}
                        className="flex-1 min-w-0 overflow-hidden rounded-xl text-[11px] sm:text-[13px] leading-none font-bold py-[9px] sm:py-[10px] px-[6px] bg-indigo-600 text-white hover:bg-indigo-700 transition flex items-center justify-center gap-1 whitespace-nowrap shadow-xs"
                      >
                        <Zap className="w-3.5 h-3.5 shrink-0 hidden max-[479px]:inline-block xl:inline-block" />
                        <span>Buy Now</span>
                      </button>
                    </div>
                  </motion.article>
                );
              })()}
          </div>
          </>
        )}
      </main>

      {/* Recently Viewed Products */}
      {!isSearching &&
        (() => {
          const recentlyViewedProducts = recentlyViewedIds
            .map((id) => visibleProducts.find((p) => p.id === id))
            .filter((p): p is Product => Boolean(p));
          if (recentlyViewedProducts.length === 0) return null;
          return (
            <motion.section
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8"
            >
              <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      Recently Viewed
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRecentlyViewedIds([]);
                      try {
                        localStorage.removeItem('aeri_recently_viewed_v1');
                      } catch {
                        // Ignore storage errors
                      }
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex items-stretch gap-3 overflow-x-auto pb-1 scrollbar-none">
                  {recentlyViewedProducts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openProductModal(item)}
                      className="group w-40 sm:w-44 shrink-0 text-left bg-slate-50 hover:bg-white border border-slate-200 hover:border-indigo-300 hover:shadow-lg hover:shadow-slate-900/8 hover:-translate-y-1 hover:scale-[1.015] transition-all duration-300 ease-out motion-reduce:transition-none motion-reduce:hover:transform-none rounded-2xl p-2.5 flex flex-col gap-2"
                    >
                      <div className="aspect-square w-full rounded-xl bg-white border border-slate-200/80 overflow-hidden">
                        <ProductImageBox
                          src={item.images?.[0] || item.image}
                          alt={item.name}
                          outOfStock={item.stock <= 0}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                          {item.name}
                        </p>
                        <p className="text-xs font-black text-indigo-600 tabular-nums mt-1">
                          {formatCurrency(item.price)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </motion.section>
          );
        })()}

      {/* Product Quick View Modal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
          {activeSelectedProduct && (
          <motion.div
            key="quick-view-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeProductModal}
            style={{
              position: 'fixed',
              inset: 0,
              overflowY: 'auto',
              overscrollBehavior: 'contain',
            }}
            className="z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              key={`quick-view-${activeSelectedProduct.id}`}
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              ref={modalScrollRef}
              data-modal-scrollable="true"
              onClick={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              style={{
                overscrollBehavior: 'contain',
                WebkitOverflowScrolling: 'touch',
              }}
              className="bg-white rounded-3xl max-w-2xl md:max-w-4xl w-full h-[90vh] md:h-[88vh] md:max-h-[760px] overflow-hidden flex flex-col shadow-2xl relative border border-slate-100 my-auto"
            >
            <button
              type="button"
              onClick={closeProductModal}
              aria-label="Close product view"
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 w-9 h-9 rounded-full bg-slate-100/90 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition shadow-xs"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
              {(() => {
                const modalImages =
                  activeSelectedProduct.images && activeSelectedProduct.images.length > 0
                    ? activeSelectedProduct.images
                    : activeSelectedProduct.image
                    ? [activeSelectedProduct.image]
                    : [];
                const safeIdx = Math.min(
                  activeImageIndex,
                  Math.max(0, modalImages.length - 1)
                );
                const mainSrc = modalImages[safeIdx] || activeSelectedProduct.image;
                const hasMultiple = modalImages.length > 1;

                return (
                  <div className="bg-white border-b md:border-b-0 md:border-r border-slate-200 flex flex-col justify-center overflow-hidden shrink-0 md:w-[44%] md:h-full">
                    <div
                      ref={modalImgBoxRef}
                      onPointerEnter={(e) => {
                        if (e.pointerType === 'touch') return;
                        if ((e.target as HTMLElement)?.closest('button')) return;
                        const rect = modalImgBoxRef.current?.getBoundingClientRect();
                        if (!rect || rect.width <= 0 || rect.height <= 0) return;
                        const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
                        const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
                        setModalZoomOrigin({ x, y });
                        setModalHoverZoom(true);
                      }}
                      onPointerMove={(e) => {
                        if (e.pointerType === 'touch') return;
                        if ((e.target as HTMLElement)?.closest('button')) {
                          if (modalHoverZoom) setModalHoverZoom(false);
                          return;
                        }
                        const rect = modalImgBoxRef.current?.getBoundingClientRect();
                        if (!rect || rect.width <= 0 || rect.height <= 0) return;
                        const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
                        const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
                        setModalZoomOrigin({ x, y });
                        if (!modalHoverZoom) setModalHoverZoom(true);
                      }}
                      onPointerLeave={() => setModalHoverZoom(false)}
                      onClick={(e) => {
                        if ((e.target as HTMLElement)?.closest('button')) return;
                        if (!mainSrc) return;
                        setModalHoverZoom(false);
                        setZoomGallery({
                          images: modalImages.length > 0 ? modalImages : [mainSrc],
                          index: safeIdx,
                          alt: activeSelectedProduct.name,
                        });
                      }}
                      onTouchStart={(e) => {
                        const t = e.touches[0];
                        touchStartRef.current = { x: t.clientX, y: t.clientY };
                      }}
                      onTouchEnd={(e) => {
                        if (!touchStartRef.current || !hasMultiple) return;
                        const t = e.changedTouches[0];
                        const dx = t.clientX - touchStartRef.current.x;
                        const dy = t.clientY - touchStartRef.current.y;
                        touchStartRef.current = null;
                        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
                          if (dx < 0) {
                            setActiveImageIndex((prev) => (prev + 1) % modalImages.length);
                          } else {
                            setActiveImageIndex(
                              (prev) => (prev - 1 + modalImages.length) % modalImages.length
                            );
                          }
                        }
                      }}
                      className="h-[28vh] min-h-[175px] max-h-[245px] md:h-auto md:min-h-0 md:max-h-[calc(100%-78px)] md:aspect-square w-full bg-white relative overflow-hidden select-none cursor-zoom-in"
                    >
                      <ProductImageBox
                        src={mainSrc}
                        alt={activeSelectedProduct.name}
                        objectFitClass="object-contain md:object-cover"
                        disableGroupScale
                        style={{
                          transform: modalHoverZoom ? 'scale(2)' : 'scale(1)',
                          transformOrigin: `${modalZoomOrigin.x}% ${modalZoomOrigin.y}%`,
                        }}
                      />

                      {mainSrc && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setModalHoverZoom(false);
                            setZoomGallery({
                              images: modalImages.length > 0 ? modalImages : [mainSrc],
                              index: safeIdx,
                              alt: activeSelectedProduct.name,
                            });
                          }}
                          aria-label="Zoom product image"
                          title="Tap or click to zoom"
                          className="absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1 bg-slate-900/70 hover:bg-slate-900/85 text-white text-[11px] font-bold px-2.5 py-1 rounded-full shadow-xs transition cursor-pointer"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>Zoom</span>
                        </button>
                      )}

                      {hasMultiple && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveImageIndex(
                                (prev) => (prev - 1 + modalImages.length) % modalImages.length
                              )
                            }
                            aria-label="Previous product image"
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-700 shadow-md flex items-center justify-center transition"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveImageIndex((prev) => (prev + 1) % modalImages.length)
                            }
                            aria-label="Next product image"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-700 shadow-md flex items-center justify-center transition"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <span className="absolute bottom-2.5 right-2.5 bg-slate-900/75 text-white text-[11px] font-bold px-2.5 py-1 rounded-full tabular-nums">
                            {safeIdx + 1} / {modalImages.length}
                          </span>
                        </>
                      )}
                    </div>

                    {modalImages.length > 0 && (
                      <div className="shrink-0 flex items-center gap-1.5 sm:gap-2 p-2 md:p-2.5 bg-white border-t border-slate-200 overflow-x-auto">
                        {modalImages.map((imgUrl, idx) => {
                          const isActiveThumb = idx === safeIdx;
                          return (
                            <button
                              key={`${imgUrl}_${idx}`}
                              type="button"
                              onClick={() => setActiveImageIndex(idx)}
                              aria-label={`View image ${idx + 1}`}
                              className={`w-11 h-11 md:w-13 md:h-13 rounded-xl overflow-hidden border-2 shrink-0 bg-white transition ${
                                isActiveThumb
                                  ? 'border-indigo-600 ring-2 ring-indigo-200'
                                  : 'border-slate-200 opacity-75 hover:opacity-100'
                              }`}
                            >
                              <MediaImg
                                src={imgUrl}
                                alt={`${activeSelectedProduct.name} thumbnail ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                  </div>
                );
              })()}

              <div
                data-modal-right-scroll="true"
                data-modal-scrollable="true"
                className="flex-1 min-w-0 min-h-0 md:h-full overflow-y-auto overscroll-contain flex flex-col"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                <div className="p-5 sm:p-6 md:pr-14 flex flex-col">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    {activeSelectedProduct.brand && (() => {
                      const brandInfo = getBrandDefinition(activeSelectedProduct.brand, brands);
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBrand(brandInfo.name);
                            setSelectedCategory('all');
                            onClearSearch?.();
                            closeProductModal();
                            setTimeout(scrollToCatalog, 80);
                          }}
                          title={`Filter products by ${brandInfo.name}`}
                          className="inline-flex items-center gap-1.5 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-xl px-2 py-1 text-xs font-bold text-slate-800 hover:text-indigo-700 transition cursor-pointer"
                        >
                          <BrandLogoMark
                            brandName={brandInfo.name}
                            logoUrl={brandInfo.logo}
                            size="xs"
                            shape="circle"
                          />
                          <span>{brandInfo.name}</span>
                        </button>
                      );
                    })()}
                    <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
                      {activeSelectedProduct.category}
                    </span>
                  </div>

                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-1.5 leading-snug">
                    {activeSelectedProduct.name}
                  </h2>

                  <div className="flex items-center gap-2 mb-2.5 text-xs">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((starVal) => (
                        <Star
                          key={starVal}
                          className={`w-3.5 h-3.5 ${
                            activeSelectedProduct.reviewsCount > 0 &&
                            starVal <= Math.round(activeSelectedProduct.rating)
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-bold text-slate-800 tabular-nums">
                      {activeSelectedProduct.reviewsCount > 0
                        ? activeSelectedProduct.rating.toFixed(1)
                        : '0.0'}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      ({activeSelectedProduct.reviewsCount}{' '}
                      {activeSelectedProduct.reviewsCount === 1 ? 'review' : 'reviews'})
                    </span>
                  </div>

                  <div className="flex items-baseline gap-3 mb-3">
                    <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                      {formatCurrency(activeSelectedProduct.price)}
                    </span>
                    {activeSelectedProduct.originalPrice &&
                      activeSelectedProduct.originalPrice > activeSelectedProduct.price && (
                        <span className="text-xs sm:text-sm text-slate-400 line-through tabular-nums">
                          {formatCurrency(activeSelectedProduct.originalPrice)}
                        </span>
                      )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    {activeSelectedProduct.description}
                  </p>

                  {activeSelectedProduct.size && (
                    <div className="mb-4 text-xs text-slate-700 flex items-center gap-2">
                      <span className="font-bold text-slate-800">Size:</span>
                      <span className="font-semibold text-slate-900">{activeSelectedProduct.size}</span>
                    </div>
                  )}

                  {activeSelectedProduct.variants && activeSelectedProduct.variants.length > 0 && (
                    <div className="mb-4 space-y-1.5">
                      <span className="block text-xs font-bold text-slate-800">
                        Select Option: <span className="text-indigo-600">{selectedVariant || activeSelectedProduct.variants[0]}</span>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeSelectedProduct.variants.map((variant) => {
                          const isActiveVar =
                            (selectedVariant || activeSelectedProduct.variants?.[0]) === variant;
                          return (
                            <button
                              key={variant}
                              type="button"
                              onClick={() => setSelectedVariant(variant)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                                isActiveVar
                                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300'
                              }`}
                            >
                              {variant}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeSelectedProduct.specs && Object.keys(activeSelectedProduct.specs).length > 0 && (
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1 mb-4">
                      <p className="font-bold text-slate-800 mb-1">Specifications:</p>
                      {Object.entries(activeSelectedProduct.specs).map(([key, val]) => (
                        <div key={key} className="flex justify-between text-slate-600 gap-2">
                          <span>{key}:</span>
                          <span className="font-semibold text-slate-900 text-right">{val}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(() => {
                  const rawPhone = (settings.supportPhone || '03193976872').trim();
                  const digits = rawPhone.replace(/\D/g, '');
                  const waDigits = digits.startsWith('0')
                    ? `92${digits.slice(1)}`
                    : digits || '923193976872';
                  const chosenVariant =
                    activeSelectedProduct.variants && activeSelectedProduct.variants.length > 0
                      ? selectedVariant || activeSelectedProduct.variants[0]
                      : undefined;
                  const waOrderMsg = encodeURIComponent(
                    `Assalam-o-Alaikum, I want to order: ${activeSelectedProduct.name} (${formatCurrency(
                      activeSelectedProduct.price
                    )}) x${modalQuantity}${chosenVariant ? ` [${chosenVariant}]` : ''} — Total: ${formatCurrency(
                      activeSelectedProduct.price * modalQuantity
                    )}.`
                  );
                  const waRestockMsg = encodeURIComponent(
                    `Assalam-o-Alaikum, please notify me when "${activeSelectedProduct.name}"${
                      chosenVariant ? ` [${chosenVariant}]` : ''
                    } is back in stock.`
                  );

                  if (activeSelectedProduct.stock <= 0) {
                    return (
                      <div className="space-y-2.5 pt-3 border-t border-slate-100">
                        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-center text-xs font-bold text-rose-700">
                          Currently Out of Stock
                        </div>
                        <a
                          href={`https://wa.me/${waDigits}?text=${waRestockMsg}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-sm"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>Notify Me on WhatsApp When Back in Stock</span>
                        </a>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <label className="text-xs font-bold text-slate-700">Quantity:</label>
                          <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-slate-50">
                            <button
                              type="button"
                              onClick={() => setModalQuantity(Math.max(1, modalQuantity - 1))}
                              className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 font-bold min-w-[36px] min-h-[36px]"
                            >
                              -
                            </button>
                            <span className="px-4 text-xs font-bold tabular-nums">{modalQuantity}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setModalQuantity(
                                  Math.min(activeSelectedProduct.stock, modalQuantity + 1)
                                )
                              }
                              className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 font-bold min-w-[36px] min-h-[36px]"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500 font-semibold tabular-nums">
                          {activeSelectedProduct.stock} available
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            onAddToCart(activeSelectedProduct, modalQuantity, chosenVariant);
                            setAddedAnimationId(activeSelectedProduct.id);
                            setTimeout(() => setAddedAnimationId(null), 1500);
                          }}
                          className={`border font-bold py-3.5 rounded-xl text-xs transition flex items-center justify-center gap-1.5 ${
                            addedAnimationId === activeSelectedProduct.id
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                          }`}
                        >
                          {addedAnimationId === activeSelectedProduct.id ? (
                            <>
                              <Check className="w-4 h-4" />
                              <span>Added to Cart</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-4 h-4" />
                              <span>Add to Cart</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onBuyNow(activeSelectedProduct, modalQuantity, chosenVariant);
                            closeProductModal();
                          }}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3.5 rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20"
                        >
                          <Zap className="w-4 h-4" />
                          <span>Buy Now</span>
                        </button>
                      </div>

                      <a
                        href={`https://wa.me/${waDigits}?text=${waOrderMsg}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-sm"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>Order on WhatsApp</span>
                      </a>
                    </div>
                  );
                })()}

                <div className="pt-3 mt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-nowrap items-center gap-1.5 w-full">
                    {onToggleWishlist && (
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(activeSelectedProduct.id)}
                        aria-pressed={wishlistIds.includes(activeSelectedProduct.id)}
                        title={
                          wishlistIds.includes(activeSelectedProduct.id)
                            ? 'Remove from Wishlist'
                            : 'Save to Wishlist'
                        }
                        className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] font-bold border whitespace-nowrap transition ${
                          wishlistIds.includes(activeSelectedProduct.id)
                            ? 'bg-rose-50 border-rose-200 text-rose-600'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 shrink-0 ${
                            wishlistIds.includes(activeSelectedProduct.id)
                              ? 'fill-rose-500 text-rose-500'
                              : ''
                          }`}
                        />
                        <span className="truncate">
                          {wishlistIds.includes(activeSelectedProduct.id)
                            ? 'Saved'
                            : 'Wishlist'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleCompare(activeSelectedProduct)}
                      aria-pressed={compareIds.includes(activeSelectedProduct.id)}
                      title={
                        compareIds.includes(activeSelectedProduct.id)
                          ? 'Selected for Compare'
                          : 'Add to Compare'
                      }
                      className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] font-bold border whitespace-nowrap transition ${
                        compareIds.includes(activeSelectedProduct.id)
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      {compareIds.includes(activeSelectedProduct.id) ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">
                        {compareIds.includes(activeSelectedProduct.id)
                          ? 'Added'
                          : 'Compare'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window === 'undefined') return;
                        const shareUrl = `${window.location.origin}/product/${encodeURIComponent(
                          buildProductSlug(
                            activeSelectedProduct.name,
                            activeSelectedProduct.brand,
                            activeSelectedProduct.id
                          )
                        )}`;
                        navigator.clipboard?.writeText(shareUrl).catch(() => {});
                        setShareCopied(true);
                        window.setTimeout(() => setShareCopied(false), 2000);
                      }}
                      title={shareCopied ? 'Link Copied' : 'Share Link'}
                      className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] font-bold border whitespace-nowrap transition ${
                        shareCopied
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      {shareCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{shareCopied ? 'Copied' : 'Share'}</span>
                    </button>
                  </div>

                  {compareProducts.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        closeProductModal();
                        setIsCompareOpen(true);
                      }}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:underline whitespace-nowrap"
                    >
                      Compare ({compareProducts.length})
                    </button>
                  )}
                </div>

                <div className="mt-4 bg-slate-50 rounded-2xl border border-slate-200 p-3 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-[11px]">
                    <Truck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 leading-tight">
                        Delivery: {settings.shipping.estimatedDeliveryTime || 'Within 4 Days'}
                      </p>
                      <p className="text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {settings.shipping.baseShippingFee === 0
                          ? 'Free delivery'
                          : `Rs. ${Number(settings.shipping.baseShippingFee || 0).toLocaleString()} shipping`}
                        {settings.shipping.freeShippingThreshold > 0
                          ? ` · Free over ${formatCurrency(settings.shipping.freeShippingThreshold)}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-[11px]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 leading-tight">
                        7-Day Checking Warranty
                      </p>
                      <p className="text-slate-500 mt-0.5 leading-snug">
                        Replace or refund within 2 days if defective.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-[11px]">
                    <ShoppingBag className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 leading-tight">
                        Payment Options
                      </p>
                      <p className="text-slate-500 mt-0.5 leading-snug">
                        {(() => {
                          const methods: string[] = [];
                          if (settings.payments?.cod?.enabled !== false) methods.push('Cash on Delivery');
                          if (settings.payments?.easypaisa?.enabled) methods.push('EasyPaisa');
                          if (settings.payments?.jazzcash?.enabled) methods.push('JazzCash');
                          if (settings.payments?.bankTransfer?.enabled) {
                            methods.push(settings.payments.bankTransfer.bankName || 'Bank Transfer');
                          }
                          return methods.length > 0 ? methods.join(' · ') : 'Cash on Delivery';
                        })()}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-[11px]">
                    <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 leading-tight">
                        Checked Before Dispatch
                      </p>
                      <p className="text-slate-500 mt-0.5 leading-snug">
                        Packed in {settings.shipping.dispatchOriginCity || 'Hyderabad, Sindh'}
                        {activeSelectedProduct.sku ? ` · SKU: ${activeSelectedProduct.sku}` : ''}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

            {/* Customer Reviews Section */}
            <div className="border-t border-slate-200 p-5 sm:p-6 bg-slate-50/70 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                      Reviews
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-amber-600 tabular-nums">
                      <Star
                        className={`w-3.5 h-3.5 ${
                          activeSelectedProduct.reviewsCount > 0
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                      <span>
                        {activeSelectedProduct.reviewsCount > 0
                          ? activeSelectedProduct.rating.toFixed(1)
                          : '0.0'}
                      </span>
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      ({selectedProductReviews.length}{' '}
                      {selectedProductReviews.length === 1 ? 'review' : 'reviews'})
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setReviewSuccess(false);
                    setIsReviewModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition shadow-xs whitespace-nowrap"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Write a Review</span>
                </button>
              </div>

              {reviewSuccess && (
                <div
                  role="status"
                  className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between gap-2 text-xs font-bold text-emerald-800"
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Thank you! Your review has been submitted.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReviewSuccess(false)}
                    aria-label="Dismiss review confirmation"
                    className="text-emerald-600 hover:text-emerald-900 p-0.5"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Recharts 1-5 Star Rating Breakdown */}
              <ReviewRatingsChart
                reviews={selectedProductReviews}
                averageRating={activeSelectedProduct.rating}
                selectedStarFilter={reviewStarFilter}
                onSelectStarFilter={setReviewStarFilter}
              />

              {/* Existing Customer Reviews List */}
              {selectedProductReviews.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 text-center text-xs text-slate-500">
                  No reviews yet. Be the first to review this product!
                </div>
              ) : displayedProductReviews.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 text-center text-xs text-slate-500 space-y-2">
                  <p>No {reviewStarFilter}-star reviews for this product yet.</p>
                  <button
                    type="button"
                    onClick={() => setReviewStarFilter(null)}
                    className="text-indigo-600 font-bold hover:underline"
                  >
                    Show all reviews
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {displayedProductReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {rev.reviewerName}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {[1, 2, 3, 4, 5].map((starVal) => (
                              <Star
                                key={starVal}
                                className={`w-3 h-3 ${
                                  starVal <= rev.rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {new Date(rev.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {rev.comment}
                      </p>
                      {Array.isArray(rev.photos) && rev.photos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1.5">
                          {rev.photos.slice(0, 3).map((photoUrl, photoIdx) => (
                            <button
                              key={`${rev.id}_photo_${photoIdx}`}
                              type="button"
                              onClick={() => setLightboxPhoto(photoUrl)}
                              className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 hover:border-indigo-400 bg-slate-100 transition cursor-pointer shrink-0"
                              aria-label={`View customer photo ${photoIdx + 1}`}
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
                  ))}
                </div>
              )}

              {/* Product Q&A Section */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-indigo-600" />
                    <h4 className="text-sm font-extrabold text-slate-900">
                      Questions &amp; Answers
                    </h4>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    {selectedProductQuestions.length}{' '}
                    {selectedProductQuestions.length === 1 ? 'question' : 'questions'}
                  </span>
                </div>

                {selectedProductQuestions.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-3.5 text-center text-xs text-slate-500">
                    No questions yet. Ask about warranty, delivery, or product details below!
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {selectedProductQuestions.map((qItem) => (
                      <div
                        key={qItem.id}
                        className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-bold text-slate-900 leading-snug">
                              Q: {qItem.question}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Asked by {qItem.askerName} &middot;{' '}
                              {new Date(qItem.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        {qItem.answer ? (
                          <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl px-3 py-2 text-xs text-slate-700">
                            <span className="font-bold text-indigo-700 mr-1.5">
                              {qItem.answeredBy || settings.storeName}:
                            </span>
                            <span className="leading-relaxed whitespace-pre-line">
                              {qItem.answer}
                            </span>
                          </div>
                        ) : (
                          <p className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200/70 rounded-lg px-2.5 py-1 inline-block">
                            Waiting for store reply
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!activeSelectedProduct || qaSubmitting) return;
                    setQaError('');
                    setQaSuccess(false);
                    const cleanName = qaName.trim();
                    const cleanQ = qaText.trim();
                    if (!cleanName) {
                      setQaError('Please enter your name.');
                      return;
                    }
                    if (cleanQ.length < 3) {
                      setQaError('Please type a short question (at least 3 characters).');
                      return;
                    }
                    setQaSubmitting(true);
                    try {
                      const fn = onSubmitQuestion ?? submitProductQuestion;
                      await fn({
                        productId: activeSelectedProduct.id,
                        askerName: cleanName,
                        question: cleanQ,
                      });
                      setQaText('');
                      setQaSuccess(true);
                    } catch (err: any) {
                      setQaError(err?.message || 'Could not submit question right now.');
                    } finally {
                      setQaSubmitting(false);
                    }
                  }}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5"
                >
                  <p className="text-xs font-bold text-slate-800">Ask a Question</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={qaName}
                      onChange={(e) => setQaName(e.target.value)}
                      placeholder="Your name"
                      className="sm:col-span-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                    />
                    <input
                      type="text"
                      maxLength={500}
                      value={qaText}
                      onChange={(e) => setQaText(e.target.value)}
                      placeholder="Ask about battery, original box, warranty..."
                      className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
                    />
                  </div>
                  {qaError && (
                    <p className="text-[11px] font-semibold text-rose-600">{qaError}</p>
                  )}
                  {qaSuccess && (
                    <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Question posted! Our team will reply shortly.</span>
                    </p>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={qaSubmitting}
                      className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-indigo-600 disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{qaSubmitting ? 'Posting...' : 'Post Question'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Related Products ("You May Also Like") */}
              {(() => {
                const related = visibleProducts
                  .filter((p) => p.id !== activeSelectedProduct.id)
                  .sort((a, b) => {
                    const aSameCat =
                      a.category.toLowerCase() === activeSelectedProduct.category.toLowerCase()
                        ? 1
                        : 0;
                    const bSameCat =
                      b.category.toLowerCase() === activeSelectedProduct.category.toLowerCase()
                        ? 1
                        : 0;
                    if (bSameCat !== aSameCat) return bSameCat - aSameCat;
                    const aSameBrand =
                      activeSelectedProduct.brand &&
                      a.brand?.toLowerCase() === activeSelectedProduct.brand.toLowerCase()
                        ? 1
                        : 0;
                    const bSameBrand =
                      activeSelectedProduct.brand &&
                      b.brand?.toLowerCase() === activeSelectedProduct.brand.toLowerCase()
                        ? 1
                        : 0;
                    if (bSameBrand !== aSameBrand) return bSameBrand - aSameBrand;
                    return b.rating - a.rating;
                  })
                  .slice(0, 3);
                if (related.length === 0) return null;
                return (
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      You May Also Like
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {related.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => openProductModal(rel)}
                          className="text-left bg-white hover:bg-indigo-50/40 border border-slate-200 hover:border-indigo-300 rounded-xl p-2.5 flex items-center gap-2.5 transition"
                        >
                          <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                            <ProductImageBox
                              src={rel.images?.[0] || rel.image}
                              alt={rel.name}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 line-clamp-1">
                              {rel.name}
                            </p>
                            <p className="text-xs font-black text-indigo-600 tabular-nums mt-0.5">
                              {formatCurrency(rel.price)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
            </div>
            </div>

            {/* Mobile Sticky Add to Cart + WhatsApp Order Bar */}
            {(() => {
              const rawPhone = (settings.supportPhone || '03193976872').trim();
              const digits = rawPhone.replace(/\D/g, '');
              const waDigits = digits.startsWith('0')
                ? `92${digits.slice(1)}`
                : digits || '923193976872';
              const isOut = activeSelectedProduct.stock <= 0;
              const waMsg = encodeURIComponent(
                isOut
                  ? `Assalam-o-Alaikum, please notify me when "${activeSelectedProduct.name}"${
                      selectedVariant ? ` [${selectedVariant}]` : ''
                    } is back in stock.`
                  : `Assalam-o-Alaikum, I want to order: ${activeSelectedProduct.name} (${formatCurrency(
                      activeSelectedProduct.price
                    )}) x${modalQuantity}${selectedVariant ? ` [${selectedVariant}]` : ''}.`
              );
              return (
                <div className="md:hidden shrink-0 relative z-20 bg-white/95 backdrop-blur-xs border-t border-slate-200 px-3.5 py-2.5 flex items-center gap-2 shadow-[0_-6px_18px_rgba(15,23,42,0.08)]">
                  <div className="min-w-0 shrink-0 pr-1">
                    <p className="text-[10px] font-semibold text-slate-500 leading-none">
                      Total
                    </p>
                    <p className="text-sm font-black text-slate-900 tabular-nums leading-tight">
                      {formatCurrency(activeSelectedProduct.price * modalQuantity)}
                    </p>
                  </div>
                  <a
                    href={`https://wa.me/${waDigits}?text=${waMsg}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={isOut ? 'Notify me on WhatsApp' : 'Order via WhatsApp'}
                    className="h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{isOut ? 'Notify Me' : 'WhatsApp'}</span>
                  </a>
                  <button
                    type="button"
                    disabled={isOut}
                    onClick={() => {
                      const chosenVariant =
                        activeSelectedProduct.variants && activeSelectedProduct.variants.length > 0
                          ? selectedVariant || activeSelectedProduct.variants[0]
                          : undefined;
                      onAddToCart(activeSelectedProduct, modalQuantity, chosenVariant);
                      setAddedAnimationId(activeSelectedProduct.id);
                      setTimeout(() => setAddedAnimationId(null), 1500);
                    }}
                    className={`flex-1 h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      isOut
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : addedAnimationId === activeSelectedProduct.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                    }`}
                  >
                    {isOut ? (
                      <span>Sold Out</span>
                    ) : addedAnimationId === activeSelectedProduct.id ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-4 h-4" />
                        <span>Add to Cart</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })()}
            </motion.div>
          </motion.div>
          )}
          </AnimatePresence>,
        document.body
      )}

      {/* Fullscreen Zoomable Lightbox (Product Gallery & Review Photos) */}
      {zoomGallery && (
        <ImageZoomLightbox
          images={zoomGallery.images}
          initialIndex={zoomGallery.index}
          alt={zoomGallery.alt}
          onClose={() => setZoomGallery(null)}
        />
      )}

      {lightboxPhoto && (
        <ImageZoomLightbox
          images={[lightboxPhoto]}
          alt="Customer review photo"
          onClose={() => setLightboxPhoto(null)}
        />
      )}

      {/* Floating Compare Tray */}
      {compareProducts.length > 0 &&
        !activeSelectedProduct &&
        !isCompareOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="region"
            aria-label="Product comparison bar"
            className="fixed bottom-4 left-4 right-20 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto z-[43] w-auto sm:w-full sm:max-w-xl print:hidden"
          >
            {compareNotice && (
              <div className="mb-2 mx-auto w-fit bg-amber-900 text-amber-50 text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-lg">
                {compareNotice}
              </div>
            )}
            <div className="bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700/80 px-3 py-2.5 flex items-center justify-between gap-2.5 sm:gap-4">
              <div className="flex items-center gap-2 min-w-0 overflow-x-auto scrollbar-none py-0.5">
                <div className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-slate-200 shrink-0 pr-1">
                  <Scale className="w-4 h-4 text-indigo-400" />
                  <span className="tabular-nums">{compareProducts.length}/4</span>
                </div>

                {compareProducts.map((item) => (
                  <div
                    key={item.id}
                    className="relative w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 shrink-0 group/thumb"
                  >
                    <div className="w-full h-full rounded-lg overflow-hidden">
                      <ProductImageBox
                        src={item.images?.[0] || item.image}
                        alt={item.name}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCompareIds((prev) => prev.filter((id) => id !== item.id))
                      }
                      aria-label={`Remove ${item.name} from compare`}
                      title={`Remove ${item.name}`}
                      className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-slate-700 hover:bg-rose-600 text-white border border-slate-900 flex items-center justify-center transition shadow-xs"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}

                {compareProducts.length === 1 && (
                  <span className="text-[11px] text-slate-300 font-medium truncate">
                    Pick 1 more to compare
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="px-2 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white transition whitespace-nowrap"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={compareProducts.length < 2}
                  onClick={() => setIsCompareOpen(true)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap tabular-nums ${
                    compareProducts.length < 2
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm'
                  }`}
                >
                  Compare ({compareProducts.length})
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Side-by-Side Comparison Modal */}
      <CompareProductsModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        products={compareProducts}
        onRemoveProduct={(productId) =>
          setCompareIds((prev) => prev.filter((id) => id !== productId))
        }
        onClearAll={() => setCompareIds([])}
        onAddToCart={onAddToCart}
        onBuyNow={onBuyNow}
        onViewProduct={(product) => {
          openProductModal(product);
        }}
      />

      {/* Write a Review Modal */}
      <WriteReviewModal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        product={activeSelectedProduct}
        defaultReviewerName={currentUserName}
        onSubmit={onSubmitReview ?? submitProductReview}
        onSuccess={() => setReviewSuccess(true)}
      />
    </div>
  );
};
