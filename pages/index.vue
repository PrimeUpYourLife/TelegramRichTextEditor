<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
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
  deleteRange: (range: { from: number, to: number }) => EditorCommandChain
  extendMarkRange: (mark: string) => EditorCommandChain
  focus: () => EditorCommandChain
  insertContent: (content: unknown) => EditorCommandChain
  insertContentAt: (pos: number, content: unknown) => EditorCommandChain
  run: () => boolean
  setImage: (attrs: { src: string }) => EditorCommandChain
  setLink: (attrs: { href: string }) => EditorCommandChain
  setMeta: (key: string, value: unknown) => EditorCommandChain
}

interface LooseEditor {
  chain: () => EditorCommandChain
  state?: {
    doc: {
      nodeAt: (pos: number) => { nodeSize: number, textContent: string } | null
    }
  }
}

const toLooseEditor = (editor: unknown) => editor as LooseEditor

type EditorNodeChange = {
  node: { type?: string } | null
  pos: number
}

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
const selectedEditorNode = ref<EditorNodeChange | null>(null)
const activeEditor = ref<unknown>(null)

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

const getBlockInsertPosition = (editor: unknown) => {
  const looseEditor = toLooseEditor(editor)
  const selectedNode = selectedEditorNode.value
  if (!selectedNode) return undefined

  const node = looseEditor.state?.doc.nodeAt(selectedNode.pos)
  if (!node) return undefined

  return selectedNode.pos + node.nodeSize
}

const insertHtmlAfterBlock = (editor: unknown, html: string) => {
  const looseEditor = toLooseEditor(editor)
  const insertPosition = getBlockInsertPosition(editor)

  if (insertPosition === undefined) {
    looseEditor.chain().focus().insertContent(html).run()
    return
  }

  looseEditor.chain().focus().insertContentAt(insertPosition, html).run()
}

const runEditorAction = (action: () => unknown) => {
  action()
}

const setPanel = (panel: 'preview' | 'source') => {
  activePanel.value = panel
}

const setActiveEditor = (editor: unknown) => {
  activeEditor.value = editor
}

const setLink = (editor: unknown) => {
  if (!linkUrl.value.trim()) return
  toLooseEditor(editor).chain().focus().extendMarkRange('link').setLink({ href: linkUrl.value.trim() }).run()
}

const insertCodeBlock = (editor: unknown) => {
  insertHtmlAfterBlock(editor, `<pre><code class="language-${escapeAttribute(codeLanguage.value || 'text')}">  print('pre-formatted fixed-width code block')</code></pre>`)
}

const insertOrderedList = (editor: unknown) => {
  insertHtmlAfterBlock(editor, `<ol start="${orderedStart.value}" type="${escapeAttribute(orderedType.value)}"${orderedReversed.value ? ' reversed' : ''}><li>ordered list item</li></ol>`)
}

const insertExplicitListItem = (editor: unknown) => {
  insertHtmlAfterBlock(editor, `<ol><li value="${explicitListValue.value}" type="${escapeAttribute(explicitListType.value)}">ordered list item with explicit number</li></ol>`)
}

const insertTaskList = (editor: unknown) => {
  insertHtmlAfterBlock(editor, '<ul><li><input type="checkbox" checked>Checked checkbox</li><li><input type="checkbox">Unchecked checkbox</li></ul>')
}

const insertDetails = (editor: unknown) => {
  insertHtmlAfterBlock(editor, `<details><summary>${escapeHtml(detailsSummary.value)}</summary>${escapeHtml(detailsContent.value)}</details>`)
}

const insertTable = (editor: unknown) => {
  const attributes = `${tableBordered.value ? ' bordered' : ''}${tableStriped.value ? ' striped' : ''}`
  const caption = tableCaption.value ? `<caption>${escapeHtml(tableCaption.value)}</caption>` : ''
  insertHtmlAfterBlock(
    editor,
    `<table${attributes}>${caption}<tr><th>Header 1</th><th>Header 2</th></tr><tr><td align="${tableAlign.value}">Value 1</td><td align="right">Value 2</td></tr></table>`
  )
}

const onEditorNodeChange = (event: EditorNodeChange) => {
  selectedEditorNode.value = event
}

