import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { ErrorBanner } from "../components.jsx";
import { PASSWORD_PATTERN, PASSWORD_TITLE, PasswordField } from "../password.jsx";

function safeNext(value) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/listings";
}

export function Login() {
  const [params] = useSearchParams();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="container narrow page-section">
      <h1>Log in</h1>
      <p className="muted">Sign in to message owners, publish listings and read your inbox.</p>
      <ErrorBanner error={error} />
      <form className="form-stack" onSubmit={handleSubmit}>
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <PasswordField
          id="login-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? "Signing in…" : "Log in"}
        </button>
      </form>
      <p className="form-footer">New to Kwetu? <Link to={`/register?next=${encodeURIComponent(params.get("next") || "")}`}>Create an account</Link></p>
    </section>
  );
}

export function Register() {
  const [params] = useSearchParams();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);

    if (password.length < 8 || password.length > 128 || !/[A-Z]/.test(password)) {
      setError(new Error("Password must be 8 to 128 characters and include at least one capital letter (A-Z)."));
      return;
    }

    setSubmitting(true);
    try {
      await register(displayName, email, password);
      navigate(safeNext(params.get("next")), { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="container narrow page-section">
      <h1>Create an account</h1>
      <p className="muted">One account lets you search as a seeker and publish as an owner.</p>
      <ErrorBanner error={error} />
      <form className="form-stack" onSubmit={handleSubmit}>
        <label>Display name
          <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required maxLength={100} autoComplete="name" />
        </label>
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <PasswordField
          id="register-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          pattern={PASSWORD_PATTERN}
          title={PASSWORD_TITLE}
          showRequirements
        />
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? "Creating account…" : "Sign up"}
        </button>
      </form>
      <p className="form-footer">Already have an account? <Link to={`/login?next=${encodeURIComponent(params.get("next") || "")}`}>Log in</Link></p>
    </section>
  );
}
