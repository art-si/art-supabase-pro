import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { PGlite } = require(process.env.PLATFORM_PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
const migration = await readFile(new URL('../../supabase/functions/guarded-delete-role/delete-unlinked-role.sql', import.meta.url), 'utf8')
const id = n => 'af345eef-2615-4e45-a1fc-' + String(n).padStart(12, '0')
const stamp = '2026-12-13T10:00:00+00:00'
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema app_private;
    create function auth.uid() returns uuid language sql stable
       as 'select nullif(current_setting(''test.uid'',true),'''')::uuid';
    create function app_private.has_permission(text) returns boolean language sql stable
       as 'select current_setting(''test.can_delete'',true) = ''yes'' and $1 = ''System:Role:Delete''';
    create function app_private.is_platform_super() returns boolean language sql stable
       as 'select current_setting(''test.is_super'',true) = ''yes''';
    create function app_private.current_user_tenant_id() returns uuid language sql stable
       as 'select nullif(current_setting(''test.tenant'',true),'''')::uuid';
    create table public.sys_user(auth_user_id uuid, tenant_id uuid, status text, deleted_at timestamptz, user_roles text[]);
    create table public.sys_role(id uuid primary key, tenant_id uuid not null, builtin_type text, role_code text not null, update_time timestamptz not null);
    create table public.sys_role_menu(role_id uuid not null references sys_role on delete cascade);
    create table public.test_dependency(role_id uuid not null);
    create function public.get_governed_delete_dependency_details(text, uuid[]) returns setof uuid
      language sql stable as 'select role_id from public.test_dependency where role_id = any($2)';
    insert into sys_user values ('${id(1)}','${id(2)}','1',null,'{}');
    insert into sys_role values
      ('${id(10)}','${id(2)}',null,'ready','${stamp}'),
      ('${id(11)}','${id(2)}','builtin','builtin','${stamp}'),
      ('${id(12)}','${id(3)}',null,'other','${stamp}'),
      ('${id(13)}','${id(2)}',null,'menu','${stamp}'),
      ('${id(14)}','${id(2)}',null,'member','${stamp}'),
      ('${id(15)}','${id(2)}',null,'business','${stamp}'),
      ('${id(16)}','${id(2)}',null,'ready_second','${stamp}');
  `)
  await db.exec(migration)
  const grants = await db.query(`select has_function_privilege('anon','public.delete_unlinked_system_role(uuid,timestamptz)','EXECUTE') as anon,
    has_function_privilege('authenticated','public.delete_unlinked_system_role(uuid,timestamptz)','EXECUTE') as authenticated`)
  assert.deepEqual(grants.rows,[{anon:false,authenticated:true}])
  const invoke = (i, since=stamp) => db.query('select public.delete_unlinked_system_role($1,$2) as id',[id(i),since])
  const asActor = async cb => {
    await db.exec('set role authenticated')
    try { return await cb() } finally { await db.exec('reset role') }
  }
  await asActor(()=>assert.rejects(invoke(10),/permission required/i))
  await db.exec(`set "test.uid" = '${id(1)}'; set "test.tenant" = '${id(2)}'; set "test.can_delete" = 'no'`)
  await asActor(()=>assert.rejects(invoke(10),/permission required/i))
  await db.exec('set "test.can_delete" = \'yes\'')
  await asActor(()=>assert.rejects(invoke(11),/protected/i))
  await asActor(()=>assert.rejects(invoke(12),/protected/i))
  await asActor(()=>assert.rejects(invoke(10,'2001-01-01'),/changed/i))
  // Add dependencies after installation/preflight, not present in the initial fixture.
  await db.exec(`
    insert into sys_role_menu values ('${id(13)}');
    insert into sys_user values ('${id(5)}','${id(2)}','2',null,array['member']);
    insert into test_dependency values ('${id(15)}');
  `)
  for(const i of [13,14,15]) await asActor(()=>assert.rejects(invoke(i),/dependencies changed/i))
  assert.deepEqual((await db.query('select role_id from sys_role_menu')).rows,[{role_id:id(13)}])
  await db.exec(`update sys_user set status='2' where auth_user_id='${id(1)}'`)
  await asActor(()=>assert.rejects(invoke(10),/permission required/i))
  await db.exec(`update sys_user set status='1' where auth_user_id='${id(1)}'`)
  for(const i of [10,16]) assert.deepEqual((await asActor(()=>invoke(i))).rows,[{id:id(i)}])
  assert.deepEqual((await db.query('select id from sys_role order by id')).rows,[11,12,13,14,15].map(n=>({id:id(n)})))
  console.log('PASS: actor authentication, role permission, tenant scope, protected/stale role, fresh dependencies, no cascades, two eligible deletions')
} finally { await db.close() }
