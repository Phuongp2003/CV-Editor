<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { useCVStore } from '@/stores/cv'
import { useI18n } from '@/composables/useI18n'

GlobalWorkerOptions.workerSrc = workerUrl

const props = defineProps<{ blob: Blob }>()
const { t } = useI18n()
const store = useCVStore()
const pdf = shallowRef<PDFDocumentProxy>()
const scroller = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const width = ref(0)
const pageNumber = ref(1)
const zoom = ref(false)
const loaded = ref(false)
const failed = ref(false)

watch(() => props.blob, (blob, _, onCleanup) => {
  const url = URL.createObjectURL(blob)
  const task = getDocument({ url, isEvalSupported: false })
  let current = true
  pdf.value = undefined
  loaded.value = false
  failed.value = false
  onCleanup(() => {
    current = false
    void task.destroy().catch(() => {})
    URL.revokeObjectURL(url)
  })
  void task.promise.then((doc) => {
    if (!current) return
    pageNumber.value = Math.min(pageNumber.value, doc.numPages)
    pdf.value = doc
  }).catch(() => { if (current) failed.value = true })
}, { immediate: true })

watch([pdf, canvas, width, pageNumber, zoom], async ([doc, target, availableWidth, number, enlarged], _, onCleanup) => {
  if (!doc || !target || availableWidth < 1) return
  let current = true
  let rendering: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined
  onCleanup(() => {
    current = false
    rendering?.cancel()
  })
  loaded.value = false
  try {
    const page = await doc.getPage(number)
    if (!current) return
    const cssWidth = Math.round(availableWidth * (enlarged ? 1.65 : 1))
    const pixels = Math.min(window.devicePixelRatio || 1, 1.5)
    const viewport = page.getViewport({ scale: cssWidth * pixels / page.getViewport({ scale: 1 }).width })
    const context = target.getContext('2d', { alpha: false })
    if (!context) throw new Error('Canvas unavailable')
    target.width = Math.ceil(viewport.width)
    target.height = Math.ceil(viewport.height)
    target.style.width = `${cssWidth}px`
    rendering = page.render({ canvasContext: context, viewport })
    await rendering.promise
    if (current) loaded.value = true
  } catch {
    if (current) failed.value = true
  }
}, { flush: 'post' })

function goToPage(number: number) {
  pageNumber.value = number
  if (scroller.value) scroller.value.scrollTop = 0
}

const observer = new ResizeObserver(([entry]) => {
  if (entry) width.value = Math.max(0, Math.floor(entry.contentRect.width - 16))
})
onMounted(() => { if (scroller.value) observer.observe(scroller.value) })
onUnmounted(() => observer.disconnect())
</script>

<template>
  <div class="absolute inset-0 flex min-h-0 flex-col">
    <div class="flex shrink-0 items-center justify-between gap-1 border-b border-default bg-default px-2">
      <div class="flex items-center">
        <UButton color="neutral" variant="ghost" size="lg" icon="i-lucide-chevron-left" :aria-label="t('pdf_previous')" :disabled="pageNumber <= 1" @click="goToPage(pageNumber - 1)" />
        <span aria-live="polite" class="min-w-10 text-center text-xs tabular-nums">{{ pageNumber }} / {{ pdf?.numPages ?? '…' }}</span>
        <UButton color="neutral" variant="ghost" size="lg" icon="i-lucide-chevron-right" :aria-label="t('pdf_next')" :disabled="!pdf || pageNumber >= pdf.numPages" @click="goToPage(pageNumber + 1)" />
      </div>
      <div class="flex items-center">
        <UButton color="neutral" variant="ghost" size="lg" :icon="zoom ? 'i-lucide-zoom-out' : 'i-lucide-zoom-in'" :aria-label="t(zoom ? 'pdf_fit' : 'pdf_zoom')" :disabled="failed || !pdf" @click="zoom = !zoom" />
        <UButton color="neutral" variant="ghost" size="lg" icon="i-lucide-download" :aria-label="t('download_pdf')" @click="store.triggerDownload()" />
      </div>
    </div>
    <div ref="scroller" class="relative min-h-0 flex-1 overflow-auto bg-elevated">
      <div v-if="!loaded" role="status" class="absolute inset-x-0 top-8 px-4 text-center text-sm text-muted">
        {{ t(failed ? 'pdf_mobile_error' : 'pdf_loading') }}
      </div>
      <div class="w-max min-w-full p-2">
        <canvas ref="canvas" role="img" :aria-label="`${t('pdf_preview_title')} ${pageNumber}`" class="mx-auto block bg-white shadow-sm" :class="{ invisible: !loaded }" />
      </div>
    </div>
  </div>
</template>
