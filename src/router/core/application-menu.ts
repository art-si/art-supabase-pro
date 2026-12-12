import type { ApplicationCode } from '@/config/application'
import type { AppRouteRecord } from '@/types/router'
import { RoutesAlias } from '../routes-alias'

// Map legacy values from saved menus to the corresponding Remix icons.
const legacyRemixIcons = new Map([
  ['book-mark-line', 'ri:book-marked-line'],
  ['clipboard-check-line', 'ri:task-line']
])

/** 菜单 RPC 返回按 sort、id 排序的授权节点；在浏览器中线性构树，避免数据库逐节点递归查询。 */
export function buildApplicationMenuTree(flat: AppRouteRecord[]): AppRouteRecord[] {
  const nodes = new Map<string, AppRouteRecord>()
  flat.forEach((item) => {
    const icon = item.meta?.icon
    const replacement = icon?.startsWith('ri:') ? legacyRemixIcons.get(icon.slice(3)) : undefined
    nodes.set(String(item.id), {
      ...item,
      ...(replacement && { meta: { ...item.meta, icon: replacement } }),
      children: []
    })
  })

  const roots: AppRouteRecord[] = []
  flat.forEach((item) => {
    const node = nodes.get(String(item.id))
    if (!node) return

    const parent = item.parentId ? nodes.get(String(item.parentId)) : undefined
    if (parent && parent !== node) {
      parent.children?.push(node)
    } else {
      roots.push(node)
    }
  })
  return roots
}

/** 规范化授权菜单路径；绝对路径在调整菜单层级后保持原访问地址。 */
export function normalizeApplicationMenuPaths(
  menuList: AppRouteRecord[],
  parentPath = ''
): AppRouteRecord[] {
  return menuList.map((item) => {
    const fullPath = buildFullPath(item.path || '', parentPath)
    const children = item.children?.length
      ? normalizeApplicationMenuPaths(item.children, fullPath)
      : item.children

    return {
      ...item,
      path: fullPath,
      redirect: item.redirect || resolveDefaultRedirect(children),
      children
    }
  })
}

function resolveDefaultRedirect(children?: AppRouteRecord[]): string | undefined {
  if (!children?.length) return undefined

  for (const child of children) {
    if (
      child.path &&
      child.path !== '/' &&
      !child.meta?.link &&
      child.meta?.isIframe !== true &&
      child.component &&
      child.component !== ''
    ) {
      return child.path
    }

    const nestedRedirect = resolveDefaultRedirect(child.children)
    if (nestedRedirect) return nestedRedirect
  }

  return undefined
}

function buildFullPath(path: string, parentPath: string): string {
  if (!path) return ''
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('/')) {
    return path
  }
  if (!parentPath) return `/${path}`
  return `${parentPath.replace(/\/$/, '')}/${path}`
}

/**
 * 独立应用已经通过应用切换器表明自身身份，不再重复显示应用壳目录。
 * 子菜单路径必须先完成规范化，这样提升层级后仍保留 `/vms/...` 等稳定前缀。
 */
export function flattenStandaloneApplicationMenu(
  menuList: AppRouteRecord[],
  applicationCode: ApplicationCode,
  rootPath?: string
): AppRouteRecord[] {
  if (applicationCode === 'platform') return menuList

  const applicationRootPath = rootPath ?? (menuList.length === 1 ? menuList[0]?.path : undefined)
  return menuList.flatMap((item) => {
    const normalizedPath = item.path.replace(/\/$/, '')
    if (normalizedPath !== applicationRootPath || !item.children?.length) {
      return [item]
    }

    return item.children.map((child) => ({
      ...child,
      component: child.component || (child.children?.length ? RoutesAlias.Layout : child.component)
    }))
  })
}

/** Only consider visible authorized leaves. A menu may keep an absolute URL from its previous parent. */
export function resolveApplicationLanding(
  roots: AppRouteRecord[],
  preferred?: string | null
): string {
  let first = ''
  function visit(nodes: AppRouteRecord[]): string {
    for (const node of nodes) {
      if (
        node.meta.isHide ||
        node.meta.isEnable === false ||
        node.type === 'button' ||
        node.meta.link
      )
        continue
      if (node.children?.length) {
        const selected = visit(node.children)
        if (selected) return selected
      }
      if (
        node.type === 'folder' ||
        node.component === RoutesAlias.Layout ||
        !node.path.startsWith('/') ||
        !(node.component || node.meta.isIframe)
      )
        continue
      if (preferred && node.id === preferred) return node.path
      if (!first) first = node.path
    }
    return ''
  }
  return visit(roots) || first
}
