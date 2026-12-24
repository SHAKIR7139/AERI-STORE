import React, { useState } from 'react';
import {
  Sparkles,
  Loader2,
  Check,
  X,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Image as ImageIcon,
} from 'lucide-react';
import type { DraftImageItem } from '../types';

export interface ProductSpecRow {
  key: string;
  value: string;
}

export interface ProductAiEditableFields {
  name: string;
  description: string;
  size: string;
  variants: string;
  category: string;
  brand: string;
  specs: ProductSpecRow[];
}

export interface ProductAiSuggestion {
  name?: string;
  description?: string;
  size?: string;
  variants?: string;
  category?: string;
  brand?: string;
  specs?: ProductSpecRow[];
  summary: string;
}

type EditableFieldKey =
  | 'name'
  | 'description'
  | 'size'
  | 'variants'
  | 'category'
  | 'brand'
  | 'specs';

const FIELD_LABELS: Record<EditableFieldKey, string> = {
  name: 'Product Name',
  description: 'Description',
  size: 'Size',
  variants: 'Variants / Colors',
  category: 'Category',
  brand: 'Brand',
  specs: 'Specifications',
};

const QUICK_ACTIONS: Array<{ label: string; instruction: string }> = [
  {
    label: 'Full Listing',
    instruction:
      'Improve the product name for SEO, write a clear persuasive description for Pakistan buyers, and suggest accurate specifications based on the provided info.',
  },
  {
    label: 'SEO Title & Desc',
    instruction:
      'Rewrite the product name and description to be SEO-friendly for Google searches in Pakistan while keeping all model numbers and facts exact.',
  },
  {
    label: 'Auto-Fill Specs',
    instruction:
      'Extract and organize clean key-value specifications from the product name, description, and photo (if attached). Do not change other fields unless needed.',
  },
  {
    label: 'Short & Catchy',
    instruction:
      'Make the description short, clear, and easy to scan on mobile for Cash on Delivery shoppers in Pakistan.',
  },
  {
    label: 'Fix Grammar',
    instruction:
      'Fix spelling, capitalization, and grammar in the product name and description without changing any facts.',
  },
];

interface AiProductEditorPanelProps {
  currentValues: ProductAiEditableFields;
  price: string;
  oldPrice: string;
  sku: string;
  availableCategories: string[];
  availableBrands: string[];
  mainImage?: DraftImageItem;
  isOnline: boolean;
  getIdToken: () => Promise<string | null>;
  onApply: (patch: Partial<ProductAiEditableFields>, snapshotBefore: ProductAiEditableFields) => void;
  onUndo: (snapshot: ProductAiEditableFields) => void;
}

async function readBlobAsInlineImage(
  image?: DraftImageItem
): Promise<{ mimeType: string; data: string } | null> {
  if (!image) return null;

  const allowed = ['image/jpeg', 'image/png', 'image/webp'];

  if (image.blob && image.blob.size > 0 && image.blob.size <= 380_000) {
    const mime = allowed.includes(image.blob.type.toLowerCase())
      ? image.blob.type.toLowerCase()
      : 'image/jpeg';
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.readAsDataURL(image.blob!);
    });
    const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (base64 && base64.length <= 510_000) {
      return { mimeType: mime, data: base64 };
    }
  }

  if (image.thumbnailDataUrl?.startsWith('data:image/')) {
    const match = image.thumbnailDataUrl.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i
    );
    if (match) {
      const normalizedMime =
        match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      if (match[2].length <= 510_000) {
        return { mimeType: normalizedMime, data: match[2] };
      }
    }
  }

  return null;
}

