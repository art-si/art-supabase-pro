<template>
  <ArtDialog ref="dialog" :confirm-disabled="!valid">
    <div class="flex flex-col gap-3">
      <ElAlert v-if="hint" :title="hint" type="info" :closable="false" show-icon />
      <ArtForm v-model="record" :items="fields" :span="24" label-position="top" root-class="p-0!" />
      <slot />
      <ElAlert v-if="error" :title="error" type="error" :closable="false" show-icon />
    </div>
  </ArtDialog>
</template>

<script setup lang="ts">
  import type { ArtDialogExpose } from '@/components/core/dialogs/art-dialog/types'
  import type { FormItem } from '@/components/core/forms/art-form/index.vue'
  defineProps<{ fields: FormItem[]; valid: boolean; hint?: string; error?: string }>()
  const record = defineModel<Record<string, unknown>>({ required: true })
  const dialog = ref<ArtDialogExpose>()
  defineExpose({
    handleOpen: (...args: Parameters<ArtDialogExpose['handleOpen']>) =>
      dialog.value?.handleOpen(...args),
    handleClose: () => dialog.value?.handleClose()
  })
</script>
