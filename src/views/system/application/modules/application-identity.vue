<template>
  <span class="application-identity">
    <span class="application-identity__icon" :style="{ color: row.themeColor || undefined }">
      <img
        v-if="row.iconUrl && row.iconUrl !== failedImage"
        :src="row.iconUrl"
        width="28"
        height="28"
        alt=""
        @error="failedImage = row.iconUrl"
      />
      <ArtSvgIcon v-else :icon="row.icon || 'ri:apps-line'" />
    </span>
    <span class="grid min-w-0 gap-1 text-left">
      <strong class="truncate font-semibold" :title="row.name">{{ row.name }}</strong>
      <span class="truncate text-xs text-[var(--art-gray-600)]" :title="subtitle">
        {{ subtitle }}
      </span>
    </span>
  </span>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type { ManagedApplication } from '@/api/system-manage/application-registry'

  const props = defineProps<{ row: ManagedApplication }>()
  const failedImage = ref<string | null>(null)
  const subtitle = computed(() => {
    const { shortName, code } = props.row
    return shortName.toLowerCase() === code ? code : shortName + ' · ' + code
  })
</script>

<style scoped lang="scss">
  .application-identity {
    display: flex;
    gap: var(--art-space-3);
    align-items: center;
    min-width: 0;
    font-size: var(--art-font-size-body);
    line-height: 1.3;

    &__icon {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 2.6em;
      height: 2.6em;
      color: var(--theme-color);
      background: color-mix(in srgb, currentcolor 10%, var(--el-bg-color));
      border-radius: var(--el-border-radius-base);

      :deep(.art-svg-icon) {
        font-size: 1.4em;
      }

      img {
        object-fit: contain;
        border-radius: var(--el-border-radius-small);
      }
    }
  }
</style>
