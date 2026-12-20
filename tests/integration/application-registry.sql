-- Run as database owner. No fixture can survive this transaction.
begin;
set local jit=off;
set local statement_timeout='25s';
do $test$
declare
  admin uuid;
  member uuid;
  own uuid;
  other uuid;
  role_id_fixture uuid;
  parent uuid;
  leaf uuid;
  action_id uuid;
  key text := 'qa-'||gen_random_uuid()::text;
  result jsonb;
  entry jsonb;
  original jsonb;
  settings jsonb;
  modes text;
  ok boolean;
begin
  select auth_user_id,tenant_id into strict admin,other from public.sys_user
    where status='1' and system_protected and user_roles @> array['R_SUPER'] order by id limit 1;
  select u.auth_user_id,u.tenant_id,r.id into strict member,own,role_id_fixture
    from public.sys_user u join public.sys_role r on r.tenant_id=u.tenant_id and r.role_code=any(u.user_roles) and r.enabled
    where u.tenant_id<>other and u.status='1' and u.deleted_at is null and u.auth_user_id is not null
      and not u.system_protected and r.builtin_type is distinct from 'platform_super' order by u.id limit 1;
  if has_function_privilege('anon','public.manage_application(text,jsonb)','execute')
    or has_table_privilege('authenticated','public.sys_application_endpoint','update') then
    raise exception 'direct registry access'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  set local role authenticated;
  settings:=jsonb_build_object('code',key,'name','目录验收','shortName','QA','icon','ri:apps-line','sort',301,
    'category','business','appType','hosted','accessMode','menu');
  result:=public.manage_application('create',settings);
  if exists(select from jsonb_array_elements(public.get_accessible_applications('web','production')) a where a->>'code'=key) then raise exception 'draft visible'; end if;
  ok:=false;
  begin perform public.manage_application('edit',settings||'{"revision":"2001-01-01"}'::jsonb);
  exception when raise_exception then ok:=sqlerrm like '%刷新%';end;
  if not ok then raise exception 'stale edit accepted'; end if;
  insert into public.sys_menu(name,path,component,meta,parent_id,type,app_code)
    values(key,'/stable-'||key,'/index/index','{"title":"验收目录","is_enable":true}',null,'folder','platform') returning id into parent;
  insert into public.sys_menu(name,path,component,meta,parent_id,type)
    values(key||'Page','page','/dashboard/console','{"title":"验收页面","is_enable":true}',parent,'menu') returning id into leaf;
  insert into public.sys_menu(name,path,component,meta,parent_id,type)
    values(key||':View','','','{"title":"查看","is_enable":true}',leaf,'button') returning id into action_id;
  result:=public.manage_application('bind',result||jsonb_build_object('menuId',parent,'sourceCode','platform'));
  if (select count(*) from public.sys_menu where app_code=key)<>3 or not exists(select from public.sys_menu where id=leaf and component='/dashboard/console' and path='page') then
    raise exception 'lost ownership or route'; end if;
  settings:=settings||jsonb_build_object('name','验收改名','defaultMenuId',leaf,'shortName','QAT','themeColor','#127CBE','iconUrl','https://qa.invalid/custom.png');
  result:=public.manage_application('edit',settings||result);
  ok:=false;
  begin perform public.manage_application('endpoint',result||'{"client":"h5","environment":"production","url":"https://test.invalid/","trustedOrigin":"https://other.invalid","visible":true,"enabled":true}'::jsonb);
  exception when raise_exception then ok:=true; end;
  if not ok then raise exception 'mismatched origin'; end if;
  result:=public.manage_application('endpoint',result||'{"client":"h5","environment":"development","url":"http://localhost:41890/","trustedOrigin":"http://localhost:41890","visible":true,"enabled":true}'::jsonb);
  result:=public.manage_application('endpoint',result||'{"client":"weixin","environment":"production","url":"pages/home/index","appId":"wx1234567890abcdef","visible":true,"enabled":true}'::jsonb);
  result:=public.manage_application('status',result||'{"enabled":true}'::jsonb);
  foreach modes in array array['platform_all','platform_selected','ordinary_own','ordinary_forged'] loop
    if modes='ordinary_own' then
      perform set_config('request.jwt.claim.sub',member::text,true);
      perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated')::text,true);
      perform set_config('request.headers','{}',true);
      if exists(select from jsonb_array_elements(public.get_accessible_applications('web','production')) a where a->>'code'=key) then raise exception 'missing grant';end if;
      reset role;
      insert into public.sys_role_menu(tenant_id,role_id,menu_id) values (own,role_id_fixture,leaf),(own,role_id_fixture,action_id);
      set local role authenticated;
    end if;
    perform set_config('request.headers',case modes when 'platform_selected' then jsonb_build_object('x-art-tenant-scope',own)::text
      when 'ordinary_forged' then jsonb_build_object('x-art-tenant-scope',other)::text else '{}' end,true);
    select a into strict entry from jsonb_array_elements(public.get_accessible_applications('web','production')) a where a->>'code'=key;
    if entry->>'name'<>'验收改名' or entry->>'shortName'<>'QAT' or (entry->>'defaultMenuId')::uuid<>leaf then raise exception 'directory did not update';end if;
    if entry->>'iconUrl' is distinct from settings->>'iconUrl' or
       not exists(select from jsonb_array_elements(public.get_accessible_applications('h5','development')) a
         where a->>'code'=key and a->>'iconUrl'=settings->>'iconUrl' and a->>'icon'=settings->>'icon') then
      raise exception 'custom application icon or fallback lost: %',modes;
    end if;
    if not exists(select from jsonb_array_elements(public.get_accessible_applications('h5','development')) a where a->>'code'=key and a->>'trustedOrigin'='http://localhost:41890') or
      exists(select from jsonb_array_elements(public.get_accessible_applications('h5','production')) a where a->>'code'=key and a->>'available'='true') or
      not exists(select from jsonb_array_elements(public.get_accessible_applications('weixin','production')) a where a->>'code'=key and a->>'appId'='wx1234567890abcdef') then raise exception 'endpoint scope';end if;
    if jsonb_array_length(public.get_menus_for_current_applications(array[key])->key)<>3 or not app_private.has_permission(key||':View') then raise exception 'grant tree %',modes; end if;
    if modes like 'ordinary%' then
      ok:=false;
      begin perform public.manage_application('status',result||'{"enabled":false}'::jsonb);
      exception when insufficient_privilege then ok:=true;end;
      if not ok then raise exception 'ordinary application mutation'; end if;
      if modes='ordinary_own' then original:=public.get_accessible_applications('web','production');
      elsif original is distinct from public.get_accessible_applications('web','production') then raise exception 'forged scope affected directory';end if;
    end if;
  end loop;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  perform set_config('request.headers','{}',true);
  result:=public.manage_application('edit',settings||result||'{"iconUrl":null}'::jsonb);
  if not exists(select from jsonb_array_elements(public.get_accessible_applications('h5','development')) a
      where a->>'code'=key and a->'iconUrl'='null'::jsonb and a->>'icon'=settings->>'icon') then
    raise exception 'clearing a custom icon lost the fallback';
  end if;
  result:=public.manage_application('status',result||'{"enabled":false}'::jsonb);
  if app_private.has_permission(key||':View') or app_private.can_access_business_menu(key||'Page') or jsonb_array_length(public.get_menus_for_current_applications(array[key])->key)<>0 then raise exception 'disabled app still usable'; end if;
  if jsonb_array_length(public.manage_application('references',result))<>5 then raise exception 'missing delete references';end if;
  ok:=false;
  begin perform public.manage_application('delete',result); exception when foreign_key_violation then ok:=true; end;
  if not ok then raise exception 'delete not guarded'; end if;
  result:=public.manage_application('endpoint',result||'{"client":"h5","environment":"development","inherit":true}'::jsonb);
  result:=public.manage_application('endpoint',result||'{"client":"weixin","environment":"production","visible":false,"enabled":false}'::jsonb);
  update public.sys_menu set app_code='platform' where id=parent;
  select a into strict result from jsonb_array_elements(public.manage_application('list','{}')) a where a->>'code'=key;
  if result->>'defaultMenuId' is not null or public.manage_application('references',result)<>'[]'::jsonb then raise exception 'stale default or references'; end if;
  perform public.manage_application('delete',result);
  if exists(select from jsonb_array_elements(public.manage_application('list','{}')) a where a->>'code'=key) then raise exception 'delete failed'; end if;

  -- Standalone and external destinations are provisioned without changing a client build.
  settings:=(settings-'defaultMenuId')||jsonb_build_object('appType','standalone','accessMode','permission','permissionMenuId',leaf);
  result:=public.manage_application('create',settings);
  result:=public.manage_application('endpoint',result||'{"client":"web","environment":"production","visible":true,"enabled":true,"url":"https://qa.invalid/portal/"}'::jsonb);
  result:=public.manage_application('status',result||'{"enabled":true}'::jsonb);
  select a into strict entry from jsonb_array_elements(public.get_accessible_applications('web','staging')) a where a->>'code'=key;
  if entry->>'baseUrl'<>'https://qa.invalid/portal/' or entry->>'appType'<>'standalone' then raise exception 'standalone inheritance'; end if;
  result:=public.manage_application('endpoint',result||'{"client":"web","environment":"staging","visible":false,"enabled":false}'::jsonb);
  select a into strict entry from jsonb_array_elements(public.get_accessible_applications('web','staging')) a where a->>'code'=key;
  if entry->>'baseUrl'<>'' or (entry->>'visible')::boolean or (entry->>'available')::boolean then raise exception 'explicit override ignored'; end if;
  result:=public.manage_application('endpoint',result||'{"client":"web","environment":"staging","inherit":true}'::jsonb);
  result:=public.manage_application('edit',settings||result||'{"appType":"external","permissionMenuId":null,"accessMode":"signedIn"}'::jsonb);
  ok:=false;
  begin perform public.manage_application('endpoint',result||'{"client":"h5","environment":"production","visible":true,"enabled":true,"url":"https://qa.invalid/","trustedOrigin":"https://qa.invalid"}'::jsonb);
  exception when raise_exception then ok:=true; end;
  if not ok then raise exception 'external SSO accepted';end if;
  ok:=false;
  begin perform public.manage_application('endpoint',result||'{"client":"web","environment":"production","visible":true,"enabled":true,"url":"javascript:void(0)"}'::jsonb);
  exception when raise_exception then ok:=true; end;
  if not ok then raise exception 'invalid protocol accepted';end if;
  perform set_config('request.jwt.claim.sub',member::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated')::text,true);
  select a into strict entry from jsonb_array_elements(public.get_accessible_applications('web','staging')) a where a->>'code'=key;
  if entry->>'baseUrl'<>'https://qa.invalid/portal/' or entry->>'appType'<>'external' then raise exception 'external signed-in visibility'; end if;
  if exists(select 1 from jsonb_array_elements(public.get_accessible_applications()) a where a->>'code'=key) then raise exception 'legacy client received external destination';end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  result:=public.manage_application('status',result||'{"enabled":false}'::jsonb);
  if jsonb_array_length(public.manage_application('references',result))<>1 then raise exception 'independent endpoint not guarded';end if;
  result:=public.manage_application('endpoint',result||'{"client":"web","environment":"production","visible":false,"enabled":false}'::jsonb);
  perform public.manage_application('delete',result);
  reset role;
end $test$;
select 'application registry: create/edit/bind/grant/launch/status/delete and tenant scopes' as verified;
rollback;
