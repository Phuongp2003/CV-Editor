import { jsPDF } from 'jspdf'
import type { CoverLetterData } from '@/types/cv'
import { loadedFonts, resolvePdfFont } from '@/utils/fonts'
import { parseRichText } from '@/utils/richText'
import type { TextSegment } from '@/utils/richText'

export interface RenderCoverLetterOptions {
  coverLetter: CoverLetterData
  selectedFont: string
  customFontName?: string
  language: string
  sizeMultiplier: number
}

export type RenderCoverLetterResult =
  | { ok: true; doc: jsPDF; pages: number }
  | { ok: false; needsFonts: Exclude<ReturnType<typeof resolvePdfFont>['embed'], null> }

interface RichWord {
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
}

function segmentToWords(segments: TextSegment[]): RichWord[] {
  const words: RichWord[] = []
  segments.forEach((segment) => {
    const startsWithSpace = /^\s/.test(segment.text)
    const parts = segment.text.match(/\S+\s*/g) || (segment.text ? [segment.text] : [])
    parts.forEach((part, index) => {
      const leading = index === 0 && startsWithSpace ? segment.text.match(/^\s+/)?.[0] || '' : ''
      const text = leading && !part.startsWith(leading) ? leading + part : part
      words.push({ text, bold: segment.bold, italic: segment.italic, underline: segment.underline })
    })
  })
  return words
}

function wrapRichWords(
  doc: jsPDF,
  words: RichWord[],
  maxWidth: number,
  setFont: (style: string) => void,
): RichWord[][] {
  const lines: RichWord[][] = []
  let currentLine: RichWord[] = []
  let currentLineWidth = 0

  words.forEach((word) => {
    const style = word.bold && word.italic ? 'bolditalic' : word.bold ? 'bold' : word.italic ? 'italic' : 'normal'
    setFont(style)
    const wordWidth = doc.getTextWidth(word.text)
    if (currentLine.length && currentLineWidth + wordWidth > maxWidth) {
      lines.push(currentLine)
      currentLine = [word]
      currentLineWidth = wordWidth
    } else {
      currentLine.push(word)
      currentLineWidth += wordWidth
    }
  })

  if (currentLine.length) lines.push(currentLine)
  return lines
}

