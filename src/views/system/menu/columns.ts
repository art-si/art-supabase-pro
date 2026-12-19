import { h } from 'vue'
import { ElTag } from 'element-plus'
import type { ColumnOption } from '@/types'
import type { AppRouteRecord } from '@/types/router'
import { formatWithDayjs } from '@/utils/time'
import { formatMenuTitle } from '@/utils/router'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
import ArtButtonMore, {
  type ButtonMoreItem
} from '@/components/core/forms/art-button-more/index.vue'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import {
  getDirectPermissionCount,
  getMenuTypeIcon,
  getMenuTypeText,
  getMenuTypeTag
} from './modules/menu-presentation'
import type { BusinessWorkspaceMetric } from '@/components/business/business-workspace-header/index.vue'

export interface MenuActions {
  showVisibility?: boolean
  viewPermission?: string
  viewLabel?: (row: AppRouteRecord) => string
  view: (row: AppRouteRecord) => void
  items: (row: AppRouteRecord) => ButtonMoreItem[]
  run: (item: ButtonMoreItem, row: AppRouteRecord) => void
  applications?: { label: string; value: string }[]
  children?: (id: string) => AppRouteRecord[] | undefined
  trigger?: 'click' | 'hover'
}
export function menuColumns(actions: MenuActions): ColumnOption<AppRouteRecord>[] {
  const getAccessPrimaryText = (row: AppRouteRecord): string => {
    if (row.type === 'button') return row.name || '未配置权限标识'
    return row.meta?.link || row.path || '未配置访问地址'
  }

  const getAccessSecondaryText = (row: AppRouteRecord): string => {
    if (row.type === 'button') return '操作权限'
    if (row.meta?.link && row.meta?.isIframe) return '站内嵌入页面'
    if (row.meta?.link) return '外部链接'
    return typeof row.component === 'string' && row.component ? row.component : '目录容器'
  }

  return [
    {
      prop: 'meta.title',
      label: '菜单信息',
      minWidth: 230,
      link: { permission: actions.viewPermission, onClick: actions.view },
      formatter: (row: AppRouteRecord) => {
        const permissionCount = getDirectPermissionCount({
          ...row,
          children: row.id && actions.children ? actions.children(row.id) : row.children
        })
        return h('div', { class: 'menu-identity-cell' }, [
          h(
            'span',
            {
              class: ['menu-identity-cell__icon', `is-${row.type || 'menu'}`],
              'aria-hidden': 'true'
            },
            [h(ArtSvgIcon, { icon: getMenuTypeIcon(row) })]
          ),
          h('div', { class: 'menu-identity-cell__copy' }, [
            h('div', { class: 'menu-identity-cell__heading' }, [
              h(
                'strong',
                { title: formatMenuTitle(row.meta?.title) },
                formatMenuTitle(row.meta?.title)
              ),
              permissionCount
                ? h(
                    'span',
                    { class: 'menu-identity-cell__permission-count' },
                    `${permissionCount}项权限`
                  )
                : null
            ]),
            h('small', { title: row.name, translate: 'no' }, row.name || '未配置权限标识')
          ])
        ])
      }
    },
    ...(actions.applications
      ? [
          {
            prop: 'appCode',
            label: '所属应用',
            minWidth: 148,
            formatter: (row: AppRouteRecord) =>
              actions.applications?.find((item) => item.value === row.appCode)?.label ||
              row.appCode?.toUpperCase() ||
              '—'
          }
        ]
      : []),
    {
      prop: 'type',
      label: '菜单类型',
      width: 96,
      formatter: (row: AppRouteRecord) => {
        return h(ElTag, { type: getMenuTypeTag(row), effect: 'light' }, () => getMenuTypeText(row))
      }
    },
    {
      prop: 'accessConfig',
      label: '访问配置',
      minWidth: 220,
      formatter: (row: AppRouteRecord) => {
        const primary = getAccessPrimaryText(row)
        const secondary = getAccessSecondaryText(row)
        return h('div', { class: 'menu-access-cell' }, [
          h('span', { title: primary, translate: 'no' }, primary),
          h('small', { title: secondary, translate: 'no' }, secondary)
        ])
      }
    },
    {
      prop: 'sort',
      label: '排序',
      width: 72,
      align: 'center'
    },
    {
      prop: 'updateTime',
      label: '最后编辑',
      width: 164,
      formatter: (row: AppRouteRecord) =>
        h('span', { class: 'menu-update-cell' }, formatWithDayjs(row?.updateTime) || '--')
    },
    {
      prop: 'status',
      label: '状态',
      width: 88,
      formatter: (row: AppRouteRecord) => {
        const enabled = row.meta?.isEnable !== false
        if (actions.showVisibility && enabled && row.meta.isHide)
          return h(ElTag, { type: 'warning', effect: 'light' }, () => '隐藏')
        return h(ElTag, { type: enabled ? 'success' : 'info', effect: 'light' }, () =>
          enabled ? '启用' : '停用'
        )
      }
    },
    {
      prop: 'operation',
      label: '操作',
      width: 112,
      align: 'right',
      fixed: 'right',
      formatter: (row: AppRouteRecord) =>
        h('div', { class: 'menu-operation-cell' }, [
          h(ArtButtonTable, {
            type: 'view',
            label: actions.viewLabel?.(row) ?? '查看详情',
            permission: actions.viewPermission,
            onClick: () => void actions.view(row)
          }),
          h(ArtButtonMore, {
            list: actions.items(row),
            trigger: actions.trigger,
            onClick: (item: ButtonMoreItem) => actions.run(item, row)
          })
        ])
    }
  ]
}
export function menuMetrics(
  rows: AppRouteRecord[],
  roots: number,
  permissions: boolean
): BusinessWorkspaceMetric[] {
  const navigationRows = rows.filter((row) => row.type !== 'button')
  const permissionRows = rows.filter(
    (row) => row.type === 'button' || row.meta?.menuType === 'button'
  )
  const enabledRows = rows.filter((row) => row.meta?.isEnable !== false)

  const metrics: BusinessWorkspaceMetric[] = [
    {
      label: '已加载节点',
      value: rows.length,
      description: `${roots} 个当前入口`,
      icon: 'ri:node-tree',
      tone: 'primary'
    },
    {
      label: '导航菜单',
      value: navigationRows.length,
      description: permissions ? '目录、页面与外部入口' : '目录与页面入口',
      icon: 'ri:menu-2-line',
      tone: 'info'
    },
    {
      key: 'permissions',
      label: '按钮权限',
      value: permissionRows.length,
      description: '用于角色精细化授权',
      icon: 'ri:shield-keyhole-line',
      tone: 'warning'
    },
    {
      label: '启用节点',
      value: enabledRows.length,
      description: rows.length
        ? `占全部节点 ${Math.round((enabledRows.length / rows.length) * 100)}%`
        : '暂无节点',
      icon: 'ri:checkbox-circle-line',
      tone: 'success'
    }
  ]
  return permissions ? metrics : metrics.filter((item) => item.key !== 'permissions')
}
