import type { AppRouteRecord } from '@/types/router'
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
  route?: {
    parents?: AppRouteRecord[]
    parentLabel?: (row: AppRouteRecord) => string
    onParentChange?: () => void
    readonly?: boolean
    identityLocked?: boolean
    pathHelp?: string
    componentHelp?: string
  }
}

/** Applications choose the supported fields, supply constraints and bind their own model keys. */
export function createMenuFields(type: MenuType, options: MenuFieldOptions = {}) {
  const title = titles[type]
  const fields = {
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
    basicSection: { label: '基础定义', key: 'basicSection', type: 'tab', span: 24 },
    behaviorSection: { label: '页面行为', key: 'behaviorSection', type: 'tab', span: 24 },
    keepAlive: { label: '页面缓存', key: 'keepAlive', type: 'switch', span: options.switchSpan },
    fixedTab: { label: '固定标签', key: 'fixedTab', type: 'switch', span: options.switchSpan },
    enabled: { label: '是否启用', key: 'isEnable', type: 'switch', span: options.switchSpan },
    hidden: { label: '隐藏菜单', key: 'isHide', type: 'switch', span: options.switchSpan }
  } satisfies Record<string, FormItem>

  // Route identity can be server-owned while the label, icon and order remain editable.
  const route = options.route
  const folder = type === 'folder'
  const readonly = route?.readonly === true
  const definition: FormItem[] = [
    {
      label: '父级菜单',
      key: 'parentId',
      type: 'treeSelect',
      description:
        readonly || route?.identityLocked
          ? undefined
          : '移到其他应用目录时，当前菜单及其下级会自动归属该应用。',
      props: {
        clearable: !readonly,
        filterable: true,
        disabled: readonly || route?.identityLocked,
        placeholder: readonly || route?.identityLocked ? '顶级菜单' : '不选择则创建为顶级菜单',
        checkStrictly: true,
        onChange: route?.onParentChange,
        data: route?.parents,
        props: {
          label: route?.parentLabel ?? ((row: AppRouteRecord) => row.meta.title),
          value: 'id'
        }
      }
    },
    fields.title,
    {
      label: '权限标识',
      key: 'name',
      type: 'input',
      props: {
        readonly: readonly || route?.identityLocked,
        placeholder: folder ? '如：System' : '如：User'
      }
    },
    {
      label: '路由地址',
      help:
        route?.pathHelp ??
        (readonly
          ? '页面的访问地址。移动菜单时，已有链接仍可访问。'
          : '以 / 开头的绝对路径会保留原访问地址，移动菜单层级也不会改变网址。\n相对路径会接在父级路径后（如 console、user）。'),
      key: 'path',
      type: 'input',
      props: { readonly, placeholder: '如：/dashboard 或 console' }
    },
    {
      label: '组件路径',
      help:
        route?.componentHelp ??
        (readonly
          ? '目录使用布局组件。页面按应用编码和视图目录动态加载。'
          : '一级父级菜单：填写 /index/index\n具体页面：填写组件路径（如 /system/user）'),
      key: 'component',
      type: 'input',
      props: {
        disabled: folder,
        readonly,
        placeholder: folder ? '一级父级菜单固定为 /index/index' : '如：/system/user 或留空'
      }
    },
    fields.icon,
    fields.sort
  ]
  return { ...fields, definition }
}

interface MenuEditorOptions extends MenuFieldOptions {
  applications?: FormItem['options']
  onTypeChange?: (value: string | number | boolean | undefined) => void
  disabled?: string[]
  common?: FormItem[]
}

interface MenuEditorModel {
  type: MenuType
  id?: string
  name: string
  parentId?: string | null
}

