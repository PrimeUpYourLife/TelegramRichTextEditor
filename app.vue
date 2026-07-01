<script setup lang="ts">
import { computed, ref } from 'vue'

type AuthSession = {
  locked: boolean
  authenticated: boolean
}

const password = ref('')
const authError = ref('')
const isUnlocking = ref(false)

const { data: session, pending, refresh } = await useFetch<AuthSession>('/api/auth/session')

const isUnlocked = computed(() => {
  return Boolean(session.value && (!session.value.locked || session.value.authenticated))
})

const unlock = async () => {
  authError.value = ''
  isUnlocking.value = true

  try {
    await $fetch('/api/auth/login', {
      method: 'POST',
      body: { password: password.value }
    })
    password.value = ''
    await refresh()
  } catch {
    authError.value = 'Password did not match.'
  } finally {
    isUnlocking.value = false
  }
}
</script>

<template>
  <UApp>
    <NuxtPage v-if="isUnlocked" />
    <main v-else class="min-h-screen bg-slate-950 text-white">
      <div class="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-12">
        <div class="space-y-6">
          <div class="space-y-2">
            <p class="text-sm font-medium text-primary-300">
              Telegram Rich Text Editor
            </p>
            <h1 class="text-3xl font-semibold tracking-normal">
              Password required
            </h1>
            <p class="text-sm leading-6 text-slate-300">
              Enter the app password to open the editor.
            </p>
          </div>

          <form class="space-y-4" @submit.prevent="unlock">
            <UInput
              v-model="password"
              type="password"
              size="xl"
              icon="i-lucide-lock-keyhole"
              placeholder="Password"
              autocomplete="current-password"
              autofocus
              :disabled="pending || isUnlocking"
              :color="authError ? 'error' : 'primary'"
              :highlight="Boolean(authError)"
            />

            <p v-if="authError" class="text-sm text-red-300" role="alert">
              {{ authError }}
            </p>

            <UButton
              type="submit"
              size="xl"
              icon="i-lucide-unlock"
              block
              :loading="pending || isUnlocking"
              :disabled="!password"
            >
              Unlock editor
            </UButton>
          </form>
        </div>
      </div>
    </main>
  </UApp>
</template>
