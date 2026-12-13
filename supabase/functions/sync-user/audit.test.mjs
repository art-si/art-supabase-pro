import {equal, deepEqual, doesNotMatch} from 'node:assert/strict'
import test from 'node:test'
import {syncUserAuditInput,syncUserAuditResult} from './audit.ts'

const sensitive='fixture-value-for-redaction-qa'
test('create/edit/role audit retains intent only, never names, addresses, credentials or nested data',()=>{
  const body={email:sensitive,password:sensitive,access_token:sensitive,app_user_data:{
    password:sensitive,user_email:sensitive,user_phone:sensitive,user_roles:[sensitive],extra:{metadata:sensitive},status:'2',
  }}
  deepEqual(syncUserAuditInput('create',body),{targetsExistingAccount:false,changesRoles:false,changesStatus:false})
  deepEqual(syncUserAuditInput('update',body),{targetsExistingAccount:true,changesRoles:false,changesStatus:true})
  deepEqual(syncUserAuditInput('assign_roles',body),{targetsExistingAccount:true,changesRoles:true,changesStatus:false})
  for(const action of ['create','update','assign_roles','deactivate']) doesNotMatch(JSON.stringify(syncUserAuditInput(action,body)),/fixture-value|password|token|email/)
})
test('result retains trusted row UUID and outcome but not full row, auth identity or error details',()=>{
  const id='4fcdd44d-4473-4512-8eda-954775f51556'
  deepEqual(syncUserAuditResult({ok:true,auth_user_id:sensitive,app_user:{id,email:sensitive,extra:{nested:sensitive}}}),{outcome:'success',userId:id})
  deepEqual(syncUserAuditResult({ok:false,error:sensitive,deactivated_app_user_id:id}),{outcome:'failure'})
  deepEqual(syncUserAuditResult({ok:true,deactivated_app_user_id:id,history_preserved:true}),{outcome:'success',userId:id,historyPreserved:true})
  deepEqual(syncUserAuditResult({ok:true,purged_app_user_id:id}),{outcome:'success',userId:id})
  equal(Object.hasOwn(syncUserAuditResult({ok:true,app_user:{id:sensitive}}),'userId'),false)
})
