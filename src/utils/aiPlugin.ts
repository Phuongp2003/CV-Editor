const PLUGIN_NAME = 'fynx-cv-writer'
const MARKETPLACE_NAME = 'fynx-cv-tools'
export const MARKETPLACE_ADD_COMMAND =
  'codex plugin marketplace add Phuongp2003/CV_Editor --ref marketplace/fynx-cv-writer'
export const WRITER_SKILLS_ARCHIVE = 'fynx-cv-writer-skill.zip'
export const WRITER_INSTALL_URL = `codex://plugins/install/${PLUGIN_NAME}?marketplace=${MARKETPLACE_NAME}`

/** Opens an unsent ChatGPT Desktop draft with the marketplace plugin selected. */
export function writerChatUrl(request: string): string {
  const mention = `[@Fynx CV writer](plugin://${PLUGIN_NAME}@${MARKETPLACE_NAME})`
  return `codex://new?prompt=${encodeURIComponent(`${mention}\n\n${request}`)}`
}

/** Opens a ChatGPT Work chat with a starter prompt selected by the user. */
export function writerWebChatUrl(request: string): string {
  const url = new URL('https://chatgpt.com/')
  url.searchParams.set('prompt', request)
  url.searchParams.set('surface', 'work')
  return url.toString()
}

/** Accepts the actual ChatGPT link issued for a shared or published plugin. */
export function webPluginUrl(value: string | undefined): string | undefined {
  if (!value) return
  try {
    const url = new URL(value)
    if (url.origin === 'https://chatgpt.com' && !url.username && !url.password) return url.href
  } catch {
    return
  }
}
