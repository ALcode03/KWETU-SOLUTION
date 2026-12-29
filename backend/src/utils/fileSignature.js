import { HttpError } from "../errors.js";

export const ALLOWED_PHOTO_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

// Magic-byte verification (NFR-07): content type headers alone can be forged.
export function detectPhotoExtension(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "webp";
  }

  return null;
}

export function formatMegabytes(bytes) {
  const mb = bytes / (1024 * 1024);
  const label = Number.isInteger(mb) ? String(mb) : mb.toFixed(1);
  return `${label} MB`;
}

export function validatePhotoBuffers(files, { maxPhotoBytes } = {}) {
  const sizeLimit = maxPhotoBytes || Infinity;

  for (const file of files || []) {
    const detected = detectPhotoExtension(file.buffer);
    const expected = ALLOWED_PHOTO_TYPES.get(file.mimetype);

    if (!detected || detected !== expected) {
      throw new HttpError(400, "upload_error", "One or more photos are not valid JPEG, PNG, or WebP images.", [
        {
          field: "photos",
          message:
            "Each photo must be a real JPEG, PNG, or WebP image (iPhone HEIC photos must be converted to JPG first).",
        },
      ]);
    }

    if (file.size > sizeLimit || file.buffer.length > sizeLimit) {
      throw new HttpError(413, "upload_error", `Each photo must be ${formatMegabytes(sizeLimit)} or smaller.`, [
        { field: "photos", message: `Each photo must be ${formatMegabytes(sizeLimit)} or smaller.` },
      ]);
    }
  }
}