export const AiProductEditorPanel: React.FC<AiProductEditorPanelProps> = ({
  currentValues,
  price,
  oldPrice,
  sku,
  availableCategories,
  availableBrands,
  mainImage,
  isOnline,
  getIdToken,
  onApply,
  onUndo,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [instruction, setInstruction] = useState('');
  const [includePhoto, setIncludePhoto] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [suggestion, setSuggestion] = useState<ProductAiSuggestion | null>(null);
  const [selectedFields, setSelectedFields] = useState<Record<EditableFieldKey, boolean>>({
    name: true,
    description: true,
    size: true,
    variants: true,
    category: true,
    brand: true,
    specs: true,
  });
  const [undoSnapshot, setUndoSnapshot] = useState<ProductAiEditableFields | null>(null);
  const [appliedSummary, setAppliedSummary] = useState('');

  const canAttachPhoto = Boolean(
    mainImage &&
      ((mainImage.blob && mainImage.blob.size > 0 && mainImage.blob.size <= 380_000) ||
        mainImage.thumbnailDataUrl?.startsWith('data:image/'))
  );

  const changedKeys: EditableFieldKey[] = suggestion
    ? (['name', 'description', 'category', 'brand', 'size', 'variants', 'specs'] as EditableFieldKey[]).filter(
        (key) => {
          if (key === 'specs') {
            return Array.isArray(suggestion.specs) && suggestion.specs.length > 0;
          }
          return typeof suggestion[key] === 'string' && suggestion[key]!.trim().length > 0;
        }
      )
    : [];

  const selectedCount = changedKeys.filter((k) => selectedFields[k]).length;

  const runAiEdit = async (customInstruction?: string) => {
    const finalInstruction = (customInstruction ?? instruction).trim();
    if (!finalInstruction) {
      setErrorMsg('Write what you want AI to edit, or tap a quick button below.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('AI Editor requires an internet connection.');
      return;
    }
    if (customInstruction) {
      setInstruction(customInstruction);
    }

    setLoading(true);
    setErrorMsg('');
    setSuggestion(null);
    setAppliedSummary('');

    try {
      const idToken = await getIdToken();
      if (!idToken) {
        setErrorMsg('Please sign in again to use AI Editor.');
        return;
      }

      const inlineImage =
        includePhoto && canAttachPhoto ? await readBlobAsInlineImage(mainImage).catch(() => null) : null;

      const response = await fetch('/api/ai-edit-product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          instruction: finalInstruction,
          product: {
            name: currentValues.name,
            price,
            oldPrice,
            sku,
            size: currentValues.size,
            variants: currentValues.variants,
            category: currentValues.category,
            brand: currentValues.brand,
            description: currentValues.description,
            specs: currentValues.specs.filter((r) => r.key.trim() && r.value.trim()),
          },
          availableCategories,
          availableBrands,
          image: inlineImage,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        suggestion?: ProductAiSuggestion;
      } | null;

      if (!response.ok || !payload?.success || !payload.suggestion) {
        setErrorMsg(payload?.error || 'Could not generate AI edits. Please try again.');
        return;
      }

      setSuggestion(payload.suggestion);
      setSelectedFields({
        name: true,
        description: true,
        size: true,
        variants: true,
        category: true,
        brand: true,
        specs: true,
      });
    } catch {
      setErrorMsg('Network error while contacting AI Editor. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplySelected = () => {
    if (!suggestion) return;
    const patch: Partial<ProductAiEditableFields> = {};
    for (const key of changedKeys) {
      if (!selectedFields[key]) continue;
      if (key === 'specs' && suggestion.specs) {
        patch.specs = suggestion.specs.map((r) => ({ key: r.key, value: r.value }));
      } else if (key !== 'specs' && typeof suggestion[key] === 'string') {
        patch[key] = suggestion[key];
      }
    }
    if (Object.keys(patch).length === 0) return;

    const snapshot: ProductAiEditableFields = {
      ...currentValues,
      specs: currentValues.specs.map((r) => ({ key: r.key, value: r.value })),
    };
    setUndoSnapshot(snapshot);
    setAppliedSummary(suggestion.summary);
    onApply(patch, snapshot);
    setSuggestion(null);
  };

  const handleUndoLast = () => {
    if (!undoSnapshot) return;
    onUndo(undoSnapshot);
    setUndoSnapshot(null);
    setAppliedSummary('');
  };

  return (
    <div className="border border-indigo-200 bg-indigo-50/60 rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-50 transition"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-indigo-950">Edit with AI</div>
            <div className="text-[11px] text-indigo-700 truncate">
              Write in English or Roman Urdu to polish title, description, or specs
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-indigo-600 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-indigo-600 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-indigo-100">
          <div className="flex flex-wrap gap-1.5 pt-2">
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.label}
                type="button"
                disabled={loading || !isOnline}
                onClick={() => void runAiEdit(action.instruction)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 hover:border-indigo-400 hover:bg-indigo-50 text-[11px] font-semibold text-indigo-800 transition disabled:opacity-50"
              >
                {action.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={instruction}
              maxLength={800}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runAiEdit();
                }
              }}
              placeholder="e.g. Title SEO friendly banao, 3-line description aur specs likho..."
              className="flex-1 min-h-[40px] px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="button"
              disabled={loading || !isOnline}
              onClick={() => void runAiEdit()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition shrink-0 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Editing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Run AI</span>
                </>
              )}
            </button>
          </div>

          {canAttachPhoto && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-900 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePhoto}
                onChange={(e) => setIncludePhoto(e.target.checked)}
                className="w-3.5 h-3.5 accent-indigo-600"
              />
              <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
              <span>Analyze main product photo too</span>
            </label>
          )}

          {!isOnline && (
            <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              You are offline. Reconnect to use AI editing.
            </p>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {appliedSummary && undoSnapshot && !suggestion && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-2">
              <div className="text-[11px] text-emerald-900 flex items-center gap-1.5 min-w-0">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">Applied: {appliedSummary}</span>
              </div>
              <button
                type="button"
                onClick={handleUndoLast}
                className="px-2 py-1 rounded-md bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Undo AI Edit</span>
              </button>
            </div>
          )}

          {suggestion && (
            <div className="bg-white border border-indigo-200 rounded-xl p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">AI Suggestions Ready</p>
                  <p className="text-[11px] text-slate-600">{suggestion.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestion(null)}
                  aria-label="Dismiss AI suggestions"
                  className="p-1 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {changedKeys.length === 0 ? (
                <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
                  No field changes were needed. Try giving a more specific instruction.
                </p>
              ) : (
                <>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {changedKeys.map((key) => {
                      const isChecked = selectedFields[key];
                      return (
                        <label
                          key={key}
                          className={`block border rounded-lg p-2 cursor-pointer transition ${
                            isChecked
                              ? 'border-indigo-300 bg-indigo-50/40'
                              : 'border-slate-200 bg-slate-50/60 opacity-75'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedFields((prev) => ({
                                  ...prev,
                                  [key]: e.target.checked,
                                }))
                              }
                              className="w-3.5 h-3.5 accent-indigo-600"
                            />
                            <span className="text-[11px] font-bold text-slate-800">
                              {FIELD_LABELS[key]}
                            </span>
                            {key === 'name' && (
                              <span className="text-[10px] text-indigo-700 font-medium">
                                (URL updates on Save)
                              </span>
                            )}
                          </div>

                          {key === 'specs' && suggestion.specs ? (
                            <div className="pl-5 space-y-0.5 text-[11px] text-slate-700">
                              {suggestion.specs.map((row, idx) => (
                                <div key={idx}>
                                  <span className="font-semibold text-slate-900">{row.key}:</span>{' '}
                                  {row.value}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="pl-5 space-y-0.5">
                              {currentValues[key] && (
                                <p className="text-[11px] text-slate-400 line-through line-clamp-1">
                                  {String(currentValues[key])}
                                </p>
                              )}
                              <p className="text-[11px] text-slate-800 whitespace-pre-line">
                                {String(suggestion[key] || '')}
                              </p>
                            </div>
                          )}
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSuggestion(null)}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={selectedCount === 0}
                      onClick={handleApplySelected}
                      className="min-h-[36px] px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply Selected ({selectedCount})</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
