import { readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { auditCv } from '@/utils/cvAudit'
import { exportCoverLetterDocx, exportDocx } from '@/utils/docxExporter'
import { normalizeCoverLetter } from '@/utils/coverLetterData'
import { renderCoverLetterPdf } from '@/utils/pdf/renderCoverLetter'
import { renderCv } from '@/utils/pdf/renderCv'
import type { CoverLetterData } from '@/types/cv'
import { DEFAULT_CV_TEMPLATE } from '@/types/cv'
import { normalizePayload, validatePayload } from './payload'
import { validateFormatConfig, type CvFormatConfig } from './format'

const HELP = `Fynx CV CLI

Usage:
  fynx-cv decode <preview-link>
  fynx-cv validate <content.json|preview-link> [--config <config.json>] [--json]
  fynx-cv audit <content.json|preview-link> [--config <config.json>] [--font-regular <font.ttf> --font-bold <font.ttf>] [--jd <job-description.txt>] [--json]
  fynx-cv link <content.json> [--config <config.json>] [--base <url>] [--api <url>]
  fynx-cv share <content.json> [--config <config.json>] [--base <url>] [--api <url>]
  fynx-cv create <content.json|preview-link> [--config <config.json>] --output <cv.pdf|cv.docx> [--cover-letter-output <path>] [--api <url>]

The output extension selects PDF or DOCX. A written cover letter is exported in the same format as a sibling *_Cover_Letter file unless --cover-letter-output sets another path.
For custom PDF fonts, pass --font-regular <font.ttf> and --font-bold <font.ttf>.
The CLI validates structure and CV quality. Truth still comes from the fact bank used by the agent skill.`
const DEFAULT_SHARE_API = 'https://cv-editor-share-worker.phambuinamphuong.workers.dev'

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function jsonOutput(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve(path), 'utf8'))
}

function hasCoverLetterContent(letter?: CoverLetterData): letter is CoverLetterData {
  return !!letter && Boolean(
    letter.greeting?.trim()
    || letter.openingParagraph?.trim()
    || letter.bodyParagraphs?.some((paragraph) => paragraph.trim())
    || letter.closingParagraph?.trim()
    || letter.signOff?.trim(),
  )
}

/** Resolves both artifacts before rendering and keeps the cover letter in the requested format. */
function createOutputPaths(output: string | undefined, format: 'pdf' | 'docx', coverLetter?: CoverLetterData) {
  if (!output) throw new Error('create requires --output <cv.pdf|cv.docx>')
  const outputPath = resolve(output)
  const extension = extname(outputPath)
  const letter = hasCoverLetterContent(coverLetter) ? coverLetter : undefined
  const letterOption = option('--cover-letter-output')
  if (letterOption && !letter) {
    throw new Error('--cover-letter-output requires non-empty coverLetter content in content.json')
  }
  const letterOutput = letter ? resolve(letterOption ?? resolve(
    dirname(outputPath),
    `${basename(outputPath, extension)}_Cover_Letter.${format}`,
  )) : undefined
  if (letterOutput === outputPath) throw new Error('CV and cover letter outputs must be different files')
  if (format === 'docx' && letterOption && extname(letterOption).toLowerCase() !== '.docx') {
    throw new Error('--cover-letter-output must have a .docx extension for Word export')
  }
  return { outputPath, letter, letterOutput }
}

