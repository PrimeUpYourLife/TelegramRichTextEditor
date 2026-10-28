<script setup lang="ts">
import type { DropdownMenuItem, EditorToolbarItem } from '@nuxt/ui'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { mergeAttributes, Node as TiptapNode, type NodeViewRendererProps } from '@tiptap/core'
import CodeBlock from '@tiptap/extension-code-block'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import FileHandler from '@tiptap/extension-file-handler'
import Highlight from '@tiptap/extension-highlight'
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list'
import Paragraph from '@tiptap/extension-paragraph'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { TableKit } from '@tiptap/extension-table'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import type { Node as ProseMirrorDocumentNode } from '@tiptap/pm/model'
import { NodeSelection, type Transaction } from '@tiptap/pm/state'
import { useRuntimeConfig } from '#imports'
import {
  buildInlineKeyboardMarkup,
  telegramButtonStyles,
  type TelegramButtonStyle,
  type TelegramInlineButtonRowsInput
} from '~/utils/telegramApi'
import { prepareTelegramHtml } from '~/utils/telegramHtml'
import { useAppToast } from '~/utils/toast'
import { isPublicHttpsUrl } from '~/utils/uploads'

type ProseMirrorNode = {
  attrs: Record<string, unknown>
  nodeAt?: (pos: number) => ProseMirrorNode | null
  nodeSize?: number
  textContent?: string
  toJSON?: () => unknown
  type: { name?: string }
  descendants: (
    callback: (node: ProseMirrorNode, pos: number, parent: unknown) => boolean | undefined
  ) => void
}

type ResolvedEditorPosition = {
  depth: number
  before: (depth: number) => number
  after: (depth: number) => number
  node: (depth: number) => ProseMirrorNode
}

type SelectedBlockquote = {
  node: ProseMirrorNode & { nodeAt: (pos: number) => ProseMirrorNode | null }
  pos: number
}

type EditorCommandChain = {
  addColumnAfter: () => EditorCommandChain
  addColumnBefore: () => EditorCommandChain
  addRowAfter: () => EditorCommandChain
  addRowBefore: () => EditorCommandChain
  command: (action: (props: {
    state: {
      selection: {
        $from: ResolvedEditorPosition
      }
    }
    tr: {
      setNodeMarkup: (pos: number, type?: unknown, attrs?: Record<string, unknown>) => void
    }
    dispatch?: (tr: unknown) => void
  }) => boolean) => EditorCommandChain
  deleteRange: (range: { from: number, to: number }) => EditorCommandChain
  deleteColumn: () => EditorCommandChain
  deleteRow: () => EditorCommandChain
  deleteTable: () => EditorCommandChain
  extendMarkRange: (mark: string) => EditorCommandChain
  focus: () => EditorCommandChain
  insertContent: (content: unknown) => EditorCommandChain
  insertContentAt: (pos: number | { from: number, to: number }, content: unknown) => EditorCommandChain
  insertTable: (options: { rows: number, cols: number, withHeaderRow?: boolean }) => EditorCommandChain
  setDetails: () => EditorCommandChain
  run: () => boolean
  setCellAttribute: (name: string, value: unknown) => EditorCommandChain
  setImage: (attrs: { src: string, caption?: string, credit?: string, spoiler?: boolean, mediaType?: string | null }) => EditorCommandChain
  setLink: (attrs: { href: string }) => EditorCommandChain
  setMeta: (key: string, value: unknown) => EditorCommandChain
  updateAttributes: (typeOrName: string, attributes: Record<string, unknown>) => EditorCommandChain
  unsetLink: () => EditorCommandChain
  toggleHighlight: () => EditorCommandChain
  toggleSubscript: () => EditorCommandChain
  toggleSuperscript: () => EditorCommandChain
  toggleHeaderColumn: () => EditorCommandChain
  toggleHeaderRow: () => EditorCommandChain
}

interface LooseEditor {
  chain: () => EditorCommandChain
  getAttributes?: (name: string) => Record<string, unknown>
  isActive?: (name: string, attributes?: Record<string, unknown>) => boolean
  state?: {
    selection: {
      $from?: ResolvedEditorPosition
      empty?: boolean
      from: number
      to: number
    }
    doc: {
      nodeAt: (pos: number) => ProseMirrorNode | null
      textBetween: (from: number, to: number, blockSeparator?: string, leafText?: string) => string
    }
  }
}

const toLooseEditor = (editor: unknown) => editor as LooseEditor

type EditorNodeChange = {
  node: { type?: string } | null
  pos: number
}

type ImageUploadBlockState = {
  dragging: boolean
  error: string
  uploading: boolean
}

type InlineButtonDraft = {
  id: string
  label: string
  url: string
  icon_custom_emoji_id: string
  style: 'default' | TelegramButtonStyle
}

type InlineButtonRowDraft = {
  id: string
  buttons: InlineButtonDraft[]
}

type SelectedInlineButton = {
  rowIndex: number
  buttonIndex: number
  button: InlineButtonDraft
}

type ToolbarShouldShowArgs = {
  editor: unknown
  view: { hasFocus: () => boolean }
  state: { selection: { empty?: boolean } }
}

const config = useRuntimeConfig()
const toast = useAppToast()
const draftStorageKey = 'telegram-rich-text-editor:draft-html'
const buttonDraftStorageKey = 'telegram-rich-text-editor:draft-buttons'
const connectionStorageKey = 'telegram-rich-text-editor:connection'

const botToken = ref('')
const chatId = ref('')
const isConnectionPanelOpen = ref(false)
const rememberConnection = ref(false)
const disableNotification = ref(false)
const protectContent = ref(false)
const isRtl = ref(false)
const skipEntityDetection = ref(false)
const isSending = ref(false)

const linkUrl = ref('https://t.me/')
const linkTitle = ref('')
const imageUrl = ref('https://telegram.org/example/photo.jpg')
const mapLatitude = ref('59.3293')
const mapLongitude = ref('18.0686')
const mapZoom = ref('12')
const activePanel = ref<'preview' | 'source'>('preview')
const selectedEditorNode = ref<EditorNodeChange | null>(null)
const activeEditor = ref<unknown>(null)
const selectionContextVersion = ref(0)
const imageUploadBlocks = ref<Record<string, ImageUploadBlockState>>({})
const inlineButtonRows = ref<InlineButtonRowDraft[]>([])
const selectedInlineButtonId = ref<string | null>(null)

const buttonStyleOptions: Array<{ label: string, value: InlineButtonDraft['style'] }> = [
  { label: 'Plain', value: 'default' },
  ...telegramButtonStyles.map(style => ({
    label: `${style.charAt(0).toUpperCase()}${style.slice(1)}`,
    value: style
  }))
]

const content = ref(`<h1>Telegram Rich Text Draft</h1>
<p>Write a post with <strong>bold text</strong>, <em>italic text</em>, <u>underlined text</u>, <s>strikethrough text</s>, <mark>marked text</mark>, <sub>subscript text</sub>, and <sup>superscript text</sup>.</p>
<p>Add an <a href="https://t.me/">inline URL</a> or inline <code>fixed-width code</code>.</p>
<blockquote><p>Block quotation started<br>Block quotation continued</p><p data-telegram-author="true">The author</p></blockquote>`)

const loadSavedDraft = () => {
  if (!import.meta.client) return

  try {
    const savedDraft = localStorage.getItem(draftStorageKey)
    if (savedDraft !== null) {
      content.value = savedDraft
    }
  } catch {
    // Keep the editor usable when browser storage is unavailable.
  }
}

const saveDraft = (draft: string) => {
  if (!import.meta.client) return

  try {
    localStorage.setItem(draftStorageKey, draft)
  } catch {
    // Keep editing uninterrupted if the draft cannot be persisted.
  }
}

const normalizeSavedInlineButtonRows = (value: unknown): InlineButtonRowDraft[] => {
  if (!Array.isArray(value)) return []

  return value
    .map((row): InlineButtonRowDraft | null => {
      if (!row || typeof row !== 'object' || !Array.isArray((row as InlineButtonRowDraft).buttons)) return null

      const buttons = (row as { buttons: unknown[] }).buttons
        .map((button): InlineButtonDraft | null => {
          if (!button || typeof button !== 'object') return null

          const draft = button as Partial<InlineButtonDraft>
          const style = draft.style && ['default', ...telegramButtonStyles].includes(draft.style)
            ? draft.style
            : 'default'

          return {
            id: typeof draft.id === 'string' && draft.id ? draft.id : createInlineButtonId(),
            label: typeof draft.label === 'string' ? draft.label : 'Button',
            url: typeof draft.url === 'string' ? draft.url : 'https://t.me',
            icon_custom_emoji_id: typeof draft.icon_custom_emoji_id === 'string' ? draft.icon_custom_emoji_id : '',
            style
          }
        })
        .filter((button): button is InlineButtonDraft => Boolean(button))

      if (!buttons.length) return null

      return {
        id: typeof (row as Partial<InlineButtonRowDraft>).id === 'string' && (row as Partial<InlineButtonRowDraft>).id
          ? (row as InlineButtonRowDraft).id
          : createInlineButtonId(),
        buttons
      }
    })
    .filter((row): row is InlineButtonRowDraft => Boolean(row))
}

const loadSavedButtonDraft = () => {
  if (!import.meta.client) return

  try {
    const savedDraft = localStorage.getItem(buttonDraftStorageKey)
    if (savedDraft !== null) {
      inlineButtonRows.value = normalizeSavedInlineButtonRows(JSON.parse(savedDraft))
    }
  } catch {
    // Keep the editor usable when browser storage contains invalid data.
  }
}

