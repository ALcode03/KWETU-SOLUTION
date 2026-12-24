import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth.jsx";
import { ErrorBanner, Spinner, StatusBadge } from "../components.jsx";

export function Admin() {
  const { api, user } = useAuth();
  const [tab, setTab] = useState("listings");
  const [listings, setListings] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [selectedType, setSelectedType] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setActionError(null);
    try {
      const [listingData, accountData] = await Promise.all([
        api("/admin/listings"),
        api("/admin/accounts"),
      ]);
      setListings(listingData.listings);
      setAccounts(accountData.accounts);
    } catch (err) {
      setActionError(err);
    } finally {
      setLoading(false);
    }
  }, [api, reload]);

  useEffect(() => {
    load();
  }, [load]);

  const loadDetail = useCallback(async (type, id) => {
    setSelectedType(type);
    setSelectedId(id);
    setReason("");
    setActionError(null);
    setNotice("");
    try {
      const data = await api(`/admin/${type}/${id}`);
      setDetail(data);
    } catch (err) {
      setActionError(err);
      setDetail(null);
    }
  }, [api]);

  async function performAction(endpoint, successMessage) {
    setActionError(null);
    setNotice("");
    setBusy(true);
    try {
      await api(endpoint, { method: "POST", body: { reason } });
      setNotice(successMessage);
      setReason("");
      await load();
      if (selectedType && selectedId) await loadDetail(selectedType, selectedId);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="container page-section">
      <div className="page-head">
        <div>
          <h1>Administration</h1>
          <p className="muted">Review all listings and accounts, and record reasons for moderation actions.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "listings"}
          className={tab === "listings" ? "tab tab-active" : "tab"}
          onClick={() => setTab("listings")}
        >
          Listings ({listings.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "accounts"}
          className={tab === "accounts" ? "tab tab-active" : "tab"}
          onClick={() => setTab("accounts")}
        >
          Accounts ({accounts.length})
        </button>
      </div>

      <ErrorBanner error={actionError} onRetry={() => setReload((n) => n + 1)} />
      {notice && <p className="success-banner" role="status">{notice}</p>}
      {loading && <Spinner label="Loading moderation view…" />}

      {!loading && tab === "listings" && (
        <div className="admin-layout">
          <ul className="admin-list">
            {listings.map((listing) => (
              <li key={listing.id}>
                <button
                  type="button"
                  className={selectedType === "listings" && selectedId === listing.id ? "admin-item admin-item-active" : "admin-item"}
                  onClick={() => loadDetail("listings", listing.id)}
                >
                  <strong>{listing.neighborhood} · {listing.propertyType}</strong>
                  <span className="small-muted">Owner: {listing.owner.displayName} ({listing.owner.accountStatus})</span>
                  <span className="card-meta">
                    <StatusBadge status={listing.publicationStatus} />
                    <StatusBadge status={listing.availability} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="admin-detail">
            {detail && selectedType === "listings" ? (
              <>
                <h2>{detail.listing.neighborhood} · {detail.listing.propertyType}</h2>
                <p className="muted">
                  Owner: {detail.listing.owner.displayName} ({detail.listing.owner.email}, {detail.listing.owner.accountStatus})
                </p>
                <p>{detail.listing.priceLabel} · <StatusBadge status={detail.listing.publicationStatus} /> <StatusBadge status={detail.listing.availability} /></p>
                {detail.listing.description && <p>{detail.listing.description}</p>}
                {detail.listing.photos.map((photo) => (
                  <img key={photo.id} src={photo.url} alt="" className="admin-photo" loading="lazy" />
                ))}

                <h3>Moderation history</h3>
                <ModerationHistory actions={detail.moderationActions} />

                {detail.listing.publicationStatus !== "archived" && (
                  <form className="form-stack reason-form" onSubmit={(event) => {
                    event.preventDefault();
                    performAction(`/admin/listings/${detail.listing.id}/unpublish`, "Listing unpublished and reason recorded.");
                  }}>
                    <h3>Unpublish listing</h3>
                    <label>
                      Reason (recorded with the date and visible to the owner)
                      <textarea rows={2} minLength={5} maxLength={1000} required value={reason} onChange={(e) => setReason(e.target.value)} />
                    </label>
                    <button type="submit" className="btn btn-danger" disabled={busy}>
                      {busy ? "Saving…" : "Unpublish listing"}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <p className="muted">Select a listing to inspect it.</p>
            )}
          </div>
        </div>
      )}

      {!loading && tab === "accounts" && (
        <div className="admin-layout">
          <ul className="admin-list">
            {accounts.map((account) => (
              <li key={account.id}>
                <button
                  type="button"
                  className={selectedType === "accounts" && selectedId === account.id ? "admin-item admin-item-active" : "admin-item"}
                  onClick={() => loadDetail("accounts", account.id)}
                >
                  <strong>{account.displayName}</strong>
                  <span className="small-muted">{account.email} · {account.listingCount} listing(s) · {account.roles.join(", ")}</span>
                  <StatusBadge status={account.accountStatus} />
                </button>
              </li>
            ))}
          </ul>
          <div className="admin-detail">
            {detail && selectedType === "accounts" ? (
              <>
                <h2>{detail.account.displayName}</h2>
                <p className="muted">{detail.account.email} · Roles: {detail.account.roles.join(", ")}</p>
                <StatusBadge status={detail.account.accountStatus} />

                <h3>Listings ({detail.account.listings.length})</h3>
                <ul className="simple-list">
                  {detail.account.listings.map((listing) => (
                    <li key={listing.id}>
                      {listing.neighborhood} · {listing.propertyType} — <StatusBadge status={listing.publicationStatus} />
                    </li>
                  ))}
                  {detail.account.listings.length === 0 && <li className="muted">None.</li>}
                </ul>

                <h3>Moderation history</h3>
                <ModerationHistory actions={detail.moderationActions} />

                {detail.account.accountStatus !== "suspended" && Number(detail.account.id) !== Number(user?.id) && (
                  <form className="form-stack reason-form" onSubmit={(event) => {
                    event.preventDefault();
                    performAction(`/admin/accounts/${detail.account.id}/suspend`, "Account suspended and reason recorded.");
                  }}>
                    <h3>Suspend account</h3>
                    <label>
                      Reason (recorded with the date and visible to the affected user)
                      <textarea rows={2} minLength={5} maxLength={1000} required value={reason} onChange={(e) => setReason(e.target.value)} />
                    </label>
                    <button type="submit" className="btn btn-danger" disabled={busy}>
                      {busy ? "Saving…" : "Suspend account"}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <p className="muted">Select an account to inspect it.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function ModerationHistory({ actions }) {
  if (!actions || actions.length === 0) return <p className="muted">No recorded actions.</p>;
  return (
    <ul className="simple-list">
      {actions.map((action) => (
        <li key={action.id}>
          <strong>{action.actionType}</strong> · {new Date(action.createdAt).toLocaleString()} · by {action.admin.displayName}
          <p>{action.reason}</p>
        </li>
      ))}
    </ul>
  );
}
