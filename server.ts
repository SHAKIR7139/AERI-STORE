import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { handleAiEditProduct } from "./api/ai-edit-product";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "1mb" }));

// =============================================================================
// Hidden /admin Password Authentication (Server-Side Verification & Scrypt Hash)
// =============================================================================
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory first-run claimed scrypt hash when process.env.ADMIN_PASSWORD is unset
let claimedPasswordHash: { salt: string; hash: string } | null = null;

function hashPasswordScrypt(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, usedSalt, 64).toString("hex");
  return { salt: usedSalt, hash: derived };
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a).digest();
  const digestB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function getConfiguredAdminPassword(): string {
  const raw = (process.env.ADMIN_PASSWORD || "").trim();
  if (!raw || raw === "MY_ADMIN_PASSWORD") return "";
  return raw;
}

function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: "admin",
      exp: Date.now() + TOKEN_TTL_MS,
      jti: crypto.randomBytes(8).toString("hex"),
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payloadB64)
    .digest("base64url");
  if (!constantTimeCompareStrings(sigB64, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    return parsed?.role === "admin" && typeof parsed?.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdminAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || !verifyAdminToken(token)) {
    return res.status(401).json({ success: false, error: "Unauthorized. Please log in again." });
  }
  return next();
}

app.get("/api/admin/status", (_req, res) => {
  if (getConfiguredAdminPassword()) {
    return res.json({ mode: "env" });
  }
  if (claimedPasswordHash) {
    return res.json({ mode: "claimed" });
  }
  return res.json({ mode: "unclaimed" });
});

app.post("/api/admin/setup", (req, res) => {
  if (getConfiguredAdminPassword()) {
    return res.status(409).json({
      success: false,
      error: "Admin password is already configured via environment secrets.",
    });
  }
  if (claimedPasswordHash) {
    return res.status(409).json({
      success: false,
      error: "Admin password has already been claimed. Please sign in.",
    });
  }
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (password.length < 4 || password.length > 128) {
    return res.status(400).json({
      success: false,
      error: "Password must be between 4 and 128 characters.",
    });
  }
  claimedPasswordHash = hashPasswordScrypt(password);
  const token = issueAdminToken();
  return res.json({ success: true, token });
});

app.post("/api/admin/login", (req, res) => {
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!password) {
    return res.status(400).json({ success: false, error: "Password is required." });
  }

  const envPass = getConfiguredAdminPassword();
  if (envPass) {
    if (!constantTimeCompareStrings(password, envPass)) {
      return res.status(401).json({ success: false, error: "Incorrect admin password." });
    }
    return res.json({ success: true, token: issueAdminToken() });
  }

  if (!claimedPasswordHash) {
    return res.status(400).json({
      success: false,
      error: "Admin password has not been set yet.",
    });
  }

  const candidate = hashPasswordScrypt(password, claimedPasswordHash.salt);
  const bufA = Buffer.from(candidate.hash, "hex");
  const bufB = Buffer.from(claimedPasswordHash.hash, "hex");
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return res.status(401).json({ success: false, error: "Incorrect admin password." });
  }

  return res.json({ success: true, token: issueAdminToken() });
});

app.post("/api/admin/change-password", requireAdminAuth, (req, res) => {
  if (getConfiguredAdminPassword()) {
    return res.status(409).json({
      success: false,
      error: "Password is managed via environment secrets (ADMIN_PASSWORD).",
    });
  }
  if (!claimedPasswordHash) {
    return res.status(400).json({
      success: false,
      error: "Admin password has not been set yet.",
    });
  }
  const currentPassword =
    typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword =
    typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

  const candidate = hashPasswordScrypt(currentPassword, claimedPasswordHash.salt);
  const bufA = Buffer.from(candidate.hash, "hex");
  const bufB = Buffer.from(claimedPasswordHash.hash, "hex");
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return res.status(401).json({ success: false, error: "Current password is incorrect." });
  }
  if (newPassword.length < 4 || newPassword.length > 128) {
    return res.status(400).json({
      success: false,
      error: "New password must be between 4 and 128 characters.",
    });
  }
  claimedPasswordHash = hashPasswordScrypt(newPassword);
  return res.json({ success: true, token: issueAdminToken() });
});

app.get("/api/admin/verify", (req, res) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || !verifyAdminToken(token)) {
    return res.status(401).json({ authenticated: false });
  }
  return res.json({ authenticated: true });
});

// =============================================================================
// Operational Store Data (Non-Secret Catalog Overrides, Settings, WhatsApp Orders)
// =============================================================================
interface StoredProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  originalPrice?: number;
  category: string;
  image: string;
  rating: number;
  reviewsCount: number;
  stock: number;
  featured: boolean;
  active: boolean;
  tags: string[];
  createdAt: string;
  updatedAt?: string;
}

interface StoredCategory {
  id: string;
  name: string;
  slug: string;
  icon: string;
  description: string;
  createdAt?: string;
  updatedAt?: string;
}

interface StoredPublicSettings {
  storeName: string;
  supportPhone: string;
  baseShippingFee: number;
  freeShippingThreshold: number;
  customized?: boolean;
  updatedAt?: string;
}

interface WhatsAppOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  price: number;
}

interface WhatsAppOrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  items: WhatsAppOrderItem[];
  subtotal: number;
  deliveryCharges: number;
  total: number;
  status: "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
  createdAt: string;
}

