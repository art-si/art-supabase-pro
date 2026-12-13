-- Reviewed direct SQL artifact. Do not run against a live project just to test it.
-- No backfill: a historical initialization snapshot must not be fabricated from today's data.
begin;
set local lock_timeout='3s';
create table if not exists app_private.tenant_purge_seed_baseline(
  tenant_id uuid primary key,
  snapshot jsonb not null
);
create table if not exists app_private.tenant_purge_root_gate(
  transaction_id xid8 primary key,
  tenant_id uuid not null,
  organization_id uuid not null
);
create table if not exists app_private.tenant_purge_audit(
  tenant_id uuid primary key,
  actor_id uuid not null,
  removed_at timestamptz not null default now(),
  root_removed boolean not null
);
revoke all on app_private.tenant_purge_seed_baseline,app_private.tenant_purge_root_gate,app_private.tenant_purge_audit from public,anon,authenticated;

-- These are configuration tables inserted by sys_tenant AFTER INSERT triggers.
-- No history, files, auth, counters, deliveries, accounts, roles, orders or other business rows.
-- Order puts normal children before parents; unresolved SQL constraints still roll back everything.
create or replace function app_private.tenant_purge_seed_tables()
returns text[] language sql immutable set search_path='' as $$
  select array['sys_role_field_permission','sys_permission_field','sys_permission_resource',
    'sys_dictionary','sys_dict_type','sys_notification_rule','sys_notification_channel_config',
    'sys_notification_subject','sys_document_number_rule','mdm_document_type','mdm_payment_purpose',
    'mdm_payment_term','mdm_settlement_method','fms_payable_writeoff_scheme','fms_receivable_writeoff_scheme',
    'tms_expense_item','mdm_organization']::text[];
$$;

-- Only service-lifecycle columns on the single synthetic tenant-expiry subject can vary.
create or replace function app_private.tenant_purge_seed_fingerprint(p_table text,p_row jsonb,p_tenant uuid)
returns text language sql immutable set search_path='' as $$
  select pg_catalog.sha256(pg_catalog.convert_to((
    case when p_table='sys_notification_subject' and p_row->>'business_type'='sys_tenant'
      and p_row->>'business_id'=p_tenant::text and p_row->>'subject_key'='service_end'
      and p_row->>'update_by'='system-reminder'
    then p_row-array['due_at','subject_title','status','update_time'] else p_row end
  )::text,'UTF8'))::text
$$;

create or replace function app_private.capture_new_tenant_purge_seed()
returns trigger language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare t text; data jsonb; snapshot jsonb:='{}'::jsonb;
begin
  if new.builtin_type is not null then return new; end if;
  foreach t in array app_private.tenant_purge_seed_tables() loop
    if pg_catalog.to_regclass('public.'||t) is null then continue; end if;
    execute pg_catalog.format('select coalesce(jsonb_object_agg(id::text,app_private.tenant_purge_seed_fingerprint($2,to_jsonb(s),$1)),''{}''::jsonb) from public.%I s where s.tenant_id=$1',t) into data using new.id,t;
    snapshot:=snapshot||jsonb_build_object(t,data);
  end loop;
  insert into app_private.tenant_purge_seed_baseline(tenant_id,snapshot) values(new.id,snapshot);
  return new;
end
$$;
drop trigger if exists zzzz_capture_new_tenant_purge_seed on public.sys_tenant;
create trigger zzzz_capture_new_tenant_purge_seed after insert on public.sys_tenant
for each row execute function app_private.capture_new_tenant_purge_seed();

create or replace function app_private.tenant_purge_can_remove_root(p_tenant uuid,p_organization uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app_private.tenant_purge_root_gate
   where transaction_id=pg_catalog.pg_current_xact_id_if_assigned()
   and tenant_id=p_tenant and organization_id=p_organization)
$$;

-- Preserve both live trigger guards for all ordinary organization edits/deletions.
create or replace function public.trg_guard_system_organization()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.is_system and not app_private.tenant_purge_can_remove_root(old.tenant_id,old.id) then
      raise exception '租户根组织不允许删除';
    end if;
    return old;
  end if;
  if tg_op='UPDATE' and old.is_system and (
    new.tenant_id is distinct from old.tenant_id or new.parent_id is distinct from old.parent_id
    or new.organization_code is distinct from old.organization_code
    or new.organization_type is distinct from old.organization_type
    or new.status is distinct from old.status or not new.is_system
  ) then raise exception '租户根组织的编码、类型、层级和状态受系统保护'; end if;
  return new;
