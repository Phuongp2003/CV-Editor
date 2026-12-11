import { describe, expect, it } from 'vitest'
import { normalizePayload } from '@/cli/payload'
import { normalizeCoverLetter } from '@/utils/coverLetterData'

const content = {
  cv: {
    name: 'Sample Applicant',
    email: 'sample@example.com',
    phone: '12345',
    experiences: [],
    projects: [],
    skills: [],
    educations: [],
    certificates: [],
  },
  layout: {
    sectionsOrder: ['skills', 'summary'],
    disabledSections: [],
    sectionLabels: { skills: '  Technical Skills  ' },
  },
  coverLetter: { openingParagraph: 'Sample letter body.' },
}

describe('CLI PDF input defaults', () => {
  it('uses the editor defaults for legacy content-only imports', () => {
    const payload = normalizePayload(content)
    expect(payload.template).toBe('modern')
    expect(payload.sectionsOrder.slice(0, 2)).toEqual(['skills', 'summary'])
    expect(payload.sectionsOrder).toContain('projects')
    expect(payload.disabledSections).toEqual(['summary'])
    expect(payload.customSectionLabels.skills).toBe('Technical Skills')
    expect(normalizeCoverLetter(payload.coverLetter, payload.cv).header).toMatchObject({
      senderName: content.cv.name,
      senderEmail: content.cv.email,
      senderPhone: content.cv.phone,
    })
  })

  it('keeps an explicit Harvard template', () => {
    expect(normalizePayload({ ...content, template: 'harvard' }).template).toBe('harvard')
  })
})
