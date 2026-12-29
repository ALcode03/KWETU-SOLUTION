// Client-side photo preparation (NFR-02): resizes phone photos and converts them to
// optimized JPEG in the browser BEFORE upload.
// Benefits:
//  - Modern 8–50 MP phone photos (often 4–15 MB) become ~150–700 KB -> fast on 3G/mobile.
//  - Stays safely below the server's 5 MB per-photo limit and Nginx body limit.
//  - Converts transparent PNGs onto a white background and bakes EXIF orientation.
//  - Gives an explicit, actionable message when a browser cannot decode iPhone HEIC.

export const MAX_LISTING_PHOTOS = 6;
export const SERVER_MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_QUALITY = 0.85;

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isLikelyImage(file) {
  if (file.type && file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || "");
}

function isHeicLike(file) {
  return (
    file.type === "image/heic" ||
    file.type === "image/heif" ||
    /\.(heic|heif)$/i.test(file.name || "")
  );
}

function decodeErrorFor(file) {
  if (isHeicLike(file)) {
    return new Error(
      `"${file.name}" is an iPhone HEIC photo, which this browser cannot convert. ` +
        'On iPhone open Settings → Camera → Formats and choose "Most Compatible" (or convert the photo to JPG in Photos/Files), then upload it again.',
    );
  }
  return new Error(
    `"${file.name}" could not be read as an image. Please choose a valid JPG, PNG, or WebP photo.`,
  );
}

async function loadImageSource(file) {
  // Preferred path: createImageBitmap honors EXIF orientation in modern browsers.
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw(ctx, w, h) {
          ctx.drawImage(bitmap, 0, 0, w, h);
        },
        cleanup() {
          bitmap.close?.();
        },
      };
    } catch {
      // Fall through to HTMLImageElement below (some browsers reject options argument).
      try {
        const bitmap = await createImageBitmap(file);
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw(ctx, w, h) {
            ctx.drawImage(bitmap, 0, 0, w, h);
          },
          cleanup() {
            bitmap.close?.();
          },
        };
      } catch {
        // Fall through to <img>.
      }
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(decodeErrorFor(file));
      image.src = url;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw(ctx, w, h) {
        ctx.drawImage(img, 0, 0, w, h);
      },
      cleanup() {
        URL.revokeObjectURL(url);
      },
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error instanceof Error && error.message.startsWith('"') ? error : decodeErrorFor(file);
  }
}

function canvasToJpegBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Image compression failed in this browser."))),
      "image/jpeg",
      quality,
    );
  });
}

async function compressOnePhoto(file, { maxDimension, quality, maxBytes }) {
  if (!isLikelyImage(file)) {
    throw new Error(`"${file.name}" is not an image. Only JPG, PNG, or WebP photos can be uploaded.`);
  }

  let source;
  try {
    source = await loadImageSource(file);
  } catch (error) {
    throw error instanceof Error ? error : decodeErrorFor(file);
  }

  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser.");

    const attempts = [
      { dimension: maxDimension, quality },
      { dimension: 1600, quality: 0.8 },
      { dimension: 1280, quality: 0.72 },
    ];

    let lastBlob = null;
    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.dimension / Math.max(source.width, source.height));
      const width = Math.max(1, Math.round(source.width * scale));
      const height = Math.max(1, Math.round(source.height * scale));

      canvas.width = width;
      canvas.height = height;

      // White matte prevents transparent PNG pixels from turning black in JPEG.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      source.draw(ctx, width, height);

      lastBlob = await canvasToJpegBlob(canvas, attempt.quality);
      if (lastBlob.size <= maxBytes) break;
    }

    if (!lastBlob || lastBlob.size > maxBytes) {
      throw new Error(
        `"${file.name}" is still larger than ${formatBytes(maxBytes)} after compression. Please crop or choose a smaller photo.`,
      );
    }

    // If the original is already a tiny JPEG, avoid bloating it with re-encoding.
    if (file.type === "image/jpeg" && file.size <= 350 * 1024 && lastBlob.size >= file.size) {
      return file;
    }

    const baseName = (file.name || "photo").replace(/\.[^.]+$/, "");
    return new File([lastBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    source.cleanup();
  }
}

export async function prepareListingPhotos(
  selectedFiles,
  {
    maxCount = MAX_LISTING_PHOTOS,
    maxBytes = SERVER_MAX_PHOTO_BYTES,
    maxDimension = DEFAULT_MAX_DIMENSION,
    quality = DEFAULT_QUALITY,
  } = {},
) {
  const list = Array.from(selectedFiles || []);

  if (list.length > maxCount) {
    throw new Error(
      `You can select up to ${maxCount} photos per listing (you chose ${list.length}). Please choose fewer photos.`,
    );
  }

  const prepared = [];
  for (const file of list) {
    // Process sequentially to keep memory usage low on phones.
    prepared.push(await compressOnePhoto(file, { maxDimension, quality, maxBytes }));
  }

  return prepared;
}