const deleteSelectedBlock = (editor: unknown) => {
  const selectedNode = selectedEditorNode.value
  if (!selectedNode) return

  const looseEditor = toLooseEditor(editor)
  const node = looseEditor.state?.doc.nodeAt(selectedNode.pos)
  if (!node) return

  looseEditor.chain().focus().deleteRange({ from: selectedNode.pos, to: selectedNode.pos + node.nodeSize }).run()
}

const getBlockInsertItems = (editor: unknown): DropdownMenuItem[][] => [[
  {
    type: 'label',
    label: 'Text'
  },
  {
    label: 'Heading',
    icon: 'i-lucide-heading-1',
    onSelect: () => insertHtmlAfterBlock(editor, '<h2>Section heading</h2>')
  },
  {
    label: 'Quote',
    icon: 'i-lucide-text-quote',
    onSelect: () => insertHtmlAfterBlock(editor, '<blockquote>Quoted text<cite>Source</cite></blockquote>')
  },
  {
    label: 'Code block',
    icon: 'i-lucide-code-xml',
    onSelect: () => insertCodeBlock(editor)
  }
], [
  {
    type: 'label',
    label: 'Telegram blocks'
  },
  {
    label: 'Image',
    icon: 'i-lucide-image-plus',
    onSelect: () => insertHtmlAfterBlock(editor, `<img src="${escapeAttribute(imageUrl.value)}">`)
  },
  {
    label: 'Checklist',
    icon: 'i-lucide-list-checks',
    onSelect: () => insertTaskList(editor)
  },
  {
    label: 'Ordered list',
    icon: 'i-lucide-list-ordered',
    onSelect: () => insertOrderedList(editor)
  },
  {
    label: 'Explicit list item',
    icon: 'i-lucide-list-plus',
    onSelect: () => insertExplicitListItem(editor)
  },
  {
    label: 'Details',
    icon: 'i-lucide-list-collapse',
    onSelect: () => insertDetails(editor)
  },
  {
    label: 'Table',
    icon: 'i-lucide-table-2',
    onSelect: () => insertTable(editor)
  }
]]

