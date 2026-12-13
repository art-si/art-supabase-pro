-- Reviewed direct SQL; not applied by the repository migration runner.
-- Intentionally conservative: only unused, disabled, unlinked accounts.
begin;
create schema if not exists app_user_purge_private;
revoke all on schema app_user_purge_private from public, anon, authenticated;
grant usage on schema app_user_purge_private to service_role;

create table if not exists app_user_purge_private.account_purge_audit (
  id bigint generated always as identity primary key,
  operator_id uuid not null,
  target_id uuid not null,
  purged_at timestamptz not null default now()
);
revoke all on app_user_purge_private.account_purge_audit from public, anon, authenticated, service_role;

create or replace function app_user_purge_private.purge_unused_disabled_account(
  p_operator_auth_user_id uuid,
  p_user_id uuid,
  p_expected_auth_user_id uuid,
  p_execute boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
set lock_timeout = '3s'
set statement_timeout = '9s'
as $$
declare
  v_operator public.sys_user%rowtype;
  v_target public.sys_user%rowtype;
  v_auth auth.users%rowtype;
  v_fk record;
  v_used boolean;
  v_owner_column name;
begin
  if p_operator_auth_user_id is null or p_user_id is null or p_expected_auth_user_id is null
     or p_operator_auth_user_id = p_expected_auth_user_id then
    return jsonb_build_object('outcome', 'forbidden');
  end if;

  select u.* into v_operator
  from public.sys_user u
  where u.auth_user_id = p_operator_auth_user_id and u.deleted_at is null
  for update;
  if not found or v_operator.status::text is distinct from '1' or v_operator.system_protected is not true then
    return jsonb_build_object('outcome', 'forbidden');
  end if;
  perform 1 from public.sys_tenant t
  where t.id = v_operator.tenant_id and t.builtin_type = 'platform' for share;
  if not found then return jsonb_build_object('outcome', 'forbidden'); end if;
  perform 1 from public.sys_role r
  where r.tenant_id = v_operator.tenant_id and r.enabled is true and r.builtin_type = 'platform_super'
    and coalesce(to_jsonb(v_operator.user_roles), '[]'::jsonb) ? r.role_code
  for share;
  if not found then return jsonb_build_object('outcome', 'forbidden'); end if;

  select u.* into v_target from public.sys_user u
  where u.id = p_user_id and u.auth_user_id = p_expected_auth_user_id
  for update;
  if not found or v_target.id = v_operator.id or v_target.system_protected is not false
     or v_target.user_type::text is distinct from '1' then
    return jsonb_build_object('outcome', 'forbidden');
  end if;
  if v_target.status::text is distinct from '2' then
    return jsonb_build_object('outcome', 'must_disable');
  end if;
  select u.* into v_auth from auth.users u where u.id = v_target.auth_user_id for update;
  if not found or v_auth.banned_until is null or v_auth.banned_until <= now() then
    return jsonb_build_object('outcome', 'must_disable');
  end if;
  -- Do not erase accounts with login history or leave a previously issued token behind.
  if v_auth.last_sign_in_at is not null or exists (select 1 from auth.sessions where user_id = v_auth.id) then
    return jsonb_build_object('outcome', 'in_use', 'reason', 'login_history');
  end if;

  if v_target.hr_employee_id is not null or v_target.account_identity_type = 'employee' then
    return jsonb_build_object('outcome', 'in_use', 'reason', 'employee');
  end if;
  if coalesce(v_target.account_identity_type, '') not in ('external','service','pending_review') then
    return jsonb_build_object('outcome', 'forbidden');
  end if;
  if coalesce(to_jsonb(v_target.user_roles), '[]'::jsonb) <> '[]'::jsonb then
    return jsonb_build_object('outcome', 'in_use', 'reason', 'roles');
  end if;

  -- Storage ownership is not necessarily an FK. Treat absent/unrecognized schema as unavailable.
  if to_regclass('storage.objects') is null then
    return jsonb_build_object('outcome', 'unavailable');
  end if;
  if not exists (select 1 from pg_attribute
    where attrelid = 'storage.objects'::regclass and attname in ('owner_id', 'owner') and attnum > 0 and not attisdropped) then
    return jsonb_build_object('outcome', 'unavailable');
  end if;
  for v_owner_column in
    select attname from pg_attribute
    where attrelid = 'storage.objects'::regclass and attname in ('owner_id', 'owner') and attnum > 0 and not attisdropped
  loop
    execute format('select exists (select 1 from storage.objects where %I::text = $1)', v_owner_column)
      into v_used using v_auth.id::text;
    if v_used then return jsonb_build_object('outcome', 'in_use', 'reason', 'storage'); end if;
  end loop;

  -- Locking both targets prevents concurrent FK insertions from slipping under this check.
  -- Guard RESTRICT, SET NULL and CASCADE alike; only Supabase-owned auth internals may cascade.
  for v_fk in
    select cn.nspname child_schema, cr.relname child_name, pn.nspname parent_schema, pr.relname parent_name,
      string_agg(format('c.%I = p.%I', c.attname, p.attname), ' and ' order by k.i) predicate
    from pg_constraint f
    join pg_class cr on cr.oid = f.conrelid
    join pg_namespace cn on cn.oid = cr.relnamespace
    join pg_class pr on pr.oid = f.confrelid
    join pg_namespace pn on pn.oid = pr.relnamespace
    cross join lateral generate_subscripts(f.conkey,1) as k(i)
    join pg_attribute c on c.attrelid = f.conrelid and c.attnum = f.conkey[k.i]
    join pg_attribute p on p.attrelid = f.confrelid and p.attnum = f.confkey[k.i]
    where f.contype = 'f' and f.conparentid = 0
      and f.confrelid in ('public.sys_user'::regclass,'auth.users'::regclass)
      and not (f.confrelid = 'auth.users'::regclass and cn.nspname = 'auth')
    group by f.oid, cn.nspname, cr.relname, pn.nspname, pr.relname
    order by cn.nspname, cr.relname, f.oid
  loop
    execute format(
      'select exists(select 1 from %I.%I c join %I.%I p on %s where p.id = $1%s)',
      v_fk.child_schema, v_fk.child_name, v_fk.parent_schema, v_fk.parent_name, v_fk.predicate,
      case when v_fk.child_schema='public' and v_fk.child_name='sys_user' then ' and c.id <> $2' else '' end
    ) into v_used using (case when v_fk.parent_schema='auth' then v_auth.id else v_target.id end), v_target.id;
    if v_used then
      return jsonb_build_object('outcome', 'in_use', 'reason', case
        when v_fk.child_schema='public' and v_fk.child_name='mdm_organization' then 'organization_reference'
        else 'business_reference' end);
    end if;
  end loop;

  if p_execute is distinct from true then
    return jsonb_build_object('outcome','eligible','user_id',v_target.id);
  end if;
  delete from public.sys_user where id=v_target.id and auth_user_id=v_auth.id;
  if not found then raise exception 'purge_target_changed'; end if;
  delete from auth.users where id=v_auth.id;
  if not found then raise exception 'purge_auth_changed'; end if;
  insert into app_user_purge_private.account_purge_audit(operator_id,target_id)
  values (v_operator.id,v_target.id);
  return jsonb_build_object('outcome','purged','user_id',v_target.id);
exception
  when foreign_key_violation then
    return jsonb_build_object('outcome', 'in_use', 'reason', 'business_reference');
  when insufficient_privilege or undefined_table or undefined_column then
    return jsonb_build_object('outcome', 'unavailable');
end
$$;
revoke all on function app_user_purge_private.purge_unused_disabled_account(uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function app_user_purge_private.purge_unused_disabled_account(uuid,uuid,uuid,boolean) to service_role;

create or replace function public.purge_unused_disabled_account(
  p_operator_auth_user_id uuid,
  p_user_id uuid,
  p_expected_auth_user_id uuid,
  p_execute boolean
)
returns jsonb
language sql
security invoker
set search_path = pg_catalog
as $$
  select app_user_purge_private.purge_unused_disabled_account($1,$2,$3,$4)
$$;
revoke all on function public.purge_unused_disabled_account(uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.purge_unused_disabled_account(uuid,uuid,uuid,boolean) to service_role;
commit;