import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { newClientMessageId } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorBanner, Spinner, StatusBadge } from "../components.jsx";

function formatTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function Inbox() {
  const { api } = useAuth();
  const [params] = useSearchParams();
  const listingId = params.get("listingId");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api("/conversations"));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [api, reload]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="container page-section">
      <div className="page-head">
        <div>
          <h1>Inbox</h1>
          <p className="muted">Conversations about your listings and the places you asked about.</p>
        </div>
        <Link to="/listings" className="btn btn-outline">Browse listings</Link>
      </div>

      <ErrorBanner error={error} onRetry={() => setReload((n) => n + 1)} />
      {loading && <Spinner label="Loading conversations…" />}
      {!loading && !error && data?.conversations?.length === 0 && (
        <div className="empty-state">
          <h2>No conversations yet</h2>
          <p className="muted">Open a listing and contact its owner to start one.</p>
          <Link to="/listings" className="btn btn-primary">Browse listings</Link>
        </div>
      )}
      {!loading && data?.conversations?.length > 0 && (
        <ul className="conversation-list">
          {data.conversations.map((conv) => (
            <li key={conv.id} className={listingId && String(conv.listing.id) === listingId ? "conversation-highlight" : ""}>
              <Link to={`/inbox/${conv.id}`} className="conversation-link">
                {conv.listing.primaryPhotoUrl ? (
                  <img src={conv.listing.primaryPhotoUrl} alt="" loading="lazy" className="conversation-thumb" />
                ) : (
                  <div className="conversation-thumb photo-placeholder" />
                )}
                <div className="conversation-summary">
                  <div className="conversation-top">
                    <strong>{conv.listing.neighborhood} · {conv.listing.propertyType}</strong>
                    {conv.unreadCount > 0 && <span className="badge-count">{conv.unreadCount}</span>}
                  </div>
                  <p className="small-muted">
                    With {conv.otherParticipant.displayName} ({conv.role === "owner" ? "Owner" : "Seeker"})
                    {conv.listing.availability === "taken" && " · Taken"}
                  </p>
                  <p className="conversation-preview">
                    {conv.lastMessage ? conv.lastMessage.body : "No messages yet — say hello."}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ConversationThread() {
  const { id } = useParams();
  const { user, api } = useAuth();
  const [detail, setDetail] = useState(null);
  const [body, setBody] = useState("");
  const [clientMessageId, setClientMessageId] = useState(() => newClientMessageId());
  const [error, setError] = useState(null);
  const [sendError, setSendError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reload, setReload] = useState(0);
  const bottomRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDetail(await api(`/conversations/${id}`));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [api, id, reload]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [detail?.messages?.length]);

  async function handleSend(event) {
    event.preventDefault();
    if (!body.trim()) return;
    setSendError(null);
    setSending(true);
    const text = body.trim();
    const retryKey = clientMessageId;
    try {
      await api(`/conversations/${id}/messages`, {
        method: "POST",
        body: { body: text, clientMessageId: retryKey },
      });
      setBody("");
      setClientMessageId(newClientMessageId());
      await load();
    } catch (err) {
      setSendError(err);
    } finally {
      setSending(false);
    }
  }

  if (loading) return <section className="container narrow page-section"><Spinner label="Loading conversation…" /></section>;
  if (error) {
    return (
      <section className="container narrow page-section">
        <ErrorBanner error={error} onRetry={() => setReload((n) => n + 1)} />
        <Link to="/inbox" className="btn btn-outline">Back to inbox</Link>
      </section>
    );
  }

  const { conversation, messages } = detail;

  return (
    <section className="container narrow page-section thread-section">
      <Link to="/inbox" className="back-link">← Back to inbox</Link>
      <div className="thread-header">
        <div>
          <h1>{conversation.listing.neighborhood} · {conversation.listing.propertyType}</h1>
          <p className="muted">
            With {conversation.otherParticipant.displayName} · <StatusBadge status={conversation.listing.availability} />
          </p>
        </div>
        <Link to={`/listings/${conversation.listing.id}`} className="btn btn-small btn-outline">View listing</Link>
      </div>

      {conversation.listing.availability === "taken" && (
        <p className="notice">This listing is now taken. New conversations are closed; this one stays readable.</p>
      )}

      <div className="messages" role="log" aria-label="Messages">
        {messages.length === 0 && <p className="muted empty-messages">No messages yet. Start the conversation below.</p>}
        {messages.map((message) => {
          const mine = Number(message.senderId) === Number(user?.id);
          return (
            <div className={`message ${mine ? "message-mine" : "message-theirs"}`} key={message.id}>
              <p>{message.body}</p>
              <span className="message-time">
                {mine ? "You" : conversation.otherParticipant.displayName} · {formatTime(message.createdAt)}
              </span>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <ErrorBanner error={sendError} />
      <form className="send-form" onSubmit={handleSend}>
        <label className="sr-only" htmlFor="message-body">Message</label>
        <textarea
          id="message-body"
          rows={3}
          maxLength={2000}
          value={body}
          placeholder="Write a message…"
          onChange={(e) => {
            setBody(e.target.value);
            if (sendError) {
              setSendError(null);
              setClientMessageId(newClientMessageId());
            }
          }}
        />
        <div className="button-row send-actions">
          <button type="submit" className="btn btn-primary" disabled={sending || !body.trim()}>
            {sending ? "Sending…" : "Send message"}
          </button>
          {sendError && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => handleSend({ preventDefault() {} })}
              disabled={sending || !body.trim()}
            >
              Retry send
            </button>
          )}
        </div>
        <small className="small-muted">Max 2000 characters. Contact details stay private unless you choose to share them.</small>
      </form>
    </section>
  );
}