interface StoreOperationalState {
  customProducts: StoredProduct[];
  deletedProductIds: string[];
  samplesEnabled: boolean;
  customCategories: StoredCategory[];
  deletedCategoryIds: string[];
  settings: StoredPublicSettings;
  whatsappOrders: WhatsAppOrderRecord[];
  ownerAuthClaimed?: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const STATE_FILE = path.resolve(DATA_DIR, "store-state.json");

const DEFAULT_STATE: StoreOperationalState = {
  customProducts: [],
  deletedProductIds: [],
  samplesEnabled: true,
  customCategories: [],
  deletedCategoryIds: [],
  settings: {
    storeName: "Aeri Store",
    supportPhone: "03193976872",
    baseShippingFee: 150,
    freeShippingThreshold: 5000,
    customized: false,
  },
  whatsappOrders: [],
  ownerAuthClaimed: false,
};

function loadOperationalState(): StoreOperationalState {
  try {
    if (!STATE_FILE.startsWith(DATA_DIR + path.sep)) return structuredClone(DEFAULT_STATE);
    if (!fs.existsSync(STATE_FILE)) return structuredClone(DEFAULT_STATE);
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const rawSettings =
      parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {};
    const normalizedSettingsName =
      typeof rawSettings.storeName === "string"
        ? rawSettings.storeName.replace(/Aeri\.Store/gi, "Aeri Store")
        : DEFAULT_STATE.settings.storeName;
    return {
      customProducts: Array.isArray(parsed.customProducts) ? parsed.customProducts : [],
      deletedProductIds: Array.isArray(parsed.deletedProductIds) ? parsed.deletedProductIds : [],
      samplesEnabled: parsed.samplesEnabled !== false,
      customCategories: Array.isArray(parsed.customCategories) ? parsed.customCategories : [],
      deletedCategoryIds: Array.isArray(parsed.deletedCategoryIds) ? parsed.deletedCategoryIds : [],
      settings: {
        ...DEFAULT_STATE.settings,
        ...rawSettings,
        storeName: normalizedSettingsName,
      },
      whatsappOrders: Array.isArray(parsed.whatsappOrders) ? parsed.whatsappOrders : [],
      ownerAuthClaimed: Boolean(parsed.ownerAuthClaimed),
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let storeState: StoreOperationalState = loadOperationalState();

function persistOperationalState(): void {
  try {
    if (!STATE_FILE.startsWith(DATA_DIR + path.sep)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(storeState, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to persist store operational state:", err);
  }
}

function clampStr(val: unknown, max: number): string {
  return typeof val === "string" ? val.trim().slice(0, max) : "";
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

function isValidSafeId(id: string): boolean {
  return /^[a-zA-Z0-9_\-]{1,128}$/.test(id);
}

function isSafeImageSrc(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/") ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  );
}

// =============================================================================
// Public Media Proxy Route (/api/media/:id -> Firestore /media/{id})
// =============================================================================
interface CachedMediaEntry {
  mimeType: string;
  buffer: Buffer;
}

const MEDIA_CACHE = new Map<string, CachedMediaEntry>();
const MEDIA_CACHE_MAX = 150;

function getFirebaseRestConfig(): { projectId: string; databaseId: string; apiKey: string } {
  try {
    const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      return {
        projectId: String(parsed.projectId || "gen-lang-client-0447055008"),
        databaseId: String(parsed.firestoreDatabaseId || "(default)"),
        apiKey: String(parsed.apiKey || ""),
      };
    }
  } catch {
    // Fallback below
  }
  return {
    projectId: "gen-lang-client-0447055008",
    databaseId: "ai-studio-aeristoreelectro-bb2883d2-2e53-46e2-b5e2-4c3c4766887e",
    apiKey: process.env.FIREBASE_API_KEY || "",
  };
}

function escapeXmlValue(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toSitemapDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function buildCanonicalProductSlug(name: string, brand?: string, fallbackId?: string): string {
  const norm = (val: string) =>
    (val || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const nameSlug = norm(name);
  const brandSlug = norm(brand || "");
  let combined = nameSlug;
  if (!combined) {
    combined = brandSlug || norm(fallbackId || "product") || "product";
  } else if (brandSlug && !`-${nameSlug}-`.includes(`-${brandSlug}-`)) {
    combined = `${brandSlug}-${nameSlug}`;
  }
  return combined.slice(0, 180).replace(/-+$/g, "") || "product";
}

function getFirestoreDocLastmod(doc: any): string {
  const candidates = [
    doc?.fields?.updatedAt?.timestampValue,
    doc?.updateTime,
    doc?.createTime,
  ]
    .filter((v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v))
    .map((v) => v.slice(0, 10));
  if (candidates.length === 0) return new Date().toISOString().slice(0, 10);
  return candidates.reduce((latest, curr) => (curr > latest ? curr : latest));
}

async function queryPublicFirestoreCollection(collectionId: string, fieldPaths: string[]) {
  const cfg = getFirebaseRestConfig();
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    cfg.projectId;
  const databaseId =
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    cfg.databaseId;
  const apiKey =
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    cfg.apiKey;

  const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;
  const runQueryUrl = `${baseDocsUrl}:runQuery`;
  const candidateUrls = apiKey
    ? [`${runQueryUrl}?key=${encodeURIComponent(apiKey)}`, runQueryUrl]
    : [runQueryUrl];

  const docs: Array<{
    name?: string;
    createTime?: string;
    updateTime?: string;
    fields?: Record<string, any>;
  }> = [];
  let lastDocName: string | null = null;
  const pageSize = 500;

  for (let page = 0; page < 20; page += 1) {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId }],
      select: { fields: fieldPaths.map((fieldPath) => ({ fieldPath })) },
      orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
      limit: pageSize,
    };
    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastDocName }],
        before: false,
      };
    }

    let upstream: Response | null = null;
    for (const targetUrl of candidateUrls) {
      const attempt = await fetch(targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ structuredQuery }),
        signal: AbortSignal.timeout(8000),
      });
      if (attempt.ok) {
        upstream = attempt;
        break;
      }
      upstream = attempt;
    }
    if (!upstream || !upstream.ok) {
      throw new Error(`Firestore ${collectionId} failed: HTTP ${upstream?.status ?? "unknown"}`);
    }
    const rows = (await upstream.json()) as Array<{ document?: any }>;
    if (!Array.isArray(rows)) break;
    let docsInPage = 0;
    let pageLastName: string | null = null;
    for (const row of rows) {
      if (!row?.document?.name) continue;
      docsInPage += 1;
      pageLastName = row.document.name;
      docs.push(row.document);
    }
    if (docsInPage < pageSize || !pageLastName) break;
    lastDocName = pageLastName;
  }
  return docs;
}