/** Renders the editor's cover-letter layout for both browser preview and CLI PDF output. */
export function renderCoverLetterPdf(options: RenderCoverLetterOptions): RenderCoverLetterResult {
  const { coverLetter } = options
  const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4', putOnlyUsedFonts: true })
  ;(doc as any).setCharSpace = function () {
    return this
  }
  doc.setTextColor('#000000')

  const safeMultiplier = Math.min(1.6, Math.max(0.8, options.sizeMultiplier))
  const bodySize = Math.max(10, Math.round(10 * safeMultiplier))
  const contactInfoSize = Math.max(9, Math.round(bodySize * 0.9))
  const titleSize = Math.round(14 * safeMultiplier)
  const lineHeight = Math.max(15, Math.round(16 * safeMultiplier))
  const paragraphGap = Math.max(10, Math.round(14 * safeMultiplier))
  const marginLeft = 40
  const midPage = doc.internal.pageSize.getWidth() / 2
  const marginRight = doc.internal.pageSize.getWidth() - 30
  const marginBottom = doc.internal.pageSize.getHeight() - 30
  const marginTop = 40
  let y = marginTop

  const resolved = resolvePdfFont(options.selectedFont, options.customFontName || '', options.language, JSON.stringify(coverLetter))
  const embedded = resolved.embed ? loadedFonts(resolved.embed) : null
  if (resolved.embed && !embedded) return { ok: false, needsFonts: resolved.embed }

  if (embedded) {
    doc.addFileToVFS('CvFont-normal.ttf', embedded.normal)
    doc.addFileToVFS('CvFont-bold.ttf', embedded.bold)
    doc.addFont('CvFont-normal.ttf', resolved.family, 'normal')
    doc.addFont('CvFont-bold.ttf', resolved.family, 'bold')
    doc.addFont('CvFont-normal.ttf', resolved.family, 'italic')
    doc.addFont('CvFont-bold.ttf', resolved.family, 'bolditalic')
  }

  const setFont = (style = 'normal') => doc.setFont(resolved.family, style as 'normal' | 'bold' | 'italic' | 'bolditalic')
  const checkAndAddPage = () => {
    if (y > marginBottom) {
      doc.addPage('a4', 'p')
      y = marginTop
    }
  }
  const startsWithPunctuation = (text?: string) => !!text && /^[,.;:?!\])}]/.test(text.trim())

  function drawRichText(text: string, x: number) {
    const maxWidth = marginRight - x
    text.split(/\r?\n/).forEach((paragraph, paragraphIndex) => {
      doc.setCharSpace(bodySize * 0.015)
      const lines = wrapRichWords(doc, segmentToWords(parseRichText(paragraph)), maxWidth, setFont)
      lines.forEach((line, lineIndex) => {
        if (paragraphIndex > 0 || lineIndex > 0) {
          y += lineIndex === 0 ? lineHeight + paragraphGap / 2 : lineHeight
          checkAndAddPage()
        }

        let lineWidth = 0
        line.forEach((word) => {
          const style = word.bold && word.italic ? 'bolditalic' : word.bold ? 'bold' : word.italic ? 'italic' : 'normal'
          setFont(style)
          lineWidth += doc.getTextWidth(word.text)
        })
        const remaining = maxWidth - lineWidth
        const gaps = line.slice(1).filter((word) => !startsWithPunctuation(word.text)).length
        const justify = lineIndex < lines.length - 1 && line.length > 1 && remaining > 0 && gaps > 0
        const extraSpace = justify ? remaining / gaps : 0
        let xPosition = x

        line.forEach((word, index) => {
          const style = word.bold && word.italic ? 'bolditalic' : word.bold ? 'bold' : word.italic ? 'italic' : 'normal'
          setFont(style)
          doc.text(word.text, xPosition, y)
          const wordWidth = doc.getTextWidth(word.text)
          if (word.underline) {
            doc.setLineWidth(0.4)
            doc.line(xPosition, y + 1, xPosition + wordWidth, y + 1)
          }
          xPosition += wordWidth
          if (justify && index < line.length - 1 && !startsWithPunctuation(line[index + 1]?.text)) xPosition += extraSpace
        })
      })
    })
    doc.setTextColor('#000000')
  }

  setFont('bold')
  doc.setFontSize(titleSize + 2)
  doc.setCharSpace((titleSize + 2) * 0.02)
  doc.text(coverLetter.header.senderName || 'SENDER NAME', midPage, y, { align: 'center' })
  y += Math.round((titleSize + 2) * 1.2)
  checkAndAddPage()

  setFont('normal')
  doc.setFontSize(contactInfoSize)
  doc.setTextColor('#333333')
  doc.setCharSpace(contactInfoSize * 0.015)
  const contactParts = [coverLetter.header.senderLocation, coverLetter.header.senderEmail, coverLetter.header.senderPhone]
    .filter((part) => part?.trim())
  if (contactParts.length) {
    doc.text(contactParts.join('  |  '), midPage, y, { align: 'center' })
    y += lineHeight
    checkAndAddPage()
  }

  doc.setLineWidth(1)
  doc.setDrawColor('#222222')
  doc.line(marginLeft, y - 4, marginRight, y - 4)
  y += paragraphGap
  checkAndAddPage()

  setFont('normal')
  doc.setFontSize(bodySize)
  doc.setTextColor('#000000')
  if (coverLetter.header.date) {
    doc.text(coverLetter.header.date, marginLeft, y)
    y += lineHeight + paragraphGap / 2
    checkAndAddPage()
  }
  if (coverLetter.greeting) {
    doc.text(coverLetter.greeting, marginLeft, y)
    y += lineHeight + paragraphGap / 2
    checkAndAddPage()
  }
  if (coverLetter.openingParagraph) {
    drawRichText(coverLetter.openingParagraph, marginLeft)
    y += lineHeight + paragraphGap
    checkAndAddPage()
  }
  coverLetter.bodyParagraphs?.forEach((paragraph) => {
    if (!paragraph.trim()) return
    drawRichText(paragraph, marginLeft)
    y += lineHeight + paragraphGap
    checkAndAddPage()
  })
  if (coverLetter.closingParagraph) {
    drawRichText(coverLetter.closingParagraph, marginLeft)
    y += lineHeight + paragraphGap
    checkAndAddPage()
  }
  if (coverLetter.signOff) {
    y += paragraphGap / 2
    checkAndAddPage()
    drawRichText(coverLetter.signOff, marginLeft)
  }

  doc.setProperties({ title: `${coverLetter.header.senderName || 'Cover Letter'} - Cover Letter`, creator: 'CV Editor' })
  return { ok: true, doc, pages: doc.getNumberOfPages() }
}
