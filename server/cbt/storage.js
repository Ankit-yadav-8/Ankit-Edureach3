import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { query } from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ALLOWED_MIME_EXT = {
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/svg+xml": "svg",
};

function getConfig() {
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const bucket = String(process.env.SUPABASE_CBT_BUCKET || "cbt-assets").trim() || "cbt-assets";
  return { url, key, bucket };
}

export function isStorageConfigured() {
  const { url, key } = getConfig();
  return Boolean(url && key);
}

export function getBucketName() {
  return getConfig().bucket;
}

function authHeaders(extra = {}) {
  const { key } = getConfig();
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra,
  };
}

export function sanitizeStoragePath(rawPath) {
  const cleaned = String(rawPath || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || !/^[a-zA-Z0-9._/-]+$/.test(cleaned)) {
    throw new Error("Invalid storage path");
  }
  return cleaned;
}

function encodeObjectPath(storagePath) {
  return sanitizeStoragePath(storagePath)
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function buildAssetPath({
  subject = "general",
  questionId = "bank",
  role = "prompt",
  optionKey = "",
  mimeType = "image/webp",
} = {}) {
  const safeSub = String(subject || "general")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "general";
  const safeQid = String(questionId || "bank").replace(/[^a-zA-Z0-9_-]/g, "") || "bank";
  const safeRole = ["prompt", "solution", "option"].includes(role) ? role : "prompt";
  const safeOpt = optionKey ? `_${String(optionKey).replace(/[^a-zA-Z0-9]/g, "")}` : "";
  const ext = ALLOWED_MIME_EXT[String(mimeType || "").toLowerCase()] || "webp";
  const uid = crypto.randomUUID().slice(0, 12);
  return `${safeSub}/${safeQid}/${safeRole}${safeOpt}_${uid}.${ext}`;
}

export function decodeBase64Image(dataUrlOrBase64, explicitMime = "") {
  const raw = String(dataUrlOrBase64 || "").trim();
  if (!raw) throw new Error("Empty image payload");

  let mimeType = String(explicitMime || "").toLowerCase().trim();
  let base64Body = raw;

  const dataUrlMatch = raw.match(/^data:([^;]+);base64,(.+)$/is);
  if (dataUrlMatch) {
    mimeType = mimeType || dataUrlMatch[1].toLowerCase().trim();
    base64Body = dataUrlMatch[2];
  }

  if (mimeType === "image/jpg") mimeType = "image/jpeg";
  if (!ALLOWED_MIME_EXT[mimeType]) {
    throw new Error(`Unsupported image type "${mimeType || "unknown"}". Allowed: png, jpg, webp, svg.`);
  }

  const buffer = Buffer.from(base64Body, "base64");
  if (!buffer.length) throw new Error("Decoded image buffer is empty");
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds 5 MB limit (${Math.round(buffer.length / 1024)} KB)`);
  }

  return { buffer, mimeType };
}

export async function uploadImageBase64({
  dataUrlOrBase64,
  storagePath,
  mimeType,
  upsert = true,
}) {
  const { url, key, bucket } = getConfig();
  if (!url || !key) throw new Error("Supabase Storage is not configured");

  const { buffer, mimeType: resolvedMime } = decodeBase64Image(dataUrlOrBase64, mimeType);
  const safePath = sanitizeStoragePath(storagePath);
  const endpoint = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(safePath)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: authHeaders({
      "Content-Type": resolvedMime,
      "x-upsert": upsert ? "true" : "false",
    }),
    body: buffer,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase upload failed (${res.status}): ${errText}`);
  }

  const signedUrl = await createSignedUrl(safePath, 3600);
  return {
    bucket,
    storagePath: safePath,
    mimeType: resolvedMime,
    bytes: buffer.length,
    signedUrl,
  };
}