// 301 Permanent Redirect for old/stale/id product slugs so Google links never break
app.get("/", async (req, res, next) => {
  const requestedProduct =
    typeof req.query.product === "string" ? req.query.product.trim() : "";
  if (!requestedProduct) return next();

  try {
    const productDocs = await queryPublicFirestoreCollection("products", [
      "id",
      "name",
      "slug",
      "brand",
      "previousSlugs",
      "active",
    ]);
    const targetLower = requestedProduct.toLowerCase();

    for (const doc of productDocs) {
      if (doc.fields?.active?.booleanValue === false) continue;
      const docId = doc.name?.split("/").pop() || "";
      const id = doc.fields?.id?.stringValue?.trim() || docId;
      const name = doc.fields?.name?.stringValue?.trim() || "";
      const storedSlug = doc.fields?.slug?.stringValue?.trim() || "";
      const brand = doc.fields?.brand?.stringValue?.trim() || "";
      const canonicalSlug = buildCanonicalProductSlug(name || storedSlug, brand, id);
      const prevVals = doc.fields?.previousSlugs?.arrayValue?.values || [];
      const previousSlugs = prevVals
        .map((v: any) => String(v?.stringValue || "").trim().toLowerCase())
        .filter(Boolean);

      const isMatch =
        canonicalSlug.toLowerCase() === targetLower ||
        storedSlug.toLowerCase() === targetLower ||
        id === requestedProduct ||
        previousSlugs.includes(targetLower);

      if (isMatch && canonicalSlug !== requestedProduct) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        return res.redirect(301, `/?product=${encodeURIComponent(canonicalSlug)}`);
      }
    }
  } catch (err) {
    console.warn("Product slug 301 check skipped:", err);
  }
  return next();
});

