# CLI handoff

Coding agents with a shell can use the bundled JavaScript CLI:

```bash
node <skill>/scripts/fynx-cv.mjs decode "<preview-link>"
node <skill>/scripts/fynx-cv.mjs validate content.json
node <skill>/scripts/fynx-cv.mjs create content.json --output cv.pdf
node <skill>/scripts/fynx-cv.mjs create content.json --output cv.docx
node <skill>/scripts/fynx-cv.mjs create content.json --config config.json --output cv.docx --cover-letter-output cover-letter.docx
node <skill>/scripts/fynx-cv.mjs create content.json --config config.json --output cv.pdf --cover-letter-output cover-letter.pdf
node <skill>/scripts/fynx-cv.mjs create "<preview-link>" --output cv.pdf
node <skill>/scripts/fynx-cv.mjs create content.json --config config.json --output cv.pdf
node <skill>/scripts/fynx-cv.mjs create content.json --config config.json --font-regular ./fonts/Regular.ttf --font-bold ./fonts/Bold.ttf --output cv.pdf
node <skill>/scripts/fynx-cv.mjs link content.json
node <skill>/scripts/fynx-cv.mjs link content.json --config config.json
node <skill>/scripts/fynx-cv.mjs share content.json --config config.json
node <skill>/scripts/fynx-cv.mjs audit content.json --jd job-description.txt
```

`--config` is optional but, if present, must be complete. `audit` is a static heuristic and should be used when the user requests a quality/ATS review. It cannot verify truth. It checks project context, dates, technology lines and reverse-chronological order alongside ATS and bullet evidence. `link` and `share` create a short Worker preview URL, with a compressed offline fallback if the Worker is unavailable. The CLI accepts old combined JSON as a migration path.

`create` accepts a content JSON file or an existing Fynx CV preview link. Use `--api` or `CV_EDITOR_SHARE_API_URL` for a non-default Share Worker. The `--output` extension selects PDF or DOCX. A written cover letter is exported as a sibling `<cv-name>_Cover_Letter` file in the same format. Use `--cover-letter-output` to choose another path with the matching extension.

DOCX uses the website's Word exporter and the same formatting options. A Python reference CV uses its reference layout automatically. Set optional `config.referenceDocxLayout` to `true` or `false` to select that layout explicitly. For custom DOCX fonts, set `config.customFontName` to the family name that Word should use.

The PDF renderer is shared with the website. To match the web preview exactly, render the same `content.json` and the same complete `config.json`; section order, project titles, company-role grouping and entry page breaks are read from content, while entry pagination is in `config.json`. With `sectionBreakWrap: false`, entries move whole to a fresh page when they fit on one page; entries taller than one page can split. Keep project names in the casing entered in the content file.

For a custom TrueType font, set `selectedFont` to `custom` and pass both `--font-regular` and `--font-bold` for `create` or `audit`. The CLI embeds the supplied files in Latin-script PDFs; use matching regular and bold weights. CJK output uses its bundled Noto fonts.

The Worker stores the compressed CV for three days; anyone with the link can view it until expiry. This is the normal preview-link path because it avoids URL length limits. Configure another Worker endpoint with `--api` or `CV_EDITOR_SHARE_API_URL`.

After finalizing the CV, run `link` and return its exact stdout URL with the JSON. If the Worker fallback warning appears, identify the URL as an offline fallback. Do not substitute the blank website URL.