async function decodePreviewLink(link: string, api: string): Promise<unknown> {
  const url = new URL(link)
  const shareId = url.searchParams.get('cv')
  if (shareId) {
    const response = await fetch(`${api.replace(/\/+$/, '')}/api/shares/${encodeURIComponent(shareId)}`)
    if (!response.ok) throw new Error(`Share Worker returned HTTP ${response.status}`)
    const result = await response.json() as { payload?: string }
    if (!result.payload) throw new Error('Share Worker returned no CV payload')
    return JSON.parse(inflateRawSync(Buffer.from(result.payload, 'base64url')).toString('utf8'))
  }
  const packed = url.hash.match(/#cv=z:([^&\s]+)/)?.[1]
  if (packed) return JSON.parse(inflateRawSync(Buffer.from(packed, 'base64url')).toString('utf8'))
  throw new Error('Link does not contain a supported Fynx CV preview payload')
}

function shareLink(value: unknown, base: string): string {
  const packed = deflateRawSync(Buffer.from(JSON.stringify(value)))
  const url = new URL(base)
  url.searchParams.set('view', 'preview')
  return `${url.toString()}#cv=z:${packed.toString('base64url')}`
}

/** Creates a three-day Worker link for normalized editor state. */
async function createShortShareLink(value: unknown, base: string, api: string): Promise<{ url: string; expiresAt?: number }> {
  const packed = deflateRawSync(Buffer.from(JSON.stringify(value))).toString('base64url')
  const response = await fetch(`${api.replace(/\/+$/, '')}/api/shares`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: packed }),
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(detail.error ?? `Share Worker returned HTTP ${response.status}`)
  }
  const result = await response.json() as { id?: string; expiresAt?: number }
  if (!result.id) throw new Error('Share Worker returned no link id')
  const url = new URL(base)
  url.searchParams.set('view', 'preview')
  url.searchParams.set('cv', result.id)
  return { url: url.toString(), expiresAt: result.expiresAt }
}

async function loadPdfFonts(group: 'notosans' | 'garamond') {
  const fontDir = resolve(dirname(fileURLToPath(import.meta.url)), 'fonts')
  const files = group === 'notosans'
    ? ['NotoSans-Regular-normal.js', 'NotoSans-Bold-normal.js']
    : ['EBGaramond-Regular-normal.js', 'EBGaramond-Bold-normal.js']
  const vars = group === 'notosans' ? ['fontNoto', 'fontNotoBold'] : ['fontEbg', 'fontEbgBold']
  const [regular, bold] = await Promise.all(
    files.map(async (file) => {
      const source = await readFile(resolve(fontDir, file), 'utf8')
      const encoded = source.match(/var \w+ = '([A-Za-z0-9+/=]+)'/)
      if (!encoded) throw new Error(`Invalid embedded font data: ${file}`)
      return encoded[1]
    }),
  )
  // The shared PDF renderer reads browser-style globals; load only the requested CLI font pair.
  const currentWindow = (globalThis as unknown as { window?: Record<string, string> }).window ?? {}
  Object.assign(globalThis, { window: { ...currentWindow, [vars[0]!]: regular, [vars[1]!]: bold } })
}

async function loadCustomPdfFonts(regularPath: string, boldPath: string) {
  const files = await Promise.all([regularPath, boldPath].map((path) => readFile(resolve(path))))
  for (const [index, file] of files.entries()) {
    const signature = file.subarray(0, 4).toString('binary')
    if (signature !== '\u0000\u0001\u0000\u0000' && signature !== 'true') {
      throw new Error(`${index === 0 ? 'Regular' : 'Bold'} custom font must be a TrueType .ttf file`)
    }
  }
  // The shared renderer reads embedded font data from these browser-style globals.
  const currentWindow = (globalThis as unknown as { window?: Record<string, string> }).window ?? {}
  Object.assign(globalThis, {
    window: {
      ...currentWindow,
      customFontRegular: files[0]!.toString('base64'),
      customFontBold: files[1]!.toString('base64'),
    },
  })
}

