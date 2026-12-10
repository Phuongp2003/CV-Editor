import type { CoverLetterData, CVData } from '@/types/cv'

/** Imports cover-letter fields and fills missing sender details from the CV. */
export function normalizeCoverLetter(value: unknown, cv: CVData): CoverLetterData {
  const source = (value ?? {}) as Record<string, unknown>
  const header = (source.header ?? {}) as Record<string, unknown>
  const text = (value: unknown) => typeof value === 'string' ? value : ''
  const body = source.bodyParagraphs
  return {
    header: {
      senderName: text(header.senderName) || cv.name || text(header.name),
      senderEmail: text(header.senderEmail) || cv.email || text(header.email),
      senderPhone: text(header.senderPhone) || cv.phone || text(header.phone),
      senderLocation: text(header.senderLocation) || cv.location || text(header.location),
      date: text(header.date) || new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      recipientName: text(header.recipientName),
      recipientTitle: text(header.recipientTitle),
      recipientEmail: text(header.recipientEmail),
      companyName: text(header.companyName),
      companyAddress: text(header.companyAddress),
    },
    greeting: text(source.greeting),
    openingParagraph: text(source.openingParagraph),
    bodyParagraphs: Array.isArray(body) ? body.map(text) : [text(body)],
    closingParagraph: text(source.closingParagraph),
    signOff: text(source.signOff),
  }
}
