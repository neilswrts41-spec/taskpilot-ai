import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomUUID } from "node:crypto";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config({ path: ".env.test" });
// Never fall back to .env.taskpilot (the developer database) for destructive test fixtures.
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = "";

const { default: app } = await import("../server/app.js");
const { pool } = await import("../server/db.js");
const adminPool = process.env.DATABASE_ADMIN_URL ? new pg.Pool({
  connectionString: process.env.DATABASE_ADMIN_URL,
  max: 2,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 15000,
  statement_timeout: 20000,
  query_timeout: 25000
}) : null;
after(async () => { await adminPool?.end(); await pool?.end(); });

let reportStage = () => {};

function request(server, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? "" : JSON.stringify(body);
    const label = `${method} ${path}`;
    reportStage(`START ${label}`);
    let settled = false;
    let deadline;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      callback(value);
    };
    const req = http.request({
      hostname: "127.0.0.1",
      port: server.address().port,
      path,
      method,
      headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}
    }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => raw += chunk);
      res.on("end", () => {
        try {
          const result = { status: res.statusCode, body: raw ? JSON.parse(raw) : null };
          reportStage(`DONE ${label} -> HTTP ${result.status}`);
          finish(resolve, result);
        } catch (error) {
          finish(reject, new Error(`${label} returned invalid JSON: ${error.message}`));
        }
      });
      res.on("close", () => {
        if (!res.complete) finish(reject, new Error(`${label} response closed before completion`));
      });
    });
    deadline = setTimeout(() => req.destroy(new Error(`${label} exceeded its 20-second deadline`)), 20000);
    req.setTimeout(20000, () => req.destroy(new Error(`${label} timed out after 20 seconds of socket inactivity`)));
    req.on("error", (error) => finish(reject, new Error(`${label} failed: ${error.message}`)));
    if (data) req.write(data);
    req.end();
  });
}

