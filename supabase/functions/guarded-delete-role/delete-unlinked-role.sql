-- Deploy explicitly after review. Installing this function never deletes a record.
begin;
create schema if not exists app_role_delete_private;
revoke all on schema app_role_delete_private from public, anon, authenticated;
grant usage on schema app_role_delete_private to authenticated;

create or replace function app_role_delete_private.delete_unlinked_system_role(
  p_role_id uuid, p_expected_update_time timestamptz
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog
set lock_timeout = '300ms'
set statement_timeout = '6s'
as $$
declare
  v_actor uuid := auth.uid();
  v_scope uuid;
  v_super boolean;
  v_target public.sys_role%rowtype;
  v_deleted uuid;
begin
  if v_actor is null or p_role_id is null or p_expected_update_time is null
     or app_private.has_permission('System:Role:Delete') is not true then
    raise sqlstate '42501' using message = 'Role delete permission required';
  end if;
  -- An authorized actor can take these short-lived locks only when both tables are idle.
  -- They exclude changes to membership arrays and role-menu rows until DELETE completes.
  -- NOWAIT fails closed instead of queueing on active writers.
  lock table public.sys_user, public.sys_role_menu in share row exclusive mode nowait;

  select u.tenant_id into strict v_scope from public.sys_user u
  where u.auth_user_id = v_actor and u.status = '1' and u.deleted_at is null;
  v_super := app_private.is_platform_super();
  if v_scope is null or v_scope is distinct from app_private.current_user_tenant_id()
     or app_private.has_permission('System:Role:Delete') is not true then
    raise sqlstate '42501' using message = 'Role delete permission required';
  end if;

  select r.* into v_target from public.sys_role r
   where r.id = p_role_id and (v_super is true or r.tenant_id = v_scope)
   for update nowait;
  if not found or v_target.builtin_type is not null
     or v_target.update_time is distinct from p_expected_update_time then
    raise sqlstate 'P0001' using message = 'Role changed or is protected';
  end if;

  if exists (select 1 from public.sys_role_menu m where m.role_id = v_target.id)
     or exists (select 1 from public.sys_user u where u.tenant_id = v_target.tenant_id
       and v_target.role_code = any(u.user_roles))
     or exists (select 1 from public.get_governed_delete_dependency_details('role', array[v_target.id])) then
    raise sqlstate 'P0001' using message = 'Role dependencies changed; inspect again';
  end if;

  delete from public.sys_role r where r.id = v_target.id
    and r.tenant_id = v_target.tenant_id and r.builtin_type is null
    and r.update_time = p_expected_update_time returning id into v_deleted;
  if v_deleted is distinct from v_target.id then
    raise sqlstate 'P0001' using message = 'Role changed or is protected';
  end if;
  return v_deleted;
exception
  when no_data_found or too_many_rows then
    raise sqlstate '42501' using message = 'Role delete permission required';
end;
$$;
revoke all on function app_role_delete_private.delete_unlinked_system_role(uuid,timestamptz) from public, anon, authenticated;
grant execute on function app_role_delete_private.delete_unlinked_system_role(uuid,timestamptz) to authenticated;

create or replace function public.delete_unlinked_system_role(
  p_role_id uuid, p_expected_update_time timestamptz
) returns uuid
language sql
security invoker
set search_path = pg_catalog
as $$
  select app_role_delete_private.delete_unlinked_system_role($1,$2)
$$;
revoke all on function public.delete_unlinked_system_role(uuid,timestamptz) from public, anon, authenticated;
grant execute on function public.delete_unlinked_system_role(uuid,timestamptz) to authenticated;
commit;
