import React, { useEffect, useMemo, useState } from 'react';
import {
  Brand,
  BrandDraft,
  Product,
  ProductDraft,
  ProductSyncStatus,
  SyncLogEntry,
} from '../types';
import { formatBytes } from '../utils/imageCompressor';
import { MediaImg } from '../components/MediaImg';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UploadCloud,
  Trash2,
  Edit3,
  Image as ImageIcon,
} from 'lucide-react';

interface SyncStatusPageProps {
  isOnline: boolean;
  drafts: ProductDraft[];
  brandDrafts?: BrandDraft[];
  syncHistory: SyncLogEntry[];
  publishedProducts: Product[];
  publishedBrands?: Brand[];
  isSyncing: boolean;
  onRetryDraft: (draftId: string) => void;
  onRetryBrandDraft?: (draftId: string) => void;
  onRetryAllFailed: () => void;
  onClearFailedQueue?: () => void;
  onSyncPendingNow: () => void;
  onDeleteDraft: (draftId: string) => void;
  onDeleteBrandDraft?: (draftId: string) => void;
  onOpenDraftEdit: (draft: ProductDraft) => void;
  onOpenProductEdit: (product: Product) => void;
  onOpenBrandDraftEdit?: (draft: BrandDraft) => void;
  onOpenBrandEdit?: (brand: Brand) => void;
}

interface UnifiedSyncRow {
  id: string;
  entityType: 'product' | 'brand';
  productName: string;
  thumbnail?: string;
  blob?: Blob;
  imageCount: number;
  status: ProductSyncStatus;
  progress: number;
  attempts: number;
  errorReason?: string;
  timestamp: string;
  draft?: ProductDraft;
  brandDraft?: BrandDraft;
  product?: Product;
  brand?: Brand;
}

