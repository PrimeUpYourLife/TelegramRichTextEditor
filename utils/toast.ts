import { nextTick, ref } from 'vue'
import { useState } from '#imports'

type ToastColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral'

type Toast = {
  id: string
  open: boolean
  title?: string
  description?: string
  icon?: string
  color?: ToastColor
}

type ToastInput = Omit<Toast, 'id' | 'open'>

export function useAppToast() {
  const toasts = useState<Toast[]>('toasts', () => [])
  const running = ref(false)
  const queue: Toast[] = []

  const add = (toast: ToastInput) => {
    const body = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      open: true,
      ...toast
    }

    queue.push(body)
    void processQueue()
    return body
  }

  const processQueue = async () => {
    if (running.value || queue.length === 0) return

    running.value = true
    while (queue.length > 0) {
      const toast = queue.shift()
      if (!toast) continue
      await nextTick()
      toasts.value = [...toasts.value, toast].slice(-5)
    }
    running.value = false
  }

  return { add }
}
