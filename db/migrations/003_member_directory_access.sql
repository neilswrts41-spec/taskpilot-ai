-- TaskPilot AI migration 003
-- Allow an authenticated member to read directory details only for users
-- who share an active organisation with the current user.
-- The API applies narrower role/department filters on top of this policy.
CREATE POLICY app_users_select_org_members
ON public.app_users
FOR SELECT
TO taskpilot_app
USING (
  EXISTS (
    SELECT 1
    FROM public.organisation_memberships AS member
    WHERE member.user_id = app_users.id
      AND member.status = 'active'
      AND public.taskpilot_has_org_access(member.organisation_id)
  )
);

COMMENT ON POLICY app_users_select_org_members ON public.app_users
IS 'Allows app users to read directory details for active members of their own organisations only; API endpoints further scope by role and department.';
