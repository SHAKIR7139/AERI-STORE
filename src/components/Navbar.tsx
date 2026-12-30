import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShoppingBag,
  Search,
  LogOut,
  LogIn,
  Package,
  ChevronDown,
  X,
  ArrowRight,
  Heart,
  User as UserIcon,
  Truck,
} from 'lucide-react';
import { User, StoreSettings, Product, Order } from '../types';
import { formatCurrency } from '../utils/currency';
import { AeriStoreLogo } from './AeriStoreLogo';
import { MediaImg } from './MediaImg';

interface NavbarProps {
  cartCount: number;
  onOpenCart: () => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenMyOrders: () => void;
  myOrdersCount: number;
  recentOrders?: Order[];
  onOpenWishlist: () => void;
  wishlistCount: number;
  onOpenProfile?: () => void;
  onOpenTrackOrder?: () => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  products?: Product[];
  onSelectProduct?: (product: Product) => void;
  onViewAllSearchResults?: () => void;
  settings: StoreSettings;
  onGoHome?: () => void;
}

const SearchSuggestionThumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  const trimmed = (src || '').trim();
  const isSafe =
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed);

  if (!trimmed || !isSafe || failed) {
    return (
      <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-400">
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <MediaImg
      src={trimmed}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 object-cover shrink-0"
    />
  );
};

