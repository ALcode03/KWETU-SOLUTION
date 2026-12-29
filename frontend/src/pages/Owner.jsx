import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorBanner, ListingCard, Spinner, StatusBadge } from "../components.jsx";
import {
  MAX_LISTING_PHOTOS,
  SERVER_MAX_PHOTO_BYTES,
  formatBytes,
  prepareListingPhotos,
} from "../imageCompression.js";

export function OwnerListings() {
  const { api: authedApi } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await authedApi("/owner/listings"));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [authedApi, reload]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleAvailability(listing) {
    setBusyId(listing.id);
    setError(null);
    try {
      await authedApi(`/listings/${listing.id}/availability`, {
        method: "PATCH",
        body: { availability: listing.availability === "available" ? "taken" : "available" },
      });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  async function archive(listing) {
    if (!window.confirm(`Archive "${listing.propertyType}" in ${listing.neighborhood}? It will no longer be visible to the public, and existing conversations stay readable.`)) {
      return;
    }
    setBusyId(listing.id);
    setError(null);
    try {
      await authedApi(`/listings/${listing.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="container page-section">
      <div className="page-head">
        <div>
          <h1>My listings</h1>
          <p className="muted">Manage your places, availability and messages.</p>
        </div>
        <Link to="/my-listings/new" className="btn btn-primary">Add a listing</Link>
      </div>

      <ErrorBanner error={error} onRetry={() => setReload((n) => n + 1)} />
      {loading && <Spinner label="Loading your listings…" />}
      {!loading && !error && data?.listings?.length === 0 && (
        <div className="empty-state">
          <h2>You have no listings yet</h2>
          <p className="muted">Publish your first apartment or house in Goma.</p>
          <Link to="/my-listings/new" className="btn btn-primary">Add a listing</Link>
        </div>
      )}
      {!loading && data?.listings?.length > 0 && (
        <div className="owner-list">
          {data.listings.map((listing) => (
            <div className="owner-row" key={listing.id}>
              <ListingCard listing={listing} linkTo={`/my-listings/${listing.id}/edit`} showOwner={false} />
              <div className="owner-actions">
                <StatusBadge status={listing.publicationStatus} />
                <div className="button-row">
                  <Link to={`/my-listings/${listing.id}/edit`} className="btn btn-small btn-outline">Edit</Link>
                  <Link to={`/inbox?listingId=${listing.id}`} className="btn btn-small btn-outline">Messages</Link>
                  <button
                    type="button"
                    className="btn btn-small btn-outline"
                    disabled={busyId === listing.id}
                    onClick={() => toggleAvailability(listing)}
                  >
                    Mark {listing.availability === "available" ? "taken" : "available"}
                  </button>
                  {listing.publicationStatus !== "archived" && (
                    <button
                      type="button"
                      className="btn btn-small btn-danger-outline"
                      disabled={busyId === listing.id}
                      onClick={() => archive(listing)}
                    >
                      Archive
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function ListingForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { api: authedApi } = useAuth();
  const [reference, setReference] = useState({ neighborhoods: [], propertyTypes: [] });
  const [neighborhood, setNeighborhood] = useState("");
  const [propertyType, setPropertyType] = useState("Studio");
  const [dailyPriceUsd, setDailyPriceUsd] = useState("");
  const [acceptsLongStay, setAcceptsLongStay] = useState(false);
  const [description, setDescription] = useState("");
  const [existingPhotos, setExistingPhotos] = useState([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState([]);
  const [files, setFiles] = useState([]);
  const [photoNotice, setPhotoNotice] = useState("");
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const formRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    Promise.all([
      api("/neighborhoods"),
      api("/property-types"),
      isEdit ? authedApi(`/listings/${id}`) : Promise.resolve(null),
    ])
      .then(([neighborhoods, propertyTypes, detail]) => {
        setReference({ ...neighborhoods, ...propertyTypes });
        if (detail) {
          const listing = detail.listing;
          setNeighborhood(listing.neighborhood);
          setPropertyType(listing.propertyType);
          setDailyPriceUsd(listing.dailyPriceUsd === null ? "" : String(listing.dailyPriceUsd));
          setAcceptsLongStay(listing.acceptsLongStay);
          setDescription(listing.description || "");
          setExistingPhotos(listing.photos || []);
        }
      })
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
  }, [id, isEdit, authedApi]);

  function toggleRemovePhoto(photoId) {
    setRemovedPhotoIds((current) =>
      current.includes(photoId) ? current.filter((item) => item !== photoId) : [...current, photoId],
    );
  }

  async function handleFilesSelected(event) {
    const input = event.currentTarget;
    const selected = Array.from(input.files || []);
    // Allow re-selecting the same file after removing it or fixing an error.
    input.value = "";
    if (selected.length === 0) return;

    setError(null);
    setPhotoNotice("");
    setProcessingPhotos(true);

    try {
      // Compress/convert in the browser so large phone photos never hit the 5 MB wall.
      const prepared = await prepareListingPhotos(selected);
      setFiles(prepared);
      const originalTotal = selected.reduce((sum, item) => sum + item.size, 0);
      const preparedTotal = prepared.reduce((sum, item) => sum + item.size, 0);
      setPhotoNotice(
        preparedTotal < originalTotal
          ? `Ready to upload: ${prepared.length} photo(s) compressed from ${formatBytes(originalTotal)} to ${formatBytes(preparedTotal)}.`
          : `Ready to upload: ${prepared.length} photo(s) (${formatBytes(preparedTotal)}).`,
      );
    } catch (err) {
      setError(err);
    } finally {
      setProcessingPhotos(false);
    }
  }

  function removeSelectedPhoto(index) {
    setFiles((current) => current.filter((_, i) => i !== index));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    const totalPhotos = remainingPhotosCount() + files.length;
    if (totalPhotos < 1) {
      setError(new Error("Upload at least one photo of your place before publishing."));
      return;
    }
    if (totalPhotos > MAX_LISTING_PHOTOS) {
      setError(new Error(`A listing can have at most ${MAX_LISTING_PHOTOS} photos. Please remove some.`));
      return;
    }
    if (!dailyPriceUsd.trim() && !acceptsLongStay) {
      setError(new Error("Provide a daily price, offer long stay, or both."));
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("neighborhood", neighborhood);
      form.append("propertyType", propertyType);
      if (dailyPriceUsd.trim()) form.append("dailyPriceUsd", dailyPriceUsd.trim());
      form.append("acceptsLongStay", String(acceptsLongStay));
      if (description.trim()) form.append("description", description.trim());
      if (isEdit && removedPhotoIds.length > 0) {
        form.append("removePhotoIds", JSON.stringify(removedPhotoIds));
      }
      for (const file of files) form.append("photos", file);

      await authedApi(isEdit ? `/listings/${id}` : "/listings", {
        method: isEdit ? "PUT" : "POST",
        body: form,
        isForm: true,
      });
      navigate("/my-listings");
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  function remainingPhotosCount() {
    return existingPhotos.filter((photo) => !removedPhotoIds.includes(photo.id)).length;
  }

  if (loading) return <section className="container narrow page-section"><Spinner label="Loading form…" /></section>;

  const remainingPhotos = existingPhotos.filter((photo) => !removedPhotoIds.includes(photo.id));

  return (
    <section className="container narrow page-section">
      <Link to="/my-listings" className="back-link">← Back to my listings</Link>
      <h1>{isEdit ? "Edit listing" : "Add a listing"}</h1>
      <p className="muted">Your listing is published immediately. You can mark it taken or archive it later.</p>
      <ErrorBanner error={error} onRetry={() => { setError(null); formRef.current?.requestSubmit(); }} />

      <form ref={formRef} className="form-stack" onSubmit={handleSubmit}>
        <label>
          Neighborhood
          <input
            type="text"
            list="neighborhood-options"
            value={neighborhood}
            onChange={(e) => setNeighborhood(e.target.value)}
            required
            placeholder="e.g. Himbi, Ville, Kituku"
          />
          <datalist id="neighborhood-options">
            {reference.neighborhoods.map((item) => <option key={item.id} value={item.name} />)}
          </datalist>
        </label>

        <label>
          Property type
          <select value={propertyType} onChange={(e) => setPropertyType(e.target.value)} required>
            {reference.propertyTypes.map((item) => (
              <option key={item.id} value={item.name}>{item.name}</option>
            ))}
          </select>
        </label>

        <label>
          Daily price in USD (optional)
          <input
            type="number"
            min="1"
            step="0.01"
            value={dailyPriceUsd}
            onChange={(e) => setDailyPriceUsd(e.target.value)}
            placeholder="e.g. 45"
          />
          <small>Shown as "from $X" on the card. Leave empty for long-stay-only places.</small>
        </label>

        <label className="checkbox-row">
          <input type="checkbox" checked={acceptsLongStay} onChange={(e) => setAcceptsLongStay(e.target.checked)} />
          <span>Offer long stays (guests and owners agree on the long-term price in conversation)</span>
        </label>

        <label>
          Description (optional)
          <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </label>

        {existingPhotos.length > 0 && (
          <fieldset className="photo-fieldset">
            <legend>Current photos ({remainingPhotos.length} kept)</legend>
            <div className="photo-thumbs">
              {existingPhotos.map((photo) => (
                <div className={`photo-thumb ${removedPhotoIds.includes(photo.id) ? "photo-thumb-removed" : ""}`} key={photo.id}>
                  <img src={photo.url} alt="Listing photo" />
                  <label>
                    <input
                      type="checkbox"
                      checked={removedPhotoIds.includes(photo.id)}
                      onChange={() => toggleRemovePhoto(photo.id)}
                    />
                    Remove
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <div className="field">
          <label htmlFor="listing-photos">
            {isEdit ? "Add more photos" : "Photos"}
          </label>
          <input
            ref={fileInputRef}
            id="listing-photos"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic"
            multiple
            disabled={processingPhotos || submitting}
            onChange={handleFilesSelected}
          />
          <small>
            JPG, PNG, WebP or iPhone HEIC. Photos are automatically resized and compressed in your browser
            (up to {MAX_LISTING_PHOTOS} total, max {formatBytes(SERVER_MAX_PHOTO_BYTES)} each after compression).
            Currently {remainingPhotos.length + files.length} of {MAX_LISTING_PHOTOS} photos ready.
          </small>
          {processingPhotos && <p className="small-muted" role="status">Compressing your photos…</p>}
          {!processingPhotos && photoNotice && <p className="success-banner photo-notice">{photoNotice}</p>}
          {files.length > 0 && (
            <ul className="selected-photo-list" aria-label="Selected photos ready to upload">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  <span className="selected-photo-name">{file.name} ({formatBytes(file.size)})</span>
                  <button
                    type="button"
                    className="btn btn-small btn-outline"
                    disabled={processingPhotos || submitting}
                    onClick={() => removeSelectedPhoto(index)}
                    aria-label={`Remove ${file.name}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button type="submit" className="btn btn-primary btn-large" disabled={submitting || processingPhotos}>
          {submitting ? "Saving…" : processingPhotos ? "Compressing photos…" : isEdit ? "Save changes" : "Publish listing"}
        </button>
      </form>
    </section>
  );
}