export async function createSignedUrl(storagePath, expiresInSeconds = 3600) {
  const { url, key, bucket } = getConfig();
  if (!url || !key || !storagePath) return null;

  const safePath = sanitizeStoragePath(storagePath);
  const endpoint = `${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${encodeObjectPath(safePath)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });

  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data?.signedURL) return null;
  return data.signedURL.startsWith("http")
    ? data.signedURL
    : `${url}/storage/v1${data.signedURL.startsWith("/") ? "" : "/"}${data.signedURL}`;
}

// 25-minute signed URL memory cache to eliminate redundant Supabase Storage HTTP calls
const SIGNED_URL_CACHE = new Map();
const SIGNED_CACHE_TTL_MS = 25 * 60 * 1000;

export async function createSignedUrls(paths = [], expiresInSeconds = 3600) {
  const { url, key, bucket } = getConfig();
  const map = new Map();
  const uniquePaths = [...new Set(
    (paths || [])
      .map((p) => String(p || "").trim())
      .filter((p) => p && !/^(?:https?:\/\/|data:image\/|blob:)/i.test(p))
  )];

  if (!url || !key || uniquePaths.length === 0) return map;

  const now = Date.now();
  const safePathsToSign = [];
  const canUseCache = Number(expiresInSeconds) >= 3600;

  for (const rawP of uniquePaths) {
    try {
      const sp = sanitizeStoragePath(rawP);
      const cacheKey = `${bucket}:${sp}`;
      if (canUseCache) {
        const hit = SIGNED_URL_CACHE.get(cacheKey);
        if (hit && hit.expiresAt > now) {
          map.set(rawP, hit.url);
          map.set(sp, hit.url);
          continue;
        }
      }
      safePathsToSign.push(sp);
    } catch {
      // Skip malformed legacy path strings rather than failing the whole paper load
    }
  }
  if (safePathsToSign.length === 0) return map;

  const endpoint = `${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: expiresInSeconds, paths: safePathsToSign }),
  });

  if (!res.ok) return map;
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return map;

  if (SIGNED_URL_CACHE.size > 2000) SIGNED_URL_CACHE.clear();
  for (const row of rows) {
    if (row?.path && row?.signedURL) {
      const fullUrl = row.signedURL.startsWith("http")
        ? row.signedURL
        : `${url}/storage/v1${row.signedURL.startsWith("/") ? "" : "/"}${row.signedURL}`;
      map.set(row.path, fullUrl);
      try {
        const sp = sanitizeStoragePath(row.path);
        map.set(sp, fullUrl);
        if (canUseCache) {
          SIGNED_URL_CACHE.set(`${bucket}:${sp}`, { url: fullUrl, expiresAt: now + SIGNED_CACHE_TTL_MS });
        }
      } catch {
        // Ignore if raw key isn't a valid path
      }
    }
  }
  return map;
}

export async function deleteAsset(storagePath) {
  const { url, key, bucket } = getConfig();
  if (!url || !key || !storagePath) return false;
  const safePath = sanitizeStoragePath(storagePath);
  const endpoint = `${url}/storage/v1/object/${encodeURIComponent(bucket)}`;
  const res = await fetch(endpoint, {
    method: "DELETE",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: [safePath] }),
  });
  return res.ok;
}

function resolveSigned(pathOrUrl, signedMap) {
  if (!pathOrUrl) return "";
  if (/^(?:https?:\/\/|data:image\/|blob:)/i.test(pathOrUrl)) return pathOrUrl;
  const direct = signedMap.get(pathOrUrl);
  if (direct) return direct;
  try {
    return signedMap.get(sanitizeStoragePath(pathOrUrl)) || "";
  } catch {
    return "";
  }
}

