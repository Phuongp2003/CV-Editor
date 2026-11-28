/**
 * Embedded PDF fonts are big (Noto Sans and EB Garamond ~1 MB each, CJK 15-27 MB each), so they load on demand
 * instead of blocking every page load. Standard PDF fonts (Times, Helvetica) need nothing.
 */
type Group = 'notosans' | 'garamond' | 'ja' | 'ko' | 'zh' | 'custom'

const FILES: Record<Exclude<Group, 'custom'>, { files: [string, string]; vars: [string, string] }> = {
  notosans: { files: ['NotoSans-Regular-normal.js', 'NotoSans-Bold-normal.js'], vars: ['fontNoto', 'fontNotoBold'] },
  garamond: { files: ['EBGaramond-Regular-normal.js', 'EBGaramond-Bold-normal.js'], vars: ['fontEbg', 'fontEbgBold'] },
  ja: { files: ['NotoSansJP-Regular-normal.js', 'NotoSansJP-Bold-normal.js'], vars: ['RegJap', 'Boldjap'] },
  ko: { files: ['NotoSansKR-Regular-normal.js', 'NotoSansKR-Bold-normal.js'], vars: ['KrRegular', 'KrBold'] },
  zh: { files: ['NotoSansSC-Regular-normal.js', 'NotoSansSC-Bold-normal.js'], vars: ['RegCN', 'BoldCN'] },
}

export function fontGroup(language: string): Group {
  if (language === 'Japanese' || language === 'ja') return 'ja'
  if (language === 'Korean' || language === 'ko') return 'ko'
  if (language === 'Chinese' || language === 'zh') return 'zh'
  return 'notosans'
}

/** Base64 TTF data for the group's regular/bold, or null if not loaded yet. */
export function loadedFonts(group: Group): { normal: string; bold: string } | null {
  const w = window as unknown as Record<string, string | undefined>
  if (group === 'custom') {
    return w.customFontRegular && w.customFontBold
      ? { normal: w.customFontRegular, bold: w.customFontBold }
      : null
  }
  const [n, b] = FILES[group].vars
  const normal = w[n]
  const bold = w[b]
  return normal && bold ? { normal, bold } : null
}

const pending = new Map<Group, Promise<void>>()

export function ensureFonts(group: Group): Promise<void> {
  if (loadedFonts(group)) return Promise.resolve()
  if (group === 'custom') return Promise.reject(new Error('Custom PDF fonts can only be loaded by the CLI'))
  const existing = pending.get(group)
  if (existing) return existing
  const base = import.meta.env.BASE_URL || '/'
  const p = Promise.all(
    FILES[group].files.map(
      (file) =>
        new Promise<void>((resolve, reject) => {
          const s = document.createElement('script')
          s.src = `${base}fonts/${file}`
          s.onload = () => resolve()
          s.onerror = () => reject(new Error(`Failed to load font ${file}`))
          document.head.appendChild(s)
        }),
    ),
  ).then(() => undefined)
  pending.set(group, p)
  p.catch(() => pending.delete(group))
  return p
}

/** True when text only uses characters the standard PDF fonts (WinAnsi) can draw. */
export function isWinAnsi(text: string): boolean {
  return !/[^\x00-\xFF•–—‘’“”…€ŒœŠšŸŽžƒˆ˜†‡‰‹›™]/.test(
    text,
  )
}

export type PdfFontChoice = 'notosans' | 'times' | 'garamond' | 'arial' | 'custom'

export function normalizeFontChoice(v: string): PdfFontChoice {
  return (['notosans', 'times', 'garamond', 'arial', 'custom'] as const).includes(v as PdfFontChoice)
    ? (v as PdfFontChoice)
    : 'times'
}

export interface ResolvedFont {
  /** jsPDF family name to use with setFont. */
  family: string
  /** Embedded font group to register, or null for a standard PDF font. */
  embed: Group | null
  /** Set when the user's choice could not render the text and we fell back. */
  fellBack: boolean
}

export function resolvePdfFont(choice: string, customName: string, language: string, text: string): ResolvedFont {
  const group = fontGroup(language)
  if (group !== 'notosans') return { family: 'NotoSans', embed: group, fellBack: false }
  const c = normalizeFontChoice(choice)
  if (c === 'notosans') return { family: 'NotoSans', embed: 'notosans', fellBack: false }
  if (c === 'garamond') return { family: 'EBGaramond', embed: 'garamond', fellBack: false }
  if (c === 'custom') {
    const fonts = window as unknown as Record<string, string | undefined>
    if (fonts.customFontRegular && fonts.customFontBold) return { family: 'CustomFont', embed: 'custom', fellBack: false }
  }
  let family = c === 'arial' ? 'helvetica' : 'times'
  if (c === 'custom') {
    const name = customName.trim().toLowerCase()
    family = /arial|sans|helvetica|inter|roboto|system/.test(name)
      ? 'helvetica'
      : /courier|mono/.test(name)
        ? 'courier'
        : 'times'
  }
  if (!isWinAnsi(text)) return { family: 'NotoSans', embed: 'notosans', fellBack: true }
  return { family, embed: null, fellBack: false }
}
