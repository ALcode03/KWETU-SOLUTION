import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { ErrorBanner, ListingCard, Spinner } from "../components.jsx";

export function Listings() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [reference, setReference] = useState({ neighborhoods: [], propertyTypes: [] });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  const filters = {
    propertyType: params.get("propertyType") || "",
    availability: params.get("availability") || "",
    neighborhood: params.get("neighborhood") || "",
    offer: params.get("offer") || "",
  };

  useEffect(() => {
    Promise.all([api("/neighborhoods"), api("/property-types")])
      .then(([neighborhoods, propertyTypes]) => setReference({ ...neighborhoods, ...propertyTypes }))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value) query.set(key, value);
      }
      const suffix = query.toString() ? `?${query}` : "";
      setData(await api(`/listings${suffix}`));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [params.toString(), reload]);

  useEffect(() => {
    load();
  }, [load]);

  function updateFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  function clearFilters() {
    setParams({});
  }

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <section className="container page-section">
      <div className="page-head">
        <div>
          <h1>Places to stay in Goma</h1>
          <p className="muted">Browse published listings from local owners.</p>
        </div>
        {data && <p className="result-count">{data.count} listing{data.count === 1 ? "" : "s"}</p>}
      </div>

      <form className="filters" onSubmit={(event) => event.preventDefault()}>
        <label>
          Neighborhood
          <select value={filters.neighborhood} onChange={(e) => updateFilter("neighborhood", e.target.value)}>
            <option value="">All neighborhoods</option>
            {reference.neighborhoods.map((item) => (
              <option key={item.id} value={item.name}>{item.name}</option>
            ))}
          </select>
        </label>
        <label>
          Property type
          <select value={filters.propertyType} onChange={(e) => updateFilter("propertyType", e.target.value)}>
            <option value="">All types</option>
            {reference.propertyTypes.map((item) => (
              <option key={item.id} value={item.name}>{item.name}</option>
            ))}
          </select>
        </label>
        <label>
          Availability
          <select value={filters.availability} onChange={(e) => updateFilter("availability", e.target.value)}>
            <option value="">Any</option>
            <option value="available">Available</option>
            <option value="taken">Taken</option>
          </select>
        </label>
        <label>
          Offer
          <select value={filters.offer} onChange={(e) => updateFilter("offer", e.target.value)}>
            <option value="">Any offer</option>
            <option value="daily">Daily price</option>
            <option value="long_stay">Long stay</option>
          </select>
        </label>
        {hasFilters && (
          <button type="button" className="btn btn-outline btn-small" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </form>

      <ErrorBanner error={error} onRetry={() => setReload((n) => n + 1)} />
      {loading && <Spinner label="Loading listings…" />}
      {!loading && !error && data?.listings?.length === 0 && (
        <div className="empty-state">
          <h2>No listings match these filters</h2>
          <p className="muted">Try a different neighborhood, property type or offer.</p>
          {hasFilters && <button type="button" className="btn btn-outline" onClick={clearFilters}>Clear filters</button>}
        </div>
      )}
      {!loading && !error && data?.listings?.length > 0 && (
        <div className="card-grid">
          {data.listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      )}
    </section>
  );
}