app.get("/sitemap.xml", async (req, res) => {
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");

  const siteOrigin = "https://aeri-store.vercel.app";
  const policyPages = ["about", "shipping", "returns", "privacy", "terms", "faq"];

  const slugify = (val: string) =>
    val
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const pickLatest = (a: string | undefined, b: string) => (!a || b > a ? b : a);

  try {
    const cfg = getFirebaseRestConfig();
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      cfg.projectId;
    const databaseId =
      process.env.FIREBASE_DATABASE_ID ||
      process.env.VITE_FIREBASE_DATABASE_ID ||
      cfg.databaseId;
    const apiKey =
      process.env.FIREBASE_API_KEY ||
      process.env.VITE_FIREBASE_API_KEY ||
      cfg.apiKey;

    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents`;

    const fetchSettingsMeta = async () => {
      const settingsUrl = `${baseDocsUrl}/settings/store`;
      const candidateUrls = apiKey
        ? [`${settingsUrl}?key=${encodeURIComponent(apiKey)}`, settingsUrl]
        : [settingsUrl];
      for (const targetUrl of candidateUrls) {
        const attempt = await fetch(targetUrl, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(8000),
        });
        if (!attempt.ok) continue;
        const doc: any = await attempt.json();
        const hiddenValues = doc?.fields?.hiddenBrands?.arrayValue?.values || [];
        return {
          lastmod: getFirestoreDocLastmod(doc),
          hiddenBrands: new Set<string>(
            hiddenValues
              .map((v: any) => String(v?.stringValue || "").trim().toLowerCase())
              .filter(Boolean)
          ),
        };
      }
      return {
        lastmod: new Date().toISOString().slice(0, 10),
        hiddenBrands: new Set<string>(),
      };
    };

    const [productsRes, categoriesRes, brandsRes, settingsRes] = await Promise.allSettled([
      queryPublicFirestoreCollection("products", [
        "id",
        "name",
        "slug",
        "brand",
        "category",
        "active",
        "updatedAt",
      ]),
      queryPublicFirestoreCollection("categories", ["id", "name", "slug", "updatedAt"]),
      queryPublicFirestoreCollection("brands", ["id", "name", "slug", "updatedAt"]),
      fetchSettingsMeta(),
    ]);

    if (
      productsRes.status === "rejected" &&
      categoriesRes.status === "rejected" &&
      brandsRes.status === "rejected" &&
      settingsRes.status === "rejected"
    ) {
      throw productsRes.reason || new Error("All Firestore sitemap queries failed");
    }

    const productDocs = productsRes.status === "fulfilled" ? productsRes.value : [];
    const categoryDocs = categoriesRes.status === "fulfilled" ? categoriesRes.value : [];
    const brandDocs = brandsRes.status === "fulfilled" ? brandsRes.value : [];
    const settingsMeta =
      settingsRes.status === "fulfilled"
        ? settingsRes.value
        : { lastmod: new Date().toISOString().slice(0, 10), hiddenBrands: new Set<string>() };

    const categoryDocDate = new Map<string, { slug: string; lastmod: string }>();
    for (const doc of categoryDocs) {
      const name = doc.fields?.name?.stringValue?.trim() || "";
      const slug = doc.fields?.slug?.stringValue?.trim() || slugify(name);
      if (!slug) continue;
      const lastmod = getFirestoreDocLastmod(doc);
      categoryDocDate.set(slug.toLowerCase(), { slug, lastmod });
      if (name) categoryDocDate.set(name.toLowerCase(), { slug, lastmod });
    }

    const brandDocDate = new Map<string, { slug: string; lastmod: string }>();
    for (const doc of brandDocs) {
      const name = doc.fields?.name?.stringValue?.trim() || "";
      const slug = doc.fields?.slug?.stringValue?.trim() || slugify(name);
      if (!slug) continue;
      if (name && settingsMeta.hiddenBrands.has(name.toLowerCase())) continue;
      const lastmod = getFirestoreDocLastmod(doc);
      brandDocDate.set(slug.toLowerCase(), { slug, lastmod });
      if (name) brandDocDate.set(name.toLowerCase(), { slug, lastmod });
    }

    const entryMap = new Map<
      string,
      { loc: string; lastmod: string; changefreq: string; priority: string }
    >();
    const addEntry = (loc: string, lastmod: string, changefreq: string, priority: string) => {
      const existing = entryMap.get(loc);
      if (!existing || lastmod > existing.lastmod) {
        entryMap.set(loc, { loc, lastmod, changefreq, priority });
      }
    };

    const liveCategoryLastmod = new Map<string, { slug: string; lastmod: string }>();
    const liveBrandLastmod = new Map<string, { slug: string; lastmod: string }>();

    for (const doc of productDocs) {
      if (doc.fields?.active?.booleanValue === false) continue;
      const docId = doc.name?.split("/").pop() || "";
      const id = doc.fields?.id?.stringValue?.trim() || docId;
      const name = doc.fields?.name?.stringValue?.trim() || "";
      const storedSlug = doc.fields?.slug?.stringValue?.trim() || "";
      const brandName = doc.fields?.brand?.stringValue?.trim() || "";
      const catName = doc.fields?.category?.stringValue?.trim() || "";
      const lastmod = getFirestoreDocLastmod(doc);

      const canonicalSlug = buildCanonicalProductSlug(name || storedSlug, brandName, id);
      if (canonicalSlug) {
        addEntry(
          `${siteOrigin}/?product=${encodeURIComponent(canonicalSlug)}`,
          lastmod,
          "weekly",
          "0.8"
        );
      }

      if (catName) {
        const matched =
          categoryDocDate.get(catName.toLowerCase()) || categoryDocDate.get(slugify(catName));
        const finalSlug = matched?.slug || slugify(catName);
        if (finalSlug) {
          const mergedDate = pickLatest(matched?.lastmod, lastmod);
          const prev = liveCategoryLastmod.get(finalSlug.toLowerCase());
          liveCategoryLastmod.set(finalSlug.toLowerCase(), {
            slug: finalSlug,
            lastmod: pickLatest(prev?.lastmod, mergedDate),
          });
        }
      }

      if (brandName && !settingsMeta.hiddenBrands.has(brandName.toLowerCase())) {
        const matched =
          brandDocDate.get(brandName.toLowerCase()) || brandDocDate.get(slugify(brandName));
        const finalSlug = matched?.slug || slugify(brandName);
        if (finalSlug) {
          const mergedDate = pickLatest(matched?.lastmod, lastmod);
          const prev = liveBrandLastmod.get(finalSlug.toLowerCase());
          liveBrandLastmod.set(finalSlug.toLowerCase(), {
            slug: finalSlug,
            lastmod: pickLatest(prev?.lastmod, mergedDate),
          });
        }
      }
    }

    for (const cat of liveCategoryLastmod.values()) {
      addEntry(`${siteOrigin}/?category=${encodeURIComponent(cat.slug)}`, cat.lastmod, "weekly", "0.7");
    }

    for (const brand of liveBrandLastmod.values()) {
      addEntry(`${siteOrigin}/?brand=${encodeURIComponent(brand.slug)}`, brand.lastmod, "weekly", "0.7");
    }

    for (const page of policyPages) {
      addEntry(`${siteOrigin}/?page=${encodeURIComponent(page)}`, settingsMeta.lastmod, "monthly", "0.5");
    }

    const today = new Date().toISOString().slice(0, 10);
    const entries = Array.from(entryMap.values());
    const latestDate = entries.reduce(
      (latest, item) => (item.lastmod > latest ? item.lastmod : latest),
      today
    );

    const urlEntries = entries
      .map(
        (entry) => `  <url>
    <loc>${escapeXmlValue(entry.loc)}</loc>
    <lastmod>${escapeXmlValue(entry.lastmod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
      )
      .join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteOrigin}/</loc>
    <lastmod>${escapeXmlValue(latestDate)}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>${urlEntries ? `\n${urlEntries}` : ""}
</urlset>
`;

    return res.status(200).send(req.method === "HEAD" ? undefined : xml);
  } catch (err) {
    console.error("Dynamic sitemap Firestore fallback:", err);
    const today = new Date().toISOString().slice(0, 10);
    const fallbackXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteOrigin}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
    return res.status(200).send(req.method === "HEAD" ? undefined : fallbackXml);
  }
});

app.get("/api/media/:id", async (req, res) => {
  const id = clampStr(req.params.id, 128);
  if (!isValidSafeId(id)) {
    return res.status(400).send("Invalid media ID");
  }

  const cached = MEDIA_CACHE.get(id);
  if (cached) {
    MEDIA_CACHE.delete(id);
    MEDIA_CACHE.set(id, cached);
    res.setHeader("Content-Type", cached.mimeType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    return res.status(200).send(cached.buffer);
  }

  try {
    const { projectId, databaseId } = getFirebaseRestConfig();
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/media/${encodeURIComponent(id)}`;

    const upstream = await fetch(firestoreUrl, {
      headers: { Accept: "application/json" },
    });
    if (!upstream.ok) {
      return res.status(404).send("Media not found");
    }

    const docJson: any = await upstream.json();
    const fields = docJson?.fields || {};
    const rawMime = String(fields?.mimeType?.stringValue || "image/jpeg");
    const mimeType = ["image/jpeg", "image/png", "image/webp"].includes(rawMime)
      ? rawMime
      : "image/jpeg";
    const rawData = String(fields?.data?.stringValue || "");
    if (!rawData) {
      return res.status(404).send("Media data empty");
    }

    const cleanBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
    const buffer = Buffer.from(cleanBase64, "base64");
    if (buffer.length === 0) {
      return res.status(404).send("Invalid media payload");
    }

    if (MEDIA_CACHE.size >= MEDIA_CACHE_MAX) {
      const oldestKey = MEDIA_CACHE.keys().next().value;
      if (oldestKey) MEDIA_CACHE.delete(oldestKey);
    }
    MEDIA_CACHE.set(id, { mimeType, buffer });

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    return res.status(200).send(buffer);
  } catch (err) {
    console.error("Failed to fetch media asset:", err);
    return res.status(502).send("Media service error");
  }
});