async function main() {
  const [command, input] = process.argv.slice(2)
  if (!command || command === '--help' || command === '-h') {
    process.stdout.write(`${HELP}\n`)
    return
  }
  if (!input) throw new Error(`Missing input JSON file.\n\n${HELP}`)

  const api = option('--api') ?? process.env.CV_EDITOR_SHARE_API_URL ?? DEFAULT_SHARE_API
  if (command === 'decode') {
    jsonOutput(await decodePreviewLink(input, api))
    return
  }

  const raw = /^https?:\/\//i.test(input) ? await decodePreviewLink(input, api) : await readJson(input)
  const configPath = option('--config')
  const suppliedConfig = configPath ? await readJson(configPath) : (raw as Record<string, unknown>).config
  const errors = [...validatePayload(raw), ...(suppliedConfig === undefined ? [] : validateFormatConfig(suppliedConfig))]
  if (command === 'validate') {
    if (process.argv.includes('--json')) jsonOutput({ ok: errors.length === 0, errors })
    else process.stdout.write(errors.length ? `${errors.join('\n')}\n` : 'VALID\n')
    if (errors.length) process.exitCode = 2
    return
  }
  if (errors.length) throw new Error(errors.join('\n'))

  const createOutput = command === 'create' ? option('--output') : undefined
  const format = extname(createOutput ?? '').toLowerCase() === '.docx' ? 'docx' : 'pdf'
  const payload = normalizePayload(
    raw,
    suppliedConfig as CvFormatConfig | undefined,
    format === 'docx' ? DEFAULT_CV_TEMPLATE : undefined,
  )
  if (command === 'link') {
    const base = option('--base') ?? 'https://cv-editor.fynx.io.vn'
    try {
      const result = await createShortShareLink(payload, base, api)
      process.stdout.write(`${result.url}\n`)
      if (result.expiresAt) process.stderr.write(`Preview link expires ${new Date(result.expiresAt).toISOString()}; anyone with it can view the CV.\n`)
    } catch (error) {
      process.stderr.write(`Share Worker unavailable (${error instanceof Error ? error.message : String(error)}); using an offline link.\n`)
      process.stdout.write(`${shareLink(payload, base)}\n`)
    }
    return
  }

  if (command === 'share') {
    const base = option('--base') ?? 'https://cv-editor.fynx.io.vn'
    try {
      const result = await createShortShareLink(payload, base, api)
      process.stdout.write(`${result.url}\n`)
      if (result.expiresAt) process.stderr.write(`Short link expires ${new Date(result.expiresAt).toISOString()}; anyone with it can view the CV.\n`)
    } catch (error) {
      process.stderr.write(`Share Worker unavailable (${error instanceof Error ? error.message : String(error)}); using an offline link.\n`)
      process.stdout.write(`${shareLink(payload, base)}\n`)
    }
    return
  }

  const coverLetter = format === 'docx' && payload.coverLetter
    ? normalizeCoverLetter(payload.coverLetter, payload.cv)
    : payload.coverLetter
  const outputs = command === 'create' ? createOutputPaths(createOutput, format, coverLetter) : undefined
  if (outputs && format === 'docx') {
    const { outputPath, letter, letterOutput } = outputs
    const cv = await exportDocx(payload)
    const cover = letter && letterOutput ? await exportCoverLetterDocx({
      coverLetter: letter,
      selectedFont: payload.selectedFont,
      customFontName: payload.customFontName,
      sizeMultiplier: payload.sizeMultiplier,
    }) : undefined
    await writeFile(outputPath, Buffer.from(await cv.arrayBuffer()))
    if (cover && letterOutput) await writeFile(letterOutput, Buffer.from(await cover.arrayBuffer()))
    jsonOutput({ ok: true, output: outputPath, coverLetterOutput: letterOutput })
    return
  }

  Object.assign(globalThis, { window: {} })
  let renderSelectedFont = payload.selectedFont
  const regularFontPath = option('--font-regular')
  const boldFontPath = option('--font-bold')
  if (Boolean(regularFontPath) !== Boolean(boldFontPath)) {
    throw new Error('Custom fonts require both --font-regular and --font-bold')
  }
  if (regularFontPath && boldFontPath) {
    if (payload.selectedFont !== 'custom') throw new Error('Set config.selectedFont to "custom" when supplying custom font files')
    if (!['English', 'Vietnamese', 'en', 'vi'].includes(payload.language)) {
      throw new Error('Custom font files are currently supported for English and Vietnamese CVs; CJK languages use bundled Noto fonts')
    }
    await loadCustomPdfFonts(regularFontPath, boldFontPath)
  } else if (payload.selectedFont === 'custom') {
    throw new Error('config.selectedFont is "custom"; provide --font-regular and --font-bold TrueType files')
  }

  const renderOptions = {
    cv: payload.cv,
    template: payload.template,
    language: payload.language,
    sizeMultiplier: payload.sizeMultiplier,
    selectedFont: renderSelectedFont,
    customFontName: payload.customFontName,
    sectionsOrder: payload.sectionsOrder,
    disabledSections: payload.disabledSections,
    bulletChars: payload.bulletChars,
    experienceHeaderStyle: payload.experienceHeaderStyle,
    experienceCompanyMode: payload.experienceCompanyMode,
    sectionBreakWrap: payload.sectionBreakWrap,
    avatarStyle: payload.avatarStyle,
    sectionLabels: payload.customSectionLabels,
  }
  let rendered = renderCv(renderOptions)
  if (!rendered.ok && (rendered.needsFonts === 'notosans' || rendered.needsFonts === 'garamond')) {
    await loadPdfFonts(rendered.needsFonts)
    rendered = renderCv(renderOptions)
  }
  if (!rendered.ok) throw new Error(`CLI PDF output cannot load embedded ${rendered.needsFonts} fonts. Render this language in the web app.`)

  if (command === 'audit') {
    const jdPath = option('--jd')
    const result = auditCv({
      cv: payload.cv,
      disabledSections: payload.disabledSections,
      pageCount: rendered.pages,
      bulletChars: payload.bulletChars,
      customSectionLabels: payload.customSectionLabels,
      jobDescription: jdPath ? await readFile(resolve(jdPath), 'utf8') : '',
      coverLetter: payload.coverLetter,
    })
    if (process.argv.includes('--json')) jsonOutput(result)
    else {
      process.stdout.write(`Score: ${result.score}/100\nPages: ${rendered.pages}\n`)
      result.findings.forEach((finding) =>
        process.stdout.write(`[${finding.severity}] ${finding.title.English}: ${finding.detail.English}\n`),
      )
    }
    if (result.findings.some((finding) => finding.severity === 'blocker')) process.exitCode = 1
    return
  }

  if (outputs) {
    const { outputPath, letter: coverLetter, letterOutput } = outputs
    await writeFile(outputPath, Buffer.from(rendered.doc.output('arraybuffer')))

    const result: Record<string, unknown> = {
      ok: true,
      output: outputPath,
      pages: rendered.pages,
      fontFellBack: rendered.fontFellBack,
    }
    if (coverLetter && letterOutput) {
      let letter = renderCoverLetterPdf({
        coverLetter,
        selectedFont: renderSelectedFont,
        customFontName: payload.customFontName,
        language: payload.language,
        sizeMultiplier: payload.sizeMultiplier,
      })
      if (!letter.ok && (letter.needsFonts === 'notosans' || letter.needsFonts === 'garamond')) {
        await loadPdfFonts(letter.needsFonts)
        letter = renderCoverLetterPdf({
          coverLetter,
          selectedFont: renderSelectedFont,
          customFontName: payload.customFontName,
          language: payload.language,
          sizeMultiplier: payload.sizeMultiplier,
        })
      }
      if (!letter.ok) throw new Error(`CLI cover letter output cannot load embedded ${letter.needsFonts} fonts.`)
      await writeFile(letterOutput, Buffer.from(letter.doc.output('arraybuffer')))
      result.coverLetterOutput = letterOutput
      result.coverLetterPages = letter.pages
    }
    jsonOutput(result)
    return
  }

  throw new Error(`Unknown command: ${command}\n\n${HELP}`)
}

main().catch((error: unknown) => {
  process.stderr.write(`fynx-cv: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 2
})