end
$$;
create or replace function app_private.enforce_system_organization_rules()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.is_system is true and not app_private.tenant_purge_can_remove_root(old.tenant_id,old.id) then
      raise exception '系统预置根组织“%”不可删除',old.organization_name;
    end if;
    return old;
  end if;
  if old.is_system is true then
    if new.is_system is not true or new.tenant_id is distinct from old.tenant_id
      or new.parent_id is distinct from old.parent_id
      or new.organization_code is distinct from old.organization_code
      or new.organization_type is distinct from old.organization_type or new.status is distinct from '1'
    then raise exception '系统预置根组织的身份、租户、父级、编码、类型和启用状态不可修改'; end if;
  elsif new.is_system is true then raise exception '不能将普通组织改为系统预置根组织'; end if;
  return new;
end
$$;

create or replace function app_private.system_purge_disabled_tenant(
  p_tenant_id uuid,p_expected_update_time timestamptz,p_execute boolean default false
) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  v_actor uuid:=auth.uid(); v_tenant public.sys_tenant%rowtype; v_baseline jsonb; v_blockers jsonb:='[]';
  v_roots uuid[]; v_row record; v_fk record; v_count bigint; v_join text; t text;
  v_snap jsonb; v_rows bigint; v_first uuid; v_name text;
begin
  if v_actor is null or app_private.is_platform_super() is not true or app_private.has_permission('System:Tenant:Delete') is not true then
    raise exception '没有永久删除租户的权限' using errcode='42501';
  end if;
  if p_tenant_id is null or p_expected_update_time is null or p_execute is null then
    raise exception '缺少操作参数' using errcode='22023';
  end if;
  if app_private.tenant_in_current_read_scope(p_tenant_id) is not true or p_tenant_id=app_private.auth_user_tenant_id() then
    raise exception '不能永久删除当前账号所属租户或范围外租户' using errcode='42501';
  end if;
  if p_execute then
    select * into v_tenant from public.sys_tenant where id=p_tenant_id for update nowait;
  else
    select * into v_tenant from public.sys_tenant where id=p_tenant_id;
  end if;
  if not found or v_tenant.builtin_type is not null or v_tenant.status is distinct from '2'
     or v_tenant.update_time is distinct from p_expected_update_time then
    return jsonb_build_object('state','stale','blockers','[]'::jsonb);
  end if;
  select snapshot into v_baseline from app_private.tenant_purge_seed_baseline where tenant_id=p_tenant_id;
  if not found then
    return jsonb_build_object('state','blocked','blockers',jsonb_build_array(jsonb_build_object('code','baseline_unverified','count',1)));
  end if;

  -- Any row outside the exact initialization baseline is a blocker. Lock tables that
  -- have no tenant FK against concurrent orphan inserts only during actual deletion.
  for v_row in
    select c.oid::regclass as relation,c.relname,a.attnum
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid=c.oid
    where n.nspname in ('public','app_private') and c.relkind in ('r','p') and not c.relispartition
      and a.attname='tenant_id' and a.atttypid='uuid'::regtype and not a.attisdropped
      and not (n.nspname='app_private' and c.relname in ('tenant_purge_seed_baseline','tenant_purge_root_gate','tenant_purge_audit'))
    order by n.nspname,c.relname
  loop
    if p_execute and not exists(
      select 1 from pg_catalog.pg_constraint k where k.contype='f' and k.convalidated
      and k.conrelid=v_row.relation and k.confrelid='public.sys_tenant'::regclass
      and k.conkey=array[v_row.attnum]::smallint[]
    ) then execute pg_catalog.format('lock table %s in share row exclusive mode nowait',v_row.relation); end if;
    v_snap:=v_baseline->v_row.relname;
    if v_snap is null or v_row.relation<>pg_catalog.to_regclass('public.'||v_row.relname) then
      if v_row.relname in ('sys_user','sys_role','mdm_organization') then
        execute pg_catalog.format('select count(*),min(id::text)::uuid from %s where tenant_id=$1',v_row.relation)
          into v_count,v_first using p_tenant_id;
      else
        execute pg_catalog.format('select count(*) from %s where tenant_id=$1',v_row.relation) into v_count using p_tenant_id;
        v_first:=null;
      end if;
    else
      execute pg_catalog.format('select count(*),min(id::text)::uuid from %s s where tenant_id=$1 and
          ($2->>s.id::text) is distinct from app_private.tenant_purge_seed_fingerprint($3,to_jsonb(s),$1)',v_row.relation)
        into v_count,v_first using p_tenant_id,v_snap,v_row.relname;
    end if;
    if v_count>0 then
      if v_row.relname='sys_user' then select user_name into v_name from public.sys_user where id=v_first and tenant_id=p_tenant_id;
      elsif v_row.relname='sys_role' then select role_name into v_name from public.sys_role where id=v_first and tenant_id=p_tenant_id;
      elsif v_row.relname='mdm_organization' then select organization_name into v_name from public.mdm_organization where id=v_first and tenant_id=p_tenant_id;
      else v_first:=null; v_name:=null; end if;
      v_blockers:=v_blockers||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('code',v_row.relname,'count',v_count,'record_id',v_first,'record_no',v_name)));
    end if;
  end loop;
  if v_blockers<>'[]'::jsonb then return jsonb_build_object('state','blocked','blockers',v_blockers); end if;

  select array_agg(id) into v_roots from public.mdm_organization
    where tenant_id=p_tenant_id and is_system and parent_id is null and organization_code='ROOT';
  if coalesce(cardinality(v_roots),0)<>1 then
    return jsonb_build_object('state','blocked','blockers',jsonb_build_array(jsonb_build_object('code','root_unverified','count',1)));
  end if;

  -- Lock all verified candidate rows before checking references. New FK refs will then
  -- fail or wait; updates cannot swap a baseline document while deletion is in flight.
  if p_execute then
    foreach t in array app_private.tenant_purge_seed_tables() loop
      if v_baseline ? t then
        execute pg_catalog.format('select 1 from public.%I where tenant_id=$1 for update nowait',t) using p_tenant_id;
      end if;
    end loop;
  end if;

  -- Scan every direct FK that points to the tenant or a seed row. Compare compound
  -- keys on their real columns, not names, to block CASCADE / SET NULL outside baseline.
  for v_fk in
    select k.oid,k.conname,k.conrelid::regclass as src,k.confrelid::regclass as dst,
      s.relname as source_name, d.relname as dest_name, ns.nspname as src_schema
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class s on s.oid=k.conrelid join pg_catalog.pg_namespace ns on ns.oid=s.relnamespace
    join pg_catalog.pg_class d on d.oid=k.confrelid
    where k.contype='f' and k.conparentid=0 and (k.confrelid='public.sys_tenant'::regclass
      or k.confrelid in (select pg_catalog.to_regclass('public.'||name) from jsonb_object_keys(v_baseline) as x(name)))
  loop
    -- Direct tenant-id references were already checked by the complete scoped scan.
    if v_fk.dst='public.sys_tenant'::regclass and exists(
      select 1 from pg_catalog.pg_constraint k join pg_catalog.pg_attribute a on a.attrelid=k.conrelid
       and k.conkey=array[a.attnum]::smallint[] where k.oid=v_fk.oid and a.attname='tenant_id' and a.atttypid='uuid'::regtype
    ) and v_fk.src_schema in ('public','app_private') then continue; end if;
    select string_agg(pg_catalog.format('s.%I=d.%I',s.attname,d.attname),' and ' order by x.ord) into v_join
    from pg_catalog.pg_constraint k cross join lateral unnest(k.conkey,k.confkey) with ordinality x(src,dst,ord)
      join pg_catalog.pg_attribute s on s.attrelid=k.conrelid and s.attnum=x.src
      join pg_catalog.pg_attribute d on d.attrelid=k.confrelid and d.attnum=x.dst where k.oid=v_fk.oid;
    v_snap:=case when v_fk.src_schema='public' then v_baseline->v_fk.source_name else null end;
    execute pg_catalog.format('select count(*) from %s s join %s d on %s where %s=$1%s',v_fk.src,v_fk.dst,v_join,
      case when v_fk.dst='public.sys_tenant'::regclass then 'd.id' else 'd.tenant_id' end,
      case when v_snap is null then '' else ' and (s.tenant_id is distinct from $1 or ($2->>s.id::text) is distinct from app_private.tenant_purge_seed_fingerprint($3,to_jsonb(s),$1))' end)
      into v_count using p_tenant_id,v_snap,v_fk.source_name;
    if v_count>0 then
      v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object('code','outside_reference','count',v_count));
      exit;
    end if;
  end loop;
  if v_blockers<>'[]'::jsonb then return jsonb_build_object('state','blocked','blockers',v_blockers); end if;
  if not p_execute then return jsonb_build_object('state','ready','blockers','[]'::jsonb); end if;

  -- Scoped gate exists only in this transaction, for this single root and tenant.
  insert into app_private.tenant_purge_root_gate(transaction_id,tenant_id,organization_id)
    values(pg_catalog.pg_current_xact_id(),p_tenant_id,v_roots[1]);
  foreach t in array app_private.tenant_purge_seed_tables() loop
    if not (v_baseline ? t) then continue; end if;
    execute pg_catalog.format('delete from public.%I s where tenant_id=$1 and
      ($2->>s.id::text)=app_private.tenant_purge_seed_fingerprint($3,to_jsonb(s),$1)',t)
      using p_tenant_id,v_baseline->t,t;
    execute pg_catalog.format('select count(*) from public.%I where tenant_id=$1',t) into v_rows using p_tenant_id;
    if v_rows<>0 then raise foreign_key_violation using message='租户初始化记录已变化'; end if;
  end loop;
  delete from app_private.tenant_purge_root_gate where transaction_id=pg_catalog.pg_current_xact_id();
  delete from public.sys_tenant where id=p_tenant_id and status='2' and builtin_type is null and update_time=p_expected_update_time;
  if not found or exists(select 1 from public.mdm_organization where tenant_id=p_tenant_id) then
    raise foreign_key_violation using message='未能确认租户和根组织均已删除';
  end if;
  delete from app_private.tenant_purge_seed_baseline where tenant_id=p_tenant_id;
  insert into app_private.tenant_purge_audit(tenant_id,actor_id,root_removed) values(p_tenant_id,v_actor,true);
  return jsonb_build_object('state','deleted','blockers','[]'::jsonb,'root_removed',true);
exception when lock_not_available then
  return jsonb_build_object('state','blocked','blockers',jsonb_build_array(jsonb_build_object('code','busy','count',1)));
when foreign_key_violation then
  return jsonb_build_object('state','blocked','blockers',jsonb_build_array(jsonb_build_object('code','outside_reference','count',1)));
end
$$;

create or replace function public.system_tenant_purge_available()
returns boolean language sql stable security invoker set search_path='' as $$
  select (auth.uid() is not null and app_private.is_platform_super() is true
    and app_private.has_permission('System:Tenant:Delete') is true)
$$;
revoke all on function public.system_tenant_purge_available() from public,anon;
grant execute on function public.system_tenant_purge_available() to authenticated;

create or replace function public.system_purge_disabled_tenant(
  p_tenant_id uuid,p_expected_update_time timestamptz,p_execute boolean default false
) returns jsonb language sql security invoker set search_path='' as $$
  select app_private.system_purge_disabled_tenant(p_tenant_id,p_expected_update_time,p_execute)
$$;
revoke all on function app_private.capture_new_tenant_purge_seed(), app_private.tenant_purge_seed_tables(),
  app_private.tenant_purge_seed_fingerprint(text,jsonb,uuid), app_private.tenant_purge_can_remove_root(uuid,uuid),
  app_private.system_purge_disabled_tenant(uuid,timestamptz,boolean),
  public.system_purge_disabled_tenant(uuid,timestamptz,boolean) from public,anon;
grant execute on function app_private.tenant_purge_can_remove_root(uuid,uuid),
  app_private.system_purge_disabled_tenant(uuid,timestamptz,boolean),
  public.system_purge_disabled_tenant(uuid,timestamptz,boolean) to authenticated;
commit;
