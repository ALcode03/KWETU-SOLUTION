import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "./auth.jsx";
import { formatApiError } from "./api.js";

export function Header() {
  const { user, isAdmin, logout, api } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return;
    }
    let cancelled = false;
    api("/conversations")
      .then((data) => {
        if (!cancelled) setUnread(data.unreadConversationCount || 0);
      })
      .catch(() => {});
    const timer = setInterval(() => {
      api("/conversations")
        .then((data) => {
          if (!cancelled) setUnread(data.unreadConversationCount || 0);
        })
        .catch(() => {});
    }, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user, api]);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate("/");
  }

  return (
    <header className="site-header">
      <div className="container header-row">
        <Link to="/" className="brand" aria-label="Kwetu Solution home">
          <span className="brand-mark" aria-hidden="true">K</span>
          <span>Kwetu <em>Solution</em></span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/listings">Listings</NavLink>
          {user && <NavLink to="/my-listings" className="nav-desktop-only">My listings</NavLink>}
          {user && (
            <NavLink to="/inbox">
              Inbox{unread > 0 && <span className="badge-count" aria-label={`${unread} unread conversations`}>{unread}</span>}
            </NavLink>
          )}
          {isAdmin && <NavLink to="/admin" className="nav-desktop-only">Admin</NavLink>}
          {user ? (
            <>
              <span className="nav-user nav-desktop-only" title={user.email}>{user.displayName}</span>
              <button type="button" className="link-button nav-desktop-only" onClick={handleLogout}>Log out</button>
              <button
                type="button"
                className="nav-menu-toggle"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-menu"
              >
                Menu
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login">Log in</NavLink>
              <NavLink to="/register" className="nav-cta">Sign up</NavLink>
            </>
          )}
        </nav>
      </div>
      {user && menuOpen && (
        <nav id="mobile-nav-menu" className="mobile-menu" aria-label="Account menu">
          <NavLink to="/my-listings">My listings</NavLink>
          {isAdmin && <NavLink to="/admin">Admin</NavLink>}
          <span className="mobile-menu-user">{user.displayName} · {user.email}</span>
          <button type="button" className="link-button" onClick={handleLogout}>Log out</button>
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <h2>About Kwetu Solution</h2>
          <p>
            Kwetu Solution connects people looking for a place to stay in Goma with local
            owners. Browse available apartments and houses, compare prices and neighborhoods,
            and contact owners directly.
          </p>
        </div>
        <div>
          <h2>Contact</h2>
          <p>Goma, Democratic Republic of the Congo</p>
          <p>Email: <a href="mailto:contact@kwetusolution.org">contact@kwetusolution.org</a></p>
          <p>Support for owners and visitors in Goma.</p>
        </div>
      </div>
      <div className="container footer-bottom">© {new Date().getFullYear()} Kwetu Solution. Made for Goma.</div>
    </footer>
  );
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error-banner" role="alert">
      <span>{formatApiError(error)}</span>
      {onRetry && (
        <button type="button" className="btn btn-small btn-outline" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Spinner({ label = "Loading…" }) {
  return <p className="muted" role="status">{label}</p>;
}

export function StatusBadge({ status }) {
  if (!status || status === "available" || status === "published" || status === "active") {
    return status ? <span className="badge badge-ok">{labelFor(status)}</span> : null;
  }
  const tone = status === "taken" || status === "suspended" || status === "archived" ? "badge-warn" : "badge-neutral";
  return <span className={`badge ${tone}`}>{labelFor(status)}</span>;
}

function labelFor(status) {
  const labels = {
    available: "Available",
    taken: "Taken",
    published: "Published",
    draft: "Draft",
    pending_review: "Pending review",
    archived: "Archived",
    active: "Active",
    suspended: "Suspended",
  };
  return labels[status] || status;
}

export function ListingCard({ listing, linkTo, showOwner = true }) {
  const photo = listing.photos?.[0]?.url || listing.primaryPhotoUrl;
  const href = linkTo || `/listings/${listing.id}`;

  return (
    <article className="listing-card">
      <Link to={href} className="card-photo-link">
        {photo ? (
          <img src={photo} alt={`${listing.propertyType} in ${listing.neighborhood}`} loading="lazy" />
        ) : (
          <div className="photo-placeholder" aria-hidden="true">No photo</div>
        )}
        {listing.availability === "taken" && <span className="card-ribbon">Taken</span>}
        {listing.publicationStatus && listing.publicationStatus !== "published" && (
          <span className="card-ribbon card-ribbon-muted">{labelFor(listing.publicationStatus)}</span>
        )}
      </Link>
      <div className="card-body">
        <p className="card-location">{listing.neighborhood}</p>
        <h3><Link to={href}>{listing.propertyType}</Link></h3>
        <p className="card-price">{listing.priceLabel}</p>
        <div className="card-meta">
          <StatusBadge status={listing.availability} />
          {listing.acceptsLongStay && <span className="badge badge-neutral">Long stay</span>}
        </div>
        {showOwner && listing.owner?.displayName && (
          <p className="card-owner">Owner: {listing.owner.displayName}</p>
        )}
        {listing.unreadMessageCount > 0 && (
          <p className="card-unread">{listing.unreadMessageCount} unread message(s)</p>
        )}
      </div>
    </article>
  );
}