export async function hydrateQuestionsWithSignedUrls(
  questions = [],
  { includeSolution = false, expiresInSeconds = 3600 } = {}
) {
  if (!Array.isArray(questions) || questions.length === 0) return [];

  // Load normalized asset rows from cbt_question_assets so diagrams inserted
  // via cbt_question_assets also render even if JSONB fields on cbt_questions are empty.
  const qIds = [...new Set(questions.map((q) => q?.id).filter(Boolean))];
  const assetsByQid = new Map();
  if (qIds.length > 0) {
    try {
      const aRes = await query(
        `SELECT question_id, asset_role, option_key, storage_path, alt_text, caption, sort_order
         FROM cbt_question_assets
         WHERE question_id = ANY($1::uuid[])
         ORDER BY sort_order ASC, created_at ASC`,
        [qIds]
      );
      for (const row of aRes.rows) {
        const k = String(row.question_id);
        if (!assetsByQid.has(k)) assetsByQid.set(k, []);
        assetsByQid.get(k).push(row);
      }
    } catch {
      // Non-fatal fallback: still hydrate JSONB fields on cbt_questions
    }
  }

  const paths = [];
  const mergedQuestions = questions.map((q) => {
    const tableAssets = assetsByQid.get(String(q.id)) || [];

    const existingPrompt = Array.isArray(q.prompt_images) ? q.prompt_images : [];
    const seenPromptPaths = new Set(existingPrompt.map((img) => img?.path || img?.storage_path).filter(Boolean));
    const extraPrompt = tableAssets
      .filter((a) => a.asset_role === "prompt" && a.storage_path && !seenPromptPaths.has(a.storage_path))
      .map((a) => ({
        path: a.storage_path,
        alt: a.alt_text || "Diagram",
        caption: a.caption || "",
        sort_order: a.sort_order || 1,
      }));
    const mergedPrompt = [...existingPrompt, ...extraPrompt];

    const optAssetByKey = new Map();
    for (const a of tableAssets) {
      if (a.asset_role === "option" && a.option_key && a.storage_path) {
        optAssetByKey.set(String(a.option_key).toUpperCase(), a.storage_path);
      }
    }
    const baseOptions = Array.isArray(q.options) ? q.options : [];
    const seenOptKeys = new Set();
    const mergedOptions = baseOptions.map((opt) => {
      const k = String(opt?.key || "").toUpperCase();
      if (k) seenOptKeys.add(k);
      const rawPath = opt?.image_path || opt?.path || opt?.storage_path || opt?.image_url || optAssetByKey.get(k) || null;
      return { ...opt, image_path: rawPath };
    });
    for (const [k, assetPath] of optAssetByKey.entries()) {
      if (!seenOptKeys.has(k)) {
        mergedOptions.push({ key: k, text: "", image_path: assetPath });
      }
    }

    const existingSol = Array.isArray(q.solution_images) ? q.solution_images : [];
    const seenSolPaths = new Set(existingSol.map((img) => img?.path || img?.storage_path).filter(Boolean));
    const extraSol = tableAssets
      .filter((a) => a.asset_role === "solution" && a.storage_path && !seenSolPaths.has(a.storage_path))
      .map((a) => ({
        path: a.storage_path,
        alt: a.alt_text || "Solution diagram",
        caption: a.caption || "",
        sort_order: a.sort_order || 1,
      }));
    const mergedSol = [...existingSol, ...extraSol];

    if (q.prompt_image_url) paths.push(q.prompt_image_url);
    for (const img of mergedPrompt) {
      const p = img?.path || img?.storage_path;
      if (p) paths.push(p);
    }
    for (const opt of mergedOptions) {
      if (opt?.image_path) paths.push(opt.image_path);
    }
    if (includeSolution) {
      if (q.solution_image_url) paths.push(q.solution_image_url);
      for (const img of mergedSol) {
        const p = img?.path || img?.storage_path;
        if (p) paths.push(p);
      }
    }

    return {
      ...q,
      prompt_images: mergedPrompt,
      options: mergedOptions,
      solution_images: mergedSol,
    };
  });

  const signedMap = await createSignedUrls(paths, expiresInSeconds);

  return mergedQuestions.map((q) => {
    const promptImages = q.prompt_images
      .slice()
      .sort((a, b) => (a?.sort_order || 0) - (b?.sort_order || 0))
      .map((img) => {
        const raw = img?.path || img?.storage_path || img?.url || "";
        return { ...img, path: raw, signed_url: resolveSigned(raw, signedMap) };
      });

    const options = q.options.map((opt) => ({
      ...opt,
      signed_url: resolveSigned(opt?.image_path || opt?.url, signedMap),
    }));

    const out = {
      ...q,
      prompt_image_signed_url: resolveSigned(q.prompt_image_url, signedMap),
      prompt_images: promptImages,
      options,
    };

    if (includeSolution) {
      out.solution_image_signed_url = resolveSigned(q.solution_image_url, signedMap);
      out.solution_images = q.solution_images
        .slice()
        .sort((a, b) => (a?.sort_order || 0) - (b?.sort_order || 0))
        .map((img) => {
          const raw = img?.path || img?.storage_path || img?.url || "";
          return { ...img, path: raw, signed_url: resolveSigned(raw, signedMap) };
        });
    }

    return out;
  });
}
