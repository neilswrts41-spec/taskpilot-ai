import { Router } from "express";
import { randomUUID } from "node:crypto";
import { withUserContext } from "./db.js";
import { requireAuth } from "./auth.js";

const router = Router();

async function ensureUser(req, client) {
  const { rows } = await client.query(
    `INSERT INTO public.app_users (auth_subject, email, display_name)
     VALUES ($1, NULLIF($2, ''), NULLIF($3, ''))
     ON CONFLICT (auth_subject) DO UPDATE
       SET email = COALESCE(NULLIF(EXCLUDED.email, ''), app_users.email),
           display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), app_users.display_name),
           updated_at = now()
     RETURNING id, email, display_name`,
    [req.authUser.id, req.authUser.email, req.authUser.name]
  );
  return rows[0];
}

async function membershipFor(userId, organisationId, client) {
  const { rows } = await client.query(
    `SELECT m.id, m.role, m.department_id, m.status
       FROM public.organisation_memberships m
      WHERE m.user_id = $1 AND m.organisation_id = $2 AND m.status = 'active'
      LIMIT 1`,
    [userId, organisationId]
  );
  return rows[0] || null;
}

async function withOrganisation(req, res, callback) {
  return withUserContext(req.authUser.id, async (client) => {
    const user = await ensureUser(req, client);
    const membership = await membershipFor(user.id, req.params.organisationId, client);
    if (!membership) {
      res.status(404).json({ error: "Workspace not found or access is not permitted." });
      return null;
    }
    return callback(client, user, membership);
  });
}

function slugify(value) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "company";
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const priorities = new Set(["High", "Medium", "Low", "Urgent"]);
const confidences = new Set(["High", "Medium", "Low"]);
const taskStatuses = new Set(["open", "in_progress", "blocked", "done", "cancelled"]);
const eventTypes = new Set(["meeting", "milestone", "review", "reminder", "other"]);
const canManage = (membership) => ["owner", "executive"].includes(membership.role);

router.get("/me", requireAuth, async (req, res) => {
  try {
    const result = await withUserContext(req.authUser.id, async (client) => {
      const user = await ensureUser(req, client);
      const { rows: organisations } = await client.query(
        `SELECT o.id, o.name, o.slug, o.timezone, m.role, m.status, d.id AS department_id, d.name AS department_name
           FROM public.organisation_memberships m
           JOIN public.organisations o ON o.id = m.organisation_id
           LEFT JOIN public.departments d ON d.id = m.department_id AND d.organisation_id = m.organisation_id
          WHERE m.user_id = $1 AND m.status = 'active'
          ORDER BY o.name`,
        [user.id]
      );
      return { user, organisations };
    });
    res.json(result);
  } catch {
    res.status(500).json({ error: "Unable to load your account workspace." });
  }
});

router.get("/organisations", requireAuth, async (req, res) => {
  try {
    const organisations = await withUserContext(req.authUser.id, async (client) => {
      const user = await ensureUser(req, client);
      const { rows } = await client.query(
        `SELECT o.id, o.name, o.slug, o.timezone, m.role, m.status
           FROM public.organisation_memberships m
           JOIN public.organisations o ON o.id = m.organisation_id
          WHERE m.user_id = $1 AND m.status = 'active'
          ORDER BY o.name`,
        [user.id]
      );
      return rows;
    });
    res.json({ organisations });
  } catch {
    res.status(500).json({ error: "Unable to load company workspaces." });
  }
});

