import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  BorderStyle,
  ExternalHyperlink,
  Tab,
  TabStopType,
  type IFontAttributesProperties,
  type IRunOptions,
} from 'docx'
import { CV_LANGUAGE_SECTION_LABELS } from '@/types/cv'
import type { BulletPart, CVData, CoverLetterData } from '@/types/cv'
import { cleanUrl, parseRichText } from '@/utils/richText'

/** Maps the PDF font choice to a font Word is likely to have. */
function docxFontName(selectedFont: string, customFontName?: string): string {
  if (selectedFont === 'notosans') return 'Noto Sans'
  if (selectedFont === 'arial') return 'Arial'
  if (selectedFont === 'custom' && customFontName?.trim()) return customFontName.trim()
  if (selectedFont === 'garamond') return 'EB Garamond'
  return 'Times New Roman'
}

const DEFAULT_LABELS = {
  summary: 'Summary',
  objective: 'Objective',
  skills: 'Skills',
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  certificates: 'Certificates',
}

/**
 * Options for configuring Microsoft Word docx generation.
 *
 * @public
 */
interface ExportDocxOptions {
  /** The core CV resume data object. */
  cv: CVData
  /** Section heading overrides. */
  customSectionLabels?: Partial<Record<string, string>>
  /** Language used for the default section headings. */
  language?: string
  /** Custom order to render the sections. */
  sectionsOrder: string[]
  /** List of disabled/hidden sections. */
  disabledSections: string[]
  /** Base font selection ('notosans' | 'arial' | 'custom'). */
  selectedFont: string
  /** Custom system font family name when using 'custom'. */
  customFontName?: string
  /** Bullet list bullet chars overrides. */
  bulletChars?: { l1: string; l2: string; l3: string }
  /** Experience header layout; one-line = COMPANY | Title + dates, no location. */
  experienceHeaderStyle?: 'classic' | 'role-company' | 'one-line'
  /** 'harvard' uses a thin black rule under headings; 'modern' a thicker grey one. */
  template?: 'harvard' | 'modern'
  /** Uses the Python reference's contact style, heading case, and Projects page. */
  referenceDocxLayout?: boolean
  /** Typography scale for standard CVs. Reference layout always uses the reference sizes. */
  sizeMultiplier: number
}

/**
 * Parses markdown inline styles in a string and generates corresponding Word TextRuns.
 *
 * @param text - The raw string with markdown symbols.
 * @param fontName - Font family name or Word script-specific font configuration.
 * @param size - Half-points size.
 * @param options - Additional styling controls.
 * @returns Array of docx {@link TextRun} components.
 */
function createRichTextRuns(
  text: string,
  fontName: string | IFontAttributesProperties,
  size: number,
  options?: { defaultBold?: boolean; defaultColor?: string },
): TextRun[] {
  const segments = parseRichText(text)
  return segments.map((seg) => {
    return new TextRun({
      text: seg.text,
      bold: seg.bold || (options?.defaultBold ?? false),
      italics: seg.italic,
      underline: seg.underline ? {} : undefined,
      font: fontName,
      size: size,
      color: options?.defaultColor,
    })
  })
}

const A4_WIDTH_TWIPS = 11906 // 21.0 cm
const A4_HEIGHT_TWIPS = 16838 // 29.7 cm
const MARGIN_TOP_BOTTOM_TWIPS = 737 // 1.3 cm
const MARGIN_LEFT_RIGHT_TWIPS = 907 // 1.6 cm
const CONTENT_WIDTH_TWIPS = 10091 // 17.8 cm, rounded separately from the page margins
const BULLET_INDENTS = { l1: 312, l2: 624, l3: 1080 } // Level 1 is 0.55 cm
const BULLET_HANGING = 181 // 0.32 cm
const CV_TEXT_COLOR = '111111'
const DEFAULT_BULLET_CHARS = { l1: '•', l2: '◦', l3: '▪' }

/** Keeps dates or links at the right margin without putting CV text in a table. */
function createTabbedLine(
  left: readonly TextRun[],
  right: readonly (TextRun | ExternalHyperlink)[],
  after: number,
  before = 0,
): Paragraph {
  return new Paragraph({
    spacing: { before, after, line: 269 },
    keepNext: true,
    tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH_TWIPS }],
    children: right.length ? [...left, new TextRun({ children: [new Tab()] }), ...right] : left,
  })
}

