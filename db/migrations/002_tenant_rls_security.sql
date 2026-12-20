-- TaskPilot AI tenant isolation and least-privilege application access.
-- Applied to the Neon development branch on 2026-12-19.
-- The production branch was not changed.

CREATE OR REPLACE FUNCTION public.taskpilot_current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT u.id
    FROM public.app_users AS u
   WHERE u.auth_subject = NULLIF(current_setting('taskpilot.auth_subject', true), '')
   LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.taskpilot_has_org_access(p_organisation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.organisation_memberships AS m
     WHERE m.organisation_id = p_organisation_id
       AND m.user_id = public.taskpilot_current_user_id()
       AND m.status = 'active'
  )
$function$;

CREATE OR REPLACE FUNCTION public.taskpilot_is_org_admin(p_organisation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.organisation_memberships AS m
     WHERE m.organisation_id = p_organisation_id
       AND m.user_id = public.taskpilot_current_user_id()
       AND m.status = 'active'
       AND m.role IN ('owner', 'executive')
  )
$function$;

REVOKE ALL ON FUNCTION public.taskpilot_current_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taskpilot_has_org_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.taskpilot_is_org_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.taskpilot_current_user_id() TO taskpilot_app;
GRANT EXECUTE ON FUNCTION public.taskpilot_has_org_access(uuid) TO taskpilot_app;
GRANT EXECUTE ON FUNCTION public.taskpilot_is_org_admin(uuid) TO taskpilot_app;

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users FORCE ROW LEVEL SECURITY;
CREATE POLICY app_users_self ON public.app_users FOR ALL TO taskpilot_app
  USING (auth_subject = NULLIF(current_setting('taskpilot.auth_subject', true), ''))
  WITH CHECK (auth_subject = NULLIF(current_setting('taskpilot.auth_subject', true), ''));

ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organisations FORCE ROW LEVEL SECURITY;
CREATE POLICY organisations_select_member ON public.organisations FOR SELECT TO taskpilot_app
  USING (public.taskpilot_has_org_access(id));
CREATE POLICY organisations_insert_authenticated ON public.organisations FOR INSERT TO taskpilot_app
  WITH CHECK (public.taskpilot_current_user_id() IS NOT NULL);
CREATE POLICY organisations_update_admin ON public.organisations FOR UPDATE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(id))
  WITH CHECK (public.taskpilot_is_org_admin(id));
CREATE POLICY organisations_delete_admin ON public.organisations FOR DELETE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(id));

ALTER TABLE public.organisation_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organisation_memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_select_member ON public.organisation_memberships FOR SELECT TO taskpilot_app
  USING (user_id = public.taskpilot_current_user_id() OR public.taskpilot_has_org_access(organisation_id));
CREATE POLICY memberships_insert_self_or_admin ON public.organisation_memberships FOR INSERT TO taskpilot_app
  WITH CHECK (user_id = public.taskpilot_current_user_id() OR public.taskpilot_is_org_admin(organisation_id));
CREATE POLICY memberships_update_admin ON public.organisation_memberships FOR UPDATE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id))
  WITH CHECK (public.taskpilot_is_org_admin(organisation_id));
CREATE POLICY memberships_delete_admin ON public.organisation_memberships FOR DELETE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id));

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments FORCE ROW LEVEL SECURITY;
CREATE POLICY departments_select_member ON public.departments FOR SELECT TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY departments_insert_admin ON public.departments FOR INSERT TO taskpilot_app
  WITH CHECK (public.taskpilot_is_org_admin(organisation_id));
CREATE POLICY departments_update_admin ON public.departments FOR UPDATE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id))
  WITH CHECK (public.taskpilot_is_org_admin(organisation_id));
CREATE POLICY departments_delete_admin ON public.departments FOR DELETE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id));

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tasks_select_member ON public.tasks FOR SELECT TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY tasks_insert_member ON public.tasks FOR INSERT TO taskpilot_app
  WITH CHECK (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY tasks_update_member ON public.tasks FOR UPDATE TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id))
  WITH CHECK (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY tasks_delete_admin ON public.tasks FOR DELETE TO taskpilot_app
  USING (public.taskpilot_is_org_admin(organisation_id));

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events FORCE ROW LEVEL SECURITY;
CREATE POLICY calendar_select_member ON public.calendar_events FOR SELECT TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY calendar_insert_member ON public.calendar_events FOR INSERT TO taskpilot_app
  WITH CHECK (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY calendar_update_member ON public.calendar_events FOR UPDATE TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id))
  WITH CHECK (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY calendar_delete_owner_or_creator ON public.calendar_events FOR DELETE TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id)
    AND (public.taskpilot_is_org_admin(organisation_id) OR created_by = public.taskpilot_current_user_id()));

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_select_member ON public.audit_events FOR SELECT TO taskpilot_app
  USING (public.taskpilot_has_org_access(organisation_id));
CREATE POLICY audit_insert_member ON public.audit_events FOR INSERT TO taskpilot_app
  WITH CHECK (public.taskpilot_has_org_access(organisation_id));

INSERT INTO public.schema_migrations (version)
VALUES ('002_tenant_rls_security');
