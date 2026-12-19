import type { FormItem } from '@/components/core/forms/art-form/index.vue'

export type MenuType = 'folder' | 'menu' | 'button'

const titles = {
  folder: {
    label: '目录名称',
    placeholder: '如：系统管理',
    description: '用于侧边导航展示，建议简短明确。'
  },
  menu: { label: '菜单名称', placeholder: '如：用户管理', description: '用于导航与页面标签展示。' },
  button: {
    label: '权限名称',
    placeholder: '如：新增用户',
    description: '用于权限配置树和操作入口展示。'
  }
}

interface MenuFieldOptions {
  types?: FormItem['options']
  titlePlaceholder?: string
  titleMaxLength?: number
  iconRequired?: boolean
  sort?: { min: number; max?: number; precision?: number }
  switchSpan?: number
}

/** Applications choose the supported fields, supply constraints and bind their own model keys. */
export function createMenuFields(type: MenuType, options: MenuFieldOptions = {}) {
  const title = titles[type]
  return {
    type: {
      label: '菜单类型',
      key: 'type',
      type: 'segment',
      span: 24,
      options: options.types?.length
        ? options.types
        : [
            { label: '目录', value: 'folder' },
            { label: '菜单', value: 'menu' },
            { label: '按钮权限', value: 'button' }
          ]
    },
    title: {
      label: title.label,
      key: 'title',
      type: 'input',
      description: title.description,
      formItemProps: {
        rules: [{ required: true, message: '请输入显示名称', trigger: 'blur' }]
      },
      props: {
        placeholder: options.titlePlaceholder ?? title.placeholder,
        maxlength: options.titleMaxLength
      }
    },
    icon: {
      label: '图标',
      key: 'icon',
      type: 'iconPicker',
      help: '支持搜索并选择 Remix Icon 图标',
      formItemProps: options.iconRequired ? { required: true } : undefined,
      props: {
        placeholder: '请选择菜单图标',
        ...(options.iconRequired && {
          clearable: false,
          title: type === 'folder' ? '选择目录图标' : '选择菜单图标'
        })
      }
    },
    sort: {
      label: type === 'button' ? '权限排序' : '菜单排序',
      help: '值越小越靠前',
      key: 'sort',
      type: 'number',
      props: { min: 1, ...options.sort, controlsPosition: 'right', style: { width: '100%' } }
    },
    enabled: { label: '是否启用', key: 'isEnable', type: 'switch', span: options.switchSpan },
    hidden: { label: '隐藏菜单', key: 'isHide', type: 'switch', span: options.switchSpan }
  } satisfies Record<string, FormItem>
}
