<template>
  <div class="user-center art-full-height">
    <div class="user-center__layout">
      <aside class="user-center__profile art-card-xs">
        <div class="user-center__profile-hero">
          <div class="user-center__profile-glow" aria-hidden="true"></div>
          <div class="user-center__avatar-wrap">
            <ElAvatar :size="88" :src="avatar || defaultAvatar" :alt="`${displayName}的头像`">
              {{ Array.from(displayName || '')[0]?.toUpperCase() || 'U' }}
            </ElAvatar>
            <span class="user-center__online-dot" aria-label="当前在线"></span>
          </div>
          <h1 :title="displayName">{{ displayName }}</h1>
          <p v-if="accountName" class="user-center__account-name" :title="accountName"
            >@{{ accountName }}</p
          >
          <div class="user-center__profile-tags">
            <span class="art-icon-label"><ArtSvgIcon icon="ri:shield-check-line" />当前登录</span>
            <span v-if="organization" class="art-icon-label" :title="organization"
              ><ArtSvgIcon icon="ri:building-4-line" />{{ organization }}</span
            >
          </div>
        </div>

        <section v-if="completion != null" class="user-center__completion" aria-label="资料完整度">
          <div class="user-center__completion-head">
            <div>
              <strong>资料完整度</strong>
              <p v-if="completionHint">{{ completionHint }}</p>
            </div>
            <span>{{ completion }}%</span>
          </div>
          <ElProgress
            :percentage="completion"
            :stroke-width="7"
            :show-text="false"
            :status="completion === 100 ? 'success' : undefined"
          />
        </section>

        <section v-if="summary?.length" class="user-center__account-summary">
          <ArtSectionTitle :show-line="false">账户摘要</ArtSectionTitle>
          <ul>
            <li v-for="item in summary" :key="item.label">
              <span class="user-center__summary-icon" aria-hidden="true">
                <ArtSvgIcon :icon="item.icon" />
              </span>
              <div>
                <small>{{ item.label }}</small>
                <span :class="{ 'is-placeholder': item.placeholder }" :title="item.value">
                  {{ item.value }}
                </span>
              </div>
            </li>
          </ul>
        </section>
      </aside>

      <main class="user-center__settings art-card-xs">
        <header class="user-center__settings-header">
          <div class="user-center__settings-title">
            <span aria-hidden="true"><ArtSvgIcon icon="ri:user-settings-line" /></span>
            <div>
              <p>ACCOUNT SETTINGS</p>
              <h2>账户设置</h2>
              <small>维护个人资料与登录凭据，让账户信息保持准确和安全。</small>
            </div>
          </div>
          <div class="user-center__security-badge">
            <ArtSvgIcon icon="ri:verified-badge-line" />
            安全可控
          </div>
        </header>

        <ElTabs v-if="tabs?.length" v-model="activeTab" class="user-center__tabs">
          <ElTabPane v-for="tab in tabs" :key="tab.name" :name="tab.name">
            <template #label>
              <span class="user-center__tab-label">
                <ArtSvgIcon :icon="tab.icon" />
                {{ tab.label }}
              </span>
            </template>
            <slot :name="tab.name" />
          </ElTabPane>
        </ElTabs>
        <slot v-else />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtSectionTitle from '@/components/core/surfaces/art-section-title/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import defaultAvatar from '@imgs/user/avatar.webp'

  export interface AccountSummaryItem {
    label: string
    value: string
    icon: string
    placeholder?: boolean
  }
  defineProps<{
    displayName: string
    accountName?: string
    avatar?: string | null
    organization?: string
    completion?: number
    completionHint?: string
    summary?: readonly AccountSummaryItem[]
    tabs?: readonly { name: string; label: string; icon: string }[]
  }>()
  const activeTab = defineModel<string>()
</script>