const saveButtonDraft = (draft: InlineButtonRowDraft[]) => {
  if (!import.meta.client) return

  try {
    localStorage.setItem(buttonDraftStorageKey, JSON.stringify(draft))
  } catch {
    // Keep editing uninterrupted if the button draft cannot be persisted.
  }
}

const loadSavedConnection = () => {
  if (!import.meta.client) return

  try {
    const savedConnection = localStorage.getItem(connectionStorageKey)
    if (!savedConnection) return

    const parsed = JSON.parse(savedConnection) as { botToken?: unknown, chatId?: unknown }
    botToken.value = typeof parsed.botToken === 'string' ? parsed.botToken : ''
    chatId.value = typeof parsed.chatId === 'string' ? parsed.chatId : ''
    rememberConnection.value = Boolean(botToken.value || chatId.value)
  } catch {
    localStorage.removeItem(connectionStorageKey)
  }
}

const saveConnection = () => {
  if (!import.meta.client) return

  try {
    if (!rememberConnection.value) {
      localStorage.removeItem(connectionStorageKey)
      return
    }

    localStorage.setItem(connectionStorageKey, JSON.stringify({
      botToken: botToken.value,
      chatId: chatId.value
    }))
  } catch {
    // Keep the connection form usable when browser storage is unavailable.
  }
}

const publicSiteConfigured = computed(() => {
  const siteUrl = String(config.public.siteUrl || '')
  return Boolean(siteUrl) && isPublicHttpsUrl(siteUrl)
})

