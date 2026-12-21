import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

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

export async function createSignedUrls(paths = [], expiresInSeconds = 3600) {
  const { url, key, bucket } = getConfig();
  const map = new Map();
  const uniquePaths = [...new Set(
    (paths || [])
      .map((p) => String(p || "").trim())
      .filter((p) => p && !/^https?:\/\//i.test(p))
  )];

  if (!url || !key || uniquePaths.length === 0) return map;

  const safePaths = [];
  for (const p of uniquePaths) {
    try {
      safePaths.push(sanitizeStoragePath(p));
    } catch {
      // Skip malformed legacy path strings rather than failing the whole paper load
    }
  }
  if (safePaths.length === 0) return map;

  const endpoint = `${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: expiresInSeconds, paths: safePaths }),
  });

  if (!res.ok) return map;
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return map;

  for (const row of rows) {
    if (row?.path && row?.signedURL) {
      const fullUrl = row.signedURL.startsWith("http")
        ? row.signedURL
        : `${url}/storage/v1${row.signedURL.startsWith("/") ? "" : "/"}${row.signedURL}`;
      map.set(row.path, fullUrl);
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
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return signedMap.get(pathOrUrl) || "";
}

export async function hydrateQuestionsWithSignedUrls(
  questions = [],
  { includeSolution = false, expiresInSeconds = 3600 } = {}
) {
  const paths = [];
  for (const q of questions) {
    if (q.prompt_image_url) paths.push(q.prompt_image_url);
    if (Array.isArray(q.prompt_images)) {
      for (const img of q.prompt_images) if (img?.path) paths.push(img.path);
    }
    if (Array.isArray(q.options)) {
      for (const opt of q.options) if (opt?.image_path) paths.push(opt.image_path);
    }
    if (includeSolution) {
      if (q.solution_image_url) paths.push(q.solution_image_url);
      if (Array.isArray(q.solution_images)) {
        for (const img of q.solution_images) if (img?.path) paths.push(img.path);
      }
    }
  }

  const signedMap = await createSignedUrls(paths, expiresInSeconds);

  return questions.map((q) => {
    const promptImages = (Array.isArray(q.prompt_images) ? q.prompt_images : [])
      .slice()
      .sort((a, b) => (a?.sort_order || 0) - (b?.sort_order || 0))
      .map((img) => ({ ...img, signed_url: resolveSigned(img?.path, signedMap) }));

    const options = (Array.isArray(q.options) ? q.options : []).map((opt) => ({
      ...opt,
      signed_url: resolveSigned(opt?.image_path, signedMap),
    }));

    const out = {
      ...q,
      prompt_image_signed_url: resolveSigned(q.prompt_image_url, signedMap),
      prompt_images: promptImages,
      options,
    };

    if (includeSolution) {
      out.solution_image_signed_url = resolveSigned(q.solution_image_url, signedMap);
      out.solution_images = (Array.isArray(q.solution_images) ? q.solution_images : [])
        .slice()
        .sort((a, b) => (a?.sort_order || 0) - (b?.sort_order || 0))
        .map((img) => ({ ...img, signed_url: resolveSigned(img?.path, signedMap) }));
    }

    return out;
  });
}
