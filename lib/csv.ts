/**
 * CSV cell escaping, safe for a file a person will open in a spreadsheet.
 *
 * Two separate jobs, in this order:
 *
 * 1. Formula neutralisation. Excel, LibreOffice and Google Sheets evaluate a
 *    cell whose text starts with `=`, `+`, `-` or `@` (and, after trimming,
 *    with a tab or carriage return) as a formula. Some of the cells in our
 *    exports are typed by an unauthenticated portal visitor, so such a value
 *    is prefixed with an apostrophe, which every one of those programs reads
 *    as "this is text".
 *
 *    A plain decimal number is exempt: "-150.00" starts with `-` but is a
 *    number, not a formula, and prefixing it would turn a money column into
 *    text the owner can no longer sum.
 *
 * 2. RFC 4180 quoting: a cell containing a quote, comma, CR or LF is wrapped
 *    in double quotes with embedded quotes doubled.
 */
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
const NEEDS_QUOTING = /[",\r\n]/;

export function csvEscape(value: string): string {
  const safe =
    FORMULA_LEAD.test(value) && !PLAIN_NUMBER.test(value) ? `'${value}` : value;
  return NEEDS_QUOTING.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Rows of cells to one CSV document (CRLF line endings, no trailing newline). */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
}