const telegramHtml = computed(() => prepareTelegramHtml(content.value, true))
const inlineKeyboardRows = computed<TelegramInlineButtonRowsInput>(() => {
  return inlineButtonRows.value.map(row => row.buttons.map(button => ({
    label: button.label,
    url: button.url,
    icon_custom_emoji_id: button.icon_custom_emoji_id,
    style: button.style === 'default' ? '' : button.style
  })))
})
const inlineKeyboardIssue = computed(() => {
  try {
    buildInlineKeyboardMarkup(inlineKeyboardRows.value)
    return ''
  } catch (error) {
    return error instanceof Error ? error.message : 'The message buttons are invalid.'
  }
})
const selectedInlineButton = computed<SelectedInlineButton | null>(() => {
  for (const [rowIndex, row] of inlineButtonRows.value.entries()) {
    const buttonIndex = row.buttons.findIndex(button => button.id === selectedInlineButtonId.value)
    if (buttonIndex !== -1) {
      const button = row.buttons[buttonIndex]
      if (!button) continue

      return {
        rowIndex,
        buttonIndex,
        button
      }
    }
  }

  return null
})
const sourceHtml = computed({
  get: () => telegramHtml.value.html,
  set: (value: string) => {
    content.value = value
  }
})
const canSend = computed(() => {
  return Boolean(botToken.value && chatId.value && telegramHtml.value.html && telegramHtml.value.errors.length === 0 && !inlineKeyboardIssue.value && !isSending.value)
})
const isConnected = computed(() => Boolean(botToken.value.trim() && chatId.value.trim()))
const mapValuesValid = computed(() => {
  if (!mapLatitude.value.trim() || !mapLongitude.value.trim() || !mapZoom.value.trim()) return false

  const latitude = Number(mapLatitude.value)
  const longitude = Number(mapLongitude.value)
  const zoom = Number(mapZoom.value)

  return Number.isFinite(latitude)
    && latitude >= -90
    && latitude <= 90
    && Number.isFinite(longitude)
    && longitude >= -180
    && longitude <= 180
    && Number.isFinite(zoom)
    && zoom >= 0
    && zoom <= 24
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

const uploadVideo = async (file: File) => {
  const body = new FormData()
  body.append('video', file)

  const result = await $fetch<{ url: string }>('/api/uploads/video', {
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
      editor.chain().focus().setImage({ src: url, mediaType: file.type }).run()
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

const uploadAndInsertVideos = async (editor: LooseEditor, files: File[]) => {
  const videos = files.filter(file => file.type.startsWith('video/'))
  if (!videos.length) return

  for (const file of videos) {
    try {
      const url = await uploadVideo(file)
      editor.chain().focus().setImage({ src: url, mediaType: file.type }).run()
      toast.add({
        title: 'Video inserted',
        description: publicSiteConfigured.value ? undefined : 'It previews locally, but sending needs NUXT_PUBLIC_SITE_URL to be a public HTTPS URL.',
        icon: 'i-lucide-video',
        color: publicSiteConfigured.value ? 'success' : 'warning'
      })
    } catch (error) {
      toast.add({
        title: 'Video upload failed',
        description: error instanceof Error ? error.message : 'The pasted video could not be uploaded.',
        icon: 'i-lucide-circle-alert',
        color: 'error'
      })
    }
  }
}

const createImageUploadBlockState = (): ImageUploadBlockState => ({
  dragging: false,
  error: '',
  uploading: false
})

const registerImageUploadBlock = (id: string) => {
  imageUploadBlocks.value = {
    ...imageUploadBlocks.value,
    [id]: createImageUploadBlockState()
  }
}

const updateImageUploadBlock = (id: string, state: Partial<ImageUploadBlockState>) => {
  const nextState = {
    ...(imageUploadBlocks.value[id] || createImageUploadBlockState()),
    ...state
  }

  imageUploadBlocks.value = {
    ...imageUploadBlocks.value,
    [id]: nextState
  }

  if (import.meta.client) {
    const block = document.querySelector<HTMLElement>(`[data-image-upload-id="${CSS.escape(id)}"], [data-video-upload-id="${CSS.escape(id)}"]`)
    block?.classList.toggle('is-dragging', nextState.dragging)
    block?.classList.toggle('is-uploading', nextState.uploading)
    block?.classList.toggle('has-error', Boolean(nextState.error))
    const defaultMessage = id.startsWith('video-upload-') ? 'MP4, WebM or MOV (max. 8MB)' : 'PNG, JPG, WebP or GIF (max. 8MB)'
    block?.style.setProperty('--image-upload-message', `"${nextState.error || defaultMessage}"`)
  }
}

const removeImageUploadBlock = (id: string) => {
  const { [id]: _removed, ...nextBlocks } = imageUploadBlocks.value
  imageUploadBlocks.value = nextBlocks
}

const TelegramParagraph = Paragraph.extend({
  addAttributes() {
    return {
      telegramAuthor: {
        default: null,
        parseHTML: element => element.getAttribute('data-telegram-author'),
        renderHTML: (attributes) => {
          return attributes.telegramAuthor ? { 'data-telegram-author': 'true' } : {}
        }
      }
    }
  }
})

const TelegramFooter = TiptapNode.create({
  name: 'telegramFooter',
  group: 'block',
  content: 'block+',
  defining: true,

  parseHTML() {
    return [{ tag: 'footer' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['footer', mergeAttributes(HTMLAttributes), 0]
  }
})

const TelegramHorizontalRule = TiptapNode.create({
  name: 'telegramHorizontalRule',
  group: 'block',
  atom: true,

  parseHTML() {
    return [{ tag: 'hr' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['hr', mergeAttributes(HTMLAttributes)]
  }
})

type TelegramImageAttrs = {
  src: string
  alt?: string | null
  caption?: string | null
  credit?: string | null
  spoiler?: boolean | null
  mediaType?: string | null
}

const getTextContent = (element: Element | null) => element?.textContent?.trim() || null

const isGifMediaSource = (src: string, mediaType?: string | null) => {
  if (mediaType === 'image/gif') return true

  try {
    const url = new URL(src, 'https://example.invalid')
    return url.pathname.toLowerCase().endsWith('.gif')
  } catch {
    return /\.gif(?:$|[?#])/i.test(src)
  }
}

const isVideoMediaSource = (src: string, mediaType?: string | null) => {
  if (mediaType?.startsWith('video/')) return true

  try {
    const url = new URL(src, 'https://example.invalid')
    return /\.(gif|mp4|webm|mov)$/i.test(url.pathname)
  } catch {
    return /\.(gif|mp4|webm|mov)(?:$|[?#])/i.test(src)
  }
}

const getFigureCaptionAttrs = (figure: Element) => {
  const figcaption = figure.querySelector('figcaption')
  if (!figcaption) return { caption: null, credit: null }

  const cite = figcaption.querySelector('cite')
  const credit = getTextContent(cite)
  cite?.remove()

  return {
    caption: figcaption.textContent?.trim() || null,
    credit
  }
}

const getImageParseAttrs = (element: Element): TelegramImageAttrs | false => {
  const media = element.matches('img, video') ? element : element.querySelector('img, video')
  if (!media) return false

  const src = media?.getAttribute('src')
  if (!src) return false

  return {
    src,
    alt: media.getAttribute('alt'),
    spoiler: media.hasAttribute('tg-spoiler'),
    mediaType: media.matches('video') ? 'video/unknown' : null,
    ...(element.matches('figure') ? getFigureCaptionAttrs(element) : { caption: null, credit: null })
  }
}

const updateTelegramImageNode = (
  editor: { state: { tr: { setNodeMarkup: (pos: number, type: undefined, attrs: Record<string, unknown>) => Transaction } }, view: { dispatch: (tr: Transaction) => void } },
  getPos: (() => number | undefined) | boolean,
  attrs: Record<string, unknown>
) => {
  if (typeof getPos !== 'function') return

  const pos = getPos()
  if (typeof pos !== 'number') return

  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, attrs))
}

const TelegramImage = TiptapNode.create({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      caption: { default: null },
      credit: { default: null },
      spoiler: { default: false },
      mediaType: { default: null }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'figure',
        getAttrs: getImageParseAttrs
      },
      {
        tag: 'img[src]',
        getAttrs: getImageParseAttrs
      },
      {
        tag: 'video[src]',
        getAttrs: getImageParseAttrs
      }
    ]
  },

  renderHTML({ node }) {
    const attrs = node.attrs as TelegramImageAttrs
    const isVideo = isVideoMediaSource(attrs.src, attrs.mediaType)
    const mediaAttrs = {
      src: attrs.src,
      ...(!isVideo && attrs.alt ? { alt: attrs.alt } : {}),
      ...(attrs.spoiler ? { 'tg-spoiler': '' } : {})
    }

    const caption = attrs.caption?.trim()
    const credit = attrs.credit?.trim()
    const mediaNode = [isVideo ? 'video' : 'img', mediaAttrs]

    if (isVideo && !caption && !credit) {
      return mediaNode as ['video', Record<string, unknown>]
    }

    const children: unknown[] = ['figure', mediaNode]

    if (caption || credit) {
      children.push([
        'figcaption',
        ...(caption ? [caption] : []),
        ...(credit ? [['cite', credit]] : [])
      ])
    }

    return children as ['figure', ...unknown[]]
  },

  addCommands() {
    return {
      setImage: attrs => ({ commands }) => {
        return commands.insertContent({
          type: this.name,
          attrs: {
            caption: null,
            credit: null,
            mediaType: null,
            spoiler: false,
            ...attrs
          }
        })
      }
    }
  },

  addNodeView() {
    return ({ editor, node, getPos }) => {
      const figure = document.createElement('figure')
      const mediaWrap = document.createElement('div')
      const image = document.createElement('img')
      const video = document.createElement('video')
      const spoilerButton = document.createElement('button')
      const spoilerIcon = document.createElement('span')
      const captionInput = document.createElement('textarea')
      const creditInput = document.createElement('input')

      figure.className = 'telegram-image-node'
      figure.contentEditable = 'false'
      mediaWrap.className = 'telegram-image-media'
      spoilerButton.type = 'button'
      spoilerButton.className = 'telegram-image-spoiler-toggle'
      spoilerButton.setAttribute('aria-label', 'Toggle image spoiler')
      spoilerIcon.className = 'i-lucide-eye-off'
      spoilerButton.append(spoilerIcon)

      captionInput.className = 'telegram-image-caption'
      captionInput.placeholder = 'Add caption'
      captionInput.rows = 1
      captionInput.setAttribute('aria-label', 'Image caption')

      creditInput.className = 'telegram-image-credit'
      creditInput.placeholder = 'Add credit'
      creditInput.setAttribute('aria-label', 'Image credit')

      video.muted = true
      video.loop = true
      video.playsInline = true
      video.autoplay = true
      mediaWrap.append(image, video, spoilerButton)
      figure.append(mediaWrap, captionInput, creditInput)

      const isImageControlEvent = (event: Event) => {
        const target = event.target
        return target instanceof Node && (
          target === captionInput
          || target === creditInput
          || target === spoilerButton
          || spoilerButton.contains(target)
        )
      }

      const sync = () => {
        const attrs = node.attrs as TelegramImageAttrs
        const isVideo = isVideoMediaSource(attrs.src || '', attrs.mediaType)
        const isGif = isGifMediaSource(attrs.src || '', attrs.mediaType)
        image.hidden = isVideo
        video.hidden = !isVideo
        image.src = isVideo ? '' : attrs.src || ''
        video.src = isVideo ? attrs.src || '' : ''
        image.alt = attrs.alt || ''
        video.controls = isVideo && !isGif
        video.autoplay = isGif
        video.loop = isGif
        captionInput.setAttribute('aria-label', isVideo && !isGif ? 'Video caption' : 'Image caption')
        creditInput.setAttribute('aria-label', isVideo && !isGif ? 'Video credit' : 'Image credit')
        captionInput.value = attrs.caption || ''
        creditInput.value = attrs.credit || ''
        figure.classList.toggle('is-gif', isGif)
        figure.classList.toggle('has-spoiler', Boolean(attrs.spoiler))
        spoilerButton.classList.toggle('is-active', Boolean(attrs.spoiler))
        spoilerButton.setAttribute('aria-pressed', attrs.spoiler ? 'true' : 'false')
      }

      const updateAttrs = (attrs: Partial<TelegramImageAttrs>) => {
        updateTelegramImageNode(editor, getPos, {
          ...node.attrs,
          ...attrs
        })
      }

      spoilerButton.addEventListener('click', (event) => {
        event.preventDefault()
        updateAttrs({ spoiler: !node.attrs.spoiler })
      })

      captionInput.addEventListener('input', () => {
        updateAttrs({ caption: captionInput.value.trim() || null })
      })

      creditInput.addEventListener('input', () => {
        updateAttrs({ credit: creditInput.value.trim() || null })
      })

      sync()

      return {
        dom: figure,
        ignoreMutation: () => true,
        stopEvent: isImageControlEvent,
        update: (updatedNode) => {
          if (updatedNode.type.name !== this.name) return false
          node = updatedNode
          sync()
          return true
        },
        selectNode: () => figure.classList.add('is-selected'),
        deselectNode: () => figure.classList.remove('is-selected')
      }
    }
  }
})

type TelegramMapAttrs = {
  lat: number
  long: number
  zoom: number
}

const TelegramMap = TiptapNode.create({
  name: 'telegramMap',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      lat: { default: 59.3293 },
      long: { default: 18.0686 },
      zoom: { default: 12 }
    }
  },

  parseHTML() {
    return [{ tag: 'tg-map' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['tg-map', mergeAttributes(HTMLAttributes)]
  },

  addNodeView() {
    return ({ editor, node, getPos }) => {
      const map = document.createElement('tg-map')
      map.className = 'telegram-map-node'
      map.contentEditable = 'false'

      const sync = () => {
        const attrs = node.attrs as TelegramMapAttrs
        for (const name of ['lat', 'long', 'zoom'] as const) {
          map.setAttribute(name, String(attrs[name]))
        }
      }

      map.addEventListener('telegram-map-change', (event) => {
        if (typeof getPos !== 'function') return
        const pos = getPos()
        if (typeof pos !== 'number') return
        const detail = (event as CustomEvent<Pick<TelegramMapAttrs, 'lat' | 'long' | 'zoom'>>).detail
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...detail }))
      })

      map.addEventListener('click', () => {
        if (typeof getPos !== 'function') return
        const pos = getPos()
        if (typeof pos !== 'number') return

        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
        editor.view.focus()
      })

      sync()
      return {
        dom: map,
        ignoreMutation: () => true,
        stopEvent: () => true,
        update: (updatedNode) => {
          if (updatedNode.type.name !== this.name) return false
          node = updatedNode
          sync()
          return true
        },
        selectNode: () => map.classList.add('is-selected'),
        deselectNode: () => map.classList.remove('is-selected')
      }
    }
  }
})

const ImageUploadBlock = TiptapNode.create({
  name: 'imageUploadBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: element => element.getAttribute('data-image-upload-id'),
        renderHTML: attributes => ({
          'data-image-upload-id': attributes.id
        })
      }
    }
  },

  parseHTML() {
    return [{
      tag: 'div[data-image-upload-id]'
    }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        class: 'image-upload-block',
        contenteditable: 'false',
        tabindex: '0',
        role: 'button',
        'aria-label': 'Upload an image'
      }),
      ['span', { class: 'image-upload-icon' }, ['span', { class: 'i-lucide-image' }]],
      ['p', 'Upload an image'],
      ['span', { class: 'image-upload-message' }, 'PNG, JPG, WebP or GIF (max. 8MB)']
    ]
  }
})

const VideoUploadBlock = TiptapNode.create({
  name: 'videoUploadBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: element => element.getAttribute('data-video-upload-id'),
        renderHTML: attributes => ({
          'data-video-upload-id': attributes.id
        })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-video-upload-id]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        class: 'image-upload-block video-upload-block',
        contenteditable: 'false',
        tabindex: '0',
        role: 'button',
        'aria-label': 'Upload a video'
      }),
      ['span', { class: 'image-upload-icon' }, ['span', { class: 'i-lucide-video' }]],
      ['p', 'Upload a video'],
      ['span', { class: 'image-upload-message' }, 'MP4, WebM or MOV (max. 8MB)']
    ]
  }
})

const TelegramDetailsContent = DetailsContent.extend({
  addNodeView() {
    return ({ HTMLAttributes }) => {
      const dom = document.createElement('div')
      const attributes = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': this.name
      })

      Object.entries(attributes).forEach(([key, value]) => dom.setAttribute(key, value))

      return {
        dom,
        contentDOM: dom,
        ignoreMutation(mutation) {
          if (mutation.type === 'selection') {
            return false
          }

          return !dom.contains(mutation.target) || dom === mutation.target
        },
        update: updatedNode => updatedNode.type === this.type
      }
    }
  }
})

const TelegramCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ({ editor, node, getPos }) => {
      const dom = document.createElement('div')
      const toolbar = document.createElement('div')
      const label = document.createElement('label')
      const input = document.createElement('input')
      const pre = document.createElement('pre')
      const code = document.createElement('code')

      dom.className = 'telegram-code-block'
      toolbar.className = 'telegram-code-block-toolbar'
      label.textContent = 'Code'
      label.htmlFor = `code-language-${crypto.randomUUID()}`
      input.id = label.htmlFor
      input.className = 'telegram-code-language'
      input.placeholder = 'Language (optional)'
      input.setAttribute('aria-label', 'Code language')
      input.autocomplete = 'off'
      toolbar.contentEditable = 'false'
      toolbar.append(label, input)
      pre.append(code)
      dom.append(toolbar, pre)

      const sync = () => {
        const language = typeof node.attrs.language === 'string' ? node.attrs.language : ''
        input.value = language
        code.className = language ? `${this.options.languageClassPrefix}${language}` : ''
      }

      input.addEventListener('input', () => {
        if (typeof getPos !== 'function') return
        const pos = getPos()
        if (typeof pos !== 'number') return

        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          language: input.value.trim() || null
        }))
      })

      sync()

      return {
        dom,
        contentDOM: code,
        stopEvent: event => event.target === input,
        update: (updatedNode) => {
          if (updatedNode.type.name !== this.name) return false
          node = updatedNode
          sync()
          return true
        }
      }
    }
  }
})

const createTelegramListNodeView = (numbered: boolean) => {
  return ({ editor, getPos }: NodeViewRendererProps) => {
    const dom = document.createElement('div')
    const toolbar = document.createElement('label')
    const label = document.createElement('span')
    const checkbox = document.createElement('input')
    const list = document.createElement(numbered ? 'ol' : 'ul')

    dom.className = 'telegram-list-block'
    toolbar.className = 'telegram-list-toolbar'
    toolbar.contentEditable = 'false'
    label.textContent = 'Numbered'
    checkbox.type = 'checkbox'
    checkbox.checked = numbered
    checkbox.setAttribute('aria-label', 'Numbered list')
    toolbar.append(checkbox, label)
    dom.append(toolbar, list)

    checkbox.addEventListener('change', () => {
      if (typeof getPos !== 'function') return
      const pos = getPos()
      if (typeof pos !== 'number') return

      const type = editor.schema.nodes[checkbox.checked ? 'orderedList' : 'bulletList']
      if (!type) return
      editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, type, checkbox.checked ? { start: 1, type: null } : {}))
    })

    return {
      dom,
      contentDOM: list,
      stopEvent: (event: Event) => event.target === checkbox,
      update: (updatedNode: ProseMirrorDocumentNode) => updatedNode.type.name === (numbered ? 'orderedList' : 'bulletList')
    }
  }
}

const TelegramBulletList = BulletList.extend({
  addNodeView() {
    return createTelegramListNodeView(false)
  }
})

const TelegramOrderedList = OrderedList.extend({
  addNodeView() {
    return createTelegramListNodeView(true)
  }
})

const editorExtensions = [
  TelegramParagraph,
  TelegramFooter,
  TelegramHorizontalRule,
  TelegramCodeBlock,
  TelegramBulletList,
  TelegramOrderedList,
  ListItem,
  TelegramImage,
  TelegramMap,
  ImageUploadBlock,
  VideoUploadBlock,
  Highlight.configure({ multicolor: false }),
  Subscript,
  Superscript,
  TableKit.configure({
    table: {
      resizable: true
    }
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Details.configure({
    persist: true,
    renderToggleButton: ({ element, isOpen }) => {
      const label = isOpen ? 'OPEN' : 'CLOSED'
      element.textContent = label
      element.dataset.state = label.toLowerCase()
      element.setAttribute('aria-label', `Preview state: ${label}. Click to switch.`)
    }
  }),
  DetailsSummary,
  TelegramDetailsContent,
  FileHandler.configure({
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'],
    onPaste: (editor, files) => {
      void uploadAndInsertImages(editor as unknown as LooseEditor, files)
      void uploadAndInsertVideos(editor as unknown as LooseEditor, files)
    }
  })
]

const getBlockInsertPosition = (editor: unknown) => {
  const looseEditor = toLooseEditor(editor)
  const selectedNode = selectedEditorNode.value
  if (!selectedNode) return undefined

  const node = looseEditor.state?.doc.nodeAt(selectedNode.pos)
  if (!node) return undefined

  if (node.type.name === 'details') {
    return getDetailsBodyEndPosition(node, selectedNode.pos)
  }

  return node.nodeSize ? selectedNode.pos + node.nodeSize : undefined
}

const getDetailsBodyEndPosition = (detailsNode: ProseMirrorNode, detailsPos: number) => {
  let bodyEndPosition: number | undefined

  detailsNode.descendants((node, offset, parent) => {
    if (parent === detailsNode && node.type.name === 'detailsContent' && node.nodeSize) {
      bodyEndPosition = detailsPos + 1 + offset + node.nodeSize - 1
      return false
    }

    return undefined
  })

  return bodyEndPosition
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

const insertImageUploadBlock = (editor: unknown) => {
  const id = `image-upload-${crypto.randomUUID()}`
  registerImageUploadBlock(id)
  const looseEditor = toLooseEditor(editor)
  const insertPosition = getBlockInsertPosition(editor)
  const node = {
    type: 'imageUploadBlock',
    attrs: { id }
  }

  if (insertPosition === undefined) {
    looseEditor.chain().focus().insertContent(node).run()
    return
  }

  looseEditor.chain().focus().insertContentAt(insertPosition, node).run()
}

const insertVideoUploadBlock = (editor: unknown) => {
  const id = `video-upload-${crypto.randomUUID()}`
  registerImageUploadBlock(id)
  const looseEditor = toLooseEditor(editor)
  const insertPosition = getBlockInsertPosition(editor)
  const node = {
    type: 'videoUploadBlock',
    attrs: { id }
  }

  if (insertPosition === undefined) {
    looseEditor.chain().focus().insertContent(node).run()
    return
  }

  looseEditor.chain().focus().insertContentAt(insertPosition, node).run()
}

const insertMap = (editor: unknown) => {
  const node = {
    type: 'telegramMap',
    attrs: { lat: 59.3293, long: 18.0686, zoom: 12 }
  }
  const looseEditor = toLooseEditor(editor)
  const insertPosition = getBlockInsertPosition(editor)
  const chain = looseEditor.chain().focus()
  if (insertPosition === undefined) chain.insertContent(node).run()
  else chain.insertContentAt(insertPosition, node).run()
}

const escapeRegExp = (value: string) => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const createTelegramMediaHtml = (url: string, mediaType?: string | null) => {
  const src = escapeAttribute(url)
  return isVideoMediaSource(url, mediaType) ? `<video src="${src}"></video>` : `<figure><img src="${src}"></figure>`
}

const replaceImageUploadBlock = (id: string, url: string, mediaType?: string | null) => {
  const blockPattern = new RegExp(`<div\\b(?=[^>]*\\bdata-image-upload-id=["']${escapeRegExp(id)}["'])[^>]*>[\\s\\S]*?<\\/div>`, 'i')
  const mediaHtml = createTelegramMediaHtml(url, mediaType)
  const nextContent = content.value.replace(blockPattern, mediaHtml)

  if (nextContent === content.value) {
    content.value = `${content.value}${mediaHtml}`
  } else {
    content.value = nextContent
  }

  removeImageUploadBlock(id)
}

const uploadImageForBlock = async (id: string, file: File) => {
  updateImageUploadBlock(id, { dragging: false, error: '', uploading: true })

  try {
    const url = await uploadImage(file)
    replaceImageUploadBlock(id, url, file.type)
    toast.add({
      title: 'Image inserted',
      description: publicSiteConfigured.value ? undefined : 'It previews locally, but sending needs NUXT_PUBLIC_SITE_URL to be a public HTTPS URL.',
      icon: 'i-lucide-image',
      color: publicSiteConfigured.value ? 'success' : 'warning'
    })
  } catch (error) {
    updateImageUploadBlock(id, {
      error: error instanceof Error ? error.message : 'The image could not be uploaded.',
      uploading: false
    })
  }
}

const uploadVideoForBlock = async (id: string, file: File) => {
  updateImageUploadBlock(id, { dragging: false, error: '', uploading: true })

  try {
    const url = await uploadVideo(file)
    const blockPattern = new RegExp(`<div\\b(?=[^>]*\\bdata-video-upload-id=["']${escapeRegExp(id)}["'])[^>]*>[\\s\\S]*?<\\/div>`, 'i')
    const mediaHtml = createTelegramMediaHtml(url, file.type)
    const nextContent = content.value.replace(blockPattern, mediaHtml)
    content.value = nextContent === content.value ? `${content.value}${mediaHtml}` : nextContent
    removeImageUploadBlock(id)
    toast.add({
      title: 'Video inserted',
      description: publicSiteConfigured.value ? undefined : 'It previews locally, but sending needs NUXT_PUBLIC_SITE_URL to be a public HTTPS URL.',
      icon: 'i-lucide-video',
      color: publicSiteConfigured.value ? 'success' : 'warning'
    })
  } catch (error) {
    updateImageUploadBlock(id, {
      error: error instanceof Error ? error.message : 'The video could not be uploaded.',
      uploading: false
    })
  }
}

const pickImageForBlock = (id: string) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/webp,image/gif'
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (file) void uploadImageForBlock(id, file)
  }, { once: true })
  input.click()
}

