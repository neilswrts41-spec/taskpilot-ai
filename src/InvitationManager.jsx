import React, { useEffect, useState } from "react";
import { apiFetch } from "./api.js";

export default function InvitationManager({ organisation, departments, isOwner }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("contributor");
  const [departmentId, setDepartmentId] = useState("");
  const [invitations, setInvitations] = useState([]);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    try {
      const result = await apiFetch(`/api/organisations/${organisation.id}/invitations`);
      setInvitations(result.invitations || []);
      setError("");
    } catch (e) {
      setError(/HTTP 500/.test(e.message || "")
        ? "Invitation storage is currently unavailable. Check the development database connection and server logs before retrying."
        : (e.message || "Invitations could not be loaded."));
    }
  }

  useEffect(() => { refresh(); }, [organisation.id]);

  async function create(event) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice(""); setLink("");
    try {
      const result = await apiFetch(`/api/organisations/${organisation.id}/invitations`, {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), role, departmentId: departmentId || null })
      });
      setLink(`${window.location.origin}/#invite=${encodeURIComponent(result.inviteToken)}`);
      setEmail(""); setRole("contributor"); setDepartmentId("");
      await refresh();
      setNotice("Invitation created. Copy the link and send it securely to the invited employee. It expires in seven days.");
    } catch (e) { setError(e.message || "Invitation could not be created."); }
    finally { setBusy(false); }
  }

  async function revoke(invitation) {
    setBusy(true); setError(""); setNotice("");
    try {
      await apiFetch(`/api/organisations/${organisation.id}/invitations/${invitation.id}`, { method: "DELETE" });
      await refresh();
      setNotice(`Invitation for ${invitation.email} has been revoked.`);
    } catch (e) { setError(e.message || "Invitation could not be revoked."); }
    finally { setBusy(false); }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("Invitation link copied. Send it only to the invited employee.");
    } catch {
      setNotice("Clipboard access was blocked. Select and copy the link manually.");
    }
  }

  return <section className="admin-invitations">
    <div className="admin-section-title"><b>Invite employees</b><span>Secure, single-use access</span></div>
    <p className="admin-footnote">An invitation is not an employee account. The person must sign in, verify the same email address and accept the link before an active membership is created.</p>
    <form className="admin-invite-form" onSubmit={create}>
      <label>Employee email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="employee@company.com" maxLength={254} required /></label>
      <label>Workspace role<select value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="contributor">Contributor</option>
        <option value="department_manager">Department manager</option>
        {isOwner && <option value="executive">Executive</option>}
      </select></label>
      <label>Department<select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} required={role === "department_manager"}>
        <option value="">No department</option>
        {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <button className="primary" type="submit" disabled={busy || !email.trim() || (role === "department_manager" && !departmentId)}>{busy ? "Please wait…" : "Create invitation"}</button>
    </form>
    {link && <div className="admin-invite-link">
      <label>One-time invitation link<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
      <button className="secondary" type="button" onClick={copyLink}>Copy link</button>
      <small>The token is shown only once and expires after seven days. Email delivery is not configured; share this link securely.</small>
    </div>}
    {error && <p className="admin-feedback error" role="alert">{error}</p>}
    {notice && <p className="admin-feedback" role="status">{notice}</p>}
    <div className="admin-invitation-list">
      <div className="admin-section-title"><b>Invitation history</b><span>{invitations.filter((item) => item.status === "pending").length} pending</span></div>
      {invitations.map((item) => <div className="admin-invitation-row" key={item.id}>
        <div><b>{item.email}</b><small>{String(item.role).replaceAll("_", " ")} · {item.departmentName || "No department"} · {item.status}</small><small>Expires {new Date(item.expiresAt).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}</small></div>
        {item.status === "pending" && <button className="quiet" type="button" disabled={busy} onClick={() => revoke(item)}>Revoke</button>}
      </div>)}
      {!invitations.length && !error && <p className="admin-empty">No invitations have been issued yet.</p>}
    </div>
  </section>;
}
