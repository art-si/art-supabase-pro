<!-- 更多按钮 -->
<template>
  <div v-if="authorizedItems.length" class="art-button-more" :data-trigger="resolvedTrigger">
    <ElDropdown :trigger="resolvedTrigger" :persistent="false">
      <slot name="trigger">
        <ArtIconButton icon="ri:more-2-fill" label="更多操作" class="art-button-more__trigger" />
      </slot>
      <template #dropdown>
        <ElDropdownMenu>
          <ElDropdownItem
            v-for="item in authorizedItems"
            :key="`${dropdownItems.inherited.has(item)}:${typeof item.key}:${item.key}`"
            :disabled="item.disabled"
            @click="handleClick(item)"
          >
            <div
              class="art-button-more__item"
              :style="{ color: item.disabled ? undefined : item.color }"
            >
              <ArtSvgIcon
                v-if="item.icon"
                :icon="item.icon"
                :style="{ color: item.disabled ? undefined : item.iconColor }"
              />
              <span>{{ item.label }}</span>
            </div>
          </ElDropdownItem>
        </ElDropdownMenu>
      </template>
    </ElDropdown>
  </div>
</template>

<script setup lang="ts">
  import { useRoute } from 'vue-router'
  import { useMediaQuery } from '@vueuse/core'
  import { useAuth } from '@/hooks/core/useAuth'
  import { useTenantScopeAccessPolicy } from '@/hooks/core/useTenantScopeAccessPolicy'
  import { resolveBusinessButtonPermission } from '@/utils/business-permission'
  import {
    actionIdentity,
    commandIcon,
    isRangeAction,
    tableActionRowKey,
    tableRowCommandsKey
  } from '@/components/core/tables/art-table-query/row-action-context'

  defineOptions({ name: 'ArtButtonMore' })

  const { hasAuth } = useAuth()
  const route = useRoute()
  const { isCrossTenantReadOnly } = useTenantScopeAccessPolicy()

  export interface ButtonMoreItem {
    /** 按钮标识，可用于点击事件 */
    key: string | number
    /** 按钮文本 */
    label: string
    /** 是否禁用 */
    disabled?: boolean
    /** 权限标识 */
    auth?: string
    /** 图标组件 */
    icon?: string
    /** 文本颜色 */
    color?: string
    /** 图标颜色（优先级高于 color） */
    iconColor?: string
  }

  interface Props {
    /** 下拉项列表 */
    list: ButtonMoreItem[] | (() => ButtonMoreItem[])
    /** 整体权限控制 */
    auth?: string
    /** 展开方式；默认在触屏点击，在支持悬停的设备悬停 */
    trigger?: 'hover' | 'click'
  }

  const props = defineProps<Props>()
  const prefersTouch = useMediaQuery('(hover: none), (pointer: coarse)')
  const resolvedTrigger = computed(() => props.trigger ?? (prefersTouch.value ? 'click' : 'hover'))

  const row = inject(tableActionRowKey, undefined)
  const rowCommands = inject(tableRowCommandsKey, undefined)
  const ownItems = computed(() => (typeof props.list === 'function' ? props.list() : props.list))
  const inheritedItems = computed(() => (row?.value ? (rowCommands?.items(row.value) ?? []) : []))
  const dropdownItems = computed(() => {
    const existing = ownItems.value
      .filter((item) => !row?.value || !isRangeAction(item.key, item.label))
      .map((item) => {
        const matching = inheritedItems.value.find(
          (candidate) => actionIdentity(candidate) === actionIdentity(item)
        )
        const destructive = /delete|remove|删除|注销/.test(`${item.key}:${item.label}`)
        return {
          ...item,
          icon:
            commandIcon(item.key, item.label) ??
            matching?.icon ??
            item.icon ??
            'ri:settings-3-line',
          color: destructive ? 'var(--el-color-danger)' : item.color,
          iconColor: destructive ? 'var(--el-color-danger)' : item.iconColor
        }
      })
    const ownIdentities = new Set(existing.map(actionIdentity))
    const inherited = new Set(
      inheritedItems.value.filter((item) => !ownIdentities.has(actionIdentity(item)))
    )
    return { items: [...existing, ...inherited], inherited }
  })

  const resolveItemPermission = (item: ButtonMoreItem): string | undefined =>
    resolveBusinessButtonPermission(route, item.key, item.auth)

  const isItemAuthorized = (item: ButtonMoreItem): boolean => {
    const permission = resolveItemPermission(item)
    return !permission || hasAuth(permission)
  }

  const authorizedItems = computed(() => {
    if (isCrossTenantReadOnly.value || (props.auth && !hasAuth(props.auth))) return []
    return dropdownItems.value.items.filter(isItemAuthorized)
  })

  const emit = defineEmits<{ click: [item: ButtonMoreItem] }>()

  const handleClick = (item: ButtonMoreItem) => {
    if (item.disabled || !authorizedItems.value.includes(item)) return
    if (dropdownItems.value.inherited.has(item)) {
      if (row?.value) void rowCommands?.run(item.key, row.value)
      return
    }
    emit('click', item)
  }
</script>

<style scoped lang="scss">
  .art-button-more {
    display: inline-flex;
    flex: none;
    align-items: center;
    vertical-align: middle;

    :deep(.el-dropdown),
    :deep(.el-tooltip__trigger) {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
    }

    &__trigger {
      width: 32px;
      height: 32px;
      padding: 0;
      font-size: 14px;
      line-height: 1;
      vertical-align: middle;
      background: var(--el-fill-color-light);
    }

    &__item {
      display: inline-flex;
      gap: 8px;
      align-items: center;
      min-width: max-content;
      white-space: nowrap;

      :deep(.art-svg-icon) {
        flex: none;
      }
    }
  }
</style>
