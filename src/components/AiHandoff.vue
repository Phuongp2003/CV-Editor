<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useCVStore } from '@/stores/cv'
import { useI18n } from '@/composables/useI18n'
import { useAudit } from '@/composables/useAudit'
import { useImport } from '@/composables/useImport'
import { useShareManager } from '@/composables/useShareManager'
import { AI_TASKS, AI_ROLES, buildAiPrompt, buildSkillRequest, type AiTask, type AiRole } from '@/utils/aiPrompt'
import { MARKETPLACE_ADD_COMMAND, WRITER_INSTALL_URL, WRITER_SKILLS_ARCHIVE, webPluginUrl, writerChatUrl, writerWebChatUrl } from '@/utils/aiPlugin'
import { findHandoffLink, looksLikeCvJson } from '@/utils/handoff'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{ initialTask?: AiTask }>()

const store = useCVStore()
const { t } = useI18n()
const { result: audit } = useAudit()
const { importText } = useImport()
const { createAndSaveShare } = useShareManager()

const task = ref<AiTask>('create')
function readRole(): AiRole {
  try {
    return (globalThis.localStorage?.getItem('cv_aiRole') as AiRole) || 'se'
  } catch {
    return 'se'
  }
}
const role = ref<AiRole>(readRole())
const includeCv = ref(true)
const reply = ref('')
const copied = ref<'' | 'skill' | 'prompt' | 'marketplace'>('')
const cvLink = ref<string | null>(null)

async function refreshCvLink() {
  if (!open.value || !includeCv.value || !store.hasContent()) {
    cvLink.value = null
    return
  }
  cvLink.value = (await createAndSaveShare(store.exportState(), store.cvData.name || 'Current CV')).url
}

watch(open, (v) => {
  if (!v) return
  task.value = props.initialTask ?? (store.hasContent() ? 'improve' : 'create')
  const nextIncludeCv = store.hasContent() && task.value !== 'create'
  const changed = includeCv.value !== nextIncludeCv
  includeCv.value = nextIncludeCv
  reply.value = ''
  if (!changed) void refreshCvLink()
})
watch(includeCv, () => void refreshCvLink())
watch(role, (v) => {
  try {
    globalThis.localStorage?.setItem('cv_aiRole', v)
  } catch {
    /* private mode */
  }
})

const taskInfo = computed(() => AI_TASKS.find((x) => x.id === task.value)!)
const siteUrl = computed(() => window.location.origin + (import.meta.env.BASE_URL || '/'))
const archiveVersion = encodeURIComponent(import.meta.env.VITE_APP_VERSION || 'dev')
const skillZip = computed(() => `${siteUrl.value}cv-writer.zip?v=${archiveVersion}`)
const skillsZip = computed(() => `${siteUrl.value}${WRITER_SKILLS_ARCHIVE}?v=${archiveVersion}`)
const pluginZip = computed(() => `${siteUrl.value}fynx-cv-writer-plugin.zip?v=${archiveVersion}`)

const requestInput = computed(() => ({
  task: task.value,
  role: role.value,
  siteUrl: siteUrl.value,
  cvLanguage: store.language,
  chatLanguage: store.uiLanguage,
  cvLink: cvLink.value,
  jobDescription: store.jobDescription,
}))
const skillRequest = computed(() => buildSkillRequest(requestInput.value))
const desktopChatUrl = computed(() => writerChatUrl(skillRequest.value))
// Keep CV links and job descriptions out of the web URL. The full request is available to copy.
const webChatUrl = computed(() => writerWebChatUrl(
  `Use @Fynx CV writer if available.\n${buildSkillRequest({ ...requestInput.value, cvLink: null, jobDescription: '' })}`,
))
const sharedWebPluginUrl = webPluginUrl(import.meta.env.VITE_CHATGPT_WRITER_PLUGIN_URL)

const fullPrompt = computed(() =>
  buildAiPrompt({
    task: task.value,
    role: role.value,
    siteUrl: siteUrl.value,
    cvLanguage: store.language,
    chatLanguage: store.uiLanguage,
    currentCv: includeCv.value && store.hasContent() ? (store.exportState().cv as Record<string, unknown>) : null,
    jobDescription: store.jobDescription,
    audit: audit.value,
  }),
)

const CHATS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
  { name: 'Claude', url: 'https://claude.ai/new' },
]

async function copy(kind: Exclude<typeof copied.value, ''>, openUrl?: string) {
  const text = {
    skill: skillRequest.value,
    prompt: fullPrompt.value,
    marketplace: MARKETPLACE_ADD_COMMAND,
  }[kind]
  await navigator.clipboard.writeText(text)
  copied.value = kind
  setTimeout(() => (copied.value = ''), 2500)
  if (openUrl) window.open(openUrl, '_blank', 'noopener')
}