router.post("/organisations", requireAuth, async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (name.length < 2 || name.length > 160) {
    return res.status(400).json({ error: "Company name must be between 2 and 160 characters." });
  }
  try {
    const result = await withUserContext(req.authUser.id, async (client) => {
      const user = await ensureUser(req, client);
      const organisation = { id: randomUUID(), name, slug: slugify(name) + "-" + randomUUID().slice(0, 6) };
      // Avoid INSERT ... RETURNING: the new organisation has no membership yet,
      // so its row is intentionally invisible to the SELECT policy until membership is created.
      await client.query(
        "INSERT INTO public.organisations (id, name, slug) VALUES ($1, $2, $3)",
        [organisation.id, organisation.name, organisation.slug]
      );
      await client.query(
        `INSERT INTO public.organisation_memberships (organisation_id, user_id, role, status)
         VALUES ($1, $2, 'owner', 'active')`,
        [organisation.id, user.id]
      );
      const departments = ["Operations", "Finance", "Human Resources", "IT", "Sales", "Administration"];
      for (const department of departments) {
        await client.query(
          "INSERT INTO public.departments (organisation_id, name) VALUES ($1, $2)",
          [organisation.id, department]
        );
      }
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action)
         VALUES ($1, $2, 'organisation', $1, 'organisation.created')`,
        [organisation.id, user.id]
      );
      return { organisation, role: "owner", departments };
    });
    res.status(201).json(result);
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A workspace with this name already exists. Try again." });
    res.status(500).json({ error: "Unable to create the company workspace." });
  }
});

router.get("/organisations/:organisationId/settings", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client) => {
      const { rows } = await client.query(
        `SELECT id, name, slug, timezone, created_at AS "createdAt", updated_at AS "updatedAt"
           FROM public.organisations WHERE id = $1 LIMIT 1`,
        [req.params.organisationId]
      );
      if (!rows[0]) return res.status(404).json({ error: "Company workspace not found." });
      res.json({ organisation: rows[0] });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load company settings." });
  }
});

router.patch("/organisations/:organisationId/settings", requireAuth, async (req, res) => {
  const allowed = ["name", "timezone"];
  if (!Object.keys(req.body || {}).length || Object.keys(req.body || {}).some((key) => !allowed.includes(key))) {
    return res.status(400).json({ error: "Only company name and timezone can be updated here." });
  }
  const name = req.body.name === undefined ? undefined : (typeof req.body.name === "string" ? req.body.name.trim() : "");
  const timezone = req.body.timezone;
  if (name !== undefined && (name.length < 2 || name.length > 160)) {
    return res.status(400).json({ error: "Company name must be between 2 and 160 characters." });
  }
  if (timezone !== undefined) {
    if (typeof timezone !== "string" || timezone.length > 80) return res.status(400).json({ error: "A valid timezone is required." });
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }); }
    catch { return res.status(400).json({ error: "The selected timezone is not supported." }); }
  }
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      if (!canManage(membership)) return res.status(403).json({ error: "Only owners and executives can change company settings." });
      const { rows } = await client.query(
        `UPDATE public.organisations SET
           name = COALESCE($2, name),
           timezone = COALESCE($3, timezone),
           updated_at = now()
         WHERE id = $1
         RETURNING id, name, slug, timezone, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [req.params.organisationId, name ?? null, timezone ?? null]
      );
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action, details)
         VALUES ($1, $2, 'organisation', $1, 'organisation.settings_updated', $3::jsonb)`,
        [req.params.organisationId, user.id, JSON.stringify({ fields: Object.keys(req.body) })]
      );
      res.json({ organisation: rows[0] });
    });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "That company name conflicts with an existing workspace." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to update company settings." });
  }
});

router.post("/organisations/:organisationId/departments", requireAuth, async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
  if (name.length < 2 || name.length > 100 || description.length > 500) {
    return res.status(400).json({ error: "Department name must be 2–100 characters and description no more than 500." });
  }
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      if (!canManage(membership)) return res.status(403).json({ error: "Only owners and executives can manage departments." });
      const { rows } = await client.query(
        `INSERT INTO public.departments (organisation_id, name, description)
         VALUES ($1, $2, NULLIF($3, ''))
         RETURNING id, name, description, is_active AS "isActive"`,
        [req.params.organisationId, name, description]
      );
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action)
         VALUES ($1, $2, 'department', $3, 'department.created')`,
        [req.params.organisationId, user.id, rows[0].id]
      );
      res.status(201).json({ department: rows[0] });
    });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A department with that name already exists." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to create the department." });
  }
});