export const Navbar: React.FC<NavbarProps> = ({
  cartCount,
  onOpenCart,
  currentUser,
  onOpenAuth,
  onLogout,
  onOpenMyOrders,
  myOrdersCount,
  recentOrders = [],
  onOpenWishlist,
  wishlistCount,
  onOpenProfile,
  onOpenTrackOrder,
  searchQuery,
  setSearchQuery,
  products = [],
  onSelectProduct,
  onViewAllSearchResults,
  settings,
  onGoHome,
}) => {
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isDesktopDropdownOpen, setIsDesktopDropdownOpen] = useState(false);
  const [isMobileDropdownOpen, setIsMobileDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const desktopSearchRef = useRef<HTMLDivElement>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const { suggestions, totalMatches } = useMemo(() => {
    if (!normalizedQuery) {
      return { suggestions: [] as Product[], totalMatches: 0 };
    }
    const matched = products.filter((p) => {
      if (p.active === false) return false;
      const name = p.name.toLowerCase();
      const category = p.category.toLowerCase();
      const brand = (p.brand || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const description = p.description.toLowerCase();
      const tagMatch =
        Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase().includes(normalizedQuery));
      return (
        name.includes(normalizedQuery) ||
        category.includes(normalizedQuery) ||
        brand.includes(normalizedQuery) ||
        sku.includes(normalizedQuery) ||
        description.includes(normalizedQuery) ||
        tagMatch
      );
    });

    const scored = [...matched].sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aStarts = aName.startsWith(normalizedQuery) ? 2 : aName.includes(normalizedQuery) ? 1 : 0;
      const bStarts = bName.startsWith(normalizedQuery) ? 2 : bName.includes(normalizedQuery) ? 1 : 0;
      if (bStarts !== aStarts) return bStarts - aStarts;
      return (b.stock > 0 ? 1 : 0) - (a.stock > 0 ? 1 : 0);
    });

    return {
      suggestions: scored.slice(0, 6),
      totalMatches: scored.length,
    };
  }, [products, normalizedQuery]);

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [normalizedQuery]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (desktopSearchRef.current && !desktopSearchRef.current.contains(target)) {
        setIsDesktopDropdownOpen(false);
      }
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(target)) {
        setIsMobileDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSelectSuggestion = (product: Product) => {
    setIsDesktopDropdownOpen(false);
    setIsMobileDropdownOpen(false);
    setIsMobileSearchOpen(false);
    setHighlightedIndex(-1);
    onSelectProduct?.(product);
  };

  const handleViewAllResults = () => {
    setIsDesktopDropdownOpen(false);
    setIsMobileDropdownOpen(false);
    setIsMobileSearchOpen(false);
    onViewAllSearchResults?.();
    setTimeout(() => {
      const el = document.getElementById('catalog');
      if (!el) return;
      const header = document.querySelector('header');
      const headerHeight = header ? header.getBoundingClientRect().height : 96;
      const targetTop = Math.max(
        0,
        el.getBoundingClientRect().top + window.scrollY - headerHeight - 16
      );
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
    }, 60);
  };

  const handleInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    isDropdownOpen: boolean,
    setDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    if (e.key === 'Escape') {
      if (isDropdownOpen) {
        setDropdownOpen(false);
      } else if (searchQuery) {
        setSearchQuery('');
      } else if (isMobileSearchOpen) {
        setIsMobileSearchOpen(false);
      }
      return;
    }

    if (!normalizedQuery || suggestions.length === 0) {
      if (e.key === 'Enter' && normalizedQuery) {
        handleViewAllResults();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && suggestions[highlightedIndex]) {
        handleSelectSuggestion(suggestions[highlightedIndex]);
      } else {
        handleViewAllResults();
      }
    }
  };

  const renderSuggestionsDropdown = () => {
    if (!normalizedQuery) return null;
    return (
      <div
        role="listbox"
        aria-label="Product search suggestions"
        className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden"
      >
        {suggestions.length === 0 ? (
          <div className="px-4 py-3.5 text-xs text-slate-500 text-center">
            No products found for <span className="font-bold text-slate-800">&ldquo;{searchQuery.trim()}&rdquo;</span>
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {suggestions.map((product, idx) => {
                const isHighlighted = idx === highlightedIndex;
                const thumbSrc = product.images?.[0] || product.image;
                return (
                  <button
                    key={product.id}
                    type="button"
                    role="option"
                    aria-selected={isHighlighted}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelectSuggestion(product)}
                    className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition ${
                      isHighlighted ? 'bg-indigo-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <SearchSuggestionThumb src={thumbSrc} alt={product.name} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 truncate">{product.name}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {product.brand ? `${product.brand} · ${product.category}` : product.category}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-black text-indigo-600 tabular-nums">
                        {formatCurrency(product.price)}
                      </p>
                      {product.stock <= 0 && (
                        <p className="text-[10px] font-semibold text-rose-600">Out of stock</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleViewAllResults}
              className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-indigo-50 border-t border-slate-100 text-xs font-bold text-indigo-600 flex items-center justify-between transition"
            >
              <span>
                View all {totalMatches} {totalMatches === 1 ? 'result' : 'results'}
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 w-full bg-white border-b border-slate-200 shadow-xs print:hidden">
        {/* Top Customer Announcement Bar */}
        <div className="bg-slate-900 text-white text-[10px] sm:text-[11px] font-medium h-7 px-3 sm:px-4 flex items-center justify-center">
          <div className="max-w-7xl mx-auto flex items-center justify-center text-center min-w-0">
            <span className="text-slate-200 leading-none truncate">
              {settings.shipping.estimatedDeliveryTime || 'Fast Delivery'} &bull;{' '}
              {settings.shipping.freeShippingThreshold > 0 ? (
                <>
                  Free Shipping over{' '}
                  <span className="font-bold text-white whitespace-nowrap">
                    {formatCurrency(settings.shipping.freeShippingThreshold)}
                  </span>
                </>
              ) : (
                <span>Cash on Delivery Available</span>
              )}
            </span>
          </div>
        </div>

      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-16 gap-2 sm:gap-3 lg:gap-4">
          {/* Logo & Brand */}
          <div className="flex items-center gap-2 sm:gap-4 lg:gap-6 flex-1 min-w-0">
            <button
              type="button"
              onClick={onGoHome}
              aria-label="AERI STORE Home"
              className="flex items-center cursor-pointer text-left bg-white min-w-0 shrink-0"
            >
              <AeriStoreLogo
                variant="header"
                logoUrl={settings.logo}
                storeName={settings.storeName}
              />
            </button>

            {/* Desktop Inline Search Input (Always visible on lg+; opens inline on md tablet only when Search button is clicked) */}
            <div
              ref={desktopSearchRef}
              className={`relative group flex-1 min-w-0 max-w-xs lg:flex-none lg:w-96 ${
                isMobileSearchOpen ? 'hidden md:block' : 'hidden lg:block'
              }`}
            >
              <input
                ref={desktopSearchInputRef}
                type="text"
                id="navbar-search-desktop"
                placeholder=" "
                value={searchQuery}
                onFocus={() => {
                  if (normalizedQuery) setIsDesktopDropdownOpen(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsDesktopDropdownOpen(true);
                }}
                onKeyDown={(e) =>
                  handleInputKeyDown(e, isDesktopDropdownOpen, setIsDesktopDropdownOpen)
                }
                aria-label="Search Products, Brands & Categories"
                aria-autocomplete="list"
                aria-expanded={isDesktopDropdownOpen && Boolean(normalizedQuery)}
                className="peer w-full h-10 pl-3.5 lg:pl-4 pr-9 lg:pr-10 pt-3.5 pb-1 text-xs font-semibold text-slate-800 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
              />
              <label
                htmlFor="navbar-search-desktop"
                className="absolute left-3.5 lg:left-4 right-9 top-1 text-[9px] font-bold text-slate-400 uppercase tracking-wider transition-all peer-placeholder-shown:top-2.5 peer-placeholder-shown:text-xs peer-placeholder-shown:font-medium peer-placeholder-shown:text-slate-500 peer-focus:top-1 peer-focus:text-[9px] peer-focus:font-bold peer-focus:text-indigo-600 pointer-events-none truncate"
              >
                Search Products, Brands &amp; Categories
              </label>
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setIsDesktopDropdownOpen(false);
                  }}
                  title="Clear search"
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <Search className="absolute right-3 lg:right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              )}

              {isDesktopDropdownOpen && renderSuggestionsDropdown()}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextOpen = !isMobileSearchOpen;
                setIsMobileSearchOpen(nextOpen);
                if (nextOpen) {
                  window.setTimeout(() => {
                    desktopSearchInputRef.current?.focus();
                  }, 30);
                }
              }}
              aria-label={isMobileSearchOpen ? 'Close search' : 'Search products'}
              aria-expanded={isMobileSearchOpen}
              className="lg:hidden p-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition flex items-center justify-center min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px]"
              title={isMobileSearchOpen ? 'Close Search' : 'Search'}
            >
              {isMobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {myOrdersCount > 0 && (
              <button
                type="button"
                onClick={onOpenMyOrders}
                title="My Orders"
                aria-label="My Orders"
                className="hidden lg:flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition text-xs font-bold whitespace-nowrap min-h-[40px]"
              >
                <Package className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>My Orders</span>
                <span className="bg-indigo-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-black tabular-nums">
                  {myOrdersCount}
                </span>
              </button>
            )}

            {/* My Wishlist Button (Square icon on mobile & tablet, full pill on lg+ desktop) */}
            <button
              type="button"
              onClick={onOpenWishlist}
              title="My Wishlist"
              aria-label={`My Wishlist (${wishlistCount} saved)`}
              className="relative flex items-center justify-center gap-1.5 p-2 lg:px-3 lg:py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition text-xs font-bold whitespace-nowrap min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px]"
            >
              <Heart
                className={`w-4 h-4 shrink-0 ${
                  wishlistCount > 0 ? 'fill-rose-500 text-rose-500' : 'text-slate-700'
                }`}
              />
              <span className="hidden lg:inline">My Wishlist</span>
              {wishlistCount > 0 && (
                <>
                  <motion.span
                    key={`wl-m-${wishlistCount}`}
                    initial={{ scale: 0.5 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                    className="lg:hidden absolute -top-1.5 -right-1.5 bg-rose-500 text-white font-black text-[10px] w-4 h-4 rounded-full flex items-center justify-center shadow-xs border border-white tabular-nums"
                  >
                    {wishlistCount}
                  </motion.span>
                  <motion.span
                    key={`wl-d-${wishlistCount}`}
                    initial={{ scale: 0.5 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                    className="hidden lg:inline bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-black tabular-nums"
                  >
                    {wishlistCount}
                  </motion.span>
                </>
              )}
            </button>

            {/* Cart Button */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={onOpenCart}
              className="relative p-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition flex items-center justify-center min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] shrink-0"
              title="Shopping Cart"
            >
              <ShoppingBag className="w-4 h-4" />
              <AnimatePresence>
                {cartCount > 0 && (
                  <motion.span
                    key={`cart-badge-${cartCount}`}
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.4, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                    className="absolute -top-1.5 -right-1.5 bg-indigo-600 text-white font-black text-[10px] w-5 h-5 rounded-full flex items-center justify-center shadow-md border-2 border-white tabular-nums"
                  >
                    {cartCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>

            {/* User Auth / Menu (Preserved Login System - Zero Owner/Admin Badges) */}
            {currentUser ? (
              <div className="relative pl-1.5 sm:pl-2 border-l border-slate-200 shrink-0">
                <button
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  aria-label="Account Menu"
                  className="flex items-center justify-center gap-1.5 lg:gap-2 p-0 lg:px-2 lg:py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px]"
                  aria-expanded={isUserMenuOpen}
                >
                  <div className="hidden lg:flex flex-col items-end text-right">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Account
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate max-w-[120px]">
                      {currentUser.name}
                    </span>
                  </div>
                  {currentUser.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name}
                      referrerPolicy="no-referrer"
                      className="w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] lg:w-8 lg:h-8 rounded-xl lg:rounded-lg border-2 border-indigo-500 object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] lg:w-8 lg:h-8 rounded-xl lg:rounded-lg bg-slate-100 hover:bg-slate-200 lg:bg-indigo-100 border border-slate-200 lg:border-indigo-500 flex items-center justify-center text-indigo-700 font-bold text-xs shrink-0">
                      {currentUser.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .substring(0, 2)}
                    </div>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden lg:block" />
                </button>

                {isUserMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setIsUserMenuOpen(false)}
                    />
                    <div className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-24px))] bg-white rounded-2xl shadow-xl border border-slate-200 py-2 z-20 animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-4 py-2.5 border-b border-slate-100">
                        <p className="text-xs font-bold text-slate-800 truncate">{currentUser.name}</p>
                        <p className="text-[11px] font-medium text-slate-400 truncate">
                          {currentUser.email}
                        </p>
                        <span className="inline-block mt-1 bg-indigo-50 text-indigo-700 text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase">
                          Signed In
                        </span>
                      </div>

                      {onOpenProfile && (
                        <div className="py-1.5 border-b border-slate-100">
                          <button
                            type="button"
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              onOpenProfile();
                            }}
                            className="w-full text-left px-4 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 flex items-center justify-between transition"
                          >
                            <span className="flex items-center gap-2">
                              <UserIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>My Profile &amp; Orders</span>
                            </span>
                            <span className="text-[11px] font-semibold text-indigo-600">
                              View
                            </span>
                          </button>
                        </div>
                      )}

                      {/* My Wishlist Link */}
                      <div className="py-1.5 border-b border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onOpenWishlist();
                          }}
                          className="w-full text-left px-4 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 flex items-center justify-between transition"
                        >
                          <span className="flex items-center gap-2">
                            <Heart
                              className={`w-4 h-4 shrink-0 ${
                                wishlistCount > 0 ? 'fill-rose-500 text-rose-500' : 'text-rose-500'
                              }`}
                            />
                            <span>My Wishlist</span>
                          </span>
                          <span className="text-[11px] font-bold text-rose-600 tabular-nums">
                            {wishlistCount} {wishlistCount === 1 ? 'item' : 'items'}
                          </span>
                        </button>
                      </div>

                      {/* Track Order Link */}
                      {onOpenTrackOrder && (
                        <div className="py-1.5 border-b border-slate-100">
                          <button
                            type="button"
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              onOpenTrackOrder();
                            }}
                            className="w-full text-left px-4 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 flex items-center justify-between transition"
                          >
                            <span className="flex items-center gap-2">
                              <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>Track Order by #</span>
                            </span>
                            <span className="text-[11px] font-semibold text-indigo-600">
                              Lookup
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Order History Section */}
                      <div className="py-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onOpenMyOrders();
                          }}
                          className="w-full text-left px-4 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 flex items-center justify-between transition"
                        >
                          <span className="flex items-center gap-2">
                            <Package className="w-4 h-4 text-indigo-600 shrink-0" />
                            <span>Order History</span>
                          </span>
                          <span className="text-[11px] font-bold text-indigo-600 tabular-nums">
                            {myOrdersCount} {myOrdersCount === 1 ? 'order' : 'orders'}
                          </span>
                        </button>

                        {recentOrders.length === 0 ? (
                          <p className="px-4 pt-1 pb-1 text-[11px] text-slate-400">
                            No previous purchases yet.
                          </p>
                        ) : (
                          <div className="mt-1 px-2 space-y-1">
                            {recentOrders.slice(0, 3).map((ord) => (
                              <button
                                key={ord.id}
                                type="button"
                                onClick={() => {
                                  setIsUserMenuOpen(false);
                                  onOpenMyOrders();
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-xl bg-slate-50 hover:bg-indigo-50/70 transition flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="font-mono text-[11px] font-bold text-slate-900 truncate">
                                    {ord.orderNumber}
                                  </p>
                                  <p className="text-[10px] text-slate-500 capitalize truncate">
                                    {ord.orderStatus} &middot; {new Date(ord.createdAt).toLocaleDateString()}
                                  </p>
                                </div>
                                <span className="text-[11px] font-black text-indigo-600 tabular-nums shrink-0">
                                  {formatCurrency(ord.total)}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="border-t border-slate-100 pt-1 mt-1">
                        <button
                          onClick={() => {
                            setIsUserMenuOpen(false);
                            onLogout();
                          }}
                          className="w-full text-left px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition"
                        >
                          <LogOut className="w-4 h-4 text-rose-500" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <button
                onClick={onOpenAuth}
                aria-label="Sign In"
                className="px-2.5 lg:px-3.5 py-2 bg-slate-900 hover:bg-indigo-600 text-white rounded-xl transition flex items-center justify-center gap-1.5 text-xs font-bold shadow-xs shrink-0 whitespace-nowrap min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px]"
              >
                <LogIn className="w-4 h-4" />
                <span className="hidden lg:inline">Sign In</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Search Bar */}
        {isMobileSearchOpen && (
          <div className="md:hidden pb-3 pt-1 animate-in slide-in-from-top duration-200">
            <div ref={mobileSearchRef} className="relative">
              <input
                type="text"
                placeholder="Search products, brands, categories..."
                value={searchQuery}
                onFocus={() => {
                  if (normalizedQuery) setIsMobileDropdownOpen(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsMobileDropdownOpen(true);
                }}
                onKeyDown={(e) =>
                  handleInputKeyDown(e, isMobileDropdownOpen, setIsMobileDropdownOpen)
                }
                aria-label="Search products"
                aria-autocomplete="list"
                aria-expanded={isMobileDropdownOpen && Boolean(normalizedQuery)}
                autoFocus
                className="w-full h-11 pl-10 pr-16 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setIsMobileDropdownOpen(false);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 rounded-lg inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}

              {isMobileDropdownOpen && renderSuggestionsDropdown()}
            </div>
          </div>
        )}
      </div>
    </header>
    <div aria-hidden="true" className="h-[85px] sm:h-[93px] shrink-0 print:hidden" />
  </>
  );
};
