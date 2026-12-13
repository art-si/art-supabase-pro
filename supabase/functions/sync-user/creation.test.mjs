// Run the actual Edge handler offline with node --test on Node >= 22.15.
// All clients and Deno environment reads are local fixtures. No mail or real Auth records.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const tenant = 'fixture-tenant'
const org = 'fixture-org'
const operator = { id: 'operator', auth_user_id: 'op-auth', tenant_id: tenant, status: '1',
  user_email: 'op@example.test', user_roles: [], system_protected: false, sys_tenant: { builtin_type: null } }
let handler
let fixture
const stub = {
  auth: {
    getUser: async () => ({ data: { user: { id: operator.auth_user_id, email: operator.user_email } } }),
    admin: {
      listUsers: async () => ({ data: { users: [] } }),
      createUser: async options => {
        fixture.secrets.push(options.password)
        return { data: { user: { id: 'auth-' + fixture.secrets.length } } }
      },
      deleteUser: async id => { fixture.deleted.push(id); return {} },
    },
  },
  rpc: async (name, params) => {
    assert.equal(name, 'current_has_permission')
    assert.equal(params.p_permission, 'System:User:Add')
    return { data: fixture.allowed }
  },
  from(table) {
    const filters = {}
    const query = {
      select() { return this },
      eq(key,value) { filters[key]=value; return this },
      is(key,value) { filters[key]=value; return this },
      maybeSingle() {
        if (table==='sys_user') return { data: {...operator, status:fixture.status} }
        if (table==='sys_tenant') {
          assert.equal(filters.id,tenant)
          if (this.caller) {
            assert.equal(filters.status,'1')
            if (!fixture.tenantActive) return { data:null }
          }
          return { data:{ id:tenant, builtin_type:null } }
        }
        assert.equal(table,'mdm_organization')
        assert.equal(this.caller,true)
        assert.deepEqual(filters,{id:org, tenant_id:tenant, status:'1'})
        return { data:fixture.orgAllowed ? {id:org, tenant_id:tenant} : null }
      },
      update(data) {
        assert.equal(table,'sync_user_audit')
        fixture.audit.push(data)
        return this
      },
      insert(data) {
        if (table==='sync_user_audit') {
          fixture.audit.push(data)
          return {}
        }
        assert.equal(table,'sys_user')
        this.single = () => {
          if (fixture.duplicate) return {error:{ code:'23505', message:'duplicate' }}
          const row = { ...data, id:'row-' + fixture.secrets.length }
          fixture.created.push(row)
          return { data:row }
        }
        return this
      },
      caller:this.caller,
    }
    return query
  },
}
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@supabase/supabase-js@')) {
      return { shortCircuit:true, url:'data:text/javascript,export const createClient = globalThis.mockCreateClient' }
    }
    return next(specifier,context)
  },
})
globalThis.mockCreateClient = (_url,key) => ({ ...stub, caller:key==='SUPABASE_ANON_KEY' })
globalThis.Deno = {env:{get:key=>key},serve:callback=>{handler=callback}}
try {
  await import('./index.ts')
} finally {
  hook.deregister()
  delete globalThis.mockCreateClient
  delete globalThis.Deno
}
function reset() {
  fixture={ allowed:true, status:'1', tenantActive:true, orgAllowed:true, created:[], deleted:[], secrets:[], audit:[] }
}
async function create(name,overrides={},password) {
  const email = name+'@example.test'
  const request = {action:'create',email,password,app_user_data:{
    user_name:name,user_email:email,password,user_roles:[],tenant_id:tenant,organization_id:org,
    account_identity_type:'external',remark:'fixture purpose',status:'1',user_type:'1',...overrides,
  }}
  return handler(new Request('https://fixture.invalid/sync-user', {
    method:'POST',headers:{authorization:'Bearer fixture-token'},body:JSON.stringify(request),
  }))
}
test('mobile creates two unprivileged Auth accounts without sending, returning or auditing any password',async()=>{
  reset()
  for (const [name,identity] of [['mobile-one','external'],['mobile-two','service']]) {
    const response=await create(name,{account_identity_type:identity})
    assert.equal(response.status,200)
    const data=await response.json()
    assert.equal(data.ok,true)
    assert.equal(data.auth_user_id,data.app_user.auth_user_id)
    assert.deepEqual(data.app_user.user_roles,[])
    assert.equal(data.app_user.organization_id,org)
    assert.doesNotMatch(JSON.stringify(data),/password/)
  }
  assert.equal(fixture.created.length,2)
  assert.equal(new Set(fixture.secrets).size,2)
  for(const secret of fixture.secrets)assert.match(secret,/^Aa1![a-f0-9]{48}$/)
  assert.equal(fixture.audit.length,4)
  assert.doesNotMatch(JSON.stringify(fixture.audit),/password|example\.test|mobile-one|mobile-two|fixture purpose|Aa1!/)
})
test('password audit capability requires create permission and does not write any records',async()=>{
  reset()
  const check=()=>handler(new Request('https://fixture.invalid/sync-user',{
    method:'POST',headers:{authorization:'Bearer fixture-token'},
    body:JSON.stringify({action:'check_create_password_support'}),
  }))
  const yes=await check()
  assert.equal(yes.status,200)
  assert.deepEqual(await yes.json(),{ok:true,audit_contract:'allowlist-v1'})
  fixture.allowed=false
  const denied=await check()
  assert.equal(denied.status,403)
  assert.doesNotMatch(await denied.text(),/allowlist-v1/)
  assert.deepEqual([fixture.audit,fixture.secrets,fixture.created],[[],[],[]])
})
test('Web form with explicit credential remains valid, never passes password to sys_user or audit',async()=>{
  reset()
  const response=await create('web',{},'web-fixture-only')
  assert.equal(response.status,200)
  assert.deepEqual(fixture.secrets,['web-fixture-only'])
  assert.doesNotMatch(JSON.stringify([fixture.audit,fixture.created,await response.json()]),/web-fixture-only|password/)
})
test('rejects role injection, stale caller/tenant/organization and incompatible identities before Auth',async()=>{
  for(const [state,patch] of [
    [{allowed:false},{}], [{status:'2'},{}], [{tenantActive:false},{}], [{orgAllowed:false},{}],
    [{},{tenant_id:'other'}], [{},{user_roles:['admin']}], [{},{user_roles:'invalid'}], [{},{organization_id:{}}],
    [{},{account_identity_type:'platform'}], [{},{account_identity_type:'pending_review'}], [{},{remark:''}],
  ]){
    reset()
    Object.assign(fixture,state)
    const response=await create('refused',patch)
    assert.ok([400,403].includes(response.status))
    assert.equal(fixture.secrets.length,0)
    assert.equal(fixture.created.length,0)
  }
})
test('a failed insert compensates only the new synthetic Auth identity',async()=>{
  reset()
  fixture.duplicate=true
  const response=await create('duplicate')
  assert.equal(response.status,409)
  assert.deepEqual(fixture.deleted,['auth-1'])
  assert.equal(fixture.created.length,0)
})
