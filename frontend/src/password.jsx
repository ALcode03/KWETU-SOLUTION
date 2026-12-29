import { useState } from "react";

export const PASSWORD_PATTERN = "(?=.*[A-Z]).{8,128}";
export const PASSWORD_TITLE =
  "Password must be 8 to 128 characters and include at least one capital letter (A-Z).";

// Live checklist mirrors backend/src/utils/password.js (8–128 chars + one A–Z capital).
export function PasswordRequirements({ password = "" }) {
  const checks = [
    { label: "Between 8 and 128 characters", met: password.length >= 8 && password.length <= 128 },
    { label: "At least one capital letter (A–Z)", met: /[A-Z]/.test(password) },
  ];

  return (
    <ul className="password-requirements" aria-label="Password requirements">
      {checks.map((check) => (
        <li
          key={check.label}
          className={check.met ? "req-met" : "req-unmet"}
          aria-live="polite"
        >
          <span aria-hidden="true" className="req-icon">{check.met ? "✓" : "○"}</span>
          <span className="sr-only">{check.met ? "Done: " : "Still needed: "}</span>
          <span>{check.label}</span>
        </li>
      ))}
    </ul>
  );
}

// Accessible password input with Show/Hide toggle and Caps Lock detection.
// Show/Hide never clears or alters the typed characters.
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  minLength,
  maxLength = 128,
  pattern,
  title,
  showRequirements = false,
  children,
}) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  function updateModifierState(event) {
    if (typeof event.getModifierState === "function") {
      setCapsLock(event.getModifierState("CapsLock"));
    }
  }

  return (
    <div className="field password-form-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-field">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => {
            updateModifierState(event.nativeEvent || event);
            onChange(event.target.value);
          }}
          onKeyDown={updateModifierState}
          onKeyUp={updateModifierState}
          onBlur={() => setCapsLock(false)}
          required
          minLength={minLength}
          maxLength={maxLength}
          pattern={pattern}
          title={title}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {capsLock && (
        <p className="caps-lock-hint" role="status">
          Caps Lock is on — check your uppercase letters.
        </p>
      )}
      {showRequirements && <PasswordRequirements password={value} />}
      {children}
    </div>
  );
}
