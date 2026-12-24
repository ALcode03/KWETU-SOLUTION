import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorBanner, Spinner, StatusBadge } from "../components.jsx";

export function ListingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, api: authedApi } = useAuth();
  const [listing, setListing] = useState(null);
  const [ownedIds, setOwnedIds] = useState([]);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [contacting, setContacting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api(`/listings/${id}`);
      setListing(data.listing);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id, reload]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!user) {
      setOwnedIds([]);
      return;
    }
    let cancelled = false;
    authedApi("/owner/listings")
      .then((data) => {
        if (!cancelled) setOwnedIds(data.listings.map((item) => item.id));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, authedApi]);

  async function contactOwner() {
    setActionError(null);
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/listings/${id}`)}`);
      return;
    }
    setContacting(true);
    try {
      const data = await authedApi("/conversations", {
        method: "POST",
        body: { listingId: Number(id) },
      });
      navigate(`/inbox/${data.conversation.id}`);
    } catch (err) {
      setActionError(err);
    } finally {
      setContacting(false);
    }
  }

  if (loading) return <section className="container page-section"><Spinner label="Loading listing…" /></section>;
  if (error) {
    return (
      <section className="container page-section">
        <ErrorBanner error={error} onRetry={() => setReload((n) => n + 1)} />
        <Link to="/listings" className="btn btn-outline">Back to listings</Link>
      </section>
    );
  }

  const isOwner = ownedIds.includes(listing.id);
  const canContact =
    !isOwner &&
    listing.publicationStatus === "published" &&
    listing.availability === "available" &&
    listing.owner?.accountStatus !== "suspended";

  return (
    <section className="container page-section">
      <Link to="/listings" className="back-link">← Back to listings</Link>
      <div className="detail-layout">
        <div className="detail-gallery">
          {listing.photos.map((photo) => (
            <img key={photo.id} src={photo.url} alt={`${listing.propertyType} in ${listing.neighborhood}`} />
          ))}
        </div>
        <div className="detail-info">
          <p className="card-location">{listing.neighborhood}</p>
          <h1>{listing.propertyType}</h1>
          <p className="detail-price">{listing.priceLabel}</p>
          <div className="card-meta">
            <StatusBadge status={listing.availability} />
            <StatusBadge status={listing.publicationStatus} />
            {listing.acceptsLongStay && <span className="badge badge-neutral">Long stay accepted</span>}
          </div>
          {listing.description && <p className="detail-description">{listing.description}</p>}
          {listing.owner?.displayName && <p className="muted">Listed by {listing.owner.displayName}</p>}

          {listing.availability === "taken" && (
            <p className="notice">This place is taken. New conversations are closed, but existing ones stay readable.</p>
          )}
          {listing.publicationStatus !== "published" && (
            <p className="notice">This listing is not currently published.</p>
          )}
          {isOwner && <p className="notice">This is your listing. Manage it from <Link to="/my-listings">My listings</Link>.</p>}

          <ErrorBanner error={actionError} />
          {canContact && (
            <button type="button" className="btn btn-primary btn-large" onClick={contactOwner} disabled={contacting}>
              {contacting ? "Opening conversation…" : user ? "Contact owner" : "Log in to contact owner"}
            </button>
          )}
          {!user && canContact && (
            <p className="small-muted">Contact details stay private until you choose to share them in a message.</p>
          )}

          {listing.moderationActions?.length > 0 && (
            <div className="notice">
              <strong>Moderation notice</strong>
              {listing.moderationActions.map((action, index) => (
                <p key={index}>
                  {action.actionType} on {new Date(action.createdAt).toLocaleDateString()}: {action.reason}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