// Public Storefront Catalog & Settings (No PII / No Orders)
app.get("/api/store/public", (_req, res) => {
  res.json({
    customProducts: storeState.customProducts,
    deletedProductIds: storeState.deletedProductIds,
    samplesEnabled: storeState.samplesEnabled,
    customCategories: storeState.customCategories,
    deletedCategoryIds: storeState.deletedCategoryIds,
    settings: storeState.settings,
  });
});

app.get("/api/admin/owner-auth-status", (_req, res) => {
  res.json({ claimed: Boolean(storeState.ownerAuthClaimed) });
});

app.post("/api/admin/owner-auth-claimed", (_req, res) => {
  storeState.ownerAuthClaimed = true;
  persistOperationalState();
  res.json({ success: true, claimed: true });
});

// Public WhatsApp COD Checkout Order Logging
app.post("/api/whatsapp-orders", (req, res) => {
  const customerName = clampStr(req.body?.customerName, 120);
  const phone = clampStr(req.body?.phone, 30);
  const address = clampStr(req.body?.address, 300);
  const city = clampStr(req.body?.city, 80);
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

  if (!customerName || phone.replace(/\D/g, "").length < 7 || address.length < 3 || !city) {
    return res.status(400).json({ success: false, error: "Invalid customer order details." });
  }
  if (rawItems.length === 0 || rawItems.length > 50) {
    return res.status(400).json({ success: false, error: "Order must contain 1 to 50 items." });
  }

  const items: WhatsAppOrderItem[] = [];
  for (const it of rawItems) {
    const productName = clampStr(it?.productName || it?.name, 160);
    const productId = clampStr(it?.productId || "item", 128) || "item";
    const quantity = Math.floor(Number(it?.quantity ?? 0));
    const price = Number(it?.price ?? 0);
    if (!productName || !Number.isFinite(quantity) || quantity < 1 || quantity > 999 || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ success: false, error: "Invalid order item values." });
    }
    items.push({ productId, productName, quantity, price });
  }

  const subtotal = Math.max(0, Number(req.body?.subtotal ?? 0));
  const deliveryCharges = Math.max(0, Number(req.body?.deliveryCharges ?? 0));
  const total = Math.max(0, Number(req.body?.total ?? subtotal + deliveryCharges));

  if (!Number.isFinite(subtotal) || !Number.isFinite(deliveryCharges) || !Number.isFinite(total)) {
    return res.status(400).json({ success: false, error: "Invalid order totals." });
  }

  const record: WhatsAppOrderRecord = {
    id: `wa_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    orderNumber: `AERI-${Math.floor(100000 + Math.random() * 900000)}`,
    customerName,
    phone,
    address,
    city,
    items,
    subtotal,
    deliveryCharges,
    total,
    status: "pending",
    createdAt: new Date().toISOString(),
  };

  storeState.whatsappOrders.unshift(record);
  if (storeState.whatsappOrders.length > 500) {
    storeState.whatsappOrders = storeState.whatsappOrders.slice(0, 500);
  }
  persistOperationalState();

  return res.status(201).json({ success: true, order: record });
});

function escapeHtml(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSimpleValidEmail(email: string): boolean {
  return email.length >= 5 && email.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

app.post("/api/orders/notify", async (req, res) => {
  const orderNumber = clampStr(req.body?.orderNumber, 40);
  const customerName = clampStr(req.body?.customerName, 120);
  const customerEmail = clampStr(req.body?.customerEmail, 150).toLowerCase();
  const customerPhone = clampStr(req.body?.customerPhone, 30);
  const address = clampStr(req.body?.address, 300);
  const city = clampStr(req.body?.city, 80);
  const paymentMethod = clampStr(req.body?.paymentMethod, 40) || "cod";
  const promoCode = clampStr(req.body?.promoCode, 40);
  const storeName = clampStr(req.body?.storeName, 100) || storeState.settings.storeName || "Aeri Store";
  const supportEmail = clampStr(req.body?.supportEmail, 150).toLowerCase();
  const supportPhone = clampStr(req.body?.supportPhone, 30) || storeState.settings.supportPhone;
  const subtotal = Math.max(0, Number(req.body?.subtotal || 0));
  const discount = Math.max(0, Number(req.body?.discount || 0));
  const shippingFee = Math.max(0, Number(req.body?.shippingFee || 0));
  const total = Math.max(0, Number(req.body?.total || 0));
  const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];

  if (!orderNumber || !customerName || rawItems.length === 0) {
    return res.status(400).json({ success: false, error: "Invalid order notification payload." });
  }

  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  if (!resendApiKey || resendApiKey === "MY_RESEND_API_KEY") {
    return res.json({ success: true, sent: false, configured: false });
  }

  const recipients: string[] = [];
  if (isSimpleValidEmail(customerEmail) && customerEmail !== "guest@aeri.store") {
    recipients.push(customerEmail);
  }
  if (isSimpleValidEmail(supportEmail) && !recipients.includes(supportEmail)) {
    recipients.push(supportEmail);
  }

  if (recipients.length === 0) {
    return res.json({ success: true, sent: false, configured: true });
  }

  const itemsHtml = rawItems
    .map((it: any) => {
      const name = escapeHtml(clampStr(it?.productName, 160));
      const variant = clampStr(it?.selectedVariant, 60);
      const qty = Math.max(1, Math.floor(Number(it?.quantity || 1)));
      const price = Math.max(0, Number(it?.price || 0));
      return `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">${name}${
        variant ? ` <span style="color:#64748b;">(${escapeHtml(variant)})</span>` : ""
      }</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;text-align:center;">${qty}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;text-align:right;font-weight:600;">Rs. ${(
          price * qty
        ).toLocaleString()}</td>
      </tr>`;
    })
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0f172a;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:20px;">${escapeHtml(storeName)} — Order Confirmation</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#cbd5e1;">Order #${escapeHtml(orderNumber)}</p>
      </div>
      <div style="padding:22px 24px;">
        <p style="margin:0 0 14px;font-size:14px;color:#334155;">Hi <strong>${escapeHtml(customerName)}</strong>, thank you for your order! We have received your request and will dispatch it soon.</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:18px;font-size:13px;color:#334155;">
          <div><strong>Phone:</strong> ${escapeHtml(customerPhone)}</div>
          <div style="margin-top:4px;"><strong>Delivery Address:</strong> ${escapeHtml(address)}, ${escapeHtml(city)}</div>
          <div style="margin-top:4px;"><strong>Payment Method:</strong> ${escapeHtml(paymentMethod.toUpperCase())}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px 10px;text-align:left;font-size:12px;color:#475569;">Item</th>
              <th style="padding:8px 10px;text-align:center;font-size:12px;color:#475569;">Qty</th>
              <th style="padding:8px 10px;text-align:right;font-size:12px;color:#475569;">Amount</th>
            </tr>
          </thead>
          <tbody>${itemsHtml}</tbody>
        </table>
        <div style="border-top:1px solid #e2e8f0;padding-top:12px;font-size:13px;color:#334155;">
          <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Subtotal:</span><span>Rs. ${subtotal.toLocaleString()}</span></div>
          ${
            discount > 0
              ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;color:#059669;"><span>Discount${
                  promoCode ? ` (${escapeHtml(promoCode)})` : ""
                }:</span><span>-Rs. ${discount.toLocaleString()}</span></div>`
              : ""
          }
          <div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span>Delivery Charges:</span><span>${
            shippingFee === 0 ? "FREE" : `Rs. ${shippingFee.toLocaleString()}`
          }</span></div>
          <div style="display:flex;justify-content:space-between;font-size:16px;font-weight:700;color:#0f172a;padding-top:6px;border-top:1px dashed #cbd5e1;"><span>Total Payable:</span><span>Rs. ${total.toLocaleString()}</span></div>
        </div>
        <p style="margin:18px 0 0;font-size:12px;color:#64748b;">Need help? Contact us on WhatsApp at ${escapeHtml(supportPhone)}.</p>
      </div>
    </div>
  `;

  try {
    const emailFrom = (process.env.EMAIL_FROM || "").trim() || `${storeName} <onboarding@resend.dev>`;
    const upstream = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom,
        to: recipients,
        subject: `${storeName} Order Confirmation #${orderNumber}`,
        html,
      }),
    });

    if (!upstream.ok) {
      const errBody = await upstream.text().catch(() => "");
      console.warn("Resend notification skipped/failed:", upstream.status, errBody.slice(0, 200));
      return res.status(200).json({ success: true, sent: false, configured: true });
    }

    return res.json({ success: true, sent: true, configured: true });
  } catch (err) {
    console.warn("Order notification request error:", err);
    return res.status(200).json({ success: true, sent: false, configured: true });
  }
});

