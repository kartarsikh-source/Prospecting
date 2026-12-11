// Generic flyer templates -> one printable PDF with each lead's address stamped into the window area.
// The template is a one-page letter PDF with a blank window area. It is uploaded once per campaign and touch (Settings).
import { codeFor } from './schema.js';
import qrcode from './vendor/qrcode.js';
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js';
export const DEFAULT_POS = { x: 40, y: 152, size: 10, lineH: 16.5, maxW: 270 }; // points from the top-left; y = first baseline

// v2: where the code + QR sit on the flyer (points from the top-left). Default = the free strip beside the phone number.
export const CODE_POS = { x: 300, y: 682, size: 48 };
export const codeUrl = (code) => `https://kartardhaul.ca/contact.html?utm_source=flyer-${encodeURIComponent(code)}`;

function drawCode(page, h, font, bold, rgb, code) {
  const qr = qrcode(0, 'M');
  qr.addData(codeUrl(code));
  qr.make();
  const n = qr.getModuleCount();
  const cell = CODE_POS.size / n;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) page.drawRectangle({ x: CODE_POS.x + c * cell, y: h - CODE_POS.y - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: rgb(0, 0, 0) });
  }
  const tx = CODE_POS.x + CODE_POS.size + 8;
  page.drawText('Mention code ' + code, { x: tx, y: h - CODE_POS.y - 16, size: 9, font: bold, color: rgb(0.1, 0.1, 0.1) });
  page.drawText('or scan to reach me', { x: tx, y: h - CODE_POS.y - 28, size: 7.5, font, color: rgb(0.35, 0.35, 0.35) });
}

const winAnsi = (s) => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
const CITY = /^(surrey|langley|delta|north delta|white rock|abbotsford|richmond|burnaby|vancouver|new westminster|coquitlam|port coquitlam|port moody|maple ridge|pitt meadows|mission)\b/i;

// The four lines that show through the window: greeting, business name, street, city + postal code.
export function addressLines(l) {
  const parts = String(l.address || '').split(',').map((s) => s.trim()).filter(Boolean);
  let i = parts.findIndex((p, k) => k > 0 && CITY.test(p));
  if (i < 0) i = parts.length > 2 ? parts.length - 2 : parts.length;
  const street = parts.slice(0, i).join(', ');
  const city = parts.slice(i).join(', ');
  return ['The Owner or Manager', l.name, street, city].filter((x) => String(x || '').trim()).map(winAnsi);
}

// Returns PDF bytes: one page per lead. `lib` can be passed in for tests; in the browser pdf-lib loads on first use.
export async function buildBatchPdf(templateBlob, leads, pos = {}, lib) {
  const { PDFDocument, StandardFonts, rgb } = lib || (await import(PDFLIB));
  const p = { ...DEFAULT_POS, ...Object.fromEntries(Object.entries(pos).filter(([, v]) => Number.isFinite(v))) };
  const tpl = await PDFDocument.load(await templateBlob.arrayBuffer());
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.Helvetica);
  const bold = await out.embedFont(StandardFonts.HelveticaBold);
  for (const l of leads) {
    const [page] = await out.copyPages(tpl, [0]);
    out.addPage(page);
    const h = page.getSize().height;
    drawCode(page, h, font, bold, rgb, codeFor(l.campaign, (l.touches || 0) + 1));
    addressLines(l).forEach((t, i) => {
      const f = i === 1 ? bold : font;
      let size = p.size;
      while (size > 7 && f.widthOfTextAtSize(t, size) > p.maxW) size -= 0.5;
      page.drawText(t, { x: p.x, y: h - p.y - i * p.lineH, size, font: f, color: rgb(0.1, 0.1, 0.1) });
    });
  }
  return out.save();
}

// Open the finished PDF in a new tab (print from there). The tab opens first so pop-up blockers allow it.
export async function openPdf(makeBytes) {
  const w = window.open('', '_blank');
  const bytes = await makeBytes();
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  if (w) w.location = url;
  else Object.assign(document.createElement('a'), { href: url, download: 'flyers.pdf' }).click();
}