const pickVideoForBlock = (id: string) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'video/mp4,video/webm,video/quicktime'
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    if (file) void uploadVideoForBlock(id, file)
  }, { once: true })
  input.click()
}

const getImageUploadBlockId = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return null

  return target.closest<HTMLElement>('[data-image-upload-id]')?.dataset.imageUploadId || null
}

const getVideoUploadBlockId = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return null

  return target.closest<HTMLElement>('[data-video-upload-id]')?.dataset.videoUploadId || null
}

const getDroppedImage = (event: DragEvent) => {
  return Array.from(event.dataTransfer?.files || []).find(file => file.type.startsWith('image/'))
}

const onEditorClick = (event: MouseEvent) => {
  const videoId = getVideoUploadBlockId(event.target)
  const id = videoId || getImageUploadBlockId(event.target)
  if (!id || imageUploadBlocks.value[id]?.uploading) return

  event.preventDefault()
  if (videoId) pickVideoForBlock(id)
  else pickImageForBlock(id)
}

const onEditorKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Enter' && event.key !== ' ') return

  const videoId = getVideoUploadBlockId(event.target)
  const id = videoId || getImageUploadBlockId(event.target)
  if (!id || imageUploadBlocks.value[id]?.uploading) return

  event.preventDefault()
  if (videoId) pickVideoForBlock(id)
  else pickImageForBlock(id)
}

const onEditorDragover = (event: DragEvent) => {
  const id = getVideoUploadBlockId(event.target) || getImageUploadBlockId(event.target)
  if (!id) return

  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
  updateImageUploadBlock(id, { dragging: true })
}

const onEditorDragleave = (event: DragEvent) => {
  const id = getVideoUploadBlockId(event.target) || getImageUploadBlockId(event.target)
  if (!id) return

  const nextTarget = event.relatedTarget
  if (nextTarget instanceof Node && event.currentTarget instanceof Element) {
    const block = event.currentTarget.querySelector(`[data-image-upload-id="${CSS.escape(id)}"]`)
    if (block?.contains(nextTarget)) return
  }

  updateImageUploadBlock(id, { dragging: false })
}

const onEditorDrop = (event: DragEvent) => {
  const videoId = getVideoUploadBlockId(event.target)
  const id = videoId || getImageUploadBlockId(event.target)
  if (!id || imageUploadBlocks.value[id]?.uploading) return

  event.preventDefault()
  const image = getDroppedImage(event)
  const video = Array.from(event.dataTransfer?.files || []).find(file => file.type.startsWith('video/'))

  if (videoId) {
    if (!video) {
      updateImageUploadBlock(id, { dragging: false, error: 'Drop an MP4, WebM, or MOV video.' })
      return
    }

    void uploadVideoForBlock(id, video)
    return
  }

  if (!image) {
    updateImageUploadBlock(id, { dragging: false, error: 'Drop a PNG, JPG, WebP, or GIF image.' })
    return
  }

  void uploadImageForBlock(id, image)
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

const onEditorSelectionUpdate = ({ editor }: { editor: unknown }) => {
  setActiveEditor(editor)
  selectionContextVersion.value += 1
}

const onDocumentSelectionChange = () => {
  selectionContextVersion.value += 1
}

onMounted(() => {
  loadSavedDraft()
  loadSavedButtonDraft()
  loadSavedConnection()
  document.addEventListener('selectionchange', onDocumentSelectionChange)
})

onUnmounted(() => {
  document.removeEventListener('selectionchange', onDocumentSelectionChange)
})

watch(content, saveDraft)
watch(inlineButtonRows, saveButtonDraft, { deep: true })
watch([botToken, chatId, rememberConnection], saveConnection)

const getSelectedText = (editor: unknown) => {
  const looseEditor = toLooseEditor(editor)
  const selection = looseEditor.state?.selection
  if (!selection || selection.empty) return ''

  return looseEditor.state?.doc.textBetween(selection.from, selection.to, ' ', ' ') || ''
}

const syncLinkEditorFields = (editor: unknown) => {
  const looseEditor = toLooseEditor(editor)
  const href = looseEditor.getAttributes?.('link')?.href
  linkUrl.value = typeof href === 'string' && href ? href : linkUrl.value
  linkTitle.value = getSelectedText(editor)
}

const applySelectedLink = (editor: unknown) => {
  const href = linkUrl.value.trim()
  const title = linkTitle.value.trim()
  if (!href || !title) return

  toLooseEditor(editor).chain().focus().insertContent(`<a href="${escapeAttribute(href)}">${escapeHtml(title)}</a>`).run()
}

const removeSelectedLink = (editor: unknown) => {
  toLooseEditor(editor).chain().focus().extendMarkRange('link').unsetLink().run()
}

const isSelectionInBlockquote = (editor: unknown) => {
  return Boolean(toLooseEditor(editor).isActive?.('blockquote')) || isDomSelectionInBlockquote()
}

const isDomSelectionInBlockquote = () => {
  if (!import.meta.client) return false

  const selection = window.getSelection()
  const anchor = selection?.anchorNode
  const focus = selection?.focusNode

  return Boolean(getClosestElement(anchor)?.closest('blockquote') || getClosestElement(focus)?.closest('blockquote'))
}

const getClosestElement = (node: Node | null | undefined) => {
  if (!node) return null
  return node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
}

const isSelectionQuoteAuthor = (editor: unknown) => {
  return getSelectedBlockquoteLastDirectParagraph(editor)?.attrs.telegramAuthor === 'true'
}

const getSelectedBlockquoteLastDirectParagraph = (editor: unknown) => {
  const position = toLooseEditor(editor).state?.selection.$from
  if (!position) return undefined

  const blockquote = findSelectionBlockquote(position)
  if (!blockquote) return undefined

  let lastDirectParagraph: ProseMirrorNode | undefined
  blockquote.node.descendants((node, _offset, parent) => {
    if (node.type.name === 'paragraph' && parent === blockquote.node) {
      lastDirectParagraph = node
    }
  })

  return lastDirectParagraph
}

const updateSelectedBlockquoteAuthor = (editor: unknown, withAuthor: boolean) => {
  if (!isSelectionInBlockquote(editor)) return

  toLooseEditor(editor).chain().focus().command(({ state, tr, dispatch }) => {
    const blockquote = findSelectionBlockquote(state.selection.$from)
    if (!blockquote) return false

    let lastDirectParagraphPos: number | undefined

    blockquote.node.descendants((node, offset, parent) => {
      if (node.type.name !== 'paragraph') return

      const pos = blockquote.pos + 1 + offset
      const nextAttrs = { ...node.attrs, telegramAuthor: null }
      tr.setNodeMarkup(pos, undefined, nextAttrs)

      if (parent === blockquote.node) {
        lastDirectParagraphPos = pos
      }
    })

    if (withAuthor && lastDirectParagraphPos !== undefined) {
      const paragraph = blockquote.node.nodeAt(lastDirectParagraphPos - blockquote.pos - 1)
      tr.setNodeMarkup(lastDirectParagraphPos, undefined, { ...paragraph?.attrs, telegramAuthor: 'true' })
    }

    dispatch?.(tr)
    return true
  }).run()
}

const findSelectionBlockquote = (position: ResolvedEditorPosition): SelectedBlockquote | undefined => {
  for (let depth = position.depth; depth > 0; depth -= 1) {
    const node = position.node(depth)
    if (node.type.name === 'blockquote' && node.nodeAt) {
      return {
        node: node as ProseMirrorNode & { nodeAt: (pos: number) => ProseMirrorNode | null },
        pos: position.before(depth)
      }
    }
  }

  return undefined
}

const insertCodeBlock = (editor: unknown) => {
  insertHtmlAfterBlock(editor, '<pre><code>Write code here</code></pre>')
}

const insertList = (editor: unknown) => {
  insertHtmlAfterBlock(editor, '<ul><li>List item</li></ul>')
}

const insertTaskList = (editor: unknown) => {
  insertHtmlAfterBlock(editor, '<ul><li><input type="checkbox" checked>Checked checkbox</li><li><input type="checkbox">Unchecked checkbox</li></ul>')
}

const insertDetails = (editor: unknown) => {
  insertHtmlAfterBlock(editor, '<details open><summary>Title</summary><p>Content</p></details>')
}

const moveSelectedBlockIntoDetails = (editor: unknown) => {
  const selectedNode = selectedEditorNode.value
  if (!selectedNode) return

  const looseEditor = toLooseEditor(editor)
  const node = looseEditor.state?.doc.nodeAt(selectedNode.pos)
  const blockContent = node?.toJSON?.()

  if (!node?.nodeSize || !blockContent || node.type?.name === 'details') return

  looseEditor.chain().focus().insertContentAt(
    { from: selectedNode.pos, to: selectedNode.pos + node.nodeSize },
    {
      type: 'details',
      attrs: { open: true },
      content: [
        {
          type: 'detailsSummary',
          content: [{ type: 'text', text: 'Title' }]
        },
        {
          type: 'detailsContent',
          content: [blockContent]
        }
      ]
    }
  ).run()
}

const insertTable = (editor: unknown) => {
  toLooseEditor(editor).chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()
}

const onEditorNodeChange = (event: EditorNodeChange) => {
  selectedEditorNode.value = event
}

const deleteSelectedBlock = (editor: unknown) => {
  const selectedNode = selectedEditorNode.value
  if (!selectedNode) return

  const looseEditor = toLooseEditor(editor)
  const node = looseEditor.state?.doc.nodeAt(selectedNode.pos)
  if (!node?.nodeSize) return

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
  },
  {
    label: 'Footer',
    icon: 'i-lucide-panel-bottom',
    onSelect: () => insertHtmlAfterBlock(editor, '<footer><p>Footer text</p></footer>')
  },
  {
    label: 'Horizontal rule',
    icon: 'i-lucide-minus',
    onSelect: () => insertHtmlAfterBlock(editor, '<hr>')
  }
], [
  {
    type: 'label',
    label: 'Telegram blocks'
  },
  {
    label: 'Image',
    icon: 'i-lucide-image-plus',
    onSelect: () => insertImageUploadBlock(editor)
  },
  {
    label: 'Video',
    icon: 'i-lucide-video',
    onSelect: () => insertVideoUploadBlock(editor)
  },
  {
    label: 'Map',
    icon: 'i-lucide-map',
    onSelect: () => insertMap(editor)
  },
  {
    label: 'Checklist',
    icon: 'i-lucide-list-checks',
    onSelect: () => insertTaskList(editor)
  },
  {
    label: 'List',
    icon: 'i-lucide-list',
    onSelect: () => insertList(editor)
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
  ...(selectedEditorNode.value?.node?.type !== 'details'
    ? [{
        label: 'Move into details',
        icon: 'i-lucide-list-collapse',
        onSelect: () => moveSelectedBlockIntoDetails(editor)
      }]
    : []),
  {
    label: 'Delete',
    icon: 'i-lucide-trash',
    color: 'error',
    onSelect: () => deleteSelectedBlock(editor)
  }
]]