// =============================================================================
// Protected Admin API Endpoints (Password Token Required)
// =============================================================================
app.get("/api/admin/orders", requireAdminAuth, (_req, res) => {
  res.json({ orders: storeState.whatsappOrders });
});

app.patch("/api/admin/orders/:id", requireAdminAuth, (req, res) => {
  const id = clampStr(req.params.id, 128);
  const status = req.body?.status;
  const allowed = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"];
  if (!isValidSafeId(id) || !allowed.includes(status)) {
    return res.status(400).json({ success: false, error: "Invalid order ID or status." });
  }
  const idx = storeState.whatsappOrders.findIndex((o) => o.id === id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: "Order not found." });
  }
  storeState.whatsappOrders[idx].status = status;
  persistOperationalState();
  return res.json({ success: true, order: storeState.whatsappOrders[idx] });
});

app.delete("/api/admin/orders/:id", requireAdminAuth, (req, res) => {
  const id = clampStr(req.params.id, 128);
  if (!isValidSafeId(id)) {
    return res.status(400).json({ success: false, error: "Invalid order ID." });
  }
  storeState.whatsappOrders = storeState.whatsappOrders.filter((o) => o.id !== id);
  persistOperationalState();
  return res.json({ success: true });
});

app.post("/api/admin/products", requireAdminAuth, (req, res) => {
  const name = clampStr(req.body?.name, 160);
  const category = clampStr(req.body?.category, 80) || "General";
  const image = clampStr(req.body?.image, 2000);
  const description = clampStr(req.body?.description, 3000) || name;
  const price = Number(req.body?.price);
  const originalPriceRaw = req.body?.originalPrice !== undefined ? Number(req.body.originalPrice) : 0;
  const stock = Math.floor(Number(req.body?.stock));

  if (!name || !image || !isSafeImageSrc(image)) {
    return res.status(400).json({ success: false, error: "Valid product name and image link are required." });
  }
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
    return res.status(400).json({ success: false, error: "Price and stock must be valid numbers." });
  }

  const requestedId = clampStr(req.body?.id, 128);
  const id = requestedId && isValidSafeId(requestedId) ? requestedId : `prod_${Date.now()}`;
  const now = new Date().toISOString();

  const product: StoredProduct = {
    id,
    name,
    slug: slugify(name).slice(0, 180),
    description,
    price,
    ...(Number.isFinite(originalPriceRaw) && originalPriceRaw > 0 ? { originalPrice: originalPriceRaw } : {}),
    category,
    image,
    rating: Number(req.body?.rating ?? 5) || 5,
    reviewsCount: Math.max(0, Math.floor(Number(req.body?.reviewsCount ?? 0))),
    stock,
    featured: Boolean(req.body?.featured),
    active: req.body?.active !== false,
    tags: Array.isArray(req.body?.tags)
      ? req.body.tags.slice(0, 10).map((t: unknown) => clampStr(t, 50)).filter(Boolean)
      : [category],
    createdAt: clampStr(req.body?.createdAt, 64) || now,
    updatedAt: now,
  };

  storeState.customProducts = [
    product,
    ...storeState.customProducts.filter((p) => p.id !== id),
  ];
  storeState.deletedProductIds = storeState.deletedProductIds.filter((x) => x !== id);
  persistOperationalState();

  return res.status(201).json({ success: true, product });
});

