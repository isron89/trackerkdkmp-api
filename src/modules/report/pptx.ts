/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
/* Konversi daftar request Google Slides API (yang disusun Deck_ di Code.gs/Trx.gs) → file .pptx (pptxgenjs).
 * Satuan Slides = point; slide 720×405 pt = 10×5.625 inci (LAYOUT_16x9). */
import PptxGenJSMod from 'pptxgenjs';

const PptxGenJS: any = (PptxGenJSMod as any).default ?? PptxGenJSMod;
const IN = (v: any) => (Number(v) || 0) / 72;
const hex = (c: any) => {
  if (!c) return null;
  const r = c.rgbColor || c;
  return ['red', 'green', 'blue']
    .map((k: any) =>
      Math.round((r[k] || 0) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
};
const colOf = (f: any) => (f && f.solidFill && f.solidFill.color ? hex(f.solidFill.color) : null);

function imgSize(buf: any): any {
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const m = buf[i + 1],
          len = buf.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
          return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + len;
      }
    }
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const c = buf.toString('ascii', 12, 16);
      if (c === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (c === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
  } catch {
    /* ukuran bawaan */
  }
  return { w: 1600, h: 1200 };
}
const SHAPE: any = {
  RECTANGLE: 'rect',
  ROUND_RECTANGLE: 'roundRect',
  ELLIPSE: 'ellipse',
  DIAMOND: 'diamond',
  TEXT_BOX: 'rect',
};
const ALIGN: any = { START: 'left', CENTER: 'center', END: 'right', JUSTIFIED: 'justify' };
const VAL: any = { TOP: 'top', MIDDLE: 'middle', BOTTOM: 'bottom' };

export interface PptxInput {
  title?: string;
  reqs: any[];
  images?: any[];
  replace?: any[];
}

/** daftar request Slides API -> .pptx (base64). Padanan lib/pptx.js build() */
export async function build(p: PptxInput): Promise<string> {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_16x9';
  pres.title = p.title || 'Laporan';
  pres.company = 'Tracker KDKMP';
  const slides: any[] = [],
    obj: any = {};
  // 1. kumpulkan model dari request
  (p.reqs || []).forEach((r: any) => {
    const k: any = Object.keys(r)[0],
      v = r[k];
    switch (k) {
      case 'createSlide': {
        const s = { id: v.objectId, els: [] };
        slides.push(s);
        obj[v.objectId] = s;
        break;
      }
      case 'createShape':
      case 'createTable':
      case 'createLine': {
        const e = v.elementProperties,
          s = obj[e.pageObjectId];
        if (!s) break;
        const t = e.transform || {},
          w = e.size ? e.size.width.magnitude : 0,
          h = e.size ? e.size.height.magnitude : 0;
        const o = {
          id: v.objectId,
          kind: k === 'createTable' ? 'table' : k === 'createLine' ? 'line' : v.shapeType,
          x: t.translateX || 0,
          y: t.translateY || 0,
          w: w * Math.abs(t.scaleX || 1),
          h: h * Math.abs(t.scaleY || 1),
          sx: t.scaleX || 1,
          sy: t.scaleY || 1,
          text: '',
          style: {},
          hl: [],
          align: 'START',
          valign: v.shapeType === 'TEXT_BOX' ? 'TOP' : 'MIDDLE',
          rows: v.rows,
          cols: v.columns,
          cells: {},
          colW: [],
          rowH: [],
          merges: [],
        };
        s.els.push(o);
        obj[v.objectId] = o;
        break;
      }
      case 'insertText': {
        const o = obj[v.objectId];
        if (!o) break;
        if (v.cellLocation) {
          const c = cell(o, v.cellLocation);
          c.text = (c.text || '') + v.text;
        } else o.text += v.text;
        break;
      }
      case 'updateTextStyle': {
        const o = obj[v.objectId];
        if (!o) break;
        const st = v.style || {},
          tgt = v.cellLocation ? cell(o, v.cellLocation) : o;
        const s: any = {};
        if (st.fontSize) s.size = st.fontSize.magnitude;
        if ('bold' in st) s.bold = !!st.bold;
        if ('italic' in st) s.italic = !!st.italic;
        if (st.foregroundColor) s.color = hex(st.foregroundColor.opaqueColor);
        if (st.fontFamily) s.font = st.fontFamily;
        if (v.textRange && v.textRange.type === 'FIXED_RANGE')
          (tgt.hl = tgt.hl || []).push({ a: v.textRange.startIndex, b: v.textRange.endIndex, s });
        else tgt.style = Object.assign(tgt.style || {}, s);
        break;
      }
      case 'updateParagraphStyle': {
        const o = obj[v.objectId];
        if (!o) break;
        const tgt = v.cellLocation ? cell(o, v.cellLocation) : o;
        if (v.style && v.style.alignment) tgt.align = v.style.alignment;
        break;
      }
      case 'updateShapeProperties': {
        const o = obj[v.objectId];
        if (!o) break;
        const sp = v.shapeProperties || {};
        if (sp.shapeBackgroundFill) o.fill = colOf(sp.shapeBackgroundFill);
        if (sp.outline) {
          if (sp.outline.propertyState === 'NOT_RENDERED') o.noLine = true;
          else {
            o.line = colOf(sp.outline.outlineFill);
            o.lineW = sp.outline.weight ? sp.outline.weight.magnitude : 0.75;
          }
        }
        if (sp.contentAlignment) o.valign = sp.contentAlignment;
        break;
      }
      case 'updateLineProperties': {
        const o = obj[v.objectId];
        if (!o) break;
        const lp = v.lineProperties || {};
        o.line = colOf(lp.lineFill) || o.line;
        if (lp.weight) o.lineW = lp.weight.magnitude;
        if (lp.dashStyle) o.dash = lp.dashStyle;
        break;
      }
      case 'updateTableColumnProperties': {
        const o = obj[v.objectId];
        if (!o) break;
        (v.columnIndices || []).forEach((i: any) => {
          o.colW[i] = v.tableColumnProperties.columnWidth.magnitude;
        });
        break;
      }
      case 'updateTableRowProperties': {
        const o = obj[v.objectId];
        if (!o) break;
        (v.rowIndices || []).forEach((i: any) => {
          o.rowH[i] = v.tableRowProperties.minRowHeight.magnitude;
        });
        break;
      }
      case 'updateTableCellProperties': {
        const o = obj[v.objectId];
        if (!o) break;
        const L = v.tableRange ? v.tableRange.location : { rowIndex: 0, columnIndex: 0 },
          rs = v.tableRange ? v.tableRange.rowSpan : o.rows,
          cs = v.tableRange ? v.tableRange.columnSpan : o.cols,
          tp = v.tableCellProperties || {};
        for (let i = 0; i < rs; i++)
          for (let j = 0; j < cs; j++) {
            const c = cell(o, { rowIndex: L.rowIndex + i, columnIndex: L.columnIndex + j });
            if (tp.tableCellBackgroundFill) c.fill = colOf(tp.tableCellBackgroundFill);
            if (tp.contentAlignment) c.valign = tp.contentAlignment;
          }
        break;
      }
      case 'updateTableBorderProperties': {
        const o = obj[v.objectId];
        if (!o) break;
        const bp = v.tableBorderProperties || {};
        o.border = { color: colOf(bp.tableBorderFill) || 'D9DEE5', w: bp.weight ? bp.weight.magnitude : 0.75 };
        break;
      }
      case 'mergeTableCells': {
        const o = obj[v.objectId];
        if (!o) break;
        const L = v.tableRange.location;
        o.merges.push({ r: L.rowIndex, c: L.columnIndex, rs: v.tableRange.rowSpan, cs: v.tableRange.columnSpan });
        break;
      }
      case 'deleteObject': {
        const s = obj[v.objectId];
        if (s && s.els) s.deleted = true;
        break;
      }
      default:
        break;
    }
  });
  function cell(o: any, l: any): any {
    const k = l.rowIndex + ',' + l.columnIndex;
    return o.cells[k] || (o.cells[k] = { text: '', style: {}, hl: [] });
  }
  // gambar: ganti kotak placeholder & gambar tambahan per slide
  const repl: any = {};
  (p.replace || []).forEach((x: any) => {
    repl[x.id] = x;
  });
  const extra: any = {};
  (p.images || []).forEach((x: any) => {
    (extra[x.slide] = extra[x.slide] || []).push(x);
  });

  function runs(o: any): any {
    const base = Object.assign({ size: 11, bold: false, color: '1F2933', font: 'Arial' }, o.style || {}),
      txt = String(o.text || '').replace(/\n$/, '');
    const cuts = new Set([0, txt.length]);
    (o.hl || []).forEach((h: any) => {
      cuts.add(Math.max(0, Math.min(h.a, txt.length)));
      cuts.add(Math.max(0, Math.min(h.b, txt.length)));
    });
    const pts = Array.from(cuts).sort((a: any, b: any) => a - b),
      out: any[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a: any = pts[i],
        b: any = pts[i + 1];
      if (b <= a) continue;
      let st = Object.assign({}, base);
      (o.hl || []).forEach((h: any) => {
        if (h.a <= a && h.b >= b) st = Object.assign(st, h.s);
      });
      const piece = txt.slice(a, b),
        lines = piece.split('\n');
      lines.forEach((ln: any, j: any) =>
        out.push({
          text: ln,
          options: {
            fontSize: st.size,
            bold: st.bold,
            italic: st.italic,
            color: st.color,
            fontFace: st.font,
            breakLine: j < lines.length - 1,
          },
        }),
      );
    }
    return out.length ? out : [{ text: '', options: { fontSize: base.size } }];
  }

  for (const s of slides) {
    if (s.deleted) continue;
    const sl = pres.addSlide();
    sl.background = { color: 'FFFFFF' };
    for (const o of s.els) {
      const x = IN(o.x),
        y = IN(o.y),
        w = IN(o.w),
        h = IN(o.h);
      if (o.kind === 'line') {
        sl.addShape(pres.ShapeType.line, {
          x: IN(o.sx < 0 ? o.x - o.w : o.x),
          y: IN(o.sy < 0 ? o.y - o.h : o.y),
          w: Math.max(w, 0.0001),
          h: Math.max(h, 0.0001),
          flipH: o.sx < 0 !== o.sy < 0 ? true : false,
          line: {
            color: o.line || '000000',
            width: o.lineW || 1,
            dashType: o.dash ? (o.dash === 'DOT' ? 'sysDot' : 'dash') : 'solid',
          },
        });
        continue;
      }
      if (o.kind === 'table') {
        addTable(sl, o);
        continue;
      }
      const rp = repl[o.id];
      if (rp) {
        const buf = Buffer.from(rp.b64, 'base64'),
          d = imgSize(buf);
        sl.addImage({
          data: 'data:' + (rp.mime || 'image/jpeg') + ';base64,' + rp.b64,
          x,
          y,
          w: d.w / 96,
          h: d.h / 96,
          sizing: { type: rp.crop ? 'cover' : 'contain', w, h },
        });
        continue;
      }
      const shape = pres.ShapeType[SHAPE[o.kind] || 'rect'] || pres.ShapeType.rect;
      const fill = o.kind === 'TEXT_BOX' && !o.fill ? undefined : o.fill ? { color: o.fill } : undefined;
      const line = o.line && !o.noLine ? { color: o.line, width: o.lineW || 0.75 } : { type: 'none' };
      const base = {
        x,
        y,
        w,
        h,
        shape,
        fill,
        line,
        rectRadius: o.kind === 'ROUND_RECTANGLE' ? Math.min(w, h) * 0.16 : undefined,
      };
      if (o.text)
        sl.addText(
          runs(o),
          Object.assign(base, {
            align: ALIGN[o.align] || 'left',
            valign: VAL[o.valign] || 'middle',
            margin: o.kind === 'TEXT_BOX' ? [7.2, 7.2, 3.6, 3.6] : [3, 3, 2, 2],
            fit: 'none',
            wrap: true,
            fontFace: 'Arial',
          }),
        );
      else if (o.kind !== 'TEXT_BOX' || o.fill) sl.addShape(shape, base);
    }
    (extra[s.id] || []).forEach((im: any) => {
      sl.addImage({
        data: 'data:' + (im.mime || 'image/png') + ';base64,' + im.b64,
        x: IN(im.x),
        y: IN(im.y),
        w: IN(im.w),
        h: IN(im.h),
      });
    });
  }
  function addTable(sl: any, o: any): any {
    const covered: any = {};
    const M: any = {};
    o.merges.forEach((m: any) => {
      M[m.r + ',' + m.c] = m;
      for (let i = 0; i < m.rs; i++) for (let j = 0; j < m.cs; j++) if (i || j) covered[m.r + i + ',' + (m.c + j)] = 1;
    });
    const rows: any[] = [];
    for (let r = 0; r < o.rows; r++) {
      const row: any[] = [];
      for (let c = 0; c < o.cols; c++) {
        if (covered[r + ',' + c]) continue;
        const ce = o.cells[r + ',' + c] || { text: '', style: {}, hl: [] },
          st = Object.assign({ size: 8, color: '1F2933' }, ce.style || {}),
          m = M[r + ',' + c];
        row.push({
          text: String(ce.text || ''),
          options: {
            fill: ce.fill ? { color: ce.fill } : undefined,
            color: st.color,
            bold: !!st.bold,
            fontSize: st.size,
            fontFace: st.font || 'Arial',
            align: ALIGN[ce.align] || 'left',
            valign: VAL[ce.valign] || 'middle',
            colspan: m && m.cs > 1 ? m.cs : undefined,
            rowspan: m && m.rs > 1 ? m.rs : undefined,
            margin: [2, 4, 2, 4],
          },
        });
      }
      rows.push(row);
    }
    const colW: any[] = [];
    for (let c = 0; c < o.cols; c++) colW.push(IN(o.colW[c] || o.w / o.cols));
    const rowH: any[] = [];
    for (let r = 0; r < o.rows; r++) rowH.push(IN(o.rowH[r] || 17));
    const b = o.border || { color: 'D9DEE5', w: 0.75 };
    sl.addTable(rows, {
      x: IN(o.x),
      y: IN(o.y),
      colW,
      rowH,
      border: { type: 'solid', color: b.color, pt: b.w },
      autoPage: false,
    });
  }
  const b64 = await pres.write({ outputType: 'base64' });
  return b64;
}
