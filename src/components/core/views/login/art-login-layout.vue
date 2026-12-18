<template>
  <div class="auth-page auth-login-page">
    <LoginLeftView :vision="vision" />
    <div class="auth-page__panel">
      <AuthTopBar />
      <div class="auth-right-wrap">
        <div class="form">
          <div class="form__eyebrow">
            <span><ArtSvgIcon icon="ri:shield-check-line" /></span>
            {{ eyebrow }}
          </div>
          <h3 class="title">{{ title }}</h3>
          <p class="sub-title">{{ subtitle }}</p>
          <slot />
          <div class="form__trust">
            <span class="art-icon-label"><ArtSvgIcon icon="ri:lock-line" /> TLS 安全连接</span>
            <i />
            <span>{{ securityLabel }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import '@/views/auth/login/style.css'
  import LoginLeftView from './login-left-view.vue'
  import AuthTopBar from './auth-top-bar.vue'
  import type { LoginVision } from './login-vision'
  withDefaults(
    defineProps<{
      title: string
      subtitle: string
      eyebrow?: string
      securityLabel?: string
      vision?: LoginVision
    }>(),
    { eyebrow: '安全工作区', securityLabel: '企业级权限隔离' }
  )
</script>