const getBlockquoteVariantItems = (editor: unknown): DropdownMenuItem[][] | undefined => {
  if (!isSelectionInBlockquote(editor)) return undefined

  return [[{
    label: 'Normal quote',
    icon: 'i-lucide-text-quote',
    active: !isSelectionQuoteAuthor(editor),
    onSelect: () => {
      updateSelectedBlockquoteAuthor(editor, false)
    }
  }, {
    label: 'Quote with author',
    icon: 'i-lucide-signature',
    active: isSelectionQuoteAuthor(editor),
    onSelect: () => {
      updateSelectedBlockquoteAuthor(editor, true)
    }
  }]]
}

const getSelectionToolbarItems = (editor: unknown): EditorToolbarItem[][] => {
  const inBlockquote = selectionContextVersion.value >= 0 && isSelectionInBlockquote(editor)

  return [[
  {
    label: 'Paragraph',
    icon: 'i-lucide-type',
    content: {
      align: 'start',
      sideOffset: 8
    },
    ui: {
      content: 'w-56'
    },
    items: [[
      {
        label: 'Paragraph',
        icon: 'i-lucide-type',
        kind: 'paragraph'
      },
      {
        label: 'Heading 1',
        icon: 'i-lucide-heading-1',
        kind: 'heading',
        level: 1
      },
      {
        label: 'Heading 2',
        icon: 'i-lucide-heading-2',
        kind: 'heading',
        level: 2
      },
      {
        label: 'Heading 3',
        icon: 'i-lucide-heading-3',
        kind: 'heading',
        level: 3
      },
      {
        label: 'Heading 4',
        icon: 'i-lucide-heading-4',
        kind: 'heading',
        level: 4
      }
    ], [
      {
        label: 'Bullet list',
        icon: 'i-lucide-list',
        kind: 'bulletList'
      },
      {
        label: 'Ordered list',
        icon: 'i-lucide-list-ordered',
        kind: 'orderedList'
      },
      {
        label: 'Task list',
        icon: 'i-lucide-list-checks',
        kind: 'taskList'
      }
    ], [
      {
        label: 'Blockquote',
        icon: 'i-lucide-text-quote',
        kind: 'blockquote'
      },
      {
        label: 'Code block',
        icon: 'i-lucide-code-xml',
        kind: 'codeBlock'
      }
    ]]
  },
  ...inBlockquote
    ? [{
        label: 'Blockquote',
        icon: 'i-lucide-text-quote',
        active: true,
        items: getBlockquoteVariantItems(editor)
      }]
    : []
], [
  {
    icon: 'i-lucide-bold',
    tooltip: { text: 'Bold' },
    kind: 'mark',
    mark: 'bold'
  },
  {
    icon: 'i-lucide-italic',
    tooltip: { text: 'Italic' },
    kind: 'mark',
    mark: 'italic'
  },
  {
    icon: 'i-lucide-underline',
    tooltip: { text: 'Underline' },
    kind: 'mark',
    mark: 'underline'
  },
  {
    icon: 'i-lucide-strikethrough',
    tooltip: { text: 'Strikethrough' },
    kind: 'mark',
    mark: 'strike'
  },
  {
    icon: 'i-lucide-highlighter',
    tooltip: { text: 'Marked text' },
    active: Boolean(toLooseEditor(editor).isActive?.('highlight')),
    onClick: () => {
      toLooseEditor(editor).chain().focus().toggleHighlight().run()
    }
  },
  {
    icon: 'i-lucide-subscript',
    tooltip: { text: 'Subscript' },
    active: Boolean(toLooseEditor(editor).isActive?.('subscript')),
    onClick: () => {
      toLooseEditor(editor).chain().focus().toggleSubscript().run()
    }
  },
  {
    icon: 'i-lucide-superscript',
    tooltip: { text: 'Superscript' },
    active: Boolean(toLooseEditor(editor).isActive?.('superscript')),
    onClick: () => {
      toLooseEditor(editor).chain().focus().toggleSuperscript().run()
    }
  },
  {
    icon: 'i-lucide-code',
    tooltip: { text: 'Inline code' },
    kind: 'mark',
    mark: 'code'
  }
], [
  {
    icon: 'i-lucide-link',
    tooltip: { text: 'Link' },
    active: Boolean(toLooseEditor(editor).isActive?.('link')),
    slot: 'linkEditor'
  },
  {
    icon: 'i-lucide-image',
    tooltip: { text: 'Insert image' },
    kind: 'image',
    src: imageUrl.value
  }
  ]]
}

const getImageNodeRange = (editor: unknown) => {
  const looseEditor = toLooseEditor(editor)
  const pos = looseEditor.state?.selection.from
  if (pos === undefined) return null

  const node = looseEditor.state?.doc.nodeAt(pos)
  if (node?.type?.name !== 'image' || !node.nodeSize) return null

  return {
    node,
    from: pos,
    to: pos + node.nodeSize
  }
}

const replaceSelectedImage = (editor: unknown) => {
  const range = getImageNodeRange(editor)
  const chain = toLooseEditor(editor).chain().focus()

  if (!range) {
    chain.setImage({ src: imageUrl.value }).run()
    return
  }

  chain.deleteRange({ from: range.from, to: range.to }).setImage({
    ...range.node.attrs,
    src: imageUrl.value,
    mediaType: null
  } as { src: string, caption?: string, credit?: string, spoiler?: boolean, mediaType?: string | null }).run()
}

const deleteSelectedImage = (editor: unknown) => {
  const range = getImageNodeRange(editor)
  if (!range) return

  toLooseEditor(editor).chain().focus().deleteRange({ from: range.from, to: range.to }).run()
}

const shouldShowTextToolbar = ({ editor, view, state }: ToolbarShouldShowArgs) => {
  const looseEditor = toLooseEditor(editor)
  return view.hasFocus() && !state.selection.empty && !looseEditor.isActive?.('image') && !looseEditor.isActive?.('table')
}

const shouldShowImageToolbar = ({ editor, view }: ToolbarShouldShowArgs) => {
  return view.hasFocus() && Boolean(toLooseEditor(editor).isActive?.('image'))
}

const shouldShowTableToolbar = ({ editor, view }: ToolbarShouldShowArgs) => {
  return view.hasFocus() && Boolean(toLooseEditor(editor).isActive?.('table'))
}

const getSelectedMapRange = (editor: unknown) => {
  const looseEditor = toLooseEditor(editor)
  const pos = looseEditor.state?.selection.from
  if (pos === undefined) return null

  const node = looseEditor.state?.doc.nodeAt(pos)
  if (node?.type?.name !== 'telegramMap' || !node.nodeSize) return null

  return { node, from: pos, to: pos + node.nodeSize }
}

const syncMapEditorFields = (editor: unknown) => {
  const attrs = getSelectedMapRange(editor)?.node.attrs
  if (!attrs) return

  mapLatitude.value = String(attrs.lat)
  mapLongitude.value = String(attrs.long)
  mapZoom.value = String(attrs.zoom)
}

const applySelectedMapValues = (editor: unknown) => {
  if (!mapValuesValid.value) return

  toLooseEditor(editor).chain().focus().updateAttributes('telegramMap', {
    lat: Number(mapLatitude.value),
    long: Number(mapLongitude.value),
    zoom: Number(mapZoom.value)
  }).run()
}

const deleteSelectedMap = (editor: unknown) => {
  const range = getSelectedMapRange(editor)
  if (!range) return

  toLooseEditor(editor).chain().focus().deleteRange({ from: range.from, to: range.to }).run()
}

const shouldShowMapToolbar = ({ editor, view }: ToolbarShouldShowArgs) => {
  return view.hasFocus() && Boolean(toLooseEditor(editor).isActive?.('telegramMap'))
}

