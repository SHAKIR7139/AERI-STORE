import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Product, ProductReview } from '../types';
import { lockBodyScroll } from '../utils/scrollLock';
import { MediaImg } from './MediaImg';
import { X, Star, Package, AlertCircle, Send } from 'lucide-react';

interface WriteReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  defaultReviewerName?: string;
  onSubmit: (input: {
    productId: string;
    reviewerName: string;
    rating: number;
    comment: string;
  }) => Promise<ProductReview>;
  onSuccess?: (review: ProductReview) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

const isSafeImageUrl = (url: string): boolean => {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  );
};

export const WriteReviewModal: React.FC<WriteReviewModalProps> = ({
  isOpen,
  onClose,
  product,
  defaultReviewerName = '',
  onSubmit,
  onSuccess,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoveredRating, setHoveredRating] = useState<number | null>(null);
  const [reviewerName, setReviewerName] = useState<string>(defaultReviewerName);
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setRating(5);
    setHoveredRating(null);
    setReviewerName(defaultReviewerName || '');
    setComment('');
    setSubmitting(false);
    setError(null);
    setImgFailed(false);
  }, [isOpen, product?.id, defaultReviewerName]);

  useEffect(() => {
    if (!isOpen) return;
    return lockBodyScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !product || typeof document === 'undefined') return null;

  const displayRating = hoveredRating ?? rating;
  const thumbSrc = product.images?.[0] || product.image || '';
  const hasValidThumb = Boolean(thumbSrc) && isSafeImageUrl(thumbSrc) && !imgFailed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanName = reviewerName.trim();
    const cleanComment = comment.trim();

    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (rating < 1 || rating > 5) {
      setError('Please select a rating from 1 to 5 stars.');
      return;
    }
    if (!cleanComment) {
      setError('Please write your review before submitting.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const created = await onSubmit({
        productId: product.id,
        reviewerName: cleanName,
        rating,
        comment: cleanComment,
      });
      onSuccess?.(created);
      onClose();
    } catch (err: unknown) {
      const rawMessage = err instanceof Error ? err.message : '';
      let friendly = 'Unable to submit your review right now. Please try again.';
      if (rawMessage && !rawMessage.startsWith('{')) {
        friendly = rawMessage;
      } else if (rawMessage.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawMessage);
          if (typeof parsed?.error === 'string' && parsed.error) {
            friendly = parsed.error;
          }
        } catch {
          // Keep default fallback error message
        }
      }
      setError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      onClick={() => {
        if (!submitting) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
      }}
      className="z-[60] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="write-review-modal-title"
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        style={{
          maxHeight: '90vh',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
        }}
        className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
              {hasValidThumb ? (
                <MediaImg
                  src={thumbSrc}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="w-5 h-5 text-indigo-400" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="write-review-modal-title"
                className="text-sm sm:text-base font-extrabold text-slate-900"
              >
                Write a Review
              </h2>
              <p className="text-xs text-slate-500 truncate">{product.name}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close review modal"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 transition disabled:opacity-50 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Star Rating Picker */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="text-xs font-bold text-slate-800">
                Your Rating <span className="text-rose-500">*</span>
              </label>
              <span className="text-xs font-bold text-amber-600 tabular-nums">
                {displayRating}/5 &middot; {RATING_LABELS[displayRating]}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Star rating"
              onMouseLeave={() => setHoveredRating(null)}
              className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 w-fit"
            >
              {[1, 2, 3, 4, 5].map((starValue) => {
                const isActive = starValue <= displayRating;
                return (
                  <button
                    key={starValue}
                    type="button"
                    role="radio"
                    aria-checked={rating === starValue}
                    aria-label={`${starValue} ${starValue === 1 ? 'star' : 'stars'} - ${RATING_LABELS[starValue]}`}
                    onMouseEnter={() => setHoveredRating(starValue)}
                    onClick={() => {
                      setRating(starValue);
                      if (error) setError(null);
                    }}
                    className="p-1.5 rounded-lg hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-transform"
                  >
                    <Star
                      className={`w-6 h-6 transition-colors ${
                        isActive
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300 hover:text-amber-300'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reviewer Name */}
          <div>
            <label
              htmlFor="write-review-name"
              className="block text-xs font-bold text-slate-800 mb-1.5"
            >
              Your Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="write-review-name"
              type="text"
              required
              maxLength={80}
              value={reviewerName}
              onChange={(e) => {
                setReviewerName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Ali Raza"
              disabled={submitting}
              className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-slate-50"
            />
          </div>

          {/* Review Comment */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="write-review-comment"
                className="text-xs font-bold text-slate-800"
              >
                Your Review <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-400 font-medium tabular-nums">
                {comment.length}/1000
              </span>
            </div>
            <textarea
              id="write-review-comment"
              required
              rows={4}
              maxLength={1000}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Share your experience with build quality, performance, and delivery..."
              disabled={submitting}
              className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 disabled:bg-slate-50 resize-y min-h-[96px]"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Submitting...' : 'Submit Review'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
