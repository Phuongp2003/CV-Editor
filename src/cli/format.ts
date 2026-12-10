import type { AvatarStyle, BulletChars, CvTemplate, ExperienceHeaderStyle } from '@/types/cv'
import { DEFAULT_AVATAR_STYLE, DEFAULT_CV_TEMPLATE } from '@/types/cv'

/** Formatting only. Section content, labels and order belong to the content document. */
export interface CvFormatConfig {
  template: CvTemplate
  language: string
  sizeMultiplier: number
  selectedFont: string
  customFontName: string
  experienceHeaderStyle: ExperienceHeaderStyle
  sectionBreakWrap: boolean
  bulletChars: BulletChars
  avatarStyle: AvatarStyle
  /** Selects Python reference formatting for CV DOCX exports. */
  referenceDocxLayout?: boolean
}

export const DEFAULT_FORMAT_CONFIG: CvFormatConfig = {
  template: DEFAULT_CV_TEMPLATE,
  language: 'English',
  sizeMultiplier: 1,
  selectedFont: 'notosans',
  customFontName: '',
  experienceHeaderStyle: 'classic',
  sectionBreakWrap: false,
  bulletChars: { l1: '•', l2: '◦', l3: '▪' },
  avatarStyle: { ...DEFAULT_AVATAR_STYLE },
}

export function validateFormatConfig(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ['config must be an object']
  const config = value as Record<string, unknown>
  const errors: string[] = []
  const allowed = new Set(Object.keys(DEFAULT_FORMAT_CONFIG))
  for (const key of Object.keys(config)) {
    if (!allowed.has(key) && key !== 'experienceCompanyMode' && key !== 'referenceDocxLayout') {
      errors.push(`config.${key} is not a formatting option`)
    }
  }
  if (config.referenceDocxLayout !== undefined && typeof config.referenceDocxLayout !== 'boolean') errors.push('config.referenceDocxLayout must be a boolean')
  if (config.experienceCompanyMode !== undefined && !['single-title', 'separate-titles'].includes(String(config.experienceCompanyMode))) errors.push('config.experienceCompanyMode is unsupported')
  for (const key of allowed) if (!(key in config)) errors.push(`config.${key} is required`)
  if (config.template !== 'harvard' && config.template !== 'modern') errors.push('config.template must be harvard or modern')
  if (typeof config.language !== 'string' || !config.language.trim()) errors.push('config.language must be a non-empty string')
  if (typeof config.sizeMultiplier !== 'number' || !Number.isFinite(config.sizeMultiplier) || config.sizeMultiplier < 0.8 || config.sizeMultiplier > 1.6) errors.push('config.sizeMultiplier must be between 0.8 and 1.6')
  if (!['notosans', 'times', 'garamond', 'arial', 'custom'].includes(String(config.selectedFont))) errors.push('config.selectedFont is unsupported')
  if (typeof config.customFontName !== 'string') errors.push('config.customFontName must be a string')
  if (!['classic', 'role-company', 'one-line'].includes(String(config.experienceHeaderStyle))) errors.push('config.experienceHeaderStyle is unsupported')
  if (typeof config.sectionBreakWrap !== 'boolean') errors.push('config.sectionBreakWrap must be a boolean')
  const bullets = config.bulletChars as Record<string, unknown> | undefined
  if (!bullets || typeof bullets !== 'object' || !['l1', 'l2', 'l3'].every((key) => typeof bullets[key] === 'string') || Object.keys(bullets).some((key) => !['l1', 'l2', 'l3'].includes(key))) errors.push('config.bulletChars must contain only l1, l2 and l3 strings')
  const avatar = config.avatarStyle as Record<string, unknown> | undefined
  if (!avatar || typeof avatar !== 'object' || !['square', 'rounded', 'circle'].includes(String(avatar.shape)) || !['left', 'right', 'center'].includes(String(avatar.position)) || !['sm', 'md', 'lg'].includes(String(avatar.size)) || !['cover', 'contain'].includes(String(avatar.fit)) || Object.keys(avatar).some((key) => !['shape', 'position', 'size', 'fit'].includes(key))) errors.push('config.avatarStyle must contain valid shape, position, size and fit')
  return errors
}
