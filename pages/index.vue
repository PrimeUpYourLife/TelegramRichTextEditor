<script setup lang="ts">
import { computed, ref } from 'vue'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import FileHandler from '@tiptap/extension-file-handler'
import Highlight from '@tiptap/extension-highlight'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { useRuntimeConfig } from '#imports'
import { prepareTelegramHtml } from '~/utils/telegramHtml'
import { useAppToast } from '~/utils/toast'
import { isPublicHttpsUrl } from '~/utils/uploads'

type EditorCommandChain = {
  extendMarkRange: (mark: string) => EditorCommandChain
  focus: () => EditorCommandChain
  insertContent: (content: unknown) => EditorCommandChain
  run: () => boolean
  setImage: (attrs: { src: string }) => EditorCommandChain
  setLink: (attrs: { href: string }) => EditorCommandChain
}

interface LooseEditor {
  chain: () => EditorCommandChain
}

const toLooseEditor = (editor: unknown) => editor as LooseEditor

const config = useRuntimeConfig()
const toast = useAppToast()

const botToken = ref('')
const chatId = ref('')
const disableNotification = ref(false)
const protectContent = ref(false)
const isRtl = ref(false)
const skipEntityDetection = ref(false)
const isSending = ref(false)

const linkUrl = ref('https://t.me/')
const imageUrl = ref('https://telegram.org/example/photo.jpg')
const codeLanguage = ref('python')
const orderedStart = ref(3)
const orderedType = ref('a')
const orderedReversed = ref(false)
const explicitListValue = ref(7)
const explicitListType = ref('i')
const detailsSummary = ref('Title')
const detailsContent = ref('Content')
const tableBordered = ref(true)
const tableStriped = ref(true)
const tableCaption = ref('Table caption')
const tableAlign = ref<'left' | 'center' | 'right'>('left')
const activePanel = ref<'preview' | 'source'>('preview')

const content = ref(`<h1>Telegram Rich Text Draft</h1>
<p>Write a post with <strong>bold text</strong>, <em>italic text</em>, <u>underlined text</u>, <s>strikethrough text</s>, <mark>marked text</mark>, <sub>subscript text</sub>, and <sup>superscript text</sup>.</p>
<p>Add an <a href="https://t.me/">inline URL</a> or inline <code>fixed-width code</code>.</p>
<blockquote>Block quotation started<br>Block quotation continued<cite>The Author</cite></blockquote>`)

const publicSiteConfigured = computed(() => {
  const siteUrl = String(config.public.siteUrl || '')
  return Boolean(siteUrl) && isPublicHttpsUrl(siteUrl)
})

const telegramHtml = computed(() => prepareTelegramHtml(content.value, true))
const canSend = computed(() => {
  return Boolean(botToken.value && chatId.value && telegramHtml.value.html && telegramHtml.value.errors.length === 0 && !isSending.value)
})

const uploadImage = async (file: File) => {
  const body = new FormData()
  body.append('image', file)

  const result = await $fetch<{ url: string }>('/api/uploads/image', {
    method: 'POST',
    body
  })

  return result.url
}

const uploadAndInsertImages = async (editor: LooseEditor, files: File[]) => {
  const images = files.filter(file => file.type.startsWith('image/'))
  if (!images.length) return

  for (const file of images) {
    try {
      const url = await uploadImage(file)
      editor.chain().focus().setImage({ src: url }).run()
      toast.add({
        title: 'Image inserted',
        description: publicSiteConfigured.value ? undefined : 'It previews locally, but sending needs NUXT_PUBLIC_SITE_URL to be a public HTTPS URL.',
        icon: 'i-lucide-image',
        color: publicSiteConfigured.value ? 'success' : 'warning'
      })
    } catch (error) {
      toast.add({
        title: 'Image upload failed',
        description: error instanceof Error ? error.message : 'The pasted image could not be uploaded.',
        icon: 'i-lucide-circle-alert',
        color: 'error'
      })
    }
  }
}

const editorExtensions = [
  Highlight.configure({ multicolor: false }),
  Subscript,
  Superscript,
  TaskList,
  TaskItem.configure({ nested: true }),
  Details.configure({ persist: true }),
  DetailsSummary,
  DetailsContent,
  FileHandler.configure({
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    onPaste: (editor, files) => {
      void uploadAndInsertImages(editor as unknown as LooseEditor, files)
    }
  })
]

