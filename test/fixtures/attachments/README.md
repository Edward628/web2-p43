# Attachment fixtures (D-029)

Made on 2026-12-19 on the dev machine, for `test/files.test.js` and `test/attachments.test.js`.
The author name in them, „Popescu Ana”, is made up.

- `libreoffice.pdf`: LibreOffice 26.2 (Writer, headless `--convert-to pdf`) from a document whose
  author is „Popescu Ana”. The author is in `/Author` as UTF-16 hex and in the XMP `dc:creator`.
- `libreoffice-pdfa.pdf`: the same document exported as PDF/A-2 (`SelectPdfVersion` 2).
- `libreoffice-comment.pdf`: the same kind of document with a title, subject and keywords naming
  the author and a comment of theirs, exported with `ExportNotes`: the comment's author is its `/T`.
- `chromium.pdf`: Chromium (Playwright `page.pdf`) printing a page titled „Tema 3 Popescu Ana”
  with `<meta name="author">`; Chromium writes the title, not the author.
- `tiny.png`, `tiny.jpg`, `tiny.webp`: an 8×4 canvas from Chromium's `toDataURL`.

PDFs from Word and Google Docs are not here: none was available (D-029).
