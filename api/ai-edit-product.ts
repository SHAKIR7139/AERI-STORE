import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

const OWNER_EMAIL = 'shakiraliaeri94@gmail.com';
const MODEL_NAME = 'gemini-3.5-flash-lite';
const MAX_IMAGE_BASE64_LEN = 520_000; // ~390KB binary image max
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VERIFY_TIMEOUT_MS = 8000;

interface SpecRow {
  key: string;
  value: string;
}

interface AiEditProductRequest {
  instruction?: unknown;
  product?: {
    name?: unknown;
    price?: unknown;
    oldPrice?: unknown;
    sku?: unknown;
    size?: unknown;
    variants?: unknown;
    category?: unknown;
    brand?: unknown;
    description?: unknown;
    specs?: unknown;
  };
  availableCategories?: unknown;
  availableBrands?: unknown;
  image?: {
    mimeType?: unknown;
    data?: unknown;
  } | null;
}

interface AiEditProductSuggestion {
  name?: string;
  description?: string;
  size?: string;
  variants?: string;
  category?: string;
  brand?: string;
  specs?: SpecRow[];
  summary: string;
}

type NodeLikeRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};

type NodeLikeResponse = ServerResponse & {
  status?: (code: number) => NodeLikeResponse;
  json?: (payload: unknown) => NodeLikeResponse;
  send?: (payload: unknown) => NodeLikeResponse;
};

function sendJson(res: NodeLikeResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== lower) continue;
    if (Array.isArray(value)) return value[0] || '';
    return value || '';
  }
  return '';
}

function loadFirebaseApiKey(): string {
  const envKey = (
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();
  if (envKey) return envKey;

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = fs.readFileSync(cfgPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
        return parsed.apiKey.trim();
      }
    }
  } catch {
    // Handled below
  }
  return '';
}

async function verifyOwnerFirebaseToken(
  req: NodeLikeRequest
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  const authHeader = getHeaderValue(req.headers, 'authorization');
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: 'Please sign in to the Owner Portal first.' };
  }

  const firebaseApiKey = loadFirebaseApiKey();
  if (!firebaseApiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Authentication configuration is unavailable on the server.',
    };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseApiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      }
    );

    if (!lookupRes.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Your Owner Portal session expired. Please refresh or sign in again.',
      };
    }

    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const user = data?.users?.[0];
    const email = (user?.email || '').trim().toLowerCase();

    if (!user || user.disabled || !email) {
      return { ok: false, status: 401, error: 'Invalid sign-in session.' };
    }
    if (email !== OWNER_EMAIL.toLowerCase() || user.emailVerified !== true) {
      return {
        ok: false,
        status: 403,
        error: 'Only the verified store owner can use the AI product editor.',
      };
    }

    return { ok: true, email };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to verify owner session right now. Please try again.',
    };
  }
}

async function readJsonBody(req: NodeLikeRequest): Promise<AiEditProductRequest> {
  if (req.body && typeof req.body === 'object') {
    return req.body as AiEditProductRequest;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as AiEditProductRequest;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 1_200_000;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text) as AiEditProductRequest;
}

function clampStr(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function sanitizeStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const cleaned = clampStr(item, maxLen);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

function sanitizeSpecs(value: unknown): SpecRow[] {
  if (!Array.isArray(value)) return [];
  const out: SpecRow[] = [];
  const seenKeys = new Set<string>();
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const key = clampStr(rec.key, 60);
    const val = clampStr(rec.value, 120);
    if (!key || !val) continue;
    const lower = key.toLowerCase();
    if (seenKeys.has(lower)) continue;
    seenKeys.add(lower);
    out.push({ key, value: val });
    if (out.length >= 25) break;
  }
  return out;
}

