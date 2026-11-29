# Formatting config

`config.json` is optional. The CLI has a built-in default. If a file is passed with `--config`, it **replaces the whole default** and must provide every field. Section content, labels, and order belong in `content.json`; the config also controls the pagination behavior described below.

```json
{
  "template": "modern",
  "language": "English",
  "sizeMultiplier": 1.0,
  "selectedFont": "notosans",
  "customFontName": "",
  "experienceHeaderStyle": "classic",
  "sectionBreakWrap": false,
  "bulletChars": { "l1": "•", "l2": "◦", "l3": "▪" },
  "avatarStyle": { "shape": "rounded", "position": "left", "size": "md", "fit": "cover" }
}
```

`sectionBreakWrap: false` moves a section heading and its first entry to the next page when they do not fit, and keeps each Experience, Project, or custom experience entry together when it fits on one page. Entries taller than a page can still span pages. Turn it on to allow entries to split across pages. This pagination choice affects rendering, so it belongs in `config.json`.

`sizeMultiplier` scales body size `B` from 10.5 pt in 0.5 pt steps, clamped to 9.5–11.5 pt. The name uses `1.7 × B`, section headings use `1.15 × B`, contact details use `B - 0.5 pt`, and line height uses `B + 2 pt`. Vertical spacing keeps 10–14 pt before sections, 3–5 pt between the rule and body text, 6–8 pt between entries, and 1.5–3 pt between bullets. Harvard headings are uppercase; Modern keeps its v1.0.1 sentence-case style.

`template`, `selectedFont`, and `experienceHeaderStyle` default to the v1.0.1 PDF style (`modern`, `notosans`, and `classic`). Noto Sans and EB Garamond are embedded as separate font families. `arial`, `times`, and `custom` remain available. For a custom TrueType font, pass both `--font-regular <font.ttf>` and `--font-bold <font.ttf>` when creating or auditing a Latin-script CV whose config uses `selectedFont: "custom"`. Keep `sectionLabels`, `sectionsOrder`, `disabledSections`, `experienceCompanyMode`, and entry-level `pageBreakBefore` in `content.json`; they describe content structure and section placement.
