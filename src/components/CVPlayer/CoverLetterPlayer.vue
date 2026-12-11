<script setup lang="ts">
import { ref, defineAsyncComponent, onMounted, onUnmounted, watch } from 'vue'
import { useCVStore } from '@/stores/cv'
import { storeToRefs } from 'pinia'
import { useI18n } from '@/composables/useI18n'
import { ensureFonts } from '@/utils/fonts'

const store = useCVStore()
const props = defineProps<{ active: boolean; mobile: boolean }>()
const MobilePdfPreview = defineAsyncComponent(() => import('./MobilePdfPreview.vue'))
const {
  coverLetterData: cl,
  sizeMultiplier,
  selectedFont,
  customFontName,
  language,
} = storeToRefs(store)

const pdfBlobUrl = ref<string | null>(null)
const { t } = useI18n()

async function generatePDF(shouldDownload = false) {
  const { renderCoverLetterPdf } = await import('@/utils/pdf/renderCoverLetter')
  if (!cl.value) return
  const rendered = renderCoverLetterPdf({
    coverLetter: cl.value,
    selectedFont: selectedFont.value,
    customFontName: customFontName.value,
    language: language.value,
    sizeMultiplier: sizeMultiplier.value,
  })
  if (!rendered.ok) {
    ensureFonts(rendered.needsFonts).then(() => generatePDF(shouldDownload))
    return
  }

  const blob = rendered.doc.output('blob')
  store.pdfBlob = blob
  if (pdfBlobUrl.value) URL.revokeObjectURL(pdfBlobUrl.value)
  pdfBlobUrl.value = URL.createObjectURL(blob)
  if (shouldDownload) rendered.doc.save(`${cl.value.header.senderName || 'cover_letter'}.pdf`)
}

function downloadPDF() {
  if (debounceTimeout) clearTimeout(debounceTimeout)
  generatePDF(true)
}

let debounceTimeout: ReturnType<typeof setTimeout> | null = null
function debouncedGeneratePDF() {
  if (debounceTimeout) clearTimeout(debounceTimeout)
  if (props.active) debounceTimeout = setTimeout(() => generatePDF(), 400)
}

watch([cl, sizeMultiplier, selectedFont, customFontName, language], debouncedGeneratePDF, { deep: true })
watch(
  () => store.downloadTrigger,
  () => {
    if (store.activeWorkspace === 'cover-letter') downloadPDF()
  },
)

watch(() => props.active, debouncedGeneratePDF)
onMounted(() => { if (props.active) generatePDF() })
onUnmounted(() => {
  if (debounceTimeout) clearTimeout(debounceTimeout)
  if (pdfBlobUrl.value) URL.revokeObjectURL(pdfBlobUrl.value)
})
</script>

<template>
  <div class="h-full flex flex-col bg-theme-card border border-theme-border rounded-xl overflow-hidden shadow-xl transition duration-150">
    <!-- Top Action Bar -->
    <div class="h-14 bg-theme-muted border-b border-theme-border px-4 flex justify-between items-center relative flex-shrink-0">
      <div class="flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-4 h-4 text-primary-600 dark:text-primary-400">
          <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
        </svg>
        <span class="text-sm font-bold text-theme-text">{{ t('cl_preview_title') }}</span>
      </div>
    </div>

    <!-- PDF Display Area -->
    <div class="flex-1 min-h-0 relative bg-theme-muted flex flex-col">
      <MobilePdfPreview v-if="mobile && active && pdfBlobUrl && store.pdfBlob" :blob="store.pdfBlob" />
      <iframe
        v-else-if="!mobile && pdfBlobUrl"
        :key="pdfBlobUrl"
        :src="pdfBlobUrl + '#toolbar=0&navpanes=0'"
        class="w-full h-full flex-1 border-0"
      ></iframe>
      <div v-else class="flex-1 flex items-center justify-center text-theme-text-muted">
        {{ t('cl_preview_title') }}...
      </div>
    </div>
  </div>
</template>
