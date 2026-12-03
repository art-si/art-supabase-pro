import { computed, provide, readonly, ref, watch, type InjectionKey, type Ref } from 'vue'
import type { ArtOverlayRequestScope } from '@/hooks/core/useArtOverlay'

export interface ArtFormValidationFocusCapture {
  isCurrent: () => boolean
  markHandled: () => void
}

export interface ArtFormFocusContext {
  focusMode: Readonly<Ref<boolean>>
  registerForm: () => () => void
  captureValidationFocus?: () => ArtFormValidationFocusCapture
}

export const artFormFocusKey: InjectionKey<ArtFormFocusContext> = Symbol('artFormFocus')

export function useArtFormOverlayFocus(
  fullscreen: Readonly<Ref<boolean>>,
  setFullscreen: (value: boolean) => void,
  onChange: (value: boolean) => void,
  captureValidationFocus: ArtFormFocusContext['captureValidationFocus']
) {
  const active = ref(false)
  const isFocusMode = readonly(active)
  const formCount = ref(0)
  const hadFormInSession = ref(false)
  let fullscreenBeforeFocus = false

  provide(artFormFocusKey, {
    focusMode: isFocusMode,
    captureValidationFocus,
    registerForm() {
      formCount.value += 1
      hadFormInSession.value = true
      return () => {
        formCount.value = Math.max(0, formCount.value - 1)
      }
    }
  })

  const focusButtonLabel = computed(() => {
    const mode = formCount.value || hadFormInSession.value ? '专注填单' : '专注模式'
    return `${active.value ? '退出' : '进入'}${mode}`
  })

  function setFocusMode(value: boolean): void {
    if (active.value === value) return
    if (value) fullscreenBeforeFocus = fullscreen.value
    active.value = value
    setFullscreen(value || fullscreenBeforeFocus)
    onChange(value)
  }

  function leaveFocusMode(): void {
    if (!active.value) return
    active.value = false
    onChange(false)
  }

  watch(fullscreen, (value) => {
    if (!value) leaveFocusMode()
  })

  return {
    isFocusMode,
    focusButtonLabel,
    setFocusMode,
    toggleFocusMode: () => setFocusMode(!active.value),
    resetFocusMode() {
      leaveFocusMode()
      fullscreenBeforeFocus = false
      hadFormInSession.value = false
    }
  }
}

/** Keep completed form positioning within its own overlay confirmation. */
export function createArtFormValidationFocusScope(scope: ArtOverlayRequestScope) {
  let confirmationBatch = 0
  let handled: { version: number; batch: number } | undefined
  const isCurrent = (version: number, batch: number): boolean =>
    scope.visible.value && scope.version.value === version && confirmationBatch === batch

  return {
    beginConfirmation: (): void => {
      confirmationBatch++
      handled = undefined
    },
    captureValidationFocus: (): ArtFormValidationFocusCapture => {
      const version = scope.version.value
      const batch = confirmationBatch
      const visible = scope.visible.value
      const isCurrentCapture = () => visible && isCurrent(version, batch)
      return {
        isCurrent: isCurrentCapture,
        markHandled: () => {
          if (isCurrentCapture()) handled = { version, batch }
        }
      }
    },
    hasHandledValidationFocus: (): boolean =>
      handled !== undefined && isCurrent(handled.version, handled.batch)
  }
}
