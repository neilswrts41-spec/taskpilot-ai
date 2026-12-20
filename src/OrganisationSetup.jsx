import React, { useState } from "react";
import { apiFetch } from "./api.js";

export default function OrganisationSetup({ onCreated, userName = "" }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch("/api/organisations", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() })
      });
      onCreated({ ...result.organisation, role: result.role });
    } catch (e) {
      setError(e.message || "Workspace could not be created.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell">
    <section className="auth-card">
      <div className="auth-brand"><div className="brand-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M7 8h25a9 9 0 0 1 0 18H22v14H7z" fill="#176F70"/><path d="M22 8h12a9 9 0 0 1 0 18H22z" fill="#FFFFFF"/><path d="M22 26h11a8 8 0 0 1 0 16H22z" fill="#A9C8C4"/><path d="M13 14h14a4 4 0 0 1 0 8H13z" fill="#101B2C"/></svg></div><div><b>TaskPilot AI</b><small>THINK CLEAR. MOVE FORWARD.</small></div></div>
      <span className="auth-kicker">COMPANY WORKSPACE SETUP</span>
      <h1>Let's connect your company.</h1>
      <p className="auth-intro">Create your organisation workspace. You will start as its owner, with six core departments ready to configure.</p>
      <form className="auth-form" onSubmit={submit}>
        <label>Company or organisation name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={160} placeholder="e.g. Acme Group"/></label>
        <button className="primary auth-submit" type="submit" disabled={busy || name.trim().length < 2}>{busy ? "Creating workspace…" : "Create company workspace"}</button>
      </form>
      {error && <div className="auth-message" role="alert">{error}</div>}
      <p className="auth-footnote">Signed in as {userName || "your account"}. Your workspace is accessible only to authorised members.</p>
    </section>
  </main>;
}
