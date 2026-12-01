<!-- 左侧菜单 或 双列菜单 -->
<template>
  <div
    class="layout-sidebar"
    v-if="showLeftMenu || isDualMenu"
    :class="{
      'no-border': menuList.length === 0,
      'layout-sidebar--header-left': isHeaderLeftMenu
    }"
  >
    <!-- 双列菜单（左侧） -->
    <div
      v-if="isDualMenu"
      class="dual-menu-left"
      :style="{ width: dualMenuShowText ? '80px' : '64px', background: getMenuTheme.background }"
    >
      <button type="button" class="dual-menu-home" aria-label="返回首页" @click="navigateToHome">
        <ArtLogo class="logo" />
      </button>

      <ElScrollbar style="height: calc(100% - 135px)">
        <ul>
          <li v-for="menu in firstLevelMenus" :key="menu.path">
            <ArtTooltip
              class="box-item"
              effect="dark"
              :content="formatMenuTitle(menu.meta.title)"
              placement="right"
              :offset="15"
              :hide-after="0"
              :disabled="dualMenuShowText"
            >
              <button
                type="button"
                class="dual-menu-item"
                :class="{
                  'is-active': isFirstLevelMenuActive(menu)
                }"
                :aria-current="isFirstLevelMenuActive(menu) ? 'page' : undefined"
                :aria-label="formatMenuTitle(menu.meta.title)"
                :style="{
                  height: dualMenuShowText ? '60px' : '46px'
                }"
                @click="startMenuJump(menu, true)"
              >
                <ArtSvgIcon
                  class="menu-icon text-g-700 dark:text-g-800"
                  :icon="menu.meta.icon"
                  :style="{
                    marginBottom: dualMenuShowText ? '5px' : '0'
                  }"
                />
                <span v-if="dualMenuShowText" class="text-md text-g-700">
                  {{ formatMenuTitle(menu.meta.title) }}
                </span>
                <div v-if="menu.meta.showBadge" class="art-badge art-badge-dual" />
              </button>
            </ArtTooltip>
          </li>
        </ul>
      </ElScrollbar>

      <ArtIconButton
        class="switch-btn size-10"
        icon="ri:arrow-left-right-fill"
        label="切换双栏菜单显示模式"
        @click="toggleDualMenuMode"
      />
    </div>

    <!-- 左侧菜单 || 双列菜单（右侧） -->
    <div
      v-show="menuList.length > 0"
      class="menu-left"
      :class="`menu-left-${getMenuTheme.theme} menu-left-${!menuOpen ? 'close' : 'open'}`"
      :style="{ background: getMenuTheme.background }"
    >
      <!-- Logo、系统名称 -->
      <button
        v-if="!isHeaderLeftMenu"
        type="button"
        class="header"
        aria-label="返回首页"
        @click="navigateToHome"
        :style="{
          background: getMenuTheme.background
        }"
      >
        <ArtLogo
          v-if="!isDualMenu || menuOpen"
          class="logo"
          :variant="isDualMenu ? 'wordmark' : menuOpen ? 'full' : 'mark'"
          :dark="getMenuTheme.theme === MenuThemeEnum.DARK"
        />
      </button>
      <ElScrollbar
        class="menu-scrollbar"
        :class="{ 'menu-scrollbar--dual-collapsed': isDualMenu && !menuOpen }"
      >
        <ElMenu
          class="sidebar-menu"
          :class="'el-menu-' + getMenuTheme.theme"
          :collapse="!menuOpen"
          :default-active="routerPath"
          :text-color="getMenuTheme.textColor"
          :unique-opened="uniqueOpened"
          :background-color="getMenuTheme.background"
          :popper-class="`menu-left-popper menu-left-${getMenuTheme.theme}-popper`"
          :show-timeout="50"
          :hide-timeout="50"
        >
          <SidebarSubmenu :list="menuList" :theme="getMenuTheme" @close="handleMenuClose" />
        </ElMenu>
      </ElScrollbar>

      <button
        type="button"
        aria-label="切换侧边菜单"
        class="menu-model"
        :disabled="!menuOpen"
        @click="toggleMenuVisibility"
      ></button>
    </div>

    <button
      v-if="isDualMenu && menuList.length > 0"
      type="button"
      class="dual-menu-collapse-btn"
      :aria-label="dualMenuToggleLabel"
      :title="dualMenuToggleLabel"
      :aria-expanded="menuOpen"
      @click="toggleMenuVisibility"
    >
      <ArtSvgIcon :icon="menuOpen ? 'ri:arrow-left-wide-fill' : 'ri:arrow-right-wide-fill'" />
    </button>
  </div>
</template>