router.patch("/organisations/:organisationId/departments/:departmentId", requireAuth, async (req, res) => {
  const allowed = ["name", "description", "isActive"];
  if (!Object.keys(req.body || {}).length || Object.keys(req.body || {}).some((key) => !allowed.includes(key))) {
    return res.status(400).json({ error: "The department update contains unsupported fields." });
  }
  const name = req.body.name === undefined ? null : (typeof req.body.name === "string" ? req.body.name.trim() : "");
  const description = req.body.description === undefined ? null : (typeof req.body.description === "string" ? req.body.description.trim() : "");
  if (name !== null && (name.length < 2 || name.length > 100)) return res.status(400).json({ error: "Department name must be between 2 and 100 characters." });
  if (description !== null && description.length > 500) return res.status(400).json({ error: "Department description must be no more than 500 characters." });
  if (req.body.isActive !== undefined && typeof req.body.isActive !== "boolean") return res.status(400).json({ error: "Department active state must be true or false." });
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      if (!canManage(membership)) return res.status(403).json({ error: "Only owners and executives can manage departments." });
      const { rows } = await client.query(
        `UPDATE public.departments SET
           name = COALESCE($3, name),
           description = CASE WHEN $4::boolean THEN NULLIF($5, '') ELSE description END,
           is_active = COALESCE($6, is_active)
         WHERE organisation_id = $1 AND id = $2
         RETURNING id, name, description, is_active AS "isActive"`,
        [req.params.organisationId, req.params.departmentId, name,
         Object.hasOwn(req.body, "description"), description || "", req.body.isActive ?? null]
      );
      if (!rows[0]) return res.status(404).json({ error: "Department not found." });
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action, details)
         VALUES ($1, $2, 'department', $3, 'department.updated', $4::jsonb)`,
        [req.params.organisationId, user.id, rows[0].id, JSON.stringify({ fields: Object.keys(req.body) })]
      );
      res.json({ department: rows[0] });
    });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A department with that name already exists." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to update the department." });
  }
});

router.get("/organisations/:organisationId/departments", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const { rows } = await client.query(
        `SELECT id, name, description, is_active
           FROM public.departments
          WHERE organisation_id = $1 AND is_active = true
            AND ($2::boolean OR id = $3)
          ORDER BY name`,
        [req.params.organisationId, canManage(membership), membership.department_id]
      );
      res.json({ departments: rows });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load departments." });
  }
});

router.get("/organisations/:organisationId/members", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const { rows } = await client.query(
        `SELECT u.id, COALESCE(u.display_name, u.email, 'Organisation member') AS name,
                u.email, m.role, m.department_id AS "departmentId", d.name AS "departmentName"
           FROM public.organisation_memberships m
           JOIN public.app_users u ON u.id = m.user_id
           LEFT JOIN public.departments d ON d.id = m.department_id AND d.organisation_id = m.organisation_id
          WHERE m.organisation_id = $1 AND m.status = 'active'
            AND ($2::boolean OR ($3 = 'department_manager' AND m.department_id = $4) OR ($3 = 'contributor' AND m.user_id = $5))
          ORDER BY u.display_name NULLS LAST, u.email`,
        [req.params.organisationId, canManage(membership), membership.role, membership.department_id, user.id]
      );
      res.json({ members: rows });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load organisation members." });
  }
});

router.get("/organisations/:organisationId/overview", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      if (!canManage(membership)) return res.status(403).json({ error: "Executive reporting is restricted to organisation owners and executives." });
      const { rows: totals } = await client.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status NOT IN ('done','cancelled'))::int AS open,
                COUNT(*) FILTER (WHERE status = 'done')::int AS completed,
                COUNT(*) FILTER (WHERE status NOT IN ('done','cancelled') AND due_date < CURRENT_DATE)::int AS overdue
           FROM public.tasks WHERE organisation_id = $1`,
        [req.params.organisationId]
      );
      const { rows: departments } = await client.query(
        `SELECT d.id, d.name,
                COUNT(t.id)::int AS total,
                COUNT(t.id) FILTER (WHERE t.status NOT IN ('done','cancelled'))::int AS open,
                COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS completed
           FROM public.departments d
           LEFT JOIN public.tasks t ON t.department_id = d.id AND t.organisation_id = d.organisation_id
          WHERE d.organisation_id = $1 AND d.is_active = true
          GROUP BY d.id, d.name
          ORDER BY d.name`,
        [req.params.organisationId]
      );
      res.json({ metrics: totals[0], departments });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load the executive overview." });
  }
});

router.get("/organisations/:organisationId/audit-events", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const { rows } = await client.query(
        `SELECT a.id, a.entity_type AS "entityType", a.entity_id AS "entityId",
                a.action, a.details, a.created_at AS "occurredAt",
                COALESCE(u.display_name, u.email, 'Organisation member') AS "actorName"
           FROM public.audit_events a
           LEFT JOIN public.app_users u ON u.id = a.actor_user_id
          WHERE a.organisation_id = $1
            AND ($2::boolean OR a.actor_user_id = $5
              OR ($3 = 'department_manager' AND (
                (a.entity_type = 'task' AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.organisation_id = $1 AND t.id = a.entity_id AND t.department_id = $4))
                OR (a.entity_type = 'calendar_event' AND EXISTS (SELECT 1 FROM public.calendar_events e WHERE e.organisation_id = $1 AND e.id = a.entity_id AND e.department_id = $4))
                OR (a.entity_type = 'department' AND a.entity_id = $4)
              ))
              OR ($3 = 'contributor' AND (
                (a.entity_type = 'task' AND EXISTS (SELECT 1 FROM public.tasks t WHERE t.organisation_id = $1 AND t.id = a.entity_id AND (t.owner_user_id = $5 OR t.created_by = $5)))
                OR (a.entity_type = 'calendar_event' AND EXISTS (SELECT 1 FROM public.calendar_events e WHERE e.organisation_id = $1 AND e.id = a.entity_id AND (e.created_by = $5 OR e.linked_task_id IN (SELECT t.id FROM public.tasks t WHERE t.organisation_id = $1 AND (t.owner_user_id = $5 OR t.created_by = $5)))))
              )))
          ORDER BY a.created_at DESC
          LIMIT 15`,
        [req.params.organisationId, canManage(membership), membership.role, membership.department_id, user.id]
      );
      res.json({ activity: rows });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load organisation activity." });
  }
});

