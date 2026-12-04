// Draws the branded post picture (1080 x 1350, accepted by both Facebook and Instagram) on a canvas.
export const DESIGNS = [{ v: 'checklist', l: 'Checklist' }, { v: 'comparison', l: 'Numbered cards' }, { v: 'headline', l: 'Big headline' }];
const W = 1080, H = 1350, M = 80;
const FONT = 'Inter, system-ui, "Segoe UI", Arial, sans-serif';
const THEMES = {
  residential: { dark: '#12233F', accent: '#F2B441', light: '#F7F4EE', tag: 'SURREY HOMES' },
  commercial: { dark: '#102E2B', accent: '#F08A4B', light: '#F3F5F2', tag: 'SURREY COMMERCIAL' }
};

function lines(g, text, width) {
  const out = [];
  let cur = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && g.measureText(next).width > width) { out.push(cur); cur = word; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
// Shrinks the text until it fits the box, then draws it. Returns the y below the last line.
function block(g, text, x, y, width, { size, min = 24, weight = 700, color, max = 3, lead = 1.15, align = 'left' }) {
  let s = size, ls;
  for (;;) {
    g.font = `${weight} ${s}px ${FONT}`;
    ls = lines(g, text, width);
    if ((ls.length <= max && ls.every((l) => g.measureText(l).width <= width)) || s <= min) break;
    s -= 2;
  }
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'top';
  for (const l of ls.slice(0, max)) { g.fillText(l, x, y, width); y += s * lead; }
  g.textAlign = 'left';
  return y;
}
function box(g, x, y, w, h, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
function cover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height);
  const sw = w / k, sh = h / k;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}
function footer(g, t) {
  box(g, 0, H - 190, W, 190, 0, t.dark);
  g.fillStyle = t.accent;
  g.fillRect(0, H - 196, W, 6);
  block(g, 'Kartar Dhaul Personal Real Estate Corporation', W / 2, H - 150, W - 2 * M, { size: 36, color: '#FFFFFF', max: 1, align: 'center' });
  block(g, 'Zolo Realty Inc.  |  778-955-0703  |  kartardhaul.ca', W / 2, H - 92, W - 2 * M, { size: 32, weight: 500, color: '#FFFFFF', max: 1, align: 'center' });
}

export function draw(canvas, { kind, headline, points, design }, photo = null) {
  const t = THEMES[kind] || THEMES.residential;
  const pts = (points || []).map((p) => String(p).trim()).filter(Boolean).slice(0, 3);
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const darkPage = design === 'headline';
  box(g, 0, 0, W, H, 0, darkPage ? t.dark : t.light);
  const ink = darkPage ? '#FFFFFF' : t.dark;

  let y;
  if (photo) {
    cover(g, photo, 0, 0, W, 470);
    g.fillStyle = t.accent;
    g.fillRect(0, 470, W, 8);
    y = 520;
  } else if (design === 'checklist') {
    box(g, 0, 0, W, 560, 0, t.dark);
    y = 110;
  } else y = 120;
  const onDark = darkPage || (!photo && design === 'checklist');

  g.font = `700 28px ${FONT}`;
  const tagW = g.measureText(t.tag).width + 48;
  box(g, M, y, tagW, 56, 28, t.accent);
  block(g, t.tag, M + 24, y + 14, tagW, { size: 28, color: t.dark, max: 1 });
  y += 96;
  const big = design === 'headline' && !photo;
  y = block(g, headline, M, y, W - 2 * M, { size: big ? (String(headline).length > 28 ? 100 : 128) : photo ? 70 : String(headline).length > 40 ? 84 : 92, min: 44, weight: 800, color: onDark ? '#FFFFFF' : ink, max: big ? 4 : photo ? 2 : 3 });

  const top = Math.max(y + 50, !photo && design === 'checklist' ? 620 : 0);
  const room = H - 230 - top;
  const rowH = Math.min(190, room / Math.max(pts.length, 1));
  pts.forEach((p, i) => {
    const ry = top + i * rowH;
    const mid = ry + (rowH - 20) / 2;
    if (design === 'comparison') {
      box(g, M, ry, W - 2 * M, rowH - 20, 22, '#FFFFFF');
      box(g, M, ry, 130, rowH - 20, 22, t.dark);
      block(g, String(i + 1), M + 65, mid - 30, 100, { size: 60, color: t.accent, max: 1, align: 'center' });
    } else if (design === 'checklist') {
      box(g, M, mid - 34, 68, 68, 16, t.accent);
      g.strokeStyle = t.dark;
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(M + 18, mid + 2); g.lineTo(M + 30, mid + 15); g.lineTo(M + 51, mid - 13);
      g.stroke();
    } else {
      g.fillStyle = t.accent;
      g.fillRect(M, mid - 24, 10, 48);
    }
    const x = M + (design === 'comparison' ? 170 : design === 'checklist' ? 108 : 40);
    const size = photo ? 40 : 48;
    g.font = `600 ${size}px ${FONT}`;
    const n = Math.min(2, lines(g, p, W - M - x - 30).length);
    block(g, p, x, mid - (n * size * 1.15) / 2 + 2, W - M - x - 30, { size, weight: 600, color: ink, max: 2 });
  });
  footer(g, darkPage ? { ...t, dark: '#000000' } : t);
  return canvas;
}

export const toJpeg = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not make the picture.'))), 'image/jpeg', 0.9));
