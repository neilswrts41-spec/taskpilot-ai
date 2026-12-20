import React, { useEffect, useState } from "react";
import { apiFetch } from "./api.js";

const zones = [
  ["Africa/Johannesburg", "South Africa · Johannesburg"],
  ["UTC", "UTC"],
  ["Europe/London", "United Kingdom · London"],
  ["America/New_York", "United States · New York"],
  ["Asia/Dubai", "UAE · Dubai"],
  ["Asia/Singapore", "Singapore"]
];

export default function CompanyAdmin({ organisation, departments, onOrganisationUpdated, onDepartmentsUpdated }) {
  const [name, setName] = useState(organisation.name || "");
  const [timezone, setTimezone] = useState("Africa/Johannesburg");
  const [departmentName, setDepartmentName] = useState("");
  const [departmentDescription, setDepartmentDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const canManage = ["owner", "executive"].includes(organisation.role);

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
    {!canManage && <p className="admin-footnote">You have read-only access to company administration. An owner or executive can make changes.</p>}
    {error && <p className="admin-feedback error" role="alert">{error}</p>}
    {notice && <p className="admin-feedback" role="status">{notice}</p>}
    <p className="admin-footnote">Company and department changes are saved to the company database and recorded in its audit history.</p>
  </section>;
}
