import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { PGlite } = require(process.env.PLATFORM_PGLITE_MODULE || '@electric-sql/pglite')

// An isolated in-process database only. This runner never connects to a project.
const db = new PGlite()
const id = n => '0388215b-2034-4183-a148-' + String(n).padStart(12,'0')
const execute = sql => db.exec(sql)
const purge = async (target, auth, caller = id(1), execute = true) => {
  const result = await db.query('select public.purge_unused_disabled_account($1,$2,$3,$4) as result',[caller,target,auth,execute])
  return result.rows[0].result
}
try {
  await execute(
    'create role anon; create role authenticated; create role service_role; '+
    'create schema auth; create schema storage; '+
    'create table auth.users(id uuid primary key,banned_until timestamptz,last_sign_in_at timestamptz); '+
    'create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade); '+
    'create table auth.refresh_tokens(id serial primary key,user_id varchar(255),session_id uuid references auth.sessions(id) on delete cascade); '+
    'create table auth.audit_log_entries(user_id uuid); '+
    'create table public.sys_tenant(id uuid primary key,builtin_type text); '+
    'create table public.sys_role(tenant_id uuid,role_code varchar(80),enabled bool,builtin_type text); '+
    'create table public.sys_user(id uuid primary key, auth_user_id uuid not null unique references auth.users(id) on delete cascade,'+
      'tenant_id uuid,user_type int, status int,system_protected bool,hr_employee_id uuid,user_roles text[],deleted_at timestamptz, account_identity_type text not null default \'external\'); '+
    'create table public.business_assignment(id serial primary key, assignee uuid references public.sys_user(id) on delete cascade); '+
    'alter table public.sys_user add unique(tenant_id,id); '+
    'create table public.business_finance(tenant_id uuid, reviewed_by uuid, foreign key (tenant_id,reviewed_by) references public.sys_user(tenant_id,id) on delete cascade); '+
    'create table public.auth_history(assignee uuid references auth.users(id) on delete set null); '+
    'create table storage.objects(owner_id text); '+
    "insert into public.sys_tenant values ('"+id(99)+"','platform'); "+
    "insert into public.sys_role values ('"+id(99)+"','root',true,'platform_super');"
  )
  for (let i=1;i<=12;i++) {
    await db.query('insert into auth.users values ($1,now()+interval \'1 day\',null)',[id(i)])
    await db.query('insert into public.sys_user(id,auth_user_id,tenant_id,user_type,status,system_protected,hr_employee_id,user_roles,deleted_at) values ($1,$2,$3,1,$4,$5,null,$6,null)',[
      id(20+i),id(i),id(99),i===1||i===4?1:2,i===1||i===5,i===1?['root']:i===8?['member']:[],
    ])
  }
  await db.query('insert into public.business_assignment(assignee) values ($1)',[id(26)])
  await db.query('insert into public.auth_history values ($1)',[id(7)])
  await db.query('insert into public.business_finance values ($1,$2)',[id(99),id(32)])
  await db.query('insert into storage.objects values ($1)',[id(9)])
  for (const i of [2,4,8,10]) {
    await db.query('update auth.users set last_sign_in_at=now() where id=$1',[id(i)])
    await db.query('insert into auth.sessions values($1,$2)',[id(200+i),id(i)])
    await db.query('insert into auth.refresh_tokens(user_id,session_id) values($1,$2),($1,null)',[id(i),id(200+i)])
  }
  await db.query('insert into auth.audit_log_entries values ($1)',[id(2)])
  await db.query('update public.sys_user set hr_employee_id=$1 where id=$2',[id(95),id(31)])
  await execute(await readFile(new URL('../../supabase/functions/sync-user/purge-disabled.sql',import.meta.url),'utf8'))
  await execute('set role anon')
  await assert.rejects(purge(id(22),id(2)), /permission denied/)
  await execute('set role authenticated')
  await assert.rejects(purge(id(22),id(2)), /permission denied/)
  await execute('set role service_role')
  assert.equal((await purge(id(22),id(2),id(3))).outcome,'forbidden')
  assert.equal((await purge(id(21),id(1))).outcome,'forbidden')
  assert.equal((await purge(id(22),id(3))).outcome,'forbidden')
  assert.equal((await purge(id(24),id(4))).outcome,'must_disable')
  assert.equal((await purge(id(25),id(5))).outcome,'forbidden')
  for (const [i,reason] of [[6,'business_reference'],[7,'business_reference'],[8,'roles'],[9,'storage'],[11,'employee'],[12,'business_reference']]) {
    assert.deepEqual(await purge(id(20+i),id(i)),{outcome:'in_use',reason},'guard for synthetic account '+i)
  }
  assert.deepEqual(await purge(id(22),id(2),id(1),false),{outcome:'eligible',user_id:id(22)})
  assert.deepEqual(await purge(id(30),id(10),id(1),false),{outcome:'eligible',user_id:id(30)})
  for (const i of [2,3]) assert.deepEqual(await purge(id(20+i),id(i)),{outcome:'purged',user_id:id(20+i)})
  await execute('reset role')
  assert.equal((await db.query('select count(*)::int as n from public.sys_user')).rows[0].n,10)
  assert.equal((await db.query('select count(*)::int as n from auth.users')).rows[0].n,10)
  assert.equal((await db.query('select count(*)::int as n from auth.sessions where user_id=$1',[id(2)])).rows[0].n,0)
  assert.equal((await db.query('select count(*)::int as n from auth.refresh_tokens where user_id=$1',[id(2)])).rows[0].n,0)
  assert.equal((await db.query('select count(*)::int as n from auth.refresh_tokens where user_id=$1',[id(8)])).rows[0].n,2)
  assert.equal((await db.query('select count(*)::int as n from auth.audit_log_entries where user_id=$1',[id(2)])).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from public.business_assignment')).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from public.auth_history where assignee is not null')).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from app_user_purge_private.account_purge_audit')).rows[0].n,2)

  // A failure during the auth delete (after the profile delete) must roll the latter back.
  await db.query("update public.sys_user set status=2 where id=$1",[id(24)])
  await execute("create function auth.block_delete() returns trigger language plpgsql as $$begin raise foreign_key_violation; end$$;"+
    "create trigger block_auth_delete before delete on auth.users for each row execute function auth.block_delete()")
  await execute('set role service_role')
  assert.equal((await purge(id(24),id(4))).outcome,'in_use')
  await execute('reset role')
  assert.equal((await db.query('select count(*)::int as n from public.sys_user where id=$1',[id(24)])).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from auth.users where id=$1',[id(4)])).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from auth.sessions where user_id=$1',[id(4)])).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from auth.refresh_tokens where user_id=$1',[id(4)])).rows[0].n,2)
  // Production synchronizes hard deletions in both directions. Verify the Auth
  // row already absent via the profile trigger is success, without weakening rollback.
  await execute(`
    drop trigger block_auth_delete on auth.users;
    create function public.fixture_app_to_auth() returns trigger language plpgsql as $fn$
    begin
      if old.auth_user_id is not null and exists (select 1 from auth.users where id=old.auth_user_id) then
        delete from auth.users where id=old.auth_user_id;
      end if;
      return old;
    end $fn$;
    create trigger sys_user_after_delete_sync_auth_user after delete on public.sys_user
      for each row execute function public.fixture_app_to_auth();
    create function public.fixture_auth_to_app() returns trigger language plpgsql as $fn$
    begin
      delete from public.sys_user where auth_user_id=old.id;
      return old;
    end $fn$;
    create trigger auth_users_after_delete_sync_app_users after delete on auth.users
      for each row execute function public.fixture_auth_to_app();
  `)
  await execute('set role service_role')
  assert.deepEqual(await purge(id(30),id(10)),{outcome:'purged',user_id:id(30)})
  await execute('reset role')
  for (const [table,column] of [['public.sys_user','auth_user_id'],['auth.users','id'],['auth.sessions','user_id'],['auth.refresh_tokens','user_id']]) {
    assert.equal((await db.query('select count(*)::int as n from '+table+' where '+column+'=$1',[id(10)])).rows[0].n,0)
  }
  assert.equal((await db.query('select count(*)::int as n from app_user_purge_private.account_purge_audit where target_id=$1',[id(30)])).rows[0].n,1)

  // A trigger that silently skips Auth deletion must still roll back all writes.
  await execute(`
    create function auth.skip_delete() returns trigger language plpgsql as $fn$
    begin return null; end $fn$;
    create trigger skip_delete before delete on auth.users for each row execute function auth.skip_delete();
  `)
  await execute('set role service_role')
  await assert.rejects(purge(id(24),id(4)),/purge_identity_remaining/)
  await execute('reset role')
  assert.equal((await db.query('select count(*)::int as n from public.sys_user where id=$1',[id(24)])).rows[0].n,1)
  assert.equal((await db.query('select count(*)::int as n from auth.refresh_tokens where user_id=$1',[id(4)])).rows[0].n,2)
  console.log('PASS account/session cleanup with and without synchronization triggers; retained business/audit history; rejection and rollback')

} finally {
  await db.close()
}