/** Public management UI for independently authenticated applications. */
export { default as UserIdentityCell } from './views/system/user/user-identity-cell.vue'
export { default as OrganizationIdentityCell } from './views/system/organization/organization-identity-cell.vue'
export {
  default as UserCenterWorkspace,
  type AccountSummaryItem
} from './views/system/user-center/user-center-workspace.vue'
export { default as UserCenterPanel } from './views/system/user-center/user-center-panel.vue'
export { createWebsiteDisplayFields } from './views/system/website-config/modules/website-display-fields'
export { default as ManagementSectionSwitcher } from './components/business/management-workspace/section-switcher.vue'
export { default as ManagementWorkspace } from './components/business/management-workspace/index.vue'
export { default as BusinessRecordEditor } from './components/business/business-record-editor/index.vue'
export { default as DictionaryWorkspace } from './views/data-center/dict/index.vue'
export { dictionarySourceKey, type DictionarySource } from './views/data-center/dict/source'
export { default as RoleWorkspace } from './views/system/role/role-workspace.vue'
export { default as RolePermissionDialog } from './views/system/role/modules/role-permission-dialog.vue'
export type { RolePermissionSource } from './views/system/role/permissions'
export { roleColumns } from './views/system/role/columns'
export { default as MenuWorkspace } from './views/system/menu/menu-workspace.vue'
export { default as MenuDetailDrawer } from './views/system/menu/modules/menu-detail-drawer.vue'
export { default as MenuSortDialog } from './views/system/menu/modules/menu-sort-dialog.vue'
export type { SiblingOrderSource } from './views/system/menu/order-source'
export { menuMetrics, type MenuActions } from './views/system/menu/columns'
export { getMenuTypeText } from './views/system/menu/modules/menu-presentation'
