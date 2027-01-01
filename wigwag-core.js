// wigwag's shared, environment-agnostic state/data core -- Phase 1 of the
// wigwag-core extraction (see /home/dev/.claude/plans/vast-cuddling-pnueli.md
// for the full design). This is the pure data-transformation logic wigwag.html
// and a future CLI both need to produce IDENTICAL results from: history-to-
// value derivation, project/issue hydration and migration, the rule-
// compilation engine, signable/redacted payload serialization, GitHub/Jira/
// Salesforce field pickers, markdown rendering, and the .xlsx export builder.
//
// Every line below this comment is moved VERBATIM out of wigwag.html's own
// bundled app source (the module-level code preceding `class Component
// extends DCLogic` -- see docs/EDITING.md for why that file can't be read/
// edited directly). Zero logic changes; this is a relocation, not a rewrite.
// wigwag.html bakes this same source back into itself (see the plan doc) so
// both environments run the exact same code, not a hand-synced copy.
//
// Dependencies: plain JS plus `crypto.subtle`/`crypto.randomUUID`,
// `CompressionStream` (native since Node 18), and `btoa`/`atob` (native
// since Node 16) -- all present in both a modern browser and Node ≥18 with
// zero polyfilling. No `document`/`window`/`this` anywhere in this file.


const COLORS = {
  red: { bg: 'var(--c26)', fg: 'var(--c27)', dot: 'var(--c28)' },
  amber: { bg: 'var(--c29)', fg: 'var(--c30)', dot: 'var(--c31)' },
  green: { bg: 'var(--c32)', fg: 'var(--c33)', dot: 'var(--c34)' },
  blue: { bg: 'var(--c20)', fg: 'var(--c3)', dot: 'var(--accent-fill)' },
  teal: { bg: 'var(--c35)', fg: 'var(--c36)', dot: 'var(--c37)' },
  pink: { bg: 'var(--c38)', fg: 'var(--c39)', dot: 'var(--c40)' },
  purple: { bg: 'var(--c41)', fg: 'var(--c42)', dot: 'var(--c43)' },
  gray: { bg: 'var(--surface-selected)', fg: 'var(--n59)', dot: 'var(--n39)' }
};
const PALETTE_ORDER = ['red', 'amber', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];

// --- .xlsx export: hand-rolled OOXML + ZIP, no external library --------
// Real dropdowns (data validation) for single-select fields, real
// hyperlinks for linked fields, cell colors matching each option's
// configured color, and real date types -- richer than CSV can carry,
// and opens cleanly in both Excel and Google Sheets. The ZIP container
// uses the browser's own native CompressionStream('deflate-raw') for
// compression, so no bundled deflate/zip library is needed to keep this
// a self-contained single file.
function xlsxCrc32(bytes) {
  const table = xlsxCrc32.table || (xlsxCrc32.table = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })());
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
async function xlsxDeflateRaw(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const chunks = [];
  const reader = cs.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
function xlsxU16(n) { return [n & 0xFF, (n >>> 8) & 0xFF]; }
function xlsxU32(n) { return [n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]; }
// Fixed mod-date/time per entry -- correctness doesn't depend on it, and
// a fixed value keeps output reproducible.
const XLSX_DOS_TIME = 0, XLSX_DOS_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1;
// content may be a plain string (XLSX's own sheet XML, every caller
// before media attachments existed) or raw bytes directly (a media
// file's real content, which must never round-trip through a text
// encoding) -- generalized here rather than giving media export its
// own separate zip writer.
async function xlsxBuildZip(entries) {
  const enc = new TextEncoder();
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const { name, content } of entries) {
    const nameBytes = enc.encode(name);
    const dataBytes = content instanceof Uint8Array ? content : enc.encode(content);
    const crc = xlsxCrc32(dataBytes);
    const compressed = await xlsxDeflateRaw(dataBytes);
    const localHeader = new Uint8Array([
      ...xlsxU32(0x04034b50), ...xlsxU16(20), ...xlsxU16(0x0800), ...xlsxU16(8),
      ...xlsxU16(XLSX_DOS_TIME), ...xlsxU16(XLSX_DOS_DATE), ...xlsxU32(crc),
      ...xlsxU32(compressed.length), ...xlsxU32(dataBytes.length),
      ...xlsxU16(nameBytes.length), ...xlsxU16(0)
    ]);
    localParts.push(localHeader, nameBytes, compressed);
    const localEntrySize = localHeader.length + nameBytes.length + compressed.length;
    const centralHeader = new Uint8Array([
      ...xlsxU32(0x02014b50), ...xlsxU16(20), ...xlsxU16(20), ...xlsxU16(0x0800), ...xlsxU16(8),
      ...xlsxU16(XLSX_DOS_TIME), ...xlsxU16(XLSX_DOS_DATE), ...xlsxU32(crc),
      ...xlsxU32(compressed.length), ...xlsxU32(dataBytes.length),
      ...xlsxU16(nameBytes.length), ...xlsxU16(0), ...xlsxU16(0), ...xlsxU16(0), ...xlsxU16(0),
      ...xlsxU32(0), ...xlsxU32(offset)
    ]);
    centralParts.push(centralHeader, nameBytes);
    offset += localEntrySize;
  }
  const centralStart = offset;
  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;
  const eocd = new Uint8Array([
    ...xlsxU32(0x06054b50), ...xlsxU16(0), ...xlsxU16(0),
    ...xlsxU16(entries.length), ...xlsxU16(entries.length),
    ...xlsxU32(centralSize), ...xlsxU32(centralStart), ...xlsxU16(0)
  ]);
  const allParts = [...localParts, ...centralParts, eocd];
  const total = allParts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of allParts) { out.set(p, pos); pos += p.length; }
  return out;
}
// Symmetric to xlsxDeflateRaw -- the browser's native DecompressionStream,
// no new dependency. Used by parseZipEntries below to read back a zip
// this app (or anything else) wrote with ordinary deflate compression.
async function xlsxInflateRaw(compressedBytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressedBytes);
  writer.close();
  const chunks = [];
  const reader = ds.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
// Media attachments (tracker e16588b6): "Import media zip…" needs a
// real zip READER -- nothing in this codebase had one before (the
// XLSX/all-projects export path only ever WRITES zips). Reads entries
// from the CENTRAL DIRECTORY (name, compression method, sizes -- one
// place to trust, rather than every local header, which some tools pad
// differently), then jumps to each entry's own LOCAL header purely to
// find where its data starts (that header's OWN filename/extra lengths
// decide the offset, not the central directory's -- they aren't
// guaranteed to match). Supports the two methods any real zip tool
// (including this app's own xlsxBuildZip) actually uses: 0 (stored,
// copied as-is) and 8 (deflate, inflated via xlsxInflateRaw) -- any
// other method is a real, honest failure, not silently skipped.
async function parseZipEntries(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const EOCD_SIG = 0x06054b50;
  let eocdOffset = -1;
  // EOCD's own trailing comment field is variable length (up to 64KB),
  // so it isn't always exactly 22 bytes from the end -- scan backward
  // for its signature instead of assuming a fixed offset.
  const minOffset = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (dv.getUint32(i, true) === EOCD_SIG) { eocdOffset = i; break; }
  }
  if (eocdOffset === -1) throw new Error('Not a valid zip file (no end-of-central-directory record found)');
  const totalEntries = dv.getUint16(eocdOffset + 10, true);
  const cdOffset = dv.getUint32(eocdOffset + 16, true);
  const dec = new TextDecoder();
  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) throw new Error('Corrupt zip central directory');
    const method = dv.getUint16(pos + 10, true);
    const compressedSize = dv.getUint32(pos + 20, true);
    const uncompressedSizeHint = dv.getUint32(pos + 24, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localHeaderOffset = dv.getUint32(pos + 42, true);
    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    const localNameLen = dv.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = dv.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    let content;
    if (method === 0) content = compressed.slice();
    else if (method === 8) content = await xlsxInflateRaw(compressed);
    else throw new Error('Unsupported zip compression method (' + method + ') for "' + name + '"');
    if (uncompressedSizeHint && content.length !== uncompressedSizeHint) {
      throw new Error('Zip entry "' + name + '" decompressed to the wrong size -- the file may be corrupt');
    }
    entries.push({ name, content });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}
function xlsxEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}
function xlsxColLetter(n) {
  let s = '';
  while (n > 0) { const rem = (n - 1) % 26; s = String.fromCharCode(65 + rem) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
// Excel/Sheets serial date: days since 1899-12-30 (the historical
// "1900 is a leap year" bug baked into the format).
function xlsxDateSerial(isoDateStr) {
  const d = new Date(isoDateStr + 'T00:00:00Z');
  if (isNaN(d.getTime())) return null;
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((d.getTime() - epoch) / 86400000);
}
// Same epoch as xlsxDateSerial, but takes a raw ms-epoch number directly
// and keeps the fractional day component -- for a timestamp field's own
// value, which already carries real time-of-day precision unlike a plain
// date field's calendar-only string.
function xlsxDateTimeSerial(ms) {
  if (typeof ms !== 'number' || !isFinite(ms)) return null;
  const epoch = Date.UTC(1899, 11, 30);
  return (ms - epoch) / 86400000;
}
// Hex equivalents of this app's own option-color tokens (converted from
// the same oklch values as the live :root theme) -- fixed, light values
// independent of dark mode, since an exported spreadsheet should read
// the same regardless of which theme the app happened to be in.
const XLSX_PALETTE_HEX = {
  red: { bg: 'FFE3DF', fg: '90101A' }, amber: { bg: 'FCEDCD', fg: '7E4B00' },
  green: { bg: 'D5F5DA', fg: '0B5D2A' }, teal: { bg: 'D1F3F2', fg: '005E60' },
  blue: { bg: 'D9EFFD', fg: '005589' }, purple: { bg: 'EFE6FF', fg: '603B93' },
  pink: { bg: 'FFE2EE', fg: '8A2B60' }, gray: { bg: 'ECEFF1', fg: '4B4D50' }
};
function xlsxFieldHref(ref) {
  if (!ref) return null;
  const system = ref.system || 'github';
  if (system === 'jira') return ref.browseUrl || null;
  // salesforce/connector (custom connectors, plus Jira/Salesforce going
  // forward via the built-in retirement) carry their own resolved url
  // directly on the trimmed ref -- was missing a branch here (pre-dating
  // the retirement for salesforce/custom connectors; now also affects
  // every new Jira/Salesforce link), falling through to the github-
  // shaped fallback below and producing a broken link.
  if (system === 'salesforce' || system === 'connector') return ref.url || null;
  return 'https://github.com/' + ref.owner + '/' + ref.repo + '/issues/' + ref.num;
}
function xlsxBuildStyles() {
  const fonts = [
    { sz: 11 }, { sz: 11, bold: true }, { sz: 11, color: '1155CC', underline: true }
  ];
  const fills = [null, null];
  const colorFontIdx = {}, colorFillIdx = {};
  for (const name of PALETTE_ORDER) {
    colorFillIdx[name] = fills.length; fills.push(XLSX_PALETTE_HEX[name].bg);
    colorFontIdx[name] = fonts.length; fonts.push({ sz: 11, color: XLSX_PALETTE_HEX[name].fg });
  }
  const numFmts = [{ id: 164, code: 'yyyy\\-mm\\-dd' }];
  const cellXfs = [
    { fontId: 0, fillId: 0, numFmtId: 0 }, { fontId: 1, fillId: 0, numFmtId: 0 },
    { fontId: 0, fillId: 0, numFmtId: 164 }, { fontId: 2, fillId: 0, numFmtId: 0 }
  ];
  const colorXfIdx = {};
  for (const name of PALETTE_ORDER) { colorXfIdx[name] = cellXfs.length; cellXfs.push({ fontId: colorFontIdx[name], fillId: colorFillIdx[name], numFmtId: 0 }); }
  return { fonts, fills, numFmts, cellXfs, colorXfIdx, XF_DEFAULT: 0, XF_HEADER: 1, XF_DATE: 2, XF_HYPERLINK: 3 };
}
function xlsxStylesXml(styles) {
  const fontXml = styles.fonts.map(f => {
    let s = '<font><sz val="' + f.sz + '"/>';
    if (f.bold) s += '<b/>';
    if (f.underline) s += '<u/>';
    if (f.color) s += '<color rgb="FF' + f.color + '"/>';
    s += '<name val="Calibri"/></font>';
    return s;
  }).join('');
  const fillXml = styles.fills.map((bg, i) => {
    if (i === 0) return '<fill><patternFill patternType="none"/></fill>';
    if (i === 1) return '<fill><patternFill patternType="gray125"/></fill>';
    return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + bg + '"/><bgColor indexed="64"/></patternFill></fill>';
  }).join('');
  const numFmtXml = styles.numFmts.map(f => '<numFmt numFmtId="' + f.id + '" formatCode="' + f.code + '"/>').join('');
  const xfXml = styles.cellXfs.map(xf => {
    const applyFill = xf.fillId > 1 ? ' applyFill="1"' : '';
    const applyFont = xf.fontId > 0 ? ' applyFont="1"' : '';
    const applyNumFmt = xf.numFmtId > 0 ? ' applyNumberFormat="1"' : '';
    return '<xf numFmtId="' + xf.numFmtId + '" fontId="' + xf.fontId + '" fillId="' + xf.fillId + '" borderId="0" xfId="0"' + applyFont + applyFill + applyNumFmt + '/>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="' + styles.numFmts.length + '">' + numFmtXml + '</numFmts>' +
    '<fonts count="' + styles.fonts.length + '">' + fontXml + '</fonts>' +
    '<fills count="' + styles.fills.length + '">' + fillXml + '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="' + styles.cellXfs.length + '">' + xfXml + '</cellXfs></styleSheet>';
}
async function buildXlsxWorkbook({ sheetName, colIds, fieldDefs, issues }) {
  const styles = xlsxBuildStyles();
  const safeSheetName = (sheetName || 'Sheet1').replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Sheet1';
  const rels = [];
  let relCounter = 1;
  const rows = [];
  const nCols = colIds.length;
  const nRows = issues.length + 1;
  {
    const cells = colIds.map((id, i) => {
      const label = (fieldDefs[id] && fieldDefs[id].label) || id;
      return '<c r="' + xlsxColLetter(i + 1) + '1" t="inlineStr" s="' + styles.XF_HEADER + '"><is><t xml:space="preserve">' + xlsxEscape(label) + '</t></is></c>';
    }).join('');
    rows.push('<row r="1">' + cells + '</row>');
  }
  const dataValidations = [];
  colIds.forEach((id, i) => {
    const def = fieldDefs[id];
    if (!def || def.type !== 'select' || !def.options || !def.options.length) return;
    const joined = def.options.map(o => o.label).join(',');
    if (joined.includes('"') || joined.length > 250) return;
    const col = xlsxColLetter(i + 1);
    dataValidations.push('<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="' + col + '2:' + col + nRows + '"><formula1>&quot;' + xlsxEscape(joined) + '&quot;</formula1></dataValidation>');
  });
  const hyperlinksAll = [];
  issues.forEach((issue, rowIdx) => {
    const r = rowIdx + 2;
    const cells = colIds.map((id, i) => {
      const def = fieldDefs[id];
      const cellRef = xlsxColLetter(i + 1) + r;
      const ref = issue.fieldRefs && issue.fieldRefs[id];
      const raw = issue.values ? issue.values[id] : undefined;
      if (def && def.type === 'select') {
        const opt = (def.options || []).find(o => o.id === raw);
        // A stale value (tracker d678c744) exports its last known name.
        const label = opt ? opt.label : ((raw == null || raw === '') ? '' : staleOptionLabel(def, raw));
        if (!label) return '';
        const xf = (opt && styles.colorXfIdx[opt.color]) || styles.XF_DEFAULT;
        return '<c r="' + cellRef + '" t="inlineStr" s="' + xf + '"><is><t xml:space="preserve">' + xlsxEscape(label) + '</t></is></c>';
      }
      if (def && def.type === 'multiselect') {
        const ids = Array.isArray(raw) ? raw : (raw ? [raw] : []);
        const label = ids.map(oid => { const o = (def.options || []).find(x => x.id === oid); return o ? o.label : staleOptionLabel(def, oid); }).join('; ');
        if (!label) return '';
        return '<c r="' + cellRef + '" t="inlineStr" s="' + styles.XF_DEFAULT + '"><is><t xml:space="preserve">' + xlsxEscape(label) + '</t></is></c>';
      }
      if (def && def.type === 'date') {
        if (!raw) return '';
        const serial = xlsxDateSerial(raw);
        if (serial == null) return '<c r="' + cellRef + '" t="inlineStr" s="' + styles.XF_DEFAULT + '"><is><t xml:space="preserve">' + xlsxEscape(raw) + '</t></is></c>';
        return '<c r="' + cellRef + '" s="' + styles.XF_DATE + '"><v>' + serial + '</v></c>';
      }
      if (def && def.type === 'timestamp') {
        const serial = xlsxDateTimeSerial(raw);
        if (serial == null) return '';
        return '<c r="' + cellRef + '" s="' + styles.XF_DATE + '"><v>' + serial + '</v></c>';
      }
      const text = raw == null ? '' : String(raw);
      const href = xlsxFieldHref(ref);
      if (href) {
        const relId = 'rId' + (relCounter++);
        rels.push({ id: relId, target: href });
        hyperlinksAll.push({ ref: cellRef, relId });
        return '<c r="' + cellRef + '" t="inlineStr" s="' + styles.XF_HYPERLINK + '"><is><t xml:space="preserve">' + xlsxEscape(text) + '</t></is></c>';
      }
      if (!text) return '';
      return '<c r="' + cellRef + '" t="inlineStr" s="' + styles.XF_DEFAULT + '"><is><t xml:space="preserve">' + xlsxEscape(text) + '</t></is></c>';
    });
    rows.push('<row r="' + r + '">' + cells.join('') + '</row>');
  });
  const hyperlinksXml = hyperlinksAll.length ? '<hyperlinks>' + hyperlinksAll.map(h => '<hyperlink ref="' + h.ref + '" r:id="' + h.relId + '"/>').join('') + '</hyperlinks>' : '';
  const dimEnd = xlsxColLetter(nCols) + nRows;
  const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<dimension ref="A1:' + dimEnd + '"/>' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols><col min="1" max="' + nCols + '" width="26" customWidth="1"/></cols>' +
    '<sheetData>' + rows.join('') + '</sheetData>' +
    '<autoFilter ref="A1:' + dimEnd + '"/>' +
    (dataValidations.length ? '<dataValidations count="' + dataValidations.length + '">' + dataValidations.join('') + '</dataValidations>' : '') +
    hyperlinksXml + '</worksheet>';
  const relsXml = rels.length
    ? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      rels.map(rr => '<Relationship Id="' + rr.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' + xlsxEscape(rr.target) + '" TargetMode="External"/>').join('') + '</Relationships>'
    : null;
  const contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="' + xlsxEscape(safeSheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const workbookRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const entries = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: xlsxStylesXml(styles) },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml }
  ];
  if (relsXml) entries.push({ name: 'xl/worksheets/_rels/sheet1.xml.rels', content: relsXml });
  return xlsxBuildZip(entries);
}

// Starter field schema for a brand-new blank project -- lifted from
// example.jsonl (see docs/EDITING.md for how it's regenerated).
function blankProjectFieldDefs() { return {"title":{"label":"Issue","type":"issue"},"f_1791195503213":{"label":"Description","type":"text"},"f_1787164202568":{"label":"Priority","type":"select","options":[{"id":"opt_1787164226963","label":"Urgent","color":"purple","emoji":""},{"id":"opt_1787164229357","label":"High","color":"red","emoji":""},{"id":"opt_1787164233013","label":"Medium","color":"amber","emoji":""},{"id":"opt_1787164235630","label":"Low","color":"green","emoji":""}]},"f_1787164381749":{"label":"Status","type":"select","options":[{"id":"opt_1787164390598","label":"Todo","color":"amber","emoji":""},{"id":"opt_1787164393422","label":"In Progress","color":"blue","emoji":""},{"id":"opt_1787164396972","label":"Blocked","color":"red","emoji":""},{"id":"opt_1787164398993","label":"Done","color":"green","emoji":""},{"id":"opt_1791195503214","label":"Won't Do","color":"purple","emoji":""}]}}; }
const WIDTHS = { type: 150, priority: 118, linked: 190, rag: 150, teams: 200, mitigation: 190 };
function defaultFieldDefs() {
  return {
    title: { label: 'Issue', type: 'issue' },
    linked: { label: 'Related', type: 'issue' },
    type: { label: 'Type', type: 'select', options: [
      { id: 'bug', label: 'Bug', color: 'red', emoji: '' },
      { id: 'enhancement', label: 'Enhancement', color: 'blue', emoji: '' },
      { id: 'chore', label: 'Chore', color: 'gray', emoji: '' }
    ] },
    priority: { label: 'Priority', type: 'select', options: [
      { id: 'p0', label: 'P0', color: 'red', emoji: '' },
      { id: 'p1', label: 'P1', color: 'amber', emoji: '' },
      { id: 'p2', label: 'P2', color: 'gray', emoji: '' }
    ] },
    rag: { label: 'RAG', type: 'select', options: [
      { id: 'green', label: 'On track', color: 'green', emoji: '🟢' },
      { id: 'amber', label: 'At risk', color: 'amber', emoji: '🟡' },
      { id: 'red', label: 'Off track', color: 'red', emoji: '🔴' }
    ] },
    teams: { label: 'Delivery teams', type: 'multiselect', options: [
      { id: 'platform', label: 'Platform', color: 'blue' }, { id: 'ops', label: 'Ops', color: 'teal' }, { id: 'mobile', label: 'Mobile', color: 'purple' },
      { id: 'web', label: 'Web', color: 'pink' }, { id: 'infra', label: 'Infra', color: 'gray' }
    ] },
    mitigation: { label: 'Mitigation', type: 'text' }
  };
}
// Includes the two sentinel ids (see below) so every "doc" builder that
// seeds a brand-new project's columnOrder straight from this function
// (import/paste/remote-fetch flows) gets a table with a working Title
// column and comment indicator immediately, with no dependency on also
// running it through reconcileColumnOrder first.
function defaultColumnOrder() { return [...SENTINEL_COLUMN_IDS, 'type', 'priority', 'linked', 'rag', 'teams', 'mitigation']; }
// Two fixed positions inside columnOrder that don't correspond to a real
// field -- they mark where the Title cell and the comment-count
// indicator render, so a real field can be moved to sit before Title or
// between Title and the indicator (previously impossible: both were
// hardcoded ahead of columnOrder's own render loop in the template,
// regardless of what columnOrder contained). Never draggable themselves,
// only valid drop targets -- see dropCol()/dragOverCol() call sites.
const TITLE_COL_ID = '__title__';
const COMMENTS_COL_ID = '__comments__';
const SENTINEL_COLUMN_IDS = [TITLE_COL_ID, COMMENTS_COL_ID];
// Strips the two sentinels back out for every call site that only ever
// meant "the real fields" (bulk-set-field menu, slide-over field list,
// mobile row detail, the per-row cell builder) -- none of those need to
// learn about sentinels individually.
function realColumnOrder(columnOrder) {
  return (columnOrder || []).filter(id => !SENTINEL_COLUMN_IDS.includes(id));
}
// 'comments' is excluded the same way 'title' is: both have a fixed
// sentinel position (see SENTINEL_COLUMN_IDS) rather than sitting among
// the ordinary reorderable fields, even though (tracker #108/a91db807)
// it's now a real fieldDefs entry like any other -- only its POSITION
// stays special, not its underlying storage/mechanism.
function canonicalColumnOrder(fieldDefs, hiddenFieldIds) {
  const visible = Object.keys(fieldDefs).filter(id => id !== 'title' && id !== 'comments' && !hiddenFieldIds.includes(id));
  const known = defaultColumnOrder().filter(id => visible.includes(id));
  const rest = visible.filter(id => !known.includes(id));
  return [...SENTINEL_COLUMN_IDS, ...known, ...rest];
}
function reconcileColumnOrder(override, fieldDefs, hiddenFieldIds) {
  const visible = Object.keys(fieldDefs).filter(id => id !== 'title' && id !== 'comments' && !hiddenFieldIds.includes(id));
  const fromOverride = (override || []).filter(id => visible.includes(id) || SENTINEL_COLUMN_IDS.includes(id));
  const missing = visible.filter(id => !fromOverride.includes(id));
  // A persisted columnOrder from before this feature existed has neither
  // sentinel -- prepend both at the very front (their historical,
  // hardcoded position) so an existing layout looks identical after
  // upgrading, rather than silently relocating Title/Comments.
  const missingSentinels = SENTINEL_COLUMN_IDS.filter(id => !fromOverride.includes(id));
  let result = missingSentinels.length ? [...missingSentinels, ...fromOverride] : fromOverride;
  if (missing.length) {
    const canonicalRest = canonicalColumnOrder(fieldDefs, hiddenFieldIds).filter(id => missing.includes(id));
    result = [...result, ...canonicalRest];
  }
  return result;
}
const FORMAT_VERSION = 2;
// Optional storage namespace (tracker #149's storage-models framework --
// wigwag issue f6b39bf0, "Room Scoped Widget Mode"): an embedder
// (the retired widget host page) could load this file with
// ?storageNamespace=<id> so this instance's own localStorage keys are
// entirely distinct from any other instance sharing this browser origin
// -- a different Matrix room, a plain local/Tauri use, whatever. Generic
// multi-tenancy primitive, not Matrix-specific: this file has zero
// awareness anything is different, it just happens to read/write under a
// different key prefix. Defaults to no prefix (today's exact behavior,
// byte-identical key names) for every existing deployment, since none of
// them ever pass this param.
function storageNamespacePrefix() {
  try {
    if (typeof location === 'undefined' || !location.search) return '';
    const ns = new URLSearchParams(location.search).get('storageNamespace');
    return ns ? ns + ':' : '';
  } catch (e) { return ''; }
}
const STORAGE_NS = storageNamespacePrefix();
const STORAGE_KEY = 'git_native_tracker_v1';
// Secrets (GitHub token, Jira proxy URL) live under a deliberately separate
// key — never read by persist()/loadPersisted() (the tracker's own,
// exportable state) or buildSourceText() (export / "View source"), so a
// token can never end up in a JSONL export or a git commit.
const SECRETS_KEY = 'git_native_tracker_secrets_v1';
const PROJECTS_KEY = 'git_native_tracker_milestones_v1';
const SESSION_PROJECT_KEY = 'git_native_tracker_session_project_v1';
const IDENTITIES_KEY = 'git_native_tracker_identities_v1';
// wigwag-mcp-spec.md: AI Clients (named, long-lived MCP client identities)
// and Grants (one client's time-limited permission to access one project)
// -- device-local app configuration, like IDENTITIES_KEY, never part of
// the portable project doc/export. { clients: [{id,name,createdAt,
// revoked}], grants: [{id,clientId,projectId,scopes:{comment,edit,status},
// createdAt,expiresAt,revokedAt}] }.
const AI_CLIENTS_KEY = 'git_native_tracker_ai_clients_v1';
// Column widths: cosmetic-only, per-browser -- deliberately never read by
// persist()/loadPersisted() or buildSourceText(), same reasoning as
// SECRETS_KEY above. { [projectId]: { [colId]: px } }.
const COLUMN_WIDTHS_KEY = 'git_native_tracker_col_widths_v1';
// Wrap-vs-truncate per text/issue-type column (including the title, under
// the key 'title'): cosmetic-only, per-browser, per-project -- same
// reasoning as COLUMN_WIDTHS_KEY above. { [projectId]: { [colId]: boolean } }.
const WRAP_KEY = 'git_native_tracker_wrap_v1';
// Per-device, per-project "No truncation" (tracker f900d357): a sub-option
// of Wrap text, stored exactly like WRAP_KEY.
const NO_TRUNCATE_KEY = 'git_native_tracker_no_truncate_v1';
// Column order: cosmetic-only, per-browser, per-project -- same
// reasoning as COLUMN_WIDTHS_KEY. { [projectId]: [colId, ...] }. Absent
// (not just empty) means "no override saved yet, use canonical order" --
// see reconcileColumnOrder().
const COLUMN_ORDER_KEY = 'git_native_tracker_col_order_v1';
// Column value filters: cosmetic-only, per-browser, per-project -- same
// reasoning again. { [projectId]: { [colId]: [optionId, ...] } }.
const COLUMN_FILTERS_KEY = 'git_native_tracker_col_filters_v1';
// Which fields are hidden: cosmetic-only, per-browser, per-project -- same
// reasoning/shape family as COLUMN_ORDER_KEY. { [projectId]: [colId, ...] }.
// Live incident (2026-09-28): this used to live INSIDE the per-project doc
// itself (part of what persist()/loadPersisted() read/wrote alongside
// fieldDefs/issues), which is harmless in Local Mode (that whole doc is
// real, persistent localStorage there) but actively broken in Room Scoped
// Widget Mode -- docKey(...) is exactly one of the keys the room-mode
// storage shim treats as "room content" (in-memory only, deliberately
// wiped on every reload, see isRoomModeContentKey), while COLUMN_ORDER_KEY/
// COLUMN_WIDTHS_KEY/SORT_KEY were always correctly excluded from that
// shimming and so survived reloads. hiddenFieldIds was the one cosmetic
// pref that accidentally rode along INSIDE the shimmed doc instead of
// living in its own real key like every sibling pref -- live-reported as
// "field order persists but field hiddenness doesn't" (column order IS
// COLUMN_ORDER_KEY, already correct; hidden fields were the mismatched
// one). Moving it to its own key here fixes that structurally, the same
// way every other per-device cosmetic pref already works.
const HIDDEN_FIELDS_KEY = 'git_native_tracker_hidden_fields_v1';
// A random id generated once per browser/device and never changed after
// (tracker #169/4f07e72b follow-up) -- lets a layout-proposal sender
// recognize "I sent this, from THIS device" without conflating it with
// "sent under my account from any device." The two are genuinely
// different: the same person proposing a layout from their desktop and
// then opening the room on their phone should still SEE that proposal on
// the phone (a real, useful cross-device push), but the desktop that
// actually sent it should never re-prompt itself, reload or not. Matching
// on the Matrix user id alone (the original fix) over-suppressed the
// first case; matching on this instead is per-device, not per-account.
const LAYOUT_PROPOSAL_DEVICE_ID_KEY = 'git_native_tracker_device_id_v1';
// Bound-field rules (linkedSourceId/rule/ruleRows/ruleFallback): a rule
// like `source.jira ? source.jira.status : 'Todo'` is only meaningful on
// a device with that person's own Jira/Salesforce/GitHub-proxy bridge
// configured -- it must never travel in the portable fieldDefs shape
// (JSONL export, paste-merge, Matrix room sync all funnel through
// projectHistory/deriveFieldDefs, so anything baked into a field def
// there is "portable" whether intended or not). Per-browser, per-project,
// per-field -- same reasoning/shape family as COLUMN_WIDTHS_KEY, and
// deliberately never read by persist()/buildSourceText() either.
// { [projectId]: { [colId]: { linkedSourceId, rule, ruleRows,
// ruleFallback } } }. See effectiveFieldDefs() below for how this
// overlays onto the portable fieldDefs at evaluation/render time only.
// It is also the ONLY place a binding may come from: a binding is code,
// so any binding keys found in shared data are dropped, never run (see
// FIELD_BINDING_KEYS).
const LOCAL_FIELD_BINDINGS_KEY = 'git_native_tracker_local_bindings_v1';
// Bound-field visibility redesign: which history entry id THIS DEVICE's
// own rule evaluation most recently wrote for a given field -- never
// entry content, just the id, same "store ids only, join live against
// real history" discipline the local-only merge log already uses (see
// MERGE_LOG_KEY_PREFIX below). Per-browser, per-project, per-issue,
// per-field -- deliberately never read by persist()/buildSourceText(),
// same reasoning as LOCAL_FIELD_BINDINGS_KEY above. This is what makes
// "does this field currently show as bound" a purely local, point-in-
// time decision rather than something that travels with the synced
// data: a value that arrived via sync from another device, or one this
// device typed by hand, simply has no entry here, regardless of what
// origin tag (if any) the real history entry happens to carry.
// { [projectId]: { [issueId]: { [colId]: entryId } } }
const LOCAL_DERIVED_ENTRY_IDS_KEY = 'git_native_tracker_local_derived_entry_ids_v1';
// Connected Sources (Phase 1): user-defined custom connectors (name,
// glyph/color, patterns, pasted macro source) -- local-only, same
// reasoning as LOCAL_FIELD_BINDINGS_KEY above (a connector pointing at
// someone's own API key only means anything on a device with that
// credential configured), but global/device-wide rather than per-
// project/per-field: the design mockup shows one flat list with no
// project/identity switcher in view, and "any field can bind to any of
// these" is a cross-project property, not a per-project one. Credentials
// themselves never live in this blob -- only a cached, render-only
// credentialConfigured boolean; the real secret lives in the OS keychain
// (connected_source_{set,get,delete}_credential), reached via
// window.__TAURI__.core.invoke, never through localStorage.
// { connectors: [{ id, key, name, glyph, color, patterns: [{regex,label}],
// macro, credentialConfigured }] }.
const CONNECTED_SOURCES_KEY = 'git_native_tracker_connected_sources_v1';
// Tracker e53f2db4: a connector's key (what a rule reads it as,
// source.<key>) is a user-set property of the connector itself -- there
// are no longer fixed source.github/source.jira/source.salesforce slots
// that every link of a kind fills regardless of connector, so the first
// Salesforce connector is simply keyed 'salesforce' (it used to be forced
// to 'salesforce2' because the fixed slot owned the plain name). The only
// words still reserved are properties of the source object itself, which
// a dynamic source[key] assignment would otherwise clobber.
const CONNECTED_SOURCE_RESERVED_KEYS = ['wigwag', 'text', 'isLinked'];
// Built-in kinds whose plain name a link with NO connector at all still
// lands under (zero-config GitHub, an anonymous gitlab.com link) -- a
// custom macro connector's suggested key avoids these by default.
const BUILTIN_CONNECTOR_KINDS = ['github', 'gitlab', 'jira', 'salesforce'];
// A connector key a user typed: '' when fine, otherwise why not.
function connectorKeyError(key, connectors, selfId) {
  const k = (key || '').trim();
  if (!k) return 'A key is required.';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) return 'Letters, digits and _ only, not starting with a digit.';
  if (CONNECTED_SOURCE_RESERVED_KEYS.includes(k)) return '"' + k + '" is reserved.';
  if ((connectors || []).some(c => c.id !== selfId && c.key === k)) return 'Another connector already uses "' + k + '".';
  return '';
}
// Every source.<name> a connector's data is exposed under: its current
// key plus any previous keys (keyAliases -- kept when a key is changed,
// or by migrateConnectorKeys, so an existing rule keeps evaluating). A
// link with no connector at all (zero-config GitHub, anonymous
// gitlab.com) lands under its kind's plain name.
function connectorSlotKeys(connector, kind) {
  if (!connector) return kind ? [kind] : [];
  const keys = [];
  if (connector.key) keys.push(connector.key);
  for (const a of connector.keyAliases || []) if (a && !keys.includes(a) && !CONNECTED_SOURCE_RESERVED_KEYS.includes(a)) keys.push(a);
  return keys;
}
// One-time, idempotent key migration for the old fixed-slot model: there,
// source.<kind> was filled for every link of that kind, so a connector
// added via "+ Add source" got an auto-numbered key (salesforce2) and
// rules were written against source.salesforce. For each built-in kind
// whose plain name no connector holds (as key or alias), the first
// connector of that kind takes it: an auto-numbered key (kind + digits)
// is renamed to the plain name, keeping the old one as an alias; any
// other key just gains the plain name as an alias. Returns the same array
// when nothing changed.
function migrateConnectorKeys(connectors) {
  let next = connectors || [];
  for (const kind of BUILTIN_CONNECTOR_KINDS) {
    if (next.some(c => c.key === kind || (c.keyAliases || []).includes(kind))) continue;
    const i = next.findIndex(c => c.kind === kind);
    if (i < 0) continue;
    const c = next[i];
    const aliases = (c.keyAliases || []).slice();
    let key = c.key;
    if (!key || new RegExp('^' + kind + '\\d+$').test(key)) {
      if (key && !aliases.includes(key)) aliases.push(key);
      key = kind;
    } else if (!aliases.includes(kind)) aliases.push(kind);
    next = next.slice();
    next[i] = { ...c, key, keyAliases: aliases };
  }
  return next;
}
// The rule-facing shape of one fetched/persisted payload, by kind. Jira
// custom fields (extra), a macro connector's extra, and every Salesforce
// record field (fields) are also flattened onto the object itself, so
// source.jira.StoryPoints / source.salesforce.StageName work directly;
// a curated field of the same name wins over a flattened one.
function pickSourceFields(kind, data) {
  if (kind === 'github') return pickGithubFields(data);
  if (kind === 'gitlab') return pickGitlabFields(data);
  if (kind === 'jira') { const raw = pickJiraFields(data); return { ...raw.extra, ...raw }; }
  if (kind === 'salesforce') { const raw = pickSalesforceFields(data); return { ...raw.fields, ...raw }; }
  const raw = pickConnectorFields(data);
  return { ...raw.extra, ...raw };
}
// Lowercase, strip to [a-z0-9], ensure it starts with a letter (a bare
// numeric-leading slug isn't a valid identifier-like source.<key> access
// though it's always used via bracket/dynamic access here -- kept letter-
// leading anyway for consistency with every other colId-shaped id in this
// codebase), then de-duplicate against existingKeys (already-defined
// connectors, plus the reserved words above) with a numeric suffix.
function slugifyConnectorKey(name, existingKeys, extraReserved) {
  let base = (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!base || !/^[a-z]/.test(base)) base = 'c' + base;
  const taken = new Set([...(existingKeys || []), ...CONNECTED_SOURCE_RESERVED_KEYS, ...(extraReserved || [])]);
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(base + i)) i++;
  return base + i;
}
// Format v2 field/option ids (docs/FORMAT_V2.md): `<type>__<name>` for a
// field (type is permanently fixed post-creation -- confirmed no code
// path ever changes a field's type -- and a label rarely changes, so
// baking both into the id is safe long-term), a bare slug for an option
// (scoped to its own field, never read cross-field, so global uniqueness
// buys nothing). Collisions get a short disambiguating suffix, applied
// only on an actual collision, never a default-everywhere suffix.
// Existing opaque f_<timestamp>/opt_<timestamp> ids are NOT retroactively
// migrated -- both schemes coexist permanently, since ids are immutable
// once assigned.
function slugifyLabel(label) {
  const base = (label || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return base || 'field';
}
function uniqueSlugId(base, existingIds) {
  const taken = new Set(existingIds || []);
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(base + '_' + i)) i++;
  return base + '_' + i;
}
function newFieldId(type, label, existingIds) {
  return uniqueSlugId(type + '__' + slugifyLabel(label), existingIds);
}
function newOptionId(label, existingIds) {
  return uniqueSlugId(slugifyLabel(label), existingIds);
}
// A synthetic filter-option id meaning "this field has no value" -- lives
// in the same columnFilters[colId] array as real option ids, so
// toggleColumnFilterValue/the checkbox markup need no special-casing at
// all, only the matching predicate below does.
const UNSET_FILTER_VALUE = '__unset__';
// Synthetic filter value (tracker d678c744): "this field holds a stale
// option id" -- whatever its last known name. A stale value is never
// "(No value)": it's set, just not to a current option.
const STALE_FILTER_VALUE = '__stale__';
function issueValueMatchesFilter(value, filterDef, selected) {
  if (filterDef.type === 'date') {
    // Unlike select/multiselect, a missing value is never a wildcard match
    // for an active date filter -- it's excluded, same as the handoff spec.
    if (value == null || value === '') return false;
    if (selected.from && value < selected.from) return false;
    if (selected.to && value > selected.to) return false;
    return true;
  }
  if (filterDef.type === 'timestamp') {
    // Same range-filter UI/semantics as 'date' (presets, from/to), but the
    // value is a raw ms-epoch number rather than a YYYY-MM-DD string, so
    // the boundary strings need converting to comparable epoch bounds
    // first -- a plain string compare here would silently never match.
    if (value == null || value === '') return false;
    if (selected.from && value < new Date(selected.from + 'T00:00:00').getTime()) return false;
    if (selected.to && value > new Date(selected.to + 'T23:59:59.999').getTime()) return false;
    return true;
  }
  if (filterDef.type === 'multiselect') {
    const arr = Array.isArray(value) ? value : [];
    if (selected.includes(UNSET_FILTER_VALUE) && arr.length === 0) return true;
    if (selected.includes(STALE_FILTER_VALUE) && arr.some(x => isStaleOptionId(filterDef, x))) return true;
    return arr.some(x => selected.includes(x));
  }
  if (selected.includes(UNSET_FILTER_VALUE) && (value == null || value === '')) return true;
  if (filterDef.type === 'select' && selected.includes(STALE_FILTER_VALUE) && isStaleOptionId(filterDef, value)) return true;
  return selected.includes(value);
}
// Column filters are "sticky": this snapshot of hidden issue ids is only
// ever recomputed at the moment a filter's own criteria change (see the
// call sites below) -- never on a plain edit or a new row, so neither
// makes a row jump out from under you. Excluded ids, not included ids, so
// a brand-new issue (however it arrives -- typed, merged, imported) is
// visible by construction, with nothing to special-case at its own
// creation site.
function columnFilterIsActive(filterValue) {
  if (!filterValue) return false;
  return Array.isArray(filterValue) ? filterValue.length > 0 : !!(filterValue.from || filterValue.to);
}
function computeColumnFilterExcludedIds(columnFilters, issues, fieldDefs) {
  const activeCols = Object.keys(columnFilters).filter(colId => fieldDefs[colId] && columnFilterIsActive(columnFilters[colId]));
  if (!activeCols.length) return [];
  return issues
    .filter(iss => !activeCols.every(colId => issueValueMatchesFilter(iss.values[colId], fieldDefs[colId], columnFilters[colId])))
    .map(iss => iss.id);
}
// Presets for the date-column filter (tracker #88) -- takes "now" as a
// parameter rather than reading Date.now() internally so it stays a pure,
// testable function. Computed from LOCAL calendar-day components, not
// toISOString() (which is UTC and can land on the wrong day depending on
// the viewer's timezone offset from midnight).
function localISODate(d) {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
// Design handoff "Date Field Binding, Relative Format & Color Grading":
// turns a bound rule's raw computed value (an ISO string, an epoch number
// in seconds or ms, or anything else Date.parse understands) into a real
// Date, so a date-typed field can be a rule TARGET like select/text
// already are. Returns null for anything unparseable.
function parseFlexibleDate(raw) {
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'number') {
    // Epoch seconds vs ms: anything this small as ms would land in 1970,
    // never a plausible value for a rule computing "today" or "closedAt".
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) return parseFlexibleDate(Number(trimmed));
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}
// Target-type coercion for applyComputedToField -- always the plain
// 'YYYY-MM-DD' storage shape a date field's own value already uses
// (issueValueMatchesFilter's string-range comparison depends on this),
// regardless of what shape the rule's source data came in as.
function dateForFieldStorage(d) {
  return localISODate(d);
}
// Sign-aware "X ago" / "in X" -- deliberately separate from relativeAge
// (that one is past-only and day-capped, used for Created/Updated
// timestamps everywhere else; touching it would break those callers).
// Granularity widens as the gap grows: minutes, hours, days, months, years.
function formatRelativeDate(d, now) {
  now = now || new Date();
  const diffMs = d.getTime() - now.getTime();
  const future = diffMs >= 0;
  const abs = Math.abs(diffMs);
  const mins = Math.round(abs / 60000);
  let n, unit;
  if (mins < 1) return 'just now';
  if (mins < 60) { n = mins; unit = 'minute'; }
  else {
    const hours = Math.round(mins / 60);
    if (hours < 24) { n = hours; unit = 'hour'; }
    else {
      const days = Math.round(hours / 24);
      if (days < 30) { n = days; unit = 'day'; }
      else {
        const months = Math.round(days / 30);
        if (months < 12) { n = months; unit = 'month'; }
        else { n = Math.round(days / 365); unit = 'year'; }
      }
    }
  }
  const phrase = n + ' ' + unit + (n === 1 ? '' : 's');
  return future ? ('in ' + phrase) : (phrase + ' ago');
}
// Field-level display dispatch -- 'absolute' (default) is a readable
// calendar date, 'relative' is formatRelativeDate; applies to a manually
// entered value exactly the same as a bound one, since both end up in the
// same 'YYYY-MM-DD' storage shape by the time this runs.
function formatDateDisplay(raw, def) {
  if (raw == null || raw === '') return '';
  // 'YYYY-MM-DD' has no time component -- parse as LOCAL midnight (not
  // UTC, which new Date('YYYY-MM-DD') does) so the displayed calendar day
  // never shifts a day off depending on the viewer's timezone, same
  // local-components concern localISODate itself exists to avoid.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : parseFlexibleDate(raw);
  if (!d) return String(raw);
  if (def && def.dateFormat === 'relative') return formatRelativeDate(d);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
function dateFilterPresetRanges(now) {
  const daysAgo = n => { const d = new Date(now); d.setDate(d.getDate() - n); return localISODate(d); };
  const today = localISODate(now);
  const monthStart = localISODate(new Date(now.getFullYear(), now.getMonth(), 1));
  return [
    { key: 'today', label: 'Today', from: today, to: today },
    { key: 'last7', label: 'Last 7 days', from: daysAgo(6), to: today },
    { key: 'last30', label: 'Last 30 days', from: daysAgo(29), to: today },
    { key: 'thisMonth', label: 'This month', from: monthStart, to: today }
  ];
}
// Tracker #113 (bcee4751): GitHub-Projects-style `field:value` tokens in
// the same filter-bar text box the plain keyword search already uses --
// splits on whitespace, treating a "quoted span" (even embedded right
// after a colon, e.g. status:"In Progress") as one token so a
// multi-word value survives tokenizing.
function tokenizeFilterQuery(query) {
  return String(query || '').match(/(?:[^\s"]+|"[^"]*")+/g) || [];
}
// commentStream fields have no single stored string/option value to
// filter by (their data lives in commentStreams, not issue.values) --
// excluded from field:value recognition entirely, so a label collision
// with one just falls back to plain keyword text instead of silently
// matching nothing.
function filterableFieldEntries(fieldDefs) {
  return Object.keys(fieldDefs)
    .filter(colId => fieldDefs[colId] && fieldDefs[colId].label && fieldDefs[colId].type !== 'commentStream')
    .map(colId => ({ colId, def: fieldDefs[colId] }));
}
// Splits a raw filter-bar string into recognized `field:value` tokens and
// whatever's left over (kept as the classic keyword-search remainder).
// A token only counts as a field token when its label actually matches a
// real, filterable field -- an unrecognized "label" (typo, or genuinely
// just a keyword containing a colon) falls back to plain keyword text
// rather than being silently dropped.
// A label or value that contains whitespace (e.g. the field "Delivery
// teams", or a value like "In Progress") round-trips through the filter
// bar quoted -- strip a matching pair of surrounding quotes before using
// either side of a token for real.
function stripQuotes(s) {
  return (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) ? s.slice(1, -1) : s;
}
function parseFilterQuery(query, fieldDefs) {
  const tokens = tokenizeFilterQuery(query);
  const labelToColId = {};
  for (const { colId, def } of filterableFieldEntries(fieldDefs)) labelToColId[def.label.toLowerCase()] = colId;
  const fieldTokens = [];
  const keywordParts = [];
  for (const tok of tokens) {
    // A leading "-" negates the token (-status:done -> exclude Done),
    // same convention GitHub's own issue search uses. Only recognized
    // once the rest actually resolves to a real field:value pair below --
    // a bare "-something" that doesn't parse that way falls through to
    // plain keyword text UNCHANGED (dash included), same as any other
    // unrecognized token.
    const negated = tok.length > 1 && tok.startsWith('-');
    const body = negated ? tok.slice(1) : tok;
    const colonIdx = body.indexOf(':');
    let matched = false;
    if (colonIdx > 0) {
      const label = stripQuotes(body.slice(0, colonIdx)).toLowerCase();
      const rawValue = stripQuotes(body.slice(colonIdx + 1));
      const colId = labelToColId[label];
      if (colId && rawValue) { fieldTokens.push({ colId, rawValue, negated }); matched = true; }
    }
    if (!matched) keywordParts.push(stripQuotes(tok));
  }
  return { fieldTokens, keyword: keywordParts.join(' ') };
}
function resolveFieldTokenOptionId(def, rawValue) {
  const q = rawValue.toLowerCase();
  const opt = (def.options || []).find(o => o.id.toLowerCase() === q || (o.label || '').toLowerCase() === q);
  return opt ? opt.id : null;
}
// null means "this token doesn't resolve to anything real" -- the caller
// treats that as ignore-this-token (still typing toward a valid value,
// e.g. mid-autocomplete) rather than a filter that excludes every issue.
function issueMatchesFieldToken(issue, colId, def, rawValue) {
  if (def.type === 'select') {
    const optId = resolveFieldTokenOptionId(def, rawValue);
    return optId ? issue.values[colId] === optId : null;
  }
  if (def.type === 'multiselect') {
    const optId = resolveFieldTokenOptionId(def, rawValue);
    return optId ? (issue.values[colId] || []).includes(optId) : null;
  }
  if (def.type === 'date') {
    const value = issue.values[colId];
    if (!value) return false;
    const q = rawValue.toLowerCase();
    const preset = dateFilterPresetRanges(new Date()).find(p => p.key.toLowerCase() === q || p.label.toLowerCase() === q);
    if (preset) return value >= preset.from && value <= preset.to;
    return value === rawValue;
  }
  if (def.type === 'timestamp') {
    // Only presets make sense here -- the value is a ms-epoch number with
    // no typed representation a user could match verbatim the way a date
    // field's own YYYY-MM-DD value can.
    const value = issue.values[colId];
    if (!value) return false;
    const q = rawValue.toLowerCase();
    const preset = dateFilterPresetRanges(new Date()).find(p => p.key.toLowerCase() === q || p.label.toLowerCase() === q);
    if (!preset) return null;
    return value >= new Date(preset.from + 'T00:00:00').getTime() && value <= new Date(preset.to + 'T23:59:59.999').getTime();
  }
  // text / issue: freeform, no enumerable value set to resolve against --
  // a plain case-insensitive substring match, same spirit as the classic
  // keyword search this sits alongside.
  const value = issue.values[colId];
  return typeof value === 'string' && value.toLowerCase().includes(rawValue.toLowerCase());
}
// Multiple POSITIVE tokens on the SAME field OR together (status:done
// status:"in progress" matches either); multiple NEGATIVE tokens on the
// same field AND together as exclusions (-status:done -status:wontfix
// means matching NEITHER); a field's positive and negative tokens (if
// both present) combine with AND; different fields always AND together --
// mirrors the existing checkbox column-filter semantics for the positive
// case, so the two mechanisms feel consistent even though they're
// independent layers.
function issueMatchesFieldTokens(issue, fieldTokens, fieldDefs) {
  const positiveByCol = {};
  const negativeByCol = {};
  for (const t of fieldTokens) {
    const bucket = t.negated ? negativeByCol : positiveByCol;
    (bucket[t.colId] = bucket[t.colId] || []).push(t.rawValue);
  }
  for (const colId in positiveByCol) {
    const def = fieldDefs[colId];
    if (!def) continue;
    const results = positiveByCol[colId].map(rv => issueMatchesFieldToken(issue, colId, def, rv)).filter(r => r !== null);
    if (results.length && !results.some(Boolean)) return false;
  }
  for (const colId in negativeByCol) {
    const def = fieldDefs[colId];
    if (!def) continue;
    // null (unresolved value -- still mid-autocomplete) is ignored here
    // too, same "not a real filter yet" treatment as the positive case --
    // it must never accidentally exclude everything.
    const results = negativeByCol[colId].map(rv => issueMatchesFieldToken(issue, colId, def, rv)).filter(r => r !== null);
    if (results.some(Boolean)) return false;
  }
  return true;
}
// The autocomplete panel's own data: what to suggest for whichever token
// is currently being typed (assumes the cursor sits at the end of the
// input, same simplifying assumption the existing #id jump feature
// already makes). No suggestions once a token is "closed" (query ends in
// whitespace) or nothing's been typed for it yet.
function computeFilterSuggestions(query, fieldDefs) {
  const none = { mode: null, colId: null, items: [] };
  // An empty box, or a query that just closed its last token with a
  // trailing space, means the NEXT token hasn't started yet -- treat
  // that the same as an empty in-progress token (suggests every field)
  // rather than showing nothing, so clicking into the box (or finishing
  // one token) always offers the full field list to keep typing from.
  const emptyToken = !query || /\s$/.test(query);
  const tokens = tokenizeFilterQuery(query);
  let current = emptyToken ? '' : tokens[tokens.length - 1];
  // Strip a leading "-" (negation) before matching -- carried through as
  // `negated` on every suggested item, so commitFilterSuggestion can put
  // it back. A lone "-" (nothing typed after it yet) is left alone: it
  // won't match any field label, so this naturally suggests nothing yet
  // rather than guessing.
  const negated = current.length > 1 && current.startsWith('-');
  if (negated) current = current.slice(1);
  const entries = filterableFieldEntries(fieldDefs);
  const colonIdx = current.indexOf(':');
  if (colonIdx === -1) {
    const q = current.toLowerCase();
    // Tom's own call, live in chat: date and timestamp fields (Created,
    // Updated, any other date-typed field) never get suggested as a field
    // name to filter by -- date has a real value-suggestion UX further
    // down (preset ranges) but timestamp has none at all, and offering
    // the field name either way just dead-ends into "you picked a field,
    // now what". Deliberately not filtered out of filterableFieldEntries
    // itself -- that shared list also drives actually PARSING/APPLYING a
    // manually-typed field:value token, which must keep working
    // regardless of what gets suggested.
    const items = entries.filter(({ def }) => def.type === 'select' || def.type === 'multiselect' || def.type === 'text' || def.type === 'issue')
      .filter(({ def }) => def.label.toLowerCase().startsWith(q))
      .map(({ colId, def }) => ({ kind: 'field', colId, label: def.label, negated }));
    return items.length ? { mode: 'field', colId: null, items } : none;
  }
  const label = stripQuotes(current.slice(0, colonIdx)).toLowerCase();
  let rawValue = current.slice(colonIdx + 1);
  // stripQuotes only unwraps a genuinely CLOSED quoted pair (e.g. re-
  // parsing an already-committed value with no trailing space after it,
  // now that committing one doesn't force a space -- see
  // commitFilterSuggestion); a still-open quote (mid-typing, no closing
  // quote yet) falls back to stripping just the leading one.
  const strippedValue = stripQuotes(rawValue);
  if (strippedValue !== rawValue) rawValue = strippedValue;
  else if (rawValue.startsWith('"')) rawValue = rawValue.slice(1);
  const match = entries.find(({ def }) => def.label.toLowerCase() === label);
  if (!match) return none;
  const { colId, def } = match;
  const q = rawValue.toLowerCase();
  let items = [];
  if (def.type === 'select' || def.type === 'multiselect') {
    items = (def.options || []).filter(o => (o.label || '').toLowerCase().startsWith(q))
      .map(o => ({ kind: 'value', colId, value: o.label, color: o.color, negated }));
  } else if (def.type === 'date') {
    items = dateFilterPresetRanges(new Date()).filter(p => p.label.toLowerCase().startsWith(q))
      .map(p => ({ kind: 'value', colId, value: p.label, negated }));
  }
  return items.length ? { mode: 'value', colId, items } : none;
}
// Replaces the in-progress last token with the chosen suggestion's text --
// a field suggestion leaves the colon open for the value (e.g. "RAG:", or
// "\"Delivery teams\":" when the label itself has a space -- quoted the
// same way a multi-word VALUE already was, so re-parsing this same text
// later finds the label as one token, not split on its own space), no
// trailing space so the next keystroke stays part of the same token. A
// value suggestion closes the token the same way, also with no trailing
// space -- the user types their own separating space when they're ready
// to start another criterion (computeFilterSuggestions only offers the
// full field list again once the query actually ends in whitespace), so
// clicking never presumes a next token is coming.
//
// The query only actually HAS an in-progress last token to replace when
// it doesn't already end in whitespace -- if it does (a real, deliberate
// trailing space, or an empty box), every existing token is already
// complete/committed, so the new one is ADDED, not popped in place of the
// most recent real one.
function commitFilterSuggestion(query, suggestion, fieldDefs) {
  const def = fieldDefs[suggestion.colId];
  const label = /\s/.test(def.label) ? '"' + def.label + '"' : def.label;
  const prefix = suggestion.negated ? '-' : '';
  const emptyToken = !query || /\s$/.test(query);
  const tokens = tokenizeFilterQuery(query);
  if (!emptyToken) tokens.pop();
  if (suggestion.kind === 'field') {
    tokens.push(prefix + label + ':');
    return tokens.join(' ');
  }
  const needsQuote = /\s/.test(suggestion.value);
  tokens.push(prefix + label + ':' + (needsQuote ? '"' + suggestion.value + '"' : suggestion.value));
  return tokens.join(' ');
}
const COMMENT_READS_KEY = 'git_native_tracker_comment_reads_v1';
const ISSUE_SUBSCRIPTIONS_KEY = 'git_native_tracker_issue_subscriptions_v1';
// Mention notifications (tracker issue #65, 178b0afa): a per-browser
// on/off preference (like appearance/columnWidths -- not project data,
// never exported) and a capped log of comment ids already delivered as a
// browser notification, so a poll that re-sees an already-notified
// comment (or a fresh page load re-hydrating the same project) never
// re-fires for it. Capped generously since it only needs to outlive
// however long comment ids realistically stick around in local state.
const MENTION_NOTIFICATIONS_KEY = 'git_native_tracker_mention_notifications_v1';
const NOTIFIED_MENTIONS_KEY = 'git_native_tracker_notified_mentions_v1';
const NOTIFIED_MENTIONS_CAP = 1000;
// A mention is the target's email appearing anywhere in the text, with or
// without a leading "@", word-bounded on both sides so "tom@lant.uk.evil.com"
// or "nottom@lant.uk" don't also count as mentioning "tom@lant.uk".
function textMentionsEmail(text, email) {
  if (!text || !email) return false;
  const esc = String(email).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Negative lookahead/lookbehind (not \b) for both boundaries -- "." and
  // "-" are non-word chars, so \b alone would still call this a match
  // inside "nottom@lant.uk.evil.com" (a boundary exists right after "uk",
  // and before "tom", either way). Anything that could extend the email on
  // either side -- word char, dot, hyphen -- must not be adjacent to the
  // match.
  return new RegExp('(?<![\\w.-])' + esc + '(?![\\w.-])', 'i').test(text);
}
// Sort (ascending/descending): cosmetic-only, per-browser, per-project --
// same reasoning again. { [projectId]: { colId, dir } }.
const SORT_KEY = 'git_native_tracker_sort_v1';
// Project ids already ingested from an embedded "Export as HTML" snapshot
// -- an id only gets seeded-and-switched-to once, on the recipient's first
// ever open of that particular exported file, never again on later opens.
const SNAPSHOT_INGESTED_KEY = 'git_native_tracker_snapshot_ingested_v1';

function truncate(s, n) { if (!s) return s; return s.length > n ? s.slice(0, n - 1) + '…' : s; }
// Powers the filter box's "jump, not filter" mode (tracker issue #62,
// bb9acbd4): an ID-shaped query (4+ hex/dash chars) that actually matches
// something switches the box from narrowing the table to offering the
// issue directly. Deliberately a PREFIX match against the full issue.id
// (never substring) -- a UUID's interior is meaningless to match on, and
// prefix is what a user pastes from a shortRef or a full id alike.
// Capped at 8 and sorted ascending so the panel's own list is stable and
// bounded regardless of how many issues share a prefix.
function matchingIssuesByIdPrefix(issues, query) {
  const stripped = String(query == null ? '' : query).trim().replace(/^#/, '');
  if (stripped.length < 4 || !/^[0-9a-f-]+$/i.test(stripped)) return [];
  const q = stripped.toLowerCase();
  return (issues || [])
    .filter(function (iss) { return String(iss.id || '').toLowerCase().indexOf(q) === 0; })
    .sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); })
    .slice(0, 8);
}
function splitHighlightSegments(text, query) {
  const q = (query || '').trim();
  if (!q || !text) return [{ text: text || '', isMatch: false, notMatch: true }];
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const segments = [];
  let i = 0;
  while (i < text.length) {
    const idx = lowerText.indexOf(lowerQ, i);
    if (idx === -1) { segments.push({ text: text.slice(i), isMatch: false, notMatch: true }); break; }
    if (idx > i) segments.push({ text: text.slice(i, idx), isMatch: false, notMatch: true });
    segments.push({ text: text.slice(idx, idx + q.length), isMatch: true, notMatch: false });
    i = idx + q.length;
  }
  if (!segments.length) segments.push({ text, isMatch: false, notMatch: true });
  return segments;
}

// Inline markdown for single-line display text (the Issue column and
// other issue-type fields), as styled runs rather than HTML: these cells
// render through {{ }} text bindings with the filter-match highlight
// layered on top, so the formatting has to be data, not innerHTML. Same
// syntax as renderMarkdownInline -- `code`, **bold**/__bold__,
// *italic*/_italic_, ~~strike~~ -- with the markers dropped from the
// visible text. Code spans don't nest; everything else does.
const INLINE_MD_PATTERNS = [
  { re: /`([^`\n]+)`/, flag: 'code' },
  { re: /\*\*(?=\S)([^*]*?\S)\*\*/, flag: 'bold' },
  { re: /(^|[^\w])__(?=\S)([^_]*?\S)__(?!\w)/, flag: 'bold', lead: true },
  { re: /~~(?=\S)([^~]*?\S)~~/, flag: 'strike' },
  { re: /\*(?=[^\s*])([^*]*?[^\s*])\*/, flag: 'italic' },
  { re: /(^|[^\w])_(?=[^\s_])([^_]*?[^\s_])_(?!\w)/, flag: 'italic', lead: true }
];
function inlineMarkdownRuns(text, fmt) {
  const base = fmt || {};
  const runs = [];
  const pushText = (t, f) => { if (!t) return; const last = runs[runs.length - 1];
    if (last && !!last.bold === !!f.bold && !!last.italic === !!f.italic && !!last.code === !!f.code && !!last.strike === !!f.strike) last.text += t;
    else runs.push({ text: t, bold: !!f.bold, italic: !!f.italic, code: !!f.code, strike: !!f.strike }); };
  let rest = String(text == null ? '' : text);
  while (rest) {
    let best = null;
    for (const p of INLINE_MD_PATTERNS) {
      const m = p.re.exec(rest);
      if (!m) continue;
      const lead = p.lead ? m[1].length : 0;
      const start = m.index + lead;
      if (!best || start < best.start) best = { start, end: m.index + m[0].length, inner: p.lead ? m[2] : m[1], flag: p.flag };
    }
    if (!best) { pushText(rest, base); break; }
    pushText(rest.slice(0, best.start), base);
    const f = { ...base, [best.flag]: true };
    if (best.flag === 'code') pushText(best.inner, f);
    else inlineMarkdownRuns(best.inner, f).forEach(r => pushText(r.text, r));
    rest = rest.slice(best.end);
  }
  return runs;
}
function inlineMarkdownRunStyle(r) {
  if (r.code) return 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:0.9em; font-weight:inherit; background:var(--surface-selected); padding:1px 4px; border-radius:4px;' + (r.bold ? ' font-weight:bolder;' : '') + (r.italic ? ' font-style:italic;' : '') + (r.strike ? ' text-decoration:line-through;' : '');
  return (r.bold ? 'font-weight:bolder;' : '') + (r.italic ? ' font-style:italic;' : '') + (r.strike ? ' text-decoration:line-through;' : '');
}
// splitHighlightSegments over the formatted text: filter matches are found
// in the VISIBLE text (markers removed) and cut across run boundaries, so
// each segment carries both its match flag and its markdown style.
function formattedHighlightSegments(text, query) {
  const runs = inlineMarkdownRuns(text);
  if (!runs.length) return [{ text: text || '', isMatch: false, notMatch: true, mdStyle: '' }];
  const visible = runs.map(r => r.text).join('');
  const q = (query || '').trim().toLowerCase();
  const cuts = [];
  if (q) { const lower = visible.toLowerCase(); let i = 0, idx;
    while ((idx = lower.indexOf(q, i)) !== -1) { cuts.push([idx, idx + q.length]); i = idx + q.length; } }
  const out = [];
  let pos = 0;
  for (const r of runs) {
    const style = inlineMarkdownRunStyle(r);
    const end = pos + r.text.length;
    let p = pos;
    while (p < end) {
      const hit = cuts.find(c => c[1] > p && c[0] < end && c[0] <= p);
      const nextHit = cuts.find(c => c[0] > p && c[0] < end);
      const stop = hit ? Math.min(hit[1], end) : (nextHit ? nextHit[0] : end);
      out.push({ text: visible.slice(p, stop), isMatch: !!hit, notMatch: !hit, mdStyle: style });
      p = stop;
    }
    pos = end;
  }
  return out;
}

function relativeAge(ms) {
  if (!ms) return '';
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours + 'h ago';
  return Math.round(hours / 24) + 'd ago';
}
// The short identifier shown in a linked field's own ref chip (a Jira key,
// a GitHub owner/repo#num, a Salesforce record Id) -- once a field links
// to one of these, its stored value becomes the resolved display text
// (e.g. the Jira issue's title), so that identifier only survives as
// fieldRef metadata, invisible to a plain substring search over values
// unless it's checked here too.
function fieldRefSearchText(ref) {
  if (!ref) return '';
  if (ref.system === 'wigwag') return '';
  // Unified {href, fetchedVia} shape: matchedId (when carried -- only on
  // a failed-fetch error-path write or a still-pending custom-connector
  // match, see applyLinkToField/connectorMatches) is the bare
  // pasted identifier and the best search text available. Otherwise
  // fall back to href itself -- a github href encodes owner/repo/num
  // positionally so it gets its own regex; everything else (jira's
  // .../browse/KEY, salesforce's lightning record URL, a connector's own
  // URL) carries its identifying bit in the last path segment(s), close
  // enough for substring search without needing each system's own
  // pattern here.
  if ('href' in ref) {
    if (ref.matchedId != null) return typeof ref.matchedId === 'string' ? ref.matchedId : JSON.stringify(ref.matchedId);
    if (!ref.href) return '';
    const gl = parseGitlabUrl(ref.href);
    if (gl) return gitlabShortRef(gl);
    const gh = /\/([^/]+)\/([^/]+)\/issues\/(\d+)$/.exec(ref.href);
    if (gh) return gh[1] + '/' + gh[2] + '#' + gh[3];
    const segs = ref.href.replace(/^[a-z]+:\/\//i, '').split('/').filter(Boolean);
    return segs.slice(-2).join('/');
  }
  if (ref.system === 'jira') return ref.key || '';
  if (ref.system === 'salesforce') return ref.id || '';
  // Connected Sources (Phase 1): every NEW Jira/Salesforce link, plus any
  // real custom connector, is this shape now (ensureBuiltinConnectors) --
  // matchedId is the pasted id itself (a Jira key, a Salesforce record
  // Id, ...), same role ref.key/ref.id played above. This branch was
  // missing since Phase 1 shipped (a real, if narrow, pre-existing gap
  // for custom connectors); fixed now since Jira/Salesforce's own
  // retirement makes it immediately visible for them too.
  if (ref.system === 'connector') return ref.matchedId || '';
  if (ref.owner && ref.repo && ref.num != null) return ref.owner + '/' + ref.repo + '#' + ref.num;
  return '';
}

const JIRA_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/i;
// First 3 chars of any Salesforce Id reliably identify a standard object
// (custom objects get an org-assigned prefix with no fixed meaning, hence
// the fallback) -- lets a reference show a nicer label immediately, before
// the proxy round-trip even completes.
const SF_ID_PREFIXES = {
  '001': 'Account', '003': 'Contact', '005': 'User', '006': 'Opportunity',
  '00Q': 'Lead', '500': 'Case', '701': 'Campaign', '800': 'Contract',
  '801': 'Order', '02i': 'Asset', '00T': 'Task', '00U': 'Event'
};
function salesforceObjectTypeFromId(id) {
  return SF_ID_PREFIXES[(id || '').slice(0, 3)] || 'Salesforce record';
}
// Every local-proxy integration is identity-scoped (a URL + a shared
// secret the proxy itself requires -- see proxy-shared.js) and threaded
// through the same handful of places (hydrate-on-boot/switch, blank new
// identity, cross-tab sync, the legacy secrets blob, Settings). One list
// driving all of those means adding a fifth integration later is a
// one-line addition here, not another copy of each call site.
// Deliberately no default/suggested URL baked in here: unlike Jira/
// Salesforce's own pre-filled localhost ports (a harmless hint, since
// those systems have no fallback), a non-blank githubProxyUrl actually
// changes behavior (proxy vs. direct browser fetch) -- state defaulting
// it to anything but '' would silently opt every fresh identity into the
// proxy path. The suggested port for each system is shown only as the
// Settings input's own placeholder text.
const IDENTITY_PROXY_FIELDS = [
  { url: 'jiraProxyUrl', secret: 'jiraProxySecret' },
  { url: 'salesforceProxyUrl', secret: 'salesforceProxySecret' },
  { url: 'githubProxyUrl', secret: 'githubProxySecret' },
  { url: 'googleDriveProxyUrl', secret: 'googleDriveProxySecret' },
  { url: 'pushRelayUrl', secret: 'pushRelaySecret' }
];
// Flat {jiraProxyUrl: '', jiraProxySecret: '', ...} bag for every field in
// IDENTITY_PROXY_FIELDS, reading off `identity` (or blank if null/absent)
// -- the one place that shape gets built, reused for hydrating state from
// the active identity, a brand-new blank identity, and the legacy
// SECRETS_KEY blob.
function identityProxyFieldsFrom(identity) {
  const out = {};
  IDENTITY_PROXY_FIELDS.forEach(f => {
    out[f.url] = (identity && identity[f.url]) || '';
    out[f.secret] = (identity && identity[f.secret]) || '';
  });
  return out;
}
function refInfo(text) {
  if (!text || typeof text !== 'string') return null;
  const t = text.trim();
  const sf = t.match(/^https?:\/\/[\w-]+\.lightning\.force\.com\/lightning\/r\/(?:[\w]+\/)?([a-zA-Z0-9]{15,18})\/view\/?(?:[?#].*)?$/i)
    || t.match(/^https?:\/\/[\w-]+\.(?:my\.)?salesforce\.com\/([a-zA-Z0-9]{15,18})\/?(?:[?#].*)?$/i);
  if (sf) return { href: t, label: salesforceObjectTypeFromId(sf[1]) + ': ' + sf[1] };
  if (/^https?:\/\//i.test(t)) return { href: t, label: truncate(t.replace(/^https?:\/\//i, ''), 40) };
  const gh = t.match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
  if (gh) return { href: 'https://github.com/' + gh[1] + '/issues/' + gh[2], label: t };
  if (JIRA_KEY_RE.test(t)) return { href: null, label: t.toUpperCase() };
  return null;
}
function col(name) { return COLORS[name] || COLORS.gray; }
// Multi-issue linking's popover status pill: GitHub's own statusCategory
// is binary (new/done, see fetchGithubData), Jira's is the real 3-value
// enum ('new'|'indeterminate'|'done', straight off Jira's own status
// category key) -- Salesforce has no category concept at all (status is
// a free-form, org-defined string, e.g. a Case's Status or an
// Opportunity's StageName) and, like any unrecognized category, falls
// through to the neutral color rather than guessing a mapping.
function statusCategoryColorName(category) {
  if (category === 'done') return 'green';
  if (category === 'indeterminate') return 'blue';
  return 'gray';
}
// Multi-issue linking's popover status pill, for a link to another
// wigwag issue specifically (Tom: "why are we not guessing and taking
// the Status value from wigwag issues?" -- fair, there's no technical
// blocker, this just hadn't been built). A wigwag project has no fixed
// schema -- "status" is whatever field the project's own author called
// that -- so this guesses the same way a human skimming the column
// headers would: an id of exactly 'status' first (the common case,
// e.g. this very tracker's own project), else the first field whose
// label is exactly "Status" (case-insensitive). No fuzzy/partial
// matching -- a near-miss like "Status quo" or "Sub-status" guessing
// wrong is worse than this field simply not showing a status pill.
function guessStatusFieldId(fieldDefs) {
  if (!fieldDefs) return null;
  if (fieldDefs.status) return 'status';
  const hit = Object.keys(fieldDefs).find(id => fieldDefs[id] && typeof fieldDefs[id].label === 'string' && fieldDefs[id].label.trim().toLowerCase() === 'status');
  return hit || null;
}
function pickGithubFields(obj) {
  return {
    key: obj.key || '', labels: obj.labels || [], description: obj.description || '', status: obj.status || '',
    statusCategory: obj.statusCategory || '', issueType: obj.issueType || '', assignees: obj.assignees || [],
    reporter: obj.reporter || '', created: obj.created || '', updated: obj.updated || '',
    resolution: obj.resolution || '', resolutionDate: obj.resolutionDate || '', fixVersions: obj.fixVersions || [],
    project: obj.project || ''
  };
}
// Tracker 97a460ae: GitLab's own fields, GitHub-shaped where the two
// systems mean the same thing (labels/status/assignees/reporter/...),
// plus milestone/dueDate which GitLab issues carry natively.
function pickGitlabFields(obj) {
  return {
    key: obj.key || '', title: obj.title || '', url: obj.url || '', labels: obj.labels || [], description: obj.description || '',
    status: obj.status || '', statusCategory: obj.statusCategory || '', issueType: obj.issueType || '',
    assignees: obj.assignees || [], reporter: obj.reporter || '', created: obj.created || '', updated: obj.updated || '',
    resolutionDate: obj.resolutionDate || '', milestone: obj.milestone || '', dueDate: obj.dueDate || '',
    project: obj.project || '', isMergeRequest: !!obj.isMergeRequest
  };
}
function pickJiraFields(obj) {
  return {
    key: obj.key || '', labels: obj.labels || [], description: obj.description || '', status: obj.status || '',
    statusCategory: obj.statusCategory || '', issueType: obj.issueType || '', priority: obj.priority || '',
    assignee: obj.assignee || '', reporter: obj.reporter || '', created: obj.created || '', updated: obj.updated || '',
    dueDate: obj.dueDate || '', resolution: obj.resolution || '', resolutionDate: obj.resolutionDate || '',
    components: obj.components || [], fixVersions: obj.fixVersions || [], project: obj.project || '',
    // Live-reported (Tom): the email alongside the display name, not just
    // a replacement for it -- Jira Cloud's own GDPR-era API restrictions
    // mean emailAddress is only actually present when the requesting
    // account has permission to see it (commonly admin-only); a lower-
    // privileged token simply gets no emailAddress field at all, same as
    // any other absent field here, '' rather than an error.
    assigneeEmail: obj.assigneeEmail || '', reporterEmail: obj.reporterEmail || '',
    // Live-reported (Tom): unlike github/salesforce, Jira can genuinely
    // carry org-specific CUSTOM fields beyond this curated set -- see
    // fetchJiraData's own customfield_* filtering -- mirrors
    // pickConnectorFields' own `extra` shape exactly.
    extra: obj.extra || {}
  };
}
// Unlike Jira's fixed issue schema, a Salesforce record's meaningful
// fields vary entirely by object type (and are admin-configurable per org
// via each object's Compact Layout) -- name/status/owner are best-effort
// convenience aliases the proxy fills in when it can find them, and
// "fields" is the raw flattened Compact Layout map for anything else a
// rule needs (e.g. source.salesforce.fields.Amount on an Opportunity).
function pickSalesforceFields(obj) {
  return {
    id: obj.id || '', objectType: obj.objectType || '', name: obj.name || '',
    status: obj.status || '', owner: obj.owner || '', url: obj.url || '',
    lastModified: obj.lastModified || '', fields: obj.fields || {}
  };
}
// Connected Sources (Phase 1): a custom connector's macro always hands
// back { title, url, state, extra }, plus labels/assignee promoted out of
// the free-form extra bag -- near-universal across issue trackers and
// genuinely chip-worthy, same as state already is. Deliberately NOT
// title/url/state/updated_at as a single fixed timestamp field: wigwag's
// existing Created/Updated fields (ensureTimestampFieldDefs below) are a
// different fact entirely (activity-log-derived, over the WHOLE issue,
// not one field's remote value) -- see the plan doc for the full
// reasoning. A remote timestamp belongs in extra (e.g. extra.updatedAt),
// same as any other non-universal field.
function pickConnectorFields(obj) {
  return {
    title: obj.title || '', url: obj.url || '', state: obj.state || '',
    labels: obj.labels || [], assignee: obj.assignee || '',
    extra: obj.extra || {}
  };
}
// Live-reported (Tom): a custom connector's chip always showed the
// resolved title as its small link-text line underneath, with no way to
// show something else (e.g. just the bare ticket id for a Jira-shaped
// connector, matching built-in Jira's own hardcoded ref.key behavior).
// A per-connector free-text template (connector.linkTextTemplate,
// Settings UI) with {{id}}/{{title}}/{{state}} placeholders -- deliberately
// NOT the full dc-runtime templating engine (way more than this needs,
// and that engine HTML-escapes everything, wrong tradeoff for a label
// that's always plain text anyway). An unrecognized {{foo}} is left
// completely alone (the regex only ever matches the 3 known keys), so a
// typo shows up literally rather than silently vanishing. A blank
// template (every existing connector, pre-dating this feature) defaults
// to {{title}} -- today's exact behavior, unchanged. If the fully
// resolved result is still blank (e.g. a template referencing only a
// field the macro never populated), falls back to title then matchedId
// so the chip is never left with empty link text.
// Signature dropped `ref` (the connector's old {matchedId,title,state} ref
// object) in favor of `currentText`/`matchedId` directly -- the unified
// {href, fetchedVia} shape never persists title/state, and the caller
// already has both values in scope regardless (currentText is the
// field's own stored value; matchedId is re-derived via
// matchedIdFromHref when not carried on the ref itself). `{{state}}`
// keeps matching but always substitutes blank now, rather than starting
// to render literally, so an existing saved template using it degrades
// quietly instead of showing "{{state}}" to the user.
function connectorLinkText(template, currentText, matchedId) {
  const t = (template || '').trim() || '{{title}}';
  const out = t.replace(/\{\{\s*(id|title|state)\s*\}\}/g, (m, key) =>
    key === 'id' ? (matchedId || '') : key === 'title' ? (currentText || '') : ''
  ).trim();
  return out || currentText || matchedId || '';
}
// The template engine HTML-escapes every {{ }} interpolation (confirmed by
// testing: typing "<b>" into a title renders as literal text, not a bold
// element), so there is no way to hand it trusted HTML through a render
// prop -- rendered comment HTML gets set via a plain DOM innerHTML pass
// instead (see hydrateCommentMarkdown), keyed off a data-testid container
// the template leaves empty. That pass is itself the XSS boundary:
// escapeHtml() runs on the ENTIRE raw text before any markdown syntax is
// interpreted, so every transformation below only ever wraps already-
// escaped, inert text in a fixed set of known-safe tags -- it can never
// introduce a live tag/attribute from what the comment author wrote. A
// subset of GFM: **bold**, *italic*, ~~strike~~, `code`, fenced ``` code
// blocks, [links](url) (http/https/mailto only), lists, blockquotes,
// headings, paragraphs (single newline -> <br>, blank line -> new
// paragraph). Deliberately NOT supported: raw HTML passthrough (security),
// images, bare-URL autolinking, nested lists, reference-style links -- a
// comment box does not need full CommonMark fidelity.
//
// Editing keeps the append-only shape of everything else this app
// persists (mirrors how a field's history is a log of every set, never a
// mutation): an edit appends a NEW entry to issue.fields[fieldId].history
// sharing the ORIGINAL comment's id, with a fresh sortKey. Nothing
// already in the array is ever changed or removed. latestCommentsById()
// derives what to actually display -- one bubble per id, showing the
// latest entry's text but the EARLIEST entry's sortKey (so editing does
// not bump a comment's position in the thread), flagging wasEdited when
// more than one entry shares an id.
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// Same wigwag: URI shape renderMarkdownInline's own prose-link detection
// matches (see its push('<a ... class="wigwag-ref-pill" ...')) -- pulled
// out so a caller that can't lean on the full markdown pipeline can reuse
// exactly the same detection. type:'issue' fields (Title chief among
// them) are deliberately single-line and never markdown-rendered, so an
// embedded reference mid-value -- as opposed to a fieldRef occupying the
// WHOLE value, which paste-to-resolve already handles -- had no path to
// becoming a real pill at all; this is that path.
const WIGWAG_URI_IN_TEXT_RE = /\bwigwag:\/(?:project|remote)\/[^\s<]+/g;
function splitEmbeddedWigwagLinks(text) {
  const s = String(text == null ? '' : text);
  const segments = [];
  let last = 0;
  WIGWAG_URI_IN_TEXT_RE.lastIndex = 0;
  let m;
  while ((m = WIGWAG_URI_IN_TEXT_RE.exec(s))) {
    if (m.index > last) segments.push({ text: s.slice(last, m.index), isLink: false });
    segments.push({ text: m[0], isLink: true });
    last = m.index + m[0].length;
  }
  if (last < s.length || !segments.length) segments.push({ text: s.slice(last), isLink: false });
  return segments;
}
// tracker issue #104 (29e69c41): pasting a link over a text selection
// wraps that selection in a markdown link instead of replacing it. Only
// triggers when the clipboard content is JUST a bare URL -- pasting a
// paragraph that happens to contain a link is a normal paste, not this.
function isPastedTextASingleUrl(text) {
  return /^https?:\/\/\S+$/.test(String(text == null ? '' : text).trim());
}
function wrapSelectionWithMarkdownLink(value, selStart, selEnd, url) {
  const selected = value.slice(selStart, selEnd);
  return value.slice(0, selStart) + '[' + selected + '](' + url + ')' + value.slice(selEnd);
}
function renderMarkdownInline(line) {
  let out = escapeHtml(line);
  const stash = [];
  const MARK = '';
  const push = function (html) { stash.push(html); return MARK + (stash.length - 1) + MARK; };
  out = out.replace(/`([^`]+)`/g, function (m, code) { return push('<code>' + code + '</code>'); });
  // Media attachments (tracker e16588b6): [filename](wigwag-media:<sha256
  // hex>), Wigwag's own reference syntax for a locally-hashed attachment --
  // must run BEFORE the generic markdown-link pass just below, which would
  // otherwise consume it and discard the wigwag-media: URL entirely (it
  // isn't https:/mailto:, so that pass's own fallback keeps only the
  // plain label). Placeholder only -- hydrateMarkdownBodies fills in the
  // real present/missing card via a LOCAL lookup, never a fetch.
  out = out.replace(/\[([^\]\n]+)\]\(wigwag-media:([a-f0-9]{64})\)/g, function (m, label, hash) {
    return push('<a href="#" class="wigwag-media-pill" data-media-hash="' + hash + '" data-media-filename="' + label + '">' + label + '</a>');
  });
  out = out.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
    const trimmed = url.trim();
    return /^(https?:|mailto:)/i.test(trimmed) ? push('<a href="' + trimmed + '" target="_blank" rel="noopener noreferrer">' + label + '</a>') : label;
  });
  out = out.replace(/\bwigwag:\/(?:project|remote)\/[^\s<]+/g, function (m) {
    return push('<a href="#" class="wigwag-ref-pill" data-wigwag-ref="' + escapeHtml(m) + '">' + m + '</a>');
  });
  // Bare URLs -> real links, with no markdown wrapping required. Trailing
  // sentence punctuation is trimmed off the link (a closing paren is only
  // trimmed if it isn't balancing an opening one inside the URL itself, so
  // a Wikipedia-style "(disambiguation)" URL doesn't lose its own paren).
  out = out.replace(/\bhttps?:\/\/[^\s<]+/g, function (m) {
    let url = m, trail = '';
    while (url.length) {
      const last = url[url.length - 1];
      if (!/[.,!?;:'")\]]/.test(last)) break;
      if (last === ')') {
        const opens = (url.match(/\(/g) || []).length;
        const closes = (url.match(/\)/g) || []).length;
        if (closes <= opens) break;
      }
      trail = last + trail;
      url = url.slice(0, -1);
    }
    if (!url) return m;
    return push('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>') + trail;
  });
  // Bare email addresses -> a person pill (local part at full strength,
  // dimmed domain in one flex child so the pill's own gap doesn't land
  // between them). Domain must end on an alphanumeric label so a
  // sentence-final period isn't swallowed into the address.
  // Tracker #192: the local-part quantifier is bounded to 64 chars (RFC
  // 5321's own local-part limit, so every real address still matches) --
  // unbounded, it catastrophically backtracks against a long run of
  // local-part-shaped characters with no "@" anywhere (every ordinary
  // alnum char is both a valid match character AND a valid restart
  // position, so a failed greedy match at one offset repeats in full at
  // the next, with no shortcut) -- confirmed hanging well past a minute
  // on just 50K characters, confirmed fixed (1.4s) at the real reported
  // 6MB. The Matrix-id regex just below has the same `+`-then-literal
  // shape but isn't vulnerable: its mandatory leading "@" is excluded
  // from its own body class, so a failed match can never restart one
  // character later into the same expensive backtrack.
  out = out.replace(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, function (email) {
    const at = email.indexOf('@');
    const local = email.slice(0, at), domain = email.slice(at);
    return push('<a href="mailto:' + email + '" title="Email ' + email + '" class="email-pill"><svg width="10" height="10" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="4" r="2.1" stroke="currentColor" stroke-width="1.2"></circle><path d="M2.3 10.2c0-2.05 1.66-3.3 3.7-3.3s3.7 1.25 3.7 3.3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"></path></svg><span>' + local + '<span style="opacity:0.6;">' + domain + '</span></span></a>');
  });
  // Bare Matrix user ids (@localpart:server) -> the same person-pill
  // treatment an email address gets, minus the mailto: link -- there's no
  // universal, safely-clickable URI scheme for one here. The leading `@`
  // is what the plain email regex above can never match (it requires a
  // non-empty local part before the `@`), so there's no overlap between
  // the two passes.
  out = out.replace(/@[^\s:@]+:[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*/g, function (mxid) {
    const colon = mxid.indexOf(':');
    const local = mxid.slice(0, colon), domain = mxid.slice(colon);
    return push('<span title="Matrix ID ' + mxid + '" class="email-pill"><svg width="10" height="10" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="4" r="2.1" stroke="currentColor" stroke-width="1.2"></circle><path d="M2.3 10.2c0-2.05 1.66-3.3 3.7-3.3s3.7 1.25 3.7 3.3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"></path></svg><span>' + local + '<span style="opacity:0.6;">' + domain + '</span></span></span>');
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/(^|[^\w])_([^_]+)_(?!\w)/g, '$1<em>$2</em>');
  const restoreRe = new RegExp(MARK + '(\\d+)' + MARK, 'g');
  out = out.replace(restoreRe, function (m, idx) { return stash[Number(idx)]; });
  return out;
}
// Matches a list-item line at any indentation -- capture groups are
// (indent whitespace, marker, content). A leading-whitespace variant is
// deliberately allowed at both the block-start check and the consume
// loop below, so a nested/indented item is recognized as a list item at
// all (rather than falling through to plain paragraph text, dash and
// all) and its indent depth drives real <ul>/<ol> nesting.
const LIST_ITEM_RE = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
// Groups a flat, indent-tagged list into a tree by relative indent depth
// -- deliberately not a fixed 2-/4-space tab width, so any consistent
// indent step nests correctly. minIndent is the indent of the first item
// at this level; a run of items at exactly that level are siblings, and
// a jump to a deeper indent recurses into the previous sibling's children.
function buildListTree(flat) {
  function build(pos, minIndent) {
    const items = [];
    let ordered = null;
    while (pos.i < flat.length && flat[pos.i].indent >= minIndent) {
      const cur = flat[pos.i];
      if (ordered === null) ordered = cur.ordered;
      pos.i++;
      let children = null;
      if (pos.i < flat.length && flat[pos.i].indent > cur.indent) children = build(pos, flat[pos.i].indent);
      items.push({ content: cur.content, line: cur.line, children });
    }
    return { ordered, items };
  }
  return build({ i: 0 }, flat.length ? flat[0].indent : 0);
}
// Checklists (tracker f900d357, design handoff checklists.zip): GitHub's
// task-list syntax on top of the list parser above -- a list item whose
// CONTENT (after its marker and whitespace) is "[ ] text", "[x] text" or
// "[X] text". Only the markers LIST_ITEM_RE already accepts (-, *, 1.),
// deliberately not "+". "[ ] item" with no marker, "- [x]item" with no
// space and "- [ ]" with nothing after all stay ordinary text.
const TASK_ITEM_RE = /^\[( |x|X)\] (.*\S.*)$/;
function taskItemMatch(content) {
  const m = TASK_ITEM_RE.exec(content);
  return m ? { checked: m[1] !== ' ', text: m[2] } : null;
}
function renderListTree(tree, opts) {
  const tasks = opts && opts.tasks === 'interactive';
  const disabled = !!(opts && opts.disabled);
  const tag = tree.ordered ? 'ol' : 'ul';
  return '<' + tag + '>' + tree.items.map(function (it) {
    const children = it.children ? renderListTree(it.children, opts) : '';
    const task = tasks ? taskItemMatch(it.content) : null;
    if (!task) return '<li>' + renderMarkdownInline(it.content) + children + '</li>';
    const inner = renderMarkdownInline(task.text);
    // Accessible name: the item's text with markup stripped. inner is
    // already entity-escaped, so only quotes need guarding in the attribute.
    const label = inner.replace(/<[^>]*>/g, '').replace(/"/g, '&quot;').trim();
    return '<li class="md-task' + (task.checked ? ' md-task-done' : '') + '" data-task-line="' + it.line + '">' +
      '<input type="checkbox" class="md-task-box" data-task-line="' + it.line + '"' + (task.checked ? ' checked' : '') + (disabled ? ' disabled' : '') + ' aria-label="' + label + '">' +
      '<span class="md-task-text">' + inner + '</span>' + children + '</li>';
  }).join('') + '</' + tag + '>';
}
// opts.tasks: 'off' (default -- comments, notes and every other caller get
// exactly today's output) or 'interactive' (task items render as real
// checkboxes carrying their source line, data-task-line, an index into
// the text split on newlines). opts.disabled renders those boxes disabled
// (a locked field).
function renderMarkdown(raw, opts) {
  const text = String(raw == null ? '' : raw);
  // Tracker #123 (d100c705)'s own conflict-marker grammar collides with
  // markdown's: a line starting with ">>>>>>> ..." reads as a blockquote,
  // and a lone "=======" line reads as a setext-heading underline for
  // whatever text preceded it. Any text carrying real, unresolved merge
  // markers is rendered as plain, escaped, whitespace-preserved text
  // instead -- never run through markdown interpretation -- so the
  // markers display literally rather than being mangled.
  if (hasUnresolvedMergeMarkers(text)) {
    return '<pre class="merge-markers-raw" style="white-space:pre-wrap; word-break:break-word; font-family:inherit; margin:0;">' + escapeHtml(text) + '</pre>';
  }
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const parts = [];
  let para = [];
  const flush = function () { if (para.length) { parts.push('<p>' + para.map(renderMarkdownInline).join('<br>') + '</p>'); para = []; } };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flush();
      const code = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) { code.push(lines[i]); i++; }
      i++;
      parts.push('<pre><code>' + escapeHtml(code.join('\n')) + '</code></pre>');
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) { flush(); const lvl = heading[1].length; parts.push('<h' + lvl + '>' + renderMarkdownInline(heading[2]) + '</h' + lvl + '>'); i++; continue; }
    if (/^>\s?/.test(line)) {
      flush();
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { quote.push(lines[i].replace(/^>\s?/, '')); i++; }
      parts.push('<blockquote>' + quote.map(renderMarkdownInline).join('<br>') + '</blockquote>');
      continue;
    }
    if (LIST_ITEM_RE.test(line)) {
      flush();
      const flat = [];
      while (i < lines.length) {
        const m = lines[i].match(LIST_ITEM_RE);
        if (!m) break;
        flat.push({ indent: m[1].length, ordered: /^\d+\.$/.test(m[2]), content: m[3], line: i });
        i++;
      }
      parts.push(renderListTree(buildListTree(flat), opts));
      continue;
    }
    if (line.trim() === '') { flush(); i++; continue; }
    para.push(line);
    i++;
  }
  flush();
  return parts.join('');
}
// Every task line renderMarkdown(raw, {tasks:'interactive'}) would draw a
// box for, in order: a line outside a ``` fence that is a list item with
// task content (renderMarkdown always starts a list on such a line, so
// this mirrors it exactly). Text with unresolved merge markers renders
// raw, so it has none.
function taskListLines(raw) {
  const text = String(raw == null ? '' : raw);
  if (hasUnresolvedMergeMarkers(text)) return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (inFence) { if (/^```\s*$/.test(lines[i])) inFence = false; continue; }
    if (/^```/.test(lines[i])) { inFence = true; continue; }
    const m = lines[i].match(LIST_ITEM_RE);
    const task = m && taskItemMatch(m[3]);
    if (task) out.push({ line: i, checked: task.checked });
  }
  return out;
}
function taskListProgress(raw) {
  const tasks = taskListLines(raw);
  return { done: tasks.filter(t => t.checked).length, total: tasks.length };
}
// Ticks or unticks the task on line lineIdx (the same index renderMarkdown
// put in data-task-line), changing ONLY the one character inside its
// brackets -- space <-> x, and an X unticks to a space -- so the rest of
// the text, line endings included, stays byte-identical. Returns null if
// that line is no longer a task (the text changed underneath the click).
function toggleTaskLine(raw, lineIdx) {
  const text = String(raw == null ? '' : raw);
  if (!taskListLines(text).some(t => t.line === lineIdx)) return null;
  const parts = text.split(/(\r\n|\r|\n)/); // separators kept at odd indices
  const line = parts[lineIdx * 2];
  if (line == null) return null;
  const m = line.match(LIST_ITEM_RE);
  if (!m || !taskItemMatch(m[3])) return null;
  const pos = line.length - m[3].length + 1; // the character inside "[ ]"
  parts[lineIdx * 2] = line.slice(0, pos) + (line[pos] === ' ' ? 'x' : ' ') + line.slice(pos + 1);
  return parts.join('');
}
// One display bubble per comment id: latest entry's text, earliest entry's
// time/sortKey (so an edit doesn't move the comment in the thread). Groups
// by the same id-with-legacy-fallback key the merge path already uses (see
// commentKey() on the component -- comments imported from before ids
// existed, or from an external source, may not have one) so two genuinely
// different id-less comments never collapse into a single bubble.
// Format v2: a comment entry uses the same {id, actor, text, sortKey}
// shape as everything else now (no more separate author/email/time) --
// this key is the comment-specific legacy-composite fallback, same
// role entryKey plays for field-value entries.
function commentGroupKey(c) { return c.id || ('legacy|' + (c.sortKey || 0) + '|' + (c.actor || '') + '|' + (c.text || '')); }
function latestCommentsById(comments) {
  const byKey = new Map();
  for (const c of (comments || [])) {
    const key = commentGroupKey(c);
    const g = byKey.get(key);
    if (!g) byKey.set(key, { first: c, latest: c });
    else {
      if (c.sortKey > g.latest.sortKey) g.latest = c;
      if (c.sortKey < g.first.sortKey) g.first = c;
    }
  }
  return Array.from(byKey.values()).map(function (entry) {
    const first = entry.first, latest = entry.latest;
    // entry: the stored latest revision itself, for checking its signature.
    return { id: first.id, actor: first.actor, sortKey: first.sortKey,
      text: latest.text, wasEdited: latest.sortKey !== first.sortKey, redacted: !!latest.redacted, entry: latest };
  });
}

// Format v2 (tracker issue #227, 3212e2ff): `issue.fields` is now a map
// keyed by field id, each holding its OWN `history` array -- "an issue
// has fields, each field has history" -- replacing one flat,
// chronologically-interleaved array across every field. A comment-
// stream field (Comments included) is just an ordinary field in this
// same map now, its entries carrying `text` instead of `value` --
// there is no more separate `commentStreams` structure to union in.
// Latest-entry-per-field helper used throughout this section.
function latestFieldEntry(issue, colId) {
  const history = issue.fields && issue.fields[colId] && issue.fields[colId].history;
  if (!history || !history.length) return null;
  return history.reduce((a, b) => (b.sortKey > a.sortKey ? b : a));
}
// Format v2: a field's own history is now issue.fields[colId].history, not
// a slice of one flat array -- this is the uniform way every merge-
// preview/revert/timeline function below reads "every entry ever written
// to this one field," replacing the old `(issue.history || []).filter(h
// => h.field === colId)` pattern. There is no more authored-vs-derived
// split to additionally filter on (origin is gone -- see FORMAT_V2.md's
// merge-semantics note): a rule-derived write is just an ordinary entry
// now, same as any other, for this purpose too.
function issueFieldHistory(issue, colId) {
  return (issue.fields && issue.fields[colId] && issue.fields[colId].history) || [];
}
// Created/Updated (type: 'timestamp') are never written via history --
// always derived straight from the issue's own activity, every field's
// history (comment-stream fields included, same uniform walk now that
// they're not a separate structure). Returns a raw ms-epoch number, not
// a formatted string, so precise relative-age display and numeric
// sorting both work for free.
function issueActivitySortKeys(issue) {
  const keys = [];
  for (const colId in (issue.fields || {})) {
    // A manual reorder is not "activity" (see RANK_FIELD_ID below) --
    // moving a row must not bump Updated or re-sort an Updated column.
    if (colId === '__rank__') continue;
    for (const h of (issue.fields[colId].history || [])) {
      if (typeof h.sortKey === 'number') keys.push(h.sortKey);
    }
  }
  return keys;
}
function issueTimestampValue(issue, colId) {
  const keys = issueActivitySortKeys(issue);
  if (!keys.length) return null;
  return colId === 'created' ? Math.min(...keys) : Math.max(...keys);
}
// Derives an issue's current field values from its own append-only
// history log -- the same "log is the source of truth, values are a
// projection" pattern latestCommentsById() already uses for comments,
// one level over: for each field, the entry with the highest sortKey
// in ITS OWN history array wins -- no more filtering a flat array by
// `.field ===`, each field's own array already contains only its own
// entries. A field with no history entry at all falls back to the same
// type-appropriate default a freshly-created issue gets ('' for
// text/issue, [] for multiselect, null otherwise). A comment-stream
// entry's `text` (not `value`) correctly falls through to that default
// too -- comment-stream fields never had a meaningful "value" to derive
// in the first place.
function deriveIssueValues(issue, fieldDefs) {
  const values = {};
  for (const colId in fieldDefs) {
    const def = fieldDefs[colId];
    // Always wins over any stray history entry for these ids (there
    // should never be one, but the derived value is authoritative either
    // way -- these fields are computed, not editable).
    if (def.type === 'timestamp') { values[colId] = issueTimestampValue(issue, colId); continue; }
    const latest = latestFieldEntry(issue, colId);
    if (latest && latest.value !== undefined) {
      const v = latest.value;
      // Multi-issue linking: an 'issue'-type field's value becomes an
      // array once it holds 2+ entries (see docs/FORMAT_V2.md) -- each
      // element independently unwraps by the exact same rule as the
      // single-value case below, index-aligned with deriveIssueFieldRefs'
      // own array branch. Gated on def.type === 'issue' so a multiselect
      // value (already an array of option ids, never link-shaped) is
      // untouched.
      if (def.type === 'issue' && Array.isArray(v)) {
        values[colId] = v.map(el => (el && typeof el === 'object' && !Array.isArray(el)) ? (('title' in el) ? el.title : '') : el);
        continue;
      }
      // Format v2: a linked field's real ref is folded INTO value now
      // ({title, href} or {title, wigwag:{...}} -- see docs/FORMAT_V2.md),
      // but `values[colId]` has always been the plain display value
      // (compared against, typed into cells, rendered directly) with the
      // ref itself a separate, sibling concern (deriveIssueFieldRefs) --
      // unwrap back to just the title string here so every existing
      // caller of values[colId] keeps seeing exactly what it always did.
      // A link-shaped object with no `title` key at all (a pre-format-v2
      // legacy entry that only ever carried {href}, or any other
      // malformed/old value shape) must still unwrap to a plain string --
      // leaking the raw object through to values[colId] crashes any
      // string-only consumer downstream (e.g. refInfo's text.trim(),
      // confirmed live: "text.trim is not a function" pasting into an
      // issue-type field whose PREVIOUS entry was exactly this shape).
      const plain = (v && typeof v === 'object' && !Array.isArray(v)) ? (('title' in v) ? v.title : '') : v;
      values[colId] = (def.type === 'select' || def.type === 'multiselect') ? coerceFieldValue(def, plain) : plain;
      continue;
    }
    values[colId] = def.type === 'multiselect' ? [] : (def.type === 'text' || def.type === 'issue' ? '' : null);
  }
  return values;
}
// Runtime convenience, derived fresh every time, never stored: an
// issue-type field's real link now lives FOLDED into its own value
// (`{title, href}`, or `{title, wigwag: {...}}` for a cross-project
// link, or a plain string when unlinked) -- there is no more separate
// persisted `fieldRef`. This reconstructs the {href[, matchedId]} /
// {system:'wigwag', ...} shape the rest of this file's ref-handling
// code (buildSource, isRefLocallyLive, etc.) already expects, purely so
// that code doesn't need to change its own input shape to match --
// same "derive a convenience view, never persist it" discipline
// `values` itself already follows.
// Not gated on fieldDefs[colId].type === 'issue' -- v1 never required
// that either (a field's value simply carrying an object shape with its
// own href/wigwag key was always enough, regardless of declared type;
// confirmed live via the demo fixture's own 'title', type:'text', which
// still carries a real GitHub link and feeds a rule bound to it). Keeping
// that same permissiveness avoids a real functional regression for any
// non-issue-typed field that happens to carry a link today.
// Format v2: a wigwag-internal cross-project link folds into the exact
// same {title, href} shape every other system uses now -- a wigwag:
// URI string, not a separate sub-object -- closing the "known open
// item" FORMAT_V2.md itself left unresolved (suggested by Tom: just
// give it an href too, like everything else). Mirrors
// wigwagUrlMatch's own 'project' form exactly (src/wigwag-app.js) --
// a wigwag ref is always normalized to that form before it's ever
// folded into a value (resolveWigwagProjectId resolves a 'remote'-form
// pasted reference down to a real local projectId first), so only this
// one form needs a pure, portable round-trip here.
function buildWigwagUri({ projectId, issueId, from, path, ref }) {
  let uri = 'wigwag:/project/' + encodeURIComponent(projectId);
  if (issueId) uri += '/issue/' + encodeURIComponent(issueId);
  const params = [];
  if (from) params.push('from=' + encodeURIComponent(from));
  if (path) params.push('path=' + encodeURIComponent(path));
  if (ref) params.push('ref=' + encodeURIComponent(ref));
  if (params.length) uri += '?' + params.join('&');
  return uri;
}
function parseWigwagUri(href) {
  const t = (href || '').trim();
  const m = t.match(/^wigwag:\/project\/([^\/?\s]+)(?:\/issue\/([^\/?\s]+))?\/?(?:\?(\S*))?$/);
  if (!m) return null;
  const q = {};
  if (m[3]) {
    for (const pair of m[3].split('&')) {
      const eq = pair.indexOf('=');
      const k = eq === -1 ? pair : pair.slice(0, eq);
      const v = eq === -1 ? '' : pair.slice(eq + 1);
      if (k) q[decodeURIComponent(k)] = decodeURIComponent(v);
    }
  }
  return { projectId: decodeURIComponent(m[1]), issueId: m[2] ? decodeURIComponent(m[2]) : null, from: q.from || null, path: q.path || null, ref: q.ref || null };
}
function deriveIssueFieldRefs(issue, fieldDefs) {
  const fieldRefs = {};
  for (const colId in fieldDefs) {
    const def = fieldDefs[colId];
    const latest = latestFieldEntry(issue, colId);
    const v = latest && latest.value;
    // Multi-issue linking: index-aligned with deriveIssueValues' own
    // array branch -- one ref (or null, for that entry's plain-text
    // elements) per array element. Gated on def.type === 'issue' so a
    // real multiselect value (an array of option ids) is never
    // mistaken for this shape.
    if (def && def.type === 'issue' && Array.isArray(v)) {
      const refs = v.map(el => {
        if (!el || typeof el !== 'object' || Array.isArray(el) || !el.href) return null;
        const wg = parseWigwagUri(el.href);
        return wg ? { system: 'wigwag', ...wg } : { href: el.href };
      });
      if (refs.some(Boolean)) fieldRefs[colId] = refs;
      continue;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v) || !v.href) continue; // a multiselect value is an array, never a ref; a value with no href at all isn't ref-shaped (e.g. a field-def value on project history)
    const wg = parseWigwagUri(v.href);
    fieldRefs[colId] = wg ? { system: 'wigwag', ...wg } : { href: v.href };
  }
  return fieldRefs;
}
// An issue's deletion state, derived the same "latest signed entry wins"
// way as everything else (tracker #149, live-reported): the Matrix bridge
// replays a room's full timeline on every reconnect, and a hard, unlogged
// removal (the old behavior) leaves nothing to stop an issue's original
// creation event from being read as "newly arrived" and re-added. A real
// reserved field id, never a genuine field (nobody defines one named
// this, and -- unlike every real field -- it's never given a
// `type__name`-style id, since it was never a schema field to begin
// with), makes deletion a normal, mergeable, sync-able fact instead of
// an out-of-band structural operation.
const ISSUE_DELETED_FIELD_ID = '__deleted__';
function issueIsDeleted(issue) {
  const latest = latestFieldEntry(issue, ISSUE_DELETED_FIELD_ID);
  return !!(latest && latest.value === true);
}
// --- Manual row order (tracker 1e575643, design_handoff_row_reorder) --
// An issue's manual position is one more reserved field, same idea as
// the deletion tombstone above: an ordinary signed history entry under
// a non-schema field id, so it syncs/merges/squashes like any other
// field with no new structural machinery, last writer wins. Its value
// is a fractional-index string key (base-62 digits, compared as plain
// strings, so never localeCompare): a move writes ONE entry on ONE
// issue -- a fresh key between its new neighbours' keys -- and nothing
// else is ever renumbered.
//
// A rank move is deliberately silent (Tom's call): it never counts as
// activity for Updated/Created (issueActivitySortKeys), never raises a
// merge notice (mergeIssuePair), never shows in an issue's activity log
// or fires an update notification (wigwag.html's own loops skip it via
// isRankFieldId).
//
// Migration is implicit: an issue with no rank entry at all gets an
// implicit key derived from its creation time (issueCreatedAt), so the
// pre-existing "no sort" order (creation order, give or take merge
// reshuffles) is what every existing project starts from, and a brand-
// new issue lands at the bottom automatically -- its creation time is
// later than everyone else's -- with nothing written for it.
const RANK_FIELD_ID = '__rank__';
function isRankFieldId(colId) { return colId === RANK_FIELD_ID; }
const RANK_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
// 8 base-62 digits covers ms epochs until roughly year 8900; the trailing
// 'V' (a mid digit) keeps implicit keys from ending in '0', which the
// midpoint arithmetic below relies on (a trailing zero would make two
// different strings the same fraction).
function implicitRankKey(createdAtMs) {
  let n = Math.max(0, Math.floor(Number(createdAtMs) || 0)), out = '';
  for (let i = 0; i < 8; i++) { out = RANK_DIGITS[n % 62] + out; n = Math.floor(n / 62); }
  return out + 'V';
}
function isValidRankKey(k) {
  return typeof k === 'string' && k.length > 0 && k.length <= 4096 && /^[0-9A-Za-z]+$/.test(k) && k[k.length - 1] !== '0';
}
function issueRank(issue) {
  const latest = latestFieldEntry(issue, RANK_FIELD_ID);
  if (latest && isValidRankKey(latest.value)) return latest.value;
  // No history at all yet (a row created a moment ago whose first entry
  // hasn't been written): the bottom, not creation-time 0 (the top).
  const createdAt = issueCreatedAt(issue);
  return createdAt ? implicitRankKey(createdAt) : 'zzzzzzzzzV';
}
// The rank a newly created issue is given up front, written as its own
// first entry: an implicit-style creation-time key from the session's
// strictly increasing sortKey counter, plus a random suffix. Needed
// because an issue's "creation time" (its earliest non-rank entry) is
// not always its creation order -- a linked paste's first entry is only
// written once its fetch resolves, so a bulk paste of [link, link,
// plain text] would otherwise list the plain-text row first. Same key
// space as implicitRankKey, so it still sorts among never-moved issues
// by creation, and new issues still land at the bottom.
function newIssueRankKey(sortKey, random) {
  const rnd = random || Math.random;
  let suffix = '';
  for (let i = 0; i < 3; i++) suffix += RANK_DIGITS[1 + Math.floor(rnd() * 61)];
  return implicitRankKey(sortKey) + suffix;
}
// The fractional-indexing midpoint (same scheme as the npm
// `fractional-indexing` package's midpoint, base 62): a key strictly
// between a and b, read as base-62 fractions 0.a / 0.b. a may be ''
// (= the very start), b may be null (= the very end). Neither may end in
// '0'; the result never does either.
function rankMidpoint(a, b) {
  if (b !== null && a >= b) throw new Error('rankMidpoint: ' + a + ' >= ' + b);
  if (b) {
    let n = 0;
    while ((a[n] || '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + rankMidpoint(a.slice(n), b.slice(n));
  }
  const da = a ? RANK_DIGITS.indexOf(a[0]) : 0;
  const db = b !== null ? RANK_DIGITS.indexOf(b[0]) : RANK_DIGITS.length;
  if (db - da > 1) return RANK_DIGITS[Math.round((da + db) / 2)];
  if (b && b.length > 1) return b.slice(0, 1);
  return RANK_DIGITS[da] + rankMidpoint(a.slice(1), null);
}
// A key strictly between `before` and `after` (either may be null: null
// before = move to the very top, null after = the very bottom), with a
// random suffix so two people who independently drop an issue between
// the same two neighbours while offline still end up with DIFFERENT
// keys -- every replica then settles on the same deterministic order
// after a merge instead of an arbitrary tie.
//
// "After the last row" appends to the last key rather than taking the
// midpoint towards the end of the key space: a midpoint there would be
// a single high digit, above every creation-time implicit key forever,
// so every issue created afterwards would land ABOVE the moved one --
// breaking "new issues go to the bottom".
function rankKeyBetween(before, after, random) {
  const rnd = random || Math.random;
  const a = before || '', b = after || null;
  if (b !== null && a >= b) throw new Error('rankKeyBetween: ' + a + ' >= ' + b);
  let suffix = '';
  for (let i = 0; i < 3; i++) suffix += RANK_DIGITS[1 + Math.floor(rnd() * 61)];
  let m = b === null && a ? a : rankMidpoint(a, b);
  let key = m + suffix;
  // m + suffix can overshoot b when b itself starts with m (e.g. a='',
  // b='V5' gives m='V', and 'V' + 'zz1' > 'V5'): narrow towards b and
  // retry, which terminates since each step pins one more digit of b.
  while (b !== null && key >= b) { m = rankMidpoint(m, b); key = m + suffix; }
  return key;
}
// Manual order comparator: rank, then issue id (two keys can only be
// identical if something wrote one without the random suffix -- the id
// fallback just keeps every replica's order deterministic regardless).
function compareByRank(ra, rb, ida, idb) {
  if (ra !== rb) return ra < rb ? -1 : 1;
  return ida < idb ? -1 : ida > idb ? 1 : 0;
}
// The full manual order of a list of issues, as ids (deleted issues
// included if present -- callers filter first, as for every other view).
function manualOrderIds(issues) {
  return issues.map(iss => ({ id: iss.id, rank: issueRank(iss) }))
    .sort((x, y) => compareByRank(x.rank, y.rank, x.id, y.id))
    .map(x => x.id);
}
// Shared load-time preparation for an issue coming from anywhere other
// than this session's own live edits (localStorage, an imported/
// pasted/merged file, a GitHub pull): (re)populate values/fieldRefs
// fresh from history, which is its sole source. No backfill-from-
// values-gap pass any more (v1's `backfillIssueHistoryFromValues`) and
// no legacy top-level `comments` migration (v1's
// `migrateLegacyComments`) -- both were v1-era migration scaffolding
// for gaps that can no longer exist once the one-time v1->v2 migration
// has actually run; carrying them forward as permanent runtime code
// would be exactly the kind of "dual-format support forever" this
// migration's own stance explicitly rejected.
function hydrateIssue(issue, fieldDefs) {
  // `fields` is the one thing every single call site downstream
  // assumes is always a real object, never undefined -- confirmed
  // live regression: a raw issue missing it entirely (whatever the
  // upstream cause) crashed deep in rendering (buildCommentStreamCell)
  // on ordinary page load, with no import/create action involved,
  // because this was the one place that should have guaranteed it and
  // didn't. Guaranteed here, once, rather than scattered defensively
  // across every reader.
  return { ...issue, fields: issue.fields || {}, values: deriveIssueValues(issue, fieldDefs), fieldRefs: deriveIssueFieldRefs(issue, fieldDefs), fieldLoading: {}, deleted: issueIsDeleted(issue) };
}
// Project-level counterpart to deriveIssueValues -- but unlike issue
// values (where the SET of fields is fixed by fieldDefs and every value
// has a type-appropriate default), a field's very existence isn't
// derivable from history at all: field deletion stays a direct, unlogged
// removal (unlike issue deletion above, which switched to a real
// tombstone -- tracker #149 -- specifically because the Matrix bridge
// replays full history on reconnect; field definitions aren't replayed
// the same way, so this asymmetry is deliberate, not an oversight), so
// resurrecting a deleted field's old creation entry would be wrong.
// currentFieldDefs is the
// authoritative KEY SET (which fields exist right now, maintained
// directly by submitNewField/deleteField); this only re-derives each
// existing key's CONTENT (label/type/options/linkedSourceId/rule) from
// the latest project-history entry for that field, falling back to
// whatever's already there for a field with no history yet (a genuine
// migration gap -- backfillProjectHistory closes this before derive ever
// needs to use the fallback in practice).
// Field EXISTENCE, not just field VALUES, comes purely from this fold --
// no ambient "currentFieldDefs" parameter, matching how every other
// derivation in this app already works (issue values, comments: latest
// signed entry per key wins). A field exists iff it has a history entry
// and that entry's latest value (by sortKey) isn't null -- value: null
// is a removal tombstone (unambiguous: a real field definition is always
// an object, never null). This is deliberate: an earlier version took a
// second "fallback" fieldDefs argument and unioned it in, which is
// exactly what let a stale/polluted ambient value permanently reinject
// fields with no real history backing on every future merge -- a real,
// live incident (2026-08-31, see the plan doc). There is no longer any
// parameter here for that kind of value to leak in through.
// A project's name (tracker #149): historically local-only browser
// metadata (PROJECTS_KEY.milestones[].name), with only a NARRATIVE,
// field-less "Renamed project from X to Y" history entry left behind --
// readable by a human in the History tab, but not derivable by another
// browser the way a field definition is. Promoted to a real, derivable
// value here, following the exact same "latest signed entry wins"
// pattern as everything else in this format. Reserved, sentinel field id
// (never a real user-facing field) so it can never collide with an
// actual field definition of the same name -- deriveFieldDefs below
// explicitly excludes it for that reason.
const PROJECT_NAME_FIELD_ID = '__project_name__';
function deriveProjectName(projectHistory) {
  let latest = null;
  for (const h of (projectHistory || [])) {
    if (h.field !== PROJECT_NAME_FIELD_ID || h.value === undefined) continue;
    if (!latest || h.sortKey > latest.sortKey) latest = h;
  }
  // latest.value may itself be null (a tombstone, same convention as
  // deriveFieldDefs) -- returning it as-is collapses to the same "no
  // derived name" result a caller already handles for "never renamed".
  return latest ? latest.value : null;
}
// Same reserved-sentinel pattern as PROJECT_NAME_FIELD_ID above, for the
// project's free-form Notes text -- promotes it from plain cached-only
// browser state to a real, derivable, mergeable value with its own
// signed history on projectHistory, so a genuine divergence between two
// copies' Notes gets the same real three-way (diff3) merge prose fields
// already get, instead of either side silently overwriting the other.
const PROJECT_NOTES_FIELD_ID = '__project_notes__';
function deriveProjectNotes(projectHistory) {
  let latest = null;
  for (const h of (projectHistory || [])) {
    if (h.field !== PROJECT_NOTES_FIELD_ID || h.value === undefined) continue;
    if (!latest || h.sortKey > latest.sortKey) latest = h;
  }
  return latest ? latest.value : null;
}
// Same reserved-sentinel pattern again, for a short, memorable project
// code (live-reported, Tom: wigwag issue ids are hard to engage with
// meaningfully -- "SUP-101" tells you the project and is easy to
// remember; a bare uuid prefix tells you neither). Settable by anyone
// (no permission gate, same as rename), purely a display label -- a
// mini-pill's id shows it when set, falling back to a hex-substring
// scheme otherwise (see resolveIssuePillLabel). Never affects the real
// wigwag: uri (always projectId-based), so changing or clearing it can
// never break an existing stored link, only how it's displayed.
const PROJECT_CODE_FIELD_ID = '__project_code__';
// Tracker ad1b503d: a code can be cleared (a null-valued entry), so
// "derived null" no longer always means "no code entry yet, keep whatever
// we had". Once any code entry exists, the latest one wins, null included.
function resolveProjectCode(projectHistory, fallback) {
  const hasEntry = (projectHistory || []).some(h => h.field === PROJECT_CODE_FIELD_ID && h.value !== undefined);
  return hasEntry ? deriveProjectCode(projectHistory) : fallback;
}
function deriveProjectCode(projectHistory) {
  let latest = null;
  for (const h of (projectHistory || [])) {
    if (h.field !== PROJECT_CODE_FIELD_ID || h.value === undefined) continue;
    if (!latest || h.sortKey > latest.sortKey) latest = h;
  }
  return latest ? latest.value : null;
}
// Grounded in real Jira project-key norms (2-10 characters, starting
// with a letter): letters and digits only, uppercase. Deliberately no
// hyphen (Jira itself disallows one here -- it inserts its own hyphen
// between the key and the issue number, so one embedded in the key
// would be ambiguous, confirmed live-breaking in older Jira: PRODUCT-2
// is not a valid key) and no underscore either (a documented source of
// Jira's own activity-stream bugs for keys that used one) -- the same
// reasoning applies doubly here, since wigwag's own id format is
// ALREADY "<code>-<suffix>", so a hyphen inside the code itself would
// be exactly as ambiguous as it is in Jira.
const PROJECT_CODE_RE = /^[A-Z][A-Z0-9]{1,9}$/;
function isValidProjectCode(code) { return typeof code === 'string' && PROJECT_CODE_RE.test(code); }
function deriveFieldDefs(projectHistory) {
  const latestByField = {};
  const earliestTypeByField = {};
  for (const h of (projectHistory || [])) {
    if (!h.field || h.field === PROJECT_NAME_FIELD_ID || h.field === PROJECT_NOTES_FIELD_ID || h.field === PROJECT_CODE_FIELD_ID || h.value === undefined) continue;
    const existing = latestByField[h.field];
    if (!existing || h.sortKey > existing.sortKey) latestByField[h.field] = h;
    if (h.value && h.value.type) {
      const earliest = earliestTypeByField[h.field];
      if (!earliest || h.sortKey < earliest.sortKey) earliestTypeByField[h.field] = h;
    }
  }
  const fieldDefs = {};
  for (const colId in latestByField) {
    const value = latestByField[colId].value;
    if (value === null) continue; // tombstoned -- most recent event was a removal
    const earliestType = earliestTypeByField[colId] && earliestTypeByField[colId].value.type;
    // Binding keys never come from shared history -- see FIELD_BINDING_KEYS.
    const portable = stripFieldBindingKeys(value);
    fieldDefs[colId] = (earliestType && earliestType !== portable.type) ? { ...portable, type: earliestType } : portable;
  }
  // The built-in "Issue" field is conceptually always issue-typed -- it's
  // what GitHub/Jira/Salesforce linking and the "Related"-style
  // bound-source concept model themselves on. Older data (including this
  // app's own pre-existing default) may still have it stored as
  // type:'text'; normalized unconditionally here since this is the one
  // place every fieldDefs computation actually funnels through
  // (hydrateProject, startMerge, every appendProjectHistory) -- patching
  // any single caller's input wouldn't be reliable, since a stale value
  // baked into a real or backfilled history entry would keep winning
  // above. Only .type is touched; a customized label survives untouched.
  if (fieldDefs.title && fieldDefs.title.type !== 'issue') {
    fieldDefs.title = { ...fieldDefs.title, type: 'issue' };
  }
  registerOptionLabelHistory(fieldDefs, projectHistory);
  return fieldDefs;
}
// Stale select values (tracker d678c744). A select/multiselect value is
// an option id; it's STALE when that id is in none of the field's
// current options (an option removed here, or lost to a merge of the
// field's definition). Its "last known name" is the label the id had in
// the newest field definition that still contained it -- read from
// projectHistory, the field's own append-only log.
function lastKnownOptionLabels(projectHistory) {
  const out = {}; // colId -> optionId -> { label, sortKey }
  for (const h of (projectHistory || [])) {
    if (!h || !h.field || !h.value || !Array.isArray(h.value.options)) continue;
    const byId = out[h.field] || (out[h.field] = {});
    for (const o of h.value.options) {
      if (!o || o.id == null) continue;
      const prev = byId[o.id];
      if (!prev || (h.sortKey || 0) >= prev.sortKey) byId[o.id] = { label: o.label || '', sortKey: h.sortKey || 0 };
    }
  }
  const flat = {};
  for (const colId in out) { flat[colId] = {}; for (const id in out[colId]) flat[colId][id] = out[colId][id].label; }
  return flat;
}
// The name history travels with the field definition WITHOUT being part
// of it (fieldDefs are persisted/exported verbatim, so a new property
// there would leak into the file format): keyed by the def's own options
// array, which every copy of the def -- effectiveFieldDefs' overlay, the
// Issue-type normalization above, any {...def} spread -- shares by
// reference. A def that never came through deriveFieldDefs simply has no
// history: no coercion, and a stale value shows its prettified id.
const OPTION_LABEL_HISTORY = new WeakMap();
function registerOptionLabelHistory(fieldDefs, projectHistory) {
  const labels = lastKnownOptionLabels(projectHistory);
  for (const colId in fieldDefs) {
    const def = fieldDefs[colId];
    if (def && (def.type === 'select' || def.type === 'multiselect') && Array.isArray(def.options)) OPTION_LABEL_HISTORY.set(def.options, labels[colId] || {});
  }
}
function optionLabelHistoryFor(def) {
  return (def && Array.isArray(def.options) && OPTION_LABEL_HISTORY.get(def.options)) || {};
}
function normalizeOptionLabel(label) { return String(label == null ? '' : label).trim().toLowerCase(); }
function isStaleOptionId(def, id) {
  if (id === null || id === undefined || id === '') return false;
  return !(def && Array.isArray(def.options) && def.options.some(o => o.id === id));
}
// The name to show for a stale id: its last known label, else the raw id
// prettified ("won_t_fix" -> "won t fix") -- rare, and honest.
function staleOptionLabel(def, id) {
  const known = optionLabelHistoryFor(def)[id];
  if (known) return known;
  return String(id).replace(/[_-]+/g, ' ').trim() || String(id);
}
// Coercion: a stale id whose last known name matches EXACTLY ONE current
// option (trimmed, case-insensitive) is that option -- the same id would
// have been chosen had both copies seen one definition. Pure derivation;
// nothing is written. Returns the id unchanged when it isn't stale or
// can't be resolved unambiguously.
function coerceOptionId(def, id) {
  if (!isStaleOptionId(def, id)) return id;
  const known = optionLabelHistoryFor(def)[id];
  if (!known) return id;
  const want = normalizeOptionLabel(known);
  const matches = (def.options || []).filter(o => normalizeOptionLabel(o.label) === want);
  return matches.length === 1 ? matches[0].id : id;
}
function coerceFieldValue(def, v) {
  if (!def) return v;
  if (def.type === 'select') return coerceOptionId(def, v);
  if (def.type === 'multiselect' && Array.isArray(v)) {
    const out = [];
    for (const id of v) { const c = coerceOptionId(def, id); if (!out.includes(c)) out.push(c); }
    return out;
  }
  return v;
}
// A bound field's binding keys. Rules are interpreted by the rule
// language (parseRuleExpression), never run as code, but which rules
// apply is still each device's own choice: a binding may only ever come
// from THIS device's own LOCAL_FIELD_BINDINGS_KEY, which only this
// user's own edits write. One that arrives in shared data -- projectHistory from a
// room, a .jsonl, an import or merge, or an old pre-split entry -- is
// dropped, never evaluated: shared bindings aren't supported at all.
const FIELD_BINDING_KEYS = ['linkedSourceId', 'rule', 'ruleRows', 'ruleFallback'];
function hasFieldBindingKeys(def) {
  return !!def && typeof def === 'object' && FIELD_BINDING_KEYS.some(k => k in def);
}
function stripFieldBindingKeys(def) {
  if (!hasFieldBindingKeys(def)) return def;
  const out = { ...def };
  for (const k of FIELD_BINDING_KEYS) delete out[k];
  return out;
}
// Overlays a device's own local field bindings (see LOCAL_FIELD_BINDINGS_KEY
// above) onto the portable fieldDefs -- the one merge point every
// evaluation/render call site reads through instead of a raw fieldDefs.
// Any binding keys still on the portable side are stripped first
// (deriveFieldDefs already drops them; this is the backstop for defs
// that reached state some other way), so the ONLY binding that can ever
// be evaluated is a local one. A field deleted since its binding was
// recorded is simply skipped, not resurrected. Returns the input itself
// when there is nothing to strip or overlay.
function effectiveFieldDefs(fieldDefs, localFieldBindings) {
  const bindings = localFieldBindings || {};
  let out = fieldDefs;
  for (const colId in fieldDefs) {
    if (!hasFieldBindingKeys(fieldDefs[colId])) continue;
    if (out === fieldDefs) out = { ...fieldDefs };
    out[colId] = stripFieldBindingKeys(fieldDefs[colId]);
  }
  for (const colId in bindings) {
    if (!out[colId]) continue;
    if (out === fieldDefs) out = { ...fieldDefs };
    out[colId] = { ...out[colId], ...bindings[colId] };
  }
  return out;
}
// Migration safety net, mirroring backfillIssueHistoryFromValues: any
// field currently in fieldDefs with zero project-history entries (older
// data, or anything that arrived via import/paste/merge before schema
// changes became logged) gets one synthesized entry carrying its whole
// current definition as value -- same "log the whole new definition, not
// a delta" shape every real edit uses.
// A plain, synchronous, non-cryptographic string hash (classic
// djb2-ish polynomial) -- just enough entropy that two independently
// backfilled Notes entries with DIFFERENT text never collide on id (see
// below); nothing here needs to resist tampering, only accidental
// collision between two legacy devices' own differing Notes strings.
function simpleStringHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (Math.imul(31, h) + str.charCodeAt(i)) | 0; }
  return (h >>> 0).toString(36);
}
// A project whose name lived only in a device's project list (before
// names moved into history, tracker 848e1fcc) gets it as a backfilled
// name entry -- same shape as the field backfill below: generated, not
// authored (so not in the activity feed), unsigned, sorted before the
// oldest entry so any real rename anywhere wins, and with a
// content-derived id so two devices' different names don't collapse
// into one on merge.
function backfilledProjectNameEntry(name, projectHistory) {
  const oldestSortKey = (projectHistory && projectHistory.length) ? Math.min.apply(null, projectHistory.map(function (h) { return h.sortKey || 0; })) : 0;
  return {
    id: 'backfill-field-' + PROJECT_NAME_FIELD_ID + '-' + simpleStringHash(name),
    actor: 'system', email: '',
    text: 'Named "' + name + '" (backfilled from existing data)',
    field: PROJECT_NAME_FIELD_ID, value: name,
    origin: 'legacy-backfill', sortKey: oldestSortKey - 1,
    sig: null, pubKey: null
  };
}
function backfillProjectHistory(fieldDefs, projectHistory, projectNotes) {
  const fieldsWithHistory = new Set();
  for (const h of (projectHistory || [])) { if (h.field) fieldsWithHistory.add(h.field); }
  const oldestSortKey = (projectHistory && projectHistory.length) ? Math.min.apply(null, projectHistory.map(function (h) { return h.sortKey || 0; })) : 0;
  const backfillEntries = [];
  if (projectNotes && !fieldsWithHistory.has(PROJECT_NOTES_FIELD_ID)) {
    backfillEntries.push({
      // Content-derived, not a bare fixed string like the per-field
      // backfill ids below -- two devices that each typed DIFFERENT
      // Notes text before ever seeing this feature must get DIFFERENT
      // ids, or unionByKey (keyed on entryKey, which prefers a real id
      // over its own content-sensitive fallback) would silently treat
      // them as "the same entry" and drop one side's content outright
      // on the very first merge between them.
      id: 'backfill-field-' + PROJECT_NOTES_FIELD_ID + '-' + simpleStringHash(projectNotes),
      actor: 'system', email: '',
      text: 'Notes (backfilled from existing data)',
      field: PROJECT_NOTES_FIELD_ID, value: projectNotes,
      origin: 'legacy-backfill', sortKey: oldestSortKey - 1,
      sig: null, pubKey: null
    });
  }
  for (const colId in fieldDefs) {
    if (fieldsWithHistory.has(colId)) continue;
    backfillEntries.push({
      id: 'backfill-field-' + colId,
      actor: 'system', email: '',
      text: (fieldDefs[colId].label || colId) + ' (backfilled from existing data)',
      field: colId, value: fieldDefs[colId],
      origin: 'legacy-backfill', sortKey: oldestSortKey - 1,
      sig: null, pubKey: null
    });
  }
  if (!backfillEntries.length) return projectHistory || [];
  return [...(projectHistory || []), ...backfillEntries];
}
// Every project gets a commentStream field named 'comments' -- old data
// (from before commentStream fields existed) never had one, so synthesize
// it here. backfillProjectHistory (below) then generates the matching
// projectHistory entry automatically, the same way it already does for
// any other fieldDefs key with no history yet -- no bespoke history-entry
// code needed just for this.
function ensureCommentsFieldDef(fieldDefs) {
  if (Object.values(fieldDefs).some(d => d.type === 'commentStream')) return fieldDefs;
  return { ...fieldDefs, comments: { label: 'Comments', type: 'commentStream' } };
}
// Same pattern as ensureCommentsFieldDef: a project without these two
// reserved ids yet gets them added in-memory here, then
// backfillProjectHistory below turns that into a real backfilled
// project-history entry so it round-trips just like Comments does --
// including "deleting" one just brings it back on the next hydrate,
// which is fine, since neither field is meant to be removable.
function ensureTimestampFieldDefs(fieldDefs) {
  const withCreated = fieldDefs.created ? fieldDefs : { ...fieldDefs, created: { label: 'Created', type: 'timestamp' } };
  return withCreated.updated ? withCreated : { ...withCreated, updated: { label: 'Updated', type: 'timestamp' } };
}
// Shared load-time preparation for a project's schema coming from anywhere
// other than this session's own live edits -- mirrors hydrateIssue.
function hydrateProject(fieldDefs, projectHistory, projectNotes) {
  const ensuredFieldDefs = ensureTimestampFieldDefs(ensureCommentsFieldDef(fieldDefs));
  const backfilled = backfillProjectHistory(ensuredFieldDefs, projectHistory, projectNotes);
  // null (not '') when no field:'name'/field:'__project_notes__' entry
  // exists yet -- an older project that predates this, or one that's
  // never been renamed/noted -- so a caller can tell "no derived value
  // yet" apart from "derived value is empty" and fall back to its own
  // locally-cached value instead.
  return { fieldDefs: deriveFieldDefs(backfilled), projectHistory: backfilled, projectName: deriveProjectName(backfilled), projectNotes: deriveProjectNotes(backfilled), projectCode: deriveProjectCode(backfilled) };
}


function base64FromBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function bytesFromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function base64FromText(text) { return base64FromBytes(new TextEncoder().encode(text)); }
// Format v2 (tracker issue #227, 3212e2ff): per-entry signatures use
// base64url (JOSE/JWS convention -- URL-safe, unpadded), not the plain
// base64 the rest of this file uses for secrets/export blobs. Thin
// wrappers over the existing base64 helpers, not a second codec.
function base64UrlFromBytes(bytes) { return base64FromBytes(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function bytesFromBase64Url(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  return bytesFromBase64(padded + pad);
}
function textFromBase64(b64) { return new TextDecoder().decode(bytesFromBase64(b64.replace(/\n/g, ''))); }
// A signed entry's `email` is really the author's *principal*: the
// canonical, stable, human-readable identifier they act under. For a
// locally-configured identity that's an email address; for a
// Matrix-originated identity (see the room connection) it's a Matrix
// user id, mirrored into the same `email` slot since the signed payload's
// field set is fixed and an unsigned attribution field would be
// forgeable. The two are unambiguously distinguishable: an MXID is always
// `@localpart:server`, and a real email never starts with `@` -- that
// `@`-prefix rule is the one and only discriminator; nothing else should
// invent a second way to tell them apart.
//
// One principal legitimately having multiple *signing keys* is the
// normal, expected steady state for a Matrix identity (the same person
// reconnecting from a different device mints a new local keypair every
// time -- there is no portable-key mechanism for ANY wigwag identity
// today). If per-entry key-trust (TOFU) is ever wired up against render
// time, "known principal, new key" must be treated as a neutral fact to
// record, not a warning to raise -- otherwise every multi-device Matrix
// user would trip it constantly.
const MATRIX_USER_ID_RE = /^@[^\s:]+:[^\s:]+$/;
function principalKind(principal) { return MATRIX_USER_ID_RE.test(String(principal || '')) ? 'matrix' : 'email'; }
function identityPrincipal(identity) { return (identity && (identity.email || identity.matrixUserId)) || ''; }
const SIGN_ALG = { name: 'ECDSA', namedCurve: 'P-256' };
// Format v2 (tracker issue #227, 3212e2ff): a signed entry is now just
// {id, actor, value, sortKey} (a field-value entry) or {id, actor, text,
// sortKey} (a comment/narrative entry) -- no `field` (it's the map key
// now, in `fields.<id>.history`, not a value on the entry itself), no
// `time` (fully redundant with `sortKey`), no `origin` (every real
// value remaining -- `authored` -- carried no information once nothing
// else needed distinguishing; see docs/FORMAT_V2.md for the merge-
// arbitration question this raised and how it was resolved), no
// separate `email` (the real app has never once set `actor`/`email` to
// different values). Fixed key order (source-literal object, not a
// generic canonicalizer) is enough here since this only ever needs to
// round-trip through this same app, not interoperate with an external
// signer -- explicitly not designed to be bulletproof, a lightweight
// "this really came from me" marker for collaborators who already trust
// each other, not a security boundary.
function signableEntryPayload(issueId, entry) {
  return JSON.stringify({ issueId, id: entry.id, value: entry.value === undefined ? null : entry.value, sortKey: entry.sortKey, actor: entry.actor });
}
// Unlike issue-level entries, project-level history was NOT in scope for
// the format-v2 fields-map redesign (docs/FORMAT_V2.md scopes the
// redesign to per-issue history only) -- deriveFieldDefs/
// deriveProjectName/deriveProjectNotes (and the merge-preview/revert
// family below) all still group a flat projectHistory array by reading
// entry.field directly, and a project-history `text` (e.g. "Renamed
// project from X to Y", "'Field': reordered options") genuinely isn't
// reconstructable from field+value alone the way an issue entry's text
// always was -- so this keeps every v1 field (field/value/text/time/
// actor/email/origin), unlike its issue-level counterpart above. The
// ONLY change here is the signature wrapper (see commitSignedEntry) --
// kept as its own function, not reusing signableEntryPayload, exactly
// because the payload shape still genuinely differs.
function signableProjectEntryPayload(projectId, entry) {
  return JSON.stringify({
    projectId, id: entry.id, field: entry.field || null,
    value: entry.value === undefined ? null : entry.value,
    text: entry.text, time: entry.time, sortKey: entry.sortKey,
    actor: entry.actor, email: entry.email || ''
  });
}
function signableCommentEntryPayload(issueId, entry) {
  return JSON.stringify({ issueId, id: entry.id, text: entry.text, sortKey: entry.sortKey, actor: entry.actor });
}
function signableProjectCommentEntryPayload(projectId, entry) {
  return JSON.stringify({ projectId, id: entry.id, text: entry.text, sortKey: entry.sortKey, actor: entry.actor });
}
// The redacted (content-free) counterpart -- exactly the subset
// squashHistory's tombstone keeps, no more, no less: the two must
// always agree, or a legitimately-redacted entry would fail to verify.
// A genuine simplification over v1's four separate redacted functions:
// with `field`/`origin`/`time` gone, stripping content (`value` or
// `text`) from either entry kind leaves the exact same shape -- one
// function now serves both a redacted field entry and a redacted
// comment, per scope (issue vs. project).
function redactedEntryPayload(issueId, entry) {
  return JSON.stringify({ issueId, id: entry.id, sortKey: entry.sortKey, actor: entry.actor });
}
function redactedProjectEntryPayload(projectId, entry) {
  return JSON.stringify({
    projectId, id: entry.id, field: entry.field || null,
    time: entry.time, sortKey: entry.sortKey,
    actor: entry.actor, email: entry.email || '', origin: entry.origin || 'authored'
  });
}

// A bound field's rule is authored as an ordered list of conditions and
// COMPILED to the same single expression string the engine has always
// evaluated (def.rule) -- that string stays the one source of truth for
// eval, export and history, so nothing downstream needs to know rows
// exist. def.ruleRows/def.ruleFallback are the authored form kept
// alongside it; hand-editing the expression clears ruleRows, which is what
// puts the field into advanced mode (no parser, no round-trip guessing).
const RULE_NO_OPERAND_OPS = ['isEmpty', 'isNotEmpty', 'isTrue', 'isFalse'];
// String-coerces and lowercases for a safe, case-insensitive comparison
// -- null/undefined -> ''. Available inside every compiled rule/condition
// as S (see evalRule), so compiled conditions read as S(x) === "value"
// instead of spelling this out inline every time.
function S(v) { return String(v == null ? '' : v).toLowerCase(); }
function ruleCondition(criterion) {
  const s = criterion.subject || 'source.text';
  const raw = criterion.operand == null ? '' : String(criterion.operand);
  const q = JSON.stringify(raw);
  const lc = JSON.stringify(raw.toLowerCase());
  switch (criterion.op) {
    case 'includes': return s + '?.some(x => S(x) === ' + lc + ')';
    case 'notIncludes': return '!' + s + '?.some(x => S(x) === ' + lc + ')';
    case 'is': return 'S(' + s + ') === ' + lc;
    case 'isNot': return 'S(' + s + ') !== ' + lc;
    case 'contains': return 'S(' + s + ').includes(' + lc + ')';
    case 'notContains': return '!S(' + s + ').includes(' + lc + ')';
    case 'startsWith': return 'S(' + s + ').startsWith(' + lc + ')';
    case 'matches': return 'new RegExp(' + q + ', "i").test(S(' + s + '))';
    case 'isEmpty': return '!(' + s + ' ?? "").length';
    case 'isNotEmpty': return '!!(' + s + ' ?? "").length';
    case 'isTrue': return s + ' === true';
    case 'isFalse': return s + ' !== true';
    default: return 'false';
  }
}
// Normalizes a row to its criteria array -- transparently upgrades the
// legacy flat {subject,op,operand} shape (a row IS its own single
// criterion, pre-AND-support) so old persisted rules keep working
// without a migration pass.
function ruleRowCriteria(row) {
  if (Array.isArray(row.criteria)) return row.criteria;
  return [{ subject: row.subject, op: row.op, operand: row.operand }];
}
// A row's full condition: every criterion ANDed together. Each criterion
// is parenthesized so future operator additions can't accidentally change
// how adjacent criteria associate.
function ruleRowCondition(row) {
  return ruleRowCriteria(row).map(c => '(' + ruleCondition(c) + ')').join(' && ');
}
// A leading "=" in a THEN value means "the rest is an expression, not a
// literal" -- the one escape hatch that keeps string manipulation
// (=source.github?.description.slice(0,80)) available without leaving the
// row editor.
// A select/multiselect THEN value is stored as the option's internal id
// (needed so the THEN <select>/chips can show the right current
// selection) -- resolved to that option's LABEL here so the compiled/
// displayed expression reads as a real value ("Bug") instead of a
// storage id ("opt_1786483538357"). applyComputedToField already matches
// a computed value against either an option's id or its label, so this
// only changes what the expression looks like, never what it evaluates
// to.
function optionLabelForThen(id, def) {
  if (!def || (def.type !== 'select' && def.type !== 'multiselect')) return id;
  const opt = (def.options || []).find(o => o.id === id);
  return opt ? opt.label : id;
}
function ruleThenLiteral(v, def) {
  if (Array.isArray(v)) return JSON.stringify(v.map(id => optionLabelForThen(id, def)));
  if (v == null) return 'null';
  const s = String(v);
  if (s.charAt(0) === '=') return '(' + s.slice(1) + ')';
  return JSON.stringify(optionLabelForThen(s, def));
}
function compileRuleRows(rows, fallback, def) {
  const parts = (rows || [])
    .filter(r => r && ruleRowCriteria(r).length && ruleRowCriteria(r).every(c => c && c.subject && c.op))
    .map(r => ruleRowCondition(r) + '\n  ? ' + ruleThenLiteral(r.then, def));
  const fb = ruleThenLiteral(fallback === undefined ? null : fallback, def);
  if (!parts.length) return fb;
  return parts.join('\n  : ') + '\n  : ' + fb;
}


// --- Phase 2 of the wigwag-core extraction (see the plan doc) ---------
// Rule/bound-value resolution and sort-order computation -- these were
// instance methods touching `this.state` in at most one line each
// (applyLinkedRules read this.state.fieldDefs directly; the rest called
// only sibling pure methods). Moved verbatim except for that one
// signature change (applyLinkedRules now takes fieldDefs explicitly).
// connectedSources, if given, is this device's own current connector
// list -- needed to know WHICH subject name (source.github/source.jira/
// source.salesforce, or a custom connector's own source.<key>) a ref's
// fetchedVia resolves to. A ref that normalizes without a fetchedVia at
// all (a legacy wigwag ref, or -- theoretically -- an unrecognized
// future shape) simply can't populate any of these; omitting
// connectedSources entirely (undefined) is equivalent to "nothing
// configured," matching this function's own existing isLinked-only
// fallback for every caller that genuinely has no connector list handy.
function buildSource(issue, linkedSourceId, connectedSources) {
  if (!linkedSourceId) return { text: '', isLinked: false };
  const ref = issue.fieldRefs && issue.fieldRefs[linkedSourceId];
  // Format v2: a persisted fieldRef is always trimmed by construction
  // (see sourceRefHasFullData) -- the picker only ever sees whatever thin
  // data the ref itself carries. resolveRefSystem is consulted ONLY to
  // decide which connector this ref's href belongs to, and so which
  // source.<key> it lands under.
  const source = { text: issue.values[linkedSourceId] || '', isLinked: !!ref };
  const resolved = ref && ref.system !== 'wigwag' ? resolveRefSystem(ref.href, { connectedSources }) : null;
  if (!resolved) return source;
  // Tracker e53f2db4: one connector, one slot -- source.<its key> (plus
  // any old keys it carries as aliases), never also a fixed per-kind
  // slot. A rule reading another connector's slot just gets undefined,
  // the same optional-chaining discipline (source.jira?.status) rules
  // already use.
  const src = resolved.connector;
  const kind = src ? (src.kind || null) : resolved.kind;
  const picked = pickSourceFields(kind, ref);
  for (const k of connectorSlotKeys(src, resolved.kind)) source[k] = picked;
  return source;
}
// --- The rule expression language ---------------------------------------
// Field rules (a bound field's advanced-mode expression, an "=expr" THEN
// value, and the text compileRuleRows produces from row conditions) are
// parsed and interpreted here -- never compiled to JavaScript. It reads
// like a JavaScript expression, but only this subset exists:
//   literals    numbers, "strings" / 'strings', true false null undefined,
//               [lists]
//   names       source, values, and a lambda's own parameters
//   access      a.b  a?.b  a[i]  a?.[i] -- own properties only (plus
//               .length on text and lists); __proto__, constructor and
//               prototype never resolve
//   operators   ! - + * / %  === !== == != < <= > >=  && || ??  a ? b : c
//   functions   S(x) (lowercased text), String(x), Number(x), Boolean(x),
//               Object.keys(x), Object.values(x) (own properties only),
//               matches(text, pattern) (case-insensitive regex test), and
//               new RegExp(pattern, flags) whose only method is .test()
//   methods     a fixed list per type (RULE_METHODS below); list methods
//               that take a function take a lambda: x => ...  (x, i) => ...
// Anything else is a syntax error at parse time, or a runtime error, and
// nothing the rule says can reach the page, its storage or the network.
class RuleError extends Error {}
const RULE_BLOCKED_PROPS = new Set(['__proto__', 'constructor', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']);
const RULE_FUNCTIONS = {
  S: v => S(v),
  String: v => String(v),
  Number: v => Number(v),
  Boolean: v => Boolean(v),
  matches: (text, pattern) => new RegExp(String(pattern), 'i').test(String(text == null ? '' : text)),
  'Object.keys': o => (o && typeof o === 'object' && !(o instanceof RegExp)) ? Object.keys(o).filter(k => !RULE_BLOCKED_PROPS.has(k)) : [],
  'Object.values': o => (o && typeof o === 'object' && !(o instanceof RegExp)) ? Object.keys(o).filter(k => !RULE_BLOCKED_PROPS.has(k)).map(k => o[k]) : []
};
// Methods by receiver type. A callback method's arguments are evaluated
// as lambdas, not values.
const RULE_METHODS = {
  string: new Set(['toLowerCase', 'toUpperCase', 'trim', 'trimStart', 'trimEnd', 'includes', 'startsWith', 'endsWith',
    'indexOf', 'lastIndexOf', 'slice', 'substring', 'split', 'replace', 'replaceAll', 'padStart', 'padEnd', 'charAt', 'at', 'concat', 'toString']),
  array: new Set(['includes', 'indexOf', 'some', 'every', 'map', 'filter', 'find', 'findIndex', 'join', 'slice', 'concat', 'at', 'flat']),
  number: new Set(['toFixed', 'toString']),
  boolean: new Set(['toString']),
  regexp: new Set(['test'])
};
const RULE_CALLBACK_METHODS = new Set(['some', 'every', 'map', 'filter', 'find', 'findIndex']);
const RULE_MAX_DEPTH = 200;

function tokenizeRule(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  const PUNCT = ['===', '!==', '?.[', '?.(', '...', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.',
    '(', ')', '[', ']', ',', '.', '?', ':', '!', '+', '-', '*', '/', '%', '<', '>'];
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      toks.push({ t: 'num', v: Number(m[0]), at: i }); i += m[0].length; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, out = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') {
          const e = src[j + 1];
          if (e === 'u') { const hex = src.slice(j + 2, j + 6); if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new RuleError('Bad \\u escape at ' + j); out += String.fromCharCode(parseInt(hex, 16)); j += 6; continue; }
          out += ({ n: '\n', t: '\t', r: '\r', '0': '\0' })[e] !== undefined ? ({ n: '\n', t: '\t', r: '\r', '0': '\0' })[e] : e;
          j += 2; continue;
        }
        out += src[j++];
      }
      if (j >= n) throw new RuleError('Unterminated string starting at ' + i);
      toks.push({ t: 'str', v: out, at: i }); i = j + 1; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(src.slice(i));
      toks.push({ t: 'id', v: m[0], at: i }); i += m[0].length; continue;
    }
    const p = PUNCT.find(s => src.startsWith(s, i));
    if (!p) throw new RuleError('Unexpected "' + c + '" at ' + i);
    // "?." followed by a digit is a ternary and a number (a?.5:1), not chaining.
    if (p === '?.' && /[0-9]/.test(src[i + 2] || '')) { toks.push({ t: 'p', v: '?', at: i }); i += 1; continue; }
    toks.push({ t: 'p', v: p, at: i }); i += p.length;
  }
  toks.push({ t: 'eof', at: n });
  return toks;
}

function parseRuleExpression(src) {
  const toks = tokenizeRule(String(src == null ? '' : src));
  let pos = 0, depth = 0;
  const peek = (o = 0) => toks[pos + o];
  const is = (v) => peek().t === 'p' && peek().v === v;
  const isId = (v) => peek().t === 'id' && peek().v === v;
  const fail = (msg) => { throw new RuleError(msg + ' at ' + peek().at); };
  const expect = (v) => { if (!is(v)) fail('Expected "' + v + '"'); pos++; };
  const enter = () => { if (++depth > RULE_MAX_DEPTH) fail('Expression too deeply nested'); };
  const leave = () => { depth--; };

  function expression() { enter(); const e = conditional(); leave(); return e; }
  function conditional() {
    // A lambda: x => ...  or  (x, i) => ...
    if (peek().t === 'id' && peek(1).t === 'p' && peek(1).v === '=>') {
      const name = peek().v; pos += 2; return { k: 'lambda', params: [name], body: expression() };
    }
    if (is('(')) {
      let j = pos + 1; const params = [];
      while (toks[j].t === 'id' && toks[j + 1].t === 'p' && (toks[j + 1].v === ',' || toks[j + 1].v === ')')) {
        params.push(toks[j].v); j += 2; if (toks[j - 1].v === ')') break;
      }
      if (toks[j - 1] && toks[j - 1].v === ')' && toks[j].t === 'p' && toks[j].v === '=>') { pos = j + 1; return { k: 'lambda', params, body: expression() }; }
      if (toks[pos + 1].t === 'p' && toks[pos + 1].v === ')' && toks[pos + 2].t === 'p' && toks[pos + 2].v === '=>') { pos += 3; return { k: 'lambda', params: [], body: expression() }; }
    }
    const test = binary(0);
    if (is('?')) { pos++; const a = expression(); expect(':'); const b = expression(); return { k: 'cond', test, a, b }; }
    return test;
  }
  const LEVELS = [['??'], ['||'], ['&&'], ['===', '!==', '==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
  function binary(level) {
    if (level >= LEVELS.length) return unary();
    let left = binary(level + 1);
    while (peek().t === 'p' && LEVELS[level].includes(peek().v)) {
      const op = toks[pos++].v; const right = binary(level + 1);
      left = { k: 'bin', op, left, right };
    }
    return left;
  }
  function unary() {
    if (is('!') || is('-') || is('+')) { const op = toks[pos++].v; enter(); const arg = unary(); leave(); return { k: 'un', op, arg }; }
    return postfix();
  }
  function args() {
    expect('('); const list = [];
    if (!is(')')) { do { if (is('...')) fail('Spread is not supported'); list.push(expression()); } while (is(',') && ++pos); }
    expect(')'); return list;
  }
  function postfix() {
    let node = primary();
    // Optional chaining short-circuits the rest of the chain, as in JS.
    for (;;) {
      if (is('.') || is('?.')) {
        const optional = toks[pos++].v === '?.';
        if (peek().t !== 'id') fail('Expected a property name');
        const name = toks[pos++].v;
        if (is('(')) node = { k: 'call', obj: node, name, args: args(), optional };
        else node = { k: 'get', obj: node, prop: { k: 'lit', v: name }, optional };
      } else if (is('[') || is('?.[')) {
        const optional = toks[pos++].v === '?.[';
        const prop = expression(); expect(']');
        node = { k: 'get', obj: node, prop, optional };
      } else if (is('(') || is('?.(')) {
        fail('Only the built-in functions and methods can be called');
      } else break;
    }
    return node;
  }
  function primary() {
    const tok = peek();
    if (tok.t === 'num' || tok.t === 'str') { pos++; return { k: 'lit', v: tok.v }; }
    if (tok.t === 'id') {
      if (tok.v === 'true' || tok.v === 'false') { pos++; return { k: 'lit', v: tok.v === 'true' }; }
      if (tok.v === 'null') { pos++; return { k: 'lit', v: null }; }
      if (tok.v === 'undefined') { pos++; return { k: 'lit', v: undefined }; }
      if (tok.v === 'new') {
        pos++;
        if (!isId('RegExp')) fail('Only "new RegExp(...)" is supported');
        pos++; return { k: 'regexp', args: args() };
      }
      if (tok.v === 'Object' && peek(1).t === 'p' && peek(1).v === '.' && peek(2).t === 'id' && peek(3).t === 'p' && peek(3).v === '(') {
        const name = 'Object.' + peek(2).v;
        if (!Object.prototype.hasOwnProperty.call(RULE_FUNCTIONS, name)) fail('Only Object.keys and Object.values are supported');
        pos += 3; return { k: 'fn', name, args: args() };
      }
      if (Object.prototype.hasOwnProperty.call(RULE_FUNCTIONS, tok.v) && peek(1).t === 'p' && peek(1).v === '(') {
        pos++; return { k: 'fn', name: tok.v, args: args() };
      }
      pos++; return { k: 'name', name: tok.v, at: tok.at };
    }
    if (is('(')) { pos++; const e = expression(); expect(')'); return e; }
    if (is('[')) {
      pos++; const items = [];
      if (!is(']')) { do { items.push(expression()); } while (is(',') && ++pos && !is(']')); }
      expect(']'); return { k: 'list', items };
    }
    fail(tok.t === 'eof' ? 'Unexpected end of expression' : 'Unexpected "' + (tok.v != null ? tok.v : tok.t) + '"');
  }
  if (peek().t === 'eof') fail('Empty expression');
  const ast = expression();
  if (peek().t !== 'eof') fail('Unexpected "' + peek().v + '"');
  return ast;
}

function ruleTypeOf(v) {
  if (typeof v === 'string') return 'string';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (v instanceof RegExp) return 'regexp';
  return null;
}
function ruleGetProp(obj, key) {
  if (typeof key !== 'string' && typeof key !== 'number') key = String(key);
  if (RULE_BLOCKED_PROPS.has(String(key))) return undefined;
  if (key === 'length' && (typeof obj === 'string' || Array.isArray(obj))) return obj.length;
  if (typeof obj === 'string') return /^\d+$/.test(String(key)) ? obj[key] : undefined;
  if (typeof obj !== 'object' || obj instanceof RegExp) return undefined;
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}
const RULE_SHORT = {}; // optional-chain short-circuit marker
function evaluateRuleExpression(ast, env) {
  function ev(node, scope) {
    switch (node.k) {
      case 'lit': return node.v;
      case 'list': return node.items.map(i => ev(i, scope));
      case 'name':
        if (scope && Object.prototype.hasOwnProperty.call(scope, node.name)) return scope[node.name];
        if (node.name === 'source') return env.source;
        if (node.name === 'values') return env.values;
        throw new RuleError(node.name + ' is not defined');
      case 'fn': return RULE_FUNCTIONS[node.name](...node.args.map(a => ev(a, scope)));
      case 'regexp': {
        const [p, f] = node.args.map(a => ev(a, scope));
        return new RegExp(String(p), f == null ? '' : String(f).replace(/[^gimsuy]/g, ''));
      }
      case 'lambda': throw new RuleError('A function can only be passed to a list method');
      case 'un': {
        const v = ev(node.arg, scope);
        return node.op === '!' ? !v : node.op === '-' ? -v : +v;
      }
      case 'bin': {
        if (node.op === '&&') { const l = ev(node.left, scope); return l ? ev(node.right, scope) : l; }
        if (node.op === '||') { const l = ev(node.left, scope); return l ? l : ev(node.right, scope); }
        if (node.op === '??') { const l = ev(node.left, scope); return l != null ? l : ev(node.right, scope); }
        const l = ev(node.left, scope), r = ev(node.right, scope);
        switch (node.op) {
          case '===': return l === r; case '!==': return l !== r;
          case '==': return l == r; case '!=': return l != r; // eslint-disable-line eqeqeq
          case '<': return l < r; case '<=': return l <= r; case '>': return l > r; case '>=': return l >= r;
          case '+': return (typeof l === 'object' && l !== null) || (typeof r === 'object' && r !== null) ? String(l) + String(r) : l + r;
          case '-': return l - r; case '*': return l * r; case '/': return l / r; case '%': return l % r;
        }
        throw new RuleError('Unknown operator ' + node.op);
      }
      case 'cond': return ev(node.test, scope) ? ev(node.a, scope) : ev(node.b, scope);
      case 'get': case 'call': {
        const r = chain(node, scope);
        return r === RULE_SHORT ? undefined : r;
      }
    }
    throw new RuleError('Unknown expression');
  }
  // Evaluates a member/call chain, returning RULE_SHORT once an optional
  // link meets null/undefined so the whole rest of the chain is skipped.
  function chain(node, scope) {
    if (node.k !== 'get' && node.k !== 'call') return ev(node, scope);
    const obj = chain(node.obj, scope);
    if (obj === RULE_SHORT) return RULE_SHORT;
    if (obj == null) {
      if (node.optional) return RULE_SHORT;
      const what = node.k === 'call' ? node.name : (node.prop.k === 'lit' ? node.prop.v : '?');
      throw new RuleError('Cannot read properties of ' + obj + " (reading '" + what + "')");
    }
    if (node.k === 'get') return ruleGetProp(obj, ev(node.prop, scope));
    const type = ruleTypeOf(obj);
    if (!type || !RULE_METHODS[type].has(node.name)) throw new RuleError((type ? type + '.' : '') + node.name + ' is not a function');
    if (RULE_CALLBACK_METHODS.has(node.name)) {
      const fnNode = node.args[0];
      if (!fnNode || fnNode.k !== 'lambda') throw new RuleError(node.name + ' needs a function, like x => ...');
      const call = (x, i) => {
        const inner = Object.assign(Object.create(null), scope || {});
        if (fnNode.params[0]) inner[fnNode.params[0]] = x;
        if (fnNode.params[1]) inner[fnNode.params[1]] = i;
        return ev(fnNode.body, inner);
      };
      return obj[node.name]((x, i) => call(x, i));
    }
    const argv = node.args.map(a => {
      if (a.k === 'lambda') throw new RuleError(node.name + ' does not take a function');
      return ev(a, scope);
    });
    if (node.name === 'replace' || node.name === 'replaceAll') argv[1] = argv[1] == null ? '' : String(argv[1]); // never a callback
    if (node.name === 'flat') argv.length = Math.min(argv.length, 1);
    return obj[node.name](...argv);
  }
  return ev(ast, null);
}
const RULE_AST_CACHE = new Map();
function ruleAst(ruleStr) {
  const key = String(ruleStr);
  if (RULE_AST_CACHE.has(key)) return RULE_AST_CACHE.get(key);
  const ast = parseRuleExpression(key);
  if (RULE_AST_CACHE.size > 500) RULE_AST_CACHE.clear();
  RULE_AST_CACHE.set(key, ast);
  return ast;
}
// '' when the rule parses, otherwise why not.
function ruleSyntaxErrorMessage(ruleStr) {
  try { ruleAst(ruleStr); return ''; } catch (e) { return e.message; }
}
// Runs a rule, throwing its real error (for the rule editor's display).
function runRuleOrThrow(ruleStr, source, values) {
  return evaluateRuleExpression(ruleAst(ruleStr), { source, values });
}
function evalRule(ruleStr, source, values) {
  try { return runRuleOrThrow(ruleStr, source, values); } catch (e) { return undefined; }
}
// Format v2 (tracker issue #227, 3212e2ff): a ref coming out of
// deriveIssueFieldRefs is ALREADY in its final, resolved shape by
// construction -- {href[, matchedId]}, or the wigwag shape -- there is
// no more legacy system-tagged variant to unify (v1's github/jira/
// salesforce/connector shapes, told apart by a `.system` tag and a
// stored `fetchedVia`). Kept as a pass-through, not removed outright,
// so every existing caller across this file keeps calling
// normalizeRef(ref) unchanged; it simply no longer has real work to do.
function normalizeRef(ref) {
  return ref || null;
}
// Format v2: every real external ref is trimmed by construction now --
// `value` (and the fieldRef view derived from it) never carries rich
// data (labels/status/etc) for ANY system, so there's no more "is this
// the rich in-memory-only shape fetch/refresh briefly holds, or the
// trimmed persisted one" question to ask -- v1's whole reason this
// function existed (tracker #112, b564316d). Kept only for the two
// genuine non-trimmed cases: no ref at all, and a wigwag ref (never
// given the maximalist treatment to begin with).
function sourceRefHasFullData(ref) {
  if (!ref) return true; // no ref at all -- nothing to trim, buildSource's isLinked gate handles this
  if (ref.system === 'wigwag') return true; // wigwag was never given the maximalist treatment
  return false;
}
// The history entry (if any) that most recently set colId's value --
// used to tell a rule-derived value apart from a manual one when the
// rule itself can no longer be safely re-run (see sourceRefHasFullData).
// { isLinked:false } short-circuits before the rule even runs, for fields
// with no rule/no bound source AND for bound-but-not-yet-linked rows —
// callers use isLinked to decide whether to lock the cell / overwrite its
// materialized value at all.
// only values.* -- never source.* -- so it can always be safely re-run
// from a trimmed/display-only fieldRef, including a second-hop bound
// field's own fieldRef (which, being copied rather than externally
// fetched, NEVER carries the maximalist keys sourceRefHasFullData checks
// for and so would otherwise be permanently stuck on its last-locked
// value, blocking any multi-hop cascade past the first bound field no
// matter how many times the rule settles). Detected structurally rather
// than by rule shape, so a hand-written/advanced-mode rule that happens
// not to mention source gets the same treatment.
// Format v2: every ref is unconditionally trimmed to {href} now (see
// sourceRefHasFullData), so this can no longer tell "mentions source at
// all" apart from "actually needs a rich nested field" the way v1 could
// (v1's maximalist refs sometimes genuinely had labels/status/fields
// embedded, so the plain /\bsource\b/ check and sourceRefHasFullData
// together correctly gated only the cases that needed it). Under v2,
// buildSource can ALWAYS answer a mere existence/kind check (!!source
// .github, source.jira ? ... true-ism) purely from the ref's href shape
// -- no fetch needed -- but genuinely can't answer a nested field
// (source.github.labels, source.jira.status) without one. Narrowed to
// match: only a two-level-plus property access (optional "?." included)
// counts as needing full data; a bare source.<kind> reference doesn't.
// Confirmed regression (found during the format v2 test-suite
// conversion): the old blanket check silently made every GitHub/Jira/
// Salesforce-linked existence check un-evaluable without an explicit
// refresh first, even though nothing about answering it ever required
// one.
function ruleNeedsSourceData(ruleStr) {
  return /\bsource\.\w+\??\.\w+/.test(ruleStr || '');
}
// A rule-derived value of "" / null / [] is a REAL, confident answer (the
// binding was evaluated and genuinely matched nothing) -- not the same
// as never having been evaluated at all. Used to tell those two apart
// when deciding whether a cached derived value still counts as "locked".
function isEmptyBoundValue(v) {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}
// Whether THIS device has a working path to re-evaluate a ref's own
// system at all -- wigwag needs nothing (an internal cross-project link,
// not an external system). jira/salesforce are 2 of the 3 built-ins
// (bridges/*.js ported in-process -- see ensureBuiltinConnectors,
// fetchJiraData/fetchSalesforceData in wigwag.html): real Tauri connector
// runtime (keychain access requires it) AND the matching built-in
// actually configured (a real root URL AND a real credential) -- mirrors
// builtinConfigured()'s own check, duplicated here since this file has
// no access to component state, only the ctx bag threaded through.
// github is NOT gated on Tauri -- unlike Jira/Salesforce (self-hosted/
// enterprise instances with no general CORS allowance), api.github.com
// itself sends CORS headers permitting a direct, anonymous browser fetch
// (rate-limited, not blocked), same as its real pre-retirement behavior;
// a configured credential (optional, higher rate limits/private repos)
// is the only part that needs Tauri, since it lives in the OS keychain
// -- see fetchGithubData's own fetchImpl selection. connector (a real
// custom connector) needs the real Tauri connector runtime AND a
// matching entry in this device's own connectedSources list. A device
// can have a BINDING configured (rule/linkedSourceId -- already
// local-only via LOCAL_FIELD_BINDINGS_KEY, but still able to arrive via
// project import/export even though it's never git-synced) without
// having the matching credential/connector itself -- that gap is exactly
// what this closes.
// Builtin-specific gating, as small lookup tables rather than per-system
// if/else branches -- github needs neither the Tauri connector runtime
// nor a credential (anonymous access works, just rate-limited); jira/
// salesforce need both. Duplicated here (not derived from
// BUILTIN_INTEGRATIONS, which lives in src/wigwag-app.js and is the
// single source of truth for every OTHER per-kind difference) since this
// file has no access to component state -- same precedent this function
// already followed before the fieldRef-unification redesign; a 4th
// builtin would need updating both places, same as today.
// Browser builds (web, widget) reach public GitHub issues and nothing else
// (Tom, 2026-12-22): every other builtin, and every custom connector, is
// desktop-only.
const BUILTIN_TAURI_GATED = { github: false, gitlab: true, jira: true, salesforce: true };
const BUILTIN_CREDENTIAL_REQUIRED = { github: false, gitlab: false, jira: true, salesforce: true };
// `.kind` ('github'/'jira'/'salesforce', undefined for a plain macro
// connector) is the single source of truth for which real integration
// backs a connectedSources entry, replacing id-slicing/exact-id-
// comparison -- see /home/dev/.claude/plans/encapsulated-waddling-
// gizmo.md. Split out of isRefLocallyLive (and exported) so the same
// "is this instance usable right now" question can be asked from
// outside a ref's own reachability check too -- e.g. connectorMatches'
// paste-time gating, which has no ref yet to normalize.
// Format v2 (tracker issue #227, 3212e2ff): moved here from
// src/wigwag-app.js (previously instance methods) -- fully pure shape
// recognition with no component-state dependency, now needed by
// resolveRefSystem below as well as the app's own paste-matching
// (connectorMatches), which keeps calling these same functions, just no
// longer owning them.
function parseGithubUrl(text) {
  const t = (text || '').trim();
  const full = t.match(/^https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:issues|pull)\/(\d+)\/?$/i);
  if (full) return { owner: full[1], repo: full[2], num: full[3] };
  const shorthand = t.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
  if (shorthand) return { owner: shorthand[1], repo: shorthand[2], num: shorthand[3] };
  return null;
}
function parseJiraKey(text) {
  const t = (text || '').trim();
  if (JIRA_KEY_RE.test(t)) return t.toUpperCase();
  // Any path prefix before /browse/KEY: Jira Cloud's newer
  // host/jira/browse/KEY form, and Jira Server/DC context paths
  // (host/jira/browse/KEY, host/tracker/browse/KEY) as well as the
  // classic host/browse/KEY.
  const urlMatch = t.match(/^https?:\/\/[\w.-]+(?::\d+)?(?:\/[\w.~-]+)*\/browse\/([A-Z][A-Z0-9]+-\d+)\/?(?:[?#].*)?$/i);
  return urlMatch ? urlMatch[1].toUpperCase() : null;
}
function parseSalesforceId(text) {
  const t = (text || '').trim();
  let m = t.match(/\/lightning\/r\/(?:[\w]+\/)?([a-zA-Z0-9]{15,18})\/view\/?(?:[?#].*)?$/i);
  if (m) return m[1];
  m = t.match(/^https?:\/\/[\w-]+\.(?:my\.)?salesforce\.com\/([a-zA-Z0-9]{15,18})\/?(?:[?#].*)?$/i);
  return m ? m[1] : null;
}
function hostFromUrl(text) {
  try { return new URL((text || '').trim()).host; } catch (e) { return null; }
}
// Tracker 97a460ae: a GitLab issue / merge request / work item URL --
// https://<host>/<group>[/<subgroup>...]/<project>/-/issues/N (or
// /-/merge_requests/N, /-/work_items/N). The "/-/" separator is GitLab's
// own, which is what makes the shape safe to recognize on any host;
// WHICH hosts actually count (gitlab.com, plus each configured GitLab
// connector's own instance host) is decided by the callers, not here.
// A work item is fetched through the issues API (same iid space), so it
// normalizes to type 'issues'. Returns {host, project, type, num} or null.
// No owner/repo#N shorthand: that shape already belongs to GitHub.
function parseGitlabUrl(text) {
  const t = (text || '').trim();
  const m = t.match(/^https?:\/\/([^\/\s?#]+)\/((?:[\w.-]+\/)+?[\w.-]+)\/-\/(issues|merge_requests|work_items)\/(\d+)\/?(?:[?#].*)?$/i);
  if (!m) return null;
  return { host: m[1].toLowerCase(), project: m[2], type: m[3].toLowerCase() === 'merge_requests' ? 'merge_requests' : 'issues', num: m[4] };
}
// The canonical href a GitLab link is persisted as (and re-parsed from
// on refresh) -- the browse URL, never the API URL.
function gitlabWebUrl(id) {
  return 'https://' + id.host + '/' + id.project + '/-/' + id.type + '/' + id.num;
}
// The short display id GitLab itself uses: group/project#N for an issue,
// group/project!N for a merge request.
function gitlabShortRef(id) {
  return id.project + (id.type === 'merge_requests' ? '!' : '#') + id.num;
}
// Bare "#123" form -- deliberately narrower than parseGithubUrl's
// owner/repo#N shorthand above: a short id alone never carries which
// repo it means, so it only ever resolves against a *specific*
// connector's own confirmed-repos list (set once that connector's
// credential has been verified against the live API), never against
// plain text generally -- see connectorMatches' short-id branch.
function parseGithubShortId(text) {
  const m = (text || '').trim().match(/^#(\d+)$/);
  return m ? m[1] : null;
}
// GitHub sends a `GitHub-Authentication-Token-Expiration` response
// header on any authenticated API call made with a PAT that has an
// expiry set (confirmed via GitHub's own 2021-07-26 changelog post and
// cross-checked against other clients' handling, e.g. Composer's --
// absent for a non-expiring token, present as a locale-ish date/time
// string otherwise). The exact format isn't nailed down by official
// docs (seen described as "Y-m-d H:i:s" plus either a "UTC" suffix or a
// numeric offset) -- deliberately defensive rather than assuming one
// shape: tries a straight Date parse first (covers an ISO-ish or
// RFC-2822-ish value outright), then normalizes the "YYYY-MM-DD
// HH:MM:SS <offset-or-UTC>" shape into something Date can parse for
// certain, and gives up to null (never a wrong date) if neither works.
function parseGithubTokenExpiryHeader(value) {
  if (!value) return null;
  const direct = new Date(value);
  if (!isNaN(direct.getTime())) return direct.toISOString();
  const normalized = value.trim()
    .replace(' ', 'T')
    .replace(/T(\d{2}:\d{2}:\d{2}) UTC$/, 'T$1Z')
    .replace(/T(\d{2}:\d{2}:\d{2}) ([+-]\d{4})$/, 'T$1$2');
  const parsed = new Date(normalized);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
// GitHub paginates /user/repos (100 per page max) via a `Link` response
// header, RFC 5988 style -- e.g. `<https://api.github.com/user/repos?
// page=2>; rel="next", <...>; rel="last"`. Returns the next page's URL,
// or null on the last page (no rel="next" entry at all) or a missing/
// malformed header -- confirmGithubCredentialRepos (src/wigwag-app.js)
// loops on this to collect every repo a token can see, not just the
// first 100 (a real, silent gap before this: an org/token with more
// than 100 repos had everything past the first page quietly dropped
// from confirmedRepos, with no error or indication at all).
function parseGithubNextLink(linkHeader) {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(',')) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="next"/);
    if (m) return m[1];
  }
  return null;
}
// Deep-link into GitHub's own pre-fillable fine-grained PAT creation
// page (https://github.com/settings/personal-access-tokens/new) --
// confirmed via live doc lookup: name/description/expires_in/per-
// permission query params are supported, repository SELECTION is not
// (stays a manual, conscious step on GitHub's own page, by design --
// see the plan's rationale). `expiresInDays` of `null` maps to GitHub's
// own `none` (no expiry); permissions is a plain {permissionName:
// 'read'|'write'|'admin'} map, e.g. {issues:'read'} or {contents:'write'}.
function githubTokenCreationUrl({ name, description, permissions, expiresInDays }) {
  const params = new URLSearchParams();
  if (name) params.set('name', name.slice(0, 40));
  if (description) params.set('description', description.slice(0, 1024));
  params.set('expires_in', expiresInDays == null ? 'none' : String(expiresInDays));
  Object.keys(permissions || {}).forEach(k => params.set(k, permissions[k]));
  return 'https://github.com/settings/personal-access-tokens/new?' + params.toString();
}
// The fine-grained token *list* page -- distinct from the creation URL
// above, confirmed via live doc lookup. Regenerating an existing token
// from here preserves its repo selection and permissions and just
// issues a fresh value + expiry, which is why the reactive
// expired/401 CTA points here rather than back at the creation flow.
const GITHUB_TOKEN_LIST_URL = 'https://github.com/settings/personal-access-tokens';
// Format v2: the live replacement for a stored `fetchedVia` pointer --
// "which system/connector does this href belong to, RIGHT NOW, on this
// device" -- resolved purely from the href itself plus this device's
// own currently-configured connectedSources, never trusted from
// anything persisted. The three built-ins resolve by shape (the exact
// same recognizers paste-matching already uses, since a built-in's
// stored href is always built from the fetch's own canonical shape);
// a custom connector resolves by host-matching against its own
// `rootUrl` (its `patterns` are tuned for recognizing pasted INPUT,
// often a short key, with no obligation to also match the macro's own
// canonical OUTPUT url -- see docs/FORMAT_V2.md's own writeup of why
// this -- not re-running `patterns` -- is the right host-era design).
// `connector` is null when the href is recognizably github/jira/
// salesforce-shaped but no local row of that kind exists (still a real
// KIND, for branding, just not a configured instance) -- github is the
// one kind that's still real without one (see connectedSourcesForDispatch,
// src/wigwag-app.js, which is expected to have already appended its own
// always-reachable stand-in to ctx.connectedSources before this runs).
// Known, deliberately-deferred gap: a SINGLE connector entry with more
// than one real root URL can't be told apart by one host -- out of
// scope until that's a real need (today's model is one `rootUrl` per
// connector entry). That's distinct from -- and does NOT excuse -- the
// ordinary multi-INSTANCE case (two separate Jira connector rows, each
// with its own single rootUrl, the shipped connector-management
// feature): pickByKind below host-matches among same-kind candidates
// first, falling back to the first one only when no row's rootUrl
// matches (or none is configured, e.g. GitHub's zero-config tolerance)
// -- confirmed live via connected-sources-settings.spec.js's own
// "deleting one of 2 Jira instances leaves the other fully functional"
// coverage, which a bare same-kind find() always resolved to whichever
// instance happened to be first, regardless of which one a given href
// actually belonged to.
//
// GitHub needs a second disambiguator on top of that: unlike Jira/
// Salesforce, a GitHub connector's `rootUrl` is its API base (e.g.
// https://api.github.com), not the browse host a stored href actually
// uses (github.com) -- those never match, so the host-match branch
// above is silently dead for GitHub specifically, even for two plain
// github.com instances telling apart two differently-scoped PATs by
// which repos they were each confirmed against (see
// confirmGithubCredentialRepos/`confirmedRepos`, src/wigwag-app.js) --
// so a github href is first matched against each candidate's own
// confirmedRepos (the repo it actually points at), falling back to the
// same host-match (still useful for GitHub Enterprise Server, which
// does have a distinct per-instance API host) and then first-candidate
// exactly as before when neither disambiguates (e.g. a credential never
// confirmed yet).
function resolveRefSystem(href, ctx) {
  if (!href) return null;
  const connectedSources = (ctx && ctx.connectedSources) || [];
  const host = hostFromUrl(href);
  const pickByKind = (kind, repoKey) => {
    const candidates = connectedSources.filter(c => c.kind === kind);
    if (!candidates.length) return null;
    if (repoKey) {
      const repoMatch = candidates.find(c => Array.isArray(c.confirmedRepos) && c.confirmedRepos.some(r => (r || '').toLowerCase() === repoKey));
      if (repoMatch) return repoMatch;
    }
    const hostMatch = host && candidates.find(c => c.rootUrl && hostFromUrl(c.rootUrl) === host);
    return hostMatch || candidates[0];
  };
  const gh = parseGithubUrl(href);
  if (gh) return { kind: 'github', connector: pickByKind('github', (gh.owner + '/' + gh.repo).toLowerCase()) };
  // GitLab: gitlab.com always reads as GitLab (for branding, even with
  // no connector added); any other host only when a GitLab connector's
  // own instance URL is on that host -- and the connector is always the
  // host-matched one, never "first GitLab row" (a self-hosted link must
  // never be fetched from a different instance).
  const gl = parseGitlabUrl(href);
  if (gl) {
    const glConn = connectedSources.find(c => c.kind === 'gitlab' && c.rootUrl && hostFromUrl(c.rootUrl) === gl.host) || null;
    if (glConn || gl.host === 'gitlab.com') return { kind: 'gitlab', connector: glConn };
  }
  if (parseJiraKey(href)) return { kind: 'jira', connector: pickByKind('jira') };
  if (parseSalesforceId(href)) return { kind: 'salesforce', connector: pickByKind('salesforce') };
  if (host) {
    const c = connectedSources.find(c => !c.kind && c.enabled !== false && c.rootUrl && hostFromUrl(c.rootUrl) === host);
    if (c) return { kind: null, connector: c };
  }
  return null;
}
function builtinKindConfigured(c) {
  if (!c || !c.kind) return false;
  if (!(c.rootUrl || '').trim()) return false;
  if (BUILTIN_CREDENTIAL_REQUIRED[c.kind] === false) return true;
  return !!c.credentialConfigured;
}
function builtinKindReachable(c, ctx) {
  if (!c || !c.kind) return false;
  if (BUILTIN_TAURI_GATED[c.kind] && !(ctx && ctx.tauriConnectorRuntime)) return false;
  return builtinKindConfigured(c);
}
function isRefLocallyLive(ref, ctx) {
  if (!ref) return false;
  if (ref.system === 'wigwag') return true;
  ctx = ctx || {};
  const resolved = resolveRefSystem(ref.href, ctx);
  if (!resolved || !resolved.connector) return false;
  // A deactivated connector (keeps all its config/credentials, but acts
  // as if it weren't there at all) behaves exactly like a deleted one
  // for reachability.
  if (resolved.connector.enabled === false) return false;
  if (resolved.kind) return builtinKindReachable(resolved.connector, ctx);
  return !!ctx.tauriConnectorRuntime;
}
function computeBoundValue(issue, colId, def, ctx) {
  if (!def.rule || !def.linkedSourceId) return { isLinked: false, computed: undefined };
  const sourceRef = issue.fieldRefs && issue.fieldRefs[def.linkedSourceId];
  if (!sourceRef) return { isLinked: false, computed: undefined };
  // Not locally live, or live but the persisted ref is trimmed and the
  // rule needs the full payload: nothing to protect by trusting stale
  // history any more (see fieldLocalBindState below for how "does this
  // still read as bound" is decided now -- a purely local record lookup,
  // not a live re-evaluation) -- just hands off, same as "not yet linked".
  if (!isRefLocallyLive(sourceRef, ctx)) return { isLinked: true, computed: undefined };
  if (!sourceRefHasFullData(sourceRef) && ruleNeedsSourceData(def.rule)) return { isLinked: true, computed: undefined };
  const source = buildSource(issue, def.linkedSourceId, ctx && ctx.connectedSources);
  return { isLinked: true, computed: evalRule(def.rule, source, issue.values) };
}
// Purely local: does THIS DEVICE'S OWN record of its last rule-driven
// write for this field still match what's actually stored? No record
// at all -> 'plain', ordinary field -- covers never-bound-here, a value
// that arrived via sync from another device (that device's write isn't
// in THIS device's own local store), and a legacy origin:'derived'
// entry signed before this redesign (deliberately no fallback -- just
// reads as plain until next touched locally). A record that still
// matches the field's current latest entry -> 'bound' (the existing
// link/chip icon). A record that no longer matches -> 'overridden' (a
// manual edit, almost always) -- the `!` glyph.
// localDerivedEntryIdsForIssue: already scoped by the caller to the
// right project+issue, shaped { [colId]: entryId } | undefined.
function fieldLocalBindState(issue, colId, localDerivedEntryIdsForIssue) {
  const recordedId = localDerivedEntryIdsForIssue ? localDerivedEntryIdsForIssue[colId] : undefined;
  if (!recordedId) return 'plain';
  const latest = latestFieldEntry(issue, colId);
  return (latest && latest.id === recordedId) ? 'bound' : 'overridden';
}
// Live-reported bug, and the reason this exists at all: fieldLocalBindState
// is a purely LOCAL, per-device record ("did THIS device's own last write
// to this field come from its rule") -- the right question for the WRITE
// path (applyLinkedRules needs to know whether IT personally derived the
// current value before deciding a routine resettle may silently replace
// it; see that function's own comment for why a live comparison can't
// substitute there), but the wrong one for DISPLAY. A value that a rule
// genuinely, currently computes reads as 'plain' -- no glyph, no live
// ref re-render, no special treatment at all -- the moment the local
// record is simply missing: synced in from another device, merged in,
// imported, or derived before this device ever had a record for it. None
// of those are "not bound" -- they're exactly as bound as a value this
// device wrote itself, just invisible to a check that only ever asks
// "did I do this."
//
// This answers the display question properly: if the source is reachable
// right now, compare what the rule ACTUALLY computes today against what's
// actually stored (via applyComputedToField's own coercion, so the
// comparison matches select/multiselect/text/issue identically) rather
// than trusting any per-device bookkeeping. Only falls back to the local
// record when a live verdict genuinely can't be reached -- source not
// reachable from this device, a trimmed persisted ref whose rule needs
// the full payload that's never been refreshed with, or (mirroring
// applyLinkedRules' own asymmetric treatment of the write side) a
// confidently-EMPTY live answer: a row that no longer matches doesn't
// clear the field (Part 1 -- tracker #66), it just stops actively
// vouching for whatever value is still sitting there, so there's nothing
// live to confidently call either "bound" or "overridden" -- the local
// record is the only thing that can still tell those apart.
//
// Deliberately value-only, even for an issue-type copy-field row: whether
// THIS field's own persisted fieldRef happens to still agree is a
// separate, render-time concern (buildTextCell re-derives the live ref
// via computeBoundFieldRef whenever bindState is 'bound', independent of
// what's on disk -- see its own comment) -- folding a fieldRef comparison
// in here too would flip exactly the case that re-derivation exists to
// paper over (value correct, persisted ref null/stale) back to
// 'overridden', hiding the bound glyph and skipping the live re-render
// right when it matters most.
function liveBindState(issue, colId, def, ctx) {
  if (!def || !def.linkedSourceId) return 'plain';
  const local = ctx && ctx.localDerivedEntryIds ? fieldLocalBindState(issue, colId, ctx.localDerivedEntryIds) : 'plain';
  const sourceRef = issue.fieldRefs && issue.fieldRefs[def.linkedSourceId];
  if (!isRefLocallyLive(sourceRef, ctx)) return local;
  const bound = computeBoundValue(issue, colId, def, ctx);
  if (bound.computed === undefined || isEmptyBoundValue(bound.computed)) return local;
  const applied = applyComputedToField(issue.values, colId, def, bound.computed);
  return applied === issue.values ? 'bound' : 'overridden';
}
// select: computed matched against option id/label -> that option's id (or
// null if nothing matches). multiselect: computed may be an array or a
// single value; each entry is matched the same way and invalid entries are
// dropped. text: computed is coerced to a string directly.
function applyComputedToField(values, colId, def, computed) {
  if (def.type === 'select') {
    const opt = (def.options || []).find(o => o.id === computed || (o.label || '').toLowerCase() === String(computed).toLowerCase());
    const next = opt ? opt.id : null;
    return next === values[colId] ? values : { ...values, [colId]: next };
  }
  if (def.type === 'multiselect') {
    const arr = Array.isArray(computed) ? computed : (computed == null ? [] : [computed]);
    const ids = arr.map(v => {
      const opt = (def.options || []).find(o => o.id === v || (o.label || '').toLowerCase() === String(v).toLowerCase());
      return opt ? opt.id : null;
    }).filter(Boolean);
    const cur = values[colId] || [];
    const same = cur.length === ids.length && cur.every((v, i) => v === ids[i]);
    return same ? values : { ...values, [colId]: ids };
  }
  if (def.type === 'date') {
    // Same "confident unresolvable answer clears the field" convention
    // select's own branch above uses (opt ? opt.id : null) -- an
    // unparseable computed value clears to '', the type's own "no value".
    const parsed = parseFlexibleDate(computed);
    const next = parsed ? dateForFieldStorage(parsed) : '';
    return next === values[colId] ? values : { ...values, [colId]: next };
  }
  if (def.type === 'issue' && Array.isArray(computed)) {
    // Multi-issue linking non-goal: a rule that computes 2+ issues
    // doesn't merge/union them into this field -- leave values
    // untouched, same "stay plain" signal an unresolvable rule already
    // produces (liveBindState reads `applied === issue.values` as
    // plain, not bound). A single-element array still binds normally.
    if (computed.length > 1) return values;
    computed = computed.length === 1 ? computed[0] : null;
  }
  // Live-reported (Tom): any rule can accidentally return a plain object
  // instead of a primitive -- for a text/date/other field this is always
  // a genuine mistake (e.g. a typo'd `source.jira` where `source.jira.
  // assignee` was meant); for an issue-type field it can ALSO be a real,
  // reachable shape on purpose (`source.jira`/`source.github` alone,
  // which computeBoundFieldRef separately reads as "copy this field's own
  // bound-source ref" -- see its own isSourceContainer check). Either
  // way, String(computed) on a plain object only ever produced the
  // literal, meaningless text "[object Object]" here -- this function has
  // no access to the richer context (issue/source) that could resolve the
  // issue-type case into real title text the way the ref side does, so
  // the safest answer for both is the same "can't confidently produce a
  // value, stay plain" signal the array-of-2+ case above already uses.
  // The ref itself (issue-type's copy-source-ref case) still attaches
  // correctly via computeBoundFieldRef regardless, since that's a wholly
  // separate function/evaluation -- this only stops the VALUE from being
  // corrupted into useless text.
  if (computed != null && typeof computed === 'object' && !Array.isArray(computed)) {
    return values;
  }
  const next = computed == null ? '' : String(computed);
  return next === values[colId] ? values : { ...values, [colId]: next };
}
// ctx.localDerivedEntryIds, if given, is already scoped by the caller
// to THIS issue: { [colId]: entryId }.
function applyLinkedRules(iss, fieldDefs, ctx) {
  let values = iss.values;
  for (const colId in fieldDefs) {
    const def = fieldDefs[colId];
    const bound = computeBoundValue(iss, colId, def, ctx);
    // undefined means "couldn't evaluate this with any confidence" (not
    // bound, not yet linked, not locally live, or the trimmed-ref branch)
    // -- hands off, don't touch whatever's currently there.
    if (!bound.isLinked || bound.computed === undefined) continue;
    // A REAL (non-empty) answer always auto-applies -- binding a field to
    // a rule for the first time, or a rule starting to match where it
    // didn't before, is expected to actually take effect, even over
    // whatever (unrelated, never-derived) value happened to be sitting in
    // the field already. The ONLY thing this guards against is clobbering
    // a genuine override: once this device has derived a value here at
    // least once (bindState 'bound'), a later manual edit flips the local
    // record out of sync ('overridden') and is never auto-reapplied by a
    // routine resettle again -- see applyLiveLinkedRules below for the
    // one path that's still allowed to land on top of an override (an
    // explicit live refresh, not this routine one). A confidently-EMPTY
    // answer is narrower: it only clears a value this device knows it
    // derived itself (bindState 'bound') -- never a value that's merely
    // sitting there unbound/unseen (bindState 'plain'), so a rule with no
    // fallback never silently blanks out pre-existing data just because
    // this row doesn't currently match.
    const bindState = ctx && ctx.localDerivedEntryIds ? fieldLocalBindState(iss, colId, ctx.localDerivedEntryIds) : 'plain';
    if (bindState === 'overridden') continue;
    if (isEmptyBoundValue(bound.computed) && bindState !== 'bound') continue;
    values = applyComputedToField(values, colId, def, bound.computed);
  }
  return values === iss.values ? iss : { ...iss, values };
}
// Tracker #112 (b564316d): applyLinkedRules re-evaluates every bound field
// from the (now display-only, for an external system) PERSISTED fieldRef
// -- fine for a plain- or wigwag-sourced field, a no-op for one sourced
// from github/jira/salesforce (see computeBoundValue/sourceRefHasFullData
// above). This is the counterpart used at fetch/refresh time, when the
// caller has the real, live payload for sourceColId in hand -- evaluates
// only the fields bound to THAT source, against liveData directly, never
// touching issue.fieldRefs (which stays display-only; fieldRefs is
// derived purely from history, so there is no "temporarily attach the
// full payload" shortcut -- see deriveIssueFieldRefs). Same "null means
// hands off" rule as applyLinkedRules. Known gap: a copy-field-mode bound
// field's ROW CONDITION (computeBoundFieldRef, tracker #66 Part 2) still
// evaluates against the persisted (trimmed) ref, not liveData, if that
// condition itself reads source.<system>.foo -- narrow enough (condition
// text, not the common case of a plain value rule) to leave as a
// documented limitation rather than threading liveData through that path
// too.
// confirmedOut, when given, collects the colId of every bound field this
// pass evaluates to a REAL (non-skipped) answer -- including one whose
// value doesn't actually end up changing. Live-reported bug: a refresh
// that reconfirms a bound field's existing value (nothing to write,
// since it already matched) left the field's local derived-entry
// bookkeeping untouched -- fieldLocalBindState/liveBindState read that
// record to choose the bound vs. overridden glyph, and a field that
// reached its correct value via one refresh (recorded correctly) but
// then got its glyph bookkeeping wiped or never set by an EARLIER bug
// (or simply never bound+recorded at all until now) has no way to
// self-heal via a later refresh that happens to compute the identical
// value, since nothing ever "changes" for computeDerivedChangeEntries to
// notice. The caller uses this list to re-confirm the bookkeeping
// against the field's EXISTING latest entry directly, independent of
// whether this pass's own value actually differs from before.
function applyLiveLinkedRules(iss, fieldDefs, sourceColId, system, liveData, ctx, confirmedOut) {
  // `system` is { kind, keys } (the app's liveRuleKeyFor: the fetching
  // connector's kind, null for a macro connector, and every source.<key>
  // it's exposed under). A bare string is still accepted: a built-in
  // kind name means that kind under its own plain name, anything else a
  // macro connector's key.
  if (typeof system === 'string') system = BUILTIN_CONNECTOR_KINDS.includes(system) ? { kind: system, keys: [system] } : { kind: null, keys: [system] };
  const source = { text: iss.values[sourceColId] || '', isLinked: true };
  if (system && system.keys && system.keys.length) {
    // This is the REAL refresh path (stageFieldRefresh / the single-row
    // refresh), so the flattened shape (source.jira.StoryPoints,
    // source.salesforce.StageName) must resolve here too, not only in the
    // rule-builder preview.
    const picked = pickSourceFields(system.kind, liveData);
    for (const k of system.keys) source[k] = picked;
  }
  let values = iss.values;
  for (const colId in fieldDefs) {
    const def = fieldDefs[colId];
    if (def.linkedSourceId !== sourceColId || !def.rule) continue;
    const computed = evalRule(def.rule, source, iss.values);
    // evalRule's own try/catch returns undefined for a broken/erroring
    // expression -- that's "couldn't evaluate", hands off, same as
    // applyLinkedRules. This is always called with a real, freshly-
    // fetched payload (never a trimmed/persisted ref), so a confident ""
    // / null / [] here really does mean "evaluated it, genuinely no
    // match". A non-empty answer always wins unconditionally -- this is
    // the one path that's allowed to land on top of a manual override, a
    // genuine fresh sync. A confidently-empty answer is narrower, same
    // rule as applyLinkedRules: only clears a value this device's own
    // local record shows it derived itself (bindState 'bound'), never a
    // genuine manual entry or a field no binding has touched yet.
    if (computed === undefined) continue;
    if (isEmptyBoundValue(computed)) {
      const bindState = ctx && ctx.localDerivedEntryIds ? fieldLocalBindState(iss, colId, ctx.localDerivedEntryIds) : 'plain';
      if (bindState !== 'bound') continue;
    }
    if (confirmedOut) confirmedOut.push(colId);
    values = applyComputedToField(values, colId, def, computed);
  }
  return values === iss.values ? iss : { ...iss, values };
}
// Tracker issue #66 (bfdbe595), Part 2: an issue-type bound field's THEN
// can be "copy field X" instead of a literal/expression -- row.then still
// compiles to a plain expression (values.X, via the existing "=" escape
// hatch) so computeBoundValue's own single-expression evaluation needs no
// changes for the VALUE. But a copied field's REAL link (fieldRef) can't
// come out of a bare expression evaluation, and computeBoundValue only
// ever sees the one fully-compiled rule string, not which row matched --
// so this re-runs the same one-row-at-a-time match rulePreview's results
// table already does, purely to find which field a winning row copies.
//
// Which field a row copies is derived STRUCTURALLY from its own `then`
// string (the `=values.<id>` shape the row editor's "copy field" dropdown
// always writes), not from the separately-stored `thenCopyFieldRefFrom` --
// that field is redundant with (and can drift from) `then` itself:
// `thenCopyFieldRefFrom` didn't always exist, so any row persisted before
// it was introduced, or authored by hand (advanced mode, a direct JSONL
// edit, an older client) with `then: '=values.X'`, has the exact same
// effective binding but no flag -- live-reported bug, confirmed this was
// silently leaving such a field's ref forever null (plain text, never a
// link, never updating on refresh) despite its VALUE deriving correctly.
// `thenCopyFieldRefFrom` is still read first when present so an explicit
// value (however it got there) always wins; the pattern match is the
// fallback that makes the structural `then` shape itself authoritative.
function copyFieldRefTarget(row) {
  if (row.thenCopyFieldRefFrom) return row.thenCopyFieldRefFrom;
  const m = typeof row.then === 'string' ? /^=values\.([A-Za-z0-9_]+)$/.exec(row.then) : null;
  return m ? m[1] : null;
}
// Tracker 7dd22899: the rows-mode branch above (copy-field-ref-from a
// matched row) has no counterpart for a hand-written ADVANCED expression
// that resolves wholesale to the bound source's own picked-fields
// container (`source.github`, `source.jira`, `source.salesforce`, or an
// additional connector instance's own `source.<key>` -- see buildSource)
// as shorthand for "copy the source's own real link", even though
// applyComputedToField already treats that exact shape as real data on
// the VALUE side. Confirmed by reading this function, not assumed: with
// no rows-mode branch to fall into, an advanced rule written exactly
// that way rendered as plain text everywhere (including the main grid,
// via buildTextCell's own call here) instead of a real link. Detected
// structurally -- computed === any one of source's own populated kind-
// keyed sub-objects -- rather than a fixed list of 3 systems, so it
// covers every additional configured connector instance the same way.
function computeBoundFieldRef(issue, def, ctx) {
  if (!def.linkedSourceId) return null;
  const source = buildSource(issue, def.linkedSourceId, ctx && ctx.connectedSources);
  if (!source.isLinked) return null;
  const rows = Array.isArray(def.ruleRows) ? def.ruleRows : null;
  if (rows) {
    for (const r of rows) {
      if (!ruleRowCriteria(r).length) continue;
      if (evalRule(ruleRowCondition(r), source, issue.values) === true) {
        const copyFrom = copyFieldRefTarget(r);
        return copyFrom ? ((issue.fieldRefs && issue.fieldRefs[copyFrom]) || null) : null;
      }
    }
    return null;
  }
  if (!def.rule) return null;
  const computed = evalRule(def.rule, source, issue.values);
  if (computed != null && typeof computed === 'object') {
    const isSourceContainer = Object.keys(source).some(k => k !== 'text' && k !== 'isLinked' && source[k] === computed);
    if (isSourceContainer) return (issue.fieldRefs && issue.fieldRefs[def.linkedSourceId]) || null;
  }
  return null;
}
// Repeatedly applies applyLinkedRules (a single pass over CURRENT values,
// which alone can't see a sibling bound field's own just-updated value
// within the same pass) plus computeBoundFieldRef-based fieldRef
// propagation (applyLinkedRules only ever touches .values, never
// .fieldRefs -- without this, a second-hop bound field's own
// computeBoundValue gate never even sees its upstream bound field as
// "linked" at all, regardless of ruleNeedsSourceData) until a fixed point:
// reference equality on both values and fieldRefs means nothing changed
// on that pass, so the cascade has settled. Bounded by field count + 1 so
// a pathological/cyclic binding (A bound to B bound to A) can't loop
// forever -- it just stops after exhausting the budget, same as any
// other caller of this shared, pure settle-to-fixed-point helper.
function settleLinkedRules(issue, fieldDefs, ctx) {
  let afterIssue = issue;
  const maxHops = Object.keys(fieldDefs).length + 1;
  for (let i = 0; i < maxHops; i++) {
    const next = applyLinkedRules(afterIssue, fieldDefs, ctx);
    let fieldRefs = next.fieldRefs;
    for (const colId in fieldDefs) {
      if (!fieldDefs[colId].linkedSourceId) continue;
      const newRef = computeBoundFieldRef(next, fieldDefs[colId], ctx);
      if (newRef && JSON.stringify(fieldRefs[colId]) !== JSON.stringify(newRef)) fieldRefs = { ...fieldRefs, [colId]: newRef };
    }
    const withRefs = fieldRefs === next.fieldRefs ? next : { ...next, fieldRefs };
    if (withRefs === afterIssue) break;
    afterIssue = withRefs;
  }
  return afterIssue;
}
function sortValue(issue, colId, def) {
  if (colId === 'title') return issue.values.title || '';
  if (!def) return '';
  // Current options sort in option order; a stale value (tracker
  // d678c744) sorts after them, alphabetically by its last known name;
  // empty sorts last ('zzz').
  const staleKey = id => 'zy:' + staleOptionLabel(def, id).toLowerCase();
  if (def.type === 'select') {
    const v = issue.values[colId];
    const idx = (def.options || []).findIndex(o => o.id === v);
    if (idx !== -1) return String(idx).padStart(4, '0');
    return isStaleOptionId(def, v) ? staleKey(v) : 'zzz';
  }
  if (def.type === 'multiselect') {
    const ids = issue.values[colId] || [];
    if (!ids.length) return 'zzz';
    const idxs = ids.map(id => (def.options || []).findIndex(o => o.id === id)).filter(i => i !== -1);
    if (idxs.length) return String(Math.min(...idxs)).padStart(4, '0');
    const staleKeys = ids.filter(id => isStaleOptionId(def, id)).map(staleKey).sort();
    return staleKeys.length ? staleKeys[0] : 'zzz';
  }
  return issue.values[colId] || '';
}
// An issue's earliest logged event (its own "Created" entry, always the
// lowest sortKey across every field's history) as a stable creation-
// order key. Immutable once set -- unlike v1's old `issue.num` (which
// only reflected the order a browser first became aware of an issue, not
// its true age: an issue merged in from elsewhere got numbered above all
// of a local project's existing issues regardless of how old it actually
// was -- see docs/FORMAT_V2.md's "what got removed and why") or raw
// array position (which a merge can reorder relative to true creation
// order), this is preserved verbatim through every merge, so it's safe
// to sort by on every render with no snapshotting needed.
function issueCreatedAt(issue) {
  const keys = issueActivitySortKeys(issue);
  return keys.length ? Math.min(...keys) : 0;
}
// Row order should only change when the sort itself is set/changed or the
// page is reloaded -- never as a side effect of editing a field, even the
// sorted-by column. See wigwag.html's own switchProject/sortBy/boot-time
// callers for where this gets (re)computed and why -- never on every
// render, so there's no per-tick mechanism that could misbehave.
// Ties (including two issues with no set value at all) fall back to
// manual order (issueRank, then id), not sort stability --
// Array.sort's stability reflects current array position, which a
// merge can reorder independently. Manual order is always ascending,
// whichever way the field itself is sorted (handoff: "(field value,
// rank)"), so a row's place within its group is the same either way.
// An issue that was never moved has a creation-time implicit rank, so
// for those this is the same creation-date tie-break as before.
function computeSortSnapshot(sort, issues, fieldDefs) {
  if (!sort.colId) return null;
  const def = sort.colId === 'title' ? null : fieldDefs[sort.colId];
  const withValues = issues.map(iss => ({ id: iss.id, values: deriveIssueValues(iss, fieldDefs), rank: issueRank(iss) }));
  withValues.sort((a, b) => {
    const av = sortValue(a, sort.colId, def), bv = sortValue(b, sort.colId, def);
    // numeric:true makes embedded digit runs compare by value ("2" < "10")
    // instead of character-by-character -- select/multiselect already
    // return zero-padded index strings, so this is a no-op for them; it
    // only changes behavior for text/title values that happen to be (or
    // contain) numbers.
    const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
    if (cmp !== 0) return sort.dir === 'asc' ? cmp : -cmp;
    return compareByRank(a.rank, b.rank, a.id, b.id);
  });
  return withValues.map(i => i.id);
}

// --- Phase 3 of the wigwag-core extraction (see the plan doc) ---------
// The write path: signing primitives + the shared two-phase commit shape.
// getSigningKey's caching (an instance field) and nextSortKey's counter
// (also an instance field) stay in wigwag.html/a CLI's own state -- only
// the actual crypto call and the counter arithmetic move here.
async function importSigningKey(jwk) {
  return crypto.subtle.importKey('jwk', jwk, SIGN_ALG, false, ['sign']);
}
async function signWithKey(key, payloadStr) {
  if (!key) return null;
  try {
    const sigBuf = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(payloadStr));
    return base64FromBytes(new Uint8Array(sigBuf));
  } catch (e) { return null; }
}
// Used both for verifying a history entry's own signature and for the
// TOFU identity check on import/merge.
async function verifyPayload(payloadStr, sigBase64, pubKeyJwk) {
  if (!sigBase64 || !pubKeyJwk) return false;
  try {
    const key = await crypto.subtle.importKey('jwk', pubKeyJwk, SIGN_ALG, false, ['verify']);
    const sigBytes = bytesFromBase64(sigBase64);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sigBytes, new TextEncoder().encode(payloadStr));
  } catch (e) { return false; }
}
// Format v2: per-entry signatures move to a small self-describing shape,
// `sig: {alg, full, redacted}` -- `alg` the real registered JOSE
// identifier (RFC 7518) for what this app has always actually done
// (ECDSA P-256 + SHA-256), both signature values base64url. Deliberately
// NOT implemented by changing signWithKey/verifyPayload above -- those
// are SHARED with the already-shipped export-envelope signing scheme
// (buildExportEnvelope/verifyExportEnvelope), which has real exported
// files on disk today using plain base64 and no alg tag; changing the
// shared primitive would silently break verifying those. These wrap the
// exact same underlying crypto call (no duplicated signing logic) and
// only differ in the outer encoding/tagging layer.
const JOSE_ALG_ES256 = 'ES256';
async function signEntryPayload(key, payloadStr) {
  const sigB64 = await signWithKey(key, payloadStr);
  return sigB64 ? base64UrlFromBytes(bytesFromBase64(sigB64)) : null;
}
// `alg` is read from the entry's own `sig.alg` by the caller and passed
// explicitly -- only ES256 is implemented; anything else fails closed
// (false) rather than silently verifying under an algorithm this
// function doesn't actually implement.
async function verifyEntryPayload(payloadStr, sigBase64Url, pubKeyJwk, alg) {
  if (alg !== JOSE_ALG_ES256 || !sigBase64Url) return false;
  return verifyPayload(payloadStr, base64FromBytes(bytesFromBase64Url(sigBase64Url)), pubKeyJwk);
}
// Strictly-increasing sortKey for every history entry/comment this app
// generates, so two events written in the same millisecond never tie.
function advanceSortKey(lastSortKey) {
  const now = Date.now();
  return now > lastSortKey ? now : lastSortKey + 1;
}
// The single funnel every history/comment append-or-edit call site goes
// through (appendSignedHistory, appendProjectHistory, addComment,
// saveEditComment, postProjectComment, saveEditProjectComment): commit an
// unsigned entry immediately (synchronous, optimistic), sign it in the
// background, patch the signature on once both signings resolve.
// entryBase: the caller-built entry object minus sig/pubKey -- shape
// varies by call site (an issue-level history entry carries just value;
// a project-level one still carries field/value/text/time/email/origin;
// comments carry text, not value), this function only ever touches
// .id/.sortKey.
// payloads: { signable, redacted } strings, built by the caller via the
// existing signable*/redacted* functions above.
// store: { sign(payloadStr) => Promise<string|null>,
//          insertUnsigned(entry) => void,
//          patchSignature(id, sortKey, sig, pubKey) => void,
//          currentPubKey() => jwk|null }
// Format v2: `sig` is now one small object, {alg, full, redacted}, not
// two flat sibling keys -- store.sign is expected to produce a
// base64url signature (signEntryPayload), and store.patchSignature's
// own signature drops the separate sigRedacted parameter to match.
function commitSignedEntry(entryBase, payloads, store) {
  const entry = { ...entryBase, sig: null, pubKey: null };
  store.insertUnsigned(entry);
  return Promise.all([store.sign(payloads.signable), store.sign(payloads.redacted)])
    .then(([full, redacted]) => {
      if (!full && !redacted) return;
      store.patchSignature(entry.id, entry.sortKey, { alg: JOSE_ALG_ES256, full, redacted }, store.currentPubKey());
    });
}

// --- Phase 4a of the wigwag-core extraction (see the plan doc) --------
// Export/import serialization, merge, and GitHub Contents-API sync
// mechanics. Credentials/sync-target (token, owner/repo/path/branch) are
// always explicit parameters here -- never read from state/localStorage
// -- so a CLI can call the exact same functions wigwag.html does.

// A history/comment entry not selected as the field's latest gets its
// prose/value stripped down to a redacted stub -- used for the
// "squashed" export mode, which keeps only the latest entry per field in
// full plus a redacted trail for everything superseded. "Latest" is by
// sortKey, not array position -- history is normally already in that
// order (appendSignedHistory always pushes at the end with a monotonic
// sortKey, and unionByKey re-sorts by sortKey after any merge), but
// picking by position would silently keep the wrong entry unredacted if
// that ever weren't true, e.g. clock-skewed entries from a multi-device
// merge landing out of sortKey order in the array.
//
// fieldDefs (optional, only meaningful for an ISSUE's history -- pass
// nothing for projectHistory, whose own entries carry field
// *definitions*, not customer/third-party data) marks the difference
// between a field that's merely been superseded (redact everything but
// its current latest) and one that's been deleted from the project
// entirely (tombstoned in deriveFieldDefs -- gone from fieldDefs). A
// deleted field's "latest" entry serves no live purpose -- nothing in the
// app reads it any more -- so it gets redacted too, not kept around
// forever just because nothing happened to supersede it under its own
// (now-abandoned) field id.
// A redacted (content-free) entry -- strips `value`/`text`, keeps only
// what redactedEntryPayload/redactedProjectEntryPayload actually sign
// (id/actor/sortKey) plus enough of `sig` to still independently verify
// the redaction happened to real signed data: `sig.redacted` (the
// signature over exactly this content-free shape) survives, `sig.full`
// (which covered content that's now gone) does not.
function redactEntry(h) {
  return { id: h.id, actor: h.actor, sortKey: h.sortKey, redacted: true, sig: h.sig ? { alg: h.sig.alg, redacted: h.sig.redacted } : null, pubKey: h.pubKey };
}
// Project-level counterpart to redactEntry: its signed redacted payload
// (redactedProjectEntryPayload) still includes field/time/email/origin
// (project history was never part of the fields-map redesign -- see that
// function's own comment), so the tombstone this produces must keep
// exactly those fields too, or re-verifying a squashed project entry's
// sig.redacted would recompute a different payload than what was
// actually signed at creation time and show every redacted project
// entry as falsely "changed."
function redactProjectEntry(h) {
  return {
    id: h.id, time: h.time, actor: h.actor, email: h.email,
    field: h.field, origin: h.origin, sortKey: h.sortKey,
    redacted: true, sig: h.sig ? { alg: h.sig.alg, redacted: h.sig.redacted } : null, pubKey: h.pubKey
  };
}
// Flat-array version, used for project-level (schema) history, which
// stays a flat array in this pass -- only its entries' shape simplified
// (format v2), not its structure; see docs/FORMAT_V2.md's own scoping
// note on why per-issue history is this redesign's actual target.
function squashHistory(history, fieldDefs) {
  const latestByField = {};
  for (const h of history) {
    if (!h.field) continue;
    const existing = latestByField[h.field];
    if (!existing || h.sortKey > existing.sortKey) latestByField[h.field] = h;
  }
  const keepIds = new Set(Object.values(latestByField).map(h => h.id));
  return history.map(h => {
    if (!h.field) return h;
    const fieldDeleted = fieldDefs && !(h.field in fieldDefs);
    if (!fieldDeleted && keepIds.has(h.id)) return h;
    return h.redacted ? h : { ...redactProjectEntry(h), squashed: true };
  });
}
// Per-issue (format v2): squashes each field's OWN history array
// independently -- keep the single latest entry in full, redact
// everything earlier. A field no longer in fieldDefs gets even its
// latest entry redacted (no reason to keep a full value for a field
// that no longer exists in the schema) -- except the deletion tombstone
// (ISSUE_DELETED_FIELD_ID), which is never a real schema field to begin
// with but must always survive squashing in full, or a squashed/shared
// export could silently resurrect a deleted issue.
// A comment-stream field (structurally: SOME entry carries .text, never
// .value -- a real value entry never has a .text key, see
// migrateHistoryEntry/migrateCommentEntry in migrate-v1-to-v2.js for the
// two shapes -- since fieldDefs can be stale) is exempt entirely --
// "keep only the latest, redact the rest" is a per-FIELD-VALUE squash,
// not a thread of independent comments; applying it here would silently
// drop every comment but the most recent on squashed/shared export, a
// real regression from v1 where comments lived in their own
// commentStreams structure squashing never touched. Checking only
// history[0] (an earlier version of this check) misdetects whenever the
// FIRST entry happens to be a redacted tombstone -- a redacted entry
// carries neither .text nor .value, same content-free shape whether it
// redacted a comment or a plain value -- so it must check every entry,
// not just the first.
function squashIssueFields(fields, fieldDefs) {
  const squashed = {};
  for (const colId in (fields || {})) {
    const history = fields[colId].history || [];
    if (!history.length) { squashed[colId] = { history: [] }; continue; }
    const isCommentStream = history.some(h => h.text !== undefined);
    if (isCommentStream) { squashed[colId] = { history }; continue; }
    const latest = history.reduce((a, b) => (b.sortKey > a.sortKey ? b : a));
    const fieldDeleted = fieldDefs && colId !== ISSUE_DELETED_FIELD_ID && colId !== RANK_FIELD_ID && !(colId in fieldDefs);
    squashed[colId] = { history: history.map(h => (!fieldDeleted && h.id === latest.id) ? h : (h.redacted ? h : { ...redactEntry(h), squashed: true })) };
  }
  return squashed;
}
// Format v2: `_comment` is purely a reading aid for a file written out
// to disk -- never part of the canonical/synced model, regenerated
// fresh here every export from whatever the live schema says right
// now, never read back in (parseJsonl discards it outright on import --
// there is no "keep this comment up to date" code path anywhere,
// because nothing is ever stored to go stale). Carries only whatever
// the field's own `type__name` id doesn't already self-describe:
// nothing at all when the id's name already matches the label and its
// type prefix already matches the real type, just the label when the
// name doesn't match (e.g. issue__key, named for its role rather than
// its label "Issue"), or the full {label, type, options} for an opaque
// legacy id that reveals nothing on its own (a field created before
// this id scheme, not yet migrated).
function generateFieldComment(colId, def) {
  if (!def) return undefined;
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const m = /^([a-zA-Z]+)__(.+)$/.exec(colId);
  const idType = m ? m[1] : null;
  const idName = m ? m[2] : null;
  const typeMatches = idType === def.type;
  const labelMatches = idName != null && norm(idName) === norm(def.label);
  if (typeMatches && labelMatches) return undefined;
  const comment = {};
  if (!labelMatches) comment.label = def.label;
  if (!typeMatches) {
    comment.type = def.type;
    if (def.type === 'select' || def.type === 'multiselect') {
      const options = {};
      for (const o of (def.options || [])) options[o.id] = o.label;
      comment.options = options;
    }
  }
  return comment;
}
// A linked field's value is {title, href} (or the wigwag shape) now --
// unwrap to the plain title text first, or the select/multiselect
// lookups below would never match (option ids are never objects) and
// the final fallback would stringify to the literal "[object Object]"
// (confirmed regression: this fed directly into the Activity History
// tab's own entry text with no unwrapping at all).
function displayValueForHistory(def, value) {
  const v = (value && typeof value === 'object' && !Array.isArray(value) && 'title' in value) ? value.title : value;
  if (def.type === 'select') {
    const opt = (def.options || []).find(o => o.id === v);
    return opt ? opt.label : (v == null || v === '' ? '—' : String(v));
  }
  if (def.type === 'multiselect') {
    const ids = Array.isArray(v) ? v : (v ? [v] : []);
    if (!ids.length) return '—';
    return ids.map(id => { const opt = (def.options || []).find(o => o.id === id); return opt ? opt.label : id; }).join(', ');
  }
  // Quoted, matching commitFieldValue/createIssueFromText's own (now-
  // unused, since format v2 dropped .text storage entirely) narrative
  // convention -- distinguishes "the value is literally this string"
  // from the surrounding "{Label} set to " sentence.
  return v == null || v === '' ? '—' : '"' + String(v) + '"';
}
// Dedupes every signed entry's inlined pubKey (a ~180-byte JWK, repeated
// verbatim on every entry from the same identity) into one per-project
// registry keyed by a short sequential id ("k0", "k1", ...) assigned in
// first-seen order -- tracker #132 (68d960f2). Dedup key is the JWK's own
// (x, y) curve coordinates (the actual key material), not JSON.stringify
// equality, since incidental JWK metadata (key_ops array order etc.)
// could otherwise vary without the key itself differing. Deliberately a
// plain synchronous string concatenation, not the existing async
// fingerprintPublicKey (crypto.subtle.digest) used for the user-facing
// TOFU fingerprint -- buildSourceText is called synchronously from many
// call sites (source-size label, GitHub-push diff check, clipboard/
// share), so its own key identity can't require an async hop. This
// registry is purely an internal storage/dedup detail, never shown to a
// user; the real TOFU fingerprint is untouched by this.
function keyRegistryEncoder() {
  const registry = {};
  const seen = new Map();
  function ref(pubKey) {
    if (!pubKey) return null;
    const idKey = pubKey.x + '|' + pubKey.y;
    let r = seen.get(idKey);
    if (!r) { r = 'k' + seen.size; seen.set(idKey, r); registry[r] = pubKey; }
    return r;
  }
  // An entry without its key never carries a keyRef out: refs are
  // renumbered on every write, so a stale one would silently point at
  // whichever key now holds that number.
  function encode(entry) {
    if (!entry) return entry;
    const { pubKey, keyRef, ...rest } = entry;
    if (!pubKey) return keyRef === undefined ? entry : { ...rest, pubKey };
    return { ...rest, keyRef: ref(pubKey) };
  }
  return { registry, encode };
}
// doc: { projectId, projectName, fieldDefs, projectHistory, projectNotes,
// projectComments, issues } -- the full exportable project shape.
function buildSourceText(mode, doc) {
  const { projectId, projectName, fieldDefs, projectHistory: rawProjectHistory, projectNotes, projectComments, issues } = doc;
  const projectHistory = mode === 'squashed' ? squashHistory(rawProjectHistory) : rawProjectHistory;
  const keys = keyRegistryEncoder();
  const encodedProjectHistory = projectHistory.map(keys.encode);
  // A squashed export (tracker #149) drops a tombstoned issue's data
  // entirely, not just its history -- there's no reason a shared/archived
  // snapshot should carry a deleted issue at all. A 'full' export keeps
  // it (tombstone included), since that's exactly what needs to survive
  // for another device/party to correctly see the deletion rather than
  // resurrect the issue from its still-present creation entry.
  const exportedIssues = mode === 'squashed' ? issues.filter(iss => !issueIsDeleted(iss)) : issues;
  const issueLines = exportedIssues.map(iss => {
    const fields = mode === 'squashed' ? squashIssueFields(iss.fields, fieldDefs) : iss.fields;
    const encodedFields = {};
    for (const colId in fields) {
      const comment = generateFieldComment(colId, fieldDefs[colId]);
      encodedFields[colId] = {
        ...(comment ? { _comment: comment } : {}),
        history: (fields[colId].history || []).map(keys.encode)
      };
    }
    return { id: iss.id, fields: encodedFields };
  });
  const lines = [JSON.stringify({ type: 'fields', formatVersion: FORMAT_VERSION, generator: 'wigwag', fields: fieldDefs, projectHistory: encodedProjectHistory, keys: Object.keys(keys.registry).length ? keys.registry : undefined, id: projectId, name: projectName || undefined, projectNotes: projectNotes || undefined, projectComments: (projectComments && projectComments.length) ? projectComments : undefined })];
  for (const line of issueLines) lines.push(JSON.stringify({ type: 'issue', ...line }));
  return lines.join('\n');
}


// --- Landscape background (desktop app; design_handoff_landscape_background) ---
// A flat vector mountain landscape, generated as an SVG string, seeded
// from the project id (32-bit FNV-1a), so the same project shows the same
// landscape on every machine with nothing stored or synced. Deterministic
// and pure: numbers and fixed strings only, no DOM. The generator is the
// handoff's wigwag-landscape.js (second revision: the calm, single-hue
// palette), wrapped here so its helper names stay private. One change:
// stars use their own random sequence, so a seed's night version has the
// same ridges, trees and clouds as its day version.
const landscapeGenerator = (function () {
const SIZES={wide:[1600,700],land:[1200,800],square:[1000,1000],strip:[1600,400]};

function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const lerp=(a,b,t)=>a+(b-a)*t;
const hsl=(h,s,l)=>`hsl(${((h%360)+360)%360} ${s.toFixed(1)}% ${l.toFixed(1)}%)`;

const SKY={
  dawn:  h=>[[0,hsl(h+20,45,70)],[.55,hsl(h+60,40,84)],[1,hsl(330,70,88)]],
  day:   h=>[[0,hsl(h-6,72,62)],[.6,hsl(h,60,80)],[1,hsl(h+4,45,92)]],
  sunset:h=>[[0,hsl(h-8,70,64)],[.55,hsl(h+10,45,82)],[1,hsl(22,85,86)]],
  night: h=>[[0,hsl(h+10,55,10)],[.6,hsl(h+10,45,20)],[1,hsl(h+20,35,30)]]
};

// ridge by midpoint displacement from a few control points
function ridge(r,W,base,amp,rough,ctrl,levels){
  let p=[];for(let i=0;i<=ctrl;i++)p.push([W*i/ctrl+(i&&i<ctrl?(r()-.5)*W/ctrl*.5:0),base-r()*amp]);
  let a=amp*.5;
  for(let l=0;l<levels;l++){
    const q=[];
    for(let i=0;i<p.length-1;i++){const[x0,y0]=p[i],[x1,y1]=p[i+1];q.push(p[i],[(x0+x1)/2+(r()-.5)*(x1-x0)*.2,(y0+y1)/2+(r()-.5)*a])}
    q.push(p[p.length-1]);p=q;a*=rough;
  }
  return p;
}
function smoothPath(p,W,H){
  let d=`M0 ${H} L${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for(let i=1;i<p.length-1;i++){const mx=(p[i][0]+p[i+1][0])/2,my=(p[i][1]+p[i+1][1])/2;d+=` Q${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`}
  const e=p[p.length-1];return d+` L${e[0].toFixed(1)} ${e[1].toFixed(1)} L${W} ${H} Z`;
}
const linePath=(p,W,H)=>`M0 ${H} `+p.map(([x,y])=>`L${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')+` L${W} ${H} Z`;
function yAt(p,x){for(let i=0;i<p.length-1;i++)if(p[i][0]<=x&&x<=p[i+1][0]){const t=(x-p[i][0])/((p[i+1][0]-p[i][0])||1);return lerp(p[i][1],p[i+1][1],t)}return p[p.length-1][1]}

function scene(s,id){
  const[W,H]=s.size||SIZES[s.aspect],r=rng(s.seed),band=!!s.band,u=band?Math.min(W,H*1.8):Math.min(W,H),night=s.time==='night';
  const L=s.layers,rough=lerp(.28,.62,s.rugged/100),hue=s.hue;
  const gid='g'+id;
  let out=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Layered mountain landscape"><defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${(H*(s.aspect==='strip'?.55:.5)).toFixed(0)}">`+
    SKY[s.time](hue+((((210-hue)%360)+540)%360-180)*.6).map(([o,c])=>`<stop offset="${o}" stop-color="${c}"/>`).join('')+`</linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${gid})"/>`;
  const top=band?H*.22:H*(s.aspect==='strip'?.34:.3);
  // Stars draw from their own generator, so the day and night versions of
  // a seed share every ridge, tree and cloud position (wigwag change).
  if(night){const rs=rng(s.seed^0x9e3779b9);for(let i=0;i<Math.round(W*H/9000);i++){const x=rs()*W,y=rs()*top*1.4;out+=`<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(rs()*1.3+.4).toFixed(1)}" fill="#fff" opacity="${(rs()*.6+.2).toFixed(2)}"/>`}}
  // sun / moon (rng drawn either way so scenes stay stable)
  const sx=lerp(.2,.8,r())*W,sy=top*lerp(.55,1.05,r()),sr=u*lerp(.05,.075,r());
  if(s.sun)out+=`<circle cx="${sx.toFixed(0)}" cy="${sy.toFixed(0)}" r="${sr.toFixed(0)}" fill="${night?'#eef1fa':s.time==='day'?'#fffaf0':'#fff0dc'}" opacity="${night?.9:.95}"/>`;
  // clouds behind the far ridge
  const cc=night?'hsl(230 30% 70%)':s.time==='day'?'#ffffff':s.time==='dawn'?'hsl(340 70% 94%)':'hsl(28 90% 92%)';
  let cl='';
  for(let i=0;i<7;i++){
    const cx=r()*W,cy=lerp(H*.06,top*1.15,r()),cw=u*lerp(.09,.19,r()),ch=cw*.17,b1=r(),b2=r(),b3=r(),sp=lerp(.7,1.3,r());
    if(i>=s.clouds)continue;
    const one=dx=>`<rect x="${(cx+dx-cw/2).toFixed(1)}" y="${(cy-ch/2).toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" rx="${(ch/2).toFixed(1)}"/>`+
      `<circle cx="${(cx+dx-cw*lerp(.05,.18,b1)).toFixed(1)}" cy="${(cy-ch*.45).toFixed(1)}" r="${(ch*lerp(.75,1,b2)).toFixed(1)}"/>`+
      `<circle cx="${(cx+dx+cw*lerp(.08,.22,b3)).toFixed(1)}" cy="${(cy-ch*.35).toFixed(1)}" r="${(ch*lerp(.55,.8,b1)).toFixed(1)}"/>`;
    const dur=(band?240*sp:W/(u*.004)*sp).toFixed(0); // roughly 4 minutes across at square sizes
    cl+=`<g fill="${cc}" opacity="${night?.35:.92}">`+(s.drift==='css'?`<g class="ww-cloud" style="--ww-drift:${W}px;animation-duration:${dur}s">${one(0)}${one(-W)}</g>`:s.drift?`<g>${one(0)}${one(-W)}<animateTransform attributeName="transform" type="translate" from="0 0" to="${W} 0" dur="${dur}s" repeatCount="indefinite"/></g>`:one(0))+`</g>`;
  }
  out+=cl;
  // ridges far to near
  const nc=1+Math.floor(r()*3),clusters=[];
  for(let k=0;k<nc;k++){const w=W*lerp(.08,.38,r()),c=r()*W;clusters.push({layer:r()<.7?L-2:L-1,x0:c-w/2,x1:c+w/2,dens:lerp(.65,.95,r()),sc:lerp(.75,1.15,r())})}
  for(let i=0;i<L;i++){
    const t=i/(L-1);
    const base=band?H*lerp(.4,.98,Math.pow(t,.8)):H*lerp(s.aspect==='strip'?.5:.42,.97,Math.pow(t,.85));
    const amp=band?H*lerp(.34,.07,t):H*(lerp(.22,.05,t))*(s.aspect==='strip'?.8:1);
    const lum=night?lerp(38,8,Math.pow(t,.8)):s.calm?lerp(84,58,Math.pow(t,.9)):lerp(74,20,Math.pow(t,.85));
    const sat=night?lerp(28,38,t):s.calm?lerp(36,42,t):lerp(48,52,t);
    const col=hsl(hue+(s.calm?0:lerp(-4,26,t)),sat,lum);
    const ctrl=Math.round(lerp(4,8,t)+r()*2);
    const lv=t<.3?2:t>.75?3:4;const p=ridge(r,W,base,amp,t>.75?rough*.7:rough,t<.3?Math.max(3,ctrl-2):ctrl,lv);
    out+=`<path d="${t>.7?smoothPath(p,W,H):linePath(p,W,H)}" fill="${col}"/>`;
    if(s.trees)for(const cl of clusters){
      if(cl.layer!==i)continue;
      const xa=Math.max(-10,cl.x0),xb=Math.min(W+10,cl.x1),hb=u*.05*cl.sc;
      // solid base under the cluster so no sky shows between trunks
      let base=`M${xa.toFixed(1)} ${(yAt(p,xa)+2).toFixed(1)}`;
      for(let x=xa;x<=xb;x+=6){const e=Math.min(x-cl.x0,cl.x1-x)/(cl.x1-cl.x0),k=Math.min(1,e/.15);base+=` L${x.toFixed(1)} ${(yAt(p,x)-hb*.45*k).toFixed(1)}`}
      base+=` L${xb.toFixed(1)} ${(yAt(p,xb)+2).toFixed(1)} Z`;
      out+=`<path d="${base}" fill="${col}"/>`;
      let x=xa;
      while(x<xb){
        const edge=Math.min(x-cl.x0,cl.x1-x)/(cl.x1-cl.x0);
        const h=u*lerp(.035,.07,r())*cl.sc*(edge<.15?lerp(.45,1,edge/.15):1),w=h*lerp(.4,.5,r()),y=yAt(p,x)+h*.1;
        const n=4,step=h/n;let d=`M${x.toFixed(1)} ${(y-h).toFixed(1)}`;
        for(let k=1;k<=n;k++){const yy=y-h+step*k,ww=w*(.35+.65*k/n);d+=` L${(x+ww/2).toFixed(1)} ${yy.toFixed(1)}`;if(k<n)d+=` L${(x+ww*.36).toFixed(1)} ${(yy-step*.12).toFixed(1)}`}
        for(let k=n;k>=1;k--){const yy=y-h+step*k,ww=w*(.35+.65*k/n);if(k<n)d+=` L${(x-ww*.36).toFixed(1)} ${(yy-step*.12).toFixed(1)}`;d+=` L${(x-ww/2).toFixed(1)} ${yy.toFixed(1)}`}
        out+=`<path d="${d} Z" fill="${col}"/>`;
        x+=w*lerp(.22,.42,r())*(1.6-cl.dens);
      }
    }
  }
  return out+'</svg>';
}


/** 32-bit FNV-1a hash of a string, used to turn a project ID into a seed. */
function fnv1a(str){
  let h=0x811c9dc5;
  for(const b of new TextEncoder().encode(str)){h^=b;h=Math.imul(h,0x01000193)>>>0}
  return h>>>0;
}

/**
 * The landscape for the Wigwag desktop window.
 * @param {object} o
 * @param {string} o.projectId  seeds the scene: same project, same landscape everywhere
 * @param {number} o.width      pixel width of the band (the window width)
 * @param {number} o.height     pixel height of the band (a third of the window height)
 * @param {boolean} o.dark      night version of the same scene
 * @param {boolean} o.drift     wrap each cloud in <g class="ww-cloud"> for CSS animation
 * @returns {string} SVG markup with a transparent sky: the window supplies the sky gradient
 */
function wigwagLandscape({projectId,width,height,dark=false,drift=true}){
  const svg=scene({seed:fnv1a(projectId),hue:230,time:dark?'night':'sunset',layers:6,rugged:55,clouds:3,
    aspect:'strip',size:[Math.round(width),Math.round(height)],band:true,calm:true,trees:true,sun:false,drift:drift?'css':false},'ww');
  return svg.replace(/<rect width="\d+" height="\d+" fill="url\(#[^"]*\)"\/>/,'');
}


  return { wigwagLandscape, fnv1a };
})();
const wigwagLandscape = landscapeGenerator.wigwagLandscape;
const landscapeSeed = landscapeGenerator.fnv1a;

// --- Merge provenance (tracker #122, a61676e0): signed export envelope
// and per-sender TOFU trust, per the merge_provenance.zip handoff --------
//
// The handoff specifies real SSH ed25519 signatures (ssh-keygen -Y sign/
// verify, an allowed_signers file). That's infeasible here: wigwag is a
// pure browser PWA with no filesystem or SSH-agent access. Reuses the
// EXISTING WebCrypto ECDSA P-256 identity-key signing instead (already
// used for every history entry -- see importSigningKey/signWithKey/
// verifyPayload above), applied one level up: to the export as a whole,
// not each entry within it. This is a second, complementary TOFU axis --
// "who exported this FILE" (an export transaction, e.g. Dave exporting a
// file that contains Tony's edits) -- distinct from the existing per-
// entry "who authored this EDIT" trust already documented in
// docs/FORMAT.md's "Identity and signing" section.
//
// exported_by is deliberately NOT the same thing as any edit's own
// author -- these differ constantly and conflating them is the mistake
// the handoff calls out first.
const WIGWAG_EXPORT_TYPE = 'wigwag.export';
const WIGWAG_EXPORT_VERSION = 1;

// The exact bytes that get hashed/signed: every record line (everything
// after the envelope), each terminated by \n, concatenated in file order
// -- matches buildSourceText's own one-line-per-record output, just
// pinning down the terminator convention so the hash is a pure function
// of content, independent of how a caller later joins/serializes lines.
function canonicalRecordsText(recordsBody) {
  if (!recordsBody) return '';
  return recordsBody.split('\n').filter(l => l.length).map(l => l + '\n').join('');
}

async function computeContentSha256Hex(recordsBody) {
  const bytes = new TextEncoder().encode(canonicalRecordsText(recordsBody));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// A short, stable, human-comparable identifier for a public key -- the
// TOFU comparison key, and what a future "Trust this key"/"Keep the old
// one" UI (tracker #124) would name. Derived from the JWK's own
// coordinates only (crv/x/y), not the whole object, so unrelated JWK
// metadata never perturbs it.
async function fingerprintPublicKey(pubKeyJwk) {
  if (!pubKeyJwk) return null;
  const canonical = JSON.stringify({ crv: pubKeyJwk.crv, x: pubKeyJwk.x, y: pubKeyJwk.y });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return 'SHA256:' + base64FromBytes(new Uint8Array(digest));
}

// Builds the envelope line for an export. publicKeyJwk/privateKeyJwk are
// the EXPORTING identity's own signing keypair -- the same one already
// used to sign every history entry. Signing is opt-in per identity,
// mirroring the existing per-entry rule: omit `sig` entirely (never
// generate a key silently) when the identity has none. The signature
// covers the ASCII hex of content_sha256, not the raw records -- cheap
// to verify, and it means the signature survives a re-hash if the
// envelope itself is ever rewritten (matches the handoff's own §1.3,
// substituting the signing primitive only).
// The signing key is either a CryptoKey handle (`privateKey` -- the app,
// whose keys are non-extractable) or a JWK (`privateKeyJwk` -- the CLI,
// which signs from its own key file).
async function buildExportEnvelope({ exportedBy, exportedAt, project, tracker, recordsBody, publicKeyJwk, privateKeyJwk, privateKey }) {
  const recordLines = (recordsBody || '').split('\n').filter(l => l.length);
  const contentSha256 = await computeContentSha256Hex(recordsBody);
  const envelope = {
    type: WIGWAG_EXPORT_TYPE, v: WIGWAG_EXPORT_VERSION,
    exported_by: exportedBy || '', exported_at: exportedAt,
    project: project || undefined, tracker: tracker || undefined,
    records: recordLines.length, content_sha256: contentSha256
  };
  if ((privateKey || privateKeyJwk) && publicKeyJwk) {
    const key = privateKey || await importSigningKey(privateKeyJwk);
    const sig = await signWithKey(key, contentSha256);
    if (sig) envelope.sig = { alg: 'ECDSA-P256', pubKeyJwk: publicKeyJwk, sig };
  }
  return envelope;
}

// Splits a possibly-enveloped export back into { envelope, recordsBody }.
// A file with no real envelope on line 1 is v0 -- unsigned, unattributed,
// and every line is still a record; the whole text passes through as the
// records body unchanged (existing parseJsonl callers need no changes at
// all: it already ignores any line whose `type` it doesn't recognize,
// which is exactly how an envelope line reads to it today).
function parseExportEnvelope(text) {
  const nlIdx = text.indexOf('\n');
  const firstLine = nlIdx === -1 ? text : text.slice(0, nlIdx);
  let candidate = null;
  try { candidate = JSON.parse(firstLine); } catch (e) { /* not JSON -- v0 */ }
  if (candidate && typeof candidate === 'object' && candidate.type === WIGWAG_EXPORT_TYPE) {
    return { envelope: candidate, recordsBody: nlIdx === -1 ? '' : text.slice(nlIdx + 1) };
  }
  return { envelope: null, recordsBody: text };
}

// Verifies an envelope against the records body it claims to describe.
// hashValid is meaningful even for an unsigned envelope (a bot/CI export
// can still assert a hash worth checking); sigValid is null (not false)
// when there's no signature to check at all, so callers can tell "no
// signature" apart from "signature present but invalid" -- the handoff's
// own §1.4 distinction.
async function verifyExportEnvelope(envelope, recordsBody) {
  if (!envelope) return { hashValid: true, sigValid: null }; // v0 -- nothing asserted, nothing to distrust
  const actualHash = await computeContentSha256Hex(recordsBody);
  const hashValid = actualHash === envelope.content_sha256;
  if (!envelope.sig) return { hashValid, sigValid: null };
  const sigValid = await verifyPayload(envelope.content_sha256, envelope.sig.sig, envelope.sig.pubKeyJwk);
  return { hashValid, sigValid };
}

// --- TOFU trust store (per SENDER IDENTITY, not per project) -----------
// Pure functions over a plain { [senderEmail]: { fingerprint, pubKeyJwk,
// firstSeenAt, lastSeenAt } } object -- the actual localStorage key lives
// in wigwag.html/a CLI's own state, same split as every other *_KEY
// store this module names a constant for but never reads/writes itself.
const EXPORT_TRUST_KEY = 'git_native_tracker_export_trust_v1';

function lookupSenderTrust(trustStore, senderEmail) {
  return (trustStore && trustStore[senderEmail]) || null;
}

// 'first-seen': no prior record for this sender -- this fingerprint
// becomes the trusted one from here on (recorded by the caller, not this
// function -- see rememberSenderTrust). 'match': fingerprint equals what
// was already on file, quiet. 'changed': fingerprint differs -- the only
// LOUD state; priorFingerprint is included so a UI can name both, per
// the handoff's own requirement.
function classifySenderTrust(trustStore, senderEmail, fingerprint) {
  const existing = lookupSenderTrust(trustStore, senderEmail);
  if (!existing) return { state: 'first-seen', priorFingerprint: null };
  if (existing.fingerprint === fingerprint) return { state: 'match', priorFingerprint: null };
  return { state: 'changed', priorFingerprint: existing.fingerprint };
}

// Returns a NEW trust store with this sender's fingerprint recorded.
// Callers use this for the automatic 'first-seen' -> trusted transition
// (no gate to pass, per the handoff's "nothing here is a gate" rule) and
// for an explicit "Trust this key" action on a 'changed' sender (a
// future UI's job, tracker #124) -- never called automatically for
// 'changed' itself, since accepting a rotated key is the one real
// decision in this whole flow.
function rememberSenderTrust(trustStore, senderEmail, fingerprint, pubKeyJwk, now) {
  const existing = lookupSenderTrust(trustStore, senderEmail);
  return {
    ...(trustStore || {}),
    [senderEmail]: { fingerprint, pubKeyJwk, firstSeenAt: existing ? existing.firstSeenAt : now, lastSeenAt: now }
  };
}

// Combines hash/signature verification with TOFU trust into the single
// sig_state the handoff's own test ids expose (data-sig-state=
// "signed|unsigned|changed|damaged"). Per §1.4, a hash mismatch and an
// outright-invalid signature both get the SAME loud/amber visual
// treatment as a rotated key, but must be LABELLED distinctly -- `reason`
// carries that distinction; `sigState` alone stays one of the four enum
// values a future UI's data-sig-state attribute needs.
function classifyExportProvenance({ envelope, hashValid, sigValid, senderTrust }) {
  if (!envelope) return { sigState: 'unsigned', reason: 'no-envelope' };
  if (!hashValid) return { sigState: 'damaged', reason: 'hash-mismatch' };
  if (!envelope.sig) return { sigState: 'unsigned', reason: 'no-signature' };
  if (!sigValid) return { sigState: 'changed', reason: 'signature-invalid' };
  if (senderTrust && senderTrust.state === 'changed') return { sigState: 'changed', reason: 'key-changed', priorFingerprint: senderTrust.priorFingerprint };
  return { sigState: 'signed', reason: (senderTrust && senderTrust.state === 'first-seen') ? 'first-seen' : 'known-key' };
}

// Binary (1024-based) size, auto-scaling the unit so it stays legible
// whether a project is a few KB (the common case for most of its life)
// or has grown into MB territory (where GitHub itself starts to care --
// soft warnings above 50MB, hard rejection above 100MB per file).
function humanFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
// A browser <img> renders whatever it can decode regardless of filename,
// but this decides whether hydrateMarkdownBodies should even TRY an
// inline preview for a media attachment vs. the plain file card --
// extension-only (no bytes/mimetype stored alongside a hash in the
// content-addressed store), same tradeoff the file-card icon already
// makes for every other file type.
const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
function isImageFilename(name) {
  return IMAGE_FILE_EXT_RE.test(String(name == null ? '' : name).trim());
}
// Tolerant line-by-line parse -- a malformed line is skipped rather than
// failing the whole import, since a partially-corrupted file (e.g. one
// truncated by a bad email client) should still recover what it can.
// fallbackFieldDefs is used only when the file has no 'fields' line of
// its own (a pure issues-only paste, say).
// Rehydrates an entry written against the shared key registry (tracker
// #132, 68d960f2) back to a full inline pubKey, so every downstream
// consumer (verifyPayload, squashHistory, TOFU trust, etc.) sees exactly
// the same {sig, pubKey} shape it always has -- whether the
// file used the registry or (an older export, still fully valid) inlined
// pubKey directly on every entry. A no-op when keyRegistry is absent or
// the entry has no keyRef, so old-format files pass through unchanged.
// The keyRef itself is always dropped: it is only meaningful against the
// registry of the file it was read from, and kept in memory it used to be
// written back unchanged into a later file whose numbering differed.
function rehydrateKeyRef(entry, keyRegistry) {
  if (!entry || entry.keyRef === undefined) return entry;
  const { keyRef, ...rest } = entry;
  if (rest.pubKey) return rest;
  return { ...rest, pubKey: (keyRegistry && keyRegistry[keyRef]) || null };
}
function parseJsonl(text, fallbackFieldDefs) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let fields = null, incomingProjectHistory = null, projectId = null, projectName = null, projectNotes = null, projectComments = null, incomingFormatVersion = null, keyRegistry = null;
  const issues = [];
  for (const line of lines) {
    let obj;
    try { obj = JSON.parse(line); } catch (e) { continue; }
    if (!obj || typeof obj !== 'object') continue;
    if (obj.type === 'fields') {
      fields = obj.fields || null; incomingProjectHistory = obj.projectHistory || null; projectId = obj.id || null; projectName = obj.name || null;
      projectNotes = obj.projectNotes || null; projectComments = obj.projectComments || null; incomingFormatVersion = typeof obj.formatVersion === 'number' ? obj.formatVersion : null;
      keyRegistry = obj.keys || null;
    }
    else if (obj.type === 'issue') issues.push(obj);
  }
  // Even with no registry, so a dangling keyRef never survives a load.
  if (incomingProjectHistory) incomingProjectHistory = incomingProjectHistory.map(h => rehydrateKeyRef(h, keyRegistry));
  for (const iss of issues) {
    for (const colId in (iss.fields || {})) {
      if (iss.fields[colId].history) iss.fields[colId].history = iss.fields[colId].history.map(h => rehydrateKeyRef(h, keyRegistry));
    }
  }
  // `_comment` (format v2) is a pure reading aid written at export time,
  // never part of the canonical model -- discarded here on import,
  // never round-tripped. Nothing above even looks at it (hydrateIssue's
  // own derivation only ever reads `.history`), so no explicit strip is
  // needed; it simply never reaches anything that would act on it.
  const effectiveFields = fields || fallbackFieldDefs;
  // Stale-value coercion needs each option id's name history; the file's
  // own projectHistory carries it (tracker d678c744).
  if (effectiveFields && incomingProjectHistory) registerOptionLabelHistory(effectiveFields, incomingProjectHistory);
  const hydratedIssues = issues.map(iss => hydrateIssue(iss, effectiveFields));
  const projectHistory = fields ? backfillProjectHistory(fields, incomingProjectHistory || [], projectNotes) : (incomingProjectHistory || []);
  return { fields, projectHistory, issues: hydratedIssues, projectId, projectName, projectNotes, projectComments, formatVersion: incomingFormatVersion };
}
// Tracker 728eeac8: re-importing a CSV to update an existing project.
// Tolerant RFC4180 tokenizer -- quoted fields ("" escaping, embedded
// commas/quotes/newlines), CRLF or bare-LF row separators, a trailing
// blank line ignored. Pure tokenization only, no header/type/schema
// knowledge at all -- mirrors parseJsonl's own layering just above
// (column/field/row resolution is buildCsvImportPlan below, a separate
// step). A malformed/unclosed quote just absorbs the rest of the text
// into one field rather than throwing -- same "recover what you can,
// never fail the whole import" tolerance parseJsonl already has.
function parseCsvText(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  const s = text || '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else field += c;
      continue;
    }
    if (c === '"') { inQuotes = true; continue; }
    if (c === ',') { row.push(field); field = ''; continue; }
    if (c === '\r' || c === '\n') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
      continue;
    }
    field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  // A real trailing newline produces one spurious wholly-empty final row
  // via the push above -- trim it, it's not a data row.
  while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  if (!rows.length) return { headers: [], rows: [] };
  return { headers: rows[0].map(h => h.trim()), rows: rows.slice(1) };
}
// The header text CSV export (buildCsvText, src/wigwag-app.js) writes
// for its per-row identity column -- chosen to be unlikely for a real
// user field to share, and never trusted positionally on import (only
// by this exact header match, AND only if its values actually look
// like real existing issue ids -- see buildCsvImportPlan).
const CSV_ID_COLUMN_HEADER = 'Wigwag ID';
// Sniffs which parser a pasted blob needs (the "Apply update" paste
// path has no filename/extension to go on, unlike a real file pick) --
// does the first non-blank line parse as JSON? Every real JSONL line is
// `{"type":...}`; a CSV header row (e.g. "Title,Status,Priority")
// essentially never parses as JSON on its own.
function looksLikeCsvText(text) {
  const firstLine = (text || '').split('\n').map(l => l.trim()).find(Boolean);
  if (!firstLine) return false;
  try { JSON.parse(firstLine); return false; } catch (e) { return true; }
}
// Cycles through the named palette by a field's current option count,
// deterministic (same count always gives the same color), not random --
// addFieldEditorOption (src/wigwag-app.js) hardcodes every new option
// to 'gray' today; this is the first real auto-assignment anywhere.
function nextPaletteColor(existingOptionCount) {
  return PALETTE_ORDER[(existingOptionCount || 0) % PALETTE_ORDER.length];
}
// The real planning step: given a tokenized CSV (parseCsvText's output)
// plus the CURRENT live project (fieldDefs/issues), works out everything
// CSV-specific -- which columns are new fields, which select/multiselect
// cell values are new options, and which row maps to which issue --
// entirely as data, no mutation, no history/signing concerns (those are
// an app-side job once the user has reviewed and confirmed this plan,
// see confirmCsvImportReview in src/wigwag-app.js). Issue ids for
// brand-new rows ARE minted here (crypto.randomUUID(), an already-
// allowed dependency in this file per its own header comment) so the
// plan's row->issue mapping is fully resolved and stable the moment
// it's computed, not deferred to a second pass.
//
// opts.keyColumnId: which field to match CSV rows against when no
// usable id column is found (defaults to the title/'issue'-typed
// field). Caller-overridable -- see the review step's key-column picker.
function buildCsvImportPlan(csv, fieldDefs, issues, opts) {
  opts = opts || {};
  const headers = csv.headers || [];
  // A spreadsheet export routinely pads thousands of trailing (or even
  // interspersed) rows with nothing but commas -- every cell blank, but
  // the right column count, so parseCsvText's own trailing-blank-LINE
  // trim (which only catches a single wholly-empty line with no commas
  // at all) never touches them. Drop any row that's blank in every
  // cell before anything downstream can mistake it for a real new issue.
  const allRows = csv.rows || [];
  const rows = allRows.filter(r => r.some(cell => (cell || '').trim() !== ''));
  const blankRowsSkipped = allRows.length - rows.length;
  const warnings = [];

  // -- id column --------------------------------------------------------
  const idColIndex = headers.findIndex(h => h.trim().toLowerCase() === CSV_ID_COLUMN_HEADER.toLowerCase());
  const existingIds = new Set(issues.map(i => i.id));
  let idColumnTrusted = false;
  if (idColIndex !== -1) {
    idColumnTrusted = rows.some(r => (r[idColIndex] || '').trim() && existingIds.has((r[idColIndex] || '').trim()));
  }

  // -- key column: WHICH FIELD rows are matched/populated against
  // (keyFieldId), and WHICH CSV COLUMN actually supplies it (keyColIndex/
  // keyHeaderText). These used to be assumed identical -- matched purely
  // by an exact label match between the two -- which silently broke the
  // moment a user's own CSV header didn't literally equal the field's
  // label: matching failed AND the key/title field was left unpopulated
  // on every new row (its text instead went into a spurious duplicate
  // text field, since the header still resolved to *something*).
  // opts.keyHeader lets the review step's own column picker pin the
  // exact header explicitly -- when the caller passes that key at all
  // (even as ''), it ALWAYS wins over a label-based guess, right or
  // wrong, and '' means "explicitly unresolved", not "go guess again".
  // With no opts.keyHeader key at all, fall back to a label-match guess
  // purely to pre-fill the review step with something sensible -- never
  // trusted silently, see keyHeaderAutoMatched below, which the review
  // step uses to force an explicit confirm before import proceeds.
  const defaultKeyColId = opts.keyColumnId || Object.keys(fieldDefs).find(id => fieldDefs[id].type === 'issue') || null;
  const keyHeaderOverridden = Object.prototype.hasOwnProperty.call(opts, 'keyHeader');
  let keyColIndex = -1;
  if (defaultKeyColId) {
    if (keyHeaderOverridden) {
      keyColIndex = opts.keyHeader ? headers.findIndex(h => h.trim().toLowerCase() === opts.keyHeader.trim().toLowerCase()) : -1;
    } else {
      keyColIndex = headers.findIndex(h => h.trim().toLowerCase() === (fieldDefs[defaultKeyColId].label || '').trim().toLowerCase());
    }
  }
  const keyHeaderAutoMatched = !keyHeaderOverridden && keyColIndex !== -1;
  const keyValueToIssueIds = new Map();
  if (keyColIndex !== -1) {
    issues.forEach(iss => {
      const v = String(iss.values ? iss.values[defaultKeyColId] : '').trim().toLowerCase();
      if (!v) return;
      if (!keyValueToIssueIds.has(v)) keyValueToIssueIds.set(v, []);
      keyValueToIssueIds.get(v).push(iss.id);
    });
  }

  // -- header -> field resolution ----------------------------------------
  const READONLY_TYPES = new Set(['timestamp', 'commentStream']);
  const headerPlans = []; // { header, colIndex, colId|null, isNew, readOnly, type }
  headers.forEach((header, colIndex) => {
    if (colIndex === idColIndex && idColumnTrusted) return; // consumed as the id column, not a data column
    const trimmed = header.trim();
    if (!trimmed) return;
    // The chosen key column always writes into the key field, regardless
    // of its own label -- this is what actually fixes the key/title
    // field going unpopulated when a CSV's header text doesn't match.
    if (colIndex === keyColIndex && defaultKeyColId) {
      headerPlans.push({ header: trimmed, colIndex, colId: defaultKeyColId, isNew: false, readOnly: false, type: fieldDefs[defaultKeyColId].type });
      return;
    }
    const colId = Object.keys(fieldDefs).find(id => (fieldDefs[id].label || '').trim().toLowerCase() === trimmed.toLowerCase());
    if (!colId) { headerPlans.push({ header: trimmed, colIndex, colId: null, isNew: true, readOnly: false, type: 'text' }); return; }
    const def = fieldDefs[colId];
    const readOnly = READONLY_TYPES.has(def.type) || !!def.linkedSourceId || !!def.rule;
    headerPlans.push({ header: trimmed, colIndex, colId, isNew: false, readOnly, type: def.type });
  });
  const newFields = headerPlans.filter(h => h.isNew).map(h => ({ label: h.header, suggestedType: 'text' }));

  // -- select/multiselect new-option detection ----------------------------
  const newOptionsByField = {}; // colId -> [{label}]
  headerPlans.forEach(hp => {
    if (hp.readOnly || hp.isNew) return;
    const def = fieldDefs[hp.colId];
    if (def.type !== 'select' && def.type !== 'multiselect') return;
    const existingLabels = new Set((def.options || []).map(o => o.label.toLowerCase()));
    const seen = new Set();
    rows.forEach(r => {
      const raw = (r[hp.colIndex] || '').trim();
      if (!raw) return;
      const parts = def.type === 'multiselect' ? raw.split(';').map(p => p.trim()).filter(Boolean) : [raw];
      parts.forEach(p => {
        const key = p.toLowerCase();
        if (existingLabels.has(key) || seen.has(key)) return;
        seen.add(key);
        (newOptionsByField[hp.colId] || (newOptionsByField[hp.colId] = [])).push({ label: p });
      });
    });
  });

  // -- row -> issue matching -----------------------------------------------
  const matchedIssueIds = new Set();
  let matchedByIdCount = 0, matchedByKeyCount = 0, newCount = 0;
  const rowPlans = rows.map(r => {
    const cells = headerPlans.filter(hp => !hp.readOnly).map(hp => ({ header: hp.header, text: (r[hp.colIndex] || '').trim() }));
    let issueId = null, isNew = false;
    const idVal = idColumnTrusted ? (r[idColIndex] || '').trim() : '';
    if (idVal) {
      issueId = idVal;
      isNew = !existingIds.has(idVal);
      if (!isNew) matchedByIdCount++;
    } else if (keyColIndex !== -1) {
      const keyVal = (r[keyColIndex] || '').trim().toLowerCase();
      const candidates = keyVal ? (keyValueToIssueIds.get(keyVal) || []) : [];
      if (candidates.length === 1) { issueId = candidates[0]; matchedByKeyCount++; }
      else {
        if (candidates.length > 1) warnings.push('Ambiguous match on "' + (r[keyColIndex] || '').trim() + '" (' + candidates.length + ' existing issues share this value) -- treated as new.');
        issueId = crypto.randomUUID(); isNew = true;
      }
    } else {
      issueId = crypto.randomUUID(); isNew = true;
    }
    if (isNew) newCount++; else matchedIssueIds.add(issueId);
    return { issueId, isNew, cells };
  });

  const untouchedIssueIds = issues.map(i => i.id).filter(id => !matchedIssueIds.has(id));
  // Every header that already matched a real field, up front -- the
  // caller (confirmCsvImportReview, src/wigwag-app.js) only needs to
  // resolve the REMAINING headers (newFields, above) once it actually
  // creates them, rather than re-deriving this same label match itself.
  const matchedHeaderToColId = {};
  headerPlans.forEach(hp => { if (!hp.isNew && !hp.readOnly) matchedHeaderToColId[hp.header] = hp.colId; });

  return {
    newFields, newOptionsByField, rowPlans, untouchedIssueIds, warnings,
    idColumnTrusted, keyColumnId: keyColIndex !== -1 ? defaultKeyColId : null,
    // keyFieldId is the FIELD choice alone (always set when one exists,
    // even before a CSV column has been resolved for it) -- the review
    // step's field picker binds to this, not keyColumnId, so switching
    // between "resolved"/"unresolved" never blanks that picker.
    keyFieldId: defaultKeyColId,
    keyHeaderText: keyColIndex !== -1 ? headers[keyColIndex].trim() : null,
    keyHeaderAutoMatched, blankRowsSkipped,
    matchedByIdCount, matchedByKeyCount, newCount, matchedHeaderToColId
  };
}
// A stable identity for a history entry for union-dedup purposes. Real
// entries always have an id; the original seed data's history predates
// ids, so those fall back to a composite of their other fields --
// stable enough to dedupe on, since two independently-authored entries
// are exceedingly unlikely to collide on sortKey+actor+content.
function entryKey(h) { return h.id || ('legacy|' + (h.sortKey || 0) + '|' + (h.actor || '') + '|' + JSON.stringify(h.value !== undefined ? h.value : h.text)); }
// Tracker e6a1bf10: when both sides carry the same entry, a redacted
// copy always beats an unredacted one, whichever side it came from.
// Redaction is one-way (the stub still verifies via sig.redacted), so
// without this a collaborator whose device still held the full entry kept
// it on merge and their next push wrote the content back into the file.
//
// Tracker 1c5f3310: a squashed export's stubs (squashed: true) are NOT a
// redaction -- squashing only thins a shared copy. Ranked below a full
// entry, so a squashed file or HTML snapshot merged back into a full copy
// can never wipe its history, and a full copy restores a squashed one.
function entryMergeRank(h) { return h.redacted ? (h.squashed ? 0 : 2) : 1; }
// Same entry, same rank, but the local copy has a signature whose key was
// lost (an older writer bug left stale keyRefs behind) and the incoming
// copy still has it: take the incoming one, or the loss sticks forever.
function lostItsKey(have, item) {
  return entryMergeRank(item) === entryMergeRank(have) && !!have.sig && !have.pubKey && !!item.sig && !!item.pubKey;
}
function unionByKey(localList, incomingList, keyFn) {
  const map = new Map();
  for (const item of localList) map.set(keyFn(item), item);
  for (const item of incomingList) {
    const key = keyFn(item);
    const have = map.get(key);
    if (!have || entryMergeRank(item) > entryMergeRank(have) || lostItsKey(have, item)) map.set(key, item);
  }
  return [...map.values()].sort((a, b) => (a.sortKey || 0) - (b.sortKey || 0));
}
// How many entries in a list are redacted -- a merge that only redacts
// existing entries changes no list length, so change detection compares
// this as well.
function redactedCount(list) {
  let n = 0;
  for (const h of (list || [])) if (h && h.redacted) n++;
  return n;
}
// Tracker 13e5abf7: deleting an issue redacts it. Every entry on every
// field (comments included) becomes a content-free stub that still
// verifies; only the deletion tombstone itself is kept whole, so sync
// still sees the issue as deleted rather than resurrecting it.
function redactIssueContent(issue) {
  const fields = {};
  for (const colId in (issue.fields || {})) {
    const history = (issue.fields[colId] && issue.fields[colId].history) || [];
    fields[colId] = { history: colId === ISSUE_DELETED_FIELD_ID ? history : history.map(h => h.redacted ? h : redactEntry(h)) };
  }
  return { ...issue, fields };
}
// Whether a (deleted) issue still holds any unredacted content outside
// its tombstone -- what the clean-up action for issues deleted before
// delete-redacts shipped looks for.
function issueHasUnredactedContent(issue) {
  for (const colId in (issue.fields || {})) {
    if (colId === ISSUE_DELETED_FIELD_ID) continue;
    if (((issue.fields[colId] && issue.fields[colId].history) || []).some(h => !h.redacted)) return true;
  }
  return false;
}
// Unions every field's own history independently (nothing is ever
// dropped -- a losing edit is still sitting right there in history) and
// re-derives values/fieldRefs fresh, the same derivation every other
// write path uses. No blocking conflict step: whichever side's entry
// has the higher sortKey naturally wins the derivation. A comment-
// stream field merges through this exact same per-field union now --
// it's just another field, not a separate `commentStreams` structure,
// so there's no second merge function for it any more (v1's
// `mergeCommentStreams`/`commentKey`).
//
// overlappingFields/touchedFields: a bound/derived field's value is just
// an ordinary write, authored by whichever device computed it -- no
// special-cased "is this a real conflict" distinction any more (see
// docs/FORMAT_V2.md's merge-semantics note; this also means
// overlappingFields no longer needs its own narrower "authored" filter
// separate from touchedFields' "any real change" one -- the two
// collapse onto the same per-field entry sets, just asking
// one-sided-vs-both-sided of the same data). overlappingFields flags
// any field where BOTH sides independently added something the other
// hadn't seen, purely so the caller can surface a lightweight,
// non-blocking notice. touchedFields (tracker #124, 5c3051e9) is the
// strict superset: every field the incoming side brought something new
// to at all, one-sided included -- the handoff's own Level 2 table
// shows a row for every touched field, not just overlapping ones.
function mergeIssuePair(localIssue, incomingIssue, fieldDefs) {
  const fieldIds = new Set([...Object.keys(localIssue.fields || {}), ...Object.keys(incomingIssue.fields || {})]);
  const mergedFields = {};
  const overlappingFields = [];
  const touchedFields = [];
  for (const colId of fieldIds) {
    const localHistory = (localIssue.fields[colId] && localIssue.fields[colId].history) || [];
    const incomingHistory = (incomingIssue.fields[colId] && incomingIssue.fields[colId].history) || [];
    mergedFields[colId] = { history: unionByKey(localHistory, incomingHistory, entryKey) };
    const localKeys = new Set(localHistory.map(entryKey));
    const incomingKeys = new Set(incomingHistory.map(entryKey));
    const localOnly = localHistory.some(h => !incomingKeys.has(entryKey(h)));
    const incomingOnly = incomingHistory.some(h => !localKeys.has(entryKey(h)));
    // A comment-stream field's entries still merge via the exact same
    // union above -- they just never generate a notice. Preserves the
    // invariant v1's separate mergeCommentStreams gave for free: comment-
    // stream entries are never contested on merge, only ever unioned
    // (see docs/FORMAT.md) -- a new comment shouldn't surface as a
    // touched/overlapping field the way a real field edit does.
    if (fieldDefs[colId] && fieldDefs[colId].type === 'commentStream') continue;
    // A manual reorder is silent on merge too (see RANK_FIELD_ID).
    if (colId === RANK_FIELD_ID) continue;
    if (localOnly && incomingOnly) overlappingFields.push(colId);
    if (incomingOnly) touchedFields.push(colId);
  }
  // A tombstone (field id ISSUE_DELETED_FIELD_ID) flows through the same
  // generic per-field union above as any other field -- no special
  // merge-conflict handling needed, just re-derive deleted status fresh
  // like values/fieldRefs.
  const merged = { ...localIssue, fields: mergedFields };
  const mergedIssue = { ...merged, values: deriveIssueValues(merged, fieldDefs), fieldRefs: deriveIssueFieldRefs(merged, fieldDefs), deleted: issueIsDeleted(merged) };
  return { mergedIssue, overlappingFields, touchedFields };
}

// --- Diff3 (three-way prose merge) -- tracker #123 (d100c705), Part B of
// the merge_provenance.zip handoff (README §2.1-§2.2) ------------------
//
// Scalar fields (select/multiselect/date/issue) need no new logic here:
// "last edit wins" is already an emergent property of mergeIssuePair's
// history-union + deriveIssueValues' latest-sortKey-wins derivation.
// Prose fields (type:'text') get a real three-way merge instead, since
// overwriting one side's whole paragraph with the other's is far more
// destructive for free-form text than for a status dropdown.
//
// Implementation note: an earlier attempt aligned two INDEPENDENTLY
// computed two-way diffs (base->ours, base->theirs) positionally by
// hunk-start-offset. That breaks whenever the two diffs coalesce a
// shared region differently sized (verified live: a header edit on one
// side plus an unrelated same-line edit on the other got silently
// dropped). This uses the standard "common backbone" three-way-merge
// algorithm instead: find base lines left untouched by BOTH sides (via
// two independent LCS-match passes), use those as synchronization
// anchors, and resolve the segments BETWEEN anchors on their own merits
// -- the same approach `diff3`/`git merge-file` use.

// For each base line index, the ours/theirs index it's matched to via
// LCS, or -1 if that base line wasn't preserved on that side. O(n*m) DP
// -- fine for prose-sized fields, not meant for huge documents.
function lcsMatchToBase(baseLines, otherLines) {
  const n = baseLines.length, m = otherLines.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = baseLines[i] === otherLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const match = new Array(n).fill(-1);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (baseLines[i] === otherLines[j]) { match[i] = j; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return match;
}
function linesArraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
// markers: { openLine, midLine, closeLine } -- the exact three lines to
// splice around a conflicting region (see conflictMarkerLines below for
// the real grammar; a caller can pass placeholder strings for testing).
// segments (returned alongside text/hasConflict) is the per-LINE origin
// tag diff3Merge itself already knows during the merge but the flattened
// text alone can't recover afterward: {kind:'context'|'local'|'inbound'|
// 'marker', text}. Needed so a renderer can tint EVERY changed line by
// whose edit it came from (not just conflicting ones) -- the handoff's
// own "the merged body rendered inline as a diff... the actual artefact"
// requirement (README §3, Level 2). Purely additive: existing callers
// destructuring only {text, hasConflict} are unaffected.
function diff3Merge(base, ours, theirs, markers) {
  const baseLines = base.split('\n');
  const oursLines = ours.split('\n');
  const theirsLines = theirs.split('\n');
  const matchO = lcsMatchToBase(baseLines, oursLines);
  const matchT = lcsMatchToBase(baseLines, theirsLines);
  const backbone = [];
  for (let i = 0; i < baseLines.length; i++) { if (matchO[i] !== -1 && matchT[i] !== -1) backbone.push(i); }

  const out = [];
  const segments = [];
  let hasConflict = false;
  let prevBase = -1, prevOurs = -1, prevTheirs = -1;

  function push(kind, text) { out.push(text); segments.push({ kind, text }); }

  function emitGap(baseFrom, baseTo, oursFrom, oursTo, theirsFrom, theirsTo) {
    const baseSeg = baseLines.slice(baseFrom, baseTo);
    const oursSeg = oursLines.slice(oursFrom, oursTo);
    const theirsSeg = theirsLines.slice(theirsFrom, theirsTo);
    const oursChanged = !linesArraysEqual(oursSeg, baseSeg);
    const theirsChanged = !linesArraysEqual(theirsSeg, baseSeg);
    if (!oursChanged && !theirsChanged) { baseSeg.forEach(t => push('context', t)); return; }
    if (oursChanged && !theirsChanged) { oursSeg.forEach(t => push('local', t)); return; }
    if (!oursChanged && theirsChanged) { theirsSeg.forEach(t => push('inbound', t)); return; }
    if (linesArraysEqual(oursSeg, theirsSeg)) { oursSeg.forEach(t => push('context', t)); return; }
    hasConflict = true;
    push('marker', markers.openLine);
    oursSeg.forEach(t => push('local', t));
    push('marker', markers.midLine);
    theirsSeg.forEach(t => push('inbound', t));
    push('marker', markers.closeLine);
  }

  for (const b of backbone) {
    const o = matchO[b], t = matchT[b];
    emitGap(prevBase + 1, b, prevOurs + 1, o, prevTheirs + 1, t);
    push('context', baseLines[b]); // the anchor line itself -- identical on all three
    prevBase = b; prevOurs = o; prevTheirs = t;
  }
  emitGap(prevBase + 1, baseLines.length, prevOurs + 1, oursLines.length, prevTheirs + 1, theirsLines.length);
  return { text: out.join('\n'), hasConflict, segments };
}

function formatDateLabel(isoOrDate) {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
// Maps a classifyExportProvenance() result to the marker-grammar suffix
// text (README §2.2 names three: signed / unsigned / signed, new key).
// Extended with two real states the spec's own three options don't
// cover but the format still needs to say something honest about: an
// outright cryptographically-invalid signature, and a damaged (hash-
// mismatched) file -- both loud per §1.4, but distinctly labelled.
function provenanceMarkerSuffix(provenance) {
  if (!provenance || provenance.sigState === 'unsigned') return 'unsigned';
  if (provenance.sigState === 'damaged') return 'damaged';
  if (provenance.sigState === 'changed' && provenance.reason === 'signature-invalid') return 'signature invalid';
  if (provenance.sigState === 'changed') return 'signed, new key';
  return 'signed';
}
// Builds the three marker lines bracketing a conflict, per the handoff's
// own grammar (§2.2):
//   <<<<<<< local copy · <identity>
//   =======
//   >>>>>>> <identity> · export <date> · <signed|unsigned|signed, new key>
// localIdentity names whoever authored the LATEST local edit to this
// specific field (not necessarily the identity running the merge right
// now); inboundIdentity/exportedAt/provenance describe the incoming
// EXPORT TRANSACTION as a whole (see the export-envelope section of
// docs/FORMAT.md), not a specific edit within it.
function conflictMarkerLines(localIdentity, inboundIdentity, exportedAt, provenance) {
  const dateLabel = exportedAt ? formatDateLabel(exportedAt) : 'unknown date';
  return {
    openLine: '<<<<<<< local copy · ' + (localIdentity || 'unknown'),
    midLine: '=======',
    closeLine: '>>>>>>> ' + (inboundIdentity || 'unknown') + ' · export ' + dateLabel + ' · ' + provenanceMarkerSuffix(provenance)
  };
}
// Open question the handoff flags explicitly (§2.2) rather than
// deciding: does wigwag re-parse markers on every save (clears "needs a
// look" only when they're cleanly gone, survives a partial edit) or
// just detect the literal <<<<<<< prefix as inert text? Decided (see
// tracker #123/d100c705's own comment thread): the cheaper literal-
// prefix detection -- a full re-parse-on-save is real extra work for a
// benefit (surviving a half-deleted marker) that's easy to add later if
// it turns out to matter, whereas the reverse (removing an over-built
// mechanism) rarely happens in practice.
function hasUnresolvedMergeMarkers(text) {
  return typeof text === 'string' && text.split('\n').some(line => line.startsWith('<<<<<<<'));
}

// For every prose-typed (type:'text') field where BOTH sides authored
// entries the other hadn't seen (mergeIssuePair's own "overlapping"
// condition, recomputed here since this needs the actual base/ours/
// theirs TEXT, not just the boolean flag), runs a real diff3 merge and
// returns one entry descriptor per field that genuinely needs a new
// history entry -- "one new edit authored by the merging identity" per
// the handoff's own §2.1. Committing each entry (needs identity +
// signing) stays the caller's job, same split as computeDerivedChangeEntries
// above. inboundInfo describes the incoming EXPORT TRANSACTION (see
// classifyIngestProvenance in wigwag.html) -- {exportedBy, exportedAt,
// provenance} -- and may be null/omitted for a merge with no real
// envelope (e.g. a GitHub-sync-driven merge), in which case markers fall
// back to "unknown"/"unsigned" rather than crashing.
function computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, inboundInfo) {
  const info = inboundInfo || { exportedBy: '', exportedAt: null, provenance: null };
  const entries = [];
  const latestOf = list => list.length ? list.reduce((a, b) => (b.sortKey > a.sortKey ? b : a)) : null;
  for (const colId in fieldDefs) {
    const def = fieldDefs[colId];
    if (!def || def.type !== 'text') continue;
    const localAuthored = issueFieldHistory(localIssue, colId);
    const incomingAuthored = issueFieldHistory(incomingIssue, colId);
    if (!localAuthored.length || !incomingAuthored.length) continue;
    const localKeys = new Set(localAuthored.map(h => entryKey(h)));
    const incomingKeys = new Set(incomingAuthored.map(h => entryKey(h)));
    const localOnly = localAuthored.some(h => !incomingKeys.has(entryKey(h)));
    const incomingOnly = incomingAuthored.some(h => !localKeys.has(entryKey(h)));
    if (!localOnly || !incomingOnly) continue; // not actually overlapping -- nothing to reconcile

    const sharedEntries = localAuthored.filter(h => incomingKeys.has(entryKey(h)));
    const baseEntry = latestOf(sharedEntries);
    const localLatest = latestOf(localAuthored);
    const incomingLatest = latestOf(incomingAuthored);
    const baseValue = baseEntry ? (baseEntry.value || '') : '';
    const oursValue = localLatest ? (localLatest.value || '') : '';
    const theirsValue = incomingLatest ? (incomingLatest.value || '') : '';
    if (oursValue === theirsValue) continue; // both sides already converged -- nothing new to record

    const markers = conflictMarkerLines(
      (localLatest && localLatest.actor) || 'unknown',
      info.exportedBy, info.exportedAt, info.provenance
    );
    const { text: mergedValue, hasConflict } = diff3Merge(baseValue, oursValue, theirsValue, markers);
    if (mergedValue === oursValue) continue; // idempotent -- re-merging the same file twice is a no-op
    entries.push({
      colId, value: mergedValue, hasConflict,
      text: (def.label || colId) + (hasConflict ? ' updated by merge — merge conflicts require human review.' : ' updated by merge'),
      // Real entry ids only (never the values themselves) -- lets a
      // renderer regenerate the exact same diff3 segments later, fresh
      // against the issue's own live (redaction-respecting) history,
      // for the inline-diff view (buildMergeFieldDiffLines below).
      baseEntryId: baseEntry ? baseEntry.id : null,
      theirsEntryId: incomingLatest ? incomingLatest.id : null
    });
  }
  return entries;
}

// --- Local-only merge log -- tracker #123 (d100c705), README §2.3/§4 ---
// One record per merge, describing what the merge DID (not what the
// issues now contain -- the issues themselves stay the source of truth
// for that). Deliberately simpler than the handoff's own most-detailed
// illustrative shape (a full per-edit timeline for every touched field,
// every contributing edit individually listed) -- that level of detail
// is Part C's own rendering concern (tracker #124) and can be extended
// once the UI actually needs it; this captures enough to be genuinely
// useful today: which issues/fields were touched, whether each field's
// resolution was a plain scalar last-write-wins or a real diff3 merge
// (and whether that merge left markers), plus the full ingest
// provenance for the transaction as a whole.
//
// NEVER exported -- see docs/FORMAT.md's "export envelope" section and
// buildSourceText above, neither of which this type ever passes through.
// Storage (a per-project localStorage key, not a shared/synced one) is
// the caller's job, same split as every other *_KEY store this module
// only names a constant for.
const MERGE_LOG_TYPE = 'wigwag.merge';
const MERGE_LOG_VERSION = 1;
const MERGE_LOG_KEY_PREFIX = 'git_native_tracker_merge_log_v1:';
function mergeLogStorageKey(projectId) { return MERGE_LOG_KEY_PREFIX + projectId; }

function buildMergeRecord({ id, ingestedAt, ingestedBy, source, issues }) {
  return { type: MERGE_LOG_TYPE, v: MERGE_LOG_VERSION, id, ingested_at: ingestedAt, ingested_by: ingestedBy, source, issues };
}
// Per-issue field breakdown for one merge record: scalar fields flagged
// as overlapping (mergeIssuePair's own notice condition) get 'newest-
// edit-wins' + which side's edit is newer; prose fields already handled
// by computeMergeProseEntries get 'merged'/'merged-with-markers'.
// Per-field breakdown for one merge record. Beyond outcome/winner, each
// row also carries enough to (a) reconstruct Level 3's two-lane timeline
// and (b) know whether "Back out this update" can safely revert this
// field later -- WITHOUT duplicating any actual value/actor/time content
// into the merge log itself, which would go stale or leak past a later
// redaction. Only real history entry ids are stored; a renderer joins
// them live against the issue's own (redaction-respecting) current
// history:
// - localEntryIds/incomingEntryIds: every authored entry id each side
//   contributed for this field -- the raw material for the timeline.
// - preMergeLocalEntryId: the LOCAL side's own latest entry for this
//   field, from immediately before the merge -- what "Back out this
//   update" restores.
// - resultEntryId: the entry id that became this field's current value
//   as a DIRECT RESULT of this merge. Known immediately for a scalar
//   field (whichever side's own entry won); left null here for a prose
//   field, since diff3's new entry doesn't exist (and so has no real id)
//   until the caller actually signs and appends it -- the caller patches
//   this in afterward once that id is known (see wigwag.html's
//   startMerge). Comparing this against a field's CURRENT latest entry
//   id at rollback time is exactly how "has this field been edited again
//   since the merge, so backing out would clobber real newer work" gets
//   detected.
// reduction used throughout (deriveIssueValues etc.), just returning ids
// instead of values. Snapshotting this before and after an operation (a
// merge, a refresh) and diffing the two is how both now detect EVERY field
// they actually touched, including derived/bound-field fallout that
// nothing else currently tracks -- logDerivedChanges/applyLinkedRules
// append real signed entries as a side effect, but neither a merge nor a
// refresh previously recorded them anywhere revertible.
function latestEntryIdsByField(issue) {
  const result = {};
  for (const colId in (issue.fields || {})) {
    const latest = latestFieldEntry(issue, colId);
    if (latest) result[colId] = latest.id;
  }
  return result;
}
function buildMergeIssueSummary(issueId, localIssue, incomingIssue, touchedFields, proseEntries, fieldDefs) {
  const fields = [];
  const proseColIds = new Set((proseEntries || []).map(e => e.colId));
  const latestOf = list => list.length ? list.reduce((a, b) => (b.sortKey > a.sortKey ? b : a)) : null;
  for (const colId of (touchedFields || [])) {
    if (proseColIds.has(colId)) continue; // reported via proseEntries below instead
    if (!fieldDefs[colId]) continue;
    // Format v2: origin is gone -- there's no more authored-vs-derived
    // split (a rule-derived write is just an ordinary entry now), so the
    // old separate "authored" (for divergence-detection) and "all, incl.
    // derived" (for winner-picking) lists collapse into this one.
    const localAuthored = issueFieldHistory(localIssue, colId);
    const incomingAuthored = issueFieldHistory(incomingIssue, colId);
    const localLatest = latestOf(localAuthored);
    const incomingLatest = latestOf(incomingAuthored);
    const winner = (localLatest && incomingLatest)
      ? (localLatest.sortKey >= incomingLatest.sortKey ? 'local' : 'incoming')
      : (localLatest ? 'local' : 'incoming');
    // "newest-edit-wins" only when local ITSELF diverged (has an entry
    // incoming doesn't already know about) -- checking merely "localLatest
    // exists" is wrong: local's only entry might just be the same shared
    // ancestor entry incoming also carries (e.g. incoming is a clone of
    // local plus one new edit), which is genuinely "one copy only" even
    // though localLatest is truthy. Mirrors mergeIssuePair's own
    // localOnly/incomingOnly entryKey-based check exactly.
    const incomingKeys = new Set(incomingAuthored.map(h => entryKey(h)));
    const localKeys = new Set(localAuthored.map(h => entryKey(h)));
    const localGenuinelyDiverged = localAuthored.some(h => !incomingKeys.has(entryKey(h)));
    const outcome = localGenuinelyDiverged ? 'newest-edit-wins' : 'one-copy-only';
    fields.push({
      field: colId, outcome, winner,
      // Entries present (by entryKey) on BOTH sides are shared ancestor
      // history, not this merge's own contribution -- excluded from both
      // lists so the Level 3 timeline never shows the same real entry
      // twice, tagged as if each side had authored it independently (a
      // live bug found via tracker #132's own Merge History: a field
      // whose only local entry was the shared default/creation entry
      // showed that entry duplicated on both sides of the divider).
      localEntryIds: localAuthored.filter(h => !incomingKeys.has(entryKey(h))).map(h => h.id).filter(Boolean),
      incomingEntryIds: incomingAuthored.filter(h => !localKeys.has(entryKey(h))).map(h => h.id).filter(Boolean),
      preMergeLocalEntryId: localLatest ? (localLatest.id || null) : null,
      resultEntryId: (winner === 'local' ? localLatest : incomingLatest).id || null
    });
  }
  for (const entry of (proseEntries || [])) {
    const localAuthored = issueFieldHistory(localIssue, entry.colId);
    const incomingAuthored = issueFieldHistory(incomingIssue, entry.colId);
    const incomingKeys = new Set(incomingAuthored.map(h => entryKey(h)));
    const localKeys = new Set(localAuthored.map(h => entryKey(h)));
    const localLatest = latestOf(localAuthored);
    fields.push({
      field: entry.colId, outcome: entry.hasConflict ? 'merged-with-markers' : 'merged', markers: entry.hasConflict ? 1 : 0,
      localEntryIds: localAuthored.filter(h => !incomingKeys.has(entryKey(h))).map(h => h.id).filter(Boolean),
      incomingEntryIds: incomingAuthored.filter(h => !localKeys.has(entryKey(h))).map(h => h.id).filter(Boolean),
      preMergeLocalEntryId: localLatest ? (localLatest.id || null) : null,
      resultEntryId: null, // patched in by the caller once the new diff3 entry is actually signed/appended
      baseEntryId: entry.baseEntryId || null, theirsEntryId: entry.theirsEntryId || null
    });
  }
  return { id: issueId, fields };
}

// After a merge actually applies and any prose entries are signed/
// appended for real (so their true ids exist), the caller patches
// resultEntryId into the matching prose field row -- pure, so it's easy
// to test the patching logic in isolation from the async signing itself.
function patchMergeSummaryResultEntryId(mergeIssueSummaries, issueId, colId, resultEntryId) {
  return mergeIssueSummaries.map(summary => {
    if (summary.id !== issueId) return summary;
    return {
      ...summary,
      fields: summary.fields.map(f => (f.field === colId ? { ...f, resultEntryId } : f))
    };
  });
}

// Whether "Back out this update" can safely revert ONE field row: only
// when the field's CURRENT latest entry (by sortKey, among authored
// entries) is still the exact entry this merge produced. If something
// else has edited the field since, reverting would silently clobber that
// newer work -- refused here rather than done, matching wigwag's
// standing rule that nothing real is ever silently discarded.
function fieldStillSafeToRevert(currentIssue, fieldRow) {
  if (!fieldRow.resultEntryId || !fieldRow.preMergeLocalEntryId) return false;
  const currentLatest = latestFieldEntry(currentIssue, fieldRow.field);
  if (!currentLatest) return false;
  return currentLatest.id === fieldRow.resultEntryId;
}

// Computes the revert entries for "Back out this update" -- one new
// signed entry per field that's still safe to revert (see
// fieldStillSafeToRevert), restoring the LOCAL value from immediately
// before the merge. Fields that have since been redacted (the pre-merge
// entry no longer carries a value) or edited again are skipped, each
// with a reason a UI can surface -- never silently guessed at.
function computeMergeRollbackEntries(mergeRecord, issuesById, fieldDefs) {
  const results = [];
  for (const issueSummary of (mergeRecord.issues || [])) {
    const currentIssue = issuesById[issueSummary.id];
    if (!currentIssue) { results.push({ issueId: issueSummary.id, field: null, skipped: 'issue-not-found' }); continue; }
    for (const fieldRow of issueSummary.fields) {
      const def = fieldDefs[fieldRow.field];
      if (!def) { results.push({ issueId: issueSummary.id, field: fieldRow.field, skipped: 'field-deleted' }); continue; }
      if (!fieldStillSafeToRevert(currentIssue, fieldRow)) {
        results.push({ issueId: issueSummary.id, field: fieldRow.field, skipped: 'changed-since-merge' });
        continue;
      }
      const preEntry = issueFieldHistory(currentIssue, fieldRow.field).find(h => h.id === fieldRow.preMergeLocalEntryId);
      if (!preEntry || preEntry.redacted || preEntry.value === undefined) {
        results.push({ issueId: issueSummary.id, field: fieldRow.field, skipped: 'pre-merge-value-unavailable' });
        continue;
      }
      results.push({
        issueId: issueSummary.id, field: fieldRow.field, skipped: null,
        value: preEntry.value,
        text: (def.label || fieldRow.field) + ' reverted — merge backed out'
      });
    }
  }
  return results;
}

// Level 1+2 view model for the Apply Update gate (tracker #124, 5c3051e9,
// merge_provenance.zip): turns previewMerge's raw computed result
// (mergeIssueSummaries) plus the ingest provenance classification
// (classifyIngestProvenance's own {envelope, provenance, fingerprint})
// into a flat, render-ready shape -- pure, so it's unit-testable without
// a DOM. Level 3 (the full two-lane timeline) is built separately, on
// demand, by buildMergeFieldTimeline below, since it needs to walk one
// specific field's real history entries.
// Renders one field's SETTLED value for the Level 2 table -- a real
// color-coded pill for a select field's resolved option (matching how
// pills render everywhere else in the product), plain readable text for
// everything else. issue is the (already-merged, values-derived) issue;
// returns null if there's genuinely no value to show (prose fields
// render their diff instead, handled separately by the caller).
// The actual resolution logic shared by mergeSettledValueView (the
// CURRENT settled value) and the Level 3 timeline (every HISTORICAL
// value along the way) -- a select/multiselect field's real stored
// value is an opaque option id (e.g. "opt_1787164390598"), never
// meaningful to show directly. Resolves it to the option's real label +
// color, same as every other pill in the product.
function resolveFieldValueView(def, val) {
  // A linked field's history value is {title, href} (format v2) -- show
  // its title, the same unwrap deriveIssueValues does. Multi-issue
  // fields hold an array of them.
  if (val && typeof val === 'object' && !Array.isArray(val)) val = ('title' in val) ? val.title : '';
  else if (Array.isArray(val) && (!def || def.type !== 'multiselect')) val = val.map(el => (el && typeof el === 'object') ? (el.title || el.href || '') : el).filter(Boolean).join(', ');
  if (!def) return { text: (val === undefined || val === null || val === '') ? '—' : String(val), isPill: false };
  if (def.type === 'select') {
    const opt = (def.options || []).find(o => o.id === val);
    if (opt) { const c = col(opt.color); return { text: opt.label, isPill: true, bg: c.bg, fg: c.fg }; }
    // Stale (tracker d678c744): its last known name, flagged so the
    // merge views draw the stale pill instead of a raw id.
    if (isStaleOptionId(def, val)) return { text: staleOptionLabel(def, val), isPill: false, isStale: true };
    return { text: (val === undefined || val === null || val === '') ? '—' : String(val), isPill: false };
  }
  if (def.type === 'multiselect') {
    const labels = (Array.isArray(val) ? val : []).map(id => { const o = (def.options || []).find(x => x.id === id); return o ? o.label : staleOptionLabel(def, id); });
    return { text: labels.length ? labels.join(', ') : '—', isPill: false };
  }
  return { text: (val === undefined || val === null || val === '') ? '—' : String(val), isPill: false };
}
function mergeSettledValueView(issue, colId, def) {
  if (!issue || !issue.values) return { text: '—', isPill: false };
  return resolveFieldValueView(def, issue.values[colId]);
}

function buildMergePreviewViewModel(computed, ingestProvenance, fieldDefs) {
  const prov = ingestProvenance || {};
  const envelope = prov.envelope || null;
  const classification = prov.provenance || { sigState: 'unsigned', reason: null };
  const sourceInfo = { exportedBy: envelope ? envelope.exported_by : '', exportedAt: envelope ? envelope.exported_at : null, sigState: classification.sigState };
  const issues = (computed.mergeIssueSummaries || []).map(summary => {
    const mergedIssue = (computed.mergedIssues || []).find(mi => mi.id === summary.id);
    const title = (mergedIssue && mergedIssue.values && mergedIssue.values.title) || '(untitled)';
    // Tracker #198: a refresh-sourced field row's "settled" value comes
    // from the staged entry's OWN fetched value, not from mergedIssue.values
    // -- which correctly has NOT been patched yet (the real write only
    // happens once the entry is actually signed, the same moment "Merge
    // update" is clicked). Patching values early would desync them from
    // history, the exact integrity violation deletion-based revert (#196)
    // was designed around. Gated strictly on prov.kind === 'refresh' --
    // never touches a real merge's own behavior.
    const isRefreshSource = prov.kind === 'refresh';
    const fields = summary.fields.map(f => {
      const def = fieldDefs[f.field] || {};
      const editCount = isRefreshSource ? 1 : ((f.localEntryIds || []).length + (f.incomingEntryIds || []).length);
      const isProse = f.outcome === 'merged' || f.outcome === 'merged-with-markers';
      const diff = (isProse && mergedIssue) ? buildMergeFieldDiffLines(mergedIssue, f, sourceInfo) : null;
      const settled = isProse ? null : (isRefreshSource && f.value !== undefined ? resolveFieldValueView(def, f.value) : mergeSettledValueView(mergedIssue, f.field, def));
      return {
        field: f.field, label: def.label || f.field, outcome: f.outcome, winner: f.winner || null,
        markers: f.markers || 0, editCount,
        origin: isProse ? '' : (isRefreshSource ? 'refreshed' : (f.outcome === 'newest-edit-wins' ? 'newest edit wins' : 'one copy only')),
        isProse,
        settledText: settled ? settled.text : '', settledIsPill: settled ? settled.isPill : false, settledIsStale: !!(settled && settled.isStale),
        settledPillBg: settled ? settled.bg : null, settledPillFg: settled ? settled.fg : null,
        diffLines: diff ? diff.lines : []
      };
    });
    return { issueId: summary.id, title, fields };
  });
  return {
    sigState: classification.sigState || 'unsigned',
    reason: classification.reason || null,
    priorFingerprint: classification.priorFingerprint || null,
    exportedBy: envelope ? envelope.exported_by : '',
    exportedAt: envelope ? envelope.exported_at : null,
    recordsCount: envelope ? envelope.records : null,
    contentSha256: envelope ? envelope.content_sha256 : null,
    fingerprint: prov.fingerprint || null,
    issueCount: issues.length,
    issues
  };
}

// Level 3: a two-lane (local vs incoming) timeline for ONE field of ONE
// merge -- joined live against the issue's OWN current history, so a
// later redaction is reflected automatically instead of ever duplicating
// content into the merge log itself. An entry id no longer found in
// history (e.g. redacted since) is simply omitted, not synthesized.
function buildMergeFieldTimeline(issue, fieldRow, opts) {
  const byId = new Map(issueFieldHistory(issue, fieldRow.field).map(h => [h.id, h]));
  const toEvent = side => id => {
    const h = byId.get(id);
    if (!h) return null;
    return { side, id: h.id, actor: h.actor, value: h.value, sortKey: h.sortKey };
  };
  const laneEvents = []
    .concat((fieldRow.localEntryIds || []).map(toEvent('local')))
    .concat((fieldRow.incomingEntryIds || []).map(toEvent('incoming')))
    .filter(Boolean);
  if ((fieldRow.localEntryIds || []).length || (fieldRow.incomingEntryIds || []).length) {
    return laneEvents.sort((a, b) => (a.sortKey > b.sortKey ? 1 : -1));
  }
  // Tracker f51b6fcf: a refresh (or a bound field recalculated after a
  // merge) has no edits from either copy -- just the entry it wrote
  // (resultEntryId) or, still staged in the gate, the value it would
  // write. Shown as ONE inbound event: the real written entry when it
  // exists, else the staged value at opts.fallbackSortKey (the gate's
  // "now", or a record's own ingest time after a back-out). Its "before"
  // is the field's pre-merge local value, not the inbound lane's own.
  const o = opts || {};
  const before = fieldRow.preMergeLocalEntryId ? byId.get(fieldRow.preMergeLocalEntryId) : null;
  const basePrev = before ? before.value : null;
  const written = fieldRow.resultEntryId ? byId.get(fieldRow.resultEntryId) : null;
  if (written) return [{ side: 'incoming', id: written.id, actor: written.actor, value: written.value, sortKey: written.sortKey, basePrev, withoutLanes: true }];
  if (fieldRow.value !== undefined) return [{ side: 'incoming', id: null, actor: null, value: fieldRow.value, sortKey: o.fallbackSortKey || Date.now(), basePrev, withoutLanes: true }];
  return [];
}

// Level 3 is per-ISSUE, not per-field (README §3: "Show the timeline —
// N edits across both copies" appears once per issue, combining every
// field the merge touched into one down-is-time, across-is-the-copy
// view). Composes buildMergeFieldTimeline across all of an issue's
// touched fields, tagging each event with its field, then adds
// prevValue: "what that lane's own author was looking at on their own
// copy" -- tracked independently per (side, field) pair, NOT the other
// side's value, matching the handoff's own example (Tom moving Priority
// Medium->Urgent without ever seeing Tony's own move to High). An event
// with no lanes (a refresh, see buildMergeFieldTimeline) brings its own
// basePrev instead.
function buildMergeIssueTimeline(issue, fields, opts) {
  const raw = [];
  for (const f of (fields || [])) {
    for (const e of buildMergeFieldTimeline(issue, f, opts)) raw.push({ ...e, field: f.field });
  }
  raw.sort((a, b) => (a.sortKey > b.sortKey ? 1 : -1));
  const prevByLaneField = {};
  return raw.map(e => {
    const key = e.side + '|' + e.field;
    const prevValue = e.withoutLanes ? e.basePrev : (Object.prototype.hasOwnProperty.call(prevByLaneField, key) ? prevByLaneField[key] : null);
    prevByLaneField[key] = e.value;
    return { ...e, prevValue };
  });
}
// How many edits one merge field row stands for: its lane entries, or 1
// for a lane-less refresh/recalculation row (tracker f51b6fcf).
function mergeFieldRowEditCount(f) {
  const n = (f.localEntryIds || []).length + (f.incomingEntryIds || []).length;
  if (n) return n;
  return (f.resultEntryId || f.value !== undefined) ? 1 : 0;
}

// The real inline diff for ONE prose field row -- README §3, Level 2's
// own emphatic requirement: "the merged body rendered inline as a
// diff... not a summary, not the word 'merged': the actual artefact,
// because the artefact is the thing that needs looking at." Regenerated
// FRESH each time from the field row's own base/local/theirs entry ids
// (never duplicated into the merge log itself) joined live against the
// issue's own real, redaction-respecting history -- exactly the same
// "join ids live" principle buildMergeFieldTimeline already uses.
// sourceInfo is the merge record's own envelope summary
// ({exported_by/exportedBy, exported_at/exportedAt, sig_state/sigState})
// -- enough to regenerate the exact conflict-marker suffix the real
// merge produced. Returns null when any of the three sides has since
// been redacted -- nothing safe to reconstruct, never synthesized.
function buildMergeFieldDiffLines(issue, fieldRow, sourceInfo) {
  if (!fieldRow.baseEntryId || !fieldRow.theirsEntryId || !fieldRow.preMergeLocalEntryId) return null;
  const byId = new Map(issueFieldHistory(issue, fieldRow.field).map(h => [h.id, h]));
  const baseEntry = byId.get(fieldRow.baseEntryId);
  const localEntry = byId.get(fieldRow.preMergeLocalEntryId);
  const theirsEntry = byId.get(fieldRow.theirsEntryId);
  if (!baseEntry || !localEntry || !theirsEntry) return null;
  const info = sourceInfo || {};
  const markers = conflictMarkerLines(
    localEntry.actor || 'unknown',
    info.exported_by || info.exportedBy || 'unknown',
    info.exported_at || info.exportedAt || null,
    { sigState: info.sig_state || info.sigState || 'unsigned' }
  );
  const { segments, hasConflict } = diff3Merge(baseEntry.value || '', localEntry.value || '', theirsEntry.value || '', markers);
  return { hasConflict, lines: segments };
}

// Whether a past merge log record still needs a human's attention -- the
// Merge History section's own badge condition (tracker #124, 5c3051e9).
// Deliberately narrow: a badge appears only for something genuinely
// unresolved, never just because a merge happened at all -- a signature
// that never got a trust decision (still 'changed'/'damaged'), or a
// prose field that still literally carries unresolved conflict markers
// in its CURRENT value (checked live against issuesById, not the merge
// log's own frozen field list -- a field the person already resolved by
// hand stops flagging automatically).
function mergeRecordNeedsAttention(record, issuesById) {
  if (record.source && (record.source.sig_state === 'changed' || record.source.sig_state === 'damaged')) return true;
  return (record.issues || []).some(issueSummary => {
    const issue = issuesById[issueSummary.id];
    if (!issue || !issue.values) return false;
    return issueSummary.fields.some(f => f.markers && typeof issue.values[f.field] === 'string' && hasUnresolvedMergeMarkers(issue.values[f.field]));
  });
}

// The full pure half of a merge: pairs up local issues with their
// incoming counterpart (via mergeIssuePair) and folds in whichever
// incoming issues are genuinely new (not present locally at all),
// carrying each one's own real history over as-is -- no synthetic
// "merged in" annotation stamped on top of it. A pulled/merged issue's
// provenance is already fully explained by its own history; adding a
// local note on top of every one of them (there can be hundreds, on a
// first connect to an existing project) is noise, not signal.
// inboundInfo (tracker #123, d100c705): {exportedBy, exportedAt,
// provenance} describing the incoming export transaction, threaded down
// into computeMergeProseEntries so a conflict marker can name the real
// sender. Optional -- every existing caller passing only 3 args keeps
// working unchanged (falls back to "unknown"/"unsigned" markers), which
// matters for merge call sites with no real envelope (e.g. a GitHub-
// sync-driven merge, which was never part of this feature's scope).
function computeIssueMerge(localIssues, parsedIssues, fieldDefs, inboundInfo) {
  const localById = new Map(localIssues.map(i => [i.id, i]));
  const mergedIssues = [];
  const notices = {};
  const proseMergeEntries = {};
  const mergeIssueSummaries = [];
  for (const localIssue of localIssues) {
    const incomingIssue = parsedIssues.find(i => i.id === localIssue.id);
    if (!incomingIssue) { mergedIssues.push(localIssue); continue; }
    const { mergedIssue, overlappingFields, touchedFields } = mergeIssuePair(localIssue, incomingIssue, fieldDefs);
    mergedIssues.push(mergedIssue);
    if (overlappingFields.length) notices[localIssue.id] = overlappingFields;
    const entries = computeMergeProseEntries(localIssue, incomingIssue, fieldDefs, inboundInfo);
    if (entries.length) proseMergeEntries[localIssue.id] = entries;
    if (touchedFields.length || entries.length) {
      mergeIssueSummaries.push(buildMergeIssueSummary(localIssue.id, localIssue, incomingIssue, touchedFields, entries, fieldDefs));
    }
  }
  // No more `num` generation here -- format v2 drops it entirely (it was
  // never stable/portable across devices anyway; see docs/FORMAT_V2.md).
  for (const incomingIssue of parsedIssues) {
    if (localById.has(incomingIssue.id)) continue;
    mergedIssues.push({
      id: incomingIssue.id, fieldRefs: incomingIssue.fieldRefs || {}, fieldLoading: {},
      values: incomingIssue.values || {}, fields: incomingIssue.fields || {}
    });
  }
  return { mergedIssues, notices, proseMergeEntries, mergeIssueSummaries };
}
// True if applying this computed merge would land anything at all --
// tracker #124 (5c3051e9)'s own gate needs this to know when to disable
// "Merge update" and say so, rather than mergeIssueSummaries.length
// alone, which misses two real cases: a genuinely NEW issue that didn't
// exist locally before (computeIssueMerge's own second loop pushes it
// straight into mergedIssues, no summary entry -- there was never a
// local counterpart to diff touchedFields against), and a comment-only
// change (comment-stream fields are deliberately excluded from
// touchedFields/mergeIssueSummaries -- see mergeIssuePair's own comment
// -- "never contested on merge, only ever unioned", so a bare entry-
// count check per field is the only thing left that would catch one).
function mergeHasRealChanges(localIssues, computed) {
  if ((computed.mergeIssueSummaries || []).length) return true;
  if (computed.notesChanged) return true;
  if (computed.commentsChanged) return true;
  if (computed.fieldsChanged) return true;
  const localById = new Map((localIssues || []).map(i => [i.id, i]));
  for (const mi of (computed.mergedIssues || [])) {
    const local = localById.get(mi.id);
    if (!local) return true; // a genuinely new issue
    const fieldIds = new Set([...Object.keys(mi.fields || {}), ...Object.keys(local.fields || {})]);
    for (const colId of fieldIds) {
      const mergedHistory = (mi.fields[colId] && mi.fields[colId].history) || [];
      const localHistory = (local.fields[colId] && local.fields[colId].history) || [];
      if (mergedHistory.length !== localHistory.length) return true;
      if (redactedCount(mergedHistory) !== redactedCount(localHistory)) return true;
    }
  }
  return false;
}
// Stale values a merge would CREATE (tracker d678c744, design I): per
// select/multiselect field, the issues holding a stale option id after
// the merge that didn't hold one in that field before. Computed live
// from the pending merge -- never stored, never logged. mergedIssues'
// values are re-derived against mergedFieldDefs, so coercion against
// the merged definition applies (a coerced value isn't stale).
function computeMergeStaleWarnings(localIssues, localFieldDefs, mergedIssues, mergedFieldDefs) {
  const staleIdsOf = (def, v) => (Array.isArray(v) ? v : [v]).filter(x => isStaleOptionId(def, x));
  const localById = new Map((localIssues || []).map(i => [i.id, i]));
  const out = [];
  for (const colId in (mergedFieldDefs || {})) {
    const def = mergedFieldDefs[colId];
    if (!def || (def.type !== 'select' && def.type !== 'multiselect')) continue;
    const localDef = (localFieldDefs || {})[colId];
    const rows = [];
    const names = [];
    let allWereLocalOptions = true;
    for (const merged of (mergedIssues || [])) {
      if (!merged || merged.deleted) continue;
      let after;
      try { after = deriveIssueValues(merged, mergedFieldDefs)[colId]; } catch (e) { continue; }
      const staleAfter = staleIdsOf(def, after);
      if (!staleAfter.length) continue;
      const local = localById.get(merged.id);
      if (local && localDef && staleIdsOf(localDef, local.values && local.values[colId]).length) continue; // already stale: not re-warned
      const labels = staleAfter.map(x => staleOptionLabel(def, x));
      labels.forEach(n => { if (!names.includes(n)) names.push(n); });
      if (!staleAfter.every(x => localDef && (localDef.options || []).some(o => o.id === x))) allWereLocalOptions = false;
      rows.push({ id: merged.id, title: (merged.values && merged.values.title) || '', staleLabel: labels.join(', ') });
    }
    if (rows.length) out.push({ colId, fieldLabel: def.label || colId, count: rows.length, names, causeIsRemoval: allWereLocalOptions, issues: rows });
  }
  return out;
}
// The fieldDefs/projectHistory half of a merge -- independent of issues,
// only runs when the incoming file actually carries a 'fields' line (a
// pure issues-only paste has nothing to merge here). No ambient
// "localFieldDefs" parameter -- the merged field set comes entirely from
// the merged (unioned, already merge-safe) history, same as everything
// else this function touches. See deriveFieldDefs's own comment for why.
function computeFieldDefsMerge(localProjectHistory, parsedFields, parsedProjectHistory) {
  if (!parsedFields) return null;
  const mergedProjectHistory = unionByKey(localProjectHistory, parsedProjectHistory || [], h => entryKey(h));
  const mergedFieldDefs = deriveFieldDefs(mergedProjectHistory);
  return { mergedProjectHistory, mergedFieldDefs };
}
// The pure half of logDerivedChanges: which rule-bound fields actually
// changed value on this issue, and what the resulting history entry
// should say. Committing each entry (needs identity + signing) stays the
// caller's job, same split as every other write path.
// excludeColId: the field (if any) that THIS SAME commit just wrote
// directly -- a manual edit, a fresh paste/link, a refresh of that one
// field's own link. That field's own change is already accounted for by
// its own dedicated history entry; without excluding it here, comparing
// beforeValues against the now-already-written issue would see the same
// change again and mislabel it as a rule-derived one -- which, for a
// field that's ALSO independently bound, immediately re-locks it right
// after the user's own override (fieldLocalBindState's own local record
// would read the re-derived entry as 'bound' again, letting a routine
// resettle silently reapply right over the override) or wipes/
// misattributes a plain linked field's own fieldRef. Left unset for callers with no single
// field to exclude (a cross-project merge, a schema-wide recompute).
// beforeFieldRefs, when given, is a TRUE pre-settle snapshot (parallel to
// beforeValues, captured the same way -- before any mutation this commit
// makes) of each colId's own fieldRef. Needed because `issue` here is
// otherwise the ONLY source for "before": by the time this runs, the
// caller's own settleLinkedRules pass has typically already patched
// issue.fieldRefs in place, so reading beforeFieldRef off `issue` itself
// trivially always matches a fresh recompute on that SAME (already-
// patched) object -- real for every caller that doesn't pass this,
// unchanged from before. Omitting it (undefined) preserves that exact
// prior behavior.
function computeDerivedChangeEntries(issue, beforeValues, fieldDefs, excludeColId, beforeFieldRefs) {
  const entries = [];
  for (const colId in fieldDefs) {
    if (colId === excludeColId) continue;
    const def = fieldDefs[colId];
    if (!def.linkedSourceId) continue;
    const before = beforeValues[colId];
    const after = issue.values[colId];
    const valueChanged = JSON.stringify(before === undefined ? null : before) !== JSON.stringify(after === undefined ? null : after);
    // Tracker issue #66 (bfdbe595), Part 2: a "copy field X" bound row
    // carries X's own real fieldRef along with its value -- copied here
    // via commitSignedEntry's normal fieldRef param, so it lands in real
    // signed history and therefore in issue.fieldRefs (deriveIssueFieldRefs),
    // exactly like a link a person pasted in directly. Any OTHER field
    // bound with this one as its own linkedSourceId can then read
    // source.github/source.jira/etc. from it for real, not just matching
    // text. null for every other bound field type/mode, unaffected.
    const beforeFieldRef = (beforeFieldRefs ? beforeFieldRefs[colId] : (issue.fieldRefs && issue.fieldRefs[colId])) || null;
    // computeBoundFieldRef only ever manages a fieldRef for a ROW-BASED
    // "copy field" rule -- it returns null for a hand-written rule
    // unconditionally, regardless of whether this field ALSO carries its
    // own independent, directly-pasted/refreshed real link (an issue-
    // type field with a hand-written VALUE rule can still be linked
    // directly, same as any other issue-type field). Treating that null
    // as "the rule says clear it" wiped out a real, independently-
    // maintained fieldRef on every single derived recompute -- found
    // live: pasting a link into such a field, or even just editing any
    // OTHER field on the same issue, silently erased it permanently.
    // Only a row-based rule's computed fieldRef is ever authoritative
    // here; anything else leaves whatever's already there untouched.
    const isRowBasedRule = Array.isArray(def.ruleRows);
    // Live-reported bug: computeBoundFieldRef can transiently return null
    // even for a genuinely still-matching row (its own linked SOURCE
    // field momentarily reads as unlinked -- e.g. mid-settle, or any
    // caller that hasn't yet run a settle pass on `issue` at all) --
    // treating that bare null as authoritative the same way a REAL
    // "condition no longer matches" null is would silently overwrite a
    // perfectly good, already-persisted fieldRef with null the next time
    // ANYTHING on this issue got committed, permanently losing the link
    // (its displayed text would still look right -- the VALUE-level copy
    // has its own, separate non-clobbering guard -- only the pill/
    // resolved-link rendering would vanish, exactly as reported: looks
    // like plain text until a manual re-settle happens to fix it in
    // memory, a fix that itself can never stick for the same reason).
    // Mirrors settleLinkedRules' own `if (newRef)` guard: a fresh, real
    // (non-null) recompute always wins (the upgrade case this exists
    // for), but a null recompute never downgrades an existing real ref
    // -- it falls back to whatever was already persisted.
    const freshFieldRef = isRowBasedRule ? computeBoundFieldRef(issue, def) : null;
    const fieldRef = isRowBasedRule ? (freshFieldRef || beforeFieldRef) : beforeFieldRef;
    // A copy-field's own fieldRef can go stale even when its copied VALUE
    // doesn't change (e.g. refreshing the source Jira/GitHub issue changes
    // its metadata shape -- tracker #112's trimming -- but not its title).
    // Re-persist whenever the copied ref itself moved too, not just the
    // value, so a source refresh always propagates through the copy.
    const hasFieldRefRelationship = isRowBasedRule && (fieldRef !== null || beforeFieldRef !== null);
    const fieldRefChanged = hasFieldRefRelationship && JSON.stringify(fieldRef) !== JSON.stringify(beforeFieldRef);
    if (!valueChanged && !fieldRefChanged) continue;
    const displayVal = displayValueForHistory(def, after);
    // Deliberately no "(derived from state of X in column Y)" suffix any
    // more -- that named an external system/field to anyone reading raw
    // history, which is exactly the provenance leak this redesign
    // removes. The entry now reads the same shape a manual edit's own
    // text would (see commitFieldValue's own text generation); "was this
    // derived, and from where" is tracked purely locally now (see
    // LOCAL_DERIVED_ENTRY_IDS_KEY / fieldLocalBindState above), never in
    // the exported/signed text itself. srcLabel is no longer used here.
    entries.push({ colId, text: (def.label || colId) + ' set to ' + displayVal, value: after, fieldRef });
  }
  return entries;
}

// GitHub Contents-API sync mechanics. repo is always "owner/repo"; token/
// fetchImpl/target are always explicit params, never read from state.
function buildGithubContentsUrl(repo, path, branch) {
  const p = (path || 'tracker.jsonl').trim();
  const b = (branch || '').trim();
  const encodedPath = p.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  return 'https://api.github.com/repos/' + repo + '/contents/' + encodedPath + (b ? '?ref=' + encodeURIComponent(b) : '');
}
function buildGithubContentsHeaders(token, hasBody) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (hasBody) headers['Content-Type'] = 'application/json';
  return headers;
}
// ---------------------------------------------------------------------
// Local and connected projects (tracker bdcbd665 and its siblings; design
// handoff design_handoff_local_connected.zip). A project is either LOCAL
// (lives only in this app; changes travel as files) or CONNECTED to
// exactly one remote (a GitHub repo, a Matrix room or a WebDAV store).
// Vocabulary matters here: never "linked" (bound fields, signing devices
// and issue links already use it) and never "sync".
// ---------------------------------------------------------------------

// Every history entry, comment and project-level entry carries a unique
// id and is append-only (deletes and redactions are tombstones that keep
// the id), so a plain count is a faithful "how many changes" measure:
// the difference between two counts is the number of changes made (or
// received) in between. Used for "N changes since export" on local
// projects and "N waiting" on connected ones.
function countChangeEntries({ issues, projectHistory, projectComments }) {
  let n = 0;
  for (const iss of issues || []) {
    // Format v2: every field's entries (comment streams included) live in
    // issue.fields[fieldId].history.
    const fields = iss.fields || {};
    for (const k of Object.keys(fields)) n += ((fields[k] && fields[k].history) || []).length;
  }
  n += (projectHistory || []).length;
  n += (projectComments || []).length;
  return n;
}

// Cut a long remote name in the middle, keeping both ends readable
// ("lampholder/…/tracker"). The full name lives in the details popover.
function middleTruncate(text, max) {
  const str = String(text || '');
  if (!max || str.length <= max) return str;
  const keep = max - 1;
  const head = Math.ceil(keep / 2);
  const tail = Math.floor(keep / 2);
  return str.slice(0, head) + '…' + str.slice(str.length - tail);
}

function formatCountdown(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function pluralChanges(n) {
  return n + ' change' + (n === 1 ? '' : 's');
}

// The mark for each kind of remote (design_handoff_chip_update, tracker
// 78366637): the service's own mark for GitHub and Matrix, generic shapes
// for WebDAV and local, and a generic git mark for any other git host.
// One mapping, used by the chip, the switcher, the details and "Where
// this project lives" alike.
function remoteMark(kind) {
  return { github: 'github', room: 'matrix', webdav: 'webdav', git: 'git', local: 'laptop' }[kind] || 'laptop';
}

// The chip's look, from where a project lives and how that's going. One
// pure function so every state in the handoffs' tables (21a, 21q) is
// unit-testable without a browser.
//   remote: { kind: 'local' | 'github' | 'room' | 'webdav' | 'git', name }
//   state:  'ok' | 'writing' | 'pending' | 'unreachable' | 'no-access'
//           | 'paused' | 'read-only' | 'waiting-keys'
// Returns the full size ({ icon, label, suffix, undo, spinner, lock }),
// the compact size ({ compactLabel, compactUndo, compactSpinner,
// compactLock }) and the icon-only badge ({ badge: { kind, text } }),
// plus tone ('quiet' | 'amber' | 'red' | 'grey') and fullText, the
// tooltip and accessible name at every size. The icon is always the
// remote's own mark: a problem never replaces it (state shows by colour,
// words and the badge).
function remoteChipModel({ remote, state, waitingCount, pendingSeconds, pendingFraction, changesSinceExport, maxNameLength }) {
  const kind = (remote && remote.kind) || 'local';
  const icon = remoteMark(kind);
  const base = { icon, tone: 'quiet', undo: false, spinner: false, lock: false, compactLabel: '', compactUndo: false, compactSpinner: false, compactLock: false, badge: null };
  const finish = m => ({ ...m, fullText: m.label + (m.suffix ? ' · ' + m.suffix : '') });
  if (kind === 'local') {
    const n = changesSinceExport > 0 ? changesSinceExport : 0;
    return finish({
      ...base, label: 'Local',
      suffix: n ? pluralChanges(n) + ' since export' : '',
      compactLabel: n ? n + ' unsent' : 'Local',
      badge: n ? { kind: 'count', text: String(n) } : null
    });
  }
  const label = middleTruncate((remote && remote.name) || '', maxNameLength || 28);
  const m = { ...base, label, suffix: '' };
  const waiting = waitingCount > 0 ? waitingCount + ' waiting' : '';
  switch (state) {
    case 'writing':
      return finish({ ...m, spinner: true, compactSpinner: true, badge: { kind: 'spin', text: '' } });
    case 'pending':
      return finish({ ...m, suffix: 'Writing in ' + formatCountdown(pendingSeconds || 0), undo: true, compactUndo: true,
        badge: { kind: 'ring', text: '', fraction: Math.max(0, Math.min(1, pendingFraction == null ? 1 : pendingFraction)) } });
    case 'unreachable':
      return finish({ ...m, tone: 'amber', suffix: waiting || 'Can’t reach', compactLabel: waiting || 'Can’t reach',
        badge: waitingCount > 0 ? { kind: 'count', text: String(waitingCount) } : { kind: 'alert', text: '!' } });
    case 'no-access':
      return finish({ ...m, tone: 'red', suffix: 'No access', compactLabel: 'No access', badge: { kind: 'alert', text: '!' } });
    case 'paused':
      return finish({ ...m, tone: 'amber', suffix: 'Paused · new member', compactLabel: 'Paused', badge: { kind: 'pause', text: '' } });
    case 'read-only':
      return finish({ ...m, suffix: 'Read-only', lock: true, compactLock: true, badge: { kind: 'lock', text: '' } });
    case 'waiting-keys':
      return finish({ ...m, tone: 'grey', suffix: 'Waiting for keys', compactLabel: 'Keys…', badge: { kind: 'dots', text: '…' } });
    default:
      return finish(m);
  }
}

// ---------------------------------------------------------------------
// One sync engine for every remote (tracker 6d5ce852, step 2).
//
// A connected project keeps one of these. It decides when to read the
// remote and when to write it -- the deliberate write delay with Undo,
// connecting before the first write, one connect at a time, retrying when
// the remote can't be reached but never when access is lost, re-reading
// and retrying after a conflict -- and reports one state the chip, the
// switcher and the quit check all read. It knows nothing about GitHub,
// Matrix or the page: the remote and the project are both passed in.
//
//   remote: { kind, name,
//     pull({ version, etag, conditional }) -> { status: 'ok' | 'not-found'
//       | 'not-modified' | 'unauthorized' | 'error', text, version, etag,
//       unreachable, noAccess, message }
//     push({ text, version, squash }) -> { status: 'ok' | 'conflict'
//       | 'unauthorized' | 'error', version, unreachable, noAccess, message } }
//   project: {
//     body()          the records as they'd be written now (no header),
//                     to tell "changed since the last write" cheaply
//     file()          async: the full file to write (header + records)
//     merge(text)     async: fold a remote file into the project
//     snapshot()      what to put back on Undo all
//     restore(snap)   put it back
//     entryCount(), fileEntryCount(text)   for "N waiting"
//     bodyOf(text)    optional: a remote file's records in body() form, so
//                     a read that matches what's here needs no write
//     paused()        optional: true while writes should wait (a hidden
//                     tab); localChanged() is called again when it ends }
//   clock: { now, setTimeout, clearTimeout }    (injectable for tests)
//   onState(state)  called whenever the state changes
//
// state: { status: 'idle' | 'connecting' | 'writing' | 'ok' | 'error',
//   errorKind: '' | 'unreachable' | 'no-access' | 'other', message,
//   tokenRejected, writeDeadline (ms or null), lastWrittenAt, waiting }
// ---------------------------------------------------------------------
function createProjectSync({ remote, project, clock, writeDelayMs, retryMs, onState }) {
  const c = clock || { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: t => clearTimeout(t) };
  const MAX_CONFLICT_RETRIES = 3;
  let state = { status: 'idle', errorKind: '', message: '', tokenRejected: false, writeDeadline: null, lastWrittenAt: null, waiting: 0 };
  let version = null;          // what the remote last held (GitHub: the file's blob sha)
  let etag = null;             // for cheap "has it changed?" reads
  let writtenBody = null;      // the records as last written or read
  let written = null;          // { snapshot, count } -- what Undo all restores, and where "waiting" counts from
  let scheduledBody = null;    // the records a pending write was armed for
  let writeTimer = null;
  let retryTimer = null;
  let connecting = 0;
  let squashNext = false;
  let stopped = false;
  let pollAgain = false;       // a poll asked for mid-read or mid-write runs once it's done
  const paused = () => !!(project.paused && project.paused());
  function afterBusy() {
    if (pollAgain && !stopped) { pollAgain = false; poll(); }
  }

  function set(patch) {
    state = { ...state, ...patch };
    state.waiting = waitingCount();
    if (onState) onState(state);
  }
  function waitingCount() {
    if (!written) return 0;
    return Math.max(0, project.entryCount() - written.count);
  }
  function remember(count) {
    written = { snapshot: project.snapshot(), count: count == null ? project.entryCount() : count };
  }
  function failed(result, fallback) {
    if (result && result.status === 'unauthorized') {
      return { status: 'error', errorKind: 'no-access', tokenRejected: true, message: 'The remote rejected the credential -- it may have expired or been revoked.' };
    }
    const errorKind = result && result.noAccess ? 'no-access' : (result && result.unreachable ? 'unreachable' : 'other');
    return { status: 'error', errorKind, tokenRejected: false, message: (result && result.message) || fallback || 'Sync failed' };
  }
  function clearWriteTimer() {
    if (writeTimer) { c.clearTimeout(writeTimer); writeTimer = null; }
    scheduledBody = null;
    if (state.writeDeadline) set({ writeDeadline: null });
  }
  function scheduleRetry() {
    if (retryTimer || stopped) return;
    retryTimer = c.setTimeout(() => { retryTimer = null; if (state.status === 'error' && state.errorKind === 'unreachable') connect(); }, retryMs);
  }
  function cancelRetry() {
    if (retryTimer) { c.clearTimeout(retryTimer); retryTimer = null; }
  }

  // Read the remote and fold it in. A remote with nothing yet means this
  // project is the first: write it straight away.
  async function connect(opts) {
    if (stopped) return;
    if (connecting && !(opts && opts.force)) return;
    connecting++;
    try {
      cancelRetry();
      set({ status: 'connecting', errorKind: '', message: '' });
      const result = await remote.pull({ version, etag });
      if (stopped) return;
      if (result.status === 'not-found') { await write(); return; }
      if (result.status !== 'ok') {
        set(failed(result, 'Couldn’t read the remote'));
        if (state.errorKind === 'unreachable') scheduleRetry();
        return;
      }
      etag = result.etag || null;
      version = result.version || null;
      await project.merge(result.text);
      if (stopped) return;
      if (project.bodyOf) writtenBody = project.bodyOf(result.text);
      remember(project.fileEntryCount(result.text));
      set({ status: 'ok', errorKind: '', message: '', tokenRejected: false, lastWrittenAt: c.now() });
    } catch (e) {
      set(failed(null, e && e.message));
    } finally {
      connecting--;
      afterBusy();
    }
  }

  // A cheap, quiet check for someone else's write. Nothing changes on
  // screen unless the remote really moved; a failure here is silent (the
  // next check tries again).
  async function poll() {
    if (stopped || paused() || state.status === 'idle') return;
    // Someone else's change mustn't be lost because we were busy: look
    // again as soon as the read or write in progress finishes.
    if (connecting || state.status === 'writing') { pollAgain = true; return; }
    if (state.status === 'error') return;
    let result;
    try { result = await remote.pull({ version, etag, conditional: true }); } catch (e) { return; }
    if (stopped || result.status !== 'ok') return;
    etag = result.etag || etag;
    if (result.version && result.version === version) return;
    version = result.version || version;
    const hadWaiting = waitingCount() > 0;
    await project.merge(result.text);
    if (stopped) return;
    if (!hadWaiting && project.bodyOf) writtenBody = project.bodyOf(result.text);
    // Someone else's changes are already in the remote: they mustn't count
    // as waiting, or be taken back by Undo all. Re-based only when nothing
    // of ours was waiting, or ours would vanish from the count.
    if (!hadWaiting) remember();
    set({ lastWrittenAt: c.now() });
  }

  async function write(depth) {
    if (stopped) return;
    clearWriteTimer();
    const body = project.body();
    const snap = project.snapshot();
    const count = project.entryCount();
    set({ status: 'writing', errorKind: '', message: '' });
    let result;
    try {
      result = await remote.push({ text: await project.file(), version, squash: squashNext });
    } catch (e) {
      result = { status: 'error', message: e && e.message, unreachable: true };
    }
    if (stopped) return;
    if (result.status === 'conflict') {
      await connect({ force: true });
      const n = (depth || 0) + 1;
      if (n <= MAX_CONFLICT_RETRIES && state.status !== 'error' && project.body() !== writtenBody) await write(n);
      return;
    }
    if (result.status !== 'ok') {
      set(failed(result, 'Couldn’t write to the remote'));
      if (state.errorKind === 'unreachable') scheduleRetry();
      return;
    }
    version = result.version || version;
    writtenBody = body;
    squashNext = false;
    written = { snapshot: snap, count };
    set({ status: 'ok', errorKind: '', message: '', tokenRejected: false, lastWrittenAt: c.now() });
    afterBusy();
  }

  // The project changed here. Arm the delayed write -- re-armed only by a
  // real change, so a re-render with nothing new never pushes it back.
  function localChanged() {
    if (stopped || paused()) return;
    if (state.status === 'idle') { connect(); return; }
    if (state.status === 'connecting' || state.status === 'writing') return;
    if (state.status === 'error' && state.errorKind === 'no-access') return;
    const body = project.body();
    if (body === writtenBody) { clearWriteTimer(); return; }
    if (writeTimer && body === scheduledBody) return;
    if (writeTimer) c.clearTimeout(writeTimer);
    scheduledBody = body;
    const deadline = c.now() + writeDelayMs;
    writeTimer = c.setTimeout(() => {
      writeTimer = null; scheduledBody = null; set({ writeDeadline: null });
      if (paused()) return; // re-armed by localChanged() once writes may go ahead
      if (state.status === 'connecting' || state.status === 'writing') { localChanged(); return; }
      return write();
    }, writeDelayMs);
    set({ writeDeadline: deadline });
  }

  return {
    connect, poll, localChanged,
    writeNow: () => write(),
    // "Remove from history...": the next write replaces the remote's
    // history with a single version (file remotes that support it).
    squashNextWrite() { squashNext = true; },
    // Undo all: back to what the remote last held; nothing pending.
    undo() {
      clearWriteTimer();
      if (written) project.restore(written.snapshot);
      set({});
    },
    retryNow: () => connect(),
    waitingCount,
    // What the remote last held, for "was this ever written?" questions.
    writtenSnapshot: () => (written ? written.snapshot : null),
    hasUnwritten: () => !!writeTimer || state.status === 'writing' || waitingCount() > 0,
    getState: () => state,
    stop() { stopped = true; clearWriteTimer(); cancelRetry(); }
  };
}


// A failed GitHub call, classified for the "where this project lives"
// chip (tracker bdcbd665): a network failure or a 5xx is "can't reach" --
// retrying will fix it; a 403/404 means the repo is gone, renamed or no
// longer writable with this token -- "lost access" (b55803cc's sibling
// #17), where retrying never helps.
function githubCallError(r) {
  const status = r && r.status;
  return {
    status: 'error',
    message: (r && r.networkError) || ('GitHub returned ' + status),
    unreachable: !!(r && r.networkError) || (typeof status === 'number' && status >= 500) || status === 429,
    noAccess: status === 403 || status === 404
  };
}
function buildGithubCommitMessage(issueCount) {
  return 'Update via Git-native Tracker: ' + issueCount + ' issue' + (issueCount === 1 ? '' : 's');
}
// Generalizes both a plain "connect" GET (no etag) and a conditional
// poll GET (etag set -> a 304 comes back as 'not-modified', free against
// rate limits). Never throws -- network/parse failures come back as
// {status:'error'} for the caller to handle however fits that call site.
//
// Uses Accept: raw, not the default JSON+base64-wrapped response
// buildGithubContentsHeaders builds -- confirmed live (tracker f6b39bf0):
// GitHub's Contents API caps inline base64 content at 1MB; past that it
// still replies 200 but with content:"" and encoding:"none", which read
// as "this file is empty" everywhere downstream, silently. The raw
// Accept header returns the file's real bytes directly regardless of
// size (confirmed against a real 1MB+ file). The blob's own sha still
// comes back for free, in the ETag header (GitHub documents the raw
// Contents API's ETag as the blob sha, quoted) -- no second request
// needed to recover it, and it's the exact same value the old
// data.sha-from-JSON path used to return.
async function pullGithubFile({ fetchImpl, repo, path, branch, token, etag }) {
  const headers = { Accept: 'application/vnd.github.v3.raw' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (etag) headers['If-None-Match'] = etag;
  let res;
  try {
    res = await fetchImpl(buildGithubContentsUrl(repo, path, branch), { headers });
  } catch (e) {
    return { status: 'error', message: e.message, unreachable: true };
  }
  if (res.status === 304) return { status: 'not-modified' };
  if (res.status === 404) return { status: 'not-found' };
  // Same real distinction probeGithubRepoAccess already draws for the
  // connect-remote-repo picker (tracker 1e557816, Commit 4) -- a bad/
  // expired/revoked credential is a different, actionable situation
  // from a generic failure, worth its own caller-visible status rather
  // than folding into 'error'.
  if (res.status === 401) return { status: 'unauthorized' };
  if (!res.ok) return githubCallError({ status: res.status });
  const newEtag = res.headers.get('ETag') || null;
  const sha = newEtag ? newEtag.replace(/^W\//, '').replace(/^"|"$/g, '') : null;
  let text;
  try { text = await res.text(); } catch (e) { return { status: 'error', message: 'Invalid response from GitHub' }; }
  return { status: 'ok', text, sha, etag: newEtag };
}
// sha, if given, makes this a conditional write (GitHub itself rejects
// with {status:'conflict'} if the file's own blob moved under us; it's
// never silently overwritten). Omit sha to create a new file.
//
// Rewritten onto the Git Data API (tracker f6b39bf0, live-reported): the
// Contents API's PUT side (the old implementation) has the exact same
// ~1MB cap as its GET side, with no raw-Accept-header equivalent for
// writes -- past that size, landing a change needs the heavier but
// uncapped blob -> tree -> commit -> ref sequence every git host's API
// supports this way (GitHub's own blob-creation endpoint is good for
// up to 100MB, comfortably past anything this file needs for a long
// while). base_tree makes GitHub merge our one changed path into
// everything else already in the tree automatically -- no need to fetch
// or reconstruct the rest of it ourselves, even for a path nested in
// subdirectories.
async function pushGithubFile({ fetchImpl, repo, path, branch, token, text, sha, commitMessage, authorName, authorEmail, singleCommit }) {
  const jsonHeaders = { Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
  if (token) jsonHeaders.Authorization = 'Bearer ' + token;
  const base = 'https://api.github.com/repos/' + repo;
  const call = async (method, url, body) => {
    let res;
    try {
      res = await fetchImpl(url, { method, headers: jsonHeaders, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      return { ok: false, networkError: e.message };
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* a successful ref update may have no body */ }
    return { ok: res.ok, status: res.status, data };
  };

  let resolvedBranch = (branch || '').trim();
  if (!resolvedBranch) {
    const repoRes = await call('GET', base);
    if (repoRes.status === 401) return { status: 'unauthorized' };
    if (!repoRes.ok) return githubCallError(repoRes);
    resolvedBranch = repoRes.data.default_branch;
  }

  // Where the branch currently points, and whether this exact file's blob
  // still matches what the caller last saw -- checked BEFORE writing
  // anything, so a real conflict is caught here rather than mid-way
  // through creating objects nothing ends up pointing at. 404/409 here
  // means a genuinely brand new repo/branch with zero commits yet --
  // GitHub's real signal for that case, not a failure to paper over --
  // handled below as the very first commit, with no parent and nothing to
  // merge into.
  //
  // This file-existence check runs UNCONDITIONALLY now, not just `if
  // (sha)` -- a live incident (2026-09-28) confirmed a real, serious gap
  // in the old `if (sha)` gating: a caller with no sha at all (never
  // successfully pulled this exact file -- e.g. right after a user
  // switches to a newly-configured repo, before anything has re-verified
  // against it) skipped this check entirely and fell straight through to
  // an unconditional overwrite of whatever tree currently exists at
  // `path`. A push that landed with no sha silently clobbered real
  // content another writer had put there moments earlier, with no
  // conflict reported and no error surfaced -- "I've never seen this
  // file" was being treated as "it doesn't exist", when it must mean "go
  // check first". A missing sha is now treated exactly like a mismatched
  // one: if the file exists, that's a conflict, full stop -- the caller
  // needs to pull first, not assume.
  const commitRes = await call('GET', base + '/commits/' + encodeURIComponent(resolvedBranch));
  let parentCommitSha = null;
  let baseTreeSha = null;
  if (commitRes.ok) {
    parentCommitSha = commitRes.data.sha;
    baseTreeSha = commitRes.data.commit.tree.sha;
    const fileRes = await call('GET', buildGithubContentsUrl(repo, path, resolvedBranch));
    if (fileRes.ok && fileRes.data) {
      if (!sha || fileRes.data.sha !== sha) return { status: 'conflict' };
    } else if (fileRes.status === 401) {
      // A rejected token, same as everywhere else in this sequence -- a
      // generic error here used to overwrite connect's clear "GitHub
      // rejected this token" message with "GitHub returned 401".
      return { status: 'unauthorized' };
    } else if (!fileRes.ok && fileRes.status !== 404) {
      return githubCallError(fileRes);
    }
  } else if (commitRes.status === 401) {
    // The earliest authenticated call in this whole sequence -- if the
    // credential is bad, it fails here, consistently, every time; a
    // later call (blob/tree/commit/ref creation) would only ever see
    // the exact same 401 with the exact same cause, so this is the one
    // place worth distinguishing it from a generic error.
    return { status: 'unauthorized' };
  } else if (commitRes.status === 404 || commitRes.status === 409) {
    // A genuinely empty repo/branch (zero commits) can't be bootstrapped
    // through the Git Data API at all -- confirmed live against a real,
    // brand-new GitHub repo: POST /git/blobs itself returns 409 "Git
    // Repository is empty." with no base commit to hang objects off of,
    // not just the /commits lookup above. The Contents API's own PUT
    // doesn't have this restriction (it's how GitHub's own UI creates a
    // repo's first file) and is the documented way to create the very
    // first commit; fall back to it for this one bootstrap case only.
    // Ordinary 1MB inline-content limit applies here (unlikely to matter
    // for a genuinely first commit) -- every push after this one goes
    // through the normal Git Data API path below, uncapped.
    // No branch on this URL -- unlike a GET's `?ref=`, the Contents API's
    // PUT takes the target branch from the body's own `branch` field.
    const bootstrapRes = await call('PUT', buildGithubContentsUrl(repo, path, null), {
      message: commitMessage, content: base64FromText(text),
      branch: resolvedBranch, committer: { name: authorName, email: authorEmail || 'unknown@example.invalid' }
    });
    if (!bootstrapRes.ok) return githubCallError(bootstrapRes);
    return { status: 'ok', sha: bootstrapRes.data.content.sha };
  } else {
    return githubCallError(commitRes);
  }

  const blobRes = await call('POST', base + '/git/blobs', { content: text, encoding: 'utf-8' });
  if (!blobRes.ok) return githubCallError(blobRes);
  const blobSha = blobRes.data.sha;

  const treeBody = { tree: [{ path, mode: '100644', type: 'blob', sha: blobSha }] };
  if (baseTreeSha) treeBody.base_tree = baseTreeSha;
  const treeRes = await call('POST', base + '/git/trees', treeBody);
  if (!treeRes.ok) return githubCallError(treeRes);

  const commitBody = { message: commitMessage, tree: treeRes.data.sha, author: { name: authorName, email: authorEmail || 'unknown@example.invalid' } };
  // Single-commit mode (tracker bf63e3c0): the new commit has no parent
  // and replaces the branch outright, so the branch holds one commit and
  // old versions drop out of its history. The file-sha check above still
  // guards against overwriting someone else's write.
  if (parentCommitSha && !singleCommit) commitBody.parents = [parentCommitSha];
  const newCommitRes = await call('POST', base + '/git/commits', commitBody);
  if (!newCommitRes.ok) return githubCallError(newCommitRes);
  const newCommitSha = newCommitRes.data.sha;

  // Fast-forward only (no force) when a parent already exists -- GitHub
  // itself rejects this with 409/422 if the branch moved since
  // parentCommitSha was read above, the same real race the old Contents
  // API's own conditional PUT guarded against, just at the ref level
  // instead of a single file's. A genuinely new branch/repo (no parent)
  // creates the ref outright instead of updating one that doesn't exist.
  const refRes = parentCommitSha
    ? await call('PATCH', base + '/git/refs/heads/' + encodeURIComponent(resolvedBranch), singleCommit ? { sha: newCommitSha, force: true } : { sha: newCommitSha })
    : await call('POST', base + '/git/refs', { ref: 'refs/heads/' + resolvedBranch, sha: newCommitSha });
  if (refRes.status === 409 || refRes.status === 422) return { status: 'conflict' };
  if (!refRes.ok) return githubCallError(refRes);

  return { status: 'ok', sha: blobSha };
}
// One request, with or without a token. GitHub returns 404 (not 403) for
// a private repo a token can't see, same as for one that doesn't exist
// at all, so both read as "refused" here; an unauthenticated 200 means
// the repo is public (no permissions object comes back without a token,
// so success alone is the signal).
async function probeGithubRepoAccess(owner, repo, token, fetchImpl) {
  try {
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetchImpl('https://api.github.com/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo), { headers, cache: 'no-store' });
    if (res.status === 401) return { status: 'refused', reason: 'expired' };
    if (res.status === 404) return { status: 'refused', reason: token ? 'not-a-member' : 'unknown' };
    if (!res.ok) return { status: 'refused', reason: 'unknown' };
    if (!token) return { status: 'read' };
    const data = await res.json();
    return { status: data.permissions && data.permissions.push ? 'write' : 'read' };
  } catch (e) {
    return { status: 'refused', reason: 'unknown' };
  }
}

// Deterministic, dependency-free low-poly triangulated-mesh background for
// the project header (tracker #83), seeded by the project's own id: the
// same project always regenerates the same mesh, different projects get
// different ones, with nothing stored. A jittered point grid is
// triangulated by splitting each grid cell into two triangles, each
// flat-shaded with the average of its own 3 vertex colors -- vertex colors
// come from interpolating across a per-seed two-color palette, plus a small
// per-point lightness jitter for texture. This is the same well-known
// low-poly-gradient technique the design handoff's own Trianglify
// reference is built on, reimplemented locally (no CDN dependency) since
// wigwag is a single-file, no-build-step, offline-capable app.
function headerMeshHash(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function headerMeshRng(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function headerMeshHexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function headerMeshRgbToHex(r, g, b) {
  const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
const HEADER_MESH_WIDTH = 1600;
const HEADER_MESH_HEIGHT = 160;
const HEADER_MESH_CELL_SIZE = 110;
const HEADER_MESH_VARIANCE = 0.85;
const HEADER_MESH_PALETTES = [
  ['#f6d9c4', '#5b2a86'], ['#bfe6fb', '#124b8f'], ['#cdebc9', '#1c5e2c'],
  ['#ffe2b0', '#c34a00'], ['#e7c3ee', '#5e1a80'], ['#fff2b0', '#a35a00'],
  ['#bfe9e2', '#0d5c52'], ['#f8c6da', '#94134f']
];
function computeHeaderMeshTriangles(seed) {
  const width = HEADER_MESH_WIDTH, height = HEADER_MESH_HEIGHT;
  const cellSize = HEADER_MESH_CELL_SIZE, variance = HEADER_MESH_VARIANCE;
  const rand = headerMeshRng(headerMeshHash(seed));
  const palette = HEADER_MESH_PALETTES[Math.floor(rand() * HEADER_MESH_PALETTES.length)];
  const [ar, ag, ab] = headerMeshHexToRgb(palette[0]);
  const [br, bg, bb] = headerMeshHexToRgb(palette[1]);
  const cols = Math.ceil(width / cellSize) + 1;
  const rows = Math.ceil(height / cellSize) + 1;
  const jitter = cellSize * variance * 0.5;
  const points = [];
  for (let j = 0; j < rows; j++) {
    const row = [];
    for (let i = 0; i < cols; i++) {
      const x = i * cellSize + (i > 0 && i < cols - 1 ? (rand() * 2 - 1) * jitter : 0);
      const y = j * cellSize + (j > 0 && j < rows - 1 ? (rand() * 2 - 1) * jitter : 0);
      const u = cols > 1 ? i / (cols - 1) : 0;
      const shade = 1 + (rand() * 2 - 1) * 0.12;
      row.push({ x, y, r: (ar + (br - ar) * u) * shade, g: (ag + (bg - ag) * u) * shade, b: (ab + (bb - ab) * u) * shade });
    }
    points.push(row);
  }
  const avgColor = (a, b, c) => headerMeshRgbToHex((a.r + b.r + c.r) / 3, (a.g + b.g + c.g) / 3, (a.b + b.b + c.b) / 3);
  const triangles = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const p00 = points[j][i], p10 = points[j][i + 1], p01 = points[j + 1][i], p11 = points[j + 1][i + 1];
      triangles.push({ points: [[p00.x, p00.y], [p10.x, p10.y], [p01.x, p01.y]], fill: avgColor(p00, p10, p01) });
      triangles.push({ points: [[p10.x, p10.y], [p11.x, p11.y], [p01.x, p01.y]], fill: avgColor(p10, p11, p01) });
    }
  }
  return { width, height, triangles };
}

// Design handoff (tracker #170/17836b9f, narrower_columns.zip): as a
// column is resized narrower, its header degrades in stages rather than
// just truncating -- pure function of (label, width) so the exact
// thresholds are unit-testable directly, same precedent as
// computeHeaderMeshTriangles above.
//
// Stage 1 (width >= 100): full label.
// Stage 2 (width < 100): label collapses to initials (first letter of
// each word, cased as-authored, capped at 3 letters) -- a single-word
// label, or one that's already all-caps, has no natural initials and is
// exempt (still ellipsis-truncated as normal, never further mangled).
// Stage 3 (width < combinedFitWidth - 6): the separate sort/filter icon
// trigger folds away entirely and the label itself becomes the click
// target. combinedFitWidth is sized off the (already-capped) initials'
// length, not the raw label, so a long single-word label that fell back
// to its full text doesn't blow the threshold out to its own length --
// it's still going to ellipsis in the badge regardless.
//
// The icon's opacity fades over a 6px window TRAILING (not leading) the
// stage-3 threshold: full opacity right up to combinedFitWidth-6, fully
// faded 6px further in. Its reserved layout box shrinks in lockstep with
// the fade (iconBoxWidth/iconBoxMarginLeft), not just at the very end --
// otherwise the label has less room than its final width throughout the
// fade, producing a visible truncate-then-untruncate flash.
function computeHeaderCompression(label, width) {
  label = label || '';
  const labelWords = label.trim().split(/\s+/);
  const isAlreadyAcronym = label === label.toUpperCase() && /[A-Z]/.test(label);
  const canAcronym = labelWords.length > 1 && !isAlreadyAcronym;
  const initials = canAcronym ? labelWords.map(w => w[0]).join('').slice(0, 3) : label;
  const badgeLen = Math.min(initials.length, 4);
  const acronymPx = badgeLen * 8;
  const combinedFitWidth = acronymPx + 21 /* icon box */ + 4 /* flex gap */ + 24 /* 12px padding each side */;
  const displayLabel = width < 100 ? initials : label;
  const compactIndicator = width < combinedFitWidth - 6;
  const iconOpacity = Math.min(1, Math.max(0, (width - (combinedFitWidth - 6)) / 6));
  const showIcon = width > combinedFitWidth - 6;
  const iconBoxWidth = Math.round(iconOpacity * 21);
  const iconBoxMarginLeft = Math.round((iconOpacity - 1) * 4);
  const headerPadding = width < 90 ? '9px 6px' : '9px 12px';
  return { label: displayLabel, fullLabel: label, headerPadding, compactIndicator, iconOpacity, showIcon, iconBoxWidth, iconBoxMarginLeft };
}
// Shared by every field body cell AND the title body cell (design handoff
// narrower_columns.zip) -- same 90px threshold computeHeaderCompression's
// own headerPadding uses, so a column's header and its cells always
// pinch their padding together, never independently.
function cellPaddingForWidth(width) {
  return (width != null && width < 90) ? '7px 6px' : '7px 12px';
}
// Dropdown caret (select/multiselect) and the bound-field lock glyph fade
// out together with the width that would otherwise show them, over a
// 100px->110px window -- their reserved width/gap shrink in lockstep with
// the fade (not just at the end) so the value content reclaims that space
// immediately rather than only after a fixed cutoff.
function computeAffordanceFade(width) {
  const opacity = width == null ? 1 : Math.max(0, Math.min(1, (width - 100) / 10));
  return { opacity, width: Math.round(opacity * 8), gap: Math.round(opacity * 6) };
}

// --- Matrix backend adapter -------------------------------------------
// Used by the room connection (createRoomConnection, below), which
// wigwag.html runs in the widget and on desktop (tracker 6d5ce852).
// wigwag's own append-only signed-history model maps directly onto
// Matrix's TIMELINE (regular room events), not state events: each
// history/comment entry becomes one room event, so there is no chunking/
// blob-splitting scheme to design -- a Matrix timeline already handles
// arbitrarily long, paginated, append-only event streams as a first-
// class concept, the same thing an issue's history array already is.
// There is deliberately no separate "current state" event either --
// deriveIssueValues/deriveFieldDefs already recompute everything fresh
// from a flat list of entries, the same way parseJsonl's callers already
// rely on for a .jsonl file.
const WIGWAG_MATRIX_ENTRY_TYPE = 'work.wigwag.entry';
const WIGWAG_MATRIX_EVENT_VERSION = 1;

// Encodes one signed history/comment entry as a Matrix room event's
// content. Deliberately never carries keyRef -- that dedup (tracker
// #132) exists to shrink a repeated ~180-byte pubKey JWK across many
// lines of ONE JSONL FILE; on Matrix every entry is already its own
// independently-sized event, so inline pubKey is simplest and correct
// here, not a gap to close later.
// projectId is optional -- a room predating this field (or a caller not
// yet distinguishing multiple projects) omits it entirely, which
// hydrateProjectFromMatrixTimeline below treats as "the room's one
// legacy/default project" by default. Once a room genuinely holds
// several projects, every NEW entry a client sends should carry its
// real projectId explicitly -- untagged is a legacy shape to keep
// reading, not one to keep writing.
// Format v2: an issue-scope entry no longer carries its own field id (it
// became the fields-map key -- see docs/FORMAT_V2.md), so the envelope
// carries it explicitly now via `field`, replacing the old `stream` tag
// (a comment-stream field is just another field id -- there's no more
// separate "is this a stream" distinction at the envelope level either).
// A project-scope entry still carries `field` on the entry itself
// (project history stays a flat, field-tagged array), so `field` is only
// set here for the issue case.
function matrixEventContentFromEntry({ scope, issueId, field, entry, projectId }) {
  const content = { v: WIGWAG_MATRIX_EVENT_VERSION, scope, entry };
  if (scope === 'issue') { content.issueId = issueId; content.field = field || null; }
  if (projectId) content.projectId = projectId;
  return content;
}
// Inverse of matrixEventContentFromEntry. Tolerant of malformed or
// foreign event content -- returns null rather than throwing, same
// discipline as parseJsonl's own per-line try/catch, since a real room's
// timeline may carry ordinary chat or other widgets' events alongside
// wigwag's own.
function entryFromMatrixEvent(rawEvent) {
  try {
    const content = rawEvent && rawEvent.content;
    if (!content || content.v !== WIGWAG_MATRIX_EVENT_VERSION) return null;
    if (content.scope !== 'issue' && content.scope !== 'project') return null;
    if (!content.entry || typeof content.entry !== 'object') return null;
    if (content.scope === 'issue' && !content.issueId) return null;
    // Format v2: an issue-scope entry no longer carries its own field id
    // (that became the map key -- see docs/FORMAT_V2.md) so the envelope
    // must now say which field this entry belongs to explicitly; a
    // project-scope entry still carries `field` on the entry itself
    // (project history stays a flat, field-tagged array), so `field` is
    // read off `content` here purely for the issue case. A comment-
    // stream field is just an ordinary field now too -- no more separate
    // `stream` tag; the pre-v2 `stream` name IS the field's colId.
    return { scope: content.scope, issueId: content.issueId || null, field: content.field || null, entry: content.entry, projectId: content.projectId || null };
  } catch (e) { return null; }
}
// Project index (tracker f6b39bf0/#153, live-reported rate-limit incident):
// a Matrix STATE event, not a timeline event -- deliberately the one
// exception to this whole adapter's "no separate current-state event"
// stance (see the top-of-section comment above). Two things a state event
// gives that a timeline entry can't: (1) always instantly and completely
// readable via a current-state fetch, immune to how much unrelated room
// traffic sits between "now" and when a project was created, unlike
// scanning a timeline that might have to page arbitrarily far back; (2)
// Matrix's own power-level model gates STATE events at `state_default`
// (typically 50) by default, unlike ordinary messages (`events_default`,
// typically 0) -- Tom's explicit call was to lean on exactly this as a
// real access-control gate, not just a discoverability optimization: only
// room moderators can create a new project. `state_key` is the project id
// itself (one state event per project, "exists or doesn't" -- content
// carries no authoritative data of its own; a project's name/fields/
// issues are still derived purely from its signed timeline entries, same
// as ever). Backward compatibility for every room that predates this
// event type lives in discoverProjects (the room connection), not
// here: a project already evidenced by real timeline entries is never
// gated retroactively.
const WIGWAG_MATRIX_PROJECT_STATE_TYPE = 'work.wigwag.project';
function matrixStateEventContentFromProjectCreation({ createdAt, createdBy }) {
  return { v: WIGWAG_MATRIX_EVENT_VERSION, createdAt: createdAt || null, createdBy: createdBy || null };
}
// Tolerant like entryFromMatrixEvent: a state_key is required (Matrix
// itself guarantees one is present on any real state event, but a
// malformed/foreign event is still handled the same defensive way as
// everything else in this adapter).
function projectIdFromMatrixStateEvent(rawEvent) {
  if (!rawEvent || rawEvent.type !== WIGWAG_MATRIX_PROJECT_STATE_TYPE) return null;
  if (typeof rawEvent.state_key !== 'string' || !rawEvent.state_key) return null;
  return rawEvent.state_key;
}
// Deleting a project (tracker 5adde8ac): the same state event, rewritten
// with deleted:true -- so it's moderator-gated exactly like creating one
// (Matrix's own power-level check on the state event type). A deleted
// project is hidden for everyone: discovery skips it, its snapshot isn't
// downloaded and its timeline entries are dropped on read. Those entries
// stay in the room (nothing is redacted), so a delete is recoverable by
// hand. Deliberately final in this version: any deleted:true event for
// an id marks it deleted, regardless of order -- there's no undelete.
function matrixStateEventContentFromProjectDeletion({ deletedAt, deletedBy }) {
  return { v: WIGWAG_MATRIX_EVENT_VERSION, deleted: true, deletedAt: deletedAt || null, deletedBy: deletedBy || null };
}
function deletedProjectIdFromMatrixStateEvent(rawEvent) {
  const id = projectIdFromMatrixStateEvent(rawEvent);
  return id && rawEvent.content && rawEvent.content.deleted === true ? id : null;
}
function deletedProjectIdsFromMatrixEvents(rawEvents) {
  const ids = new Set();
  for (const ev of (rawEvents || [])) { const id = deletedProjectIdFromMatrixStateEvent(ev); if (id) ids.add(id); }
  return ids;
}
// Layout proposal (tracker #169/4f07e72b, design handoff table_layout.zip):
// a Matrix STATE event, following the exact same precedent as
// WIGWAG_MATRIX_PROJECT_STATE_TYPE above -- moderator-gating rides
// Matrix's own power-level check on state-event sends (state_default,
// typically 50). state_key is the PROJECT id (same convention
// WIGWAG_MATRIX_PROJECT_STATE_TYPE already uses, NOT a single fixed key)
// -- a room can hold more than one wigwag project (tracker #149), and a
// fixed room-wide key would let two unrelated projects' proposals
// collide/overwrite each other. Scoped this way, "only one proposal
// shown at a time, a newer one replaces an unaccepted older one outright"
// is still a property of the protocol itself PER PROJECT, with zero
// cross-project interference -- sending a new one for the same project is
// a plain overwrite, nothing the app has to reconcile. Applying an
// accepted proposal is purely a LOCAL cosmetic change (column order/
// widths/visibility/freeze point) -- it never appends to a project's
// signed history and is never exported/merged, same as any other local
// pref like columnWidths.
const WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE = 'work.wigwag.layout-proposal';
// proposedByMatrixUserId / proposedByDeviceId (added alongside the
// original proposedBy label, live bug: a reload wipes the sender's own
// in-memory "already handled" marker, so the sender's own proposal
// reappears to them as if new on the very next poll) -- proposedBy is a
// free-text display label (cosmetic, not unique), so it can't safely be
// used to detect "is this MY OWN proposal" across a reload.
//
// Live follow-up (Tom, 2026-09-30): matching on proposedByMatrixUserId
// alone over-suppresses a real, useful case -- proposing a layout from
// one device under an account, then opening the same room on a DIFFERENT
// device under the SAME account, should still show the proposal there
// (a genuine cross-device push), not suppress it just because the
// account matches. proposedByDeviceId (a random id generated once per
// browser/device, LAYOUT_PROPOSAL_DEVICE_ID_KEY) is what the self-check
// actually uses -- the account id is kept only as descriptive metadata,
// not for suppression.
function matrixStateEventContentFromLayoutProposal({ columnOrder, columnWidths, hiddenFieldIds, freezeColId, kanbanColId, proposedBy, proposedByMatrixUserId, proposedByDeviceId, proposedAt, forced }) {
  return {
    v: WIGWAG_MATRIX_EVENT_VERSION,
    columnOrder: columnOrder || [],
    columnWidths: columnWidths || {},
    hiddenFieldIds: hiddenFieldIds || [],
    freezeColId: freezeColId || null,
    kanbanColId: kanbanColId || null,
    proposedBy: proposedBy || null,
    proposedByMatrixUserId: proposedByMatrixUserId || null,
    proposedByDeviceId: proposedByDeviceId || null,
    proposedAt: proposedAt || null,
    // Force-apply (no Accept step) vs. a plain suggestion a recipient can
    // accept/dismiss -- see isModeratorForStateEvent's own comment for why
    // this doesn't get its own, stricter power-level check: both ride the
    // one shared moderator gate already enforced client- and server-side
    // for this event type, "force" only changes what a RECEIVING client
    // does with an already-authorized proposal, not who's allowed to send
    // one.
    forced: !!forced,
  };
}
// Tolerant like projectIdFromMatrixStateEvent: returns null on a
// malformed/foreign event or on empty content (Matrix has no "delete a
// state event" primitive -- an empty content object, {}, is the closest
// a client can send to mean "no active proposal", so an empty/missing
// columnOrder is treated as null rather than a degenerate proposal).
function layoutProposalFromMatrixStateEvent(rawEvent) {
  if (!rawEvent || rawEvent.type !== WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE) return null;
  const content = rawEvent.content;
  if (!content || typeof content !== 'object' || !Array.isArray(content.columnOrder) || !content.columnOrder.length) return null;
  return {
    columnOrder: content.columnOrder,
    columnWidths: (content.columnWidths && typeof content.columnWidths === 'object') ? content.columnWidths : {},
    hiddenFieldIds: Array.isArray(content.hiddenFieldIds) ? content.hiddenFieldIds : [],
    freezeColId: content.freezeColId || null,
    kanbanColId: content.kanbanColId || null,
    proposedBy: content.proposedBy || null,
    proposedByMatrixUserId: content.proposedByMatrixUserId || null,
    proposedByDeviceId: content.proposedByDeviceId || null,
    proposedAt: content.proposedAt || null,
    forced: !!content.forced,
  };
}
async function sendMatrixLayoutProposal({ fetchImpl, homeserverUrl, accessToken, roomId, projectId, content }) {
  return putMatrixEvent({ fetchImpl, homeserverUrl, accessToken, roomId, eventType: WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE, content, stateKey: projectId });
}
// Tolerant like projectIdFromMatrixStateEvent -- the project this
// proposal belongs to is the state_key itself, same convention.
function layoutProposalProjectId(rawEvent) {
  if (!rawEvent || rawEvent.type !== WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE) return null;
  return (typeof rawEvent.state_key === 'string' && rawEvent.state_key) ? rawEvent.state_key : null;
}
// Matrix's own rule for "can this user send a state event of this type,"
// reimplemented client-side purely to decide whether to SHOW the
// btn-propose-layout icon at all (design handoff: hidden for non-
// moderators entirely, not just disabled) -- actual enforcement is still
// Matrix's real server-side power-level check on the send itself (same
// belt-and-braces precedent as sendMatrixProjectStateEvent's 403
// handling); this is a discoverability mirror of that rule, not a second
// independent gate. Fails closed (not a moderator) on any missing or
// malformed power_levels event/userId, matching Matrix's own spec
// default of state_default=50 when the field is absent.
//
// Live-reported (Tom, 2026-09-29): a real room's own creator/owner had an
// EMPTY power_levels.users map (`"users": {}`) -- confirmed via the
// event's own raw content -- so this function, reading only that map,
// fell back to users_default (0) and wrongly said he wasn't a moderator
// at all. Root cause: newer Matrix room versions treat "room creator" as
// a privilege separate from the power_levels event entirely (the
// creator's authority comes from having sent m.room.create, not from
// being listed in m.room.power_levels) -- a real homeserver already
// grants the creator this regardless of what power_levels.users says, so
// this client-side mirror must too, or it disagrees with the server it's
// supposed to be predicting. roomCreatorSender (the m.room.create event's
// own `sender` -- always present, in every room version) is optional so
// existing callers/tests that don't have it yet degrade to the plain
// power-levels-only check, not a hard requirement.
function isModeratorForStateEvent(powerLevelsContent, userId, eventType, roomCreatorSender) {
  if (!userId) return false;
  if (roomCreatorSender && userId === roomCreatorSender) return true;
  if (!powerLevelsContent || typeof powerLevelsContent !== 'object') return false;
  const usersDefault = typeof powerLevelsContent.users_default === 'number' ? powerLevelsContent.users_default : 0;
  const userLevel = (powerLevelsContent.users && typeof powerLevelsContent.users[userId] === 'number') ? powerLevelsContent.users[userId] : usersDefault;
  const required = (powerLevelsContent.events && typeof powerLevelsContent.events[eventType] === 'number')
    ? powerLevelsContent.events[eventType]
    : (typeof powerLevelsContent.state_default === 'number' ? powerLevelsContent.state_default : 50);
  return userLevel >= required;
}
// Room snapshot (tracker f6b39bf0/#153, f1c7098f/#154): a repackaging of a
// project's full history-so-far into fewer, more recent events, so a fresh
// connect only needs the LATEST snapshot plus whatever's newer, not the
// room's entire timeline from the start. Deliberately NOT a squash to
// current values -- "history is the sole source of truth" (docs/FORMAT.md)
// still holds; every entry keeps its own real signature, just repackaged.
// This is also what makes it a real E2EE fix (tracker f1c7098f), not just
// a pagination one: a fresh snapshot is a NEW event, encrypted under
// whatever Megolm session is current when it's sent, so a member who
// joined after the original entries but before the snapshot still gets
// it -- they're a current member when the snapshot's own session is
// shared, unlike the old individual entries.
//
// A snapshot's payload is one client-side-encrypted media blob (tracker
// f6b39bf0, live-reported rate-limit incident), not a set of chunk
// events. The original event-chunking design (mirroring NeoBoard's
// manifest+chunk pattern) turned out to BE the problem, not just an
// efficiency question: a 1500-entry project chunked at 25/event meant ~60
// sequential room-event sends, which is exactly the kind of burst a real
// homeserver's rate limiter targets -- and a chunk send that permanently
// failed partway through left a manifest promising N chunks with fewer
// actually delivered, which (correctly, by the completeness rule) gets
// discarded entirely on read, taking the WHOLE project down with it, not
// just some missing entries. A single blob has no such partial state:
// either the download+decrypt+hash-check succeeds, or the snapshot didn't
// happen and it's a full tail replay -- nothing in between. It also cuts
// the write side from ~60 room-event sends to ~2 (one media upload, one
// small manifest event), almost entirely avoiding the per-room event-send
// rate limiter this incident actually hit. Confirmed via MSC4039 ("Access
// the Content repository with the Widget API") that the widget transport
// can reach the media repo too, not just the direct transport -- see
// the room connection's uploadSnapshotBlob/downloadSnapshotBlob.
//
// Encryption follows Matrix's own established EncryptedFile convention
// (the same shape Element already uses for encrypted images/files in
// E2EE rooms) rather than inventing a bespoke format: AES-CTR, a JWK key,
// a base64 iv/counter, and a sha256 hash of the CIPHERTEXT (checked
// BEFORE ever attempting to decrypt, so a corrupted/tampered blob is
// caught cleanly rather than fed to the cipher). The media repo itself
// provides no confidentiality on its own -- the manifest event carrying
// the key material is what's actually protected (it's an ordinary
// Megolm-encrypted room event like any other), so only a current room
// member who can decrypt the manifest ever gets the key needed to decrypt
// the blob.
const WIGWAG_MATRIX_SNAPSHOT_TYPE = 'work.wigwag.snapshot';

// Checking one stored entry's signature, against the key it points at
// and nothing else -- history is never repaired, only reported on:
//   'valid'    -- the full signature verifies (a deleted entry: its
//                 redacted one does)
//   'changed'  -- the redacted signature (id, author, time) verifies but
//                 the full one (which adds the content) doesn't: the
//                 content was edited after signing
//   'unsigned' -- no signature or no key, or neither signature verifies.
//                 The last is usually a broken key reference left by an
//                 old writer bug (fixed in e13b933), and can't be told
//                 apart from an edited id or author, so it is shown the
//                 same as unsigned rather than as a change.
// Not a security boundary: anyone can re-sign an edit with their own key.
// Reads both stored shapes: {alg, full, redacted} (format v2) and the
// older bare base64 string plus sigRedacted.
async function entrySignatureState(entry, signablePayload, redactedPayload) {
  if (!entry || !entry.sig || !entry.pubKey) return 'unsigned';
  const legacy = typeof entry.sig === 'string';
  const full = legacy ? entry.sig : entry.sig.full;
  const red = legacy ? entry.sigRedacted : entry.sig.redacted;
  const check = (payload, sig) => !sig ? Promise.resolve(false)
    : legacy ? verifyPayload(payload, sig, entry.pubKey)
    : verifyEntryPayload(payload, sig, entry.pubKey, entry.sig.alg);
  const hasContent = !entry.redacted && (entry.value !== undefined || entry.text !== undefined);
  if (hasContent && await check(signablePayload, full)) return 'valid';
  const redOk = await check(redactedPayload, red);
  if (!hasContent) return redOk ? 'valid' : 'unsigned';
  return redOk ? 'changed' : 'unsigned';
}
// An issue's field entry or comment (isComment: a comment-stream entry).
function issueEntrySignatureState(issueId, entry, isComment) {
  return entrySignatureState(entry,
    (isComment ? signableCommentEntryPayload : signableEntryPayload)(issueId, entry),
    redactedEntryPayload(issueId, entry));
}
// A project-level entry, or a project comment.
function projectEntrySignatureState(projectId, entry, isComment) {
  return isComment
    ? entrySignatureState(entry, signableProjectCommentEntryPayload(projectId, entry), redactedEntryPayload(projectId, entry))
    : entrySignatureState(entry, signableProjectEntryPayload(projectId, entry), redactedProjectEntryPayload(projectId, entry));
}
// 64-bit counter within the 128-bit IV (the other 64 bits are the fixed
// nonce half) -- the same split Matrix's own AES-CTR encrypted-media
// convention uses.
const SNAPSHOT_AES_CTR_LENGTH = 64;
async function encryptSnapshotPayload(plaintextBytes) {
  const key = await crypto.subtle.generateKey({ name: 'AES-CTR', length: 256 }, true, ['encrypt', 'decrypt']);
  const counter = crypto.getRandomValues(new Uint8Array(16));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CTR', counter, length: SNAPSHOT_AES_CTR_LENGTH }, key, plaintextBytes));
  const jwk = await crypto.subtle.exportKey('jwk', key);
  const hashBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', ciphertext));
  return {
    ciphertext,
    encryption: { key: jwk, iv: base64FromBytes(counter), hashes: { sha256: base64FromBytes(hashBytes) }, v: 'v2' }
  };
}
// Tolerant like every other decode in this adapter: any failure (missing
// key material, a hash mismatch -- corrupted or tampered ciphertext,
// caught BEFORE ever decrypting -- a bad key, a decrypt error) returns
// null rather than throwing. The caller treats null exactly like "no
// snapshot exists" and falls back to a full replay -- never a partial or
// silently-wrong hydration.
async function decryptSnapshotPayload({ ciphertext, encryption }) {
  try {
    if (!ciphertext || !encryption || !encryption.key || !encryption.iv || !encryption.hashes || !encryption.hashes.sha256) return null;
    const actualHashBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', ciphertext));
    if (base64FromBytes(actualHashBytes) !== encryption.hashes.sha256) return null;
    const key = await crypto.subtle.importKey('jwk', encryption.key, { name: 'AES-CTR' }, false, ['decrypt']);
    const counter = bytesFromBase64(encryption.iv);
    const plaintextBuf = await crypto.subtle.decrypt({ name: 'AES-CTR', counter, length: SNAPSHOT_AES_CTR_LENGTH }, key, ciphertext);
    return new Uint8Array(plaintextBuf);
  } catch (e) { return null; }
}
// The manifest/anchor event: points at the encrypted blob (mxc + the key
// material needed to decrypt it) and declares the highest sortKey
// included, so a caller that finds this snapshot knows exactly which
// (much smaller) tail of newer entries still needs pulling separately.
// createdAt (wall-clock ms, tracker f6b39bf0's cadence-floor follow-up) is
// when this snapshot was WRITTEN, not derived from the entries' own
// sortKeys (cutoffSortKey) -- a quiet project's last real edit could be
// long ago even on a snapshot taken today. Lets a reconnecting bridge
// seed its own "when did we last snapshot this project" bookkeeping
// accurately, without needing to have been the one that wrote it.
function matrixEventContentFromSnapshotManifest({ projectId, snapshotId, cutoffSortKey, mxc, size, encryption, createdAt, format }) {
  const content = { v: WIGWAG_MATRIX_EVENT_VERSION, projectId, snapshotId, cutoffSortKey, mxc, size, encryption, createdAt };
  if (format) content.format = format;
  return content;
}
function snapshotManifestFromMatrixEvent(rawEvent) {
  try {
    const content = rawEvent && rawEvent.content;
    if (!content || content.v !== WIGWAG_MATRIX_EVENT_VERSION) return null;
    if (!content.snapshotId || !content.projectId || !content.mxc || !content.encryption) return null;
    return { projectId: content.projectId, snapshotId: content.snapshotId, cutoffSortKey: content.cutoffSortKey || 0, mxc: content.mxc, size: content.size || 0, encryption: content.encryption, createdAt: content.createdAt || 0, format: content.format || null };
  } catch (e) { return null; }
}
// Pure and synchronous, unlike resolving a snapshot's actual payload
// below -- picks the highest-cutoffSortKey manifest per project out of
// whatever raw events a caller has already pulled. Callers use this to
// decide WHICH snapshot (if any) is worth resolving before paying for the
// download.
function findLatestSnapshotManifests(rawEvents) {
  const manifestsByProject = new Map(); // projectId -> latest manifest seen
  for (const rawEvent of (rawEvents || [])) {
    if (!rawEvent || rawEvent.type !== WIGWAG_MATRIX_SNAPSHOT_TYPE) continue;
    const manifest = snapshotManifestFromMatrixEvent(rawEvent);
    if (!manifest) continue;
    const existing = manifestsByProject.get(manifest.projectId);
    if (!existing || manifest.cutoffSortKey >= existing.cutoffSortKey) manifestsByProject.set(manifest.projectId, manifest);
  }
  return manifestsByProject;
}
// Async, unlike findLatestSnapshotManifests above -- actually fetches and
// decrypts a given manifest's blob. `downloadFn(mxc)` is transport-
// supplied (direct: a plain fetch against the media API; widget:
// org.matrix.msc4039.download_file) and must resolve to
// `{status:'ok', bytes}` or an error shape; this never assumes which.
// Returns `{items}` (the same {scope, issueId, stream, entry, projectId}
// shape entryFromMatrixEvent already produces) on
// full success, or null on ANY failure at all -- a failed download, a
// hash/decrypt failure (see decryptSnapshotPayload), or malformed JSON
// are all treated identically by the caller: this snapshot doesn't
// count, fall back to a full replay for this project.
// Room snapshots are .wigwag files (tracker 6d5ce852, step 1): the
// encrypted blob a work.wigwag.snapshot manifest points at holds exactly
// the bytes "Save project file" writes -- a header line, then the
// records -- rather than a bespoke list of event contents. One way to
// write a project and one way to read it, on every remote. A manifest
// says which it holds with `format`; one without it holds the original
// list (read until Tom's rooms have rewritten their snapshots, then this
// fallback goes).
const WIGWAG_SNAPSHOT_FORMAT = 'wigwag';

// A project's entries as the room's records ({ scope, issueId, field,
// entry }): its project-level history, then every issue field's. The
// same walk the room bridge has always used to compare what's here with
// what's in the room.
function matrixItemsFromDoc(doc, projectId) {
  const fieldDefs = doc.fieldDefs || doc.fields || {};
  const out = (doc.projectHistory || []).map(entry => ({ scope: 'project', issueId: null, field: null, entry, projectId: projectId || null }));
  for (const iss of doc.issues || []) {
    for (const colId in (iss.fields || {})) {
      const isCommentStream = !!(fieldDefs[colId] && fieldDefs[colId].type === 'commentStream');
      for (const entry of (iss.fields[colId].history || [])) out.push({ scope: 'issue', issueId: iss.id, field: colId, entry, isCommentStream, projectId: projectId || null });
    }
  }
  return out;
}

// The records, as a .wigwag file's body: the entries regrouped into the
// file's own shape (project history, issues with per-field histories)
// and written by buildSourceText, the same writer every export uses.
function wigwagFileBodyFromMatrixItems(items, { projectId, projectName, fieldDefs }) {
  const projectHistory = [];
  const issuesById = new Map();
  for (const item of items) {
    if (item.scope === 'project') { projectHistory.push(item.entry); continue; }
    if (!issuesById.has(item.issueId)) issuesById.set(item.issueId, { id: item.issueId, fields: {} });
    const fields = issuesById.get(item.issueId).fields;
    const colId = item.field || 'unknown';
    if (!fields[colId]) fields[colId] = { history: [] };
    fields[colId].history.push(item.entry);
  }
  return buildSourceText('full', { projectId, projectName, fieldDefs: fieldDefs || {}, projectHistory, projectNotes: '', projectComments: [], issues: [...issuesById.values()] });
}

async function buildWigwagSnapshotFile(items, { projectId, projectName, fieldDefs, exportedBy, publicKeyJwk, privateKey }) {
  const recordsBody = wigwagFileBodyFromMatrixItems(items, { projectId, projectName, fieldDefs });
  const envelope = await buildExportEnvelope({ exportedBy: exportedBy || '', exportedAt: new Date().toISOString(), project: projectName || undefined, tracker: 'Issues', recordsBody, publicKeyJwk, privateKey });
  return JSON.stringify(envelope) + '\n' + recordsBody;
}

// The other way: a .wigwag file's entries as room records, read straight
// from its lines. Deliberately not parseJsonl, which builds the app's
// working objects and can add derived entries along the way; a room
// reader needs exactly what the file holds, with inline public keys
// (room entries never carry a keyRef).
function matrixItemsFromWigwagFile(text, projectId) {
  const items = [];
  let keyRegistry = null;
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  const records = [];
  for (const line of lines) {
    let obj;
    try { obj = JSON.parse(line); } catch (e) { continue; }
    if (!obj || typeof obj !== 'object') continue;
    if (obj.type === 'fields') keyRegistry = obj.keys || null;
    if (obj.type === 'fields' || obj.type === 'issue') records.push(obj);
  }
  for (const obj of records) {
    if (obj.type === 'fields') {
      for (const h of obj.projectHistory || []) items.push({ scope: 'project', issueId: null, field: null, entry: rehydrateKeyRef(h, keyRegistry), projectId: projectId || null });
    } else {
      for (const colId in (obj.fields || {})) {
        for (const h of (obj.fields[colId].history || [])) items.push({ scope: 'issue', issueId: obj.id, field: colId, entry: rehydrateKeyRef(h, keyRegistry), projectId: projectId || null });
      }
    }
  }
  return items;
}

async function resolveSnapshotPayload(manifest, { downloadFn }) {
  try {
    const downloadResult = await downloadFn(manifest.mxc);
    if (!downloadResult || downloadResult.status !== 'ok' || !downloadResult.bytes) return null;
    const plaintextBytes = await decryptSnapshotPayload({ ciphertext: downloadResult.bytes, encryption: manifest.encryption });
    if (!plaintextBytes) return null;
    const text = new TextDecoder().decode(plaintextBytes);
    if (manifest.format === WIGWAG_SNAPSHOT_FORMAT) return { items: matrixItemsFromWigwagFile(text, manifest.projectId), file: text };
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return null;
    const items = parsed.map(item => entryFromMatrixEvent({ content: item })).filter(Boolean);
    return { items };
  } catch (e) { return null; }
}
// Decodes a flat list of raw Matrix events (work.wigwag.entry, any order,
// foreign/malformed events silently skipped) into one flat array of
// {scope, issueId, field, entry, projectId} items -- the same shape
// entryFromMatrixEvent already produces, just uniformly flattened. Used
// wherever a caller needs to reason about individual entries directly
// (e.g. filtering out ones a found snapshot already covers, see
// createMatrixBridge's own connect() in the room connection) rather
// than feeding raw events straight into hydrateProjectFromMatrixTimeline.
function decodeAllMatrixEntryItems(rawEvents) {
  const items = [];
  for (const rawEvent of (rawEvents || [])) {
    const decoded = entryFromMatrixEvent(rawEvent);
    if (decoded) items.push(decoded);
  }
  return items;
}
// The Matrix analog of parseJsonl: takes a flat list of raw Matrix room
// events (any order -- callers are not required to pre-sort, and a
// mixed-in foreign/malformed event is simply skipped), already filtered
// to WIGWAG_MATRIX_ENTRY_TYPE, and reconstructs the same
// {fields, projectHistory, issues, ...} shape parseJsonl produces for a
// real .jsonl file, so every existing derivation/merge/render function
// downstream (hydrateProject/hydrateIssue/deriveFieldDefs/
// deriveIssueValues) is reused completely unchanged.
//
// num is DERIVED here (sorted by each issue's own earliest entry
// sortKey, id as tiebreak) rather than stored, since Matrix's timeline
// has no serialization point equivalent to GitHub's sha-conditional PUT
// -- two clients creating an issue "simultaneously" from two different
// rooms/sessions is a real possibility, and deriving num (like every
// other materialized value in this format) means it self-corrects on
// the next load rather than two issues ever colliding on one number.
//
// projectName/projectNotes/projectComments are not represented in the
// Matrix event shape at all yet -- a deliberate v1 gap, not an oversight
// (see the "wigwag as a Matrix widget" plan): the caller
// (the room connection) already knows which Matrix room maps to
// which local project id from its own bootstrap, independent of
// anything in the timeline, so projectName is accepted as a
// caller-supplied override here rather than derived.
//
// A room can hold more than one project's worth of entries in one
// timeline (tracker #149, confirmed necessary live -- importing an
// existing project into a room must keep its own identity, not get
// mangled into "the" room's one project). `projectId` says which
// project THIS hydration pass is for; an entry matches it if its own
// content.projectId equals it, OR the entry has no projectId at all
// AND `includeUntaggedEntries` is true (default) -- untagged is the
// legacy shape every entry had before this field existed, so treating
// it as "belongs to the one default project" keeps a room's existing
// history intact. A caller hydrating anything OTHER than that legacy
// default project should pass `includeUntaggedEntries: false`
// explicitly, so a second project's hydration never silently absorbs
// the first project's untagged history.
function hydrateProjectFromMatrixTimeline(rawEvents, opts) {
  const { fieldDefs: fallbackFieldDefs, projectId, projectName, includeUntaggedEntries } = opts || {};
  const includeUntagged = includeUntaggedEntries !== false;
  const projectHistory = [];
  const issueFieldsById = new Map();
  // Live-reported (Tom, 2026-09-28): a widget reconnect (e.g. the host
  // iframe remounting) can resend an already-committed entry -- its own
  // in-memory "already sent" tracking is lost on remount, and a fresh
  // room read can race a just-sent event's own homeserver round-trip, so
  // the entry looks unsent again for a moment. Seen concretely with a
  // legacy-backfill project-schema entry (deterministic id, content, and
  // sortKey -- see backfillProjectHistory), appearing twice in the room's
  // real timeline. Deduping here, on the read side, is the robust fix
  // regardless of the exact resend cause: (id, sortKey) together, NOT id
  // alone -- a genuine edit/redaction legitimately reuses the same id for
  // its tombstone and its new live revision, distinguished only by a
  // fresh sortKey (see e.g. wigwag.html's own commitEditComment, and
  // patchSignature's identical (id, sortKey) matching convention). Two
  // entries sharing both id AND sortKey can only be a duplicate delivery
  // of the exact same revision, never two different real ones.
  const seenEntryKeys = new Set();
  const isDuplicateEntry = (entry) => {
    const key = entry.id + '\0' + entry.sortKey;
    if (seenEntryKeys.has(key)) return true;
    seenEntryKeys.add(key);
    return false;
  };
  for (const rawEvent of (rawEvents || [])) {
    const decodedItems = [entryFromMatrixEvent(rawEvent)].filter(Boolean);
    for (const decoded of decodedItems) {
    const matchesThisProject = decoded.projectId ? decoded.projectId === projectId : includeUntagged;
    if (!matchesThisProject) continue;
    if (isDuplicateEntry(decoded.entry)) continue;
    if (decoded.scope === 'project') { projectHistory.push(decoded.entry); continue; }
    if (!decoded.field) continue; // no colId to file this under -- malformed/foreign, drop it
    const issueId = decoded.issueId;
    if (!issueFieldsById.has(issueId)) issueFieldsById.set(issueId, {});
    const fields = issueFieldsById.get(issueId);
    if (!fields[decoded.field]) fields[decoded.field] = { history: [] };
    fields[decoded.field].history.push(decoded.entry);
    }
  }
  const rawIssues = [...issueFieldsById.keys()].map(id => ({ id, fields: issueFieldsById.get(id) }));
  const earliestSortKey = issue => Object.values(issue.fields).reduce((m, f) =>
    f.history.reduce((m2, h) => (typeof h.sortKey === 'number' && h.sortKey < m2) ? h.sortKey : m2, m), Infinity);
  rawIssues.sort((a, b) => (earliestSortKey(a) - earliestSortKey(b)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // ensureTimestampFieldDefs matches hydrateProject's own unconditional
  // guarantee (every project gets created/updated, same universal-field
  // reasoning as ensureCommentsFieldDef right above it) -- without this,
  // a room-history-only reader (no access to any device's own local doc)
  // could never derive these two fields at all unless a REAL backfill
  // entry for them happened to already exist in the room's raw timeline,
  // which is exactly the assumption that made it unsafe to ever stop
  // PUSHING those entries (see pushNewLocalEntries's own comment in
  // the room connection) -- this closes that gap for good.
  const ensuredFieldDefs = ensureTimestampFieldDefs(ensureCommentsFieldDef(fallbackFieldDefs || {}));
  const backfilledProjectHistory = backfillProjectHistory(ensuredFieldDefs, projectHistory);
  const fieldDefs = deriveFieldDefs(backfilledProjectHistory);
  const hydratedIssues = rawIssues.map(iss => hydrateIssue(iss, fieldDefs));
  // A real, derivable field:'name' entry (tracker #149) always wins over
  // the caller's fallback (e.g. a room-name-derived placeholder) -- the
  // fallback only applies once, before any project-scope rename entry has
  // ever been written to this timeline.
  const derivedProjectName = deriveProjectName(backfilledProjectHistory);
  return {
    fields: fieldDefs, projectHistory: backfilledProjectHistory, issues: hydratedIssues,
    projectId: projectId || null, projectName: derivedProjectName || projectName || null, projectNotes: null, projectComments: null,
    formatVersion: WIGWAG_MATRIX_EVENT_VERSION
  };
}

// Direct Matrix Client-Server API helpers -- the room connection's
// own standalone-mode transport (a personal access token, same shape as
// GitHub sync's own personal-token model, not a widget concept at all).
// Same discipline as pullGithubFile/pushGithubFile/probeGithubRepoAccess:
// injected fetchImpl, discriminated-union {status, ...} returns, never
// throw on network/HTTP failure -- the caller decides how to surface it.
async function resolveMatrixRoomAlias({ fetchImpl, homeserverUrl, accessToken, alias }) {
  try {
    const url = homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/directory/room/' + encodeURIComponent(alias);
    const res = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + accessToken } });
    if (res.status === 404) return { status: 'not-found' };
    if (!res.ok) return { status: 'error', message: 'Matrix returned ' + res.status };
    const data = await res.json();
    return { status: 'ok', roomId: data.room_id };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
// dir: 'b' (backwards, newest-first -- the default, matching a normal
// scrollback fetch) or 'f' (forwards, for resuming from a stored cursor).
// from, if given, is a previous response's own `end` pagination token.
// limit, if given, caps how many events one call returns -- omitted means
// whatever the homeserver's own default is (often small; a caller that
// needs a real room's full history should pass an explicit limit and loop
// on `end` until a call returns an empty chunk, see createDirectTransport's
// own pullInitial in the room connection).
async function fetchMatrixRoomEntries({ fetchImpl, homeserverUrl, accessToken, roomId, from, dir, limit }) {
  try {
    // work.wigwag.project (a state event) rides this same type-filtered
    // pull deliberately -- Matrix state events are also ordinary timeline
    // events at the position they were sent, so a project created WHILE
    // an already-connected viewer's poll is running is picked up here with
    // zero extra mechanism, same as any other new entry. A cold connect's
    // reliable, order-independent discovery still comes from a real
    // current-state fetch (getMatrixRoomState), not from however far back
    // this pagination happens to reach.
    const filter = encodeURIComponent(JSON.stringify({ types: [WIGWAG_MATRIX_ENTRY_TYPE, WIGWAG_MATRIX_SNAPSHOT_TYPE, WIGWAG_MATRIX_PROJECT_STATE_TYPE] }));
    let url = homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId) + '/messages?dir=' + (dir || 'b') + '&filter=' + filter;
    if (from) url += '&from=' + encodeURIComponent(from);
    if (limit) url += '&limit=' + encodeURIComponent(limit);
    const res = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + accessToken } });
    if (res.status === 403) return { status: 'forbidden' };
    if (res.status === 404) return { status: 'not-found' };
    if (!res.ok) return { status: 'error', message: 'Matrix returned ' + res.status };
    const data = await res.json();
    return { status: 'ok', events: data.chunk || [], end: data.end || null };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
// txnId must be unique per request (the client, not the server, owns
// idempotency here) -- a random-enough string the caller generates once
// per attempt, retried with the SAME txnId on a network retry so a
// flaky connection can never double-send the same entry.
//
// Retries on 429 (M_LIMIT_EXCEEDED) -- tracker #149, live-reported: bulk-
// adopting a large imported project (createMatrixBridge's
// adoptLocalProjects, the room connection) sends one PUT per history
// entry in a tight loop with no pacing, which real homeservers rate-limit
// under real-world burst volume. Before this fix, a 429 was treated as a
// terminal error -- the entry was silently dropped (visible live as two
// viewers disagreeing on a project's name: whichever entry carrying the
// real name happened to lose the race showed a generic "Project
// <short-id>" placeholder instead). Honors the server's own
// retry_after_ms when present, exponential backoff otherwise, same
// txnId every attempt (a retried PUT is idempotent).
const MATRIX_SEND_MAX_RETRIES = 6;
// Shared by sendMatrixEntry and (via an explicit
// stateKey) sendMatrixProjectStateEvent -- identical PUT-with-retry
// mechanics regardless of event type/content shape, or whether this is a
// timeline send (txnId-keyed) or a state write (state_key-keyed). A state
// PUT needs no txnId at all: overwrite-by-state_key is already idempotent
// server-side (a retried PUT with the same content is a genuine no-op),
// unlike a timeline send where the SAME txnId is what makes a retry safe.
// Shared by putMatrixEvent AND the media upload below (tracker f6b39bf0's
// media-blob snapshot rework) -- any Matrix HTTP call (a /send or /state
// PUT, a media upload POST) can hit the same M_LIMIT_EXCEEDED response
// under burst volume, so this is the one place the retry loop lives.
// Returns the real fetch Response on the first non-429 status, or on a
// 429 once retries are exhausted (the caller sees that final 429 itself
// and reports it -- its body is deliberately never read here in that
// case, so the caller can still safely call .json()/.text() on it
// exactly once, same discipline as everywhere else in this file). Only
// ever reads the response body itself when about to retry (extracting
// retry_after_ms), never on a response it's handing back. Throws only on
// a genuine network-level failure -- the caller's own try/catch turns
// that into its own {status:'error'} shape, matching existing per-caller
// conventions; not caught here so a network error on a retry attempt
// still terminates immediately rather than retrying into a wall.
async function fetchWithMatrixRetry429(fetchImpl, url, init) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetchImpl(url, init);
    if (res.status !== 429) return res;
    if (attempt >= MATRIX_SEND_MAX_RETRIES) return res;
    let retryAfterMs = 1000 * Math.pow(2, attempt);
    try { const body = await res.json(); if (typeof body.retry_after_ms === 'number') retryAfterMs = body.retry_after_ms; } catch (e) { /* no/invalid JSON body -- keep the backoff default */ }
    await new Promise(resolve => setTimeout(resolve, retryAfterMs));
  }
}
async function putMatrixEvent({ fetchImpl, homeserverUrl, accessToken, roomId, eventType, content, txnId, stateKey }) {
  const base = homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId);
  const url = (stateKey !== undefined)
    ? base + '/state/' + eventType + '/' + encodeURIComponent(stateKey)
    : base + '/send/' + eventType + '/' + encodeURIComponent(txnId);
  try {
    const res = await fetchWithMatrixRetry429(fetchImpl, url, { method: 'PUT', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' }, body: JSON.stringify(content) });
    if (res.status === 403) return { status: 'forbidden' };
    if (res.status === 429) return { status: 'error', message: 'rate-limited (429) after ' + MATRIX_SEND_MAX_RETRIES + ' retries' };
    if (!res.ok) return { status: 'error', message: 'Matrix returned ' + res.status };
    const data = await res.json();
    return { status: 'ok', eventId: data.event_id };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
// Tracker 3bd788a4: an ordinary room message (the selection posted as a
// table) -- the direct transport's twin of the widget's send_event.
async function sendMatrixRoomMessage({ fetchImpl, homeserverUrl, accessToken, roomId, content, txnId }) {
  return putMatrixEvent({ fetchImpl, homeserverUrl, accessToken, roomId, eventType: 'm.room.message', content, txnId });
}
async function sendMatrixEntry({ fetchImpl, homeserverUrl, accessToken, roomId, content, txnId }) {
  return putMatrixEvent({ fetchImpl, homeserverUrl, accessToken, roomId, eventType: WIGWAG_MATRIX_ENTRY_TYPE, content, txnId });
}
// Same retry-on-429 mechanics, for the snapshot manifest event.
async function sendMatrixSnapshotManifest({ fetchImpl, homeserverUrl, accessToken, roomId, content, txnId }) {
  return putMatrixEvent({ fetchImpl, homeserverUrl, accessToken, roomId, eventType: WIGWAG_MATRIX_SNAPSHOT_TYPE, content, txnId });
}
// State write, not a timeline send -- stateKey (the project id) replaces
// txnId. A 'forbidden' result here (putMatrixEvent's existing 403 handling,
// unchanged) is Matrix's own power-level check doing exactly its job: the
// connecting user isn't a room moderator. The caller is responsible for
// turning that into a real, visible "only moderators can add projects
// here" message -- never a silent drop (tracker f6b39bf0, live-reported
// double-send incident: a rejected/failed write must never look like it
// succeeded).
async function sendMatrixProjectStateEvent({ fetchImpl, homeserverUrl, accessToken, roomId, projectId, content }) {
  return putMatrixEvent({ fetchImpl, homeserverUrl, accessToken, roomId, eventType: WIGWAG_MATRIX_PROJECT_STATE_TYPE, content, stateKey: projectId });
}
// Current room state, in one call -- unlike /messages, this is never
// paginated and never a function of how much unrelated history sits in
// the room: it's always the complete, current answer. Used at connect
// time to find every work.wigwag.project state event reliably, regardless
// of room chattiness (see that event type's own comment above).
async function getMatrixRoomState({ fetchImpl, homeserverUrl, accessToken, roomId }) {
  try {
    const url = homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId) + '/state';
    const res = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + accessToken } });
    if (res.status === 403) return { status: 'forbidden' };
    if (!res.ok) return { status: 'error', message: 'Matrix returned ' + res.status };
    const data = await res.json();
    return { status: 'ok', events: Array.isArray(data) ? data : [] };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
// Direct-transport media repo access (tracker f6b39bf0's media-blob
// snapshot rework) -- the widget transport's own equivalent goes through
// MSC4039's upload_file/download_file actions instead (wigwag-matrix-
// host.html), never this. Upload stays on the plain, still-current
// /_matrix/media/v3/upload -- confirmed MSC3916 ("Authentication for
// media") moved download/config to the new /_matrix/client/v1/media/*
// namespace but explicitly left upload alone, pending a future MSC.
// Download uses that new, authenticated endpoint (the legacy
// unauthenticated one is deprecated).
async function uploadMatrixMedia({ fetchImpl, homeserverUrl, accessToken, bytes }) {
  try {
    const url = homeserverUrl.replace(/\/$/, '') + '/_matrix/media/v3/upload?filename=snapshot.bin';
    const res = await fetchWithMatrixRetry429(fetchImpl, url, { method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/octet-stream' }, body: bytes });
    if (res.status === 429) return { status: 'error', message: 'rate-limited (429) after ' + MATRIX_SEND_MAX_RETRIES + ' retries' };
    if (!res.ok) return { status: 'error', message: 'Matrix media upload returned ' + res.status };
    const data = await res.json();
    return { status: 'ok', mxc: data.content_uri };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
// mxc://<server>/<mediaId> -- the only shape a real homeserver ever hands
// back from an upload, but tolerant of a malformed one anyway (never
// throws on a corrupt manifest field).
function parseMxcUri(mxc) {
  const m = /^mxc:\/\/([^/]+)\/([^/?#]+)$/.exec(mxc || '');
  return m ? { serverName: m[1], mediaId: m[2] } : null;
}
async function downloadMatrixMedia({ fetchImpl, homeserverUrl, accessToken, mxc }) {
  try {
    const parsed = parseMxcUri(mxc);
    if (!parsed) return { status: 'error', message: 'invalid mxc URI: ' + mxc };
    const url = homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v1/media/download/' + encodeURIComponent(parsed.serverName) + '/' + encodeURIComponent(parsed.mediaId);
    const res = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + accessToken } });
    if (!res.ok) return { status: 'error', message: 'Matrix media download returned ' + res.status };
    const buf = await res.arrayBuffer();
    return { status: 'ok', bytes: new Uint8Array(buf) };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}
// Matrix generally has no equivalent of GitHub's "public, unauthenticated
// read" tier (a room needs history_visibility: world_readable for that,
// which is unusual) -- so the realistic outcome space here is smaller
// than probeGithubRepoAccess's: either the token's own account is
// already joined (read+write, ordinary room events need no elevated
// power level) or it isn't (no-access). world-readable is detected but
// not designed around.
async function probeMatrixRoomAccess({ fetchImpl, homeserverUrl, accessToken, roomId }) {
  try {
    // Fetching a single message with limit=0 is cheaper and more direct
    // than a separate membership lookup: 200 means readable, 403 means
    // not joined and not world-readable, 404 means the room id is wrong.
    const url = homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId) + '/messages?dir=b&limit=0';
    const res = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + accessToken } });
    if (res.status === 403) return { status: 'no-access' };
    if (res.status === 404) return { status: 'no-access' };
    if (!res.ok) return { status: 'error', message: 'Matrix returned ' + res.status };
    return { status: 'can-read-write' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

// Project switcher: groups an already-sorted list of projects into a
// folder tree by '/'-delimited name-prefix segments (tracker 63f55b85,
// design handoff folders.zip) -- "Acme/Doggo/Source dog" nests under
// Acme -> Doggo. Pure structure only, no colors/handlers/active-state
// (see flattenProjectTree below, and the app-side view-model that maps
// its output) -- `projects` must already be in the caller's intended
// display order (switcherProjectsInScope's own alphabetical sort); this
// only reorders folders-before-leaves, stably, preserving that order
// within each group.
//
// Collapse rule: a folder containing exactly one item (recursively)
// isn't worth a folder row -- it folds back into a single leaf showing
// the full "Prefix/Name" path, exactly like an ungrouped project (the
// `while` loop below, walking back up a chain of single-child folders
// as far as it goes). Exact-name collision: a project named exactly
// "Acme" alongside others under "Acme/..." makes that project the
// folder's own header (clickable, not a child row) -- `folderProj`.
// Tracker ea195ff9: how well `text` matches an already-lowercased query,
// lower is better, -1 for no match. 0 exact (the whole text, or for a
// '/'-pathed project name its last segment), 1 the text or any path
// segment starts with it, 2 a word inside starts with it, 3 anywhere.
// Live-reported: "ACME" listed ACME/Clink/Test and ACME/Checker above the
// project actually called ACME.
function searchMatchQuality(text, q, pathed) {
  const t = String(text || '').toLowerCase();
  if (!q || !t.includes(q)) return -1;
  const segs = pathed ? t.split('/').map(x => x.trim()) : [t.trim()];
  if (t.trim() === q || segs[segs.length - 1] === q) return 0;
  if (t.startsWith(q) || segs.some(x => x.startsWith(q))) return 1;
  let i = t.indexOf(q);
  while (i !== -1) {
    if (i === 0 || /[^a-z0-9]/.test(t[i - 1])) return 2;
    i = t.indexOf(q, i + 1);
  }
  return 3;
}
function buildProjectTree(projects) {
  const entries = projects.map(p => ({ segments: (p.name || '').split('/'), proj: p }));
  function siblings(ents) {
    const order = []; const map = new Map();
    ents.forEach(e => { const k = e.segments[0]; if (!map.has(k)) { map.set(k, []); order.push(k); } map.get(k).push(e); });
    const nodes = [];
    order.forEach(k => {
      const group = map.get(k);
      const exact = group.filter(e => e.segments.length === 1);
      const deeper = group.filter(e => e.segments.length > 1).map(e => ({ segments: e.segments.slice(1), proj: e.proj }));
      if (deeper.length === 0) { exact.forEach(e => nodes.push({ leaf: true, proj: e.proj, label: k })); return; }
      let header = k;
      let children = siblings(deeper);
      const folderProj = exact.length ? exact[0].proj : null;
      while (children.length === 1 && !folderProj) {
        const only = children[0];
        if (only.leaf) { nodes.push({ leaf: true, proj: only.proj, label: header + '/' + only.label }); header = null; children = null; break; }
        header = header + '/' + only.header; children = only.children;
      }
      if (header !== null) nodes.push({ leaf: false, header, children, proj: folderProj });
    });
    nodes.sort((a, b) => (a.leaf === b.leaf) ? 0 : (a.leaf ? 1 : -1));
    return nodes;
  }
  return siblings(entries);
}
// Flattens buildProjectTree's nested output into a flat row list,
// depth-first, for straightforward list rendering -- each row:
// {type:'header'|'leaf', depth, label, proj, isLastInGroup, guides}.
// `proj` is null for a display-only folder header (no project of its
// own); `guides[i]` is true when this row needs a plain pass-through
// vertical guide line at ancestor depth i (that ancestor's own branch
// hasn't closed yet) -- always one shorter than `depth` once the
// caller drops the last entry, since the row's OWN immediate-parent
// connection is drawn separately via its own elbow, not a guide (see
// the app-side view-model, which also computes every pixel/color value
// -- this stays structure-only, consistent with this file's existing
// pure-core/app-view-model split, e.g. parseGithubUrl vs connectorMatches).
function flattenProjectTree(nodes, depth, guides) {
  depth = depth || 0;
  guides = guides || [];
  const rows = [];
  nodes.forEach((node, i) => {
    const isLast = i === nodes.length - 1;
    if (node.leaf) {
      rows.push({ type: 'leaf', depth, label: node.label, proj: node.proj, isLastInGroup: isLast, guides: guides.slice() });
    } else {
      rows.push({ type: 'header', depth, label: node.header, proj: node.proj || null, isLastInGroup: isLast, guides: guides.slice() });
      rows.push.apply(rows, flattenProjectTree(node.children, depth + 1, guides.concat([!isLast])));
    }
  });
  return rows;
}

// ---------------------------------------------------------------------
// Matrix transports (tracker 6d5ce852, step 3): how Wigwag talks to a
// room, moved here unchanged from the widget host page so every surface
// shares them. Each answers the same calls (probeAccess, pullInitial,
// pullMore, send, uploadSnapshotBlob, downloadSnapshotBlob,
// sendSnapshotManifest, getRoomName, createProject, deleteProject,
// getProjectIndex, getLayoutProposals, getPowerLevels, getRoomCreator,
// sendLayoutProposal, postRoomMessage, whoAmI, getDeviceId):
//   createDirectTransport: the client-server API over fetch -- the
//     desktop app's Rust Matrix client (createTauriMatrixFetch) or, on
//     the standalone page, the network with a pasted token
//   createWidgetTransport: the Matrix widget API, inside Element
// ---------------------------------------------------------------------
function createDirectTransport({ homeserverUrl, accessToken, roomId, fetchImpl }) {
  // The desktop room window passes the Rust Matrix client's fetch
  // (createTauriMatrixFetch below); the standalone page uses the network.
  const doFetch = fetchImpl || fetch;
  let syncCursor = null;
  let cachedDeviceId = null; // populated by whoAmI() below, the only call that round-trips to learn it
  return {
    async probeAccess() {
      return probeMatrixRoomAccess({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId });
    },
    // Loops backward through the room's FULL history rather than
    // returning after one page -- live-reported (Tom, tracker f6b39bf0):
    // a single-page pull meant discoverProjects() only ever saw whatever
    // fit in one page of the most RECENT events, so a room whose older
    // history held a different project than a just-pushed bulk import
    // would show only the new one (and, if the import's own name entry
    // happened to sit further back than one page reached, no name for
    // it either) until the slow 5s poll eventually happened to catch up
    // -- a real correctness bug, not just a slow load. Standard Matrix
    // `/messages` pagination (`dir`+`from`+`end`) is a reliable,
    // documented mechanism (unlike the widget transport's `read_events`
    // continuation token -- see PAGE_LIMIT below, and this file's own
    // fake-widget-host.html comment on why that one can't loop the same
    // way), so this can safely loop to genuine exhaustion: stop once a
    // page comes back empty (reached the start of the room), or once a
    // page fails outright (return whatever was already accumulated
    // rather than discarding real progress over one flaky request).
    async pullInitial() {
      const PAGE_LIMIT = 500;
      const MAX_PAGES = 50; // ~25k events -- a sanity cap, not expected to bind in practice
      let allEvents = [];
      let cursor = undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const result = await fetchMatrixRoomEntries({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, from: cursor, dir: 'b', limit: PAGE_LIMIT });
        if (result.status !== 'ok') return page === 0 ? result : { status: 'ok', events: allEvents, end: cursor };
        allEvents = allEvents.concat(result.events);
        if (!result.events.length || !result.end) { cursor = result.end; break; }
        cursor = result.end;
      }
      syncCursor = cursor;
      return { status: 'ok', events: allEvents, end: cursor };
    },
    async pullMore() {
      const result = await fetchMatrixRoomEntries({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, from: syncCursor || undefined, dir: 'f' });
      if (result.status === 'ok') syncCursor = result.end;
      return result;
    },
    async send(content) {
      const txnId = 'wigwag-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      return sendMatrixEntry({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, content, txnId });
    },
    // Media-blob snapshot (tracker f6b39bf0's rate-limit fix, replacing
    // the old chunk-event set) -- one upload, real access token, plain
    // fetch. See uploadMatrixMedia's own comment for the endpoint
    // choice (upload stays on /_matrix/media/v3/upload; only
    // download/config moved under MSC3916).
    async uploadSnapshotBlob(bytes) {
      return uploadMatrixMedia({ fetchImpl: doFetch, homeserverUrl, accessToken, bytes });
    },
    async downloadSnapshotBlob(mxc) {
      return downloadMatrixMedia({ fetchImpl: doFetch, homeserverUrl, accessToken, mxc });
    },
    async sendSnapshotManifest(manifestContent) {
      const txnId = 'wigwag-snapshot-' + manifestContent.snapshotId;
      return sendMatrixSnapshotManifest({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, content: manifestContent, txnId });
    },
    async getRoomName() {
      try {
        const res = await doFetch(homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId) + '/state/m.room.name', { headers: { Authorization: 'Bearer ' + accessToken } });
        if (!res.ok) return null;
        const data = await res.json();
        return data.name || null;
      } catch (e) { return null; }
    },
    // Moderator-gated (tracker f6b39bf0, live-reported rate-limit
    // incident, Tom's explicit call): a state write, so Matrix's own
    // power-level check (state_default, typically 50) enforces this --
    // nothing client-side to bypass or rely on. A 'forbidden' result is
    // the real, correct outcome for a non-moderator, not an error to
    // paper over.
    async createProject(projectId, createdBy) {
      const content = matrixStateEventContentFromProjectCreation({ createdAt: new Date().toISOString(), createdBy: createdBy || null });
      return sendMatrixProjectStateEvent({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, projectId, content });
    },
    // Tracker 5adde8ac -- same state event, same moderator gate.
    async deleteProject(projectId, deletedBy) {
      const content = matrixStateEventContentFromProjectDeletion({ deletedAt: new Date().toISOString(), deletedBy: deletedBy || null });
      return sendMatrixProjectStateEvent({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, projectId, content });
    },
    // Current-state fetch -- always complete and instant, unlike
    // scanning the timeline, which is what makes this the reliable way
    // to discover every project at connect time (see
    // WIGWAG_MATRIX_PROJECT_STATE_TYPE's own comment in wigwag-js).
    async getProjectIndex() {
      const result = await getMatrixRoomState({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId });
      if (result.status !== 'ok') return result;
      const deletedProjectIds = [...deletedProjectIdsFromMatrixEvents(result.events)];
      const projectIds = result.events.map(projectIdFromMatrixStateEvent).filter(id => id && !deletedProjectIds.includes(id));
      return { status: 'ok', projectIds, deletedProjectIds };
    },
    // Layout proposal (tracker #169/4f07e72b): same current-state-read
    // reliability reasoning as getProjectIndex above -- a proposal sent
    // long before this viewer connects must still be found even in a
    // chatty room, not just whatever a bounded timeline scan happens to
    // reach. state_key is the PROJECT id (see WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE's
    // own comment in wigwag-js -- a room can hold more than one
    // project, tracker #149), so this returns every currently-live one,
    // keyed by project, same shape as getProjectIndex's own "every
    // currently-live state_key" semantics.
    async getLayoutProposals() {
      const result = await getMatrixRoomState({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId });
      if (result.status !== 'ok') return result;
      const proposalsByProjectId = {};
      for (const ev of result.events) {
        const pid = layoutProposalProjectId(ev);
        if (!pid) continue;
        const proposal = layoutProposalFromMatrixStateEvent(ev);
        if (proposal) proposalsByProjectId[pid] = proposal;
      }
      return { status: 'ok', proposalsByProjectId };
    },
    // Raw content only -- deciding "is THIS user a moderator" needs the
    // bridge's own resolvedMatrixUserId, which the transport layer has
    // no business knowing about. Room-wide, not per-project -- Matrix
    // power levels are never scoped to a sub-part of a room.
    async getPowerLevels() {
      const result = await getMatrixRoomState({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId });
      if (result.status !== 'ok') return result;
      const ev = result.events.find(e => e && e.type === 'm.room.power_levels' && e.state_key === '');
      return { status: 'ok', content: (ev && ev.content) || null };
    },
    // Live-reported (Tom, 2026-09-29): a real room's own creator had an
    // EMPTY power_levels.users map -- newer Matrix room versions track
    // creator privilege separately from power_levels entirely, via
    // m.room.create's own `sender` (always present, every room
    // version) -- see isModeratorForStateEvent's own comment in
    // wigwag-js for the full story.
    async getRoomCreator() {
      const result = await getMatrixRoomState({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId });
      if (result.status !== 'ok') return result;
      const ev = result.events.find(e => e && e.type === 'm.room.create' && e.state_key === '');
      return { status: 'ok', sender: (ev && ev.sender) || null };
    },
    // state_key is the target project's id -- a second send for the SAME
    // project always overwrites the first ("newer replaces older" as a
    // protocol property, not something this file has to reconcile), with
    // zero interference between different projects sharing this room. A
    // 'forbidden' result is Matrix's own power-level check doing its job
    // (same precedent as createProject below) -- never silently swallowed.
    async sendLayoutProposal(projectId, content) {
      return sendMatrixLayoutProposal({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, projectId, content });
    },
    // Tracker 3bd788a4: posting the selection as a table. A signed-in
    // account needs no extra permission beyond the room's own.
    async postRoomMessage(content) {
      const txnId = 'wigwag-post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      return sendMatrixRoomMessage({ fetchImpl: doFetch, homeserverUrl, accessToken, roomId, content, txnId });
    },
    // A signed wigwag entry needs a non-empty identityEmail before
    // wigwag.html will commit it at all (requireIdentityEmail gates
    // every write behind an "enter your email" modal otherwise --
    // correct behavior, not something to bypass). There's no real
    // email to offer here, so the Matrix account's own user id (from
    // /account/whoami) stands in for it -- not a literal email
    // address, but a real, stable, human-meaningful "who made this
    // edit" value, which is all identityEmail is actually used for.
    async whoAmI() {
      try {
        const res = await doFetch(homeserverUrl.replace(/\/$/, '') + '/_matrix/client/v3/account/whoami', { headers: { Authorization: 'Bearer ' + accessToken } });
        if (!res.ok) return null;
        const data = await res.json();
        // /account/whoami also carries device_id for a real, non-guest
        // access token (same response, no extra round trip) -- the real,
        // stable per-device id a layout-proposal's self-exclusion check
        // actually wants (tracker #169/4f07e72b follow-up), rather than
        // one this file would otherwise have to invent and persist itself.
        cachedDeviceId = data.device_id || null;
        return data.user_id || null;
      } catch (e) { return null; }
    },
    getDeviceId() { return cachedDeviceId; } // only meaningful after whoAmI() has resolved at least once
  };
}

// Widget-embedded (Phase 3): the real Matrix Widget API, hand-rolled --
// see the module comment above for why. A small postMessage
// request/response protocol (MSC2762): the widget sends {api:
// 'fromWidget', requestId, action, data} to window.parent, the host
// replies with the SAME message plus a `response` field; the host can
// also unprompted-send {api: 'toWidget', ...} messages the widget must
// always ack (even ones it doesn't understand -- an unacknowledged
// toWidget request can hang the host waiting for a response it'll
// never get).
//
// Capabilities are requested once, upfront, when the host asks for
// them -- they cannot be added after that handshake, so every
// capability this file will ever need has to be declared here, not
// discovered lazily.
const WIDGET_EVENT_TYPE = WIGWAG_MATRIX_ENTRY_TYPE;
// Room snapshot (tracker f6b39bf0/#153, f1c7098f/#154) -- see
// WIGWAG_MATRIX_SNAPSHOT_TYPE's own comment in wigwag-js. Just the
// one small manifest event now (media-blob snapshots, not chunking) --
// same "needs its own receive/send capability" treatment as any other
// event type.
const WIDGET_SNAPSHOT_TYPE = WIGWAG_MATRIX_SNAPSHOT_TYPE;
// Project index (tracker f6b39bf0, live-reported rate-limit incident) --
// a STATE event type, needs send.state_event/receive.state_event
// capabilities below, not the send.event/receive.event pair the other
// types use.
const WIDGET_PROJECT_STATE_TYPE = WIGWAG_MATRIX_PROJECT_STATE_TYPE;
// Layout proposal (tracker #169/4f07e72b) -- also a STATE event type,
// same capability shape as WIDGET_PROJECT_STATE_TYPE. m.room.power_levels
// needs only receive (this file never writes it) -- read-only,
// moderator-visibility-check purposes.
const WIDGET_LAYOUT_PROPOSAL_TYPE = WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE;
const WIDGET_POWER_LEVELS_TYPE = 'm.room.power_levels';
// Live-reported (Tom, 2026-09-29): needed alongside power_levels itself
// -- see isModeratorForStateEvent's own comment in wigwag-js.
const WIDGET_ROOM_CREATE_TYPE = 'm.room.create';
// The bare "read_events" action name doesn't exist in any shipped Widget
// API driver -- confirmed live against real Element ("Unknown or
// unsupported from-widget action: read_events"). Reading past timeline
// events is MSC2876, unstabilized, and namespaced accordingly.
const READ_EVENTS_ACTION = 'org.matrix.msc2876.read_events';
// The exact set the real matrix-widget-api library itself declares
// (interfaces/ApiVersion.ts's CurrentApiVersions) -- matching it exactly
// rather than trimming to only what this file actually uses, since
// Element's own host code was written and tested against widgets
// returning this specific list and an untested subset risks tripping
// some other unverifiable assumption the same way answering this
// request with {} did.
const SUPPORTED_API_VERSIONS = [
  '0.0.1', '0.0.2',
  'org.matrix.msc2762', 'org.matrix.msc2762_update_state', 'org.matrix.msc2871', 'org.matrix.msc2873',
  'org.matrix.msc2931', 'org.matrix.msc2974', 'org.matrix.msc2876', 'org.matrix.msc3819',
  'town.robin.msc3846', 'org.matrix.msc3869', 'org.matrix.msc3973', 'org.matrix.msc4039',
  'org.matrix.msc4515', 'org.matrix.msc4533'
];

// Desktop room windows (tracker 97107a86): every Matrix request goes to
// the desktop app's own Matrix client in Rust (src-tauri/src/matrix.rs,
// matrix_cs_request), which decrypts what it reads, encrypts what it
// sends, and attaches the access token itself -- this page never sees
// one. The homeserver URL here is a placeholder: only the path and
// query are sent, and Rust always uses the session's own homeserver.
const DESKTOP_MATRIX_HOMESERVER = 'https://matrix.desktop.invalid';
function createTauriMatrixFetch(invoke, identityId) {
  async function bodyToBase64(body) {
    if (body == null) return null;
    let bytes;
    if (typeof body === 'string') bytes = new TextEncoder().encode(body);
    else if (body instanceof ArrayBuffer) bytes = new Uint8Array(body);
    else if (ArrayBuffer.isView(body)) bytes = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    else if (typeof Blob !== 'undefined' && body instanceof Blob) bytes = new Uint8Array(await body.arrayBuffer());
    else bytes = new TextEncoder().encode(String(body));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  return async function desktopFetch(url, opts) {
    opts = opts || {};
    const u = new URL(url, DESKTOP_MATRIX_HOMESERVER);
    const headers = opts.headers || {};
    const contentType = headers['Content-Type'] || headers['content-type'] || null;
    const res = await invoke('matrix_cs_request', {
      identityId,
      request: { method: String(opts.method || 'GET').toUpperCase(), path: u.pathname + u.search, body: await bodyToBase64(opts.body), contentType }
    });
    const bin = atob(res.body || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const noBody = [101, 204, 205, 304].includes(res.status);
    return new Response(noBody ? null : bytes, { status: res.status, headers: { 'content-type': res.contentType || 'application/octet-stream' } });
  };
}

function getWidgetContext(search) {
  const params = new URLSearchParams(search == null ? location.search : search);
  const widgetId = params.get('widgetId');
  if (!widgetId || window.parent === window) return null;
  // Element (and any Widget-API-spec-following client) substitutes
  // these template variables into the widget's own registered URL
  // before ever loading it -- no round-trip needed to learn who's
  // viewing or which room this is, unlike the standalone form.
  // MSC3819 ("Allow widgets to read the client's device ID") -- already
  // listed in SUPPORTED_WIDGET_API_VERSIONS above but never actually
  // wired up until now (tracker #169/4f07e72b follow-up: a layout
  // proposal's self-exclusion check needs a real, stable per-device id,
  // not one this file invents and persists itself -- Tom's own call,
  // preferring the client's real device id over a locally-generated
  // one). Guarded against a literal, un-substituted "$..." token for a
  // client that doesn't actually support this template variable despite
  // it being in the requested capabilities list.
  const rawDeviceId = params.get('org.matrix.msc3819.device_id');
  return {
    widgetId,
    roomId: params.get('matrix_room_id') || params.get('roomId'),
    userId: params.get('matrix_user_id') || params.get('userId'),
    displayName: params.get('matrix_display_name') || params.get('displayName'),
    deviceId: (rawDeviceId && !rawDeviceId.startsWith('$')) ? rawDeviceId : null
  };
}

function createWidgetTransport({ widgetId, roomId, deviceId }) {
  let seq = 0;
  // Live-reported (Tom, 2026-09-30): read_events' "current state" read
  // for a state-keyed custom type (state_key: true) was observed to
  // return the SAME stale content indefinitely in real Element, even
  // 60+ seconds and multiple poll ticks after a confirmed, successful
  // PUT -- while Element's own toWidget update_state push (which DOES
  // carry the fresh content) was arriving the whole time and simply
  // being acked empty (see the comment where toWidget is handled below).
  // This callback lets the bridge react to that push directly instead
  // of relying solely on the apparently-unreliable poll-based re-read.
  let pushedStateUpdateCallback = null;
  // Live-reported (Tom, 2026-10-02): "is there no push mechanism for
  // ordinary events, do we really have to keep polling read_events?" --
  // MSC2762's receive.event:TYPE capability (already requested below,
  // needed just to read via read_events at all) entitles a widget to
  // the SAME kind of toWidget push as update_state, just for ordinary
  // timeline events instead of state events: a toWidget request with
  // action 'send_event' carrying the newly-arrived event, mirroring the
  // name of the widget's own fromWidget 'send_event' action in the
  // opposite direction. This has NEVER been tried against real Element
  // before today (unlike update_state, now proven live multiple times)
  // -- Tom's explicit call to wire it up and disable the corresponding
  // poll anyway, rather than keep both running "just in case".
  let pushedTimelineEventCallback = null;
  const pending = new Map(); // requestId -> {resolve, reject}
  // Tracker 3bd788a4: capabilities the client has approved, as told by
  // its notify_capabilities messages (after the initial negotiation and
  // after any later MSC2974 request), plus waiters for the next one.
  const approvedCapabilities = new Set();
  let capabilityWaiters = [];
  // A THIRD, separate capability gates read_events entirely, on top of
  // the per-event-type receive/send ones above -- confirmed live:
  // requesting only receive/send.event still got "Unable to access room
  // timeline" from canUseRoomTimeline(), which checks this specific
  // capability instead. Scoped to this one room (not the AnyRoom
  // wildcard) since a widget instance only ever has one.
  const WIDGET_CAPABILITIES = [
    'org.matrix.msc2762.receive.event:' + WIDGET_EVENT_TYPE,
    'org.matrix.msc2762.send.event:' + WIDGET_EVENT_TYPE,
    'org.matrix.msc2762.receive.event:' + WIDGET_SNAPSHOT_TYPE,
    'org.matrix.msc2762.send.event:' + WIDGET_SNAPSHOT_TYPE,
    'org.matrix.msc2762.receive.state_event:' + WIDGET_PROJECT_STATE_TYPE,
    'org.matrix.msc2762.send.state_event:' + WIDGET_PROJECT_STATE_TYPE,
    'org.matrix.msc2762.receive.state_event:' + WIDGET_LAYOUT_PROPOSAL_TYPE,
    'org.matrix.msc2762.send.state_event:' + WIDGET_LAYOUT_PROPOSAL_TYPE,
    'org.matrix.msc2762.receive.state_event:' + WIDGET_POWER_LEVELS_TYPE,
    'org.matrix.msc2762.receive.state_event:' + WIDGET_ROOM_CREATE_TYPE,
    // Live-reported (Tom, 2026-10-02): a fresh reload STILL didn't pick
    // up a genuinely new layout proposal -- confirming the deeper
    // problem isn't timing, it's that read_events' WILDCARD
    // "current state" read (state_key: true -- the shape this type and
    // the project index genuinely need, since their state_key varies
    // and the whole point is discovering an unknown set) can come back
    // stale while still reporting status:'ok', so no amount of
    // client-side retrying ever catches it (a retry only helps a
    // REJECTED read, which looks nothing like this). Does NOT extend to
    // power_levels/room_create just above -- both have a single FIXED
    // state_key known in advance, nothing to wildcard-discover, and no
    // live evidence that shape ever goes stale the same way (see
    // getPowerLevels/getRoomCreator's own comment for the narrower,
    // actually-confirmed bug those two had instead). receive.event:TYPE
    // requested ALONGSIDE the existing receive.state_event:TYPE (not
    // instead of it -- sending still needs the state capability, and
    // MSC2762 doesn't appear to treat these as mutually exclusive)
    // unlocks the SAME plain, since-cursor timeline read already proven
    // reliable for WIDGET_EVENT_TYPE -- a state event is still an
    // ordinary timeline event with its own state_key intact, so it
    // rides pullMore's own full backfill the exact same way. See
    // pullMore's own comment for where this is actually used.
    'org.matrix.msc2762.receive.event:' + WIDGET_LAYOUT_PROPOSAL_TYPE,
    // Live-reported (Tom, 2026-10-03): same wildcard-discovery reasoning
    // as layout-proposal just above -- project ids aren't known in
    // advance either. This was the one type deliberately left polling
    // every 5s (out of scope at the time of the first pass), and turned
    // out to be the bulk of the remaining read_events console noise.
    'org.matrix.msc2762.receive.event:' + WIDGET_PROJECT_STATE_TYPE,
    'org.matrix.msc2762.timeline:' + roomId,
    // MSC4039 ("Access the Content repository with the Widget API") --
    // media-blob snapshots (tracker f6b39bf0's rate-limit fix) need the
    // widget transport to reach the media repo too, not just the direct
    // transport's plain fetch. Still unstable/unmerged as of this
    // writing (confirmed implemented in matrix-widget-api since v1.9.0
    // and in Element's react-sdk), hence the namespaced prefix on both
    // the capability strings here and the action names below.
    'org.matrix.msc4039.upload_file',
    'org.matrix.msc4039.download_file'
  ];

  function nextRequestId() { return 'wigwag-' + Date.now() + '-' + (seq++); }
  // A request that never gets ANY reply (success or error) must not hang
  // this file forever -- confirmed live: a real connection attempt sat
  // on "Connecting..." for 20+ seconds with no resolution either way.
  // 8s is generous for a same-postMessage-bus round trip; past that,
  // fail loudly with a diagnosable message instead of hanging silently.
  const REPLY_TIMEOUT_MS = 8000;
  function postToHost(action, data) {
    return new Promise((resolve, reject) => {
      const requestId = nextRequestId();
      const timer = setTimeout(() => {
        if (!pending.has(requestId)) return;
        pending.delete(requestId);
        reject(new Error('no reply from host within ' + REPLY_TIMEOUT_MS + 'ms for action "' + action + '"'));
      }, REPLY_TIMEOUT_MS);
      pending.set(requestId, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); }
      });
      console.log('[wigwag-widget] -> fromWidget', action, requestId, data);
      window.parent.postMessage({ api: 'fromWidget', widgetId, requestId, action, data: data || {} }, '*');
    });
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.widgetId !== widgetId) {
      if (msg.api === 'fromWidget' || msg.api === 'toWidget') console.log('[wigwag-widget] <- ignored (widgetId mismatch)', msg.widgetId, 'expected', widgetId, msg);
      return;
    }
    console.log('[wigwag-widget] <-', msg.api, msg.action, msg.requestId, msg);
    if (msg.api === 'fromWidget' && 'response' in msg && pending.has(msg.requestId)) {
      const { resolve, reject } = pending.get(msg.requestId);
      pending.delete(msg.requestId);
      if (msg.response && msg.response.error) reject(new Error(msg.response.error.message || 'widget API error'));
      else resolve(msg.response);
      return;
    }
    // Any toWidget request must be acked, even ones with no meaningful
    // work to do here -- an unanswered one can hang the host. 'capabilities'
    // and 'supported_api_versions' are the two we actually answer for
    // real; everything else (e.g. a live-pushed event notification we
    // don't otherwise act on, since polling via read_events is this
    // file's only sync path for both transports) just gets acked empty.
    //
    // supported_api_versions matters more than it looks: confirmed live
    // that answering it with an empty {} (as if it were just another
    // ignorable notification) makes Element's OWN handling of that
    // reply throw ("Cannot read properties of undefined (reading
    // 'includes')" in ClientWidgetApi.ts) -- it reads
    // response.supported_versions.includes(...) unconditionally, with
    // no guard for a widget that didn't declare any. That throw happens
    // to land in the same message-dispatch path that would otherwise
    // deliver replies to THIS widget's own pending requests, so every
    // read_events call after the first quietly stopped getting any
    // reply at all -- not a read_events bug specifically, a version-
    // negotiation one with knock-on effects on everything else.
    if (msg.api === 'toWidget') {
      let response = {};
      if (msg.action === 'capabilities') response = { capabilities: WIDGET_CAPABILITIES };
      else if (msg.action === 'supported_api_versions') response = { supported_versions: SUPPORTED_API_VERSIONS };
      else if (msg.action === 'notify_capabilities') {
        const approved = (msg.data && msg.data.approved) || [];
        approved.forEach(c => approvedCapabilities.add(c));
        const waiters = capabilityWaiters; capabilityWaiters = [];
        waiters.forEach(w => w(approved));
      }
      else if (msg.action === 'update_state' && pushedStateUpdateCallback) {
        // Temporary diagnostic (live bug, tracker #169/4f07e72b follow-up):
        // confirming the REAL shape Element sends here before trusting any
        // particular parse of it.
        console.log('[wigwag-widget] update_state push data:', JSON.stringify(msg.data));
        try { pushedStateUpdateCallback(msg.data); } catch (e) { console.warn('[wigwag-widget] pushedStateUpdateCallback failed:', e); }
      }
      else if (msg.action === 'send_event' && pushedTimelineEventCallback) {
        // Temporary diagnostic (never verified against real Element
        // before today, unlike update_state) -- same reasoning as that
        // one's own now-removed version: confirm the REAL shape before
        // trusting any particular parse of it.
        console.log('[wigwag-widget] send_event push data:', JSON.stringify(msg.data));
        // Best-effort shape parsing, same dual-shape tolerance as
        // update_state's own parsing (data.type/content directly, OR
        // nested under data.event) -- genuinely unknown which one real
        // Element uses here until this is actually tried live.
        const pushedEvent = (msg.data && msg.data.type) ? msg.data : (msg.data && msg.data.event) || null;
        if (pushedEvent && pushedEvent.type) {
          // Same entry-id dedup discipline as every read_events result
          // already goes through (dedupeNew, defined below) -- a push
          // arriving for something the initial connect-time backfill
          // ALSO already saw (a race at connect) must not be processed
          // twice.
          const fresh = dedupeNew([pushedEvent]);
          if (fresh.length) {
            try { pushedTimelineEventCallback(fresh[0]); } catch (e) { console.warn('[wigwag-widget] pushedTimelineEventCallback failed:', e); }
          }
        }
      }
      window.parent.postMessage(Object.assign({}, msg, { response }), '*');
    }
  });

  let readCursor = undefined; // passed as a hint if the host supports pagination; harmless if it doesn't
  // Deliberately a SEPARATE flag from readCursor, not "readCursor still
  // undefined" -- a genuinely empty room never gets a nextToken back on
  // its first call (nothing to page through), which would leave
  // readCursor stuck at undefined forever and make every later tick
  // misidentify itself as "still the first call" too, permanently
  // defeating pullMore's own push-vs-poll gating below.
  let hasDoneInitialTimelinePull = false;
  // MSC2876 has no confirmed continuation-token guarantee across real
  // hosts -- rather than trust `since`/`nextToken` round-tripping
  // correctly, dedupe on the entry's own id so a host that just replays
  // the full matching set on every call still only ever yields genuinely
  // new events here, exactly as if pagination worked.
  const seenRawEventIds = new Set();
  function dedupeNew(events) {
    const fresh = [];
    for (const ev of events) {
      const entryId = ev && ev.content && ev.content.entry && ev.content.entry.id;
      const key = entryId || JSON.stringify(ev);
      if (seenRawEventIds.has(key)) continue;
      seenRawEventIds.add(key);
      fresh.push(ev);
    }
    return fresh;
  }
  return {
    async probeAccess() {
      // Being embedded in the room at all implies read access already
      // -- there is no separate "is this token valid for this room"
      // question the way a pasted personal token has for the direct
      // transport.
      return { status: 'can-read-write' };
    },
    async pullInitial() {
      // No explicit content_loaded here: a widget registered without
      // `waitForIframeLoad: false` in its data (the default) has the
      // host treat the iframe's own native `load` event as the ready
      // signal already, and will reject a widget that ALSO sends
      // content_loaded itself ("Improper sequence: not expecting
      // ContentLoaded event if waitForIframeLoad is true") -- confirmed
      // live against real Element. Simplest fix: don't send it: nothing
      // here needs finer control over the ready-timing than "iframe
      // loaded" already gives for free.
      //
      // But that same iframe `load` event is also what the host uses to
      // KICK OFF capability negotiation -- which then waits on a real
      // user-facing approval dialog before the requested capabilities
      // actually take effect. This code runs on that same load, with no
      // signal telling it approval has actually landed yet, so the very
      // first read can legitimately race a human clicking through that
      // dialog -- confirmed live: a real approval was granted and the
      // first attempt still failed with "Cannot read room events of
      // this type", and separately, a request has also been observed to
      // get NO reply at all for 20+ seconds (now bounded by postToHost's
      // own per-request timeout above, surfacing as a "no reply..."
      // error instead of hanging forever). Retry on ANY error here, not
      // just the one specific message seen so far -- this early in a
      // widget's life, an error is more likely transient
      // negotiation-related noise than a permanent condition, and the
      // later 5s poll would silently recover from a real transient issue
      // anyway; this just avoids a false "could not connect" report on
      // the very first attempt.
      const RETRY_DELAYS_MS = [500, 1000, 1500, 2000, 2000, 2000, 2000];
      for (let attempt = 0; ; attempt++) {
        const result = await this.pullMore();
        if (result.status === 'ok' || attempt >= RETRY_DELAYS_MS.length) return result;
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
      }
    },
    async pullMore() {
      try {
        // room_ids is REQUIRED, not optional, despite the spec/library
        // marking it that way -- confirmed live: omitting it (so
        // Element falls back to its own "deprecated behaviour, no
        // viewedRoomId set" code path, which the driver itself
        // console.warns about) throws inside Element's OWN
        // ClientWidgetApi before it ever replies, silently killing every
        // read_events request rather than answering with an error.
        // Naming this room explicitly steers Element to its other,
        // apparently-working code path instead.
        //
        // WIDGET_PAGE_LIMIT is a mitigation, not a complete fix, for the
        // same live-reported problem createDirectTransport's pullInitial
        // solves properly (see its own comment): unlike the direct
        // transport's standard, documented Matrix `/messages` pagination,
        // MSC2876's `read_events` continuation token has no confirmed
        // guarantee of eventually returning an empty/exhausted result
        // (see fake-widget-host.html's own comment on why this file
        // dedupes by entry id instead of trusting `since`) -- looping on
        // it the same way risks a worse bug (a loop that never
        // terminates) than the one being fixed. A much larger single-call
        // limit shrinks the piecemeal-loading window in practice without
        // that risk, but doesn't guarantee full-history completeness the
        // way the direct transport now does. Closing that gap for real
        // needs a room snapshot mechanism (tracker f1c7098f), not a
        // bigger number here.
        const WIDGET_PAGE_LIMIT = 2000;
        const events = [];
        // Live-reported (Tom, 2026-10-02): "is there no push mechanism
        // for ordinary events?" -- there is (see pushedTimelineEventCallback's
        // own comment above), so these two reads now only happen on the
        // FIRST call (readCursor still undefined -- pullInitial's own
        // full, retried backfill), never on a later tick once push has
        // taken over. Push only ever reports a NEW event as it happens;
        // it can't report the history that already existed before this
        // connection, so the one-time backfill here is still required
        // regardless of push -- only the ONGOING per-5s-tick re-read is
        // gone. `!pushedTimelineEventCallback` is a defensive fallback,
        // not expected to ever be true in real operation (registration
        // happens at bridge-construction time, before connect() ever
        // calls pullInitial() -> this), in case something ever calls
        // pullMore() on a raw transport that was never wrapped in
        // createMatrixBridge at all.
        if (!hasDoneInitialTimelinePull || !pushedTimelineEventCallback) {
          const result = await postToHost(READ_EVENTS_ACTION, { type: WIDGET_EVENT_TYPE, room_ids: [roomId], limit: WIDGET_PAGE_LIMIT, since: readCursor });
          events.push(...((result && result.events) || []));
          if (result && result.nextToken) readCursor = result.nextToken;
          hasDoneInitialTimelinePull = true;
          // Snapshot manifest events -- same best-effort treatment: a host
          // that hasn't granted this newer capability yet must never break
          // ordinary sync. Just the one small event now (media-blob
          // snapshots, not chunking) -- no separate chunk-type read.
          try {
            const snapResult = await postToHost(READ_EVENTS_ACTION, { type: WIDGET_SNAPSHOT_TYPE, room_ids: [roomId], limit: WIDGET_PAGE_LIMIT, since: readCursor });
            events.push(...((snapResult && snapResult.events) || []));
          } catch (e) { console.warn('[wigwag-widget] snapshot read_events failed (non-fatal):', e.message); }
          // Layout proposal (tracker #169/4f07e72b) -- Live-reported
          // (Tom, 2026-10-02): a fresh RELOAD still didn't pick up a
          // genuinely new layout proposal, proving the problem was
          // never timing -- read_events' WILDCARD "current state" read
          // (state_key: true, the shape this type needs since its
          // state_key varies per project) can come back stale while
          // still reporting status:'ok', so no amount of client-side
          // retrying at connect ever catches it. Root fix: read the
          // exact same proven-reliable way as WIDGET_EVENT_TYPE just
          // above -- a plain, since-cursor timeline read, NOT a
          // "current state" one -- requiring the matching
          // receive.event:TYPE capability requested alongside the
          // existing receive.state_event:TYPE (see WIDGET_CAPABILITIES'
          // own comment). power_levels/room_create do NOT belong here
          // (2026-10-03 correction) -- both have a single fixed
          // state_key, nothing to wildcard-discover, and no evidence
          // that shape ever goes stale; they're found via
          // getPowerLevels()/getRoomCreator()'s own dedicated,
          // retried fetch instead (see connect()'s own comment).
          try {
            const layoutResult = await postToHost(READ_EVENTS_ACTION, { type: WIDGET_LAYOUT_PROPOSAL_TYPE, room_ids: [roomId], limit: WIDGET_PAGE_LIMIT, since: readCursor });
            events.push(...((layoutResult && layoutResult.events) || []));
          } catch (e) { console.warn('[wigwag-widget] layout-proposal read_events failed (non-fatal):', e.message); }
          // Project index -- Live-reported (Tom, 2026-10-03): the one
          // type deliberately left on this 5s poll when the three above
          // were fixed, since it wasn't part of that bug report; turned
          // out to be the bulk of the remaining read_events console
          // noise. Same fix, same reasoning: a plain since-cursor
          // timeline read here for the one-time backfill (requires the
          // matching receive.event:TYPE capability, see
          // WIDGET_CAPABILITIES' own comment), no more state_key:true
          // "current state" read on a timer. A project created WHILE
          // this session is already connected now arrives via push
          // instead (onPushedTimelineEvent routes WIDGET_PROJECT_STATE_TYPE
          // to processNewRemoteEvents, same as entries/snapshots, since
          // discovering a brand new project needs that function's own
          // bootstrap logic, not just an append -- see its own comment).
          try {
            const projectResult = await postToHost(READ_EVENTS_ACTION, { type: WIDGET_PROJECT_STATE_TYPE, room_ids: [roomId], limit: WIDGET_PAGE_LIMIT, since: readCursor });
            events.push(...((projectResult && projectResult.events) || []));
          } catch (e) { console.warn('[wigwag-widget] project-index read_events failed (non-fatal):', e.message); }
        }
        return { status: 'ok', events: dedupeNew(events) };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    async send(content) {
      try {
        await postToHost('send_event', { type: WIDGET_EVENT_TYPE, content });
        return { status: 'ok' };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    // MSC4039 ("Access the Content repository with the Widget API") --
    // exact request/response shapes confirmed against the proposal
    // text: data.file / response.file are a raw XMLHttpRequestBodyInit
    // (a Uint8Array/ArrayBuffer, structured-clonable through postMessage
    // directly), never base64. Still unstable/unmerged; the exact wire
    // behavior against a REAL Element build is worth a manual smoke test
    // before relying on this live, same caveat as this file's other
    // MSC-prefixed actions.
    async uploadSnapshotBlob(bytes) {
      try {
        const result = await postToHost('org.matrix.msc4039.upload_file', { file: bytes });
        if (!result || !result.content_uri) return { status: 'error', message: 'upload_file returned no content_uri' };
        return { status: 'ok', mxc: result.content_uri };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    async downloadSnapshotBlob(mxc) {
      try {
        const result = await postToHost('org.matrix.msc4039.download_file', { content_uri: mxc });
        if (!result || !result.file) return { status: 'error', message: 'download_file returned no file' };
        // Confirmed live (tracker f6b39bf0): real Element replies with a
        // genuine Blob for `file`, not an ArrayBuffer/Uint8Array/plain
        // array -- `new Uint8Array(blob)` silently produces ZERO bytes
        // (Blob has no numeric `.length` the constructor can read, so it
        // reads as an empty array-like), which then failed the
        // snapshot's own hash check and looked exactly like a corrupted
        // blob. Blob's bytes only come out via its own async
        // arrayBuffer() method.
        let bytes;
        if (result.file instanceof Uint8Array) bytes = result.file;
        else if (typeof Blob !== 'undefined' && result.file instanceof Blob) bytes = new Uint8Array(await result.file.arrayBuffer());
        else bytes = new Uint8Array(result.file);
        return { status: 'ok', bytes };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    async sendSnapshotManifest(manifestContent) {
      try {
        await postToHost('send_event', { type: WIDGET_SNAPSHOT_TYPE, content: manifestContent });
        return { status: 'ok' };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    async getRoomName() {
      try {
        const result = await postToHost(READ_EVENTS_ACTION, { type: 'm.room.name', room_ids: [roomId], state_key: '', limit: 1 });
        const events = (result && result.events) || [];
        const last = events[events.length - 1];
        return (last && last.content && last.content.name) || null;
      } catch (e) { return null; } // best-effort -- falls back to the placeholder name, same as the direct transport
    },
    // Moderator-gated (see WIGWAG_MATRIX_PROJECT_STATE_TYPE's own comment
    // in wigwag-js) -- a state send via send_event needs a
    // `state_key` alongside type/content, same shape the real
    // matrix-widget-api client library uses for its own
    // sendStateEvent(). A 'forbidden'-shaped rejection here is Element
    // surfacing the SAME real power-level check the direct transport's
    // homeserver PUT would -- not a widget-specific restriction.
    async createProject(projectId, createdBy) {
      try {
        await postToHost('send_event', { type: WIDGET_PROJECT_STATE_TYPE, state_key: projectId, content: matrixStateEventContentFromProjectCreation({ createdAt: new Date().toISOString(), createdBy: createdBy || null }) });
        return { status: 'ok' };
      } catch (e) {
        // Element reports a capability/power-level rejection as a
        // rejected promise (postToHost's own error path above), not a
        // distinct status -- there is no separate 403 to inspect here
        // the way the direct transport's raw fetch has. Treat any
        // failure as 'forbidden' for the caller's purposes: either
        // reading is genuinely correct (no power level), or it's some
        // other transient widget-API error -- both should surface as
        // "this didn't work," never silently look like success.
        return { status: 'forbidden', message: e.message };
      }
    },
    // Tracker 5adde8ac -- same state event, same gate, same error mapping.
    async deleteProject(projectId, deletedBy) {
      try {
        await postToHost('send_event', { type: WIDGET_PROJECT_STATE_TYPE, state_key: projectId, content: matrixStateEventContentFromProjectDeletion({ deletedAt: new Date().toISOString(), deletedBy: deletedBy || null }) });
        return { status: 'ok' };
      } catch (e) {
        return { status: 'forbidden', message: e.message };
      }
    },
    // Project index / layout proposal (tracker f6b39bf0, #169/4f07e72b):
    // both genuinely need a WILDCARD "every currently-live state_key of
    // this type" read (state_key: true) -- the state_key varies per
    // project, and the whole point is discovering a set that isn't
    // known in advance. That specific wildcard shape is the one
    // confirmed live (2026-10-02) to come back stale while still
    // reporting status:'ok', not the fixed-key reads just below -- see
    // pullMore's own comment. No fix exists for the wildcard shape
    // itself, so both types are instead found the exact same reliable
    // way as ordinary entries: a plain, since-cursor timeline read in
    // pullMore()'s one-time backfill, requiring the matching
    // receive.event:TYPE capability requested alongside the existing
    // receive.state_event:TYPE (see WIDGET_CAPABILITIES' own comment).
    //
    // Power levels / room creator, below, are a DIFFERENT shape
    // entirely and were wrongly swept into that same "convert to
    // backfill" fix for a few hours on 2026-10-03 before Tom pointed
    // out the obvious hole in the reasoning: both have a single FIXED
    // state_key ('') known in advance -- there is no discovery problem
    // to solve, so there was never a wildcard read here to begin with,
    // and no live evidence was ever gathered that THIS shape goes
    // stale the way the wildcard one does. The real, actually-confirmed
    // bug for these two was narrower: a ONE-SHOT connect-time fetch
    // with no retry losing a transient capability-approval race (see
    // connect()'s own comment) -- fixed by retrying, not by changing
    // the read shape. Restored to a dedicated fixed-key current-state
    // fetch here, same as the direct transport already uses via a real
    // homeserver /state read.
    async getPowerLevels() {
      try {
        const result = await postToHost(READ_EVENTS_ACTION, { type: WIDGET_POWER_LEVELS_TYPE, room_ids: [roomId], state_key: '', limit: 1 });
        const events = (result && result.events) || [];
        const matching = events.filter(e => e && e.type === WIDGET_POWER_LEVELS_TYPE);
        const last = matching[matching.length - 1];
        return { status: 'ok', content: (last && last.content) || null };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    // Live-reported (Tom, 2026-09-29) -- see the direct transport's own
    // getRoomCreator comment. Confirmed live against real Element: the
    // read_events reply does carry the raw event's own `sender` field.
    async getRoomCreator() {
      try {
        const result = await postToHost(READ_EVENTS_ACTION, { type: WIDGET_ROOM_CREATE_TYPE, room_ids: [roomId], state_key: '', limit: 1 });
        const events = (result && result.events) || [];
        const matching = events.filter(e => e && e.type === WIDGET_ROOM_CREATE_TYPE);
        const last = matching[matching.length - 1];
        return { status: 'ok', sender: (last && last.sender) || null };
      } catch (e) {
        return { status: 'error', message: e.message };
      }
    },
    // Tracker 3bd788a4: posting the selection as a table. Sending a room
    // message is a capability the client asks the user about; it's
    // requested on first use (MSC2974), not at load, and re-requested on
    // a later click if it was refused, rather than cached as refused.
    async postRoomMessage(content) {
      const cap = 'org.matrix.msc2762.send.event:m.room.message#m.text';
      if (!approvedCapabilities.has(cap)) {
        const answered = new Promise(resolve => {
          const timer = setTimeout(() => resolve(null), 120000);
          capabilityWaiters.push(approved => { clearTimeout(timer); resolve(approved); });
        });
        try { await postToHost('org.matrix.msc2974.request_capabilities', { capabilities: [cap] }); }
        catch (e) { return { status: 'forbidden', message: e.message }; }
        const approved = await answered;
        if (!approved || !approved.includes(cap)) return { status: 'forbidden' };
      }
      try {
        await postToHost('send_event', { type: 'm.room.message', content });
        return { status: 'ok' };
      } catch (e) {
        return { status: /capab|permission|not allowed|forbidden/i.test(e.message || '') ? 'forbidden' : 'error', message: e.message };
      }
    },
    // Same 'forbidden' coercion as createProject above -- Element
    // reports a capability/power-level rejection as a rejected promise,
    // not a distinct status. state_key is the target project's id.
    async sendLayoutProposal(projectId, content) {
      try {
        await postToHost('send_event', { type: WIDGET_LAYOUT_PROPOSAL_TYPE, state_key: projectId, content });
        return { status: 'ok' };
      } catch (e) {
        return { status: 'forbidden', message: e.message };
      }
    },
    async whoAmI(fallbackUserId) { return fallbackUserId || null; }, // already known from the widget URL, no round-trip needed
    getDeviceId() { return deviceId || null; }, // MSC3819 URL template var, already known, no round-trip needed either
    onStateUpdate(cb) { pushedStateUpdateCallback = cb; },
    onTimelineEvent(cb) { pushedTimelineEventCallback = cb; }
  };
}

// ----- Shared bridge (transport-agnostic) ------------------------------

// Live incident (2026-09-28): hiddenFieldIds used to be part of THIS
// doc's own shape (a `hiddenFieldIds` field alongside fieldDefs/issues),
// which is exactly the mistake that broke it in Room Scoped Widget Mode
// -- this whole doc lives under docKey(...), one of the keys the room-
// mode storage shim treats as in-memory-only "room content", wiped on
// every reload. hiddenFieldIds is a genuinely per-device cosmetic pref
// (which field a given viewer has chosen to hide), never room content,
// and now lives entirely in wigwag.html's own HIDDEN_FIELDS_KEY -- a
// real, unshimmed, per-device localStorage key this host page has no
// reason to know about or touch at all. See wigwag-js's own
// comment on HIDDEN_FIELDS_KEY for the full incident.

// ---------------------------------------------------------------------
// A room connection (tracker 6d5ce852, step 3): everything Wigwag knows
// about one Matrix room -- its projects, their entries and snapshots,
// deletions, who may create projects (power levels and the room's
// creator), layout proposals -- over any Matrix transport above. Ported
// from the widget host page's room bridge, without the host page: the
// app holds one of these per room, on every surface.
//
// Each project in the room gets a remote for createProjectSync
// (remoteFor): reading gives the project as a .wigwag file (its latest
// snapshot plus newer entries), or "not modified" when nothing new
// arrived; writing sends the entries the room hasn't got -- one event
// each, or a snapshot for a burst -- and a snapshot when one is due. So
// the write delay, Undo all, the waiting count and the chip work for a
// room exactly as for a GitHub repo.
//
// onEvent({ type }) tells the app what changed:
//   'changed' { projectIds }   new entries for these projects
//   'projects'                 the room's project list changed
//   'moderator'                power levels or the room creator changed
//   'layout-proposals'         a layout proposal changed
// ---------------------------------------------------------------------
const ROOM_MINIMAL_FIELD_DEFS = { title: { label: 'Issue', type: 'issue' } };
const ROOM_SNAPSHOT_BURST_ENTRIES = 10;
const ROOM_SNAPSHOT_STALE_ENTRIES = 200;
const ROOM_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// The project a room's original, untagged entries belong to (from before
// entries carried a projectId).
function legacyRoomProjectId(roomId) {
  const hash = Array.from(roomId || '').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);
  return 'matrix-' + hash.toString(16).padStart(8, '0');
}

// The room's projects: from its project index (state events) and from
// the entries themselves, minus deleted ones. A project's name comes from
// its own signed history; failing that, the room's name for the original
// project, or a short id.
function discoverRoomProjects(rawEvents, legacyDefaultProjectId, legacyDefaultProjectName, indexedProjectIds, deletedIds) {
  const ids = new Set(indexedProjectIds || []);
  const deleted = new Set([...(deletedIds || []), ...deletedProjectIdsFromMatrixEvents(rawEvents)]);
  let sawUntagged = false;
  const projectScopeEntriesById = new Map();
  for (const rawEvent of rawEvents) {
    if (rawEvent && rawEvent.type === WIGWAG_MATRIX_PROJECT_STATE_TYPE) {
      const id = projectIdFromMatrixStateEvent(rawEvent);
      if (id) ids.add(id);
      continue;
    }
    const decoded = entryFromMatrixEvent(rawEvent);
    if (!decoded) continue;
    if (decoded.projectId) ids.add(decoded.projectId);
    else sawUntagged = true;
    if (decoded.scope === 'project') {
      const bucketId = decoded.projectId || legacyDefaultProjectId;
      if (!projectScopeEntriesById.has(bucketId)) projectScopeEntriesById.set(bucketId, []);
      projectScopeEntriesById.get(bucketId).push(decoded.entry);
    }
  }
  if (sawUntagged) ids.add(legacyDefaultProjectId);
  return [...ids].filter(id => !deleted.has(id)).map(id => {
    const isDefault = id === legacyDefaultProjectId;
    const derivedName = deriveProjectName(projectScopeEntriesById.get(id) || []);
    return { id, label: derivedName || (isDefault ? legacyDefaultProjectName : ('Project ' + id.slice(-8))), isDefault };
  });
}

// Created/Updated backfill is derived identically by every reader, so it
// never needs sending.
function isUniversallyDerivedBackfillItem(item) {
  return item.scope === 'project' && item.entry.origin === 'legacy-backfill' && (item.entry.field === 'created' || item.entry.field === 'updated');
}
const roomEntryKey = entry => entry.id + ' ' + entry.sortKey;

function createRoomConnection({ transport, roomId, userId, deviceId, clock, onEvent }) {
  const c = clock || { now: () => Date.now(), setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: t => clearTimeout(t) };
  const legacyDefaultProjectId = legacyRoomProjectId(roomId);
  let events = [];                   // what's known of the room: entries (snapshot entries re-wrapped), state events
  let indexedProjectIds = [];
  const deleted = new Set();
  const legacySnapshot = new Set();  // latest snapshot still in the original format
  const lastSnapshot = new Map();    // projectId -> { count, at }
  const versions = new Map();        // projectId -> bumped whenever new entries arrive
  let roomCreator = null;
  let matrixUserId = userId || null;
  let matrixDeviceId = deviceId || null;
  let roomName = null;
  let stopped = false;
  const emit = ev => { if (!stopped && onEvent) onEvent(ev); };
  const bump = pid => versions.set(pid, (versions.get(pid) || 0) + 1);
  const isDeletedEntryEvent = ev => !!(ev && ev.type === WIGWAG_MATRIX_ENTRY_TYPE && ev.content && ev.content.projectId && deleted.has(ev.content.projectId));
  const wrap = item => ({ type: WIGWAG_MATRIX_ENTRY_TYPE, content: matrixEventContentFromEntry(item) });

  function latestStateEvent(type, stateKey) {
    let latest = null;
    for (const ev of events) if (ev && ev.type === type && (stateKey === undefined || ev.state_key === stateKey)) latest = ev;
    return latest;
  }
  function projects() {
    return discoverRoomProjects(events, legacyDefaultProjectId, roomName || ('Matrix room ' + roomId), indexedProjectIds, deleted);
  }
  function remoteDoc(projectId) {
    const isDefault = projectId === legacyDefaultProjectId;
    const meta = projects().find(p => p.id === projectId);
    return hydrateProjectFromMatrixTimeline(events, { fieldDefs: isDefault ? defaultFieldDefs() : ROOM_MINIMAL_FIELD_DEFS, projectId, projectName: meta ? meta.label : undefined, includeUntaggedEntries: isDefault });
  }
  function remoteEntryKeys(projectId) {
    return new Set(matrixItemsFromDoc(remoteDoc(projectId)).map(item => roomEntryKey(item.entry)));
  }
  // The project as the room holds it, as a .wigwag body.
  function projectFile(projectId) {
    const doc = remoteDoc(projectId);
    return buildSourceText('full', { projectId, projectName: doc.projectName, fieldDefs: doc.fields, projectHistory: doc.projectHistory, projectNotes: '', projectComments: [], issues: doc.issues.map(({ values, fieldRefs, ...rest }) => rest) });
  }
  function projectIdsIn(newEvents) {
    const ids = new Set();
    for (const ev of newEvents) {
      const d = entryFromMatrixEvent(ev);
      if (d) ids.add(d.projectId || legacyDefaultProjectId);
      const m = snapshotManifestFromMatrixEvent(ev);
      if (m) ids.add(m.projectId);
    }
    return ids;
  }
  const snapshotRead = new Set();   // projects whose snapshot has been read in
  async function resolveSnapshot(projectId, manifest) {
    if (!manifest || deleted.has(projectId)) return null;
    const resolved = await resolveSnapshotPayload(manifest, { downloadFn: transport.downloadSnapshotBlob });
    if (!resolved) return null;
    snapshotRead.add(projectId);
    lastSnapshot.set(projectId, { count: resolved.items.length, at: manifest.createdAt || c.now() });
    if (manifest.format !== WIGWAG_SNAPSHOT_FORMAT) legacySnapshot.add(projectId);
    return { cutoffSortKey: manifest.cutoffSortKey, items: resolved.items };
  }
  // A state fetch the widget answers only once its permissions settle:
  // retried a few times there, tried once elsewhere.
  async function withWidgetRetries(fn, ok) {
    const delays = (typeof transport.onStateUpdate === 'function') ? [500, 1000, 1500] : [];
    let result;
    for (let attempt = 0; ; attempt++) {
      result = await fn();
      if (ok(result) || attempt >= delays.length) return result;
      await new Promise(resolve => c.setTimeout(resolve, delays[attempt]));
    }
  }

  async function connect() {
    const probe = await transport.probeAccess();
    if (probe.status !== 'can-read-write') return probe;
    matrixUserId = (await transport.whoAmI(matrixUserId)) || matrixUserId;
    if (!matrixUserId) return { status: 'no-identity', message: 'Could not determine this session’s Matrix user id.' };
    if (transport.getDeviceId) matrixDeviceId = transport.getDeviceId() || matrixDeviceId;
    // The project index: a current-state read, reliable however busy the
    // room. The widget's timeline read already includes it.
    if (typeof transport.onStateUpdate !== 'function') {
      const index = await transport.getProjectIndex();
      if (index.status === 'ok') {
        indexedProjectIds = index.projectIds || [];
        (index.deletedProjectIds || []).forEach(id => deleted.add(id));
      }
    }
    const creator = await withWidgetRetries(() => transport.getRoomCreator(), r => r.status === 'ok' && r.sender);
    if (creator.status === 'ok' && creator.sender) roomCreator = creator.sender;
    const pull = await transport.pullInitial();
    if (pull.status !== 'ok') return pull;
    deletedProjectIdsFromMatrixEvents(pull.events).forEach(id => deleted.add(id));
    // A resolved snapshot stands in for every entry up to its cutoff; only
    // newer entries are kept on top of it.
    const snapshots = new Map();
    for (const [projectId, manifest] of findLatestSnapshotManifests(pull.events)) {
      const snap = await resolveSnapshot(projectId, manifest);
      if (snap) snapshots.set(projectId, snap);
    }
    const tail = decodeAllMatrixEntryItems(pull.events).filter(item => {
      const pid = item.projectId || legacyDefaultProjectId;
      if (deleted.has(pid)) return false;
      const snap = snapshots.get(pid);
      return !snap || (item.entry.sortKey || 0) > snap.cutoffSortKey;
    });
    const snapshotItems = [].concat(...[...snapshots.values()].map(s => s.items));
    const stateEvents = pull.events.filter(ev => ev && (ev.type === WIGWAG_MATRIX_PROJECT_STATE_TYPE || ev.type === WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE));
    const extra = [];
    if (typeof transport.onStateUpdate !== 'function') {
      const proposals = await transport.getLayoutProposals();
      if (proposals.status === 'ok' && proposals.proposalsByProjectId) {
        for (const [pid, proposal] of Object.entries(proposals.proposalsByProjectId)) extra.push({ type: WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE, state_key: pid, content: matrixStateEventContentFromLayoutProposal(proposal) });
      }
    }
    const power = await withWidgetRetries(() => transport.getPowerLevels(), r => r.status === 'ok' && r.content);
    if (power.status === 'ok' && power.content) extra.push({ type: 'm.room.power_levels', state_key: '', content: power.content });
    // Room state pushed live while this was reading (power levels, a
    // layout proposal) is newer than what was read: kept, after it.
    const pushedState = events.filter(ev => ev && ev.state_key !== undefined && ev.type !== WIGWAG_MATRIX_ENTRY_TYPE && ev.type !== WIGWAG_MATRIX_SNAPSHOT_TYPE);
    const built = snapshotItems.concat(tail).map(wrap);
    // Entries pushed while this was reading, that the read didn't return.
    const builtKeys = new Set(built.map(ev => { const item = entryFromMatrixEvent(ev); return item ? roomEntryKey(item.entry) : ''; }));
    const pushedEntries = events.filter(ev => {
      if (!ev || ev.type !== WIGWAG_MATRIX_ENTRY_TYPE) return false;
      const item = entryFromMatrixEvent(ev);
      return item && !builtKeys.has(roomEntryKey(item.entry));
    });
    events = built.concat(pushedEntries).concat(stateEvents).concat(extra).concat(pushedState);
    roomName = await transport.getRoomName();
    for (const p of projects()) bump(p.id);
    return { status: 'ok', projects: projects(), legacyDefaultProjectId };
  }

  // New events from the room (a poll, or pushed live by the widget).
  async function ingest(newEvents) {
    if (!newEvents || !newEvents.length) return;
    const before = new Set(projects().map(p => p.id));
    let projectsChanged = false;
    for (const id of deletedProjectIdsFromMatrixEvents(newEvents)) {
      if (!deleted.has(id)) { deleted.add(id); projectsChanged = true; }
    }
    events = events.filter(ev => !isDeletedEntryEvent(ev)).concat(newEvents.filter(ev => !isDeletedEntryEvent(ev)));
    const manifests = findLatestSnapshotManifests(events);
    // A project seen for the first time -- or one whose snapshot only
    // arrives now (its index event came first): bring the snapshot in.
    const newManifestFor = new Set(newEvents.filter(ev => ev && ev.type === WIGWAG_MATRIX_SNAPSHOT_TYPE && ev.content).map(ev => ev.content.projectId));
    for (const p of projects()) {
      const isNew = !before.has(p.id);
      if (isNew) projectsChanged = true;
      if (!isNew && !(newManifestFor.has(p.id) && !snapshotRead.has(p.id))) continue;
      const snap = await resolveSnapshot(p.id, manifests.get(p.id));
      if (snap) { events = events.concat(snap.items.map(wrap)); if (!isNew) projectsChanged = true; }
    }
    const touched = [...projectIdsIn(newEvents)].filter(id => !deleted.has(id));
    touched.forEach(bump);
    if (newEvents.some(ev => ev && ev.type === WIGWAG_MATRIX_PROJECT_STATE_TYPE)) projectsChanged = true;
    if (touched.length) emit({ type: 'changed', projectIds: touched });
    if (projectsChanged) emit({ type: 'projects' });
    if (newEvents.some(ev => ev && ev.type === WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE)) emit({ type: 'layout-proposals' });
  }
  async function poll() {
    if (stopped) return;
    const result = await transport.pullMore();
    if (result.status === 'ok') await ingest(result.events || []);
    // Snapshots are checked on every tick, not only after a write: a
    // quiet project still gets its age snapshot, and an original-format
    // one is rewritten as a .wigwag file without anyone editing it.
    for (const p of projects()) {
      if (stopped || deleted.has(p.id)) continue;
      try { await snapshotIfDue(p.id); } catch (e) { /* next tick */ }
    }
  }
  // State pushed live by the widget: power levels, the room creator,
  // layout proposals and the project index.
  async function onState(data) {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data.state)) { for (const ev of data.state) await onState(ev); return; }
    const type = data.type || (data.event && data.event.type);
    const stateKey = ('state_key' in data) ? data.state_key : (data.event && data.event.state_key);
    const content = data.content || (data.event && data.event.content);
    if (!type || stateKey === undefined || !content) return;
    if (type === 'm.room.create' && data.sender) { roomCreator = data.sender; emit({ type: 'moderator' }); return; }
    if (type === WIGWAG_MATRIX_PROJECT_STATE_TYPE) { await ingest([{ type, state_key: stateKey, content }]); return; }
    const existing = latestStateEvent(type, stateKey);
    if (existing && JSON.stringify(existing.content) === JSON.stringify(content)) return;
    if (type === WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE && existing && (existing.content.proposedAt || 0) > (content.proposedAt || 0)) return;
    events = events.concat([{ type, state_key: stateKey, content }]);
    if (type === WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE) emit({ type: 'layout-proposals' });
    else if (type === 'm.room.power_levels') emit({ type: 'moderator' });
  }
  if (typeof transport.onStateUpdate === 'function') transport.onStateUpdate(onState);
  if (typeof transport.onTimelineEvent === 'function') {
    transport.onTimelineEvent(ev => {
      if (!ev || !ev.type) return;
      if (ev.type === WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE) { onState(ev); return; }
      if (ev.type === WIGWAG_MATRIX_ENTRY_TYPE || ev.type === WIGWAG_MATRIX_SNAPSHOT_TYPE || ev.type === WIGWAG_MATRIX_PROJECT_STATE_TYPE) ingest([ev]);
    });
  }

  // A snapshot: the project's whole history as one .wigwag file, so a
  // later reader (or a member who joined after the entries were sent)
  // needs only that and anything newer.
  // One snapshot write per project at a time: a second call while one is
  // going out waits for it rather than uploading a duplicate.
  const snapshotInFlight = new Map();
  function writeSnapshot(projectId, signing) {
    if (snapshotInFlight.has(projectId)) return snapshotInFlight.get(projectId);
    const p = writeSnapshotOnce(projectId, signing).finally(() => snapshotInFlight.delete(projectId));
    snapshotInFlight.set(projectId, p);
    return p;
  }
  async function writeSnapshotOnce(projectId, signing) {
    const doc = remoteDoc(projectId);
    const items = matrixItemsFromDoc(doc, projectId).filter(item => !isUniversallyDerivedBackfillItem(item));
    if (!items.length) return { status: 'ok' };
    const fileText = await buildWigwagSnapshotFile(items, { projectId, projectName: doc.projectName, fieldDefs: doc.fields, exportedBy: matrixUserId || '', ...(signing || {}) });
    const { ciphertext, encryption } = await encryptSnapshotPayload(new TextEncoder().encode(fileText));
    const upload = await transport.uploadSnapshotBlob(ciphertext);
    if (upload.status !== 'ok') return upload;
    const cutoffSortKey = items.reduce((max, item) => Math.max(max, item.entry.sortKey || 0), 0);
    const snapshotId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : ('snap-' + c.now() + '-' + Math.random().toString(36).slice(2));
    const manifest = matrixEventContentFromSnapshotManifest({ projectId, snapshotId, cutoffSortKey, mxc: upload.mxc, size: ciphertext.length, encryption, createdAt: c.now(), format: WIGWAG_SNAPSHOT_FORMAT });
    const sent = await transport.sendSnapshotManifest(manifest);
    if (sent.status !== 'ok') return sent;
    lastSnapshot.set(projectId, { count: items.length, at: manifest.createdAt });
    legacySnapshot.delete(projectId);
    return { status: 'ok' };
  }
  async function snapshotIfDue(projectId, signing) {
    if (legacySnapshot.has(projectId)) return writeSnapshot(projectId, signing);
    const count = matrixItemsFromDoc(remoteDoc(projectId)).length;
    if (!lastSnapshot.has(projectId)) lastSnapshot.set(projectId, { count: 0, at: c.now() });
    const last = lastSnapshot.get(projectId);
    // (A test can shrink the age floor; nothing else sets this.)
    const maxAge = (typeof window !== 'undefined' && window.__wigwagSnapshotMaxAgeMsOverride) || ROOM_SNAPSHOT_MAX_AGE_MS;
    if (count - last.count >= ROOM_SNAPSHOT_STALE_ENTRIES || c.now() - last.at >= maxAge) return writeSnapshot(projectId, signing);
    return { status: 'ok' };
  }
  const failure = result => ({
    status: 'error',
    message: (result && result.message) || ('The room refused the write (' + ((result && result.status) || 'error') + ')'),
    noAccess: !!(result && (result.status === 'forbidden' || result.status === 'no-access' || result.status === 'not-found')),
    unreachable: !(result && (result.status === 'forbidden' || result.status === 'no-access' || result.status === 'not-found'))
  });

  // The engine's view of one project in this room.
  function remoteFor(projectId, { signing } = {}) {
    return {
      kind: 'room',
      get name() { return roomName || roomId; },
      async pull({ version, conditional }) {
        if (deleted.has(projectId)) return { status: 'error', noAccess: true, message: 'This project was deleted from the room.' };
        const v = versions.get(projectId) || 0;
        if (conditional && version === v) return { status: 'not-modified' };
        return { status: 'ok', text: projectFile(projectId), version: v };
      },
      async push({ text }) {
        if (deleted.has(projectId)) return { status: 'error', noAccess: true, message: 'This project was deleted from the room.' };
        const startVersion = versions.get(projectId) || 0;
        const known = remoteEntryKeys(projectId);
        const toSend = matrixItemsFromWigwagFile(text, projectId).filter(item => !isUniversallyDerivedBackfillItem(item) && !known.has(roomEntryKey(item.entry)));
        // A burst (an import, a big paste) goes as one snapshot rather than
        // a flood of events the homeserver would rate-limit -- and so does
        // a project's first write into the room, whatever its size, so a
        // later reader always finds it (and its name) in one place.
        const roomHasNone = !matrixItemsFromDoc(remoteDoc(projectId)).some(item => item.entry.origin !== 'legacy-backfill');
        if (toSend.length >= ROOM_SNAPSHOT_BURST_ENTRIES || (toSend.length && roomHasNone)) {
          events = events.concat(toSend.map(item => wrap({ ...item, projectId })));
          const r = await writeSnapshot(projectId, signing);
          if (r.status !== 'ok') { events = events.filter(ev => !toSend.some(item => ev.content && ev.content.entry === item.entry)); return failure(r); }
        } else {
          for (const item of toSend) {
            const r = await transport.send(matrixEventContentFromEntry({ ...item, projectId }));
            if (r.status !== 'ok') return failure(r);
            events = events.concat([wrap({ ...item, projectId })]);
          }
          await snapshotIfDue(projectId, signing);
        }
        bump(projectId);
        // Someone else's entries that arrived while this was being written
        // haven't been read in by the writer: report a version that won't
        // match, so its next poll reads them.
        const now = versions.get(projectId);
        return { status: 'ok', version: now === startVersion + 1 ? now : -now };
      }
    };
  }

  function powerLevels() {
    const ev = latestStateEvent('m.room.power_levels', '');
    return ev ? ev.content : null;
  }
  function layoutProposal(projectId) {
    const ev = latestStateEvent(WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE, projectId);
    const proposal = ev ? layoutProposalFromMatrixStateEvent(ev) : null;
    return proposal && proposal.proposedByDeviceId ? proposal : null;
  }

  return {
    roomId, legacyDefaultProjectId,
    connect, poll, ingest, remoteFor, projects, remoteEntryKeys, projectFile,
    deletedProjectIds: () => [...deleted],
    snapshotNow: (projectId, signing) => writeSnapshot(projectId, signing),
    get roomName() { return roomName; },
    get matrixUserId() { return matrixUserId; },
    get deviceId() { return matrixDeviceId; },
    // Creating a project needs the power level for the project index (a
    // moderator, by default); the room says no otherwise.
    isModerator: () => isModeratorForStateEvent(powerLevels(), matrixUserId, WIGWAG_MATRIX_PROJECT_STATE_TYPE, roomCreator),
    canProposeLayout: () => isModeratorForStateEvent(powerLevels(), matrixUserId, WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE, roomCreator),
    layoutProposals: () => Object.fromEntries(projects().map(p => [p.id, layoutProposal(p.id)])),
    async createProject(projectId) {
      const r = await transport.createProject(projectId, matrixUserId);
      if (r.status === 'ok') { events = events.concat([{ type: WIGWAG_MATRIX_PROJECT_STATE_TYPE, state_key: projectId, content: matrixStateEventContentFromProjectCreation({ createdAt: new Date(c.now()).toISOString(), createdBy: matrixUserId }) }]); bump(projectId); emit({ type: 'projects' }); }
      return r;
    },
    async deleteProject(projectId) {
      const r = await transport.deleteProject(projectId, matrixUserId);
      if (r.status === 'ok') { deleted.add(projectId); events = events.filter(ev => !isDeletedEntryEvent(ev)); emit({ type: 'projects' }); }
      return r;
    },
    async proposeLayout(projectId, proposal) {
      const content = matrixStateEventContentFromLayoutProposal(proposal);
      const r = await transport.sendLayoutProposal(projectId, content);
      if (r.status === 'ok') await onState({ type: WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE, state_key: projectId, content });
      return r;
    },
    postRoomMessage: content => (typeof transport.postRoomMessage === 'function' ? transport.postRoomMessage(content) : Promise.resolve({ status: 'unsupported' })),
    canPostToRoom: () => typeof transport.postRoomMessage === 'function',
    snapshotIfDue,
    stop() { stopped = true; }
  };
}

const WigwagCoreExports = { backfilledProjectNameEntry,
  xlsxCrc32, xlsxDeflateRaw, xlsxU16, xlsxU32, XLSX_DOS_TIME, XLSX_DOS_DATE, xlsxBuildZip, xlsxInflateRaw, parseZipEntries, xlsxEscape, xlsxColLetter, xlsxDateSerial, xlsxDateTimeSerial, XLSX_PALETTE_HEX, xlsxFieldHref, xlsxBuildStyles, xlsxStylesXml, buildXlsxWorkbook, blankProjectFieldDefs, WIDTHS, defaultFieldDefs, defaultColumnOrder, canonicalColumnOrder, reconcileColumnOrder, TITLE_COL_ID, COMMENTS_COL_ID, SENTINEL_COLUMN_IDS, realColumnOrder, FORMAT_VERSION, STORAGE_NS, storageNamespacePrefix, STORAGE_KEY, SECRETS_KEY, PROJECTS_KEY, SESSION_PROJECT_KEY, IDENTITIES_KEY, AI_CLIENTS_KEY, COLUMN_WIDTHS_KEY, WRAP_KEY, COLUMN_ORDER_KEY, COLUMN_FILTERS_KEY, HIDDEN_FIELDS_KEY, LOCAL_FIELD_BINDINGS_KEY, LOCAL_DERIVED_ENTRY_IDS_KEY, LAYOUT_PROPOSAL_DEVICE_ID_KEY, CONNECTED_SOURCES_KEY, CONNECTED_SOURCE_RESERVED_KEYS, BUILTIN_CONNECTOR_KINDS, connectorKeyError, connectorSlotKeys, migrateConnectorKeys, pickSourceFields, slugifyConnectorKey, slugifyLabel, uniqueSlugId, newFieldId, newOptionId, UNSET_FILTER_VALUE, STALE_FILTER_VALUE, issueValueMatchesFilter, computeColumnFilterExcludedIds, tokenizeFilterQuery, parseFilterQuery, issueMatchesFieldToken, issueMatchesFieldTokens, computeFilterSuggestions, commitFilterSuggestion, COMMENT_READS_KEY, ISSUE_SUBSCRIPTIONS_KEY, SORT_KEY, SNAPSHOT_INGESTED_KEY, MENTION_NOTIFICATIONS_KEY, NOTIFIED_MENTIONS_KEY, NOTIFIED_MENTIONS_CAP, textMentionsEmail, truncate, splitHighlightSegments, inlineMarkdownRuns, formattedHighlightSegments, matchingIssuesByIdPrefix, splitEmbeddedWigwagLinks, relativeAge, fieldRefSearchText, JIRA_KEY_RE, SF_ID_PREFIXES, salesforceObjectTypeFromId, IDENTITY_PROXY_FIELDS, identityProxyFieldsFrom, refInfo, col, statusCategoryColorName, guessStatusFieldId, pickGithubFields, pickJiraFields, pickSalesforceFields, pickConnectorFields, connectorLinkText, escapeHtml, renderMarkdownInline, renderMarkdown, taskListLines, taskListProgress, toggleTaskLine, NO_TRUNCATE_KEY, commentGroupKey, latestCommentsById, deriveIssueValues, deriveIssueFieldRefs, ISSUE_DELETED_FIELD_ID, issueIsDeleted, RANK_FIELD_ID, isRankFieldId, implicitRankKey, isValidRankKey, issueRank, newIssueRankKey, rankMidpoint, rankKeyBetween, compareByRank, manualOrderIds, hydrateIssue, deriveFieldDefs, computeMergeStaleWarnings, lastKnownOptionLabels, optionLabelHistoryFor, isStaleOptionId, staleOptionLabel, coerceOptionId, coerceFieldValue, effectiveFieldDefs, entrySignatureState, issueEntrySignatureState, projectEntrySignatureState, FIELD_BINDING_KEYS, hasFieldBindingKeys, stripFieldBindingKeys, PROJECT_NAME_FIELD_ID, deriveProjectName, PROJECT_NOTES_FIELD_ID, deriveProjectNotes, PROJECT_CODE_FIELD_ID, deriveProjectCode, resolveProjectCode, isValidProjectCode, simpleStringHash, backfillProjectHistory, hydrateProject, ensureCommentsFieldDef, ensureTimestampFieldDefs, issueActivitySortKeys, issueTimestampValue, base64FromBytes, bytesFromBase64, base64FromText, textFromBase64, MATRIX_USER_ID_RE, principalKind, identityPrincipal, SIGN_ALG, JOSE_ALG_ES256, base64UrlFromBytes, bytesFromBase64Url, signEntryPayload, verifyEntryPayload, signableEntryPayload, signableProjectEntryPayload, redactedEntryPayload, redactedProjectEntryPayload, signableCommentEntryPayload, signableProjectCommentEntryPayload, RULE_NO_OPERAND_OPS, S, ruleCondition, ruleRowCriteria, ruleRowCondition, optionLabelForThen, ruleThenLiteral, compileRuleRows, parseRuleExpression, evaluateRuleExpression, ruleSyntaxErrorMessage, runRuleOrThrow, RULE_FUNCTIONS, RULE_METHODS, COLORS, PALETTE_ORDER, buildSource, normalizeRef, sourceRefHasFullData, evalRule, wigwagLandscape, landscapeSeed, ruleNeedsSourceData, isEmptyBoundValue, computeBoundValue, isRefLocallyLive, resolveRefSystem, parseGithubUrl, parseGitlabUrl, gitlabWebUrl, gitlabShortRef, pickGitlabFields, parseGithubShortId, githubTokenCreationUrl, GITHUB_TOKEN_LIST_URL, parseGithubTokenExpiryHeader, parseGithubNextLink, parseJiraKey, parseSalesforceId, hostFromUrl, buildWigwagUri, parseWigwagUri, builtinKindConfigured, builtinKindReachable, fieldLocalBindState, liveBindState, applyComputedToField, applyLinkedRules, applyLiveLinkedRules, computeBoundFieldRef, settleLinkedRules, sortValue, computeSortSnapshot, issueCreatedAt,
  importSigningKey, signWithKey, verifyPayload, advanceSortKey, commitSignedEntry,
  squashHistory, redactEntry, redactProjectEntry, displayValueForHistory, buildSourceText, keyRegistryEncoder, rehydrateKeyRef, humanFileSize, isImageFilename, parseJsonl, parseCsvText, CSV_ID_COLUMN_HEADER, looksLikeCsvText, nextPaletteColor, buildCsvImportPlan, entryKey, unionByKey, redactedCount, redactIssueContent, issueHasUnredactedContent, mergeIssuePair, computeIssueMerge, mergeHasRealChanges, computeFieldDefsMerge, computeDerivedChangeEntries,
  isPastedTextASingleUrl, wrapSelectionWithMarkdownLink,
  buildGithubContentsUrl, buildGithubContentsHeaders, buildGithubCommitMessage, githubCallError, countChangeEntries, middleTruncate, formatCountdown, pluralChanges, remoteChipModel, remoteMark, createProjectSync, createRoomConnection, discoverRoomProjects, legacyRoomProjectId, createDirectTransport, createWidgetTransport, getWidgetContext, createTauriMatrixFetch, DESKTOP_MATRIX_HOMESERVER, WIGWAG_SNAPSHOT_FORMAT, matrixItemsFromDoc, wigwagFileBodyFromMatrixItems, buildWigwagSnapshotFile, matrixItemsFromWigwagFile, pullGithubFile, pushGithubFile, probeGithubRepoAccess, computeHeaderMeshTriangles, columnFilterIsActive, localISODate, dateFilterPresetRanges,
  parseFlexibleDate, dateForFieldStorage, formatRelativeDate, formatDateDisplay,
  computeHeaderCompression, cellPaddingForWidth, computeAffordanceFade,
  WIGWAG_EXPORT_TYPE, WIGWAG_EXPORT_VERSION, canonicalRecordsText, computeContentSha256Hex, fingerprintPublicKey, buildExportEnvelope, parseExportEnvelope, verifyExportEnvelope,
  EXPORT_TRUST_KEY, lookupSenderTrust, classifySenderTrust, rememberSenderTrust, classifyExportProvenance,
  diff3Merge, formatDateLabel, provenanceMarkerSuffix, conflictMarkerLines, hasUnresolvedMergeMarkers, computeMergeProseEntries,
  MERGE_LOG_TYPE, MERGE_LOG_VERSION, mergeLogStorageKey, buildMergeRecord, buildMergeIssueSummary, latestEntryIdsByField,
  patchMergeSummaryResultEntryId, fieldStillSafeToRevert, computeMergeRollbackEntries,
  buildMergePreviewViewModel, buildMergeFieldTimeline, mergeRecordNeedsAttention, buildMergeFieldDiffLines, mergeSettledValueView, buildMergeIssueTimeline, mergeFieldRowEditCount, resolveFieldValueView,
  WIGWAG_MATRIX_ENTRY_TYPE, WIGWAG_MATRIX_EVENT_VERSION, matrixEventContentFromEntry, entryFromMatrixEvent, hydrateProjectFromMatrixTimeline,
  WIGWAG_MATRIX_PROJECT_STATE_TYPE, matrixStateEventContentFromProjectCreation, projectIdFromMatrixStateEvent, matrixStateEventContentFromProjectDeletion, deletedProjectIdFromMatrixStateEvent, deletedProjectIdsFromMatrixEvents, sendMatrixProjectStateEvent, getMatrixRoomState,
  WIGWAG_MATRIX_LAYOUT_PROPOSAL_TYPE, matrixStateEventContentFromLayoutProposal, layoutProposalFromMatrixStateEvent, layoutProposalProjectId, sendMatrixLayoutProposal, isModeratorForStateEvent,
  WIGWAG_MATRIX_SNAPSHOT_TYPE, encryptSnapshotPayload, decryptSnapshotPayload, matrixEventContentFromSnapshotManifest, snapshotManifestFromMatrixEvent, findLatestSnapshotManifests, resolveSnapshotPayload, decodeAllMatrixEntryItems, sendMatrixSnapshotManifest,
  resolveMatrixRoomAlias, fetchMatrixRoomEntries, sendMatrixRoomMessage, sendMatrixEntry, probeMatrixRoomAccess, searchMatchQuality, buildProjectTree, flattenProjectTree,
  fetchWithMatrixRetry429, uploadMatrixMedia, downloadMatrixMedia, parseMxcUri
};

// wigwag.html carries its own separately-maintained inline copy of this
// module (window.WigwagCore) instead of a <script src> to it, since
// wigwag.html's whole point is being one self-contained, offline-capable
// file -- an external file reference was never an option there, and that
// tradeoff is unrelated to this branch. This one IS meant for a plain
// <script> tag: the retired widget host page (tracker 6d5ce852) was a
// separate, non-portable, always-online file with no such constraint, so
// it could include this file directly rather than
// needing a THIRD hand-copied mirror. Existing require() consumers
// (wigwag-cli.js, wigwag-agent.js, wigwag-file-store.js, wigwag-core.test.js)
// are unaffected -- module.exports is still set exactly as before.
if (typeof module !== 'undefined' && module.exports) module.exports = WigwagCoreExports;
if (typeof window !== 'undefined') window.WigwagCore = WigwagCoreExports;
