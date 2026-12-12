<template>
  <ElDropdown
    v-if="switcherEntries.length"
    :max-height="'min(75vh, 680px)'"
    trigger="click"
    placement="bottom-end"
    @visible-change="onVisible"
    @command="switchApplication"
  >
    <button class="application-switcher" type="button" aria-label="切换业务应用">
      <ArtSvgIcon icon="ri:apps-2-line" />
      <span class="max-w-28 truncate" :title="activeLabel">{{ activeLabel }}</span>
      <ArtSvgIcon class="application-switcher__arrow" icon="ri:arrow-down-s-line" />
    </button>

    <template #dropdown>
      <ElDropdownMenu class="application-switcher__menu" :class="{ 'is-refreshing': refreshing }">
        <ElDropdownItem
          v-for="application in switcherEntries"
          :key="application.code"
          :command="application.code"
          :disabled="application.code === activeApplicationCode || application.available === false"
        >
          <span class="application-switcher__item-icon">
            <img
              v-if="application.iconUrl"
              :src="application.iconUrl"
              width="24"
              height="24"
              alt=""
              class="rounded object-contain"
            />
            <ArtSvgIcon
              v-else
              :icon="application.icon || 'ri:apps-line'"
              :style="{ color: application.themeColor || undefined }"
            />
          </span>
          <span class="application-switcher__item-copy">
            <strong :title="displayName(application)">{{ displayName(application) }}</strong>
            <small>{{
              application.available === false
                ? '暂未开放'
                : application.description || application.shortName
            }}</small>
          </span>
          <ArtSvgIcon
            v-if="application.code === activeApplicationCode"
            icon="ri:check-line"
            class="application-switcher__check"
          />
        </ElDropdownItem>
      </ElDropdownMenu>
    </template>
  </ElDropdown>
</template>

<script setup lang="ts">
  import { useMenuStore } from '@/store/modules/menu'
  import { currentApplication } from '@/config/application'
  import type { AccessibleApplication } from '@/api/system-manage/application-access'
  import { navigateToApplication } from '@/utils/application-navigation'
  import { refreshApplicationDirectory } from '@/router/core/refresh-applications'
  import { notifyFriendlyError } from '@/hooks/core/useArtFeedback'

  defineOptions({ name: 'ArtApplicationSwitcher' })
  const route = useRoute()
  const menuStore = useMenuStore()
  const refreshing = ref(false)
  const activeApplicationCode = computed(() => route.meta.appCode || currentApplication.code)
  const switcherEntries = computed(() =>
    menuStore.applications.filter((item) => item.visible !== false)
  )
  const activeLabel = computed(
    () =>
      menuStore.applications.find((item) => item.code === activeApplicationCode.value)?.shortName ||
      String(activeApplicationCode.value).toUpperCase()
  )
  function displayName(app: AccessibleApplication) {
    return app.shortName && !app.name.startsWith(app.shortName)
      ? app.shortName + ' ' + app.name
      : app.name
  }
  async function onVisible(open: boolean) {
    if (!open || refreshing.value) return
    refreshing.value = true
    try {
      await refreshApplicationDirectory()
    } catch (cause) {
      notifyFriendlyError(cause, '应用目录加载失败，请重新打开后重试')
    } finally {
      refreshing.value = false
    }
  }
  async function switchApplication(code: string) {
    if (code === activeApplicationCode.value) return
    try {
      await navigateToApplication(code)
    } catch (cause) {
      notifyFriendlyError(cause, '业务应用切换失败，请检查入口或菜单权限后重试')
    }
  }
</script>

<style scoped lang="scss">
  .application-switcher {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    min-height: 36px;
    padding: 0 10px;
    margin-right: 8px;
    color: var(--art-gray-700);
    cursor: pointer;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-surface-radius);
    transition:
      border-color 0.2s ease,
      color 0.2s ease;

    &:hover,
    &:focus-visible {
      color: var(--main-color);
      outline: none;
      border-color: color-mix(in srgb, var(--main-color) 45%, transparent);
    }

    &__arrow {
      color: var(--art-gray-500);
    }
  }

  .application-switcher__menu {
    width: min(360px, calc(100vw - 24px));

    :deep(.el-dropdown-menu__item) {
      display: grid;
      grid-template-columns: 34px minmax(0, 1fr) 20px;
      gap: 10px;
      align-items: center;
      min-height: 60px;
    }
  }

  .application-switcher__menu {
    &.is-refreshing {
      cursor: progress;
    }
  }

  .application-switcher__item-icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    color: var(--main-color);
    background: color-mix(in srgb, var(--main-color) 10%, transparent);
    border-radius: var(--art-surface-radius);
  }

  .application-switcher__item-copy {
    display: grid;
    min-width: 0;

    strong,
    small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    strong {
      font-size: 13px;
      font-weight: 600;
    }

    small {
      margin-top: 2px;
      font-size: 11px;
      color: var(--art-gray-500);
    }
  }

  .application-switcher__check {
    color: var(--main-color);
  }

  @media (width <= 640px) {
    .application-switcher {
      justify-content: center;
      width: 36px;
      padding: 0;

      span,
      &__arrow {
        display: none;
      }
    }
  }
</style>