app.put("/api/admin/products/:id", requireAdminAuth, (req, res) => {
  const id = clampStr(req.params.id, 128);
  if (!isValidSafeId(id)) {
    return res.status(400).json({ success: false, error: "Invalid product ID." });
  }
  const name = clampStr(req.body?.name, 160);
  const category = clampStr(req.body?.category, 80) || "General";
  const image = clampStr(req.body?.image, 2000);
  const description = clampStr(req.body?.description, 3000) || name;
  const price = Number(req.body?.price);
  const originalPriceRaw = req.body?.originalPrice !== undefined ? Number(req.body.originalPrice) : 0;
  const stock = Math.floor(Number(req.body?.stock));

  if (!name || !image || !isSafeImageSrc(image)) {
    return res.status(400).json({ success: false, error: "Valid product name and image link are required." });
  }
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0) {
    return res.status(400).json({ success: false, error: "Price and stock must be valid numbers." });
  }

  const existing = storeState.customProducts.find((p) => p.id === id);
  const now = new Date().toISOString();
  const updated: StoredProduct = {
    id,
    name,
    slug: slugify(name).slice(0, 180),
    description,
    price,
    ...(Number.isFinite(originalPriceRaw) && originalPriceRaw > 0 ? { originalPrice: originalPriceRaw } : {}),
    category,
    image,
    rating: existing?.rating ?? (Number(req.body?.rating ?? 5) || 5),
    reviewsCount: existing?.reviewsCount ?? Math.max(0, Math.floor(Number(req.body?.reviewsCount ?? 0))),
    stock,
    featured: Boolean(req.body?.featured),
    active: req.body?.active !== false,
    tags: Array.isArray(req.body?.tags)
      ? req.body.tags.slice(0, 10).map((t: unknown) => clampStr(t, 50)).filter(Boolean)
      : existing?.tags || [category],
    createdAt: existing?.createdAt || clampStr(req.body?.createdAt, 64) || now,
    updatedAt: now,
  };

  storeState.customProducts = [
    updated,
    ...storeState.customProducts.filter((p) => p.id !== id),
  ];
  storeState.deletedProductIds = storeState.deletedProductIds.filter((x) => x !== id);
  persistOperationalState();

  return res.json({ success: true, product: updated });
});

app.delete("/api/admin/products/:id", requireAdminAuth, (req, res) => {
  const id = clampStr(req.params.id, 128);
  if (!isValidSafeId(id)) {
    return res.status(400).json({ success: false, error: "Invalid product ID." });
  }
  storeState.customProducts = storeState.customProducts.filter((p) => p.id !== id);
  if (!storeState.deletedProductIds.includes(id)) {
    storeState.deletedProductIds.push(id);
  }
  persistOperationalState();
  return res.json({ success: true });
});