const getMapToolbarItems = (editor: unknown): EditorToolbarItem[][] => [[
  {
    slot: 'mapEditor'
  },
  {
    icon: 'i-lucide-trash',
    tooltip: { text: 'Delete map' },
    color: 'error',
    onClick: () => deleteSelectedMap(editor)
  }
]]

const getImageToolbarItems = (editor: unknown): EditorToolbarItem[][] => [[
  {
    icon: 'i-lucide-download',
    tooltip: { text: 'Open image' },
    to: String(getImageNodeRange(editor)?.node.attrs?.src || ''),
    target: '_blank'
  },
  {
    icon: 'i-lucide-refresh-cw',
    tooltip: { text: 'Replace image' },
    onClick: () => replaceSelectedImage(editor)
  }
], [
  {
    icon: 'i-lucide-trash',
    tooltip: { text: 'Delete image' },
    color: 'error',
    onClick: () => deleteSelectedImage(editor)
  }
]]

const getTableToolbarItems = (editor: unknown): EditorToolbarItem[][] => [[
  {
    icon: 'i-lucide-between-vertical-start',
    tooltip: { text: 'Add row above' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().addRowBefore().run()
    }
  },
  {
    icon: 'i-lucide-between-vertical-end',
    tooltip: { text: 'Add row below' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().addRowAfter().run()
    }
  },
  {
    icon: 'i-lucide-between-horizontal-start',
    tooltip: { text: 'Add column before' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().addColumnBefore().run()
    }
  },
  {
    icon: 'i-lucide-between-horizontal-end',
    tooltip: { text: 'Add column after' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().addColumnAfter().run()
    }
  }
], [
  {
    icon: 'i-lucide-align-left',
    tooltip: { text: 'Align cell left' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().setCellAttribute('align', 'left').run()
    }
  },
  {
    icon: 'i-lucide-align-center',
    tooltip: { text: 'Align cell center' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().setCellAttribute('align', 'center').run()
    }
  },
  {
    icon: 'i-lucide-align-right',
    tooltip: { text: 'Align cell right' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().setCellAttribute('align', 'right').run()
    }
  }
], [
  {
    icon: 'i-lucide-heading-1',
    tooltip: { text: 'Toggle header row' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().toggleHeaderRow().run()
    }
  },
  {
    icon: 'i-lucide-columns-3',
    tooltip: { text: 'Toggle header column' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().toggleHeaderColumn().run()
    }
  }
], [
  {
    icon: 'i-lucide-rows-3',
    tooltip: { text: 'Delete row' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().deleteRow().run()
    }
  },
  {
    icon: 'i-lucide-columns-2',
    tooltip: { text: 'Delete column' },
    onClick: () => {
      toLooseEditor(editor).chain().focus().deleteColumn().run()
    }
  },
  {
    icon: 'i-lucide-trash',
    tooltip: { text: 'Delete table' },
    color: 'error',
    onClick: () => {
      toLooseEditor(editor).chain().focus().deleteTable().run()
    }
  }
]]

const createInlineButtonId = () => {
  return import.meta.client && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)
}

const createInlineButtonDraft = (): InlineButtonDraft => ({
  id: createInlineButtonId(),
  label: 'Button',
  url: 'https://t.me',
  icon_custom_emoji_id: '',
  style: 'default'
})

const addInlineButtonRow = () => {
  const button = createInlineButtonDraft()

  inlineButtonRows.value = [
    ...inlineButtonRows.value,
    {
      id: createInlineButtonId(),
      buttons: [button]
    }
  ]

  selectedInlineButtonId.value = button.id
}

const addInlineButtonToRow = (rowIndex: number) => {
  const row = inlineButtonRows.value[rowIndex]
  if (!row || row.buttons.length >= 8) return

  const button = createInlineButtonDraft()
  row.buttons.push(button)
  selectedInlineButtonId.value = button.id
}

const removeInlineButtonRow = (rowIndex: number) => {
  const row = inlineButtonRows.value[rowIndex]
  const removedSelectedButton = row?.buttons.some(button => button.id === selectedInlineButtonId.value)
  inlineButtonRows.value.splice(rowIndex, 1)

  if (removedSelectedButton) {
    selectedInlineButtonId.value = null
  }
}

const removeInlineButton = (rowIndex: number, buttonIndex: number) => {
  const row = inlineButtonRows.value[rowIndex]
  if (!row) return

  const [removedButton] = row.buttons.splice(buttonIndex, 1)

  if (removedButton?.id === selectedInlineButtonId.value) {
    selectedInlineButtonId.value = null
  }

  if (!row.buttons.length) {
    removeInlineButtonRow(rowIndex)
  }
}

const removeSelectedInlineButton = () => {
  const selected = selectedInlineButton.value
  if (!selected) return

  removeInlineButton(selected.rowIndex, selected.buttonIndex)
}

const selectInlineButton = (button: InlineButtonDraft) => {
  selectedInlineButtonId.value = button.id
}

const getInlineButtonLabel = (button: InlineButtonDraft, buttonIndex: number) => {
  return button.label.trim() || `Button ${buttonIndex + 1}`
}

const setSelectedInlineButtonStyle = (style: InlineButtonDraft['style']) => {
  const selected = selectedInlineButton.value
  if (!selected) return

  selected.button.style = style
}

const isSelectedInlineButton = (button: InlineButtonDraft) => {
  return button.id === selectedInlineButtonId.value
}

const closeInlineButtonEditor = () => {
  selectedInlineButtonId.value = null
}

const getInlineButtonStyleClass = (button: InlineButtonDraft) => {
  return button.style === 'default' ? undefined : `is-${button.style}`
}

const setInlineButtonLabel = (button: InlineButtonDraft, value: string) => {
  button.label = value
}

const setInlineButtonUrl = (button: InlineButtonDraft, value: string) => {
  button.url = value
}