/** Packs the CV as an editable Word document in the requested section order. */
export async function exportDocx({
  cv,
  customSectionLabels = {},
  language = 'English',
  sectionsOrder,
  disabledSections,
  selectedFont,
  customFontName,
  bulletChars: configuredBullets,
  sizeMultiplier,
  experienceHeaderStyle: configuredHeader = 'classic',
  template: configuredTemplate = 'harvard',
  referenceDocxLayout: referenceLayout = false,
}: ExportDocxOptions): Promise<Blob> {
  const defaultLabels = CV_LANGUAGE_SECTION_LABELS[language] ?? CV_LANGUAGE_SECTION_LABELS.English
  const resolvedLabels = { ...DEFAULT_LABELS, ...defaultLabels }
  for (const key of Object.keys(DEFAULT_LABELS) as (keyof typeof DEFAULT_LABELS)[]) {
    const label = customSectionLabels[key]?.trim()
    if (label) resolvedLabels[key] = label
  }
  const scale = referenceLayout ? 1 : Math.min(1.6, Math.max(0.8, sizeMultiplier))
  const bodySize = Math.round(19 * scale)
  const contactSize = bodySize
  const titleSize = Math.round(21 * scale)
  const fontName = referenceLayout ? 'Noto Sans' : docxFontName(selectedFont, customFontName)
  const experienceHeaderStyle = referenceLayout ? 'one-line' : configuredHeader
  const template = referenceLayout ? 'harvard' : configuredTemplate
  const bulletChars = referenceLayout ? DEFAULT_BULLET_CHARS : configuredBullets ?? DEFAULT_BULLET_CHARS
  const font = { ascii: fontName, hAnsi: fontName, cs: fontName }
  const harvard = template === 'harvard'
  const children: Paragraph[] = []
  let pageBreakPending = false
  let hasRenderedSection = false

  /** Supplies the CV face, size, and color even when a viewer applies default styles. */
  const textRun = (text: string, options: IRunOptions = {}) =>
    new TextRun({ text, font, size: bodySize, color: CV_TEXT_COLOR, ...options })

  /** Applies the CV font and color to the editor's inline markup. */
  const richRuns = (text: string, defaultBold = false) =>
    createRichTextRuns(text, font, bodySize, { defaultBold, defaultColor: CV_TEXT_COLOR })

  /** Builds a clickable link for regular editor documents. */
  const hyperlink = (url: string, label: string, size = bodySize) => new ExternalHyperlink({
    link: cleanUrl(url),
    children: [textRun(label, { size, color: '115BCA', underline: {} })],
  })

  /** Uses a tab so the first text line and subsequent wrapped lines share an indent. */
  function addBullet(text: string, level: 'l1' | 'l2' | 'l3', after: number, underHeader = false) {
    const left = BULLET_INDENTS[level] + (underHeader ? 180 : 0)
    const glyph = bulletChars[level] || DEFAULT_BULLET_CHARS[level]
    children.push(new Paragraph({
      indent: { left, hanging: BULLET_HANGING },
      spacing: { before: 0, after, line: 269 },
      tabStops: [{ type: TabStopType.LEFT, position: left }],
      children: [
        new TextRun({ font, size: bodySize, color: CV_TEXT_COLOR, children: [glyph, new Tab()] }),
        ...richRuns(text),
      ],
    }))
  }

  /** Renders editor bullet levels and keeps a subheading with the following item. */
  function addBullets(rows: BulletPart[], after: number) {
    const hasHeader = rows.some(({ type, text }) => type === 'header' && text?.trim())
    for (const bullet of rows) {
      const text = bullet.text?.trim()
      if (!text) continue
      if (bullet.type === 'header') {
        children.push(new Paragraph({
          spacing: { before: 80, after: 40, line: 269 },
          keepNext: true,
          children: richRuns(text, true),
        }))
      } else {
        const level = bullet.type === 'l2' || bullet.type === 'l3' ? bullet.type : 'l1'
        addBullet(text, level, after, hasHeader)
      }
    }
  }

  /** Consumes a pending manual break only when an eligible section renders. */
  function addSectionTitle(title: string) {
    const pageBreakBefore = pageBreakPending && hasRenderedSection
    children.push(new Paragraph({
      spacing: { before: pageBreakBefore ? 0 : 160, after: 80, line: 264 },
      keepNext: true,
      pageBreakBefore,
      border: {
        bottom: {
          color: harvard ? '000000' : '333333',
          space: harvard ? 2 : 4,
          style: BorderStyle.SINGLE,
          size: harvard ? 6 : 12,
        },
      },
      children: [textRun(referenceLayout ? title.toUpperCase() : title, { bold: true, size: titleSize })],
    }))
    pageBreakPending = false
    hasRenderedSection = true
  }

  const name = cv.name?.trim()
  if (name) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40 },
      children: [textRun(referenceLayout ? name : name.toUpperCase(), {
        bold: true,
        size: Math.round(36 * scale),
      })],
    }))
  }
  if (cv.title?.trim()) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [textRun(cv.title.trim(), { size: bodySize + 2 })],
    }))
  }

  const gitHubUrl = cv.github?.trim() || ''
  const gitHubLabel = cv.github_placeholder?.trim() || gitHubUrl
  const contact = [cv.location, cv.email, cv.phone].map((value) => value?.trim()).filter(Boolean)
  if (referenceLayout && gitHubLabel) contact.push(gitHubLabel)
  if (contact.length) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 20, line: 264 },
      children: [textRun(contact.join(' | '), { size: contactSize })],
    }))
  }

  const socials: (TextRun | ExternalHyperlink)[] = []
  const profiles = [
    ...(referenceLayout ? [] : [[gitHubUrl, gitHubLabel]]),
    [cv.website, cv.website_placeholder],
    [cv.linkedin, cv.linkedin_placeholder],
  ]
  for (const [url, placeholder] of profiles) {
    const address = url?.trim() || ''
    const label = placeholder?.trim() || address
    if (!label) continue
    if (socials.length) socials.push(textRun(' | ', { size: contactSize }))
    socials.push(referenceLayout || !address
      ? textRun(label, { size: contactSize })
      : hyperlink(address, label, contactSize))
  }
  if (socials.length) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 80, line: 264 },
      children: socials,
    }))
  }

  sectionsOrder.forEach((secKey) => {
    if (secKey === 'page-break') {
      pageBreakPending = true
      return
    }
    if (disabledSections.includes(secKey)) return

    if (secKey === 'summary' || secKey === 'objective') {
      const text = cv[secKey]?.trim()
      if (!text) return
      addSectionTitle(resolvedLabels[secKey])
      children.push(new Paragraph({
        spacing: { before: 0, after: 60, line: 276 },
        children: richRuns(text),
      }))
    }

    if (secKey === 'skills') {
      const skills = cv.skills?.filter(({ skill, description }) => skill?.trim() || description?.trim())
      if (!skills?.length) return
      addSectionTitle(resolvedLabels.skills)
      for (const item of skills) {
        const label = item.skill?.trim() || ''
        const detail = item.description?.trim() || ''
        children.push(new Paragraph({
          spacing: { before: 0, after: 30, line: 269 },
          children: [
            ...(label ? [textRun(detail ? `${label}: ` : label, { bold: true })] : []),
            ...richRuns(detail),
          ],
        }))
      }
    }

    if (secKey === 'experience') {
      const entries = cv.experiences?.filter(({ position, company, dates, location, bullets }) =>
        position?.trim() || company?.trim() || dates?.trim() || location?.trim() || bullets?.length,
      )
      if (!entries?.length) return
      addSectionTitle(resolvedLabels.experience)
      entries.forEach((entry, index) => {
        const company = entry.company?.trim() || ''
        const position = entry.position?.trim() || ''
        const dates = entry.dates?.trim() || ''
        const location = entry.location?.trim() || ''
        const heading: TextRun[] = []
        if (experienceHeaderStyle === 'one-line') {
          if (company) heading.push(textRun(company, { bold: true }))
          if (company && position) heading.push(textRun('  |  '))
          if (position) heading.push(textRun(position, { bold: true }))
        } else if (experienceHeaderStyle === 'role-company') {
          if (position) heading.push(textRun(position, { bold: true }))
          if (company) heading.push(textRun(position ? `, ${company}` : company))
        } else {
          if (company) heading.push(textRun(company, { bold: true }))
          if (location) heading.push(textRun(company ? `, ${location}` : location, { italics: true }))
        }
        children.push(createTabbedLine(heading, dates ? [textRun(dates)] : [], 40, index === 0 ? 40 : 100))
        if (experienceHeaderStyle === 'classic' && position) {
          children.push(new Paragraph({
            keepNext: true,
            spacing: { before: 0, after: 40, line: 269 },
            children: richRuns(position, true),
          }))
        }
        addBullets(entry.bullets || [], 40)
      })
    }

    if (secKey === 'projects') {
      const entries = cv.projects?.filter(({ projectName, projectLink, dates, overview, technologies, bullets }) =>
        projectName?.trim() || projectLink?.trim() || dates?.trim() || overview?.trim() ||
        technologies?.trim() || bullets?.length,
      )
      if (!entries?.length) return
      if (referenceLayout && !sectionsOrder.includes('page-break')) pageBreakPending = true
      addSectionTitle(resolvedLabels.projects)
      if (cv.projectIntro?.trim()) {
        children.push(new Paragraph({ keepNext: true, children: richRuns(cv.projectIntro.trim(), true) }))
      }
      entries.forEach((entry, index) => {
        const title = entry.projectName?.trim() || ''
        const dates = entry.dates?.trim() || ''
        const url = entry.projectLink?.trim() || ''
        const overview = entry.overview?.trim()
        const technologies = entry.technologies?.trim()
        const bullets = entry.bullets || []
        const link = url ? hyperlink(url, url, bodySize - 2) : undefined
        children.push(createTabbedLine(
          title ? [textRun(title, { bold: true })] : [],
          dates ? [textRun(dates)] : link ? [link] : [],
          20,
          index === 0 ? 20 : 80,
        ))
        if (overview) {
          children.push(new Paragraph({
            spacing: { before: 0, after: 30, line: 269 },
            keepNext: !!technologies || bullets.some((bullet) => !!bullet.text?.trim()),
            children: referenceLayout ? [textRun(overview)] : richRuns(overview),
          }))
        }
        if (dates && link) children.push(new Paragraph({ children: [link] }))
        if (technologies) addBullet(`**Technologies:** ${technologies}`, 'l1', 30)
        addBullets(bullets, 30)
      })
    }

    if (secKey === 'education') {
      const entries = cv.educations?.filter(({ university, degree, gpa, graduationDate }) =>
        university?.trim() || degree?.trim() || gpa?.trim() || graduationDate?.trim(),
      )
      if (!entries?.length) return
      addSectionTitle(resolvedLabels.education)
      for (const entry of entries) {
        const university = entry.university?.trim()
        const date = entry.graduationDate?.trim()
        const gpa = entry.gpa?.trim()
        const detail = [entry.degree?.trim(), gpa && `GPA: ${gpa}`].filter(Boolean).join(' - ')
        children.push(createTabbedLine(
          university ? [textRun(referenceLayout ? university.toUpperCase() : university, { bold: true })] : [],
          date ? [textRun(date)] : [],
          20,
          20,
        ))
        if (detail) {
          children.push(new Paragraph({
            spacing: { before: 0, after: 40, line: 269 },
            children: richRuns(detail),
          }))
        }
      }
    }

    if (secKey === 'certificates') {
      const entries = cv.certificates?.filter((entry) =>
        entry.certName?.trim() || entry['issuer/description']?.trim() || entry.certDate?.trim(),
      )
      if (!entries?.length) return
      addSectionTitle(resolvedLabels.certificates)
      for (const entry of entries) {
        const name = entry.certName?.trim()
        const issuer = entry['issuer/description']?.trim()
        const date = entry.certDate?.trim()
        const heading = name ? [textRun(name, { bold: true })] : []
        if (issuer) heading.push(textRun(name ? `, ${issuer}` : issuer))
        children.push(createTabbedLine(heading, date ? [textRun(date)] : [], 40, 20))
      }
    }

    if (secKey.startsWith('custom:')) {
      const section = cv.customSections?.find((item) => `custom:${item.id}` === secKey)
      const preset = section?.preset ?? 'experience'
      const hasContent = preset === 'summary'
        ? !!section?.summaryText?.trim()
        : preset === 'skills'
          ? !!section?.skills?.some((skill) => skill.skill.trim() || skill.description.trim())
          : !!section?.entries.length
      if (section && hasContent) {
        addSectionTitle(customSectionLabels[secKey]?.trim() || section.title)
        if (preset === 'summary') {
          children.push(new Paragraph({ spacing: { after: 60 }, children: createRichTextRuns(section.summaryText!.trim(), fontName, bodySize) }))
        } else if (preset === 'skills') {
          section.skills?.forEach((skill) => {
            const runs = skill.skill.trim()
              ? [new TextRun({ text: `${skill.skill.trim()}: `, bold: true, font: fontName, size: bodySize }), ...createRichTextRuns(skill.description, fontName, bodySize)]
              : createRichTextRuns(skill.description, fontName, bodySize)
            if (runs.length) children.push(new Paragraph({ spacing: { after: 30 }, children: runs }))
          })
        } else {
          const style = section.experienceStyle ?? (section.preset ? 'hierarchy' : 'inherit')
          const appendBullets = (bullets: CVData['experiences'][number]['bullets']) => bullets.forEach((bullet) => {
            if (!bullet.text.trim()) return
            const glyph = bullet.type === 'l2' ? bulletChars.l2 : bullet.type === 'l3' ? bulletChars.l3 : bulletChars.l1
            children.push(new Paragraph({
              indent: bullet.type === 'header' ? undefined : { left: bullet.type === 'l3' ? 720 : bullet.type === 'l2' ? 540 : 360, hanging: 180 },
              children: [new TextRun({ text: bullet.type === 'header' ? '' : `${glyph}   `, font: fontName, size: bodySize }), ...createRichTextRuns(bullet.text, fontName, bodySize)],
            }))
          })
          section.entries.forEach((entry, index) => {
            if (index > 0) children.push(new Paragraph({ spacing: { before: 80 } }))
            if (style === 'hierarchy') {
              const company = [entry.company.trim(), entry.location.trim()].filter(Boolean).join(', ')
              const companyDate = section.showCompanyDates === false ? '' : entry.dates.trim()
              children.push(createTabbedLine(company ? [new TextRun({ text: company, bold: true, font: fontName, size: bodySize })] : [], companyDate ? [new TextRun({ text: companyDate, font: fontName, size: bodySize })] : [], 40))
              if ((section.showPosition ?? false) && entry.position.trim()) {
                const positionDate = section.showPositionDates ? entry.positionDates?.trim() || '' : ''
                children.push(createTabbedLine([new TextRun({ text: entry.position.trim(), bold: true, font: fontName, size: bodySize })], positionDate ? [new TextRun({ text: positionDate, font: fontName, size: bodySize })] : [], 40))
              }
            } else {
              const effectiveStyle = style === 'inherit' ? experienceHeaderStyle ?? 'classic' : style
              const title = entry.position.trim()
              const company = [entry.company.trim(), entry.location.trim()].filter(Boolean).join(', ')
              if (effectiveStyle === 'one-line') {
                const head = [company, title].filter(Boolean).join(' | ')
                children.push(createTabbedLine(head ? [new TextRun({ text: head, bold: true, font: fontName, size: bodySize })] : [], entry.dates ? [new TextRun({ text: entry.dates, font: fontName, size: bodySize })] : [], 40))
              } else if (effectiveStyle === 'role-company') {
                const head = [title, company].filter(Boolean).join(', ')
                children.push(createTabbedLine(head ? [new TextRun({ text: head, bold: true, font: fontName, size: bodySize })] : [], entry.dates ? [new TextRun({ text: entry.dates, font: fontName, size: bodySize })] : [], 40))
              } else {
                children.push(createTabbedLine(company ? [new TextRun({ text: company, bold: true, font: fontName, size: bodySize })] : [], entry.dates ? [new TextRun({ text: entry.dates, font: fontName, size: bodySize })] : [], 40))
                if (title) children.push(new Paragraph({ spacing: { after: 30 }, children: [new TextRun({ text: title, italics: true, font: fontName, size: bodySize })] }))
              }
            }
            appendBullets(entry.bullets)
          })
        }
      }
    }
  })

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font, size: bodySize, color: CV_TEXT_COLOR },
          paragraph: { spacing: { after: 200, line: 276 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH_TWIPS, height: A4_HEIGHT_TWIPS },
            margin: {
              top: MARGIN_TOP_BOTTOM_TWIPS,
              bottom: MARGIN_TOP_BOTTOM_TWIPS,
              left: MARGIN_LEFT_RIGHT_TWIPS,
              right: MARGIN_LEFT_RIGHT_TWIPS,
            },
          },
        },
        children,
      },
    ],
  })

  return Packer.toBlob(doc)
}

