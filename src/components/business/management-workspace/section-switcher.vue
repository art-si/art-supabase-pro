<template>
  <ElSelect
    v-if="narrow"
    :model-value="modelValue"
    :aria-label="label"
    class="w-full"
    @change="select"
  >
    <ElOption v-for="item in options" :key="item.value" :label="item.label" :value="item.value">
      <span class="art-icon-label"><ArtSvgIcon :icon="item.icon" />{{ item.label }}</span>
    </ElOption>
  </ElSelect>
  <ElSegmented
    v-else
    :model-value="modelValue"
    :options="options"
    :aria-label="label"
    class="max-w-full"
    @change="select"
  >
    <template #default="{ item }">
      <span class="art-icon-label whitespace-nowrap">
        <ArtSvgIcon :icon="item.icon" />{{ item.label }}
      </span>
    </template>
  </ElSegmented>
</template>
<script setup lang="ts">
  import { useMediaQuery } from '@vueuse/core'
  const props = defineProps<{
    label: string
    modelValue: string
    options: { value: string; label: string; icon: string }[]
  }>()
  const emit = defineEmits<{ 'update:modelValue': [key: string] }>()
  const narrow = useMediaQuery('(max-width: 900px)')
  function select(key: string | number | boolean) {
    if (typeof key === 'string' && props.options.some((item) => item.value === key))
      emit('update:modelValue', key)
  }
</script>