router.get("/organisations/:organisationId/tasks", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const { rows } = await client.query(
        `SELECT t.id, t.title, t.description, t.owner_label AS owner, t.owner_user_id AS "ownerUserId", t.due_date AS "dueDate",
                t.priority, t.confidence_label AS confidence, t.status,
                t.source_label AS source, t.source_quote AS "sourceQuote",
                d.name AS department, t.department_id AS "departmentId",
                t.created_at AS "createdAt", t.updated_at AS "updatedAt"
           FROM public.tasks t
           LEFT JOIN public.departments d ON d.id = t.department_id AND d.organisation_id = t.organisation_id
          WHERE t.organisation_id = $1
            AND ($2::boolean
              OR ( $3 = 'department_manager' AND (t.department_id = $4 OR t.created_by = $5) )
              OR ( $3 = 'contributor' AND (t.owner_user_id = $5 OR t.created_by = $5) ))
          ORDER BY t.created_at DESC`,
        [req.params.organisationId, canManage(membership), membership.role, membership.department_id, user.id]
      );
      res.json({ tasks: rows });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load company actions." });
  }
});

router.post("/organisations/:organisationId/tasks", requireAuth, async (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const priority = req.body?.priority || "Medium";
  const confidence = req.body?.confidence || "Low";
  const status = req.body?.status || "open";
  if (!title || title.length > 500) return res.status(400).json({ error: "A valid action title is required." });
  if (!priorities.has(priority) || !confidences.has(confidence) || !taskStatuses.has(status)) {
    return res.status(400).json({ error: "Priority, confidence or status is not supported." });
  }
  if (req.body?.dueDate && !validDate(req.body.dueDate)) return res.status(400).json({ error: "The due date must be a valid calendar date." });
  if (Object.hasOwn(req.body || {}, "ownerUserId") && req.body.ownerUserId !== null && typeof req.body.ownerUserId !== "string") return res.status(400).json({ error: "Task owner must be a valid organisation member." });
  if (Object.hasOwn(req.body || {}, "departmentId") && req.body.departmentId !== null && typeof req.body.departmentId !== "string") return res.status(400).json({ error: "Department must be a valid organisation department." });
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      let departmentId = typeof req.body.departmentId === "string" ? req.body.departmentId : null;
      let ownerUserId = typeof req.body.ownerUserId === "string" ? req.body.ownerUserId : null;
      if (membership.role === "department_manager") {
        if (!membership.department_id) return res.status(403).json({ error: "A department manager must be assigned to a department." });
        if (departmentId && departmentId !== membership.department_id) return res.status(403).json({ error: "Department managers can only create work in their assigned department." });
        departmentId = membership.department_id;
      }
      if (membership.role === "contributor") {
        if (ownerUserId && ownerUserId !== user.id) return res.status(403).json({ error: "Contributors can only assign tasks to themselves." });
        if (departmentId && departmentId !== membership.department_id) return res.status(403).json({ error: "Contributors can only create work in their assigned department." });
        if (membership.department_id && !departmentId) departmentId = membership.department_id;
        ownerUserId = user.id;
      }
      let ownerLabel = req.body.owner || "Unassigned";
      if (ownerUserId) {
        const target = await client.query(
          `SELECT u.id, COALESCE(u.display_name, u.email, 'Organisation member') AS name, m.department_id AS "departmentId"
             FROM public.organisation_memberships m
             JOIN public.app_users u ON u.id = m.user_id
            WHERE m.organisation_id = $1 AND m.user_id = $2 AND m.status = 'active'
            LIMIT 1`,
          [req.params.organisationId, ownerUserId]
        );
        if (!target.rows[0]) return res.status(400).json({ error: "The selected task owner is not an active member of this organisation." });
        if (membership.role === "department_manager" && target.rows[0].departmentId !== membership.department_id) {
          return res.status(403).json({ error: "Department managers can only assign tasks to members of their department." });
        }
        ownerLabel = target.rows[0].name;
      } else if (membership.role === "contributor") {
        ownerLabel = user.display_name || user.email || "Assigned to me";
      } else if (!canManage(membership)) {
        ownerLabel = "Unassigned";
      }
      const { rows } = await client.query(
        `INSERT INTO public.tasks
          (organisation_id, title, description, owner_user_id, owner_label, department_id, status, due_date, priority, confidence, confidence_label, source_quote, source_label, created_by)
         VALUES (
          $1, $2, $3, $4::uuid, NULLIF($5, 'Unassigned'),
          CASE WHEN $6::uuid IS NULL THEN NULL ELSE $6::uuid END,
          $7, NULLIF($8, '')::date, lower($9), $10, $11, NULLIF($12, ''), NULLIF($13, ''), $14
         )
         RETURNING id, title, description, owner_label AS owner, owner_user_id AS "ownerUserId", due_date AS "dueDate", priority, confidence_label AS confidence,
                   status, source_label AS source, source_quote AS "sourceQuote", department_id AS "departmentId"`,
        [req.params.organisationId, title, req.body.description || null, ownerUserId, ownerLabel, departmentId,
         status, req.body.dueDate || "", priority, confidence === "High" ? 0.95 : confidence === "Medium" ? 0.7 : 0.4,
         confidence, req.body.sourceQuote || "", req.body.source || "Manual", user.id]
      );
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action)
         VALUES ($1, $2, 'task', $3, 'task.created')`,
        [req.params.organisationId, user.id, rows[0].id]
      );
      res.status(201).json({ task: rows[0] });
    });
  } catch (error) {
    if (error.code === "23503" || error.code === "22P02") return res.status(400).json({ error: "The selected department does not belong to this workspace." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to create the action." });
  }
});

router.patch("/organisations/:organisationId/tasks/:taskId", requireAuth, async (req, res) => {
  const allowed = ["title", "description", "owner", "ownerUserId", "dueDate", "priority", "confidence", "status", "departmentId"];
  if (Object.keys(req.body || {}).some((key) => !allowed.includes(key)) || !Object.keys(req.body || {}).length) {
    return res.status(400).json({ error: "The update contains unsupported fields." });
  }
  if (req.body.title !== undefined && (typeof req.body.title !== "string" || !req.body.title.trim() || req.body.title.trim().length > 500)) {
    return res.status(400).json({ error: "A valid action title is required." });
  }
  if (req.body.dueDate && !validDate(req.body.dueDate)) return res.status(400).json({ error: "The due date must be a valid calendar date." });
  if (req.body.priority !== undefined && !priorities.has(req.body.priority)) return res.status(400).json({ error: "Priority is not supported." });
  if (req.body.confidence !== undefined && !confidences.has(req.body.confidence)) return res.status(400).json({ error: "Confidence is not supported." });
  if (req.body.status !== undefined && !taskStatuses.has(req.body.status)) return res.status(400).json({ error: "Status is not supported." });
  if (Object.hasOwn(req.body, "ownerUserId") && req.body.ownerUserId !== null && typeof req.body.ownerUserId !== "string") return res.status(400).json({ error: "Task owner must be a valid organisation member." });
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const isManager = membership.role === "department_manager";
      const isContributor = membership.role === "contributor";
      if (req.body.owner !== undefined && !canManage(membership)) return res.status(403).json({ error: "Only owners and executives can edit an unverified owner label. Assign a real organisation member instead." });
      if ((isManager || isContributor) && Object.hasOwn(req.body, "departmentId") && (req.body.departmentId || null) !== (membership.department_id || null)) {
        return res.status(403).json({ error: "You can only keep work within your assigned department." });
      }
      if (isContributor && Object.hasOwn(req.body, "ownerUserId") && req.body.ownerUserId && req.body.ownerUserId !== user.id) {
        return res.status(403).json({ error: "Contributors can only assign tasks to themselves." });
      }
      let ownerLabel = req.body.owner ?? null;
      if (Object.hasOwn(req.body, "ownerUserId")) {
        ownerLabel = "Unassigned";
        if (req.body.ownerUserId) {
          const target = await client.query(
            `SELECT COALESCE(u.display_name, u.email, 'Organisation member') AS name, m.department_id AS "departmentId"
               FROM public.organisation_memberships m
               JOIN public.app_users u ON u.id = m.user_id
              WHERE m.organisation_id = $1 AND m.user_id = $2 AND m.status = 'active'
              LIMIT 1`,
            [req.params.organisationId, req.body.ownerUserId]
          );
          if (!target.rows[0]) return res.status(400).json({ error: "The selected task owner is not an active member of this organisation." });
          if (isManager && target.rows[0].departmentId !== membership.department_id) return res.status(403).json({ error: "Department managers can only assign tasks within their department." });
          ownerLabel = target.rows[0].name;
        }
      }
      const { rows } = await client.query(
        `UPDATE public.tasks SET
           title = COALESCE($3, title),
           description = COALESCE($4, description),
           owner_label = CASE WHEN $13::boolean THEN NULLIF($15, 'Unassigned') ELSE COALESCE($5, owner_label) END,
           owner_user_id = CASE WHEN $13::boolean THEN $14::uuid ELSE owner_user_id END,
           due_date = CASE WHEN $6::boolean THEN NULLIF($7, '')::date ELSE due_date END,
           priority = COALESCE(lower($8), priority),
           confidence_label = COALESCE($9, confidence_label),
           confidence = CASE WHEN $9 IS NULL THEN confidence WHEN $9 = 'High' THEN 0.95 WHEN $9 = 'Medium' THEN 0.7 ELSE 0.4 END,
           status = COALESCE($10, status),
           department_id = CASE WHEN $11::boolean THEN $12::uuid ELSE department_id END,
           completed_at = CASE WHEN $10 = 'done' THEN now() WHEN $10 = 'open' THEN NULL ELSE completed_at END,
           updated_at = now()
         WHERE organisation_id = $1 AND id = $2
           AND ($16::boolean OR ($17 = 'department_manager' AND (department_id = $18 OR created_by = $19)) OR ($17 = 'contributor' AND (owner_user_id = $19 OR created_by = $19)))
         RETURNING id, title, description, owner_label AS owner, owner_user_id AS "ownerUserId", due_date AS "dueDate", priority, confidence_label AS confidence,
                   status, department_id AS "departmentId"`,
        [req.params.organisationId, req.params.taskId,
         req.body.title?.trim() ?? null, req.body.description ?? null, canManage(membership) ? (req.body.owner ?? null) : null,
         Object.hasOwn(req.body, "dueDate"), req.body.dueDate || "",
         req.body.priority ?? null, req.body.confidence ?? null, req.body.status ?? null,
         Object.hasOwn(req.body, "departmentId"), req.body.departmentId || null,
         Object.hasOwn(req.body, "ownerUserId"), req.body.ownerUserId || null, ownerLabel,
         canManage(membership), membership.role, membership.department_id, user.id]
      );
      if (!rows[0]) {
        res.status(404).json({ error: "Action not found or you do not have permission to update it." });
        return;
      }
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action, details)
         VALUES ($1, $2, 'task', $3, 'task.updated', $4::jsonb)`,
        [req.params.organisationId, user.id, rows[0].id, JSON.stringify({ fields: Object.keys(req.body) })]
      );
      res.json({ task: rows[0] });
    });
  } catch (error) {
    if (error.code === "23503" || error.code === "22P02") return res.status(400).json({ error: "The selected department does not belong to this workspace." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to update the action." });
  }
});