/**
 * Options for configuring Microsoft Word docx generation for Cover Letters.
 *
 * @public
 */
export interface ExportCoverLetterDocxOptions {
  /** The Cover Letter data object. */
  coverLetter: CoverLetterData
  /** Base font selection ('notosans' | 'arial' | 'custom'). */
  selectedFont: string
  /** Custom system font family name when using 'custom'. */
  customFontName?: string
  /** Typography sizing multiplier. */
  sizeMultiplier: number
}

/**
 * Generates a Microsoft Word (.docx) document from Cover Letter data.
 *
 * @remarks
 * Replicates the structure, margins, font selections, and rich text styling of the Cover Letter PDF.
 * Uses standard 1-inch margins and simple styling for a Harvard-style cover letter.
 *
 * @param options - Core export options including cover letter details and font configs.
 * @returns A promise resolving to the exported Word Document Blob.
 * @throws {@link Error} If DOCX generation or packing fails.
 * @public
 */
export async function exportCoverLetterDocx({
  coverLetter,
  selectedFont,
  customFontName,
  sizeMultiplier,
}: ExportCoverLetterDocxOptions): Promise<Blob> {
  const safeMultiplier = Math.min(1.6, Math.max(0.8, sizeMultiplier))
  const bodyPt = Math.max(10, Math.round(10 * safeMultiplier))
  const contactInfoPt = Math.max(9, Math.round(bodyPt * 0.9))
  const titlePt = Math.round(14 * safeMultiplier)

  const bodySize = bodyPt * 2
  const contactInfoSize = contactInfoPt * 2
  const titleHeaderSize = (titlePt + 2) * 2

  // Map font name
  const fontName = docxFontName(selectedFont, customFontName)

  const children: any[] = []

  // 1. Sender Name Header
  if (coverLetter.header.senderName?.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: coverLetter.header.senderName.trim().toUpperCase(),
            bold: true,
            size: titleHeaderSize,
            font: fontName,
          }),
        ],
      }),
    )
  }

  // 2. Personal Info line: location | email | phone
  const contactParts = [
    coverLetter.header.senderLocation,
    coverLetter.header.senderEmail,
    coverLetter.header.senderPhone,
  ].filter((p) => p?.trim())
  if (contactParts.length) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        border: {
          bottom: {
            color: '222222',
            space: 8,
            style: BorderStyle.SINGLE,
            size: 8, // thin line matching PDF
          },
        },
        children: [
          new TextRun({
            text: contactParts.join('  |  '),
            size: contactInfoSize,
            font: fontName,
            color: '333333',
          }),
        ],
      }),
    )
  }

  // 3. Date
  if (coverLetter.header.date?.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 120 },
        children: [
          new TextRun({
            text: coverLetter.header.date.trim(),
            size: bodySize,
            font: fontName,
          }),
        ],
      }),
    )
  }

  // Recipient Block (omitted from DOCX output per user request)


  // 5. Greeting
  if (coverLetter.greeting?.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 160 },
        children: [
          new TextRun({
            text: coverLetter.greeting.trim(),
            size: bodySize,
            font: fontName,
          }),
        ],
      }),
    )
  }

  // 6. Opening Paragraph
  if (coverLetter.openingParagraph?.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { before: 120, after: 160 },
        children: createRichTextRuns(coverLetter.openingParagraph.trim(), fontName, bodySize),
      }),
    )
  }

  // 7. Body Paragraphs
  if (coverLetter.bodyParagraphs && coverLetter.bodyParagraphs.length) {
    coverLetter.bodyParagraphs.forEach((p) => {
      if (p.trim()) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { before: 120, after: 160 },
            children: createRichTextRuns(p.trim(), fontName, bodySize),
          }),
        )
      }
    })
  }

  // 8. Closing Paragraph
  if (coverLetter.closingParagraph?.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { before: 120, after: 160 },
        children: createRichTextRuns(coverLetter.closingParagraph.trim(), fontName, bodySize),
      }),
    )
  }

  // 9. Sign-off
  if (coverLetter.signOff?.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 0 },
        children: createRichTextRuns(coverLetter.signOff.trim(), fontName, bodySize),
      }),
    )
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: fontName,
            size: bodySize,
          },
          paragraph: {
            spacing: {
              line: 268,
            },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440, // 1 inch
              bottom: 1440,
              left: 1440,
              right: 1440,
            },
          },
        },
        children,
      },
    ],
  })

  return Packer.toBlob(doc)
}