app.post("/api/admin/samples/load", requireAdminAuth, (_req, res) => {
  storeState.samplesEnabled = true;
  storeState.deletedProductIds = storeState.deletedProductIds.filter(
    (id) => !id.startsWith("sample-")
  );
  storeState.deletedCategoryIds = storeState.deletedCategoryIds.filter(
    (id) => !id.startsWith("cat-")
  );
  persistOperationalState();
  return res.json({ success: true });
});

app.post("/api/admin/samples/clear", requireAdminAuth, (_req, res) => {
  storeState.samplesEnabled = false;
  storeState.customProducts = storeState.customProducts.filter(
    (p) => !p.id.startsWith("sample-") && !p.tags.includes("sample-demo")
  );
  persistOperationalState();
  return res.json({ success: true });
});

app.post("/api/admin/categories", requireAdminAuth, (req, res) => {
  const name = clampStr(req.body?.name, 80);
  const description = clampStr(req.body?.description, 300);
  if (!name) {
    return res.status(400).json({ success: false, error: "Category name is required." });
  }
  const slug = slugify(name).slice(0, 100);
  const id = `cat_${slug}_${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const category: StoredCategory = {
    id,
    name,
    slug,
    icon: "Package",
    description,
    createdAt: now,
    updatedAt: now,
  };
  storeState.customCategories.push(category);
  storeState.deletedCategoryIds = storeState.deletedCategoryIds.filter((x) => x !== id);
  persistOperationalState();
  return res.status(201).json({ success: true, category });
});

app.delete("/api/admin/categories/:id", requireAdminAuth, (req, res) => {
  const id = clampStr(req.params.id, 128);
  if (!isValidSafeId(id)) {
    return res.status(400).json({ success: false, error: "Invalid category ID." });
  }
  storeState.customCategories = storeState.customCategories.filter((c) => c.id !== id);
  if (!storeState.deletedCategoryIds.includes(id)) {
    storeState.deletedCategoryIds.push(id);
  }
  persistOperationalState();
  return res.json({ success: true });
});

app.put("/api/admin/settings", requireAdminAuth, (req, res) => {
  const supportPhone = clampStr(req.body?.supportPhone, 30);
  const baseShippingFee = Number(req.body?.baseShippingFee);
  const freeShippingThreshold = Number(req.body?.freeShippingThreshold);
  const storeName = clampStr(req.body?.storeName, 100) || storeState.settings.storeName;

  if (!supportPhone || supportPhone.replace(/\D/g, "").length < 7) {
    return res.status(400).json({ success: false, error: "Please enter a valid WhatsApp number." });
  }
  if (!Number.isFinite(baseShippingFee) || baseShippingFee < 0) {
    return res.status(400).json({ success: false, error: "Shipping fee must be 0 or greater." });
  }
  if (!Number.isFinite(freeShippingThreshold) || freeShippingThreshold < 0) {
    return res.status(400).json({ success: false, error: "Free shipping amount must be 0 or greater." });
  }

  storeState.settings = {
    storeName,
    supportPhone,
    baseShippingFee,
    freeShippingThreshold,
    customized: true,
    updatedAt: new Date().toISOString(),
  };
  persistOperationalState();
  return res.json({ success: true, settings: storeState.settings });
});

// =============================================================================
// Gemini AI Product Editor (Authenticated Owner Portal Route)
// =============================================================================
app.all("/api/ai-edit-product", (req, res) => {
  void handleAiEditProduct(req, res);
});

// =============================================================================
// Gemini Description Generator
// =============================================================================
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

app.post("/api/generate-description", async (req, res) => {
  try {
    const { productName, category, keyFeatures } = req.body;
    const ai = getGeminiClient();

    if (!ai) {
      return res.json({
        success: false,
        message: "GEMINI_API_KEY is not configured in environment.",
        description: `Premium ${productName} designed for exceptional quality, durability, and daily performance in ${category}.`,
      });
    }

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Write an appealing, professional, SEO-friendly 2-sentence product description for an e-commerce store.
Product Name: ${productName}
Category: ${category}
Key Features: ${keyFeatures || "High quality, modern design, sleek finish"}
Keep it engaging, sales-focused, and concise. Do not use quotes or markdown heading markup.`,
    });

    res.json({
      success: true,
      description:
        response.text?.trim() ||
        `High-performance ${productName} with sleek ergonomics.`,
    });
  } catch (err: any) {
    console.error("Gemini API Error:", err);
    res.status(500).json({
      success: false,
      error: err.message,
      description: `High-quality ${req.body.productName || "product"} with reliable performance.`,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });

    app.get("/owner-portal/sw.js", (_req, res) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Service-Worker-Allowed", "/owner-portal");
      res.sendFile(path.resolve(process.cwd(), "public/owner-portal/sw.js"));
    });

    app.get("/owner-manifest.webmanifest", (_req, res) => {
      res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
      res.sendFile(path.resolve(process.cwd(), "public/owner-manifest.webmanifest"));
    });

    app.get(["/owner-portal", "/owner-portal/*", "/admin.html"], async (req, res, next) => {
      try {
        const adminHtmlPath = path.resolve(process.cwd(), "admin.html");
        const rawHtml = fs.readFileSync(adminHtmlPath, "utf8");
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ "Content-Type": "text/html" }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get(["/owner-portal", "/owner-portal/*", "/admin.html"], (_req, res) => {
      res.sendFile(path.join(distPath, "admin.html"));
    });
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
