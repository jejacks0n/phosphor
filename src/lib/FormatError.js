// A plugin format's call that was wrong (a bad argument), as opposed to Phosphor's own words: the field it was at. On
// its own, so the writer (AnsiFile.js), which end-to-end tests load in Node, imports nothing of the page's i18n.
export class FormatError extends Error {
  constructor(field) {
    super(field);
    this.field = field;
  }
}
