import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const operator = 'd41029ac-c8d0-48dd-b603-d719edbf7b9a'
const target = 'd41029ac-c8d0-48dd-b603-d719edbf7b9b'
const authId = 'd41029ac-c8d0-48dd-b603-d719edbf7b9c'
let handler, state
globalThis.purgeFixtureClient = (_url,key) => ({
  auth:{getUser:async()=>({data:{user:{id:operator,email:'operator@example.test'}}})},
  async rpc(name,args) {
    if(name==='current_has_permission') {
      assert.equal(key,'SUPABASE_ANON_KEY')
      assert.deepEqual(args,{p_permission:'System:User:Delete'})
      return {data:state.grant}
    }
    assert.equal(key,'SUPABASE_SERVICE_ROLE_KEY')
    assert.equal(name,'purge_unused_disabled_account')
    assert.deepEqual(args,{p_operator_auth_user_id:operator,p_user_id:target,p_expected_auth_user_id:authId,p_execute:state.execute})
    state.calls++
    return {data:state.result,error:state.error}
  },
  from(name) {
    return {
      select(){return this},eq(){return this},is(){return this},in(){return this},
      maybeSingle(){return {data:{status:'1',system_protected:state.super,
        user_roles:['root'],sys_tenant:{builtin_type:'platform'}}}},
      not(){return {data:[{builtin_type:'platform_super'}]}},
      insert(value){assert.equal(name,'sync_user_audit');state.audit.push(value);return {}},
      update(value){assert.equal(name,'sync_user_audit');state.audit.push(value);return this},
    }
  }
})
globalThis.Deno={env:{get:key=>key},serve:callback=>{handler=callback}}
const hook=registerHooks({resolve(specifier,context,next){
  if(specifier.startsWith('npm:@supabase/supabase-js@'))return {shortCircuit:true,url:'data:text/javascript,export const createClient = globalThis.purgeFixtureClient'}
  return next(specifier,context)
}})
try { await import('./index.ts') } finally {
  hook.deregister()
  delete globalThis.Deno
  delete globalThis.purgeFixtureClient
}
function reset(execute = false) {
  state={execute,grant:true,super:true, calls:0, audit:[], error:null,
    result:{outcome:execute?'purged':'eligible',user_id:target}}
}
async function send(action='inspect_disabled',extra={}) {
  return handler(new Request('https://fixture.invalid/sync-user',{
    method:'POST',headers:{authorization:'Bearer fixture-token'},
    body:JSON.stringify({action,id:target,auth_user_id:authId,...extra})
  }))
}
test('inspection uses a no-write procedure and creates no audit record',async()=>{
  reset()
  const r=await send()
  assert.equal(r.status,200)
  assert.deepEqual(await r.json(),{ok:true,inspected_app_user_id:target})
  assert.equal(state.calls,1)
  assert.deepEqual(state.audit,[])
})
test('purge requires grant, platform-super profile and valid scoped identifiers',async()=>{
  for(const [patch,args,status] of [[{grant:false},{},403],[{super:false},{},403],[{},{auth_user_id:'bad'},400]]) {
    reset(true)
    Object.assign(state,patch)
    assert.equal((await send('purge_disabled',args)).status,status)
    assert.equal(state.calls,0)
  }
})
test('permanent purge returns a confirmed ID; database failures do not leak raw details',async()=>{
  reset(true)
  const done=await send('purge_disabled')
  assert.deepEqual(await done.json(),{ok:true,purged_app_user_id:target})
  assert.deepEqual(state.audit.at(-1).result,{outcome:'success',userId:target})
  for(const [patch,status] of [
    [{result:{outcome:'must_disable'}},409],
    [{result:{outcome:'in_use'}},409],
    [{result:{outcome:'forbidden'}},403],
    [{error:{message:'private schema raw error'}},503],
    [{result:{outcome:'purged',user_id:authId}},503],
  ]) {
    reset(true)
    Object.assign(state,patch)
    const response=await send('purge_disabled')
    assert.equal(response.status,status)
    assert.equal((await response.json()).ok,false)
    assert.doesNotMatch(JSON.stringify(state.audit),/private schema|fixture-token/)
  }
})
test('linked role and login blockers are actionable and do not disclose database details',async()=>{
  for (const [reason,message] of [['roles','分配角色'],['login_history','请保留停用状态'],['organization_reference','组织管理']]) {
    reset()
    state.result={outcome:'in_use',reason,unsafe_detail:'private trace'}
    const response=await send()
    assert.equal(response.status,409)
    const body=await response.json()
    assert.equal(body.reason,reason)
    assert.ok(body.error.includes(message))
    assert.doesNotMatch(JSON.stringify(body),/private trace|unsafe_detail/)
    assert.deepEqual(state.audit,[])
  }
})
