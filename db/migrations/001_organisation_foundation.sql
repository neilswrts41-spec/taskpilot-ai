
-- Historical provider-neutral schema proposal; this is NOT the live database baseline.
-- The development database was initialised with a later, aligned schema.
-- See db/schema/live-baseline.md and db/migrations/002_tenant_rls_security.sql.
-- Do not execute this historical proposal against an existing database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE organisations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
 slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Credentials remain with the selected identity provider.
CREATE TABLE app_users (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 identity_provider TEXT NOT NULL,
 identity_subject TEXT NOT NULL,
 email TEXT NOT NULL,
 display_name TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE (identity_provider, identity_subject)
);

CREATE TABLE departments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 100),
 description TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE (organisation_id, id),
 UNIQUE (organisation_id, name)
);

CREATE TABLE organisation_memberships (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 department_id UUID,
 role TEXT NOT NULL CHECK (role IN ('owner','executive','department_manager','contributor')),
 status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','suspended')),
 joined_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE (organisation_id, id),
 UNIQUE (organisation_id, user_id),
 FOREIGN KEY (organisation_id, department_id)
   REFERENCES departments(organisation_id, id) ON DELETE RESTRICT
);

CREATE TABLE tasks (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 department_id UUID,
 owner_membership_id UUID,
 created_by_membership_id UUID NOT NULL,
 title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
 description TEXT,
 source_quote TEXT,
 due_date DATE,
 priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High','Medium','Low')),
 confidence TEXT NOT NULL DEFAULT 'Low' CHECK (confidence IN ('High','Medium','Low')),
 status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','blocked','done','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE (organisation_id, id),
 FOREIGN KEY (organisation_id, department_id)
   REFERENCES departments(organisation_id, id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id, owner_membership_id)
   REFERENCES organisation_memberships(organisation_id, id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id, created_by_membership_id)
   REFERENCES organisation_memberships(organisation_id, id)
);

CREATE TABLE calendar_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 department_id UUID,
 linked_task_id UUID,
 created_by_membership_id UUID NOT NULL,
 title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
 event_type TEXT NOT NULL CHECK (event_type IN ('meeting','milestone','review','reminder','other')),
 starts_at TIMESTAMPTZ NOT NULL,
 ends_at TIMESTAMPTZ,
 all_day BOOLEAN NOT NULL DEFAULT false,
 location TEXT,
 description TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK (ends_at IS NULL OR ends_at >= starts_at),
 UNIQUE (organisation_id, id),
 FOREIGN KEY (organisation_id, department_id)
   REFERENCES departments(organisation_id, id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id, linked_task_id)
   REFERENCES tasks(organisation_id, id) ON DELETE RESTRICT,
 FOREIGN KEY (organisation_id, created_by_membership_id)
   REFERENCES organisation_memberships(organisation_id, id)
);

CREATE TABLE audit_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
 actor_membership_id UUID,
 entity_type TEXT NOT NULL CHECK (entity_type IN ('organisation','department','membership','task','calendar_event')),
 entity_id UUID NOT NULL,
 action TEXT NOT NULL,
 details JSONB NOT NULL DEFAULT '{}'::jsonb,
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY (organisation_id, actor_membership_id)
   REFERENCES organisation_memberships(organisation_id, id) ON DELETE RESTRICT
);

CREATE INDEX memberships_user_idx ON organisation_memberships(user_id, status);
CREATE INDEX departments_org_idx ON departments(organisation_id);
CREATE INDEX tasks_org_status_due_idx ON tasks(organisation_id, status, due_date);
CREATE INDEX tasks_org_department_idx ON tasks(organisation_id, department_id);
CREATE INDEX tasks_org_owner_idx ON tasks(organisation_id, owner_membership_id);
CREATE INDEX events_org_start_idx ON calendar_events(organisation_id, starts_at);
CREATE INDEX events_org_department_idx ON calendar_events(organisation_id, department_id);
CREATE INDEX audit_org_time_idx ON audit_events(organisation_id, occurred_at DESC);
