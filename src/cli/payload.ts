import type { AvatarStyle, BulletChars, CoverLetterData, CVData, CvTemplate, ExperienceCompanyMode, ExperienceHeaderStyle, SectionKey } from '@/types/cv'
import { CV_LANGUAGE_SECTION_LABELS, DEFAULT_AVATAR_STYLE, DEFAULT_SECTION_LABELS, DEFAULT_SECTIONS_ORDER } from '@/types/cv'
import { DEFAULT_FORMAT_CONFIG, validateFormatConfig, type CvFormatConfig } from './format'
import { isReferenceDocxContent } from '@/utils/referenceDocxLayout'

export interface CvPayload {
  cv: CVData
  coverLetter?: CoverLetterData
  template: CvTemplate
  language: string
  sizeMultiplier: number
  selectedFont: string
  customFontName: string
  sectionsOrder: SectionKey[]
  disabledSections: SectionKey[]
  experienceHeaderStyle: ExperienceHeaderStyle
  experienceCompanyMode: ExperienceCompanyMode
  sectionBreakWrap: boolean
  bulletChars: BulletChars
  customSectionLabels: Record<SectionKey, string>
  avatarStyle: AvatarStyle
  referenceDocxLayout: boolean
}

const SECTION_KEYS: SectionKey[] = ['summary', 'objective', 'skills', 'experience', 'projects', 'education', 'certificates', 'page-break']
const BULLET_TYPES = new Set(['header', 'l1', 'l2', 'l3'])
const CUSTOM_PRESETS = new Set(['experience', 'summary', 'skills'])
const CUSTOM_EXPERIENCE_STYLES = new Set(['inherit', 'hierarchy', 'classic', 'role-company', 'one-line'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function requiredString(record: Record<string, unknown>, key: string, path: string, errors: string[]) {
  if (typeof record[key] !== 'string' || !(record[key] as string).trim()) errors.push(`${path}.${key} must be a non-empty string`)
}

function validateBullets(value: unknown, path: string, errors: string[]) {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array`)
    return
  }
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      errors.push(`${path}[${index}] must be an object`)
      return
    }
    if (typeof item.text !== 'string' || !item.text.trim()) errors.push(`${path}[${index}].text must be a non-empty string`)
    if (typeof item.type !== 'string' || !BULLET_TYPES.has(item.type)) errors.push(`${path}[${index}].type must be header, l1, l2, or l3`)
  })
}

export function validatePayload(value: unknown): string[] {
  const errors: string[] = []
  if (!isRecord(value)) return ['payload must be a JSON object']
  const content = isRecord(value.content) ? value.content : value
  const cv = content.cv
  if (!isRecord(cv)) return ['payload.cv must be an object']

  for (const key of ['name', 'email', 'phone']) requiredString(cv, key, 'cv', errors)
  for (const key of ['experiences', 'projects', 'skills', 'educations', 'certificates']) {
    if (!Array.isArray(cv[key])) errors.push(`cv.${key} must be an array`)
  }
  if (Array.isArray(cv.experiences)) {
    cv.experiences.forEach((item, index) => {
      if (!isRecord(item)) {
        errors.push(`cv.experiences[${index}] must be an object`)
        return
      }
      for (const key of ['position', 'company', 'dates']) requiredString(item, key, `cv.experiences[${index}]`, errors)
      if (item.pageBreakBefore !== undefined && typeof item.pageBreakBefore !== 'boolean') errors.push(`cv.experiences[${index}].pageBreakBefore must be a boolean`)
      validateBullets(item.bullets, `cv.experiences[${index}].bullets`, errors)
    })
  }
  if (Array.isArray(cv.projects)) {
    cv.projects.forEach((item, index) => {
      if (!isRecord(item)) {
        errors.push(`cv.projects[${index}] must be an object`)
        return
      }
      requiredString(item, 'projectName', `cv.projects[${index}]`, errors)
      if (item.pageBreakBefore !== undefined && typeof item.pageBreakBefore !== 'boolean') errors.push(`cv.projects[${index}].pageBreakBefore must be a boolean`)
      validateBullets(item.bullets, `cv.projects[${index}].bullets`, errors)
    })
  }
  const layout = isRecord(content.layout) ? content.layout : content
  if (layout.experienceCompanyMode !== undefined && !['single-title', 'separate-titles'].includes(String(layout.experienceCompanyMode))) errors.push('layout.experienceCompanyMode is unsupported')
  const validSection = (key: unknown) => SECTION_KEYS.includes(key as SectionKey) || (typeof key === 'string' && /^custom:[a-zA-Z0-9_-]+$/.test(key) && Array.isArray(cv.customSections) && cv.customSections.some((section) => isRecord(section) && `custom:${section.id}` === key))
  if (layout.sectionsOrder !== undefined && (!Array.isArray(layout.sectionsOrder) || layout.sectionsOrder.some((key) => !validSection(key)))) {
    errors.push('sectionsOrder contains an unsupported section')
  }
  if (Array.isArray(layout.sectionsOrder) && layout.sectionsOrder.filter((key) => key === 'page-break').length > 1) {
    errors.push('sectionsOrder may contain page-break only once')
  }
  if (layout.disabledSections !== undefined && (!Array.isArray(layout.disabledSections) || layout.disabledSections.some((key) => !validSection(key)))) {
    errors.push('disabledSections contains an unsupported section')
  }
  if (cv.customSections !== undefined && !Array.isArray(cv.customSections)) errors.push('cv.customSections must be an array')
  if (Array.isArray(cv.customSections)) cv.customSections.forEach((section, index) => {
    if (!isRecord(section) || typeof section.id !== 'string' || typeof section.title !== 'string' || !Array.isArray(section.entries)) {
      errors.push(`cv.customSections[${index}] needs id, title and entries`)
      return
    }
    if (section.preset !== undefined && (typeof section.preset !== 'string' || !CUSTOM_PRESETS.has(section.preset))) {
      errors.push(`cv.customSections[${index}].preset must be experience, summary, or skills`)
    }
    if (section.experienceStyle !== undefined && (typeof section.experienceStyle !== 'string' || !CUSTOM_EXPERIENCE_STYLES.has(section.experienceStyle))) {
      errors.push(`cv.customSections[${index}].experienceStyle is unsupported`)
    }
    for (const key of ['showCompanyDates', 'showPosition', 'showPositionDates']) {
      if (section[key] !== undefined && typeof section[key] !== 'boolean') errors.push(`cv.customSections[${index}].${key} must be a boolean`)
    }
    if (section.summaryText !== undefined && typeof section.summaryText !== 'string') errors.push(`cv.customSections[${index}].summaryText must be a string`)
    if (section.skills !== undefined && !Array.isArray(section.skills)) errors.push(`cv.customSections[${index}].skills must be an array`)
    if (Array.isArray(section.skills)) section.skills.forEach((skill, skillIndex) => {
      if (!isRecord(skill) || typeof skill.skill !== 'string' || typeof skill.description !== 'string') {
        errors.push(`cv.customSections[${index}].skills[${skillIndex}] needs string skill and description fields`)
      }
    })
    section.entries.forEach((entry, entryIndex) => {
      if (!isRecord(entry)) errors.push(`cv.customSections[${index}].entries[${entryIndex}] must be an object`)
      else {
        if (entry.pageBreakBefore !== undefined && typeof entry.pageBreakBefore !== 'boolean') errors.push(`cv.customSections[${index}].entries[${entryIndex}].pageBreakBefore must be a boolean`)
        if (entry.positionDates !== undefined && typeof entry.positionDates !== 'string') errors.push(`cv.customSections[${index}].entries[${entryIndex}].positionDates must be a string`)
        validateBullets(entry.bullets, `cv.customSections[${index}].entries[${entryIndex}].bullets`, errors)
      }
    })
  })
  return errors
}

/** Normalizes the CLI input while retaining the caller's default for older combined JSON. */
export function normalizePayload(value: unknown, formatOverride?: CvFormatConfig, defaultTemplate: CvTemplate = 'harvard'): CvPayload {
  const errors = validatePayload(value)
  if (errors.length) throw new Error(errors.join('\n'))
  const wrapper = value as Record<string, unknown>
  const raw = isRecord(wrapper.content) ? wrapper.content : wrapper
  const layout = isRecord(raw.layout) ? raw.layout : raw
  const format = formatOverride ?? (isRecord(wrapper.config) && validateFormatConfig(wrapper.config).length === 0 ? wrapper.config : isRecord(wrapper.content) ? DEFAULT_FORMAT_CONFIG : wrapper)
  const legacyCompanyMode = formatOverride
    ? (formatOverride as unknown as Record<string, unknown>).experienceCompanyMode
    : isRecord(wrapper.config) ? wrapper.config.experienceCompanyMode : undefined
  const language = typeof format.language === 'string' ? format.language : DEFAULT_FORMAT_CONFIG.language
  const languageLabels = CV_LANGUAGE_SECTION_LABELS[language] ?? DEFAULT_SECTION_LABELS
  const labels = isRecord(layout.sectionLabels) ? layout.sectionLabels : isRecord(layout.customSectionLabels) ? layout.customSectionLabels : {}
  const bulletChars = isRecord(format.bulletChars) ? format.bulletChars : {}
  const avatarStyle = isRecord(format.avatarStyle) ? format.avatarStyle : {}

  return {
    cv: raw.cv as unknown as CVData,
    coverLetter: isRecord(raw.coverLetter) ? (raw.coverLetter as unknown as CoverLetterData) : undefined,
    template: format.template === 'modern' || format.template === 'harvard' ? format.template : defaultTemplate,
    referenceDocxLayout: typeof format.referenceDocxLayout === 'boolean'
      ? format.referenceDocxLayout
      : isReferenceDocxContent(wrapper),
    language,
    sizeMultiplier: typeof format.sizeMultiplier === 'number' ? format.sizeMultiplier : DEFAULT_FORMAT_CONFIG.sizeMultiplier,
    selectedFont: typeof format.selectedFont === 'string' ? format.selectedFont : DEFAULT_FORMAT_CONFIG.selectedFont,
    customFontName: typeof format.customFontName === 'string' ? format.customFontName : '',
    sectionsOrder: Array.isArray(layout.sectionsOrder) ? (layout.sectionsOrder as SectionKey[]) : [...DEFAULT_SECTIONS_ORDER],
    disabledSections: Array.isArray(layout.disabledSections) ? (layout.disabledSections as SectionKey[]) : ['objective'],
    experienceHeaderStyle: format.experienceHeaderStyle === 'role-company' || format.experienceHeaderStyle === 'one-line' ? format.experienceHeaderStyle : 'classic',
    experienceCompanyMode: layout.experienceCompanyMode === 'single-title' || legacyCompanyMode === 'single-title' ? 'single-title' : 'separate-titles',
    sectionBreakWrap: format.sectionBreakWrap === true,
    bulletChars: {
      l1: typeof bulletChars.l1 === 'string' ? bulletChars.l1 : '•',
      l2: typeof bulletChars.l2 === 'string' ? bulletChars.l2 : '◦',
      l3: typeof bulletChars.l3 === 'string' ? bulletChars.l3 : '▪',
    },
    customSectionLabels: Object.fromEntries(SECTION_KEYS.map((key) => [key, typeof labels[key] === 'string' && labels[key] ? labels[key] : languageLabels[key]])) as Record<SectionKey, string>,
    avatarStyle: {
      shape: avatarStyle.shape === 'square' || avatarStyle.shape === 'circle' ? avatarStyle.shape : DEFAULT_AVATAR_STYLE.shape,
      position: avatarStyle.position === 'right' || avatarStyle.position === 'center' ? avatarStyle.position : DEFAULT_AVATAR_STYLE.position,
      size: avatarStyle.size === 'sm' || avatarStyle.size === 'lg' ? avatarStyle.size : DEFAULT_AVATAR_STYLE.size,
      fit: avatarStyle.fit === 'contain' ? 'contain' : DEFAULT_AVATAR_STYLE.fit,
    },
  }
}