router.delete("/organisations/:organisationId/tasks/:taskId", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      if (!canManage(membership)) {
        res.status(403).json({ error: "Only organisation owners and executives can delete actions." });
        return;
      }
      const result = await client.query(
        "DELETE FROM public.tasks WHERE organisation_id = $1 AND id = $2 RETURNING id",
        [req.params.organisationId, req.params.taskId]
      );
      if (!result.rowCount) {
        res.status(404).json({ error: "Action not found." });
        return;
      }
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action)
         VALUES ($1, $2, 'task', $3, 'task.deleted')`,
        [req.params.organisationId, user.id, result.rows[0].id]
      );
      res.status(204).end();
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to delete the action." });
  }
});

router.get("/organisations/:organisationId/calendar-events", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const { rows } = await client.query(
        `SELECT id, title, description, event_type AS "eventType", starts_at AS "startsAt",
                ends_at AS "endsAt", timezone, all_day AS "allDay", location,
                department_id AS "departmentId", linked_task_id AS "linkedTaskId"
           FROM public.calendar_events
          WHERE organisation_id = $1
            AND ($2::boolean
              OR ($3 = 'department_manager' AND (department_id = $4 OR created_by = $5))
              OR ($3 = 'contributor' AND (created_by = $5 OR linked_task_id IN (
                SELECT id FROM public.tasks WHERE organisation_id = $1 AND (owner_user_id = $5 OR created_by = $5)
              ))))
          ORDER BY starts_at`,
        [req.params.organisationId, canManage(membership), membership.role, membership.department_id, user.id]
      );
      res.json({ events: rows });
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to load calendar events." });
  }
});

router.post("/organisations/:organisationId/calendar-events", requireAuth, async (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const startsAt = req.body?.startsAt;
  const endsAt = req.body?.endsAt || null;
  const eventType = req.body?.eventType || "other";
  if (!title || title.length > 300 || !startsAt || Number.isNaN(Date.parse(startsAt))) {
    return res.status(400).json({ error: "A valid title and start date are required." });
  }
  if (endsAt && (Number.isNaN(Date.parse(endsAt)) || Date.parse(endsAt) < Date.parse(startsAt))) {
    return res.status(400).json({ error: "The event end must be after its start." });
  }
  if (!eventTypes.has(eventType)) return res.status(400).json({ error: "Event type is not supported." });
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      let departmentId = req.body.departmentId || null;
      if (membership.role === "department_manager") {
        if (!membership.department_id) return res.status(403).json({ error: "A department manager must be assigned to a department." });
        if (departmentId && departmentId !== membership.department_id) return res.status(403).json({ error: "Department managers can only schedule events for their department." });
        departmentId = membership.department_id;
      }
      if (membership.role === "contributor") {
        if (departmentId && departmentId !== membership.department_id) return res.status(403).json({ error: "Contributors can only schedule events for their assigned department." });
        if (membership.department_id && !departmentId) departmentId = membership.department_id;
      }
      const { rows } = await client.query(
        `INSERT INTO public.calendar_events
          (organisation_id, title, description, event_type, starts_at, ends_at, timezone, all_day, location, department_id, created_by, linked_task_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, title, description, event_type AS "eventType", starts_at AS "startsAt", ends_at AS "endsAt",
                   timezone, all_day AS "allDay", location, department_id AS "departmentId", linked_task_id AS "linkedTaskId"`,
        [req.params.organisationId, title, req.body.description || null, eventType,
         startsAt, endsAt, req.body.timezone || "Africa/Johannesburg", Boolean(req.body.allDay),
         req.body.location || null, departmentId, user.id, req.body.linkedTaskId || null]
      );
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action)
         VALUES ($1, $2, 'calendar_event', $3, 'calendar_event.created')`,
        [req.params.organisationId, user.id, rows[0].id]
      );
      res.status(201).json({ event: rows[0] });
    });
  } catch (error) {
    if (error.code === "23503" || error.code === "22P02") return res.status(400).json({ error: "The selected department or linked task does not belong to this workspace." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to create the calendar event." });
  }
});

