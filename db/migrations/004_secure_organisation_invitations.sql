-- TaskPilot AI secure organisation invitations.
-- Apply only to the development branch after review and isolated verification.
-- Invitations remain separate from memberships until a verified account accepts.

CREATE TABLE public.organisation_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  role text NOT NULL CHECK (role IN ('executive', 'department_manager', 'contributor')),
  department_id uuid NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  invited_by_user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  accepted_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz NULL,
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organisation_id, department_id)
    REFERENCES public.departments(organisation_id, id) ON DELETE RESTRICT,
  CHECK ((status = 'accepted') = (accepted_at IS NOT NULL)),
  CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);

CREATE INDEX organisation_invitations_org_created_idx
  ON public.organisation_invitations(organisation_id, created_at DESC);

CREATE UNIQUE INDEX organisation_invitations_pending_email_idx
  ON public.organisation_invitations(organisation_id, lower(email))
  WHERE status = 'pending';

ALTER TABLE public.organisation_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organisation_invitations FORCE ROW LEVEL SECURITY;

CREATE POLICY organisation_invitations_select_admin
  ON public.organisation_invitations FOR SELECT TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id));

CREATE POLICY organisation_invitations_insert_admin
  ON public.organisation_invitations FOR INSERT TO taskpilot_app
  WITH CHECK (public.taskpilot_is_org_admin(organisation_id));

CREATE POLICY organisation_invitations_update_admin
  ON public.organisation_invitations FOR UPDATE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id))
  WITH CHECK (public.taskpilot_is_org_admin(organisation_id));

GRANT SELECT, INSERT, UPDATE ON public.organisation_invitations TO taskpilot_app;

-- The app role cannot read Neon Auth's private schema. This narrowly-scoped
-- SECURITY DEFINER function exposes only a boolean for the current identity.
CREATE OR REPLACE FUNCTION public.taskpilot_is_verified_auth_user(
  p_auth_subject text,
  p_email text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, neon_auth
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM neon_auth."user" AS auth_user
     WHERE auth_user.id::text = p_auth_subject
       AND auth_user."emailVerified" IS TRUE
       AND lower(auth_user.email) = lower(p_email)
  )
$function$;

REVOKE ALL ON FUNCTION public.taskpilot_is_verified_auth_user(text, text) FROM PUBLIC;

-- Acceptance is atomic: validate verified identity, consume one pending token,
-- create the real app user + active membership, and write the audit event.
CREATE OR REPLACE FUNCTION public.taskpilot_accept_organisation_invitation(
  p_token_hash text,
  p_auth_subject text,
  p_email text,
  p_display_name text
)
RETURNS TABLE (
  organisation_id uuid,
  membership_id uuid,
  member_role text,
  member_department_id uuid,
  organisation_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, neon_auth
AS $function$
DECLARE
  invitation_row public.organisation_invitations%ROWTYPE;
  app_user_id uuid;
  new_membership_id uuid;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$'
     OR p_auth_subject IS NULL OR p_email IS NULL OR length(trim(p_email)) = 0 THEN
    RAISE EXCEPTION 'Invalid invitation details' USING ERRCODE = '22023';
  END IF;

  IF p_auth_subject IS DISTINCT FROM NULLIF(current_setting('taskpilot.auth_subject', true), '') THEN
    RAISE EXCEPTION 'Invitation acceptance must match the authenticated session' USING ERRCODE = '28000';
  END IF;

  IF NOT public.taskpilot_is_verified_auth_user(p_auth_subject, p_email) THEN
    RAISE EXCEPTION 'A verified account matching the invited email is required' USING ERRCODE = '28000';
  END IF;

  SELECT invitation.*
    INTO invitation_row
    FROM public.organisation_invitations AS invitation
   WHERE invitation.token_hash = p_token_hash
     AND invitation.status = 'pending'
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation is invalid, already used, or has been revoked' USING ERRCODE = '22023';
  END IF;

  IF invitation_row.expires_at <= now() THEN
    UPDATE public.organisation_invitations
       SET status = 'expired', updated_at = now()
     WHERE id = invitation_row.id;
    RETURN;
  END IF;

  IF lower(invitation_row.email) <> lower(p_email) THEN
    RAISE EXCEPTION 'Sign in with the email address that received this invitation' USING ERRCODE = '28000';
  END IF;

  IF invitation_row.role = 'department_manager' AND invitation_row.department_id IS NULL THEN
    RAISE EXCEPTION 'A department manager invitation must include a department' USING ERRCODE = '22023';
  END IF;

  IF invitation_row.department_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.departments AS department
     WHERE department.organisation_id = invitation_row.organisation_id
       AND department.id = invitation_row.department_id
       AND department.is_active IS TRUE
  ) THEN
    RAISE EXCEPTION 'The invited department is no longer active; ask an administrator to issue a new invitation' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.app_users (auth_subject, email, display_name)
  VALUES (p_auth_subject, lower(p_email), NULLIF(trim(p_display_name), ''))
  ON CONFLICT (auth_subject) DO UPDATE
    SET email = EXCLUDED.email,
        display_name = COALESCE(EXCLUDED.display_name, app_users.display_name),
        updated_at = now()
  RETURNING id INTO app_user_id;

  IF EXISTS (
    SELECT 1 FROM public.organisation_memberships AS membership
     WHERE membership.organisation_id = invitation_row.organisation_id
       AND membership.user_id = app_user_id
  ) THEN
    RAISE EXCEPTION 'This account already has a membership in the workspace' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.organisation_memberships (
    organisation_id, user_id, department_id, role, status
  )
  VALUES (
    invitation_row.organisation_id, app_user_id, invitation_row.department_id,
    invitation_row.role, 'active'
  )
  RETURNING id INTO new_membership_id;

  UPDATE public.organisation_invitations
     SET status = 'accepted',
         accepted_by_user_id = app_user_id,
         accepted_at = now(),
         updated_at = now()
   WHERE id = invitation_row.id;

  INSERT INTO public.audit_events (
    organisation_id, actor_user_id, entity_type, entity_id, action, details
  )
  VALUES (
    invitation_row.organisation_id, app_user_id, 'membership', new_membership_id,
    'membership.invitation_accepted',
    jsonb_build_object('invitationId', invitation_row.id, 'role', invitation_row.role)
  );

  RETURN QUERY
  SELECT invitation_row.organisation_id, new_membership_id,
         invitation_row.role, invitation_row.department_id, organisation.name
    FROM public.organisations AS organisation
   WHERE organisation.id = invitation_row.organisation_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.taskpilot_accept_organisation_invitation(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.taskpilot_accept_organisation_invitation(text, text, text, text) TO taskpilot_app;

INSERT INTO public.schema_migrations (version)
VALUES ('004_secure_organisation_invitations');
