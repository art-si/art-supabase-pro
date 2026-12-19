import { h } from 'vue'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import ArtButtonMore, {
  type ButtonMoreItem
} from '@/components/core/forms/art-button-more/index.vue'
import type { ColumnOption } from '@/types'
export function roleColumns<T extends { roleName: string; roleCode: string }>(options: {
  builtin: (row: T) => boolean
  protected?: (row: T) => boolean
  link?: ColumnOption<T>['link']
  permission: string
  assignLabel?: string
  assignable: (row: T) => boolean
  assign: (row: T) => void
  actions: (row: T) => ButtonMoreItem[]
  run: (item: ButtonMoreItem, row: T) => void
  view?: (row: T) => void
  trigger?: 'click' | 'hover'
  fields: ColumnOption<T>[]
}): ColumnOption<T>[] {
  return [
    {
      prop: 'roleIdentity',
      label: '角色身份',
      minWidth: 230,
      link: options.link,
      formatter: (row: T) =>
        h('div', { class: 'role-identity-cell' }, [
          h(
            'span',
            {
              class: ['role-identity-cell__icon', { 'is-protected': options.builtin(row) }],
              'aria-hidden': 'true'
            },
            (row.roleName || '角').slice(0, 1)
          ),
          h('div', { class: 'role-identity-cell__copy' }, [
            h('div', { class: 'role-identity-cell__heading' }, [
              h('strong', { title: row.roleName }, row.roleName),
              options.builtin(row)
                ? h('span', { class: 'role-identity-cell__builtin' }, '系统内置')
                : null
            ]),
            h('span', { class: 'role-identity-cell__code', title: row.roleCode }, row.roleCode)
          ])
        ])
    },

    ...options.fields,
    {
      prop: 'operation',
      label: '操作',
      width: options.view ? 144 : 120,
      fixed: 'right',
      formatter: (row: T) => {
        if (options.protected?.(row)) {
          return h('span', { class: 'role-operation-cell__protected' }, '受保护')
        }
        return h('div', { class: 'role-operation-cell' }, [
          options.assignable(row)
            ? h(ArtButtonTable, {
                type: 'view',
                icon: 'ri:shield-keyhole-line',
                label: options.assignLabel ?? '配置菜单权限',
                permission: options.permission,
                onClick: () => options.assign(row)
              })
            : null,
          options.view &&
            h(ArtButtonTable, {
              type: 'view',
              label: '查看' + row.roleName,
              onClick: () => options.view?.(row)
            }),
          h(ArtButtonMore, {
            list: options.actions(row),
            trigger: options.trigger,
            onClick: (item: ButtonMoreItem) => options.run(item, row)
          })
        ])
      }
    }
  ]
}