const setInlineButtonEmoji = (button: InlineButtonDraft, value: string) => {
  button.icon_custom_emoji_id = value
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

  if (inlineKeyboardIssue.value) {
    toast.add({
      title: 'Cannot send yet',
      description: inlineKeyboardIssue.value,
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
        buttons: inlineKeyboardRows.value,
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
          <UTooltip text="Toggle theme">
            <UColorModeButton
              data-testid="theme-toggle"
              color="neutral"
              variant="ghost"
              size="md"
            />
          </UTooltip>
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
        <div class="rounded-lg border border-muted bg-default">
          <button
            type="button"
            class="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
            :aria-expanded="isConnectionPanelOpen"
            aria-controls="telegram-connection-panel"
            data-testid="connection-toggle"
            @click="isConnectionPanelOpen = !isConnectionPanelOpen"
          >
            <span class="text-sm font-medium">Telegram connection</span>
            <span class="flex items-center gap-2">
              <UBadge
                :color="isConnected ? 'success' : 'neutral'"
                variant="soft"
                data-testid="connection-status"
              >
                {{ isConnected ? 'Connected' : 'Not connected' }}
              </UBadge>
              <UIcon
                name="i-lucide-chevron-down"
                class="size-4 text-muted transition-transform"
                :class="isConnectionPanelOpen && 'rotate-180'"
              />
            </span>
          </button>

          <div
            v-if="isConnectionPanelOpen"
            id="telegram-connection-panel"
            class="grid gap-3 border-t border-muted p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
          >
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
                autocomplete="off"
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
            <div class="border-t border-muted pt-3 lg:col-span-2">
              <UCheckbox
                v-model="rememberConnection"
                label="Remember token and channel on this device"
                description="Stored in this browser's local storage. Avoid this on shared devices."
              />
            </div>
          </div>
        </div>

        <div
          class="rounded-lg border border-muted bg-default"
          @click="onEditorClick"
          @keydown="onEditorKeydown"
          @dragover="onEditorDragover"
          @dragleave="onEditorDragleave"
          @drop="onEditorDrop"
        >
          <UEditor
            v-slot="{ editor }"
            v-model="content"
            content-type="html"
            placeholder="Write your Telegram post..."
            :starter-kit="{ paragraph: false, horizontalRule: false, codeBlock: false, bulletList: false, orderedList: false, listItem: false }"
            :extensions="editorExtensions"
            class="min-h-[560px] overflow-visible"
            :ui="{ base: 'min-h-[500px] px-4 py-5 sm:px-12', content: 'max-w-none' }"
            :on-selection-update="onEditorSelectionUpdate"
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
                  <UButton icon="i-lucide-unlink" color="neutral" variant="ghost" size="sm" @click="runEditorAction(() => removeSelectedLink(editor))" />
                </UTooltip>
              </div>
            </div>

            <UEditorToolbar
              :editor="editor"
              :items="getSelectionToolbarItems(editor)"
              layout="bubble"
              :should-show="shouldShowTextToolbar"
              :ui="{ base: 'max-w-[calc(100vw-2rem)] flex-wrap' }"
            >
              <template #linkEditor>
                <UPopover
                  :modal="false"
                  :content="{ align: 'start', side: 'bottom', sideOffset: 8 }"
                  :ui="{ content: 'w-72 p-3' }"
                  @update:open="(open: boolean) => open && syncLinkEditorFields(editor)"
                >
                  <UTooltip text="Link">
                    <UButton
                      icon="i-lucide-link"
                      color="neutral"
                      variant="ghost"
                      active-variant="soft"
                      size="sm"
                      :active="Boolean(toLooseEditor(editor).isActive?.('link'))"
                    />
                  </UTooltip>

                  <template #content="{ close }">
                    <div class="space-y-3">
                      <UFormField label="URL">
                        <UInput
                          v-model="linkUrl"
                          size="sm"
                          icon="i-lucide-link"
                          autocomplete="off"
                          @keydown.enter.prevent="() => { applySelectedLink(editor); close() }"
                        />
                      </UFormField>

                      <UFormField label="Title">
                        <UInput
                          v-model="linkTitle"
                          size="sm"
                          icon="i-lucide-text-cursor-input"
                          autocomplete="off"
                          @keydown.enter.prevent="() => { applySelectedLink(editor); close() }"
                        />
                      </UFormField>

                      <div class="flex items-center justify-between gap-2">
                        <UButton
                          icon="i-lucide-unlink"
                          color="neutral"
                          variant="ghost"
                          size="sm"
                          :disabled="!toLooseEditor(editor).isActive?.('link')"
                          @click="() => { removeSelectedLink(editor); close() }"
                        >
                          Remove
                        </UButton>

                        <UButton
                          icon="i-lucide-check"
                          size="sm"
                          :disabled="!linkUrl.trim() || !linkTitle.trim()"
                          @click="() => { applySelectedLink(editor); close() }"
                        >
                          Apply
                        </UButton>
                      </div>
                    </div>
                  </template>
                </UPopover>
              </template>
            </UEditorToolbar>

            <UEditorToolbar
              :editor="editor"
              :items="getImageToolbarItems(editor)"
              layout="bubble"
              :should-show="shouldShowImageToolbar"
            />

            <UEditorToolbar
              :editor="editor"
              :items="getTableToolbarItems(editor)"
              layout="bubble"
              :should-show="shouldShowTableToolbar"
            />

            <UEditorToolbar
              :editor="editor"
              :items="getMapToolbarItems(editor)"
              layout="bubble"
              :should-show="shouldShowMapToolbar"
            >
              <template #mapEditor>
                <UPopover
                  :modal="false"
                  :content="{ align: 'center', side: 'bottom', sideOffset: 8 }"
                  :ui="{ content: 'w-72 p-3' }"
                  @update:open="(open: boolean) => open && syncMapEditorFields(editor)"
                >
                  <UTooltip text="Map location and zoom">
                    <UButton
                      data-testid="map-settings-button"
                      icon="i-lucide-map-pin"
                      color="neutral"
                      variant="ghost"
                      size="sm"
                    />
                  </UTooltip>

                  <template #content="{ close }">
                    <div class="space-y-3" data-testid="map-settings-popover">
                      <div class="grid grid-cols-2 gap-2">
                        <UFormField label="Latitude">
                          <UInput
                            v-model="mapLatitude"
                            data-testid="map-latitude-input"
                            type="number"
                            inputmode="decimal"
                            min="-90"
                            max="90"
                            step="any"
                            size="sm"
                            @keydown.enter.prevent="() => { applySelectedMapValues(editor); if (mapValuesValid) close() }"
                          />
                        </UFormField>
                        <UFormField label="Longitude">
                          <UInput
                            v-model="mapLongitude"
                            data-testid="map-longitude-input"
                            type="number"
                            inputmode="decimal"
                            min="-180"
                            max="180"
                            step="any"
                            size="sm"
                            @keydown.enter.prevent="() => { applySelectedMapValues(editor); if (mapValuesValid) close() }"
                          />
                        </UFormField>
                      </div>

                      <UFormField label="Zoom" description="Use a value from 0 to 24.">
                        <UInput
                          v-model="mapZoom"
                          data-testid="map-zoom-input"
                          type="number"
                          inputmode="decimal"
                          min="0"
                          max="24"
                          step="0.1"
                          size="sm"
                          @keydown.enter.prevent="() => { applySelectedMapValues(editor); if (mapValuesValid) close() }"
                        />
                      </UFormField>

                      <p v-if="!mapValuesValid" class="text-xs text-error">
                        Enter a latitude from -90 to 90, longitude from -180 to 180, and zoom from 0 to 24.
                      </p>

                      <div class="flex justify-end">
                        <UButton
                          data-testid="apply-map-settings"
                          icon="i-lucide-check"
                          size="sm"
                          :disabled="!mapValuesValid"
                          @click="() => { applySelectedMapValues(editor); close() }"
                        >
                          Apply
                        </UButton>
                      </div>
                    </div>
                  </template>
                </UPopover>
              </template>
            </UEditorToolbar>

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

          <div
            v-if="activePanel === 'preview'"
            data-testid="message-preview"
            class="telegram-message-preview max-h-[720px] overflow-auto p-4"
          >
            <!-- eslint-disable-next-line vue/no-v-html -- sanitized by prepareTelegramHtml before rendering -->
            <div class="telegram-preview" v-html="telegramHtml.html" />
            <div
              data-testid="inline-keyboard-preview"
              class="telegram-keyboard-preview telegram-preview-keyboard"
            >
              <div
                v-for="(row, rowIndex) in inlineButtonRows"
                :key="row.id"
                class="telegram-keyboard-row"
                :style="{ gridTemplateColumns: `repeat(${row.buttons.length}, minmax(0, 1fr)) ${row.buttons.length < 8 ? 'auto' : ''}` }"
              >
                <button
                  v-for="(button, buttonIndex) in row.buttons"
                  :key="button.id"
                  :data-testid="`inline-keyboard-button-${rowIndex}-${buttonIndex}`"
                  type="button"
                  class="telegram-keyboard-button"
                  :class="[getInlineButtonStyleClass(button), { 'is-selected': isSelectedInlineButton(button) }]"
                  @click="selectInlineButton(button)"
                >
                  {{ getInlineButtonLabel(button, buttonIndex) }}
                </button>
                <UTooltip
                  v-if="row.buttons.length < 8"
                  text="Add button"
                >
                  <button
                    :data-testid="`add-button-to-row-${rowIndex}`"
                    type="button"
                    class="telegram-keyboard-add-button"
                    @click="addInlineButtonToRow(rowIndex)"
                  >
                    <UIcon name="i-lucide-plus" class="size-4" />
                  </button>
                </UTooltip>
              </div>

              <button
                data-testid="add-button-row"
                type="button"
                class="telegram-keyboard-add-row"
                @click="addInlineButtonRow"
              >
                <UIcon name="i-lucide-plus" class="size-4" />
                <span>Button row</span>
              </button>
            </div>

            <div
              v-if="selectedInlineButton"
              data-testid="inline-button-editor"
              class="mt-4 border-t border-muted pt-4"
            >
              <div class="mb-4 flex items-start justify-between gap-3">
                <h2 class="text-base font-semibold text-highlighted">
                  Edit button
                </h2>
                <div class="flex items-center gap-1">
                  <UButton
                    data-testid="remove-selected-inline-button"
                    icon="i-lucide-trash-2"
                    color="error"
                    variant="soft"
                    size="sm"
                    @click="removeSelectedInlineButton"
                  >
                    Delete
                  </UButton>
                  <UTooltip text="Close">
                    <UButton
                      data-testid="close-inline-button-editor"
                      icon="i-lucide-x"
                      color="neutral"
                      variant="ghost"
                      size="sm"
                      @click="closeInlineButtonEditor"
                    />
                  </UTooltip>
                </div>
              </div>

              <div class="grid gap-3">
                <UFormField label="Label">
                  <UInput
                    :model-value="selectedInlineButton.button.label"
                    :data-testid="`inline-button-label-${selectedInlineButton.rowIndex}-${selectedInlineButton.buttonIndex}`"
                    icon="i-lucide-type"
                    placeholder="Read more"
                    @update:model-value="setInlineButtonLabel(selectedInlineButton.button, String($event))"
                  />
                </UFormField>

                <UFormField label="Style">
                  <div class="inline-button-style-picker">
                    <button
                      v-for="option in buttonStyleOptions"
                      :key="option.value"
                      :data-testid="`inline-button-style-${option.value}-${selectedInlineButton.rowIndex}-${selectedInlineButton.buttonIndex}`"
                      type="button"
                      class="inline-button-style-option"
                      :class="{ 'is-selected': selectedInlineButton.button.style === option.value }"
                      @click="setSelectedInlineButtonStyle(option.value)"
                    >
                      {{ option.label }}
                    </button>
                  </div>
                </UFormField>

                <UFormField label="URL">
                  <UInput
                    :model-value="selectedInlineButton?.button.url ?? ''"
                    :data-testid="`inline-button-url-${selectedInlineButton?.rowIndex}-${selectedInlineButton?.buttonIndex}`"
                    icon="i-lucide-link"
                    placeholder="https://example.com"
                    @update:model-value="setInlineButtonUrl(selectedInlineButton.button, String($event))"
                  />
                </UFormField>

                <UFormField label="Emoji ID" hint="Optional">
                  <UInput
                    :model-value="selectedInlineButton?.button.icon_custom_emoji_id ?? ''"
                    :data-testid="`inline-button-emoji-${selectedInlineButton?.rowIndex}-${selectedInlineButton?.buttonIndex}`"
                    icon="i-lucide-smile"
                    placeholder="5368324170671202286"
                    @update:model-value="setInlineButtonEmoji(selectedInlineButton.button, String($event))"
                  />
                </UFormField>
              </div>
            </div>

            <UAlert
              v-if="inlineKeyboardIssue"
              class="mt-3"
              color="error"
              variant="soft"
              icon="i-lucide-circle-alert"
              :title="inlineKeyboardIssue"
            />
          </div>
          <div v-else class="p-3">
            <textarea
              v-model="sourceHtml"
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
