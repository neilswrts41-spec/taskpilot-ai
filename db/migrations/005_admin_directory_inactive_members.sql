-- TaskPilot AI: allow organisation administrators to manage inactive members.
-- Apply only to the development branch after review and explicit approval.
-- Owners/executives may read profiles for suspended members in their own org;
-- ordinary members remain limited to profiles of active colleagues.

BEGIN;

-- Migration 003 is already present in the live development schema, but its
-- ledger entry was missing. Reconcile that history without replaying 003.
INSERT INTO public.schema_migrations (version)
VALUES ('003_member_directory_access')
ON CONFLICT DO NOTHING;

DROP POLICY IF EXISTS app_users_select_org_members ON public.app_users;

CREATE POLICY app_users_select_org_members
ON public.app_users
FOR SELECT
TO taskpilot_app
USING (
  EXISTS (
    SELECT 1
    FROM public.organisation_memberships AS member
    WHERE member.user_id = app_users.id
      AND (
        (
          member.status = 'active'
          AND public.taskpilot_has_org_access(member.organisation_id)
        )
        OR public.taskpilot_is_org_admin(member.organisation_id)
      )
  )
);

COMMENT ON POLICY app_users_select_org_members ON public.app_users
IS 'Allows active members to read active colleagues in their organisations; owners and executives may also read suspended member profiles in their own organisations for administration. API endpoints further scope by role and department.';

INSERT INTO public.schema_migrations (version)
VALUES ('005_admin_directory_inactive_members')
ON CONFLICT DO NOTHING;

COMMIT;