router.patch("/organisations/:organisationId/calendar-events/:eventId", requireAuth, async (req, res) => {
  const allowed = ["title","description","eventType","startsAt","endsAt","timezone","allDay","location","departmentId","linkedTaskId"];
  if (!Object.keys(req.body || {}).length || Object.keys(req.body || {}).some((key) => !allowed.includes(key))) {
    return res.status(400).json({ error: "The calendar event update contains unsupported fields." });
  }
  if (req.body.title !== undefined && (typeof req.body.title !== "string" || !req.body.title.trim() || req.body.title.trim().length > 300)) {
    return res.status(400).json({ error: "A valid event title is required." });
  }
  if (req.body.eventType !== undefined && !eventTypes.has(req.body.eventType)) return res.status(400).json({ error: "Event type is not supported." });
  if (req.body.startsAt !== undefined && (typeof req.body.startsAt !== "string" || Number.isNaN(Date.parse(req.body.startsAt)))) {
    return res.status(400).json({ error: "A valid event start date is required." });
  }
  if (req.body.endsAt && Number.isNaN(Date.parse(req.body.endsAt))) {
    return res.status(400).json({ error: "A valid event end date is required." });
  }
  if (req.body.allDay !== undefined && typeof req.body.allDay !== "boolean") return res.status(400).json({ error: "All-day must be true or false." });
  if (req.body.timezone !== undefined) {
    if (typeof req.body.timezone !== "string" || req.body.timezone.length > 80) return res.status(400).json({ error: "A valid timezone is required." });
    try { new Intl.DateTimeFormat("en", { timeZone: req.body.timezone }); }
    catch { return res.status(400).json({ error: "The selected timezone is not supported." }); }
  }
  if (req.body.description !== undefined && (typeof req.body.description !== "string" || req.body.description.length > 2000)) return res.status(400).json({ error: "Event descriptions must be under 2,000 characters." });
  if (req.body.location !== undefined && (typeof req.body.location !== "string" || req.body.location.length > 300)) return res.status(400).json({ error: "Event locations must be under 300 characters." });
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      if (["department_manager","contributor"].includes(membership.role) && Object.hasOwn(req.body, "departmentId") && (req.body.departmentId || null) !== (membership.department_id || null)) {
        return res.status(403).json({ error: "You can only keep calendar events within your assigned department." });
      }
      if (Object.hasOwn(req.body, "startsAt") || Object.hasOwn(req.body, "endsAt")) {
        const existing = await client.query(
          `SELECT starts_at AS "startsAt", ends_at AS "endsAt"
             FROM public.calendar_events
            WHERE organisation_id = $1 AND id = $2
              AND ($3::boolean OR ($4 = 'department_manager' AND department_id = $5) OR created_by = $6)`,
          [req.params.organisationId, req.params.eventId, canManage(membership), membership.role, membership.department_id, user.id]
        );
        if (!existing.rows[0]) {
          res.status(404).json({ error: "Calendar event not found or you do not have permission to edit it." });
          return;
        }
        const effectiveStart = req.body.startsAt || existing.rows[0].startsAt;
        const effectiveEnd = Object.hasOwn(req.body, "endsAt") ? req.body.endsAt : existing.rows[0].endsAt;
        if (effectiveEnd && Date.parse(effectiveEnd) < Date.parse(effectiveStart)) {
          res.status(400).json({ error: "The event end must be after its start." });
          return;
        }
      }
      const { rows } = await client.query(
        `UPDATE public.calendar_events SET
           title = COALESCE($3, title),
           description = CASE WHEN $4::boolean THEN NULLIF($5, '') ELSE description END,
           event_type = COALESCE($6, event_type),
           starts_at = COALESCE($7::timestamptz, starts_at),
           ends_at = CASE WHEN $8::boolean THEN $9::timestamptz ELSE ends_at END,
           timezone = COALESCE($10, timezone),
           all_day = COALESCE($11, all_day),
           location = CASE WHEN $12::boolean THEN NULLIF($13, '') ELSE location END,
           department_id = CASE WHEN $14::boolean THEN $15::uuid ELSE department_id END,
           linked_task_id = CASE WHEN $16::boolean THEN $17::uuid ELSE linked_task_id END,
           updated_at = now()
         WHERE organisation_id = $1 AND id = $2
           AND ($18::boolean OR ($20 = 'department_manager' AND department_id = $21) OR created_by = $19)
         RETURNING id, title, description, event_type AS "eventType", starts_at AS "startsAt", ends_at AS "endsAt",
                   timezone, all_day AS "allDay", location, department_id AS "departmentId", linked_task_id AS "linkedTaskId"`,
        [req.params.organisationId, req.params.eventId,
         req.body.title?.trim() ?? null,
         Object.hasOwn(req.body, "description"), req.body.description || "",
         req.body.eventType ?? null, req.body.startsAt ?? null,
         Object.hasOwn(req.body, "endsAt"), req.body.endsAt || null,
         req.body.timezone ?? null, req.body.allDay ?? null,
         Object.hasOwn(req.body, "location"), req.body.location || "",
         Object.hasOwn(req.body, "departmentId"), req.body.departmentId || null,
         Object.hasOwn(req.body, "linkedTaskId"), req.body.linkedTaskId || null,
         canManage(membership), user.id, membership.role, membership.department_id]
      );
      if (!rows[0]) {
        res.status(404).json({ error: "Calendar event not found or you do not have permission to edit it." });
        return;
      }
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action, details)
         VALUES ($1, $2, 'calendar_event', $3, 'calendar_event.updated', $4::jsonb)`,
        [req.params.organisationId, user.id, rows[0].id, JSON.stringify({ fields: Object.keys(req.body) })]
      );
      res.json({ event: rows[0] });
    });
  } catch (error) {
    if (error.code === "23503" || error.code === "22P02") return res.status(400).json({ error: "The selected department or linked task does not belong to this workspace." });
    if (!res.headersSent) res.status(500).json({ error: "Unable to update the calendar event." });
  }
});

router.delete("/organisations/:organisationId/calendar-events/:eventId", requireAuth, async (req, res) => {
  try {
    await withOrganisation(req, res, async (client, user, membership) => {
      const result = await client.query(
        `DELETE FROM public.calendar_events
          WHERE organisation_id = $1 AND id = $2
            AND ($3::boolean OR ($4 = 'department_manager' AND department_id = $5) OR created_by = $6)
          RETURNING id`,
        [req.params.organisationId, req.params.eventId, canManage(membership), membership.role, membership.department_id, user.id]
      );
      if (!result.rowCount) {
        res.status(404).json({ error: "Calendar event not found or you do not have permission to remove it." });
        return;
      }
      await client.query(
        `INSERT INTO public.audit_events (organisation_id, actor_user_id, entity_type, entity_id, action)
         VALUES ($1, $2, 'calendar_event', $3, 'calendar_event.deleted')`,
        [req.params.organisationId, user.id, result.rows[0].id]
      );
      res.status(204).end();
    });
  } catch {
    if (!res.headersSent) res.status(500).json({ error: "Unable to delete the calendar event." });
  }
});

export default router;