const getBlockActionItems = (editor: unknown): DropdownMenuItem[][] => [[
  {
    type: 'label',
    label: selectedEditorNode.value?.node?.type || 'Block'
  },
  {
    label: 'Delete',
    icon: 'i-lucide-trash',
    color: 'error',
    onSelect: () => deleteSelectedBlock(editor)
  }
]]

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

        <div class="rounded-lg border border-muted bg-default">
          <UEditor
            v-slot="{ editor }"
            v-model="content"
            content-type="html"
            placeholder="Write your Telegram post..."
            :extensions="editorExtensions"
            class="min-h-[560px] overflow-visible"
            :ui="{ base: 'min-h-[500px] px-4 py-5 sm:px-12', content: 'max-w-none' }"
            @create="({ editor }: { editor: unknown }) => setActiveEditor(editor)"
          >
            <div
              class="flex flex-wrap items-center justify-between gap-2 border-b border-muted bg-muted/20 px-3 py-2"
              @pointerenter="setActiveEditor(editor)"
            >
              <UEditorToolbar
                :editor="editor"
                class="min-w-0"
              />

              <div class="flex items-center gap-1">
                <UTooltip text="Marked text">
                  <UButton icon="i-lucide-highlighter" color="neutral" variant="ghost" size="sm" @click="runEditorAction(() => editor.chain().focus().toggleHighlight().run())" />
                </UTooltip>
                <UTooltip text="Subscript">
                  <UButton icon="i-lucide-subscript" color="neutral" variant="ghost" size="sm" @click="runEditorAction(() => editor.chain().focus().toggleSubscript().run())" />
                </UTooltip>
                <UTooltip text="Superscript">
                  <UButton icon="i-lucide-superscript" color="neutral" variant="ghost" size="sm" @click="runEditorAction(() => editor.chain().focus().toggleSuperscript().run())" />
                </UTooltip>
                <UTooltip text="Remove link">
                  <UButton icon="i-lucide-unlink" color="neutral" variant="ghost" size="sm" @click="runEditorAction(() => editor.chain().focus().unsetLink().run())" />
                </UTooltip>
              </div>
            </div>

            <UEditorToolbar
              :editor="editor"
              layout="bubble"
            />

            <UEditorDragHandle
              v-slot="{ ui, onClick }"
              :editor="editor"
              @node-change="onEditorNodeChange"
            >
              <UDropdownMenu
                :modal="false"
                :items="getBlockInsertItems(editor)"
                :content="{ side: 'left', align: 'start', sideOffset: 8 }"
                :ui="{ content: 'w-56', label: 'text-xs' }"
              >
                <UButton
                  data-testid="block-add-button"
                  icon="i-lucide-plus"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  :class="ui.handle()"
                  @click="() => { setActiveEditor(editor); onClick() }"
                />
              </UDropdownMenu>

              <UDropdownMenu
                v-slot="{ open }"
                :modal="false"
                :items="getBlockActionItems(editor)"
                :content="{ side: 'left', align: 'start', sideOffset: 8 }"
                :ui="{ content: 'w-44', label: 'text-xs' }"
                @update:open="editor.chain().setMeta('lockDragHandle', $event).run()"
              >
                <UButton
                  data-testid="block-action-button"
                  color="neutral"
                  variant="ghost"
                  active-variant="soft"
                  size="sm"
                  icon="i-lucide-grip-vertical"
                  :active="open"
                  :class="ui.handle()"
                />
              </UDropdownMenu>
            </UEditorDragHandle>
          </UEditor>
        </div>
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

        <div class="rounded-lg border border-muted bg-default p-3">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-semibold text-highlighted">
              Insert settings
            </h2>
            <UBadge color="neutral" variant="soft">
              + menu
            </UBadge>
          </div>

          <div class="space-y-3">
            <UFormField label="Link URL">
              <div class="flex gap-2">
                <UInput v-model="linkUrl" class="min-w-0 flex-1" size="sm" icon="i-lucide-link" />
                <UButton size="sm" icon="i-lucide-link-2" variant="soft" :disabled="!activeEditor" @click="setLink(activeEditor)">
                  Apply
                </UButton>
              </div>
            </UFormField>

            <UFormField label="Image URL">
              <UInput v-model="imageUrl" size="sm" icon="i-lucide-image" />
            </UFormField>

            <div class="grid grid-cols-2 gap-2">
              <UFormField label="Code language">
                <UInput v-model="codeLanguage" size="sm" icon="i-lucide-square-code" />
              </UFormField>
              <UFormField label="List start">
                <UInputNumber v-model="orderedStart" size="sm" />
              </UFormField>
              <UFormField label="List type">
                <UInput v-model="orderedType" size="sm" />
              </UFormField>
              <UFormField label="Explicit value">
                <UInputNumber v-model="explicitListValue" size="sm" />
              </UFormField>
              <UFormField label="Explicit type">
                <UInput v-model="explicitListType" size="sm" />
              </UFormField>
              <UFormField label="Cell align">
                <USelect
                  v-model="tableAlign"
                  size="sm"
                  :items="['left', 'center', 'right']"
                />
              </UFormField>
            </div>

            <div class="flex flex-wrap gap-3">
              <UCheckbox v-model="orderedReversed" label="Reversed list" />
              <UCheckbox v-model="tableBordered" label="Bordered table" />
              <UCheckbox v-model="tableStriped" label="Striped table" />
            </div>

            <UFormField label="Details summary">
              <UInput v-model="detailsSummary" size="sm" />
            </UFormField>
            <UFormField label="Details content">
              <UInput v-model="detailsContent" size="sm" />
            </UFormField>
            <UFormField label="Table caption">
              <UInput v-model="tableCaption" size="sm" />
            </UFormField>

            <div class="flex gap-2">
              <UButton size="sm" icon="i-lucide-rows-3" variant="ghost" :disabled="!content.includes('</table>')" @click="addTableRow">
                Row
              </UButton>
              <UButton size="sm" icon="i-lucide-columns-3" variant="ghost" :disabled="!content.includes('</tr>')" @click="addTableColumn">
                Column
              </UButton>
            </div>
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