/** Both hosts use the same fields, tabs and ordering. The model declares supported capabilities. */
export function createMenuEditorItems(
  model: MenuEditorModel,
  options: MenuEditorOptions = {}
): FormItem[] {
  const { switchSpan } = options
  const fields = createMenuFields(model.type, options)
  function schema(): FormItem[] {
    const baseItems: FormItem[] = [
      {
        key: 'appCode',
        label: '所属应用',
        type: 'select',
        options: options.applications,
        hidden: !!model.parentId || model.type === 'button',
        props: {
          filterable: true,
          placeholder: '选择顶级菜单所属应用',
          disabled: ['System', 'Dashboard'].includes(model.name)
        },
        formItemProps: {
          rules: [{ required: true, message: '请选择所属应用', trigger: 'change' }]
        },
        description: options.disabled?.includes('appCode')
          ? undefined
          : '下级菜单和按钮自动继承。调整归属会保留原网址和角色授权。'
      },
      {
        ...fields.type,
        span: options.common?.length ? undefined : fields.type.span,
        description: model.id
          ? '菜单类型创建后不建议变更，避免影响现有路由和授权。'
          : '请选择目录、菜单或按钮权限。按钮权限需挂在具体菜单下。',
        props: {
          disabled: !!model.id,
          validateEvent: false,
          onChange: options.onTypeChange
        }
      },
      ...(options.common ?? [])
    ]
    const mobileVisibilityItem = {
      label: '移动端显示',
      key: 'mobileVisible',
      type: 'switch' as const,
      span: switchSpan,
      help:
        model.type === 'folder'
          ? '关闭后，本目录下所有入口都从移动工作台隐藏。不会改动网页导航或角色授权。'
          : '控制是否出现在移动工作台。不改动网页导航、角色授权，也不会自动开通移动页面。'
    }
    if (['folder'].includes(model.type)) {
      return [
        ...baseItems,
        ...fields.definition,
        {
          label: '文本徽章',
          key: 'showTextBadge',
          type: 'input',
          props: { placeholder: '如：New、Hot' }
        },
        fields.enabled,
        fields.hidden,
        mobileVisibilityItem,
        { label: '显示徽章', key: 'showBadge', type: 'switch', span: switchSpan }
      ]
    }
    if (['menu'].includes(model.type)) {
      return [
        ...baseItems,
        fields.basicSection,
        ...fields.definition,
        {
          label: '外部链接',
          key: 'link',
          type: 'input',
          props: { placeholder: '如：https://www.example.com' }
        },
        {
          label: '文本徽章',
          key: 'showTextBadge',
          type: 'input',
          props: { placeholder: '如：New、Hot' }
        },
        {
          label: '激活路径',
          help: '用于详情页等隐藏菜单，指定高亮显示的父级菜单路径\n例如：用户详情页高亮显示父级菜单。',
          key: 'activePath',
          type: 'input',
          props: { placeholder: '如：/system/user' }
        },
        fields.behaviorSection,
        fields.enabled,
        fields.keepAlive,
        fields.hidden,
        mobileVisibilityItem,
        {
          label: '移动端排序',
          key: 'mobileOrderInput',
          type: 'input',
          span: 24,
          help: '仅影响移动工作台，数字越小越靠前。留空按流程排序。',
          props: {
            placeholder: '留空按流程排序',
            inputmode: 'numeric',
            maxlength: 5,
            clearable: true
          }
        },
        { label: '是否内嵌', key: 'isIframe', type: 'switch', span: switchSpan },
        { label: '显示徽章', key: 'showBadge', type: 'switch', span: switchSpan },
        fields.fixedTab,
        { label: '标签隐藏', key: 'isHideTab', type: 'switch', span: switchSpan },
        { label: '全屏页面', key: 'isFullPage', type: 'switch', span: switchSpan }
      ]
    } else {
      return [
        ...baseItems,
        { label: '权限定义', key: 'permissionSection', type: 'divider', span: 24 },
        fields.title,
        {
          label: '权限标识',
          key: 'name',
          type: 'input',
          props: { placeholder: '如：System:User:Add' },
          description: '建议采用“模块:资源:动作”的稳定命名方式。'
        },
        fields.sort
      ]
    }
  }
  return schema()
    .filter(
      (item) => item.type === 'divider' || item.type === 'tab' || Object.hasOwn(model, item.key)
    )
    .map((item) =>
      options.disabled?.includes(item.key)
        ? { ...item, props: { ...item.props, disabled: true } }
        : item
    )
}
