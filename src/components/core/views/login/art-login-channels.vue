<template>
  <div v-if="channels.length" class="auth-channels">
    <div class="auth-channels__divider"><span>其他方式</span></div>
    <ElScrollbar class="auth-channels__scrollbar" :max-height="94">
      <div class="auth-channels__icons" role="group" :aria-label="label">
        <ArtTooltip
          v-for="channel in channels"
          :key="channel.key"
          :content="`${channel.label}登录`"
          placement="top"
          effect="dark"
          popper-class="auth-channel-tooltip"
          :show-after="240"
          :hide-after="0"
          :disabled="Boolean(loadingKey)"
        >
          <ArtIconButton
            class="auth-channels__button"
            :class="`is-${channel.key}`"
            :icon="channel.icon"
            :label="`使用${channel.label}登录`"
            :loading="loadingKey === channel.key"
            :disabled="Boolean(loadingKey || disabled)"
            @click="emit('select', channel)"
          />
        </ArtTooltip>
      </div>
    </ElScrollbar>
    <p class="auth-channels__hint">{{ hint }}</p>
  </div>
</template>
<script setup lang="ts" generic="T extends { key: string; label: string; icon: string }">
  import ArtIconButton from '@/components/core/widget/art-icon-button/index.vue'
  withDefaults(
    defineProps<{
      channels: readonly T[]
      hint?: string
      label?: string
      disabled?: boolean
      loadingKey?: string
    }>(),
    {
      label: '第三方登录方式',
      hint: '首次使用需先在个人中心绑定'
    }
  )
  const emit = defineEmits<{ select: [channel: T] }>()
</script>
<style lang="scss">
  .auth-channel-tooltip.el-popper.is-dark {
    padding: 7px 10px;
    font-size: 12px;
    line-height: 16px;
    color: #fff;
    background: rgb(31 33 47 / 96%);
    border: 1px solid rgb(255 255 255 / 8%);
    border-radius: var(--art-surface-radius);
    box-shadow: 0 8px 24px rgb(15 18 32 / 18%);
  }
</style>
