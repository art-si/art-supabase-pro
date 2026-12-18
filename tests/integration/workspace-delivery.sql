-- Workspace distribution is separate from Web hosting. Every write is rolled back.
begin;
set local jit=off;
set local statement_timeout='25s';
do $qa$
declare actor uuid; result jsonb; cur jsonb; w jsonb; secondary uuid; other uuid; own uuid; customer uuid; scenario text; codes jsonb;
begin
 select auth_user_id into strict actor from public.sys_user where status='1' and system_protected and user_roles @> array['R_SUPER'] order by id limit 1;
 select u.auth_user_id,u.tenant_id into strict customer,own from public.sys_user u
 where u.auth_user_id is not null and not u.system_protected and u.status='1' and u.deleted_at is null order by u.id limit 1;
 select id into strict other from public.sys_tenant where id<>own order by id limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 set local role authenticated;
 select value into strict cur from jsonb_array_elements(public.manage_application('list','{}')) where value->>'code'='mdm';
 w:=public.manage_application('workspace-options','{}');
 if jsonb_array_length(w->'modes')<>3 then raise exception 'bad choices';end if;
 codes:=public.manage_application('workspace-plan','{}')->'targets'->'android';
 if not codes ? 'fms' or codes ? 'mdm' then raise exception 'bad initial';end if;
 result:=public.manage_application('endpoint',jsonb_build_object('code','mdm','target','mdm','client','workspace','revision',cur->'revision','profile',cur->'workspace'->'mdm'||'{"mode":"builtin","platforms":["android","h5"]}'::jsonb));
 if not (public.manage_application('workspace-plan','{}')->'targets'->'android' ? 'mdm') or (public.manage_application('workspace-plan','{}')->'targets'->'ios' ? 'mdm') then raise exception 'plan drift';end if;
 if not exists(select from jsonb_array_elements(public.get_accessible_applications('android','production')) where value->>'code'='mdm' and value->'workspace'->'mdm'->>'mode'='builtin' and value->>'available'='true') then raise exception 'no app'; end if;
 if exists(select from jsonb_array_elements(public.get_accessible_applications('ios','production')) where value->>'code'='mdm' and value->>'visible'='true') then raise exception 'unselected target';end if;
 if not exists(select from jsonb_array_elements(public.get_accessible_applications('web','production')) where value->>'code'='mdm' and value->>'available'='true') then raise exception 'web regression';end if;
 begin
   perform public.manage_application('endpoint',result||jsonb_build_object('target','mdm','client','workspace','profile',cur->'workspace'->'mdm'||'{"mode":"standalone","login":"separate","link":"javascript://open"}'::jsonb));
   raise exception 'unsafe link accepted';
 exception when raise_exception then if sqlerrm not like '%独立应用链接%' then raise;end if;end;
 begin
   perform public.manage_application('endpoint',result||jsonb_build_object('revision','2001-01-01','target','mdm','client','workspace','profile',cur->'workspace'->'mdm'));
   raise exception 'stale write';
 exception when raise_exception then if sqlerrm not like '%刷新%' then raise;end if;end;
 result:=public.manage_application('endpoint',result||jsonb_build_object('target','mdm','client','workspace','profile',cur->'workspace'->'mdm'||'{"mode":"standalone","login":"separate","link":"artmdm://open","fallback":"store","storeUrl":"https://example.org/app"}'::jsonb));
 if public.manage_application('workspace-plan','{}')->'targets'->'android' ? 'mdm' then raise exception 'standalone in package';end if;
 result:=public.manage_application('endpoint',result||jsonb_build_object('target','mdm','client','workspace','profile',cur->'workspace'->'mdm'||'{"status":"maintenance"}'::jsonb));
 if exists(select from jsonb_array_elements(public.get_accessible_applications('h5','production')) where value->>'code'='mdm' and value->>'available'='true') then raise exception 'maintenance';end if;
 foreach scenario in array array['platform_all','platform_selected','ordinary_own','ordinary_forged'] loop
  secondary:=case when scenario like 'ordinary%' then customer else actor end;
  perform set_config('request.jwt.claim.sub',secondary::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',secondary,'role','authenticated')::text,true);
  perform set_config('request.headers',case scenario when 'platform_selected' then jsonb_build_object('x-art-tenant-scope',own)::text when 'ordinary_forged' then jsonb_build_object('x-art-tenant-scope',other)::text else '{}' end,true);
  if scenario like 'ordinary%' then
   begin perform public.manage_application('workspace-plan','{}');raise exception 'ordinary plan';exception when insufficient_privilege then null;end;
   begin perform public.manage_application('endpoint',result||jsonb_build_object('target','mdm','client','workspace','profile',cur->'workspace'->'mdm'));raise exception 'ordinary write';exception when insufficient_privilege then null;end;
  else
   w:=public.manage_application('workspace-options','{}');
   if scenario='platform_selected' and exists(select from jsonb_array_elements(w->'tenants') where value->>'value'<>own::text) then raise exception 'tenant data leak';end if;
   result:=public.manage_application('endpoint',result||jsonb_build_object('target','mdm','client','workspace','profile',cur->'workspace'->'mdm'||jsonb_build_object('audience','tenant','ids',jsonb_build_array(own))));
  end if;
  if exists(select from jsonb_array_elements(public.get_accessible_applications('h5','production')) where value->'workspace'->'mdm' ? 'ids') then raise exception 'audience leaked';end if;
 end loop;
 reset role;
end $qa$;
rollback;
