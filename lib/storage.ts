import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import crypto from "crypto";
import { blobStoreConfigured } from "./blob";

// Uploaded files (job photos and documents).
//
// On Vercel they're kept in the project's Blob store, which is private:
// nobody can open a file by guessing its address. Locally (no store
// connected, see lib/blob.ts) they go to public/uploads/. Either way the app
// stores and links to /api/files/<name>, which only signed-in people can
// open (see app/api/files/[name]/route.ts).

const FILE_ROUTE = "/api/files/";
const NAME = /^[0-9a-f-]{36}(\.[a-z0-9]{1,8})?$/;

function extensionOf(file: File): string {
  const ext = path.extname(file.name).toLowerCase();
  if (/^\.[a-z0-9]{1,8}$/.test(ext)) return ext;
  if (file.type === "image/jpeg") return ".jpg";
  if (file.type === "image/png") return ".png";
  return "";
}

export async function saveUploadedFile(file: File): Promise<string> {
  const filename = `${crypto.randomUUID()}${extensionOf(file)}`;

  if (blobStoreConfigured()) {
    const { put } = await import("@vercel/blob");
    await put(`uploads/${filename}`, file, { access: "private", contentType: file.type || undefined });
  } else {
    const uploadsDir = path.join(process.cwd(), "public", "uploads");
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, filename), Buffer.from(await file.arrayBuffer()));
  }
  return `${FILE_ROUTE}${filename}`;
}

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".pdf": "application/pdf",
};

/** Reads a stored file for /api/files/<name>; null if there's no such file. */
export async function readUploadedFile(
  name: string,
): Promise<{ body: ReadableStream<Uint8Array> | Buffer; contentType: string } | null> {
  if (!NAME.test(name)) return null;
  const fallbackType = CONTENT_TYPES[path.extname(name)] ?? "application/octet-stream";

  if (blobStoreConfigured()) {
    const { get } = await import("@vercel/blob");
    const result = await get(`uploads/${name}`, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return { body: result.stream, contentType: result.blob.contentType || fallbackType };
  }
  try {
    const body = await readFile(path.join(process.cwd(), "public", "uploads", name));
    return { body, contentType: fallbackType };
  } catch {
    return null;
  }
}