const detected = computed(() => {
  const text = reply.value
  if (!text.trim()) return ''
  if (looksLikeCvJson(text)) return t('ai_detect_json')
  if (findHandoffLink(text)) return t('ai_detect_link')
  return t('ai_detect_none')
})

async function doImport() {
  if (await importText(reply.value)) open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :title="t('ai_title')" :description="t('ai_desc')" :ui="{ content: 'sm:max-w-3xl' }">
    <template #body>
      <div class="flex flex-col gap-6">
        <!-- Step 1: what to do -->
        <section class="flex flex-col gap-3">
          <h3 class="step"><span>1</span>{{ t('ai_step1') }}</h3>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              v-for="x in AI_TASKS"
              :key="x.id"
              type="button"
              class="task-card"
              :class="{ active: task === x.id }"
              @click="task = x.id"
            >
              <UIcon :name="x.icon" class="size-4 shrink-0" />
              <span>{{ t(`ai_task_${x.id}` as any) }}</span>
            </button>
          </div>
          <div class="grid sm:grid-cols-2 gap-3">
            <UFormField :label="t('ai_role')">
              <USelect v-model="role" :items="AI_ROLES.map((r) => ({ label: r.label, value: r.id }))" class="w-full" />
            </UFormField>
            <UFormField :label="t('cv_language')">
              <USelect
                v-model="store.language"
                :items="['English', 'Vietnamese', 'Japanese', 'Korean', 'Chinese']"
                class="w-full"
              />
            </UFormField>
          </div>
          <UFormField :label="t('jd_label')" :required="!!taskInfo.needsJd" :help="taskInfo.needsJd ? '' : t('jd_optional')">
            <UTextarea v-model="store.jobDescription" :rows="3" autoresize :maxrows="8" :placeholder="t('jd_placeholder')" class="w-full" />
          </UFormField>
          <UCheckbox v-if="store.hasContent()" v-model="includeCv" :label="t('ai_include_cv')" />
        </section>

        <!-- Step 2: hand it to an AI -->
        <section class="flex flex-col gap-3">
          <h3 class="step"><span>2</span>{{ t('ai_step2') }}</h3>

          <div class="flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4">
            <div>
              <p class="flex items-center gap-2 text-sm font-semibold text-highlighted">
                <UIcon name="i-lucide-puzzle" class="size-4 text-primary" />
                Fynx CV writer
              </p>
              <p class="mt-1 text-sm text-muted">{{ t('ai_desktop_desc') }}</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <UButton
                :to="desktopChatUrl"
                external
                icon="i-lucide-arrow-up-right"
                :label="t('ai_desktop_open')"
              />
              <UButton
                :to="webChatUrl"
                target="_blank"
                external
                color="neutral"
                variant="outline"
                icon="i-lucide-globe"
                :label="t('ai_web_open')"
              />
              <UButton
                color="neutral"
                variant="outline"
                :icon="copied === 'skill' ? 'i-lucide-check' : 'i-lucide-copy'"
                :label="copied === 'skill' ? t('copied') : t('ai_skill_copy')"
                @click="copy('skill')"
              />
            </div>
            <p class="text-xs text-muted">{{ t('ai_web_prompt_help') }}</p>
          </div>

          <UCollapsible class="rounded-xl border border-default">
            <UButton
              color="neutral"
              variant="ghost"
              block
              icon="i-lucide-package"
              trailing-icon="i-lucide-chevron-down"
              :label="t('ai_install_title')"
              class="justify-between"
            />
            <template #content>
              <dl class="flex flex-col gap-4 px-4 pb-4 text-sm">
                <div class="space-y-2">
                  <dt class="font-medium text-highlighted">ChatGPT Desktop · Codex CLI</dt>
                  <dd class="text-muted">{{ t('ai_install_codex') }}</dd>
                  <dd class="flex flex-wrap items-center gap-2">
                    <code class="break-all rounded bg-elevated px-2 py-1 text-xs text-toned">{{ MARKETPLACE_ADD_COMMAND }}</code>
                    <UButton
                      color="neutral"
                      variant="outline"
                      size="xs"
                      :icon="copied === 'marketplace' ? 'i-lucide-check' : 'i-lucide-copy'"
                      :label="copied === 'marketplace' ? t('copied') : t('ai_install_copy_command')"
                      @click="copy('marketplace')"
                    />
                    <UButton
                      :to="WRITER_INSTALL_URL"
                      external
                      color="neutral"
                      variant="outline"
                      size="xs"
                      :label="t('ai_install_desktop_plugin')"
                    />
                  </dd>
                </div>
                <div class="space-y-2">
                  <dt class="font-medium text-highlighted">ChatGPT web</dt>
                  <dd class="text-muted">{{ t('ai_install_chatgpt_web') }}</dd>
                  <dd class="flex flex-wrap gap-2">
                    <UButton
                      :to="sharedWebPluginUrl ?? 'https://chatgpt.com/plugins'"
                      target="_blank"
                      external
                      color="neutral"
                      variant="outline"
                      size="xs"
                      icon="i-lucide-arrow-up-right"
                      :label="t(sharedWebPluginUrl ? 'ai_install_web_plugin' : 'ai_install_web_directory')"
                    />
                    <UButton :to="pluginZip" download color="neutral" variant="outline" size="xs" icon="i-lucide-download" :label="t('ai_install_plugin_zip')" />
                    <UButton :to="skillZip" download color="neutral" variant="outline" size="xs" icon="i-lucide-download" :label="t('ai_install_skill_zip')" />
                  </dd>
                </div>
                <div class="space-y-2">
                  <dt class="font-medium text-highlighted">Claude Desktop · Claude web</dt>
                  <dd class="text-muted">{{ t('ai_install_claude') }}</dd>
                  <dd>
                    <UButton :to="skillZip" download color="neutral" variant="outline" size="xs" icon="i-lucide-download" :label="t('ai_install_skill_zip')" />
                  </dd>
                </div>
                <div class="space-y-2">
                  <dt class="font-medium text-highlighted">{{ t('ai_install_agents_title') }}</dt>
                  <dd class="text-muted">{{ t('ai_install_agents') }}</dd>
                  <dd>
                    <UButton :to="skillsZip" download color="neutral" variant="outline" size="xs" icon="i-lucide-download" :label="t('ai_install_skills_zip')" />
                  </dd>
                </div>
              </dl>
            </template>
          </UCollapsible>

          <UCollapsible class="rounded-xl border border-default">
            <UButton
              color="neutral"
              variant="ghost"
              block
              icon="i-lucide-message-square"
              trailing-icon="i-lucide-chevron-down"
              :label="t('ai_chat_title')"
              class="justify-between"
            />
            <template #content>
              <div class="px-4 pb-4 flex flex-col gap-3">
                <p class="text-xs text-muted">{{ t('ai_chat_desc') }}</p>
                <div class="flex flex-wrap gap-2">
                  <UButton
                    v-for="c in CHATS"
                    :key="c.name"
                    color="neutral"
                    variant="outline"
                    size="sm"
                    trailing-icon="i-lucide-external-link"
                    :label="t('ai_copy_open').replace('{ai}', c.name)"
                    @click="copy('prompt', c.url)"
                  />
                  <UButton
                    size="sm"
                    :icon="copied === 'prompt' ? 'i-lucide-check' : 'i-lucide-copy'"
                    :label="copied === 'prompt' ? t('copied') : t('copy_prompt')"
                    @click="copy('prompt')"
                  />
                </div>
              </div>
            </template>
          </UCollapsible>
        </section>

        <!-- Step 3: bring it back -->
        <section class="flex flex-col gap-3">
          <h3 class="step"><span>3</span>{{ t('ai_step3') }}</h3>
          <p class="text-xs text-muted">{{ t('ai_step3_help') }}</p>
          <UTextarea v-model="reply" :rows="3" autoresize :maxrows="10" :placeholder="t('ai_reply_placeholder')" class="w-full font-mono" />
          <div class="flex items-center gap-3">
            <UButton icon="i-lucide-import" :label="t('ai_import')" :disabled="!reply.trim()" @click="doImport" />
            <span v-if="detected" class="text-xs text-muted">{{ detected }}</span>
          </div>
        </section>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.step {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ui-text-highlighted);
}
.step span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.375rem;
  height: 1.375rem;
  border-radius: 9999px;
  background: var(--ui-primary);
  color: var(--ui-bg);
  font-size: 0.75rem;
}
.task-card {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  border-radius: 0.5rem;
  border: 1px solid var(--ui-border);
  font-size: 0.8125rem;
  text-align: left;
  color: var(--ui-text-toned);
  cursor: pointer;
  transition: border-color 120ms, background-color 120ms;
}
.task-card:hover {
  background: var(--ui-bg-elevated);
}
.task-card.active {
  border-color: var(--ui-primary);
  background: color-mix(in oklab, var(--ui-primary) 10%, transparent);
  color: var(--ui-primary);
  font-weight: 600;
}
</style>