async function waitForAuditEvent(organisationId, action, entityId) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const { rows } = await adminPool.query(
      "SELECT id FROM public.audit_events WHERE organisation_id = $1 AND action = $2 AND entity_id = $3 LIMIT 1",
      [organisationId, action, entityId]
    );
    if (rows[0]) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for committed audit event: ${action} (${entityId})`);
}

async function cleanOrganisation(organisationId) {
  if (!organisationId) return;
  const cleanupSteps = [
    ["audit events", "DELETE FROM public.audit_events WHERE organisation_id = $1"],
    ["calendar events", "DELETE FROM public.calendar_events WHERE organisation_id = $1"],
    ["tasks", "DELETE FROM public.tasks WHERE organisation_id = $1"],
    ["memberships", "DELETE FROM public.organisation_memberships WHERE organisation_id = $1"],
    ["departments", "DELETE FROM public.departments WHERE organisation_id = $1"],
    ["organisation", "DELETE FROM public.organisations WHERE id = $1"]
  ];
  for (const [label, sql] of cleanupSteps) {
    reportStage(`START cleanup ${label} for ${organisationId}`);
    await adminPool.query(sql, [organisationId]);
    reportStage(`DONE cleanup ${label} for ${organisationId}`);
  }
}

test("organisation API isolates company data and links departments, tasks and calendar events", { skip: !pool || !adminPool, timeout: 8 * 60 * 1000 }, async (t) => {
  reportStage = (message) => t.diagnostic(`[integration] ${new Date().toISOString()} ${message}`);
  const identity = "integration-" + randomUUID();
  const outsiderIdentity = "integration-outsider-" + randomUUID();
  const managerIdentity = "integration-manager-" + randomUUID();
  const employeeIdentity = "integration-employee-" + randomUUID();
  const email = identity + "@example.invalid";
  const outsider = { id: outsiderIdentity, email: outsiderIdentity + "@example.invalid", name: "Outside User" };
  const manager = { id: managerIdentity, email: managerIdentity + "@example.invalid", name: "Department Manager" };
  const owner = { id: identity, email, name: "Integration Test" };
  const databaseRole = await pool.query("SELECT current_user, rolbypassrls FROM pg_roles WHERE rolname = current_user");
  assert.equal(databaseRole.rows[0].rolbypassrls, false);
  const hiddenWithoutIdentity = await pool.query("SELECT count(*)::int AS count FROM public.organisations");
  assert.equal(hiddenWithoutIdentity.rows[0].count, 0);
  app.locals.skipAuthForTests = true;
  app.locals.testAuthUser = owner;
  const server = app.listen(0);
  let organisationId;
  let outsiderOrganisationId;
  let taskId;
  let eventId;

  try {
    const created = await request(server, "POST", "/api/organisations", { name: "TaskPilot Integration " + randomUUID().slice(0, 8) });
    assert.equal(created.status, 201);
    organisationId = created.body.organisation.id;

    const me = await request(server, "GET", "/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.organisations[0].timezone, "Africa/Johannesburg");

    const departments = await request(server, "GET", `/api/organisations/${organisationId}/departments`);
    assert.equal(departments.status, 200);
    assert.ok(departments.body.departments.some((item) => item.name === "Operations"));
    const operations = departments.body.departments.find((item) => item.name === "Operations");

    const settings = await request(server, "GET", `/api/organisations/${organisationId}/settings`);
    assert.equal(settings.status, 200);
    assert.equal(settings.body.organisation.name, created.body.organisation.name);
    const settingsUpdate = await request(server, "PATCH", `/api/organisations/${organisationId}/settings`, {
      name: created.body.organisation.name + " Updated",
      timezone: "Africa/Johannesburg"
    });
    assert.equal(settingsUpdate.status, 200);
    assert.equal(settingsUpdate.body.organisation.timezone, "Africa/Johannesburg");

    const newDepartment = await request(server, "POST", `/api/organisations/${organisationId}/departments`, {
      name: "Integration Procurement",
      description: "Purchasing and supplier coordination"
    });
    assert.equal(newDepartment.status, 201);
    const renamedDepartment = await request(server, "PATCH", `/api/organisations/${organisationId}/departments/${newDepartment.body.department.id}`, {
      name: "Procurement & Supply"
    });
    assert.equal(renamedDepartment.status, 200);
    assert.equal(renamedDepartment.body.department.name, "Procurement & Supply");

    app.locals.testAuthUser = outsider;
    const outsiderCreated = await request(server, "POST", "/api/organisations", { name: "Outside Integration " + randomUUID().slice(0, 8) });
    assert.equal(outsiderCreated.status, 201);
    outsiderOrganisationId = outsiderCreated.body.organisation.id;
    const outsiderDepartments = await request(server, "GET", `/api/organisations/${outsiderOrganisationId}/departments`);
    assert.equal(outsiderDepartments.status, 200);
    const outsiderOperations = outsiderDepartments.body.departments.find((item) => item.name === "Operations");

    app.locals.testAuthUser = owner;
    const crossOrganisationWrite = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "This must not accept another company's department",
      departmentId: outsiderOperations.id
    });
    assert.equal(crossOrganisationWrite.status, 400);

    app.locals.testAuthUser = outsider;
    const deniedRead = await request(server, "GET", `/api/organisations/${organisationId}/tasks`);
    assert.equal(deniedRead.status, 404);

    const outsiderUser = await adminPool.query("SELECT id FROM public.app_users WHERE auth_subject = $1", [outsiderIdentity]);
    await adminPool.query(
      "INSERT INTO public.organisation_memberships (organisation_id, user_id, role, status) VALUES ($1, $2, 'contributor', 'active')",
      [organisationId, outsiderUser.rows[0].id]
    );
    const contributorRead = await request(server, "GET", `/api/organisations/${organisationId}/tasks`);
    assert.equal(contributorRead.status, 200);
    const contributorSettingsWrite = await request(server, "PATCH", `/api/organisations/${organisationId}/settings`, { name: "Should Be Denied" });
    assert.equal(contributorSettingsWrite.status, 403);
    const contributorDepartmentWrite = await request(server, "POST", `/api/organisations/${organisationId}/departments`, { name: "Should Be Denied" });
    assert.equal(contributorDepartmentWrite.status, 403);

    app.locals.testAuthUser = owner;

    const rejectedFreeTextOwner = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Reject invented owner labels",
      owner: "A Person Who Is Not Verified"
    });
    assert.equal(rejectedFreeTextOwner.status, 400);

    const task = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Verify organisation-scoped task",
      owner: "Unassigned",
      departmentId: operations.id,
      dueDate: "2026-12-26",
      priority: "High",
      confidence: "High",
      source: "Integration test"
    });
    assert.equal(task.status, 201);
    taskId = task.body.task.id;

    const ownerUserRecord = await adminPool.query("SELECT id FROM public.app_users WHERE auth_subject = $1", [identity]);
    const confirmedOwner = await request(server, "PATCH", `/api/organisations/${organisationId}/tasks/${taskId}`, {
      ownerUserId: ownerUserRecord.rows[0].id
    });
    assert.equal(confirmedOwner.status, 200);
    assert.equal(confirmedOwner.body.task.ownerUserId, ownerUserRecord.rows[0].id);
    app.locals.testAuthUser = outsider;
    const contributorTasksBefore = await request(server, "GET", `/api/organisations/${organisationId}/tasks`);
    assert.equal(contributorTasksBefore.status, 200);
    assert.equal(contributorTasksBefore.body.tasks.length, 0);
    const contributorDepartments = await request(server, "GET", `/api/organisations/${organisationId}/departments`);
    assert.equal(contributorDepartments.body.departments.length, 0);
    const contributorMembers = await request(server, "GET", `/api/organisations/${organisationId}/members`);
    assert.equal(contributorMembers.body.members.length, 1);
    const contributorOverview = await request(server, "GET", `/api/organisations/${organisationId}/overview`);
    assert.equal(contributorOverview.status, 403);
    const contributorAssignmentDenied = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Cannot assign work to another user",
      ownerUserId: ownerUserRecord.rows[0].id
    });
    assert.equal(contributorAssignmentDenied.status, 403);
    const contributorTask = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Contributor personal action",
      owner: "Do not trust this free-text owner label"
    });
    assert.equal(contributorTask.status, 201);
    assert.equal(contributorTask.body.task.ownerUserId, outsiderUser.rows[0].id);
    const contributorAiTask = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "AI action awaiting owner confirmation",
      source: "Captured from notes",
      owner: "Unassigned"
    });
    assert.equal(contributorAiTask.status, 201);
    assert.equal(contributorAiTask.body.task.ownerUserId, null);
    assert.equal(contributorAiTask.body.task.owner, null);
    assert.notEqual(contributorTask.body.task.owner, "Do not trust this free-text owner label");
    const contributorTasksAfter = await request(server, "GET", `/api/organisations/${organisationId}/tasks`);
    assert.equal(contributorTasksAfter.body.tasks.length, 2);
    assert.ok(contributorTasksAfter.body.tasks.some((item) => item.id === contributorTask.body.task.id));
    const contributorCannotUpdate = await request(server, "PATCH", `/api/organisations/${organisationId}/tasks/${taskId}`, { status: "done" });
    assert.equal(contributorCannotUpdate.status, 404);
    const contributorCanUpdateOwn = await request(server, "PATCH", `/api/organisations/${organisationId}/tasks/${contributorTask.body.task.id}`, { status: "done" });
    assert.equal(contributorCanUpdateOwn.status, 200);
    reportStage("START creating manager and employee fixture users");
    const managerRow = await adminPool.query(
      "INSERT INTO public.app_users (auth_subject, email, display_name) VALUES ($1, $2, $3) RETURNING id",
      [managerIdentity, manager.email, manager.name]
    );
    reportStage("DONE creating manager fixture user");
    const employeeRow = await adminPool.query(
      "INSERT INTO public.app_users (auth_subject, email, display_name) VALUES ($1, $2, $3) RETURNING id",
      [employeeIdentity, employeeIdentity+"@example.invalid", "Operations Employee"]
    );
    reportStage("DONE creating employee fixture user; START assigning department memberships");
    await adminPool.query(
      "INSERT INTO public.organisation_memberships (organisation_id, user_id, role, department_id, status) VALUES ($1, $2, 'department_manager', $3, 'active'), ($1, $4, 'contributor', $3, 'active')",
      [organisationId, managerRow.rows[0].id, operations.id, employeeRow.rows[0].id]
    );
    reportStage("DONE assigning manager and employee department memberships");
    app.locals.testAuthUser = manager;
    const managerDepartments = await request(server, "GET", `/api/organisations/${organisationId}/departments`);
    assert.equal(managerDepartments.body.departments.length, 1);
    assert.equal(managerDepartments.body.departments[0].id, operations.id);
    const managerMembers = await request(server, "GET", `/api/organisations/${organisationId}/members`);
    assert.equal(managerMembers.body.members.length, 2, "Expected manager and assigned employee; received: " + JSON.stringify(managerMembers.body.members));
    const managerCreate = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Department manager assigned task",
      departmentId: operations.id,
      ownerUserId: employeeRow.rows[0].id
    });
    assert.equal(managerCreate.status, 201);
    assert.equal(managerCreate.body.task.ownerUserId, employeeRow.rows[0].id);
    const managerOtherDepartment = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Cross-department task must be denied",
      departmentId: departments.body.departments.find((item) => item.name === "Finance").id
    });
    assert.equal(managerOtherDepartment.status, 403);
    const managerCannotAssignOutside = await request(server, "POST", `/api/organisations/${organisationId}/tasks`, {
      title: "Cannot assign to a different department",
      departmentId: operations.id,
      ownerUserId: ownerUserRecord.rows[0].id
    });
    assert.equal(managerCannotAssignOutside.status, 403);
    const managerTasks = await request(server, "GET", `/api/organisations/${organisationId}/tasks`);
    assert.equal(managerTasks.body.tasks.length, 2);
    assert.ok(managerTasks.body.tasks.every((item) => item.id !== contributorTask.body.task.id));
    const managerCannotUpdateOutside = await request(server, "PATCH", `/api/organisations/${organisationId}/tasks/${contributorTask.body.task.id}`, { status: "blocked" });
    assert.equal(managerCannotUpdateOutside.status, 404);
    const managerOverview = await request(server, "GET", `/api/organisations/${organisationId}/overview`);
    assert.equal(managerOverview.status, 403);
    app.locals.testAuthUser = owner;

    const event = await request(server, "POST", `/api/organisations/${organisationId}/calendar-events`, {
      title: "Integration review",
      eventType: "review",
      startsAt: "2026-12-26T09:00:00.000Z",
      endsAt: "2026-12-26T10:00:00.000Z",
      departmentId: operations.id
    });
    assert.equal(event.status, 201);
    eventId = event.body.event.id;

    app.locals.testAuthUser = manager;
    const managerEvents = await request(server, "GET", `/api/organisations/${organisationId}/calendar-events`);
    assert.equal(managerEvents.body.events.length, 1);
    const managerEventUpdate = await request(server, "PATCH", `/api/organisations/${organisationId}/calendar-events/${eventId}`, { title: "Department manager review" });
    assert.equal(managerEventUpdate.status, 200);
    const managerOtherDepartmentEvent = await request(server, "POST", `/api/organisations/${organisationId}/calendar-events`, {
      title: "Cross-department event must be denied",
      eventType: "meeting",
      startsAt: "2026-12-27T09:00:00.000Z",
      departmentId: departments.body.departments.find((item) => item.name === "Finance").id
    });
    assert.equal(managerOtherDepartmentEvent.status, 403);

    app.locals.testAuthUser = owner;
    const financeEvent = await request(server, "POST", `/api/organisations/${organisationId}/calendar-events`, {
      title: "Finance confidential review",
      eventType: "review",
      startsAt: "2026-12-27T09:00:00.000Z",
      departmentId: departments.body.departments.find((item) => item.name === "Finance").id
    });
    assert.equal(financeEvent.status, 201);
    app.locals.testAuthUser = manager;
    const managerCannotEditFinanceEvent = await request(server, "PATCH", `/api/organisations/${organisationId}/calendar-events/${financeEvent.body.event.id}`, { title: "Unauthorised department edit" });
    assert.equal(managerCannotEditFinanceEvent.status, 404);

    app.locals.testAuthUser = outsider;
    const contributorEvents = await request(server, "GET", `/api/organisations/${organisationId}/calendar-events`);
    assert.equal(contributorEvents.body.events.length, 0);
    const contributorEventUpdate = await request(server, "PATCH", `/api/organisations/${organisationId}/calendar-events/${eventId}`, { title: "Unauthorised edit" });
    assert.equal(contributorEventUpdate.status, 404);

    app.locals.testAuthUser = owner;
    const eventUpdate = await request(server, "PATCH", `/api/organisations/${organisationId}/calendar-events/${eventId}`, {
      title: "Updated integration review",
      eventType: "meeting",
      startsAt: "2026-12-26T11:00:00.000Z",
      endsAt: "2026-12-26T12:00:00.000Z"
    });
    assert.equal(eventUpdate.status, 200);
    assert.equal(eventUpdate.body.event.title, "Updated integration review");
    assert.equal(eventUpdate.body.event.eventType, "meeting");

    const overview = await request(server, "GET", `/api/organisations/${organisationId}/overview`);
    assert.equal(overview.status, 200);
    assert.equal(overview.body.metrics.total, 4);
    assert.equal(overview.body.metrics.open, 3);
    assert.equal(overview.body.metrics.completed, 1);

    const tasks = await request(server, "GET", `/api/organisations/${organisationId}/tasks`);
    assert.equal(tasks.status, 200);
    const ownerTaskRecord = tasks.body.tasks.find((item) => item.id === taskId);
    assert.ok(ownerTaskRecord);
    assert.equal(ownerTaskRecord.department, "Operations");
    assert.equal(ownerTaskRecord.ownerUserId, ownerUserRecord.rows[0].id);
    assert.equal(tasks.body.tasks.length, 4);

    const events = await request(server, "GET", `/api/organisations/${organisationId}/calendar-events`);
    assert.equal(events.status, 200);
    assert.equal(events.body.events[0].id, eventId);
    assert.equal(events.body.events[0].title, "Updated integration review");
    assert.equal(events.body.events.length, 2);

    const activity = await request(server, "GET", `/api/organisations/${organisationId}/audit-events`);
    assert.equal(activity.status, 200);
    assert.ok(activity.body.activity.some((item) => item.action === "calendar_event.updated"));
    assert.ok(activity.body.activity.some((item) => item.action === "task.created"));
    const ownershipAudit = activity.body.activity.find((item) => item.action === "task.updated" && item.details?.ownership);
    assert.ok(ownershipAudit, "Expected owner confirmation to be captured in the audit trail");
    assert.equal(ownershipAudit.details.ownership.status, "assigned");
    assert.equal(ownershipAudit.details.ownership.ownerUserId, ownerUserRecord.rows[0].id);

    const completed = await request(server, "PATCH", `/api/organisations/${organisationId}/tasks/${taskId}`, { status: "done" });
    assert.equal(completed.status, 200);
    assert.equal(completed.body.task.status, "done");

    const employeeMembership = await adminPool.query(
      "SELECT id FROM public.organisation_memberships WHERE organisation_id = $1 AND user_id = $2",
      [organisationId, employeeRow.rows[0].id]
    );
    app.locals.testAuthUser = manager;
    const managerCannotChangeMembership = await request(server, "PATCH", `/api/organisations/${organisationId}/members/${employeeMembership.rows[0].id}`, { role: "department_manager" });
    assert.equal(managerCannotChangeMembership.status, 403);

    app.locals.testAuthUser = owner;
    const memberReassigned = await request(server, "PATCH", `/api/organisations/${organisationId}/members/${employeeMembership.rows[0].id}`, {
      role: "contributor", departmentId: operations.id
    });
    assert.equal(memberReassigned.status, 200);
    assert.equal(memberReassigned.body.member.departmentId, operations.id);

    const memberSuspended = await request(server, "PATCH", `/api/organisations/${organisationId}/members/${employeeMembership.rows[0].id}`, { status: "suspended" });
    assert.equal(memberSuspended.status, 200);
    assert.equal(memberSuspended.body.member.status, "suspended");
    const activeDirectory = await request(server, "GET", `/api/organisations/${organisationId}/members`);
    assert.ok(activeDirectory.body.members.every((item) => item.id !== employeeRow.rows[0].id));
    const adminDirectory = await request(server, "GET", `/api/organisations/${organisationId}/members?includeInactive=true`);
    assert.equal(adminDirectory.body.members.find((item) => item.id === employeeRow.rows[0].id).status, "suspended");

    const memberReactivated = await request(server, "PATCH", `/api/organisations/${organisationId}/members/${employeeMembership.rows[0].id}`, { status: "active" });
    assert.equal(memberReactivated.status, 200);
    assert.equal(memberReactivated.body.member.status, "active");

    const ownerMembership = await adminPool.query(
      "SELECT id FROM public.organisation_memberships WHERE organisation_id = $1 AND user_id = $2",
      [organisationId, ownerUserRecord.rows[0].id]
    );
    const lastOwnerSuspension = await request(server, "PATCH", `/api/organisations/${organisationId}/members/${ownerMembership.rows[0].id}`, { status: "suspended" });
    assert.equal(lastOwnerSuspension.status, 409);

    app.locals.testAuthUser = outsider;
    const forbiddenDelete = await request(server, "DELETE", `/api/organisations/${organisationId}/tasks/${taskId}`);
    assert.equal(forbiddenDelete.status, 403);
    app.locals.testAuthUser = owner;
    const ownerDelete = await request(server, "DELETE", `/api/organisations/${organisationId}/tasks/${taskId}`);
    assert.equal(ownerDelete.status, 204);
    reportStage("WAIT for final task.deleted audit event to commit before fixture cleanup");
    await waitForAuditEvent(organisationId, "task.deleted", taskId);
    reportStage("DONE waiting for final task.deleted audit event");
  } finally {
    reportStage("START cleanup owner organisation");
    await cleanOrganisation(organisationId);
    reportStage("DONE cleanup owner organisation; START cleanup outsider organisation");
    await cleanOrganisation(outsiderOrganisationId);
    reportStage("DONE cleanup outsider organisation; START cleanup test users");
    await adminPool.query("DELETE FROM public.app_users WHERE auth_subject IN ($1, $2, $3, $4)", [identity, outsiderIdentity, managerIdentity, employeeIdentity]);
    reportStage("DONE cleanup test users; START closing test API server");
    await new Promise((resolve, reject) => {
      const closeDeadline = setTimeout(() => {
        server.closeAllConnections();
        reject(new Error("Test API server did not close within 10 seconds."));
      }, 10000);
      server.close((error) => {
        clearTimeout(closeDeadline);
        if (error) reject(error);
        else resolve();
      });
    });
    reportStage("DONE closing test API server");
  }
});