function findExactOption(candidate: string, allowedOptions: string[]): string | undefined {
  if (!candidate) return undefined;
  const lower = candidate.toLowerCase();
  return allowedOptions.find((opt) => opt.toLowerCase() === lower);
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description:
        'Improved, SEO-friendly product title (concise, natural, no clickbait, max 140 chars). Omit or return empty string if unchanged.',
    },
    description: {
      type: 'string',
      description:
        'Clean, persuasive e-commerce description for Pakistani buyers (plain text, no markdown, max 1200 chars). Omit or return empty string if unchanged.',
    },
    size: {
      type: 'string',
      description:
        'Suggested product size label if relevant (e.g. Standard, Compact, XL). Leave empty if not requested or unknown.',
    },
    variants: {
      type: 'string',
      description:
        'Comma-separated variants, colors, or editions (e.g. Matte Black, Gold, Silver). Leave empty if unknown or unchanged.',
    },
    category: {
      type: 'string',
      description:
        'Best matching category name chosen EXACTLY from the provided availableCategories list. Leave empty if current category is fine or none match.',
    },
    brand: {
      type: 'string',
      description:
        'Best matching brand name chosen EXACTLY from the provided availableBrands list. Leave empty if current brand is fine or none match.',
    },
    specs: {
      type: 'array',
      description:
        'Refined or extracted key-value product specifications (max 12 rows). Only include specs grounded in the product info, photo, or well-known model details requested by the owner. Never invent fake warranties or fake prices.',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'Short spec label, e.g. Battery, Charging, Blade Material.' },
          value: { type: 'string', description: 'Short spec value, e.g. 2000mAh, USB Type-C, Stainless Steel.' },
        },
        required: ['key', 'value'],
      },
    },
    summary: {
      type: 'string',
      description:
        'One short sentence telling the owner what was improved (same language style as the instruction when possible, or clear plain English).',
    },
  },
  required: ['summary'],
};

const SYSTEM_INSTRUCTION = [
  'You are an e-commerce product listing editor for Aeri Store in Pakistan (trimmers, shavers, grooming devices, home electronics, and smart gadgets).',
  'The store owner may write instructions in English, Roman Urdu, or a mix of both.',
  'Follow the owner instruction closely and ONLY update the fields that benefit from the instruction.',
  'Do NOT invent fake prices, fake discounts, fake warranty durations, or unverified certifications.',
  'Keep titles natural and SEO-friendly for Pakistan shoppers (no ALL CAPS spam, no emojis, no quotes).',
  'Keep descriptions scannable, trustworthy, and sales-ready in plain text (no markdown headings, no asterisks, no bullet symbols like *).',
  'For category and brand, ONLY return an exact value from the provided lists when a better match exists; otherwise leave them empty.',
  'Always preserve factual details (model number, voltage, battery mAh, SKU) already entered by the owner.',
  'Return valid JSON matching the requested schema.',
].join('\n');