<style scoped lang="scss">
  .user-center {
    min-width: 0;
    padding: 16px;

    &__layout {
      display: grid;
      grid-template-columns: minmax(288px, 328px) minmax(0, 1fr);
      gap: 16px;
      width: 100%;
      max-width: 1480px;
      margin: 0 auto;
    }

    &__profile {
      align-self: start;
      min-width: 0;
      overflow: hidden;
    }

    &__profile-hero {
      position: relative;
      padding: 36px 24px 26px;
      overflow: hidden;
      text-align: center;
      background:
        linear-gradient(145deg, var(--el-color-primary-light-9), transparent 72%),
        var(--default-box-color);
      border-bottom: 1px solid var(--el-border-color-lighter);

      h1 {
        position: relative;
        margin: 16px 0 0;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 22px;
        font-weight: 650;
        line-height: 30px;
        color: var(--el-text-color-primary);
        white-space: nowrap;
      }
    }

    &__profile-glow {
      position: absolute;
      top: -96px;
      right: -72px;
      width: 210px;
      height: 210px;
      pointer-events: none;
      background: var(--el-color-primary-light-8);
      border-radius: 50%;
      opacity: 0.5;
      filter: blur(12px);
    }

    &__avatar-wrap {
      position: relative;
      display: inline-flex;
      padding: 4px;
      background: var(--default-box-color);
      border: 1px solid var(--el-border-color-lighter);
      border-radius: 50%;
      box-shadow: var(--art-surface-shadow);

      :deep(.el-avatar) {
        font-size: 24px;
        font-weight: 700;
        color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
      }
    }

    &__online-dot {
      position: absolute;
      right: 7px;
      bottom: 7px;
      width: 14px;
      height: 14px;
      background: var(--el-color-success);
      border: 3px solid var(--default-box-color);
      border-radius: 50%;
    }

    &__account-name {
      position: relative;
      margin: 2px 0 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 13px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }

    &__profile-tags {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
      margin-top: 18px;

      span {
        display: inline-flex;
        gap: 5px;
        align-items: center;
        max-width: 100%;
        padding: 5px 9px;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 12px;
        color: var(--el-text-color-regular);
        white-space: nowrap;
        background: color-mix(in srgb, var(--default-box-color) 82%, transparent);
        border: 1px solid var(--el-border-color-lighter);
        border-radius: 999px;
      }
    }

    &__completion {
      padding: 20px 22px;
      border-bottom: 1px solid var(--el-border-color-lighter);
    }

    &__completion-head {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      justify-content: space-between;
      margin-bottom: 12px;

      strong {
        font-size: 14px;
        color: var(--el-text-color-primary);
      }

      p {
        margin: 3px 0 0;
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }

      > span {
        flex: none;
        font-size: 18px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--el-color-primary);
      }
    }

    &__account-summary {
      padding: 18px 22px 22px;

      ul {
        display: grid;
        gap: 14px;
        padding: 0;
        margin: 0;
        list-style: none;
      }

      li {
        display: flex;
        gap: 11px;
        align-items: center;
        min-width: 0;

        > div {
          display: grid;
          gap: 1px;
          min-width: 0;

          small {
            font-size: 11px;
            color: var(--el-text-color-secondary);
          }

          span {
            overflow: hidden;
            text-overflow: ellipsis;
            font-size: 13px;
            color: var(--el-text-color-primary);
            white-space: nowrap;

            &.is-placeholder {
              color: var(--el-text-color-placeholder);
            }
          }
        }
      }
    }

    &__summary-icon {
      display: grid;
      flex: 0 0 34px;
      place-items: center;
      width: 34px;
      height: 34px;
      font-size: 16px;
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
      border: 1px solid var(--el-color-primary-light-8);
      border-radius: var(--art-control-radius);
    }

    &__settings {
      min-width: 0;
      overflow: hidden;
    }

    &__settings-header {
      display: flex;
      gap: 20px;
      align-items: center;
      justify-content: space-between;
      min-width: 0;
      padding: 24px 26px;
      background: linear-gradient(110deg, var(--el-color-primary-light-9), transparent 62%);
      border-bottom: 1px solid var(--el-border-color-lighter);
    }

    &__settings-title {
      display: flex;
      gap: 14px;
      align-items: center;
      min-width: 0;

      > span {
        display: grid;
        flex: 0 0 48px;
        place-items: center;
        width: 48px;
        height: 48px;
        font-size: 23px;
        color: var(--el-color-primary);
        background: var(--default-box-color);
        border: 1px solid var(--el-color-primary-light-7);
        border-radius: var(--custom-radius);
        box-shadow: var(--art-surface-shadow);
      }

      > div {
        min-width: 0;
      }

      p,
      h2,
      small {
        margin: 0;
      }

      p {
        font-size: 11px;
        font-weight: 700;
        color: var(--el-color-primary);
        letter-spacing: 0.12em;
      }

      h2 {
        margin-top: 2px;
        font-size: 22px;
        line-height: 30px;
        color: var(--el-text-color-primary);
      }

      small {
        display: block;
        margin-top: 2px;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 13px;
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }
    }

    &__security-badge {
      display: inline-flex;
      flex: none;
      gap: 6px;
      align-items: center;
      padding: 6px 10px;
      font-size: 12px;
      color: var(--el-color-success-dark-2);
      background: var(--el-color-success-light-9);
      border: 1px solid var(--el-color-success-light-7);
      border-radius: 999px;
    }

    &__tabs {
      :deep(.el-tabs__header) {
        padding: 0 26px;
        margin: 0;
        border-bottom: 1px solid var(--el-border-color-lighter);
      }

      :deep(.el-tabs__nav-wrap::after) {
        display: none;
      }

      :deep(.el-tabs__item) {
        height: 52px;
        padding: 0 20px;
        font-weight: 500;
      }
    }

    &__tab-label {
      display: inline-flex;
      gap: 7px;
      align-items: center;
    }

    @media (width <= 1100px) {
      padding: 12px;

      &__layout {
        grid-template-columns: 280px minmax(0, 1fr);
        gap: 12px;
      }

      &__settings-header {
        padding-right: 20px;
        padding-left: 20px;
      }
    }

    @media (width <= 820px) {
      &__layout {
        grid-template-columns: minmax(0, 1fr);
      }

      &__account-summary ul {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (width <= 600px) {
      padding: 8px;

      &__settings-header {
        flex-direction: column;
        align-items: flex-start;
        padding: 18px 16px 22px;
      }

      &__settings-title {
        align-items: flex-start;

        small {
          white-space: normal;
        }
      }

      &__security-badge {
        margin-left: 62px;
      }

      &__tabs :deep(.el-tabs__header) {
        padding: 0 16px;
      }

      &__account-summary ul {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
</style>
