import type { BulletLevel, BulletPart, CVData, Experience, Project, SectionKey } from '@/types/cv'
import { CV_LANGUAGE_SECTION_LABELS, DEFAULT_SECTIONS_ORDER } from '@/types/cv'

/**
 * Generates a random 7-character alphanumeric string to serve as a unique ID.
 *
 * @returns A randomly generated string ID.
 */
export function generateId(): string {
  return Math.random().toString(36).substring(2, 9)
}

/**
 * Parses raw bullet inputs (which can be a string, array, or legacy description object)
 * into a structured array of BulletPart elements.
 *
 * @remarks
 * Recognizes prefixes to resolve bullet indentation:
 * - `#` prefix -> `header` (rendered bold in PDF/DOCX)
 * - `-` prefix -> `l1` (Level 1 bullet)
 * - `+` or `--` prefix -> `l2` (Level 2 bullet)
 * - `---` prefix -> `l3` (Level 3 bullet)
 *
 * @param bullets - The raw representation of bullet items.
 * @returns An array of parsed {@link BulletPart} structures.
 */
function parseBulletsToParts(bullets: unknown): BulletPart[] {
  if (!bullets) return []

  if (Array.isArray(bullets)) {
    return (bullets as any[]).map((p) => ({
      id: (p.id as string) || generateId(),
      type: (p.type as BulletLevel) || 'l1',
      text: (p.text as string) || '',
    }))
  }

  const parts: BulletPart[] = []
  let description = ''
  let items: string[] = []

  if (typeof bullets === 'string') {
    const lines = bullets
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
    description = lines[0] || ''
    items = lines.slice(1)
  } else {
    const obj = bullets as Record<string, unknown>
    description = (obj.description as string) || ''
    items = Array.isArray(obj.items) ? (obj.items as string[]) : []
  }

  if (description && description.trim()) {
    const cleanDesc = description.trim().replace(/^#\s*/, '')
    parts.push({ id: generateId(), type: 'header', text: cleanDesc })
  }

  items.forEach((item) => {
    if (item && item.trim()) {
      let raw = item.trim()
      let type: BulletLevel = 'l1'

      if (raw.startsWith('---')) {
        type = 'l3'
        raw = raw.replace(/^---\s*/, '')
      } else if (raw.startsWith('--')) {
        type = 'l2'
        raw = raw.replace(/^--\s*/, '')
      } else if (raw.startsWith('+')) {
        type = 'l2'
        raw = raw.replace(/^\+\s*/, '')
      } else if (raw.startsWith('-')) {
        type = 'l1'
        raw = raw.replace(/^-\s*/, '')
      }

      parts.push({ id: generateId(), type, text: raw })
    }
  })

  return parts
}

/** Converts imported legacy and current CV content to the model used by the renderers. */
export function normalizeCvContent(source: Partial<CVData> | Record<string, unknown>): CVData {
  const rawExp = Array.isArray(source.experiences)
    ? (JSON.parse(JSON.stringify(source.experiences)) as any[])
    : []
  const experiences: Experience[] = rawExp.map((exp) => ({
    position: exp.position || '',
    company: exp.company || '',
    location: exp.location || '',
    dates: exp.dates || '',
    pageBreakBefore: exp.pageBreakBefore === true,
    bullets: parseBulletsToParts(exp.bullets),
  }))

  const rawProj = Array.isArray(source.projects)
    ? (JSON.parse(JSON.stringify(source.projects)) as any[])
    : []
  const projects: Project[] = rawProj.map((proj) => ({
    projectName: proj.projectName || '',
    projectLink: proj.projectLink || '',
    overview: proj.overview || '',
    dates: proj.dates || '',
    technologies: proj.technologies || '',
    pageBreakBefore: proj.pageBreakBefore === true,
    bullets: parseBulletsToParts(proj.bullets),
  }))

  return {
    name: (source.name as string) || '',
    title: (source.title as string) || '',
    email: (source.email as string) || '',
    phone: (source.phone as string) || '',
    location: (source.location as string) || '',
    linkedin: (source.linkedin as string) || '',
    linkedin_placeholder: (source.linkedin_placeholder as string) || '',
    github: (source.github as string) || '',
    github_placeholder: (source.github_placeholder as string) || '',
    website: (source.website as string) || '',
    website_placeholder: (source.website_placeholder as string) || '',
    summary: (source.summary as string) || '',
    objective: (source.objective as string) || '',
    experiences,
    projects,
    projectIntro: (source.projectIntro as string) || '',
    skills: Array.isArray(source.skills) ? JSON.parse(JSON.stringify(source.skills)) : [],
    educations: Array.isArray(source.educations)
      ? JSON.parse(JSON.stringify(source.educations))
      : [],
    certificates: Array.isArray(source.certificates)
      ? JSON.parse(JSON.stringify(source.certificates))
      : [],
    customSections: Array.isArray(source.customSections)
      ? source.customSections.map((section: any) => ({
          id: String(section.id || generateId()),
          title: String(section.title || 'Custom Section'),
          preset: ['experience', 'summary', 'skills'].includes(section.preset) ? section.preset : 'experience',
          experienceStyle: ['inherit', 'hierarchy', 'classic', 'role-company', 'one-line'].includes(section.experienceStyle)
            ? section.experienceStyle
            : section.preset
              ? 'hierarchy'
              : 'inherit',
          showCompanyDates: typeof section.showCompanyDates === 'boolean' ? section.showCompanyDates : true,
          showPosition: typeof section.showPosition === 'boolean'
            ? section.showPosition
            : !section.preset && Array.isArray(section.entries) && section.entries.some((entry: any) => String(entry.position || '').trim()),
          showPositionDates: typeof section.showPositionDates === 'boolean' ? section.showPositionDates : false,
          summaryText: String(section.summaryText || ''),
          skills: Array.isArray(section.skills) ? JSON.parse(JSON.stringify(section.skills)) : [],
          entries: Array.isArray(section.entries)
            ? section.entries.map((entry: any) => ({
                position: String(entry.position || ''),
                company: String(entry.company || ''),
                location: String(entry.location || ''),
                dates: String(entry.dates || ''),
                positionDates: String(entry.positionDates || ''),
                pageBreakBefore: entry.pageBreakBefore === true,
                bullets: parseBulletsToParts(entry.bullets),
              }))
            : [],
        }))
      : [],
    profileImage: (source.profileImage as string | null) ?? null,
    profileImageType: (source.profileImageType as string | null) ?? null,
  }
}

/** Appends standard sections missing from older imports, preserving their chosen order. */
export function normalizeSectionOrder(value: unknown): SectionKey[] {
  if (!Array.isArray(value)) return [...DEFAULT_SECTIONS_ORDER]
  const order = value as SectionKey[]
  return [...order, ...DEFAULT_SECTIONS_ORDER.filter((key) => !order.includes(key))]
}

/** Defaults to displaying either the objective or the summary for imported CVs. */
export function normalizeDisabledSections(value: unknown): SectionKey[] {
  if (!Array.isArray(value)) return ['objective']
  const disabled = [...value] as SectionKey[]
  if (!disabled.includes('summary') && !disabled.includes('objective')) disabled.push('summary')
  return disabled
}

/** Resolves the same built-in PDF headings for the browser and the CLI. */
export function resolvePdfSectionLabels(
  language: string,
  overrides: Record<string, unknown>,
): Record<SectionKey, string> {
  const defaults = (CV_LANGUAGE_SECTION_LABELS[language] ?? CV_LANGUAGE_SECTION_LABELS.English) as Record<SectionKey, string>
  return Object.fromEntries(Object.entries(defaults).map(([key, label]) => {
    const override = overrides[key]
    return [key, (typeof override === 'string' && override.trim()) || label]
  })) as Record<SectionKey, string>
}
