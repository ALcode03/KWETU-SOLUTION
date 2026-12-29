// Backward-compatible re-export. Upload handling lives in src/services/uploadService.js.
export {
  uploadPhotos,
  detectPhotoExtension,
  validatePhotoBuffers,
  savePhotos,
  deletePhotos,
  photoFilenameFromUrl,
} from "./services/uploadService.js";
