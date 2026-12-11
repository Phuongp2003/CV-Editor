/** Recognizes the Python CV's content-only layout without changing PDF configuration. */
export function isReferenceDocxContent(content: Record<string, unknown>): boolean {
  if (content.content && typeof content.content === 'object' && !Array.isArray(content.content)) {
    content = content.content as Record<string, unknown>
  }
  const layout = content.layout
  return !!layout && typeof layout === 'object' && 'sectionsOrder' in layout &&
    Array.isArray(layout.sectionsOrder) && !('coverLetter' in content) &&
    !('experienceCompanyMode' in layout)
}