const insertHtml = (editor: unknown, html: string) => {
  toLooseEditor(editor).chain().focus().insertContent(html).run()
}

const runEditorAction = (action: () => unknown) => {
  action()
}

const setPanel = (panel: 'preview' | 'source') => {
  activePanel.value = panel
}

const setLink = (editor: unknown) => {
  if (!linkUrl.value.trim()) return
  toLooseEditor(editor).chain().focus().extendMarkRange('link').setLink({ href: linkUrl.value.trim() }).run()
}

const insertCodeBlock = (editor: unknown) => {
  insertHtml(editor, `<pre><code class="language-${escapeAttribute(codeLanguage.value || 'text')}">  print('pre-formatted fixed-width code block')</code></pre>`)
}

const insertOrderedList = (editor: unknown) => {
  insertHtml(editor, `<ol start="${orderedStart.value}" type="${escapeAttribute(orderedType.value)}"${orderedReversed.value ? ' reversed' : ''}><li>ordered list item</li></ol>`)
}

const insertExplicitListItem = (editor: unknown) => {
  insertHtml(editor, `<ol><li value="${explicitListValue.value}" type="${escapeAttribute(explicitListType.value)}">ordered list item with explicit number</li></ol>`)
}

const insertTaskList = (editor: unknown) => {
  insertHtml(editor, '<ul><li><input type="checkbox" checked>Checked checkbox</li><li><input type="checkbox">Unchecked checkbox</li></ul>')
}

const insertDetails = (editor: unknown) => {
  insertHtml(editor, `<details><summary>${escapeHtml(detailsSummary.value)}</summary>${escapeHtml(detailsContent.value)}</details>`)
}

const insertTable = (editor: unknown) => {
  const attributes = `${tableBordered.value ? ' bordered' : ''}${tableStriped.value ? ' striped' : ''}`
  const caption = tableCaption.value ? `<caption>${escapeHtml(tableCaption.value)}</caption>` : ''
  insertHtml(
    editor,
    `<table${attributes}>${caption}<tr><th>Header 1</th><th>Header 2</th></tr><tr><td align="${tableAlign.value}">Value 1</td><td align="right">Value 2</td></tr></table>`
  )
}

const addTableRow = () => {
  content.value = content.value.replace(/<\/table>(?![\s\S]*<\/table>)/i, '<tr><td>Value</td><td>Value</td></tr></table>')
}

const addTableColumn = () => {
  content.value = content.value.replaceAll(/<\/tr>/gi, '<td>Value</td></tr>')
}

const sendMessage = async () => {
  const result = telegramHtml.value
  if (result.errors.length) {
    toast.add({
      title: 'Cannot send yet',
      description: result.errors[0],
      icon: 'i-lucide-circle-alert',
      color: 'error'
    })
    return
  }

  isSending.value = true
  try {
    await $fetch('/api/telegram/send-rich-message', {
      method: 'POST',
      body: {
        botToken: botToken.value,
        chatId: chatId.value,
        html: result.html,
        options: {
          disableNotification: disableNotification.value,
          protectContent: protectContent.value,
          isRtl: isRtl.value,
          skipEntityDetection: skipEntityDetection.value
        }
      }
    })

    toast.add({
      title: 'Rich message sent',
      icon: 'i-lucide-send',
      color: 'success'
    })
  } catch (error) {
    toast.add({
      title: 'Telegram rejected the message',
      description: error instanceof Error ? error.message : 'Check the token, channel, bot rights, and rich HTML.',
      icon: 'i-lucide-circle-alert',
      color: 'error'
    })
  } finally {
    isSending.value = false
  }
}