export const DraftThumb: React.FC<{
  src?: string;
  blob?: Blob;
  alt: string;
  className?: string;
}> = ({ src, blob, alt, className = 'w-14 h-14' }) => {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!blob) {
      setBlobUrl('');
      return;
    }
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  const resolvedSrc = blobUrl || src || '';

  if (!resolvedSrc || failed) {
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
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-xl object-cover bg-slate-100 border border-slate-200 shrink-0`}
    />
  );
};

export const ProductStatusBadge: React.FC<{
  status: ProductSyncStatus;
  progress?: number;
  onRetry?: () => void;
}> = ({ status, progress = 0, onRetry }) => {
  if (status === 'offline') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
        <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>Saved Offline - Waiting for Internet</span>
      </span>
    );
  }
  if (status === 'uploading') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-sky-100 text-sky-900 border border-sky-300 tabular-nums">
        <RefreshCw className="w-3.5 h-3.5 text-sky-700 animate-spin shrink-0" />
        <span>Uploading... {Math.min(100, Math.max(0, Math.round(progress)))}%</span>
      </span>
    );
  }
  if (status === 'failed') {
    if (onRetry) {
      return (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 transition cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Upload Failed - Tap to Retry</span>
        </button>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-600 text-white border border-rose-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Upload Failed - Tap to Retry</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
      <span>Published Successfully</span>
    </span>
  );
};

export const SyncStatusPage: React.FC<SyncStatusPageProps> = ({
  isOnline,
  drafts,
  brandDrafts = [],
  syncHistory,
  publishedProducts,
  publishedBrands = [],
  isSyncing,
  onRetryDraft,
  onRetryBrandDraft,
  onRetryAllFailed,
  onClearFailedQueue,
  onSyncPendingNow,
  onDeleteDraft,
  onDeleteBrandDraft,
  onOpenDraftEdit,
  onOpenProductEdit,
  onOpenBrandDraftEdit,
  onOpenBrandEdit,
}) => {
  const [filter, setFilter] = useState<'all' | ProductSyncStatus>('all');

  const rows = useMemo<UnifiedSyncRow[]>(() => {
    const rowMap = new Map<string, UnifiedSyncRow>();

    // 1. Published Firestore products
    for (const p of publishedProducts) {
      rowMap.set(p.id, {
        id: p.id,
        entityType: 'product',
        productName: p.name,
        thumbnail: p.images?.[0] || p.image,
        imageCount: p.images?.length || (p.image ? 1 : 0),
        status: 'published',
        progress: 100,
        attempts: 1,
        timestamp: p.updatedAt || p.createdAt || new Date().toISOString(),
        product: p,
      });
    }

    // 2. Published Firestore brands
    for (const b of publishedBrands) {
      rowMap.set(b.id, {
        id: b.id,
        entityType: 'brand',
        productName: b.name,
        thumbnail: b.logo,
        imageCount: b.logo ? 1 : 0,
        status: 'published',
        progress: 100,
        attempts: 1,
        timestamp: b.updatedAt || b.createdAt || new Date().toISOString(),
        brand: b,
      });
    }

    // 3. Overlay sync history logs
    for (const entry of syncHistory) {
      const existing = rowMap.get(entry.productId);
      const eType: 'product' | 'brand' =
        entry.entityType || existing?.entityType || 'product';
      if (entry.status === 'published') {
        rowMap.set(entry.productId, {
          id: entry.productId,
          entityType: eType,
          productName: entry.productName || existing?.productName || (eType === 'brand' ? 'Brand' : 'Product'),
          thumbnail: entry.thumbnail || existing?.thumbnail,
          imageCount: entry.imageCount ?? existing?.imageCount ?? 0,
          status: 'published',
          progress: 100,
          attempts: entry.attempts || 1,
          timestamp: entry.syncedAt || entry.updatedAt || existing?.timestamp || new Date().toISOString(),
          product: existing?.product,
          brand: existing?.brand,
        });
      }
    }

    // 4. Active Product drafts in IndexedDB
    for (const draft of drafts) {
      const firstImg = draft.images[0];
      const existing = rowMap.get(draft.id);
      rowMap.set(draft.id, {
        id: draft.id,
        entityType: 'product',
        productName: draft.productData.name,
        thumbnail: firstImg?.remoteUrl || firstImg?.thumbnailDataUrl || existing?.thumbnail,
        blob: firstImg?.blob,
        imageCount: draft.images.length,
        status: draft.syncStatus,
        progress: draft.progress,
        attempts: draft.retryCount,
        errorReason: draft.errorReason,
        timestamp: draft.updatedAt || draft.createdAt,
        draft,
        product: existing?.product,
      });
    }

    // 5. Active Brand drafts in IndexedDB
    for (const bDraft of brandDrafts) {
      const existing = rowMap.get(bDraft.id);
      rowMap.set(bDraft.id, {
        id: bDraft.id,
        entityType: 'brand',
        productName: bDraft.brandData.name,
        thumbnail:
          bDraft.logoItem?.remoteUrl ||
          bDraft.logoItem?.thumbnailDataUrl ||
          bDraft.brandData.logo ||
          existing?.thumbnail,
        blob: bDraft.logoItem?.blob,
        imageCount: bDraft.logoItem || bDraft.brandData.logo ? 1 : 0,
        status: bDraft.syncStatus,
        progress: bDraft.progress,
        attempts: bDraft.retryCount,
        errorReason: bDraft.errorReason,
        timestamp: bDraft.updatedAt || bDraft.createdAt,
        brandDraft: bDraft,
        brand: existing?.brand,
      });
    }

    const priority: Record<ProductSyncStatus, number> = {
      uploading: 0,
      failed: 1,
      offline: 2,
      published: 3,
    };

    return Array.from(rowMap.values()).sort((a, b) => {
      if (priority[a.status] !== priority[b.status]) {
        return priority[a.status] - priority[b.status];
      }
      return b.timestamp.localeCompare(a.timestamp);
    });
  }, [drafts, brandDrafts, syncHistory, publishedProducts, publishedBrands]);

  const counts = useMemo(() => {
    return {
      all: rows.length,
      offline: rows.filter((r) => r.status === 'offline').length,
      uploading: rows.filter((r) => r.status === 'uploading').length,
      failed: rows.filter((r) => r.status === 'failed').length,
      published: rows.filter((r) => r.status === 'published').length,
    };
  }, [rows]);

  const filteredRows = useMemo(
    () => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)),
    [rows, filter]
  );

  return (
    <div className="space-y-5">
      {/* Top Status & Controls Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900">Sync &amp; Upload Queue</h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{isOnline ? 'Internet Connected' : 'Offline Mode'}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Product photos (&le;800px, &le;200KB) and brand logos (&le;500px, &le;150KB) are saved locally offline when disconnected and uploaded sequentially with 3 auto-retries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {counts.offline > 0 && (
            <button
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onSyncPendingNow}
              className="min-h-[40px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Sync Offline ({counts.offline})</span>
            </button>
          )}

          {counts.failed > 0 && (
            <>
              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={onRetryAllFailed}
                className="min-h-[40px] px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Retry All Failed ({counts.failed})</span>
              </button>
              {onClearFailedQueue && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onClearFailedQueue}
                  className="min-h-[40px] px-3.5 py-2 bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-xl transition inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear Failed Queue ({counts.failed})</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-amber-800">Saved Offline</p>
          <p className="text-2xl font-bold text-amber-900 tabular-nums mt-1">{counts.offline}</p>
        </div>
        <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-sky-800">Uploading</p>
          <p className="text-2xl font-bold text-sky-900 tabular-nums mt-1">{counts.uploading}</p>
        </div>
        <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-rose-800">Upload Failed</p>
          <p className="text-2xl font-bold text-rose-900 tabular-nums mt-1">{counts.failed}</p>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
          <p className="text-xs font-semibold text-emerald-800">Published</p>
          <p className="text-2xl font-bold text-emerald-900 tabular-nums mt-1">{counts.published}</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { key: 'all', label: `All (${counts.all})` },
            { key: 'offline', label: `Saved Offline (${counts.offline})` },
            { key: 'uploading', label: `Uploading (${counts.uploading})` },
            { key: 'failed', label: `Failed (${counts.failed})` },
            { key: 'published', label: `Published (${counts.published})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              filter === tab.key
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sync Records List */}
      {filteredRows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <UploadCloud className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-900">No items in this filter</h3>
          <p className="text-xs text-slate-500 mt-1">
            Products and brands added online or saved offline will appear here with real-time upload progress and history.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRows.map((row) => {
            const dt = new Date(row.timestamp);
            const dateStr = Number.isNaN(dt.getTime())
              ? row.timestamp
              : dt.toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                });
            const timeStr = Number.isNaN(dt.getTime())
              ? ''
              : dt.toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });

            const triggerRetry = () => {
              if (row.entityType === 'brand') {
                onRetryBrandDraft?.(row.id);
              } else {
                onRetryDraft(row.id);
              }
            };

            return (
              <div
                key={`${row.entityType}_${row.id}`}
                className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3 ${
                  row.status === 'failed'
                    ? 'border-rose-300'
                    : row.status === 'uploading'
                    ? 'border-sky-300'
                    : row.status === 'offline'
                    ? 'border-amber-300'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <DraftThumb
                      src={row.thumbnail}
                      blob={row.blob}
                      alt={row.productName}
                      className="w-14 h-14"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                            row.entityType === 'brand'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.entityType === 'brand' ? 'Brand' : 'Product'}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {row.productName}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
                        <span>{dateStr}</span>
                        {timeStr && (
                          <>
                            <span>&middot;</span>
                            <span>{timeStr}</span>
                          </>
                        )}
                        <span>&middot;</span>
                        <span>
                          {row.entityType === 'brand'
                            ? row.imageCount > 0
                              ? '1 logo'
                              : 'No logo'
                            : `${row.imageCount} photo${row.imageCount === 1 ? '' : 's'}`}
                        </span>
                        {(row.draft?.retryCount || row.brandDraft?.retryCount || 0) > 0 && (
                          <>
                            <span>&middot;</span>
                            <span className="font-semibold text-rose-600">
                              Auto-retries: {row.draft?.retryCount ?? row.brandDraft?.retryCount ?? 0}/3
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <ProductStatusBadge
                      status={row.status}
                      progress={row.progress}
                      onRetry={row.status === 'failed' ? triggerRetry : undefined}
                    />

                    {row.draft && (
                      <>
                        {row.status === 'failed' && (
                          <button
                            type="button"
                            onClick={triggerRetry}
                            className="min-h-[34px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDraftEdit(row.draft!)}
                          aria-label={`Edit draft ${row.productName}`}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDraft(row.id)}
                          aria-label={`Discard draft ${row.productName}`}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </>
                    )}

                    {row.brandDraft && (
                      <>
                        {row.status === 'failed' && onRetryBrandDraft && (
                          <button
                            type="button"
                            onClick={triggerRetry}
                            className="min-h-[34px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry</span>
                          </button>
                        )}
                        {onOpenBrandDraftEdit && (
                          <button
                            type="button"
                            onClick={() => onOpenBrandDraftEdit(row.brandDraft!)}
                            aria-label={`Edit brand draft ${row.productName}`}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {onDeleteBrandDraft && (
                          <button
                            type="button"
                            onClick={() => onDeleteBrandDraft(row.id)}
                            aria-label={`Discard brand draft ${row.productName}`}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </>
                    )}

                    {!row.draft && !row.brandDraft && row.product && (
                      <button
                        type="button"
                        onClick={() => onOpenProductEdit(row.product!)}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}

                    {!row.draft && !row.brandDraft && row.brand && onOpenBrandEdit && (
                      <button
                        type="button"
                        onClick={() => onOpenBrandEdit(row.brand!)}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Breakdown for Product Drafts */}
                {row.draft && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    {row.status === 'uploading' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-semibold text-sky-800">
                          <span>
                            Uploading image {Math.min(row.draft.currentImageIndex + 1, row.draft.images.length)} of{' '}
                            {row.draft.images.length}...
                          </span>
                          <span className="tabular-nums">{Math.round(row.progress)}%</span>
                        </div>
                        <div className="w-full h-2 bg-sky-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-sky-600 transition-all duration-200 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(4, row.progress))}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {row.draft.images.map((img, idx) => (
                        <div
                          key={img.id}
                          className="bg-white border border-slate-200 rounded-lg p-2 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-700 truncate">
                              #{idx + 1} {img.name}
                            </span>
                            <span className="text-slate-400 shrink-0 tabular-nums">
                              {img.sizeBytes > 0 ? formatBytes(img.sizeBytes) : 'URL'}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-200 rounded-full ${
                                img.status === 'uploaded'
                                  ? 'bg-emerald-500'
                                  : img.status === 'failed'
                                  ? 'bg-rose-500'
                                  : img.status === 'uploading'
                                  ? 'bg-sky-500'
                                  : 'bg-amber-400'
                              }`}
                              style={{
                                width: `${
                                  img.status === 'uploaded'
                                    ? 100
                                    : img.status === 'uploading'
                                    ? Math.max(5, img.progress)
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-semibold">
                            <span
                              className={
                                img.status === 'uploaded'
                                  ? 'text-emerald-700'
                                  : img.status === 'failed'
                                  ? 'text-rose-700'
                                  : img.status === 'uploading'
                                  ? 'text-sky-700'
                                  : 'text-amber-700'
                              }
                            >
                              {img.status === 'uploaded'
                                ? 'Uploaded'
                                : img.status === 'failed'
                                ? 'Failed'
                                : img.status === 'uploading'
                                ? `Uploading ${img.progress}%`
                                : 'Queued'}
                            </span>
                            <span className="tabular-nums text-slate-500">
                              {img.status === 'uploaded' ? '100%' : `${img.progress}%`}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Progress Breakdown for Brand Drafts */}
                {row.brandDraft && row.brandDraft.logoItem && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span className="truncate">
                        Logo: {row.brandDraft.logoItem.name}
                        {row.brandDraft.logoItem.sizeBytes > 0
                          ? ` (${formatBytes(row.brandDraft.logoItem.sizeBytes)} JPG)`
                          : ''}
                      </span>
                      <span className="tabular-nums text-sky-700">
                        {row.brandDraft.logoItem.status === 'uploaded'
                          ? '100%'
                          : `${Math.round(row.progress)}%`}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 rounded-full ${
                          row.status === 'failed'
                            ? 'bg-rose-500'
                            : row.status === 'uploading'
                            ? 'bg-sky-600'
                            : 'bg-amber-400'
                        }`}
                        style={{
                          width: `${
                            row.status === 'uploading' ? Math.max(5, row.progress) : row.status === 'failed' ? 100 : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Error Reason Box when Failed */}
                {row.status === 'failed' && row.errorReason && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Failure Reason: </span>
                        <span>{row.errorReason}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={triggerRetry}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg shrink-0 self-start sm:self-auto transition"
                    >
                      Tap to Retry
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