export async function handleAiEditProduct(
  req: NodeLikeRequest,
  res: NodeLikeResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { success: false, error: 'Method not allowed.' });
    return;
  }

  const authCheck = await verifyOwnerFirebaseToken(req);
  if (authCheck.ok === false) {
    sendJson(res, authCheck.status, { success: false, error: authCheck.error });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    sendJson(res, 503, {
      success: false,
      error:
        'Gemini API key is not configured on the server yet. Please add GEMINI_API_KEY in Secrets / Vercel Environment Variables.',
    });
    return;
  }

  let body: AiEditProductRequest;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
    sendJson(res, isTooLarge ? 413 : 400, {
      success: false,
      error: isTooLarge
        ? 'Request payload is too large. Try disabling image analysis or using a smaller photo.'
        : 'Invalid JSON request body.',
    });
    return;
  }

  const instruction = clampStr(body.instruction, 800);
  if (!instruction) {
    sendJson(res, 400, {
      success: false,
      error: 'Please enter what you want AI to edit or choose a quick action.',
    });
    return;
  }

  const rawProduct = body.product && typeof body.product === 'object' ? body.product : {};
  const currentName = clampStr(rawProduct.name, 160);
  const currentDescription = clampStr(rawProduct.description, 3000);
  const currentCategory = clampStr(rawProduct.category, 80);
  const currentBrand = clampStr(rawProduct.brand, 80);
  const currentSize = clampStr(rawProduct.size, 80);
  const currentVariants = clampStr(rawProduct.variants, 300);
  const currentSku = clampStr(rawProduct.sku, 64);
  const currentPrice = clampStr(String(rawProduct.price ?? ''), 24);
  const currentOldPrice = clampStr(String(rawProduct.oldPrice ?? ''), 24);
  const currentSpecs = sanitizeSpecs(rawProduct.specs);

  const availableCategories = sanitizeStringArray(body.availableCategories, 50, 80);
  const availableBrands = sanitizeStringArray(body.availableBrands, 50, 80);

  let attachedImage: { mimeType: string; data: string } | null = null;
  if (body.image && typeof body.image === 'object') {
    const mimeType = clampStr(body.image.mimeType, 40).toLowerCase();
    const rawData = typeof body.image.data === 'string' ? body.image.data.trim() : '';
    const cleanedBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    if (
      ALLOWED_MIME_TYPES.has(mimeType) &&
      cleanedBase64.length > 0 &&
      cleanedBase64.length <= MAX_IMAGE_BASE64_LEN &&
      /^[A-Za-z0-9+/=]+$/.test(cleanedBase64)
    ) {
      attachedImage = { mimeType, data: cleanedBase64 };
    }
  }

  if (!currentName && !currentDescription && !attachedImage && instruction.length < 6) {
    sendJson(res, 400, {
      success: false,
      error: 'Please enter a product name, description, photo, or a more detailed instruction first.',
    });
    return;
  }

  const promptText = [
    `Owner Instruction: ${instruction}`,
    '',
    'Current Product Form Data:',
    JSON.stringify(
      {
        name: currentName,
        pricePKR: currentPrice || null,
        oldPricePKR: currentOldPrice || null,
        sku: currentSku || null,
        size: currentSize || null,
        variants: currentVariants || null,
        category: currentCategory || null,
        brand: currentBrand || null,
        description: currentDescription || null,
        specs: currentSpecs,
      },
      null,
      2
    ),
    '',
    `availableCategories: ${JSON.stringify(availableCategories)}`,
    `availableBrands: ${JSON.stringify(availableBrands)}`,
    attachedImage
      ? 'A photo of the product is attached. Use only clearly visible details from the photo (like brand, model number, color, display, accessories).'
      : 'No photo is attached.',
  ].join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const input = attachedImage
      ? [
          {
            type: 'image' as const,
            mime_type: attachedImage.mimeType,
            data: attachedImage.data,
          },
          {
            type: 'text' as const,
            text: promptText,
          },
        ]
      : promptText;

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
    });

    const rawText = (interaction.output_text || '').trim();
    if (!rawText) {
      sendJson(res, 502, {
        success: false,
        error: 'AI returned an empty response. Please try again.',
      });
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      const cleanedJson = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
    } catch {
      sendJson(res, 502, {
        success: false,
        error: 'AI returned an unexpected format. Please try again.',
      });
      return;
    }

    const suggestion: AiEditProductSuggestion = {
      summary: clampStr(parsed.summary, 280) || 'Suggested product listing improvements.',
    };

    const nextName = clampStr(parsed.name, 160);
    if (nextName && nextName !== currentName) {
      suggestion.name = nextName;
    }

    const nextDescription = clampStr(parsed.description, 3000);
    if (nextDescription && nextDescription !== currentDescription) {
      suggestion.description = nextDescription;
    }

    const nextSize = clampStr(parsed.size, 80);
    if (nextSize && nextSize !== currentSize) {
      suggestion.size = nextSize;
    }

    const nextVariants = clampStr(parsed.variants, 300);
    if (nextVariants && nextVariants !== currentVariants) {
      suggestion.variants = nextVariants;
    }

    const matchedCategory = findExactOption(clampStr(parsed.category, 80), availableCategories);
    if (matchedCategory && matchedCategory !== currentCategory) {
      suggestion.category = matchedCategory;
    }

    const matchedBrand = findExactOption(clampStr(parsed.brand, 80), availableBrands);
    if (matchedBrand && matchedBrand !== currentBrand) {
      suggestion.brand = matchedBrand;
    }

    if (Array.isArray(parsed.specs)) {
      const nextSpecs = sanitizeSpecs(parsed.specs);
      if (nextSpecs.length > 0 && JSON.stringify(nextSpecs) !== JSON.stringify(currentSpecs)) {
        suggestion.specs = nextSpecs;
      }
    }

    sendJson(res, 200, {
      success: true,
      suggestion,
    });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error('AI product editor error:', rawMsg.slice(0, 300));

    const lower = rawMsg.toLowerCase();
    if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
      sendJson(res, 429, {
        success: false,
        error: 'AI quota limit reached right now. Please wait a minute and try again.',
      });
      return;
    }
    if (lower.includes('api_key_invalid') || lower.includes('403') || lower.includes('permission_denied')) {
      sendJson(res, 502, {
        success: false,
        error: 'Gemini API key was rejected. Please check GEMINI_API_KEY in Settings > Secrets or Vercel.',
      });
      return;
    }

    sendJson(res, 502, {
      success: false,
      error: 'Could not reach the AI editor right now. Please try again in a moment.',
    });
  }
}

export default handleAiEditProduct;