const escapeHtml = (value: string) => {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const escapeAttribute = (value: string) => {
  return escapeHtml(value).replaceAll("'", '&#39;')
}
</script>

<template>
  <main class="min-h-svh bg-default text-default">
    <div class="border-b border-muted bg-muted/30">
      <UContainer class="flex flex-col gap-5 py-5 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-2xl">
          <p class="text-sm font-medium text-primary">
            Telegram publisher
          </p>
          <h1 class="mt-1 text-2xl font-semibold tracking-normal sm:text-3xl">
            Rich Text Editor for Telegram posts
          </h1>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <UButton
            icon="i-lucide-send"
            :loading="isSending"
            :disabled="!canSend"
            @click="sendMessage"
          >
            Send
          </UButton>
        </div>
      </UContainer>
    </div>

    <UContainer class="grid gap-5 py-5 xl:grid-cols-[minmax(0,1fr)_390px]">
      <section class="min-w-0 space-y-4">
        <div class="grid gap-3 rounded-lg border border-muted bg-default p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <UFormField label="Bot token" name="bot-token" required>
            <UInput
              v-model="botToken"
              type="password"
              autocomplete="off"
              icon="i-lucide-key-round"
              placeholder="123456:ABC..."
            />
          </UFormField>
          <UFormField label="Channel or chat" name="chat-id" required>
            <UInput
              v-model="chatId"
              icon="i-lucide-at-sign"
              placeholder="@channelusername"
            />
          </UFormField>
          <div class="flex flex-wrap gap-3 lg:col-span-2">
            <UCheckbox v-model="disableNotification" label="Silent" />
            <UCheckbox v-model="protectContent" label="Protect content" />
            <UCheckbox v-model="isRtl" label="RTL" />
            <UCheckbox v-model="skipEntityDetection" label="Skip auto entities" />
          </div>
        </div>

        <UEditor
          v-slot="{ editor }"
          v-model="content"
          content-type="html"
          placeholder="Write your Telegram post..."
          :extensions="editorExtensions"
          class="min-h-[560px] overflow-hidden rounded-lg border border-muted bg-default"
          :ui="{ base: 'min-h-[480px] px-4 py-5 sm:px-8' }"
        >
          <UEditorToolbar
            :editor="editor"
            class="border-b border-muted px-3 py-2"
          />

          <div class="flex flex-wrap items-end gap-2 border-b border-muted bg-muted/25 p-3">
            <div class="flex overflow-hidden rounded-md ring ring-muted">
              <UTooltip text="Marked text">
                <UButton icon="i-lucide-highlighter" variant="ghost" @click="runEditorAction(() => editor.chain().focus().toggleHighlight().run())" />
              </UTooltip>
              <UTooltip text="Subscript">
                <UButton icon="i-lucide-subscript" variant="ghost" @click="runEditorAction(() => editor.chain().focus().toggleSubscript().run())" />
              </UTooltip>
              <UTooltip text="Superscript">
                <UButton icon="i-lucide-superscript" variant="ghost" @click="runEditorAction(() => editor.chain().focus().toggleSuperscript().run())" />
              </UTooltip>
            </div>

            <UInput v-model="linkUrl" class="w-56" size="sm" icon="i-lucide-link" />
            <UButton size="sm" icon="i-lucide-link-2" variant="soft" @click="setLink(editor)">
              Link
            </UButton>
            <UButton size="sm" icon="i-lucide-unlink" variant="ghost" @click="runEditorAction(() => editor.chain().focus().unsetLink().run())" />

            <UInput v-model="imageUrl" class="w-64" size="sm" icon="i-lucide-image" />
            <UButton size="sm" icon="i-lucide-image-plus" variant="soft" @click="runEditorAction(() => editor.chain().focus().setImage({ src: imageUrl }).run())">
              Image
            </UButton>

            <UInput v-model="codeLanguage" class="w-32" size="sm" icon="i-lucide-square-code" />
            <UButton size="sm" icon="i-lucide-code-xml" variant="soft" @click="insertCodeBlock(editor)">
              Code block
            </UButton>

            <UButton size="sm" icon="i-lucide-list-checks" variant="soft" @click="insertTaskList(editor)">
              Checks
            </UButton>
          </div>

          <div class="grid gap-2 border-b border-muted bg-muted/20 p-3 lg:grid-cols-3">
            <div class="flex flex-wrap items-end gap-2">
              <UFormField label="Ordered list" class="w-24">
                <UInputNumber v-model="orderedStart" size="sm" />
              </UFormField>
              <UFormField label="Type" class="w-20">
                <UInput v-model="orderedType" size="sm" />
              </UFormField>
              <UCheckbox v-model="orderedReversed" label="Reversed" />
              <UButton size="sm" icon="i-lucide-list-ordered" variant="soft" @click="insertOrderedList(editor)">
                Insert
              </UButton>
            </div>

            <div class="flex flex-wrap items-end gap-2">
              <UFormField label="Explicit item" class="w-24">
                <UInputNumber v-model="explicitListValue" size="sm" />
              </UFormField>
              <UFormField label="Type" class="w-20">
                <UInput v-model="explicitListType" size="sm" />
              </UFormField>
              <UButton size="sm" icon="i-lucide-list-plus" variant="soft" @click="insertExplicitListItem(editor)">
                Insert
              </UButton>
            </div>

            <div class="flex flex-wrap items-end gap-2">
              <UFormField label="Details summary" class="min-w-36 flex-1">
                <UInput v-model="detailsSummary" size="sm" />
              </UFormField>
              <UFormField label="Content" class="min-w-32 flex-1">
                <UInput v-model="detailsContent" size="sm" />
              </UFormField>
              <UButton size="sm" icon="i-lucide-list-collapse" variant="soft" @click="insertDetails(editor)">
                Details
              </UButton>
            </div>
          </div>

          <div class="flex flex-wrap items-end gap-2 border-b border-muted bg-muted/15 p-3">
            <UFormField label="Table caption" class="w-48">
              <UInput v-model="tableCaption" size="sm" />
            </UFormField>
            <USelect
              v-model="tableAlign"
              size="sm"
              class="w-32"
              :items="['left', 'center', 'right']"
            />
            <UCheckbox v-model="tableBordered" label="Bordered" />
            <UCheckbox v-model="tableStriped" label="Striped" />
            <UButton size="sm" icon="i-lucide-table-2" variant="soft" @click="insertTable(editor)">
              Table
            </UButton>
            <UButton size="sm" icon="i-lucide-rows-3" variant="ghost" :disabled="!content.includes('</table>')" @click="addTableRow">
              Row
            </UButton>
            <UButton size="sm" icon="i-lucide-columns-3" variant="ghost" :disabled="!content.includes('</tr>')" @click="addTableColumn">
              Column
            </UButton>
          </div>
        </UEditor>
      </section>

      <aside class="space-y-4 xl:sticky xl:top-5 xl:self-start">
        <div
          v-if="!publicSiteConfigured"
          class="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning"
        >
          Pasted images preview locally. Sending image blocks needs <code>NUXT_PUBLIC_SITE_URL</code> to be a public HTTPS URL.
        </div>

        <div class="rounded-lg border border-muted bg-default">
          <div class="flex items-center justify-between border-b border-muted p-2">
            <div class="flex gap-1">
              <button
                data-testid="preview-tab"
                type="button"
                class="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors"
                :class="activePanel === 'preview' ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-muted'"
                @click="setPanel('preview')"
              >
                <UIcon name="i-lucide-eye" class="size-4" />
                Preview
              </button>
              <button
                data-testid="source-tab"
                type="button"
                class="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors"
                :class="activePanel === 'source' ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-muted'"
                @click="setPanel('source')"
              >
                <UIcon name="i-lucide-code" class="size-4" />
                Source
              </button>
            </div>
            <UBadge :color="telegramHtml.errors.length ? 'error' : 'success'" variant="soft">
              {{ telegramHtml.errors.length ? 'Blocked' : 'Ready' }}
            </UBadge>
          </div>

          <!-- eslint-disable-next-line vue/no-v-html -- sanitized by prepareTelegramHtml before rendering -->
          <div v-if="activePanel === 'preview'" class="telegram-preview max-h-[720px] overflow-auto p-4" v-html="telegramHtml.html" />
          <div v-else class="p-3">
            <textarea
              v-model="content"
              data-testid="source-html"
              rows="22"
              class="w-full resize-y rounded-md bg-default px-3 py-2 font-mono text-sm text-default ring ring-inset ring-accented outline-primary/25 transition-colors focus-visible:outline-3 focus-visible:ring-primary"
            />
          </div>
        </div>

        <UAlert
          v-for="error in telegramHtml.errors"
          :key="error"
          color="error"
          variant="soft"
          icon="i-lucide-circle-alert"
          :title="error"
        />
        <UAlert
          v-for="warning in telegramHtml.warnings"
          :key="warning"
          color="warning"
          variant="soft"
          icon="i-lucide-triangle-alert"
          :title="warning"
        />
      </aside>
    </UContainer>
  </main>
</template>
