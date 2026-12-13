import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {PGlite}=require(process.env.PLATFORM_PGLITE_MODULE||'@electric-sql/pglite')
const db=new PGlite()
const id=n=>'760fe4cc-2810-49c9-8836-'+String(n).padStart(12,'0')
const date='2026-12-13T10:05:00Z'
const sql=await readFile(new URL('../../supabase/sql/tenant-management/purge-disabled-tenant.sql',import.meta.url),'utf8')
const result=(await db.query("select version()")).rows[0]
console.log(result.version)
try{
 await db.exec(`
 create role authenticated; create role anon;
 create schema app_private; create schema auth;
 grant usage on schema app_private,auth to authenticated;
 create function auth.uid() returns uuid language sql stable
   as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
 create function app_private.is_platform_super() returns bool language sql
   as $$ select auth.uid()='760fe4cc-2810-49c9-8836-000000000001'::uuid $$;
 create function app_private.auth_user_tenant_id() returns uuid language sql stable as $$ select nullif(current_setting('test.tenant',true),'')::uuid $$;
 create function app_private.tenant_in_current_read_scope(uuid) returns bool language sql stable as $$ select coalesce($1=nullif(current_setting('test.scope',true),'')::uuid,true) $$;
 create function app_private.has_permission(text) returns bool language sql
   as $$ select $1='System:Tenant:Delete' and current_setting('test.permission',true)='yes' $$;
 create table public.sys_tenant(id uuid primary key, tenant_name text, builtin_type text, status text not null, update_time timestamptz not null);
 create table public.mdm_organization(id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.sys_tenant(id), organization_code text not null,
  organization_name text not null, organization_type text not null, parent_id uuid references public.mdm_organization(id) on delete restrict, is_system boolean not null,status text not null);
 create table public.sys_notification_subject(id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.sys_tenant(id) on delete cascade,
 business_type text,business_id uuid,subject_key text,subject_title text,status text,update_by text,update_time timestamptz,due_at timestamptz);
 create table public.fms_receivable_writeoff_scheme(id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.sys_tenant(id) on delete restrict,name text not null);
 create table public.sys_document_number_rule(id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.sys_tenant(id) on delete cascade,rule_key text not null);
 create table public.sys_user(id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.sys_tenant(id) on delete restrict,user_name text not null);
 create table public.sys_role(id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.sys_tenant(id) on delete restrict,role_name text not null);
 create table public.unlinked_history(id uuid primary key default gen_random_uuid(),tenant_id uuid, details text);
 create table public.cross_reference(id uuid primary key default gen_random_uuid(),other uuid references public.mdm_organization(id) on delete set null);
 create table public.tenant_alias(id uuid primary key default gen_random_uuid(),other uuid references public.sys_tenant(id) on delete cascade);
 create function seed_tenant() returns trigger language plpgsql as $$
 begin
  insert into public.mdm_organization(tenant_id,organization_code,organization_name,organization_type,is_system,status) values(new.id,'ROOT',new.tenant_name,'company',true,'1');
  insert into public.sys_document_number_rule(tenant_id,rule_key) values(new.id,'system-seed');
  insert into public.fms_receivable_writeoff_scheme(tenant_id,name) values(new.id,'按往来单位和币别相同');
  insert into public.sys_notification_subject(tenant_id,business_type,business_id,subject_key,subject_title,status,update_by)
    values(new.id,'sys_tenant',new.id,'service_end','automatic','active','system-reminder');
  return new;
 end $$;
 create trigger a_seed after insert on public.sys_tenant for each row execute function seed_tenant();
 insert into public.sys_tenant values('${id(99)}','Historical',null,'2','${date}');
 `)
 if(process.env.PLATFORM_TENANT_SCHEMA_SCALE==='1'){
  const scoped=Array.from({length:690},(_,i)=>
    'create table public.tenant_scope_fixture_'+i+
    '(id uuid primary key,tenant_id uuid'+(i<398?' references public.sys_tenant(id)':'')+');').join('\n')
  await db.exec(scoped)
 }
 await db.exec(sql)
 await db.exec(`
 create trigger protect_a before update or delete on public.mdm_organization for each row execute function public.trg_guard_system_organization();
 create trigger protect_b before update or delete on public.mdm_organization for each row execute function app_private.enforce_system_organization_rules();
 `)
 const seed=async(n,status='2',builtin=null)=>db.query(
   'insert into public.sys_tenant values($1,$2,$3,$4,$5)',[id(n),'QA tenant '+n,builtin,status,date])
 const execute=async(n,e=false,d=date)=>(await db.query('select public.system_purge_disabled_tenant($1,$2,$3) result',[id(n),d,e])).rows[0].result
 const actor=async(n,p='yes')=>db.query("select set_config('test.user',$1,false),set_config('test.permission',$2,false)",[id(n),p])
 await actor(2)
 assert.equal((await db.query('select public.system_tenant_purge_available() available')).rows[0].available,false)
 await assert.rejects(execute(4),/权限/)
 await actor(1,'no')
 await assert.rejects(execute(4),/权限/)
 await actor(1)
 assert.equal((await db.query('select public.system_tenant_purge_available() available')).rows[0].available,true)
 await seed(3,'2','platform'); assert.equal((await execute(3,true)).state,'stale')
 await seed(4,'1'); assert.equal((await execute(4,true)).state,'stale')
 await seed(5); assert.equal((await execute(5,true,'2026-12-13T10:06:00Z')).state,'stale')
 await db.query("select set_config('test.scope',$1,false)",[id(3)])
 await assert.rejects(execute(5,true),/范围外/)
 await db.exec("select set_config('test.scope','',false)")
 await db.query("select set_config('test.tenant',$1,false)",[id(5)])
 await assert.rejects(execute(5,true),/所属租户/)
 await db.exec("select set_config('test.tenant','',false)")
 assert.deepEqual((await execute(99,true)).blockers,[{code:'baseline_unverified',count:1}])
 await seed(6); await assert.rejects(db.query('delete from public.mdm_organization where tenant_id=$1',[id(6)]),/根组织/)
 await db.query('insert into public.sys_user(tenant_id,user_name) values($1,$2)',[id(6),'QA linked user'])
 assert.deepEqual((await execute(6,true)).blockers.map(({code,count})=>({code,count})),[{code:'sys_user',count:1}])
 await seed(7); await db.query('update public.sys_document_number_rule set rule_key=$2 where tenant_id=$1',[id(7),'changed rule'])
 assert.equal((await execute(7,true)).blockers[0].code,'sys_document_number_rule')
 await seed(8); await db.query('insert into public.cross_reference(other) select id from public.mdm_organization where tenant_id=$1',[id(8)])
 assert.equal((await execute(8,true)).blockers[0].code,'outside_reference')
 assert.equal((await db.query('select count(*)::int n from public.cross_reference where other is not null')).rows[0].n,1)
 await seed(9); await db.query('insert into public.tenant_alias(other) values($1)',[id(9)])
 assert.equal((await execute(9,true)).blockers[0].code,'outside_reference')
 await seed(10); await db.query('insert into public.unlinked_history(tenant_id,details) values($1,$2)',[id(10),'retained'])
 assert.equal((await execute(10,true)).blockers[0].code,'unlinked_history')
 await seed(14)
 await db.query('update public.fms_receivable_writeoff_scheme set name=$2 where tenant_id=$1',[id(14),'operator-customized'])
 assert.equal((await execute(14,true)).blockers[0].code,'fms_receivable_writeoff_scheme')
 for(const n of [11,12]){
  await seed(n)
  await db.query("update public.sys_notification_subject set status='cancelled',update_time=now() where tenant_id=$1",[id(n)])
  const started=performance.now()
  assert.deepEqual(await execute(n),{state:'ready',blockers:[]})
  const inspected=performance.now()
  await db.exec('set role authenticated')
  assert.deepEqual(await execute(n,true),{state:'deleted',root_removed:true,blockers:[]})
  await db.exec('reset role')
  if(process.env.PLATFORM_TENANT_SCHEMA_SCALE==='1') console.log('isolation timings (ms)',Math.round(inspected-started),Math.round(performance.now()-inspected))
  assert.equal((await db.query('select (select count(*) from public.sys_tenant where id=$1)+(select count(*) from public.mdm_organization where tenant_id=$1)+(select count(*) from public.sys_document_number_rule where tenant_id=$1)+(select count(*) from public.fms_receivable_writeoff_scheme where tenant_id=$1) n',[id(n)])).rows[0].n,0)
  assert.equal((await db.query('select root_removed from app_private.tenant_purge_audit where tenant_id=$1',[id(n)])).rows[0].root_removed,true)
 }
 await seed(13)
 await db.exec(`create function force_reject() returns trigger language plpgsql as $$
 begin if old.id='${id(13)}'::uuid then raise foreign_key_violation;end if;return old;end $$;
 create trigger force_reject before delete on public.sys_tenant for each row execute function force_reject();`)
 assert.equal((await execute(13,true)).state,'blocked')
 assert.equal((await db.query('select count(*)::int n from public.mdm_organization where tenant_id=$1',[id(13)])).rows[0].n,1)
 console.log('PASS: 2 deletes, root, two roles, stale, builtin, historic, modified seed, cross-scope, CASCADE, no-FK, rollback')
}finally{await db.close()}
