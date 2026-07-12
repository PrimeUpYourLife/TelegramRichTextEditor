export default defineNuxtConfig({
  compatibilityDate: '2026-07-01',
  modules: ['@nuxt/ui', '@nuxt/eslint'],
  css: ['maplibre-gl/dist/maplibre-gl.css', '~/assets/css/main.css'],
  devtools: { enabled: true },
  runtimeConfig: {
    appPassword: process.env.NUXT_APP_PASSWORD || '',
    uploadDir: process.env.NUXT_UPLOAD_DIR || '.data/uploads',
    public: {
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || ''
    }
  },
  typescript: {
    strict: true,
    typeCheck: true
  },
  vite: {
    optimizeDeps: {
      include: [
        '@nuxt/ui > prosemirror-state',
        '@nuxt/ui > prosemirror-transform',
        '@nuxt/ui > prosemirror-model',
        '@nuxt/ui > prosemirror-view',
        '@nuxt/ui > prosemirror-gapcursor',
        '@tiptap/pm/tables'
      ]
    }
  }
})
