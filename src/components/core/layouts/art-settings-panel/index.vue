<!-- 设置面板 -->
<template>
  <div class="layout-settings">
    <SettingDrawer v-model="showDrawer" @open="handleOpen" @close="handleClose">
      <SettingHeader @close="closeDrawer" />
      <SmartLayoutPresets
        :selected-menu-layout="selectedMenuLayout"
        @select-menu-layout="applyResponsiveMenuLayout"
      />

      <section class="settings-manual">
        <button
          type="button"
          class="settings-manual__toggle"
          :aria-expanded="showManualSettings"
          aria-controls="manual-settings-content"
          @click="toggleManualSettings"
        >
          <span>
            <ArtSvgIcon icon="ri:equalizer-3-line" />
            <strong>精细配置</strong>
            <small>逐项调整主题、导航与页面体验</small>
          </span>
          <ArtSvgIcon
            icon="ri:arrow-down-s-line"
            class="settings-manual__arrow"
            :class="{ 'is-open': showManualSettings }"
          />
        </button>

        <div v-show="showManualSettings" id="manual-settings-content" class="settings-manual__body">
          <ThemeSettings />
          <MenuLayoutSettings />
          <MenuStyleSettings />
          <ColorSettings />
          <BoxStyleSettings />
          <ContainerSettings />
          <BasicSettings />
          <SettingActions
            :selected-menu-layout="selectedMenuLayout"
            @reset-menu-layout="applyResponsiveMenuLayout"
          />
        </div>
      </section>
    </SettingDrawer>
  </div>
</template>

<script setup lang="ts">
  import { useSettingsPanel } from './composables/useSettingsPanel'

  import SettingDrawer from './widget/setting-drawer.vue'
  import SettingHeader from './widget/setting-header.vue'
  import SmartLayoutPresets from './widget/smart-layout-presets.vue'
  import ThemeSettings from './widget/theme-settings.vue'
  import MenuLayoutSettings from './widget/menu-layout-settings.vue'
  import MenuStyleSettings from './widget/menu-style-settings.vue'
  import ColorSettings from './widget/color-settings.vue'
  import BoxStyleSettings from './widget/box-style-settings.vue'
  import ContainerSettings from './widget/container-settings.vue'
  import BasicSettings from './widget/basic-settings.vue'
  import SettingActions from './widget/setting-actions.vue'

  defineOptions({ name: 'ArtSettingsPanel' })

  interface Props {
    /** 是否打开 */
    open?: boolean
  }

  const props = defineProps<Props>()
  const showManualSettings = ref(false)
  async function toggleManualSettings(event: MouseEvent) {
    const button = event.currentTarget
    showManualSettings.value = !showManualSettings.value
    if (
      !showManualSettings.value ||
      !(button instanceof HTMLElement) ||
      !window.matchMedia('(height <= 820px)').matches
    )
      return
    await nextTick()
    button.scrollIntoView({ block: 'start', inline: 'nearest' })
  }

  // 使用设置面板逻辑
  const settingsPanel = useSettingsPanel()
  const { showDrawer, selectedMenuLayout, applyResponsiveMenuLayout } = settingsPanel

  // 获取各种处理器
  const { handleOpen, handleClose, closeDrawer } = settingsPanel.drawerControl
  const { initializeSettings, cleanupSettings } = settingsPanel.useSettingsInitializer()

  // 监听 props 变化
  settingsPanel.usePropsWatcher(props)

  onMounted(() => {
    initializeSettings()
  })

  onUnmounted(() => {
    cleanupSettings()
  })
</script>

<style lang="scss">
  @use './style';

  @media (height <= 820px) {
    .setting-modal .settings-manual__toggle {
      scroll-margin-top: 12px;
    }

    .setting-modal .settings-manual:has(> .settings-manual__toggle[aria-expanded='false']) {
      position: sticky;
      bottom: 12px;
      z-index: 1;
      background: var(--default-box-color);
    }
  }
</style>
