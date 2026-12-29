import React, { useEffect, useState } from "react";
import { apiFetch } from "./api.js";
import InvitationManager from "./InvitationManager.jsx";

const zones = [
  ["Africa/Johannesburg", "South Africa · Johannesburg"],
  ["UTC", "UTC"],
  ["Europe/London", "United Kingdom · London"],
  ["America/New_York", "United States · New York"],
  ["Asia/Dubai", "UAE · Dubai"],
  ["Asia/Singapore", "Singapore"]
];

export default function CompanyAdmin({ organisation, departments, members = [], onOrganisationUpdated, onDepartmentsUpdated, onMembersUpdated }) {
  const [name, setName] = useState(organisation.name || "");
  const [timezone, setTimezone] = useState("Africa/Johannesburg");
  const [departmentName, setDepartmentName] = useState("");
  const [departmentDescription, setDepartmentDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [memberDrafts, setMemberDrafts] = useState({});
  const [memberBusy, setMemberBusy] = useState("");
  const canManage = ["owner", "executive"].includes(organisation.role);
  const isOwner = organisation.role === "owner";
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("contributor");
  const [inviteDepartment, setInviteDepartment] = useState("");
  const [invitations, setInvitations] = useState([]);
  const [invitationLink, setInvitationLink] = useState("");
  const [invitationBusy, setInvitationBusy] = useState(false);
  const [invitationError, setInvitationError] = useState("");

  async function loadInvitations() {
    if (!canManage) return;
    try {
      const data = await apiFetch(`/api/organisations/${organisation.id}/invitations`);
      setInvitations(data.invitations || []);
      setInvitationError("");
    } catch (e) {
      setInvitationError(/HTTP 500/.test(e.message || "")
        ? "Invitation storage has not been enabled in this database yet. Apply migration 004 before issuing invitations."
        : (e.message || "Invitations could not be loaded."));
    }
  }

  useEffect(() => { loadInvitations(); }, [organisation.id, canManage]);

  async function createInvitation(event) {
    event.preventDefault();
    if (!canManage) return;
    setInvitationBusy(true); setInvitationError(""); setError(""); setNotice("");
    try {
      const result = await apiFetch(`/api/organisations/${organisation.id}/invitations`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole, departmentId: inviteDepartment || null })
      });
      const token = result.inviteToken;
      setInvitationLink(`${window.location.origin}/#invite=${encodeURIComponent(token)}`);
      setInviteEmail(""); setInviteRole("contributor"); setInviteDepartment("");
      await loadInvitations();
      setNotice("Invitation created. Copy the secure link and send it to the employee. It expires in seven days.");
    } catch (e) { setInvitationError(e.message || "Invitation could not be created."); }
    finally { setInvitationBusy(false); }
  }

  async function revokeInvitation(invitation) {
    setInvitationBusy(true); setInvitationError(""); setError(""); setNotice("");
    try {
      await apiFetch(`/api/organisations/${organisation.id}/invitations/${invitation.id}`, { method: "DELETE" });
      await loadInvitations();
      setNotice(`Invitation for ${invitation.email} has been revoked.`);
    } catch (e) { setInvitationError(e.message || "Invitation could not be revoked."); }
    finally { setInvitationBusy(false); }
  }

  async function copyInvitationLink() {
    try {
      await navigator.clipboard.writeText(invitationLink);
      setNotice("Invitation link copied. Send it only to the invited employee.");
    } catch {
      setNotice("Copy was blocked by the browser. Select and copy the invitation link manually.");
    }
  }


  function memberDraft(member) {
    return memberDrafts[member.id] || { role: member.role || "contributor", departmentId: member.departmentId || "", status: member.status || "active" };
  }

  async function saveMember(member) {
    if (!canManage) return;
    const draft = memberDraft(member);
    setMemberBusy(member.id); setError(""); setNotice("");
    try {
      const { member: updated } = await apiFetch(`/api/organisations/${organisation.id}/members/${member.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role: draft.role, departmentId: draft.departmentId || null, status: draft.status })
      });
      onMembersUpdated?.(members.map((item) => item.id === updated.id ? updated : item));
      setMemberDrafts((current) => { const next = { ...current }; delete next[member.id]; return next; });
      setNotice(`Access updated for ${updated.name}.`);
    } catch (e) { setError(e.message || "Member access could not be updated."); }
    finally { setMemberBusy(""); }
  }

  useEffect(() => {
    let active = true;
    apiFetch(`/api/organisations/${organisation.id}/settings`)
      .then(({ organisation: settings }) => {
        if (!active) return;
        setName(settings.name || "");
        setTimezone(settings.timezone || "Africa/Johannesburg");
      })
      .catch((e) => { if (active) setError(e.message || "Company settings could not be loaded."); });
    return () => { active = false; };
  }, [organisation.id]);

  async function saveSettings(event) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { organisation: updated } = await apiFetch(`/api/organisations/${organisation.id}/settings`, {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), timezone })
      });
      onOrganisationUpdated(updated);
      setNotice("Company settings saved.");
    } catch (e) { setError(e.message || "Company settings could not be saved."); }
    finally { setBusy(false); }
  }

  async function addDepartment(event) {
    event.preventDefault();
    if (!canManage) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { department } = await apiFetch(`/api/organisations/${organisation.id}/departments`, {
        method: "POST",
        body: JSON.stringify({ name: departmentName.trim(), description: departmentDescription.trim() })
      });
      onDepartmentsUpdated([...departments, department].sort((a, b) => a.name.localeCompare(b.name)));
      setDepartmentName(""); setDepartmentDescription("");
      setNotice("Department created and connected to the workspace.");
    } catch (e) { setError(e.message || "Department could not be created."); }
    finally { setBusy(false); }
  }

  async function renameDepartment(department) {
    const nextName = window.prompt("Department name", department.name);
    if (nextName === null || nextName.trim() === department.name) return;
    if (nextName.trim().length < 2) { setError("Department names must contain at least two characters."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { department: updated } = await apiFetch(`/api/organisations/${organisation.id}/departments/${department.id}`, {
        method: "PATCH", body: JSON.stringify({ name: nextName.trim() })
      });
      onDepartmentsUpdated(departments.map((item) => item.id === updated.id ? updated : item).sort((a, b) => a.name.localeCompare(b.name)));
      setNotice("Department updated.");
    } catch (e) { setError(e.message || "Department could not be updated."); }
    finally { setBusy(false); }
  }

  return <section className="panel company-admin" id="company-admin">
    <div className="company-admin-heading">
      <div><label>COMPANY ADMINISTRATION</label><h2>Workspace settings</h2><p>Manage the company identity and the departments connected to its operational workspace.</p></div>
      <span className="admin-role">{organisation.role?.replaceAll("_", " ") || "Workspace member"}</span>
    </div>
    <div className="company-admin-grid">
      <form className="admin-form" onSubmit={saveSettings}>
        <div className="admin-section-title"><b>Company profile</b><span>Workspace identity</span></div>
        <label>Company name<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={160} required disabled={!canManage} /></label>
        <label>Default timezone<select value={timezone} onChange={(e) => setTimezone(e.target.value)} disabled={!canManage}>{zones.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="primary" type="submit" disabled={busy || !canManage || name.trim().length < 2}>Save company settings</button>
      </form>
      <div className="admin-departments">
        <div className="admin-section-title"><b>Departments</b><span>{departments.length} active</span></div>
        {canManage && <form className="department-create" onSubmit={addDepartment}>
          <label>New department<input value={departmentName} onChange={(e) => setDepartmentName(e.target.value)} placeholder="e.g. Procurement" minLength={2} maxLength={100} required /></label>
          <label>Description <span className="optional-label">optional</span><input value={departmentDescription} onChange={(e) => setDepartmentDescription(e.target.value)} placeholder="What this team is responsible for" maxLength={500} /></label>
          <button className="secondary" type="submit" disabled={busy || departmentName.trim().length < 2}>+ Add department</button>
        </form>}
        <div className="admin-department-list">
          {departments.map((department) => <div className="admin-department-row" key={department.id}>
            <div><b>{department.name}</b><small>{department.description || "Connected to company actions and reporting"}</small></div>
            <div className="admin-department-actions"><button type="button" disabled={busy || !canManage} onClick={() => renameDepartment(department)}>Rename</button></div>
          </div>)}
          {!departments.length && <p className="admin-empty">No active departments. Add the first one above.</p>}
        </div>
      </div>
    </div>

    {canManage && <section className="admin-invitations">
      <div className="admin-section-title"><b>Invite employees</b><span>Secure, single-use access</span></div>
      <p className="admin-footnote">Invite a real employee by email. The invitation is not an account: the employee must sign in, verify the same email address and accept the link before an active membership is created.</p>
      <form className="admin-invite-form" onSubmit={createInvitation}>
        <label>Employee email<input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="employee@company.com" maxLength={254} required /></label>
        <label>Workspace role<select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
          <option value="contributor">Contributor</option>
          <option value="department_manager">Department manager</option>
          {isOwner && <option value="executive">Executive</option>}
        </select></label>
        <label>Department<select value={inviteDepartment} onChange={(e) => setInviteDepartment(e.target.value)} required={inviteRole === "department_manager"}>
          <option value="">No department</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select></label>
        <button className="primary" type="submit" disabled={invitationBusy || !inviteEmail.trim() || (inviteRole === "department_manager" && !inviteDepartment)}>{invitationBusy ? "Creatink�u���f" : "Create invitation"}</button>
      </form>
      {invitationLink && <div className="admin-invite-link"><label>One-time invitation link<input readOnly value={invitationLink} onFocus={(e) => e.target.select()} /></label><button className="secondary" type="button" onClick={copyInvitationLink}>Copy link</button><small>This link is shown only once. Store and share it securely. It expires after seven days.</small></div>}
      {invitationError && <p className="admin-feedback error" role="alert">{invitationError}</p>}
      <div className="admin-invitation-list">
        <div className="admin-section-title"><b>Invitation history</b><span>{invitations.filter((item) => item.status === "pending").length} pending</span></div>
        {invitations.map((invitation) => <div className="admin-invitation-row" key={invitation.id}>
          <div><b>{invitation.email}</b><small>{String(invitation.role).replaceAll("_", " ")} � {invitation.departmentName || "No department"} � {invitation.status}</small><small>Expires {new Date(invitation.expiresAt).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" })}</small></div>
          {invitation.status === "pending" && <button className="quiet" type="button" disabled={invitationBusy} onClick={() => revokeInvitation(invitation)}>Revoke</button>}
        </div>)}
        {!invitations.length && !invitationError && <p className="admin-empty">No invitations have been issued yet.</p>}
      </div>
    </section>}
    {canManage && <InvitationManager organisation={organisation} departments={departments} isOwner={isOwner} />}
    <section className="admin-members">
      <div className="admin-section-title"><b>Employee directory</b><span>{members.filter((member) => member.status === "active").length} active / {members.length} total</span></div>
      <div className="admin-department-list">
        {members.map((member) => {
          const draft = memberDraft(member);
          const pendingInvite = member.status === "invited";
          const changed = draft.role !== (member.role || "contributor") ||
            draft.departmentId !== (member.departmentId || "") || draft.status !== (member.status || "active");
          return <div className="admin-member-row" key={member.id}>
            <div className="admin-member-identity">
              <b>{member.name}</b>
              <small>{member.email || "Email unavailable"}</small>
              <span className="admin-member-status">{draft.status === "active" ? "Active access" : draft.status === "suspended" ? "Suspended" : "Invitation pending"}</span>
            </div>
            {canManage ? <div className="admin-member-controls">
              <label>Role<select value={draft.role} disabled={pendingInvite || memberBusy === member.id || (!isOwner && ["owner", "executive"].includes(member.role))} onChange={(e) => setMemberDrafts((current) => ({ ...current, [member.id]: { ...draft, role: e.target.value } }))}>
                {(!isOwner && ["owner", "executive"].includes(member.role)) && <option value={member.role}>{member.role.replaceAll("_", " ")}</option>}
                <option value="contributor">Contributor</option>
                <option value="department_manager">Department manager</option>
                {isOwner && <><option value="executive">Executive</option><option value="owner">Owner</option></>}
              </select></label>
              <label>Department<select value={draft.departmentId} disabled={pendingInvite || memberBusy === member.id} onChange={(e) => setMemberDrafts((current) => ({ ...current, [member.id]: { ...draft, departmentId: e.target.value } }))}>
                <option value="">No department</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select></label>
              <label>Access<select value={draft.status} disabled={pendingInvite || memberBusy === member.id} onChange={(e) => setMemberDrafts((current) => ({ ...current, [member.id]: { ...draft, status: e.target.value } }))}>
                <option value="active">Active</option><option value="suspended">Suspended</option>{pendingInvite && <option value="invited" disabled>Invitation pending</option>}
              </select></label>
              <button type="button" className="secondary" disabled={!changed || pendingInvite || memberBusy === member.id} onClick={() => saveMember(member)}>{memberBusy === member.id ? "Saving..." : "Save access"}</button>
            </div> : <span className="admin-role">{String(member.role || "contributor").replaceAll("_", " ")}</span>}
          </div>;
        })}
        {!members.length && <p className="admin-empty">No active employees are connected to this workspace yet.</p>}
      </div>
      <p className="admin-footnote">Only authenticated organisation accounts can appear here. Owners and executives can update department, role and access status; suspended members are excluded from task assignment.</p>
    </section>
    {!canManage && <p className="admin-footnote">You have read-only access to company administration. An owner or executive can make changes.</p>}
    {error && <p className="admin-feedback error" role="alert">{error}</p>}
    {notice && <p className="admin-feedback" role="status">{notice}</p>}
    <p className="admin-footnote">Company and department changes are saved to the company database and recorded in its audit history.</p>
  </section>;
}
