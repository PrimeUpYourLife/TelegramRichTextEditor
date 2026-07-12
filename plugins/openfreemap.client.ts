import { Map, Marker, NavigationControl } from 'maplibre-gl'

const styleUrl = 'https://tiles.openfreemap.org/styles/liberty'

const readNumber = (element: Element, name: string, fallback: number) => {
  const value = Number(element.getAttribute(name))
  return Number.isFinite(value) ? value : fallback
}

class TelegramMapElement extends HTMLElement {
  static observedAttributes = ['lat', 'long', 'zoom', 'width', 'height']

  private map?: Map
  private marker?: Marker
  private resizeObserver?: ResizeObserver
  private reflecting = false

  connectedCallback() {
    if (this.map) return

    this.setAttribute('role', 'img')
    this.setAttribute('aria-label', 'Interactive map')
    this.syncSize()

    this.map = new Map({
      container: this,
      style: styleUrl,
      center: [readNumber(this, 'long', 18.0686), readNumber(this, 'lat', 59.3293)],
      zoom: readNumber(this, 'zoom', 12),
      attributionControl: false
    })
    this.map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    this.marker = new Marker({ color: '#e53e3e' })
      .setLngLat(this.map.getCenter())
      .addTo(this.map)

    this.map.on('move', () => this.marker?.setLngLat(this.map!.getCenter()))
    this.map.on('moveend', () => this.emitChange())
    this.resizeObserver = new ResizeObserver(() => this.map?.resize())
    this.resizeObserver.observe(this)
  }

  disconnectedCallback() {
    this.resizeObserver?.disconnect()
    this.map?.remove()
    this.map = undefined
    this.marker = undefined
  }

  attributeChangedCallback() {
    if (this.reflecting) return
    this.syncSize()
    if (!this.map) return

    const center: [number, number] = [readNumber(this, 'long', 18.0686), readNumber(this, 'lat', 59.3293)]
    this.map.jumpTo({ center, zoom: readNumber(this, 'zoom', 12) })
    this.marker?.setLngLat(center)
  }

  private syncSize() {
    const width = Math.max(160, Math.min(1280, readNumber(this, 'width', 650)))
    const height = Math.max(160, Math.min(720, readNumber(this, 'height', 360)))
    this.style.width = `min(100%, ${width}px)`
    this.style.height = `${height}px`
  }

  private emitChange() {
    if (!this.map) return
    const center = this.map.getCenter()
    const detail = {
      lat: Number(center.lat.toFixed(6)),
      long: Number(center.lng.toFixed(6)),
      zoom: Number(this.map.getZoom().toFixed(2))
    }

    this.reflecting = true
    this.setAttribute('lat', String(detail.lat))
    this.setAttribute('long', String(detail.long))
    this.setAttribute('zoom', String(detail.zoom))
    this.reflecting = false
    this.dispatchEvent(new CustomEvent('telegram-map-change', { bubbles: true, detail }))
  }
}

export default defineNuxtPlugin(() => {
  if (!customElements.get('tg-map')) {
    customElements.define('tg-map', TelegramMapElement)
  }
})
