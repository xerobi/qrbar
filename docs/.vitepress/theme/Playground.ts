/**
 * Browser playground. Everything runs locally; nothing is sent anywhere.
 *
 * @packageDocumentation
 */
import { computed, defineComponent, h, reactive, ref } from 'vue'

import {
  BARCODE_TYPES,
  type BarcodeScan,
  type BarcodeType,
  decode,
  encodeBarcode,
  encodeQR,
  type QrEcc,
  type QrScan,
  renderSVG,
} from '../../../src/index.ts'

/** Shows GS (ASCII 29), which is invisible, as `<GS>`. */
const show = (text: string) => text.replaceAll('\x1d', '<GS>')

/** Reads the pixels of an uploaded image through a canvas. */
async function pixels(file: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d') as CanvasRenderingContext2D
  context.fillStyle = 'white' // transparent images would otherwise read as black
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

export default defineComponent({
  name: 'Playground',
  setup() {
    const form = reactive({
      type: 'qr' as 'qr' | BarcodeType,
      value: 'https://xerobi.com',
      ecc: 'M' as QrEcc,
      fnc1: false,
    })
    const scan = ref<QrScan | BarcodeScan | null>(null)
    const status = ref('')

    const built = computed(() => {
      try {
        const value = form.value.replaceAll('<GS>', '\x1d')
        const code =
          form.type === 'qr'
            ? encodeQR(value, { ecc: form.ecc, fnc1: form.fnc1 })
            : encodeBarcode(form.type, value)
        return { svg: renderSVG(code, { moduleSize: form.type === 'qr' ? 6 : 2 }), error: '' }
      } catch (error) {
        return { svg: '', error: (error as Error).message }
      }
    })

    async function read(event: Event) {
      const file = (event.target as HTMLInputElement).files?.[0]
      if (!file) return
      scan.value = null
      try {
        scan.value = decode(await pixels(file))
        status.value = scan.value ? '' : 'No code found. Try a sharper, closer image.'
      } catch {
        status.value = 'That file could not be opened as an image.'
      }
    }

    function gs1Example() {
      form.type = 'qr'
      form.fnc1 = true
      form.value = '010950600013435210ABC123<GS>21XYZ'
    }

    const select = (label: string, value: string, options: readonly string[], set: (v: string) => void) =>
      h('label', [
        label,
        h(
          'select',
          { value, onChange: (e: Event) => set((e.target as HTMLSelectElement).value) },
          options.map((o) => h('option', { value: o }, o)),
        ),
      ])

    return () =>
      h('div', { class: 'playground' }, [
        h('h2', 'Generate'),
        select('Code type', form.type, ['qr', ...BARCODE_TYPES], (v) => {
          form.type = v as typeof form.type
        }),
        h('label', [
          'Content',
          h('textarea', {
            rows: 3,
            value: form.value,
            onInput: (e: Event) => {
              form.value = (e.target as HTMLTextAreaElement).value
            },
          }),
        ]),
        form.type === 'qr' && [
          select('Error correction', form.ecc, ['L', 'M', 'Q', 'H'], (v) => {
            form.ecc = v as QrEcc
          }),
          h('label', { class: 'check' }, [
            h('input', {
              type: 'checkbox',
              checked: form.fnc1,
              onChange: (e: Event) => {
                form.fnc1 = (e.target as HTMLInputElement).checked
              },
            }),
            'GS1 (FNC1). Type <GS> between variable-length fields.',
          ]),
          h('button', { type: 'button', onClick: gs1Example }, 'Use a GS1 example'),
        ],
        built.value.error
          ? h('p', { class: 'problem' }, built.value.error)
          : // renderSVG escapes the barcode label, and QR output holds only shapes.
            h('div', { class: 'symbol', innerHTML: built.value.svg }),
        h('h2', 'Read an image'),
        h('label', ['Image file', h('input', { type: 'file', accept: 'image/*', onChange: read })]),
        status.value && h('p', { class: 'problem' }, status.value),
        scan.value &&
          h('dl', [
            h('dt', 'Symbology'),
            h('dd', h('code', scan.value.symbology)),
            h('dt', 'Text'),
            h('dd', h('pre', show(scan.value.text))),
          ]),
      ])
  },
})
