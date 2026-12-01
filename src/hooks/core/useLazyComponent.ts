import { nextTick, shallowRef, type Component, type ShallowRef } from 'vue'

interface LazyComponentController {
  component: ShallowRef<Component | undefined>
  load: () => Promise<void>
}

/**
 * Defers downloading and mounting an imperative component until its first use.
 * Calling load again reuses the mounted component instance.
 */
export function useLazyComponent(
  loader: () => Promise<{ default: Component }>
): LazyComponentController {
  const component = shallowRef<Component>()
  let pendingLoad: Promise<void> | undefined

  const mountComponent = async (): Promise<void> => {
    component.value = (await loader()).default
  }

  const load = async (): Promise<void> => {
    if (!component.value) {
      pendingLoad ??= mountComponent().finally(() => {
        pendingLoad = undefined
      })
      await pendingLoad
    }
    await nextTick()
  }

  return { component, load }
}