<script setup lang="ts">
  import { useSettingStore } from '@/store/modules/setting'
  import { MenuThemeEnum, MenuTypeEnum, MenuWidth } from '@/enums/app-enum'
  import { useMenuStore } from '@/store/modules/menu'
  import { isIframe, startMenuJump } from '@/utils/navigation'
  import { resolveMenuRootPath } from '@/utils/navigation/route'
  import { formatMenuTitle } from '@/utils/router'
  import SidebarSubmenu from './widget/sidebar-submenu.vue'
  import { useCommon } from '@/hooks/core/useCommon'
  import { useMediaQuery } from '@vueuse/core'
  import type { AppRouteRecord } from '@/types/router'

  defineOptions({ name: 'ArtSidebarMenu' })

  const route = useRoute()
  const router = useRouter()
  const settingStore = useSettingStore()
  const menuStore = useMenuStore()

  const { getMenuOpenWidth, menuType, uniqueOpened, dualMenuShowText, menuOpen, getMenuTheme } =
    storeToRefs(settingStore)

  // 菜单类型判断
  const isTopLeftMenu = computed(() => menuType.value === MenuTypeEnum.TOP_LEFT)
  const isHeaderLeftMenu = computed(() => menuType.value === MenuTypeEnum.HEADER_LEFT)
  const showLeftMenu = computed(
    () =>
      menuType.value === MenuTypeEnum.LEFT ||
      menuType.value === MenuTypeEnum.HEADER_LEFT ||
      menuType.value === MenuTypeEnum.TOP_LEFT
  )
  const isDualMenu = computed(() => menuType.value === MenuTypeEnum.DUAL_MENU)
  const dualMenuToggleLabel = computed(() => (menuOpen.value ? '收起侧边菜单' : '展开侧边菜单'))

  const isMobileScreen = useMediaQuery('(max-width: 800px)')

  // 路由相关
  const firstLevelMenuPath = computed(() => resolveMenuRootPath(route.matched, route.path))
  const routerPath = computed(() => String(route.meta.activePath || route.path))

  // 菜单数据
  const firstLevelMenus = computed(() => menuStore.menuList.filter((menu) => !menu.meta.isHide))

  const isFirstLevelMenuActive = (menu: AppRouteRecord): boolean => {
    return menu.meta.isFirstLevel
      ? menu.path === route.path
      : menu.path === firstLevelMenuPath.value
  }

  const menuList = computed(() => {
    const allMenus = menuStore.menuList
    // 如果不是顶部左侧菜单或双列菜单，直接返回完整菜单列表
    if (!isTopLeftMenu.value && !isDualMenu.value) {
      return allMenus
    }

    // 处理 iframe 路径
    if (isIframe(route.path)) {
      return findIframeMenuList(route.path, allMenus)
    }

    // 处理一级菜单
    if (route.meta.isFirstLevel) {
      return []
    }

    // 返回当前顶级路径对应的子菜单
    const currentTopPath = firstLevelMenuPath.value
    const currentMenu = allMenus.find((menu) => menu.path === currentTopPath)
    return currentMenu?.children ?? []
  })

  /**
   * 查找 iframe 对应的二级菜单列表
   */
  const findIframeMenuList = (
    currentPath: string,
    menuList: AppRouteRecord[]
  ): AppRouteRecord[] => {
    const hasPath = (items: AppRouteRecord[]): boolean =>
      items.some(({ path, children }) => path === currentPath || (children && hasPath(children)))

    return menuList.find(({ children }) => children && hasPath(children))?.children ?? []
  }

  const { homePath } = useCommon()

  /**
   * 导航到首页
   */
  const navigateToHome = (): void => {
    router.push(homePath.value)
  }

  /**
   * 切换菜单显示/隐藏
   */
  const toggleMenuVisibility = (): void => {
    settingStore.rememberLocalAppearance()
    settingStore.setMenuOpen(!menuOpen.value)
  }

  /**
   * 处理菜单关闭（来自子组件）
   */
  const handleMenuClose = (): void => {
    if (isMobileScreen.value) settingStore.setMenuOpen(false)
  }

  /**
   * 切换双列菜单模式
   */
  const toggleDualMenuMode = (): void => {
    settingStore.rememberLocalAppearance()
    settingStore.setDualMenuShowText(!dualMenuShowText.value)
  }

  /**
   * 监听窗口尺寸变化，自动处理移动端菜单
   */
  watch(
    isMobileScreen,
    (isMobile) => {
      if (isMobile) settingStore.setMenuOpen(false)
    },
    { immediate: true }
  )
</script>

<style lang="scss" scoped>
  @use './style';

  .sidebar-menu {
    width: v-bind('getMenuOpenWidth');

    &.el-menu--collapse {
      width: v-bind('MenuWidth.CLOSE');
    }
  }
</style>

<style lang="scss">
  @use './theme';
</style>
