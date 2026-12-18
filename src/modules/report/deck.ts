/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, prefer-const, @typescript-eslint/no-unused-vars, @typescript-eslint/no-this-alias */
/**
 * Pembangun slide laporan PPT: Deck_ (Code.gs:1155–1493, Trx.gs:360–445, 900–977, 1250–1544).
 * menghasilkan daftar request Google Slides APIa, lalu dikonversi ke .pptx oleh pptx.ts (padanan lib/pptx.js).
 * Tipe longgar (any) disengaja: modul ini murni tata letak dan dijaga oleh uji paritas
 */
import { FORMS_DATA } from '../../domain/legacy/forms.data.js';
import { stageOf } from '../lokasi/index.service.js';
import { harianSummary, ymdAdd } from '../map/map.service.js';

const SHORT_: any = {
  akses_truk: 'Akses truk LPG',
  perkerasan: 'Perkerasan jalan memadai',
  bebas_banjir: 'Bebas rawan banjir',
  padat_penduduk: 'Lingkungan padat penduduk',
  jarak_pangkalan: 'Jarak > 100 m dari pangkalan',
  dok_rekomendasi: 'Surat rekomendasi Camat/Kades',
  dok_nib: 'NIB KBLI 47772',
  dok_ktp: 'KTP penanggung jawab',
  dok_rekening: 'Rekening bank persepsi',
  sarana_gadget: 'Perangkat & internet (MAP)',
  sarana_apar: 'APAR',
  sarana_timbangan: 'Timbangan digital',
  mampu_map: 'Mampu operasikan MAP',
};
const C_: any = {
  navy: '#0B2545',
  ink: '#1F2933',
  mute: '#6B7785',
  line: '#D9DEE5',
  bg: '#F5F7FA',
  white: '#FFFFFF',
  blue: '#2563EB',
  green: '#16A34A',
  amber: '#D97706',
  red: '#DC2626',
  teal: '#0E7490',
};
const PO_ST_: any[] = [
  ['Belum ada PO', '#9AA5B1'],
  ['Menunggu kirim', '#2563EB'],
  ['Menunggu tagih', '#D97706'],
  ['Menunggu bayar', '#7C3AED'],
  ['Lewat jatuh tempo', '#DC2626'],
  ['Lunas semua', '#16A34A'],
];
const BULAN_: any[] = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const OP_LBL_: any[] = ['Belum dicek', 'Operasional', 'Belum Operasional', 'Tutup Sementara', 'Tidak Ditemukan'];
export const SAM_ORDER_ = [
  'Lampung',
  'Sumsel',
  'Cirebon',
  'Bandung',
  'Karawang',
  'Sukabumi',
  'Banten',
  'Jabode',
  'Semarang',
  'Yogyakarta',
  'Tegal',
  'Kediri',
  'Surabaya',
  'Malang',
];
export function shortLabel_(k?: any, l?: any): any {
  return SHORT_[k] || l;
}
export function el_(pg?: any, x?: any, y?: any, w?: any, h?: any): any {
  return {
    pageObjectId: pg,
    size: { width: { magnitude: w, unit: 'PT' }, height: { magnitude: h, unit: 'PT' } },
    transform: { scaleX: 1, scaleY: 1, translateX: x, translateY: y, unit: 'PT' },
  };
}
export function rgb_(hex?: any): any {
  hex = hex.replace('#', '');
  return {
    rgbColor: {
      red: parseInt(hex.substr(0, 2), 16) / 255,
      green: parseInt(hex.substr(2, 2), 16) / 255,
      blue: parseInt(hex.substr(4, 2), 16) / 255,
    },
  };
}
export function heat_(f?: any): any {
  return f >= 0.7 ? '#16A34A' : f >= 0.3 ? '#F59E0B' : '#DC2626';
}
export function heatSoft_(f?: any): any {
  return f >= 0.7 ? '#DCFCE7' : f >= 0.3 ? '#FEF3C7' : '#FEE2E2';
}
export function fmt_(n?: any): any {
  return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
export function pct_(f?: any): any {
  return (Math.round((f || 0) * 1000) / 10).toString().replace('.', ',') + '%';
}
export function trunc_(s?: any, n?: any): any {
  s = String(s || '');
  return s.length > n ? s.substring(0, n - 1) + '…' : s;
}
export function fmtN_(v?: any): any {
  return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
export function fmtP_(v?: any): any {
  return (Math.round(v * 10000) / 100).toFixed(2).replace('.', ',') + '%';
}
export function tglID_(s?: any): any {
  s = String(s || '').substring(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '-';
  let p = s.split('-');
  return (
    Number(p[2]) +
    ' ' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(p[1]) - 1] +
    ' ' +
    p[0]
  );
}
export function tglPendek_(s?: any): any {
  let p = String(s).split('-');
  return (
    Number(p[2]) +
    ' ' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(p[1]) - 1]
  );
}
export function pill_(
  deck?: any,
  pg?: any,
  x?: any,
  y?: any,
  w?: any,
  h?: any,
  txt?: any,
  fill?: any,
  size?: any,
): any {
  deck.rect(pg, x, y, w, h, fill, 'ROUND_RECTANGLE');
  deck.text(pg, x, y, w, h, txt, { size: size || 7, bold: true, color: C_.white, align: 'CENTER' });
}
export function profStatus_(p?: any): any {
  let op =
    p.op !== undefined
      ? Number(p.op) || 0
      : ({ Operasional: 1, 'Belum Operasional': 2, 'Tutup Sementara': 3, 'Tidak Ditemukan': 4 } as any)[
          p.m['Operasional Status']
        ] || (/operasional/i.test(p.m['Gerai Operasi (sumber)'] || '') ? 1 : 0);
  let po = !!((p.sim && p.sim.qty > 0) || p.poIdx > 0),
    sal = !!((p.sim && p.sim.total > 0) || (p.ringkas && p.ringkas.terima > 0) || p.totTerima > 0);
  return { op: op, opTxt: OP_LBL_[op], po: po, sal: sal };
}
export function blnFill_(A?: any, n?: any): any {
  if (!A.length) return [];
  let mp: any = {};
  A.forEach((b?: any) => {
    mp[b[0]] = b;
  });
  let last = A[A.length - 1][0],
    y = Number(last.substr(0, 4)),
    m = Number(last.substr(5, 2)),
    out: any[] = [];
  for (let i = 0; i < n; i++) {
    let k = y + '-' + ('0' + m).slice(-2);
    out.unshift(mp[k] || [k, 0, 0, null, 0, 0]);
    if (--m < 1) {
      m = 12;
      y--;
    }
  }
  while (out.length > 1 && !mp[out[0][0]]) out.shift();
  return out;
}
export function sampleEvidence_(rows?: any): any {
  let by: any = {},
    tiers: any[] = [
      (r?: any) => {
        return r[10] === 2 && r[25] > 0;
      },
      (r?: any) => {
        return r[10] !== 1 && r[25] > 0;
      },
      (r?: any) => {
        return r[10] === 2;
      },
      (r?: any) => {
        return r[10] !== 1 && r[9] > 0;
      },
    ],
    bo: any[] = [];
  for (let t = 0; t < tiers.length && !bo.length; t++) bo = rows.filter(tiers[t]); // utamakan Belum Operasional yang sudah ada foto survey
  bo.forEach((r?: any) => {
    let k = r[7] || '-';
    if (!by[k] || String(r[15]) > String(by[k][15])) by[k] = r;
  });
  let so = (s?: any) => {
    let i = SAM_ORDER_.indexOf(s);
    return i < 0 ? 99 : i;
  };
  return Object.keys(by)
    .map((k?: any) => {
      return by[k];
    })
    .sort((a?: any, b?: any) => {
      return a[6] < b[6] ? -1 : a[6] > b[6] ? 1 : so(a[7]) - so(b[7]);
    });
}
export class DeckBase {
  [k: string]: any;
  title: string;
  id = 'pres';
  req: any[] = [];
  n = 0;
  page = 0;
  /** slide kosong bawaan presentasi baru (dihapus saat flush, seperti Slides API) */
  first: string | null = 'awal_pres';
  images: { slide: string; b64: string; mime: string; w: number; h: number; x: number; y: number }[] = [];
  photos: { id: string; fileId: string }[] = [];
  /** status PO per KDKMP (trxPerId_) — diisi layanan laporan sebelum trxGroupSlide */
  trxPer: Record<string, any> = {};
  /** now_() saat laporan dibuat */
  nowStr = '';
  constructor(
    title: string,
    private rand: () => number = Math.random,
  ) {
    this.title = title;
  }
  /** flush: pada Slides API mengirim batchUpdate; di sini request tetap di memori untuk pptx */
  flush(): void {
    if (this.first) {
      this.req.push({ deleteObject: { objectId: this.first } });
      this.first = null;
    }
  }
  /** insertImage (SlidesApp; shim lib/gas.js: gambar 400×225 lalu diskalakan) */
  insertImage(slideId: string, b64: string): void {
    const img = { slide: slideId, b64, mime: 'image/png', w: 400, h: 225, x: 0, y: 0 };
    const maxW = 664;
    const maxH = 280;
    const r = Math.min(maxW / img.w, maxH / img.h);
    img.w = img.w * r;
    img.h = img.h * r;
    img.x = 28 + (maxW - img.w) / 2;
    img.y = 96;
    this.images.push(img);
  }
  oid(p?: any): any {
    this.n++;
    return (p || 'o') + '_' + this.n + '_' + Math.floor(this.rand() * 1e6);
  } //END oid
  slide(title?: any, sub?: any): any {
    let id = this.oid('s');
    this.page++;
    this.req.push({ createSlide: { objectId: id, slideLayoutReference: { predefinedLayout: 'BLANK' } } });
    if (title) {
      this.rect(id, 0, 0, 720, 4, C_.navy);
      this.text(id, 28, 14, 560, 30, title, { size: 20, bold: true, color: C_.navy });
      if (sub) this.text(id, 28, 42, 560, 18, sub, { size: 9, color: C_.mute });
      this.text(id, 600, 380, 100, 16, 'Tracker KDKMP • ' + this.page, { size: 8, color: C_.mute, align: 'END' });
    }
    return id;
  } //END slide
  rect(pg?: any, x?: any, y?: any, w?: any, h?: any, fill?: any, shape?: any, outline?: any): any {
    let id = this.oid('r');
    this.req.push({
      createShape: { objectId: id, shapeType: shape || 'RECTANGLE', elementProperties: el_(pg, x, y, w, h) },
    });
    let sp: any = {
      shapeBackgroundFill: { solidFill: { color: rgb_(fill) } },
      outline: outline
        ? { outlineFill: { solidFill: { color: rgb_(outline) } }, weight: { magnitude: 0.75, unit: 'PT' } }
        : { propertyState: 'NOT_RENDERED' },
    };
    this.req.push({
      updateShapeProperties: {
        objectId: id,
        shapeProperties: sp,
        fields: outline
          ? 'shapeBackgroundFill.solidFill.color,outline.outlineFill.solidFill.color,outline.weight'
          : 'shapeBackgroundFill.solidFill.color,outline.propertyState',
      },
    });
    return id;
  } //END rect
  text(pg?: any, x?: any, y?: any, w?: any, h?: any, txt?: any, o?: any): any {
    o = o || {};
    txt = String(txt);
    if (!txt) return null;
    let id = this.oid('t');
    this.req.push({ createShape: { objectId: id, shapeType: 'TEXT_BOX', elementProperties: el_(pg, x, y, w, h) } });
    this.req.push({ insertText: { objectId: id, text: txt } });
    this.req.push({
      updateTextStyle: {
        objectId: id,
        textRange: { type: 'ALL' },
        fields: 'fontSize,bold,foregroundColor,fontFamily',
        style: {
          fontSize: { magnitude: o.size || 11, unit: 'PT' },
          bold: !!o.bold,
          foregroundColor: { opaqueColor: rgb_(o.color || C_.ink) },
          fontFamily: 'Arial',
        },
      },
    });
    this.req.push({
      updateParagraphStyle: {
        objectId: id,
        textRange: { type: 'ALL' },
        fields: 'alignment',
        style: { alignment: o.align || 'START' },
      },
    });
    this.req.push({
      updateShapeProperties: {
        objectId: id,
        fields: 'contentAlignment',
        shapeProperties: { contentAlignment: o.valign || 'MIDDLE' },
      },
    });
    return id;
  } //END text
  bar(pg?: any, x?: any, y?: any, w?: any, h?: any, frac?: any, color?: any): any {
    this.rect(pg, x, y, w, h, '#E8ECF1');
    let fw = Math.max(0, Math.min(1, frac || 0)) * w;
    if (fw >= 1) this.rect(pg, x, y, fw, h, color);
  } //END bar
  table(pg?: any, x?: any, y?: any, colW?: any, rows?: any, o?: any): any {
    o = o || {};
    let id = this.oid('tb');
    let nR = rows.length,
      nC = rows[0].length;
    let tw = colW.reduce((a?: any, b?: any) => {
      return a + b;
    }, 0);
    this.req.push({
      createTable: { objectId: id, elementProperties: el_(pg, x, y, tw, nR * 18), rows: nR, columns: nC },
    });
    let self = this;
    colW.forEach((w?: any, i?: any) => {
      self.req.push({
        updateTableColumnProperties: {
          objectId: id,
          columnIndices: [i],
          fields: 'columnWidth',
          tableColumnProperties: { columnWidth: { magnitude: w, unit: 'PT' } },
        },
      });
    });
    self.req.push({
      updateTableBorderProperties: {
        objectId: id,
        borderPosition: 'ALL',
        fields: 'tableBorderFill.solidFill.color,weight',
        tableRange: { location: { rowIndex: 0, columnIndex: 0 }, rowSpan: nR, columnSpan: nC },
        tableBorderProperties: {
          tableBorderFill: { solidFill: { color: rgb_(C_.line) } },
          weight: { magnitude: 0.5, unit: 'PT' },
        },
      },
    });
    self.req.push({
      updateTableCellProperties: {
        objectId: id,
        fields: 'tableCellBackgroundFill.solidFill.color,contentAlignment',
        tableRange: { location: { rowIndex: 0, columnIndex: 0 }, rowSpan: 1, columnSpan: nC },
        tableCellProperties: {
          tableCellBackgroundFill: { solidFill: { color: rgb_(C_.navy) } },
          contentAlignment: 'MIDDLE',
        },
      },
    });
    rows.forEach((row?: any, ri?: any) => {
      row.forEach((cell?: any, ci?: any) => {
        let t = cell && typeof cell === 'object' ? cell : { v: cell };
        let s = t.v === null || t.v === undefined ? '' : String(t.v);
        if (t.fill)
          self.req.push({
            updateTableCellProperties: {
              objectId: id,
              fields: 'tableCellBackgroundFill.solidFill.color',
              tableRange: { location: { rowIndex: ri, columnIndex: ci }, rowSpan: 1, columnSpan: 1 },
              tableCellProperties: { tableCellBackgroundFill: { solidFill: { color: rgb_(t.fill) } } },
            },
          });
        if (!s) return;
        let loc: any = { rowIndex: ri, columnIndex: ci };
        self.req.push({ insertText: { objectId: id, cellLocation: loc, text: s } });
        self.req.push({
          updateTextStyle: {
            objectId: id,
            cellLocation: loc,
            textRange: { type: 'ALL' },
            fields: 'fontSize,bold,foregroundColor,fontFamily',
            style: {
              fontSize: { magnitude: o.size || 8, unit: 'PT' },
              bold: ri === 0 || !!t.bold,
              fontFamily: 'Arial',
              foregroundColor: { opaqueColor: rgb_(ri === 0 ? C_.white : t.color || C_.ink) },
            },
          },
        });
        if (ci > 0)
          self.req.push({
            updateParagraphStyle: {
              objectId: id,
              cellLocation: loc,
              textRange: { type: 'ALL' },
              fields: 'alignment',
              style: { alignment: 'CENTER' },
            },
          });
      });
    });
    return id;
  } //END table
  cover(title?: any, tagline?: any, sub?: any, total?: any): any {
    let s = this.slide();
    this.rect(s, 0, 0, 720, 405, C_.navy);
    this.rect(s, 40, 120, 6, 110, C_.amber);
    this.text(s, 58, 112, 600, 70, title, { size: 30, bold: true, color: C_.white, valign: 'TOP' });
    this.text(s, 58, 178, 600, 24, tagline, { size: 13, color: '#C9D6E8' });
    this.text(s, 58, 206, 600, 22, sub, { size: 11, color: '#C9D6E8' });
    this.text(s, 58, 300, 400, 40, fmt_(total) + ' KDKMP dalam lingkup laporan', {
      size: 14,
      bold: true,
      color: C_.white,
    });
  } //END cover
  summary(K?: any, sub?: any): any {
    let s = this.slide('Ringkasan Progres', sub),
      self = this;
    let steps: any[] = [
      ['1', 'Survey Lokasi', K.survey, K.total, 'target: seluruh lokasi KDKMP', C_.blue],
      ['2', 'Gerai Operasional', K.ops, K.survey, 'target: lokasi yang sudah disurvey', C_.amber],
      [
        '3',
        'Gerai Sudah Penyaluran LPG',
        K.olops,
        K.tgtOl,
        'target: gerai operasional' +
          (K.olopsNG ? ' + ' + fmt_(K.olopsNG) + ' gerai belum operasional yg sudah penyaluran' : ''),
        C_.green,
      ],
    ];
    steps.forEach((t?: any, i?: any) => {
      let x = 28 + i * 226,
        w = 204,
        f = t[3] ? t[2] / t[3] : 0;
      self.rect(s, x, 68, w, 132, C_.bg);
      self.rect(s, x, 68, w, 4, t[5]);
      self.text(s, x + 10, 76, w - 20, 18, 'TAHAP ' + t[0] + ' · ' + t[1].toUpperCase(), {
        size: 8,
        bold: true,
        color: t[5],
      });
      self.text(s, x + 10, 96, w - 20, 30, fmt_(t[2]), { size: 24, bold: true, color: C_.navy });
      self.text(s, x + 10, 126, w - 20, 16, 'dari ' + fmt_(t[3]) + ' target (' + t[4].replace('target: ', '') + ')', {
        size: 7,
        color: C_.mute,
      });
      self.bar(s, x + 10, 148, w - 64, 9, f, t[5]);
      self.text(s, x + w - 52, 142, 46, 20, pct_(f), { size: 11, bold: true, color: t[5], align: 'END' });
      self.text(s, x + 10, 164, w - 20, 16, 'Belum tercapai: ' + fmt_(t[3] - t[2]), { size: 9, color: C_.ink });
      if (i === 0)
        self.text(
          s,
          x + 10,
          180,
          w - 20,
          16,
          'Agen ditugaskan: ' +
            fmt_(K.agenSurvey) +
            ' (' +
            pct_(K.survey ? K.agenSurvey / K.survey : 0) +
            ' dari tersurvey)',
          { size: 8, bold: true, color: '#7C3AED' },
        );
      if (i < 2) self.text(s, x + w + 2, 120, 20, 24, '→', { size: 16, bold: true, color: C_.mute, align: 'CENTER' });
    });
    // corong: semua relatif terhadap total lokasi
    this.text(s, 28, 210, 660, 18, 'Corong dari ' + fmt_(K.total) + ' lokasi target', {
      size: 11,
      bold: true,
      color: C_.navy,
    });
    let rows: any[] = [
      ['Target lokasi survey', K.total, '#9AA5B1'],
      ['Sudah survey', K.survey, C_.blue],
      ['Gerai operasional', K.ops, C_.amber],
      ['Gerai sudah penyaluran LPG', K.olops, C_.green],
    ];
    rows.forEach((r?: any, i?: any) => {
      let yy = 234 + i * 26,
        f = K.total ? r[1] / K.total : 0;
      self.text(s, 28, yy, 170, 20, r[0], { size: 9, color: C_.ink });
      self.bar(s, 200, yy + 5, 380, 12, f, r[2]);
      self.text(s, 586, yy, 110, 20, fmt_(r[1]) + '  (' + pct_(f) + ')', { size: 9, bold: true });
    });
    let notes: any[] = [];
    if (K.layak + K.bersyarat + K.tidak)
      notes.push(
        'Hasil survey aplikasi: ' +
          fmt_(K.layak) +
          ' layak • ' +
          fmt_(K.bersyarat) +
          ' bersyarat • ' +
          fmt_(K.tidak) +
          ' tidak layak.',
      );
    if (K.anomGerai)
      notes.push(fmt_(K.anomGerai) + ' gerai tercatat operasional tetapi belum disurvey (masuk target survey).');
    if (K.anomOutlet)
      notes.push(
        fmt_(K.anomOutlet) +
          ' gerai sudah penyaluran LPG tetapi status gerainya belum operasional — sudah dihitung di tahap 3, status gerai perlu diperbarui.',
      );
    if (notes.length) this.text(s, 28, 344, 664, 34, notes.join('\n'), { size: 8, color: C_.mute, valign: 'TOP' });
  } //END summary
  imageSlide(title?: any, sub?: any): any {
    let s = this.slide(title, sub);
    this._imgSlide = s;
    let self = this;
    FORMS_DATA.STAGES.forEach((st?: any, i?: any) => {
      let x = 28 + (i % 2) * 330,
        y = 62 + Math.floor(i / 2) * 11;
      self.rect(s, x, y + 3, 6, 6, st.color, 'ELLIPSE');
      self.text(s, x + 8, y, 318, 12, st.label, { size: 7, color: C_.ink });
    });
    return s;
  } //END imageSlide
  bubbleMap(title?: any, sub?: any, groups?: any): any {
    let s = this.slide(title, sub);
    let g = groups.filter((x?: any) => {
      return x.lat !== null;
    });
    if (!g.length) {
      this.text(s, 28, 180, 660, 30, 'Tidak ada koordinat dalam lingkup ini.', {
        size: 12,
        color: C_.mute,
        align: 'CENTER',
      });
      return;
    }
    let la = g.map((x?: any) => {
        return x.lat;
      }),
      lo = g.map((x?: any) => {
        return x.lng;
      });
    let minLa = Math.min.apply(null, la),
      maxLa = Math.max.apply(null, la),
      minLo = Math.min.apply(null, lo),
      maxLo = Math.max.apply(null, lo);
    let dLa = Math.max(maxLa - minLa, 0.05),
      dLo = Math.max(maxLo - minLo, 0.05);
    let RM = g.length > 60 ? 16 : 20;
    let X0 = 28,
      Y0 = 70,
      W = 544,
      Hh = 304;
    let iw = W - 2 * RM,
      ih = Hh - 2 * RM;
    let sc = Math.min(iw / dLo, ih / dLa);
    let ox = X0 + RM + (iw - dLo * sc) / 2,
      oy = Y0 + RM + (ih - dLa * sc) / 2;
    let mxT = Math.max.apply(
      null,
      g.map((x?: any) => {
        return x.total;
      }),
    );
    this.rect(s, X0, Y0, W, Hh, '#F2F6FA');
    let self = this;
    g.sort((a?: any, b?: any) => {
      return b.total - a.total;
    });
    g.forEach((x?: any, i?: any) => {
      let r = Math.max(4, Math.sqrt(x.total / mxT) * RM);
      let cx = ox + (x.lng - minLo) * sc,
        cy = oy + (maxLa - x.lat) * sc;
      self.rect(s, cx - r, cy - r, 2 * r, 2 * r, heat_(x.pSurvey), 'ELLIPSE', C_.white);
    });
    g.slice(0, 7).forEach((x?: any) => {
      let r = Math.max(4, Math.sqrt(x.total / mxT) * RM);
      let cx = ox + (x.lng - minLo) * sc,
        cy = oy + (maxLa - x.lat) * sc;
      self.text(
        s,
        cx - 60,
        cy + r - 2,
        120,
        14,
        x.name.replace(/^(Kabupaten|Kota Administrasi|Kota) /, '') + ' ' + pct_(x.pSurvey),
        { size: 7, color: C_.ink, align: 'CENTER' },
      );
    });
    // legenda
    this.text(s, 580, 82, 120, 16, 'Warna = % sudah survey', { size: 8, bold: true });
    [
      [0.1, '< 30%'],
      [0.5, '30–70%'],
      [0.9, '> 70%'],
    ].forEach((l?: any, i?: any) => {
      self.rect(s, 582, 104 + i * 18, 10, 10, heat_(l[0]), 'ELLIPSE');
      self.text(s, 596, 100 + i * 18, 100, 16, l[1], { size: 8 });
    });
    this.text(s, 580, 160, 120, 40, 'Ukuran = jumlah KDKMP', { size: 8, bold: true, valign: 'TOP' });
    // 5 teratas
    this.text(s, 580, 196, 125, 16, 'Terbanyak:', { size: 8, bold: true });
    g.slice(0, 8).forEach((x?: any, i?: any) => {
      self.text(
        s,
        580,
        212 + i * 16,
        125,
        15,
        trunc_(x.name.replace(/^(Kabupaten|Kota Administrasi|Kota) /, ''), 16) +
          '  ' +
          fmt_(x.total) +
          ' • ' +
          pct_(x.pSurvey),
        { size: 7 },
      );
    });
  } //END bubbleMap
  tables(title?: any, sub?: any, groups?: any, perPage?: any, maxPages?: any, noTotal?: any): any {
    let head: any[] = [
      'Nama',
      'Target Lokasi',
      'Sudah Survey',
      '% Survey',
      'Gerai Ops',
      '% dr Survey',
      'Agen (gerai ops)',
      'Sudah Penyaluran',
      '% dr Gerai',
    ];
    let colW: any[] = [176, 54, 54, 56, 54, 60, 62, 54, 60];
    let pages = Math.min(maxPages || 99, Math.ceil(groups.length / perPage));
    let cell = (f?: any) => {
      return { v: pct_(f), fill: heatSoft_(f) };
    };
    for (let p = 0; p < pages; p++) {
      let chunk = groups.slice(p * perPage, (p + 1) * perPage);
      let s = this.slide(title + (pages > 1 ? ' (' + (p + 1) + '/' + pages + ')' : ''), sub);
      let rows: any[] = [head];
      chunk.forEach((g?: any) => {
        rows.push([
          trunc_(g.name, 34),
          fmt_(g.total),
          fmt_(g.survey),
          cell(g.pSurvey),
          fmt_(g.ops),
          cell(g.pOps),
          fmt_(g.agenOps),
          fmt_(g.olops),
          cell(g.pOutlet),
        ]);
      });
      if (pages === 1 && groups.length > 1 && !noTotal) {
        let t: any = { total: 0, survey: 0, ops: 0, agenOps: 0, olops: 0, tgtOl: 0 };
        groups.forEach((g?: any) => {
          Object.keys(t).forEach((k?: any) => {
            t[k] += g[k];
          });
        });
        let b = (v?: any) => {
          return { v: v, bold: true };
        };
        rows.push([
          b('TOTAL'),
          b(fmt_(t.total)),
          b(fmt_(t.survey)),
          b(pct_(t.total ? t.survey / t.total : 0)),
          b(fmt_(t.ops)),
          b(pct_(t.survey ? t.ops / t.survey : 0)),
          b(fmt_(t.agenOps)),
          b(fmt_(t.olops)),
          b(pct_(t.tgtOl ? t.olops / t.tgtOl : 0)),
        ]);
      }
      this.table(s, 28, 66, colW, rows, { size: 8 });
      this.text(
        s,
        28,
        380,
        560,
        14,
        'Alur: target survey = semua lokasi → target gerai = sudah survey → target tahap 3 = gerai operasional + gerai belum operasional yang sudah penyaluran LPG. Warna: merah < 30%, kuning 30–70%, hijau > 70%.',
        { size: 7, color: C_.mute },
      );
    }
  } //END tables
  surveyInsight(sub?: any, st?: any): any {
    let s = this.slide('Hasil Survey Lokasi', sub + ' • ' + fmt_(st.n) + ' survey via aplikasi');
    if (!st.n) {
      this.text(s, 28, 180, 660, 30, 'Belum ada survey yang diinput melalui aplikasi dalam lingkup ini.', {
        size: 12,
        color: C_.mute,
        align: 'CENTER',
      });
      return;
    }
    let self = this;
    this.text(s, 28, 64, 340, 18, 'Pemenuhan kriteria (% Ya / Ada)', { size: 11, bold: true, color: C_.navy });
    st.items.forEach((it?: any, i?: any) => {
      let yy = 86 + i * 22,
        f = it.total ? it.ok / it.total : 0;
      self.text(s, 28, yy, 160, 18, it.label, { size: 8 });
      self.bar(s, 190, yy + 5, 130, 9, f, f >= 0.7 ? C_.green : f >= 0.3 ? C_.amber : C_.red);
      self.text(s, 324, yy, 50, 18, pct_(f), { size: 8, bold: true });
    });
    this.text(s, 400, 64, 300, 18, 'Kesimpulan kelayakan', { size: 11, bold: true, color: C_.navy });
    let hx = 400;
    [
      ['Layak', C_.green],
      ['Layak Bersyarat', C_.amber],
      ['Tidak Layak', C_.red],
    ].forEach((h?: any) => {
      let n = st.hasil[h[0]] || 0;
      self.rect(s, hx, 86, 96, 48, C_.bg);
      self.text(s, hx, 88, 96, 24, fmt_(n), { size: 16, bold: true, color: h[1], align: 'CENTER' });
      self.text(s, hx, 112, 96, 18, h[0] + ' (' + pct_(n / st.n) + ')', { size: 8, align: 'CENTER' });
      hx += 100;
    });
    this.text(s, 400, 146, 300, 18, 'Tindak lanjut terbanyak', { size: 11, bold: true, color: C_.navy });
    let mx = st.tindak.length ? st.tindak[0].n : 1;
    st.tindak.slice(0, 9).forEach((t?: any, i?: any) => {
      let yy = 168 + i * 22;
      self.text(s, 400, yy, 170, 18, trunc_(t.label, 34), { size: 8 });
      self.bar(s, 572, yy + 5, 90, 9, t.n / mx, C_.blue);
      self.text(s, 664, yy, 40, 18, fmt_(t.n), { size: 8, bold: true });
    });
  } //END surveyInsight
  readiness(sub?: any, K?: any, LS?: any): any {
    let s = this.slide('Status Gerai & Kesiapan Penyaluran LPG', sub),
      self = this;
    // kiri: status gerai dari lokasi yang sudah disurvey
    this.text(s, 28, 64, 330, 18, 'Status gerai • ' + fmt_(K.survey) + ' lokasi sudah disurvey', {
      size: 11,
      bold: true,
      color: C_.navy,
    });
    let gs: any[] = [
      ['Operasional', K.ops, C_.green],
      ['Belum operasional / tutup / tidak ditemukan', K.geraiBelum, C_.red],
      ['Belum dicek statusnya', K.geraiBelumCek, '#9AA5B1'],
    ];
    gs.forEach((g?: any, i?: any) => {
      let yy = 88 + i * 22,
        f = K.survey ? g[1] / K.survey : 0;
      self.text(s, 28, yy, 180, 18, g[0], { size: 8 });
      self.bar(s, 210, yy + 5, 100, 9, f, g[2]);
      self.text(s, 314, yy, 50, 18, fmt_(g[1]), { size: 8, bold: true });
    });
    this.text(s, 28, 160, 330, 18, 'Kendala gerai belum operasional', { size: 10, bold: true, color: C_.navy });
    if (!LS.kendala.length)
      this.text(s, 28, 180, 330, 16, 'Belum ada data dari form pengecekan.', { size: 8, color: C_.mute });
    let mk = LS.kendala.length ? LS.kendala[0].n : 1;
    LS.kendala.slice(0, 6).forEach((k?: any, i?: any) => {
      let yy = 180 + i * 21;
      self.text(s, 28, yy, 180, 18, trunc_(k.label, 40), { size: 8 });
      self.bar(s, 210, yy + 5, 100, 9, k.n / mk, C_.amber);
      self.text(s, 314, yy, 50, 18, fmt_(k.n), { size: 8, bold: true });
    });
    // kanan: kesiapan outlet dari gerai operasional
    this.text(s, 380, 64, 320, 18, 'Kesiapan penyaluran • ' + fmt_(K.ops) + ' gerai operasional', {
      size: 11,
      bold: true,
      color: C_.navy,
    });
    this.text(
      s,
      380,
      84,
      320,
      16,
      'Agen ditugaskan: ' +
        fmt_(K.agenOps) +
        ' (' +
        pct_(K.ops ? K.agenOps / K.ops : 0) +
        ')  •  Sudah penyaluran LPG: ' +
        fmt_(K.olops) +
        ' (' +
        pct_(K.tgtOl ? K.olops / K.tgtOl : 0) +
        ')',
      { size: 8, color: C_.ink },
    );
    if (!LS.outlet.n) {
      this.text(s, 380, 108, 320, 16, 'Checklist kesiapan belum diisi melalui aplikasi.', { size: 8, color: C_.mute });
      return;
    }
    this.text(s, 380, 104, 320, 16, 'Checklist dari ' + fmt_(LS.outlet.n) + ' pengecekan aplikasi:', {
      size: 8,
      color: C_.mute,
    });
    LS.outlet.items.forEach((it?: any, i?: any) => {
      let yy = 124 + i * 22,
        f = it.total ? it.ok / it.total : 0;
      self.text(s, 380, yy, 200, 18, trunc_(it.label, 44), { size: 7 });
      self.bar(s, 582, yy + 5, 80, 9, f, f >= 0.7 ? C_.green : f >= 0.3 ? C_.amber : C_.red);
      self.text(s, 664, yy, 40, 18, pct_(f), { size: 7, bold: true });
    });
  } //END readiness
  closing(sub?: any): any {
    let s = this.slide('Catatan Data', sub);
    let t: any = [
      '• Wilayah administrasi mengacu Kepmendagri No. 300.2.2-2138 Tahun 2025.',
      '• "Sudah survey" mencakup status survey dari data awal (19.10.26) dan survey yang diinput melalui aplikasi.',
      '• Alur proses: (1) seluruh 27 ribu lokasi KDKMP = target survey; (2) lokasi yang sudah disurvey = target pengecekan status gerai; (3) gerai operasional + gerai belum operasional yang sudah penyaluran = target gerai sudah penyaluran LPG.',
      '• Persentase tiap tahap dihitung terhadap target tahapnya sendiri; corong menunjukkan perbandingan terhadap total lokasi.',
      '• Agen ditugaskan = kolom Agen Penyalur data 19.10.26 (dicocokkan ke master agen untuk SoldTo) atau input bagian Kesiapan Penyaluran di form pengecekan.',
      '• Gerai sudah penyaluran dari data awal tetap dihitung walau belum melalui pengecekan aplikasi.',
      '• Slide ini dibuat otomatis dari Tracker KDKMP (Google Apps Script) dan dapat diedit.',
    ].join('\n');
    this.text(s, 28, 70, 660, 200, t, { size: 11, valign: 'TOP' });
  } //END closing
  trxSlide(sub?: any, S?: any, K?: any, top?: any): any {
    let s = this.slide('Transaksi Penyaluran LPG 3 kg', sub),
      self = this;
    let rp = (n?: any) => {
      return 'Rp ' + fmt_(n);
    };
    let steps: any[] = [
      ['1 · PO Agrinas → Agen', fmt_(S.n) + ' PO', fmt_(S.qtyPO) + ' tabung • ' + rp(S.nilaiPO), C_.blue],
      [
        '2 · Kirim Agen → KDKMP',
        fmt_(S.qtyKirim) + ' tabung',
        pct_(S.qtyPO ? S.qtyKirim / S.qtyPO : 0) + ' dari qty PO',
        C_.amber,
      ],
      ['3 · Tagih Agen → Agrinas', rp(S.tagih), fmt_(S.st[3] + S.st[4]) + ' PO ditagih', '#7C3AED'],
      ['4 · Bayar Agrinas → Agen', rp(S.bayar), pct_(S.tagih ? S.bayar / S.tagih : 0) + ' dari tagihan', C_.green],
    ];
    steps.forEach((t?: any, i?: any) => {
      let x = 28 + i * 168,
        w = 158;
      self.rect(s, x, 68, w, 86, C_.bg);
      self.rect(s, x, 68, w, 3, t[3]);
      self.text(s, x + 8, 74, w - 16, 16, t[0], { size: 8, bold: true, color: t[3] });
      self.text(s, x + 8, 92, w - 16, 26, t[1], { size: 16, bold: true, color: C_.navy });
      self.text(s, x + 8, 120, w - 16, 28, t[2], { size: 8, color: C_.mute, valign: 'TOP' });
    });
    this.text(s, 28, 164, 330, 18, 'Cakupan & posisi PO', { size: 11, bold: true, color: C_.navy });
    let lines: any[] = [
      [
        'Gerai sudah penyaluran dengan PO',
        fmt_(S.nOps) +
          ' dari ' +
          fmt_(K.olops) +
          ' (' +
          pct_(K.olops ? S.nOps / K.olops : 0) +
          ')' +
          (S.nKdkmp > S.nOps ? ' • +' + fmt_(S.nKdkmp - S.nOps) + ' KDKMP blm ops' : ''),
      ],
      ['Menunggu pengiriman', fmt_(S.st[1]) + ' PO'],
      ['Menunggu penagihan', fmt_(S.st[2]) + ' PO'],
      [
        'Menunggu pembayaran',
        fmt_(S.st[3]) +
          ' PO (' +
          fmt_(S.age[0]) +
          ' ≤' +
          top +
          ' hr • ' +
          fmt_(S.age[1]) +
          ' ' +
          (top + 1) +
          '–30 hr • ' +
          fmt_(S.age[2]) +
          ' >30 hr)',
      ],
      ['Lunas', fmt_(S.st[4]) + ' PO'],
      ['Outstanding (tagihan − bayar)', rp(S.tagih - S.bayar)],
    ];
    lines.forEach((l?: any, i?: any) => {
      self.text(s, 28, 186 + i * 22, 160, 18, l[0], { size: 9 });
      self.text(s, 186, 186 + i * 22, 196, 18, l[1], { size: i === 3 ? 8 : 9, bold: true });
    });
    this.text(s, 390, 164, 310, 18, 'Agen dengan outstanding terbesar', { size: 11, bold: true, color: C_.navy });
    let rows: any[] = [['Agen', 'PO', 'Tagihan', 'Outstanding']];
    S.agenList.slice(0, 8).forEach((a?: any) => {
      rows.push([
        trunc_(a.nama, 28),
        fmt_(a.po),
        fmt_(a.tagih),
        { v: fmt_(a.out), fill: a.out > 0 ? '#FEF3C7' : '#DCFCE7' },
      ]);
    });
    if (rows.length > 1) this.table(s, 390, 186, [140, 34, 66, 70], rows, { size: 8 });
    else this.text(s, 390, 186, 300, 18, 'Belum ada PO.', { size: 9, color: C_.mute });
  } //END trxSlide
  trxGroupSlide(title?: any, sub?: any, rows?: any, keyFn?: any, nameOf?: any, top?: any): any {
    let M = this.trxPer,
      G: any = {};
    rows.forEach((r?: any) => {
      let s3 = stageOf(r) === 3;
      if (!s3 && !M[r[0]]) return;
      let k = keyFn(r) || '(tanpa data)',
        g = (G[k] = G[k] || {
          key: k,
          ops: 0,
          opsPO: 0,
          po: 0,
          n: 0,
          qty: 0,
          kirim: 0,
          out: 0,
          due: 0,
          st: [0, 0, 0, 0, 0, 0],
        });
      let m = M[r[0]];
      if (s3) g.ops++;
      if (m) {
        g.po++;
        if (s3) g.opsPO++;
        g.n += m.n;
        g.qty += m.qty;
        g.kirim += m.kirim;
        g.out += m.tagih - m.bayar;
        g.due += m.due;
        g.st[m.st]++;
      } else g.st[0]++;
    });
    let L = Object.keys(G)
      .map((k?: any) => {
        return G[k];
      })
      .sort((a?: any, b?: any) => {
        return b.ops - a.ops;
      });
    if (!L.length) return;
    let s = this.slide(title, sub),
      self = this;
    let heat = (f?: any) => {
      return f >= 0.7 ? '#DCFCE7' : f >= 0.3 ? '#FEF3C7' : '#FEE2E2';
    };
    let tab: any[] = [
      [
        'Nama',
        'Sudah penyaluran',
        'KDKMP ber-PO',
        '% gerai ber-PO',
        'PO',
        'Qty PO',
        '% terkirim',
        'Outstanding (Rp)',
        'Lewat tempo',
      ],
    ];
    L.slice(0, 13).forEach((g?: any) => {
      let f = g.ops ? g.opsPO / g.ops : 0;
      tab.push([
        trunc_(nameOf(g.key), 30),
        fmt_(g.ops),
        fmt_(g.po),
        g.ops ? { v: pct_(f), fill: heat(f) } : '-',
        fmt_(g.n),
        fmt_(g.qty),
        g.qty ? pct_(g.kirim / g.qty) : '-',
        fmt_(g.out),
        g.due ? { v: fmt_(g.due), fill: '#FEE2E2' } : '-',
      ]);
    });
    this.table(s, 28, 66, [150, 52, 62, 66, 40, 56, 56, 92, 58], tab, { size: 8 });
    // legenda status PO per KDKMP
    let T: any[] = [0, 0, 0, 0, 0, 0];
    L.forEach((g?: any) => {
      g.st.forEach((v?: any, i?: any) => {
        T[i] += v;
      });
    });
    let tot = T.reduce((a?: any, b?: any) => {
        return a + b;
      }, 0),
      x = 28,
      y = Math.min(66 + 18 * (Math.min(L.length, 13) + 1) + 22, 330);
    this.text(s, 28, y, 400, 14, 'Posisi PO per KDKMP (gerai sudah penyaluran & KDKMP ber-PO: ' + fmt_(tot) + ')', {
      size: 8,
      bold: true,
      color: C_.navy,
    });
    PO_ST_.forEach((p?: any, i?: any) => {
      if (!T[i]) return;
      let w = (664 * T[i]) / tot;
      self.rect(s, x, y + 16, Math.max(w, 2), 10, p[1]);
      x += w;
    });
    PO_ST_.forEach((p?: any, i?: any) => {
      let lx = 28 + i * 111;
      self.rect(s, lx, y + 34, 8, 8, p[1]);
      self.text(s, lx + 11, y + 31, 98, 14, p[0] + ' ' + fmt_(T[i]), { size: 7, color: C_.ink });
    });
    if (L.length > 13)
      this.text(s, 400, y, 292, 14, '13 dari ' + L.length + ' kelompok (gerai sudah penyaluran terbanyak)', {
        size: 7,
        color: C_.mute,
        align: 'END',
      });
  } //END trxGroupSlide
  evalSlide(scope?: any, E?: any, tgl?: any): any {
    // bagi per halaman: maks 19 baris isi (SAM + subtotal regional + total nasional) per slide
    let pages: any[] = [[]],
      cnt = 0,
      MAX = 19,
      self = this;
    E.regs.forEach((R?: any) => {
      let h = R.sams.length + 1;
      if (cnt && cnt + h > MAX - 1) {
        pages.push([]);
        cnt = 0;
      }
      pages[pages.length - 1].push(R);
      cnt += h;
    });
    pages.forEach((regs?: any, pi?: any) => {
      self.evalPage_(
        scope,
        E,
        tgl,
        regs,
        pi === pages.length - 1,
        pages.length > 1 ? ' (' + (pi + 1) + '/' + pages.length + ')' : '',
      );
    });
  } //END evalSlide
  evalPage_(scope?: any, E?: any, tgl?: any, regsPage?: any, last?: any, part?: any): any {
    let pg = this.slide(null),
      self = this,
      T = E.T,
      t = E.total,
      tgtAll = t.n * T,
      d = String(tgl || this.nowStr)
        .substring(0, 10)
        .split('-');
    let bln = BULAN_[Number(d[1]) - 1] + ' ' + d[0],
      tglTxt = Number(d[2]) + ' ' + BULAN_[Number(d[1]) - 1] + ' ' + d[0];
    let t1 = 'EVALUASI GERAI PENYALURAN LPG  —  ',
      t2 = 'PO BULAN ' + bln.toUpperCase() + (part || ''),
      tid = this.text(pg, 16, 6, 690, 24, t1 + t2, { size: 15, bold: true, color: '#0B2D5C' });
    this.req.push({
      updateTextStyle: {
        objectId: tid,
        textRange: { type: 'FIXED_RANGE', startIndex: t1.length, endIndex: (t1 + t2).length },
        fields: 'foregroundColor',
        style: { foregroundColor: { opaqueColor: rgb_('#C00000') } },
      },
    });
    this.text(
      pg,
      16,
      28,
      690,
      12,
      scope + '  ·  YTD ' + tglTxt + '  ·  rekapitulasi per Regional & SAM (gerai Operasional vs Belum Operasional)',
      { size: 7, color: C_.mute },
    );
    let pct = (a?: any, b?: any) => {
        return b ? fmtP_(a / b).replace(',00%', '%') : '0%';
      },
      p1 = (a?: any, b?: any) => {
        return b ? (Math.round((1000 * a) / b) / 10).toString().replace('.', ',') + '%' : '0%';
      };
    let cards: any[] = [
      ['#0B2D5C', 'TARGET KDKMP', fmtN_(t.n), 'outlet', ['target qty ' + fmtN_(tgtAll) + ' tbg (' + T + ' tbg/gerai)']],
      [
        '#1E7B34',
        'GERAI OPERASIONAL',
        fmtN_(t.op.n),
        'outlet',
        [
          p1(t.op.n, t.n) + ' dari KDKMP · ' + fmtN_(t.op.po) + ' punya PO',
          fmtN_(t.op.n - t.op.po) + ' gerai belum punya PO (' + p1(t.op.n - t.op.po, t.op.n) + ' dari gerai)',
          'PO terkirim ' +
            fmtN_(t.op.kirim) +
            ' gerai (' +
            p1(t.op.kirim, t.op.po) +
            ') · belum terkirim ' +
            fmtN_(t.op.po - t.op.kirim) +
            ' gerai (' +
            p1(t.op.po - t.op.kirim, t.op.po) +
            ')',
        ],
      ],
      [
        '#2E6DB4',
        'GERAI BELUM OPERASIONAL',
        fmtN_(t.bo.n),
        'outlet',
        [
          p1(t.bo.n, t.n) + ' dari KDKMP · ' + fmtN_(t.bo.po) + ' punya PO',
          fmtN_(t.bo.n - t.bo.po) + ' gerai belum punya PO (' + p1(t.bo.n - t.bo.po, t.bo.n) + ' dari gerai)',
          'PO terkirim ' +
            fmtN_(t.bo.kirim) +
            ' gerai (' +
            p1(t.bo.kirim, t.bo.po) +
            ') · belum terkirim ' +
            fmtN_(t.bo.po - t.bo.kirim) +
            ' gerai (' +
            p1(t.bo.po - t.bo.kirim, t.bo.po) +
            ')',
        ],
      ],
      [
        '#C00000',
        'PENYALURAN MTD',
        fmtN_(t.op.mtd + t.bo.mtd),
        'tabung',
        [fmtP_(tgtAll ? (t.op.mtd + t.bo.mtd) / tgtAll : 0) + ' dari target qty PO'],
      ],
    ];
    cards.forEach((c?: any, i?: any) => {
      let x = 16 + i * 174,
        y = 44;
      self.rect(pg, x, y, 168, 52, c[0], 'ROUND_RECTANGLE');
      self.text(pg, x + 6, y + 2, 156, 10, c[1], { size: 6, bold: true, color: C_.white });
      self.text(pg, x + 6, y + 11, 80, 18, c[2], { size: 15, bold: true, color: C_.white });
      self.text(pg, x + 6 + c[2].length * 8.6, y + 16, 60, 12, c[3], { size: 7, bold: true, color: C_.white });
      self.text(pg, x + 6, y + 29, 160, 22, c[4].join('\n'), { size: 4.8, color: C_.white, valign: 'TOP' });
    });
    // tabel
    let D = (v?: any) => {
        return v ? fmtN_(v) : '-';
      },
      hdrO = '#5FA83A',
      hdrB = '#E00000',
      NAVY = '#16365C',
      SUB = '#2E5E9E';
    let rows: any[] = [
      [
        { v: 'Regional' },
        { v: 'SAM' },
        { v: 'Jumlah KDKMP' },
        { v: 'GERAI OPERASIONAL', fill: hdrO },
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        { v: 'GERAI BELUM OPERASIONAL', fill: hdrB },
        '',
        '',
        '',
        '',
        '',
      ],
      [
        '',
        '',
        '',
        'Jumlah Gerai',
        'Jumlah Gerai Punya PO',
        'PO Terkirim',
        'Target Qty PO',
        'H-1',
        'H-0',
        'H+1',
        'Total MTD',
        '% Penyaluran',
        'Jumlah Gerai',
        'Jumlah Gerai Punya PO',
        'PO Terkirim',
        'Target Qty PO',
        'Total MTD',
        '% Penyaluran',
      ].map((x?: any) => {
        return { v: x, color: C_.white, bold: true };
      }),
    ];
    let line: any = (g?: any, st?: any) => {
      let o = g.op,
        b = g.bo,
        to = o.n * T,
        tb = b.n * T,
        f = st ? { fill: st, color: C_.white, bold: true } : {};
      let c = (v?: any) => {
        return Object.assign({ v: v }, f);
      };
      return [
        c(''),
        c(g.sam),
        c(fmtN_(g.n)),
        c(fmtN_(o.n)),
        c(fmtN_(o.po)),
        c(fmtN_(o.kirim)),
        c(fmtN_(to)),
        c(D(o.h1)),
        c(D(o.h0)),
        c(D(o.hp1)),
        c(fmtN_(o.mtd)),
        c(to ? fmtP_(o.mtd / to) : '0,00%'),
        c(fmtN_(b.n)),
        c(b.po ? fmtN_(b.po) : '-'),
        c(b.kirim ? fmtN_(b.kirim) : '-'),
        c(fmtN_(tb)),
        c(b.mtd ? fmtN_(b.mtd) : '-'),
        c(tb ? fmtP_(b.mtd / tb) : '0,00%'),
      ];
    };
    let merges: any[] = [
      [0, 0, 2, 1],
      [0, 1, 2, 1],
      [0, 2, 2, 1],
      [0, 3, 1, 9],
      [0, 12, 1, 6],
    ];
    regsPage.forEach((R?: any) => {
      let r0 = rows.length;
      R.sams.forEach((g?: any) => {
        rows.push(line(g));
      });
      let tl = line(R.total, SUB);
      tl[1].v = 'Total ' + R.reg;
      rows.push(tl);
      rows[r0][0] = { v: R.reg, bold: true };
      merges.push([r0, 0, R.sams.length + 1, 1]);
    });
    let tn = line({ reg: '', sam: 'TOTAL NASIONAL', n: t.n, op: t.op, bo: t.bo }, NAVY);
    tn[0].v = 'TOTAL NASIONAL';
    tn[1].v = '';
    if (last) {
      rows.push(tn);
      merges.push([rows.length - 1, 0, 1, 2]);
    }
    let colW: any[] = [60, 70, 38, 32, 37, 34, 41, 25, 28, 28, 37, 39, 34, 37, 34, 41, 34, 39];
    let id = this.table(pg, 16, 102, colW, rows, { size: 5 });
    merges.forEach((mg?: any) => {
      self.req.push({
        mergeTableCells: {
          objectId: id,
          tableRange: { location: { rowIndex: mg[0], columnIndex: mg[1] }, rowSpan: mg[2], columnSpan: mg[3] },
        },
      });
    });
    self.req.push({
      updateTableCellProperties: {
        objectId: id,
        fields: 'tableCellBackgroundFill.solidFill.color',
        tableRange: { location: { rowIndex: 1, columnIndex: 0 }, rowSpan: 1, columnSpan: 18 },
        tableCellProperties: { tableCellBackgroundFill: { solidFill: { color: rgb_(NAVY) } } },
      },
    });
    self.req.push({
      updateTableCellProperties: {
        objectId: id,
        fields: 'tableCellBackgroundFill.solidFill.color',
        tableRange: { location: { rowIndex: 0, columnIndex: 3 }, rowSpan: 1, columnSpan: 1 },
        tableCellProperties: { tableCellBackgroundFill: { solidFill: { color: rgb_(hdrO) } } },
      },
    });
    self.req.push({
      updateTableCellProperties: {
        objectId: id,
        fields: 'tableCellBackgroundFill.solidFill.color',
        tableRange: { location: { rowIndex: 0, columnIndex: 12 }, rowSpan: 1, columnSpan: 1 },
        tableCellProperties: { tableCellBackgroundFill: { solidFill: { color: rgb_(hdrB) } } },
      },
    });
    for (let ri = 0; ri < rows.length; ri++)
      self.req.push({
        updateTableRowProperties: {
          objectId: id,
          rowIndices: [ri],
          fields: 'minRowHeight',
          tableRowProperties: { minRowHeight: { magnitude: 10, unit: 'PT' } },
        },
      });
    this.text(
      pg,
      16,
      392,
      690,
      10,
      'Sumber: SIMELON / KDKMP Target Prioritas 2026 (' +
        fmtN_(t.n) +
        ' gerai) · Target Qty PO = jumlah gerai × ' +
        T +
        ' tabung · Gerai Belum Operasional mencakup Belum Operasional + Tutup Sementara + Belum dicek · PO Terkirim = gerai punya PO yang sudah ada realisasi penyaluran (Total MTD > 0) · % Penyaluran = Total MTD ÷ Target Qty PO',
      { size: 4.5, color: C_.mute },
    );
    return pg;
  } //END evalPage_
  line(pg?: any, x1?: any, y1?: any, x2?: any, y2?: any, color?: any, w?: any, dash?: any): any {
    let id = this.oid('ln'),
      dx = Math.max(Math.abs(x2 - x1), 0.01),
      dy = Math.max(Math.abs(y2 - y1), 0.01);
    let tr: any = { scaleX: x2 >= x1 ? 1 : -1, scaleY: y2 >= y1 ? 1 : -1, translateX: x1, translateY: y1, unit: 'PT' };
    this.req.push({
      createLine: {
        objectId: id,
        lineCategory: 'STRAIGHT',
        elementProperties: {
          pageObjectId: pg,
          size: { width: { magnitude: dx, unit: 'PT' }, height: { magnitude: dy, unit: 'PT' } },
          transform: tr,
        },
      },
    });
    this.req.push({
      updateLineProperties: {
        objectId: id,
        fields: 'lineFill,weight' + (dash ? ',dashStyle' : ''),
        lineProperties: {
          lineFill: { solidFill: { color: rgb_(color) } },
          weight: { magnitude: w || 1, unit: 'PT' },
          dashStyle: dash || undefined,
        },
      },
    });
    return id;
  } //END line
  photo(pg?: any, x?: any, y?: any, w?: any, h?: any, fileId?: any): any {
    let id = this.rect(pg, x, y, w, h, '#E2E8F0');
    if (fileId) (this.photos = this.photos || []).push({ id: id, fileId: fileId });
    else this.text(pg, x, y + h / 2 - 8, w, 16, 'belum ada foto', { size: 7, color: C_.mute, align: 'CENTER' });
    return id;
  } //END photo
  evidenceGrid(scope?: any, items?: any, tgl?: any, judul?: any): any {
    let self = this,
      per = 14,
      d = tglID_(tgl);
    for (let p0 = 0; p0 < items.length; p0 += per) {
      let part = items.slice(p0, p0 + per),
        pg = this.slide(null),
        t1 = 'EVALUASI GERAI PENYALURAN LPG  —  ',
        t2 = judul + (items.length > per ? ' (' + (p0 / per + 1) + ')' : '');
      let tid = this.text(pg, 16, 6, 690, 24, t1 + t2, { size: 14, bold: true, color: '#0B2D5C' });
      this.req.push({
        updateTextStyle: {
          objectId: tid,
          textRange: { type: 'FIXED_RANGE', startIndex: t1.length, endIndex: (t1 + t2).length },
          fields: 'foregroundColor',
          style: { foregroundColor: { opaqueColor: rgb_('#C00000') } },
        },
      });
      this.text(
        pg,
        16,
        28,
        690,
        12,
        'Sampling lapangan ' +
          items.length +
          ' lokasi (1 lokasi per SAM)  ·  dikelompokkan per Regional  ·  ' +
          scope +
          '  ·  YTD ' +
          d,
        { size: 7, color: C_.mute },
      );
      let cols = 8,
        gap = 4,
        cw = (688 - gap * (cols - 1)) / cols,
        ch = 150,
        slots: any[] = [];
      part.forEach((it?: any, i?: any) => {
        slots.push({ it: it, row: Math.floor(i / cols), col: i % cols });
      });
      let rowsN = Math.ceil((part.length + 2) / cols); // +2 slot kotak ringkasan
      // header regional per baris (kelompok berurutan)
      for (let r = 0; r < rowsN; r++) {
        let inRow = slots.filter((s?: any) => {
            return s.row === r;
          }),
          y0 = 46 + r * (ch + 22);
        let k = 0;
        while (k < inRow.length) {
          let reg = inRow[k].it.reg,
            a = k;
          while (k < inRow.length && inRow[k].it.reg === reg) k++;
          let x0 = 16 + inRow[a].col * (cw + gap),
            x1 = 16 + inRow[k - 1].col * (cw + gap) + cw;
          self.rect(pg, x0, y0, x1 - x0, 12, '#16365C');
          self.text(pg, x0, y0, x1 - x0, 12, reg.toUpperCase(), {
            size: 7,
            bold: true,
            color: C_.white,
            align: 'CENTER',
          });
        }
      }
      slots.forEach((s?: any) => {
        let it = s.it,
          x = 16 + s.col * (cw + gap),
          y = 46 + s.row * (ch + 22) + 15,
          st = it.st;
        self.rect(pg, x, y, cw, ch, C_.white, 'RECTANGLE', C_.line);
        self.photo(pg, x + 3, y + 3, cw - 6, 60, it.foto);
        pill_(self, pg, x + 6, y + 6, Math.min(cw - 30, 8 + it.sam.length * 4.2), 10, it.sam, '#16365C', 5.5);
        self.text(pg, x + 3, y + 66, cw - 6, 20, it.nama, { size: 6, bold: true, color: '#1D4E89', valign: 'TOP' });
        self.text(pg, x + 3, y + 88, cw - 6, 9, it.sbm, { size: 5, color: C_.mute });
        [
          [st.opTxt, st.op === 1 ? C_.green : '#C00000', true],
          ['PO: ' + (st.po ? 'Sudah ada' : 'Belum ada'), st.po ? C_.green : '#C9A227'],
          ['Penyaluran: ' + (st.sal ? 'Sudah ada' : 'Belum ada'), st.sal ? C_.green : '#C9A227'],
        ].forEach((b?: any, j?: any) => {
          let yy = y + 102 + j * 14;
          self.rect(pg, x + 6, yy + 3, 4, 4, b[1], 'ELLIPSE');
          self.text(pg, x + 12, yy, cw - 14, 10, b[0], { size: 5.5, bold: !!b[2], color: C_.ink });
        });
      });
      // ringkasan
      let nS = part.length,
        last = slots[slots.length - 1],
        sc = (last.col + 1) % cols,
        sr = last.row + (sc === 0 ? 1 : 0);
      if (sc > cols - 2) {
        sc = 0;
        sr++;
      }
      let sx = 16 + sc * (cw + gap),
        sy = 46 + sr * (ch + 22) + 15,
        sw = (cols - sc) * (cw + gap) - gap;
      let c = (f?: any) => {
        return part.filter(f).length;
      };
      self.rect(pg, sx, sy, sw, ch, '#F8FAFC', 'ROUND_RECTANGLE', C_.line);
      self.text(pg, sx + 8, sy + 6, sw - 16, 14, 'HASIL SAMPLING ' + nS + ' LOKASI', {
        size: 9,
        bold: true,
        color: '#0B2D5C',
      });
      [
        [
          c((i?: any) => {
            return i.st.op !== 1;
          }),
          'gerai Belum Operasional',
          '#C00000',
        ],
        [
          c((i?: any) => {
            return i.st.op === 1;
          }),
          'gerai Operasional',
          C_.green,
        ],
        [
          c((i?: any) => {
            return i.st.po;
          }),
          'gerai sudah ada PO',
          C_.green,
        ],
        [
          c((i?: any) => {
            return !i.st.po;
          }),
          'gerai belum ada PO',
          '#C9A227',
        ],
        [
          c((i?: any) => {
            return i.st.sal;
          }),
          'gerai sudah ada penyaluran',
          C_.green,
        ],
        [
          c((i?: any) => {
            return !i.st.sal;
          }),
          'gerai belum ada penyaluran',
          '#C9A227',
        ],
      ]
        .filter((b?: any) => {
          return b[0] > 0;
        })
        .forEach((b?: any, j?: any) => {
          let yy = sy + 26 + j * 20;
          self.rect(pg, sx + 10, yy + 6, 5, 5, b[2], 'ELLIPSE');
          self.text(pg, sx + 18, yy, 60, 16, b[0] + ' gerai', { size: 11, bold: true, color: b[2] });
          self.text(pg, sx + 76, yy + 2, sw - 80, 14, b[1].replace(/^gerai /, ''), { size: 8, color: C_.ink });
        });
      this.text(
        pg,
        16,
        392,
        690,
        10,
        'Sumber: Lokasi KDKMP, SIMELON (' + d + ') & survey terakhir · foto: dokumentasi survey lapangan di tracker',
        { size: 5, color: C_.mute },
      );
    }
  } //END evidenceGrid
  evidenceSlide(p?: any, scope?: any, tgl?: any): any {
    let self = this,
      pg = this.slide(null),
      m = p.m,
      st = profStatus_(p),
      d = tglID_(tgl);
    let t1 = 'EVALUASI GERAI PENYALURAN LPG  —  ',
      t2 = 'EVIDENCE GERAI ' + st.opTxt.toUpperCase();
    let tid = this.text(pg, 16, 6, 690, 22, t1 + t2, { size: 13, bold: true, color: '#0B2D5C' });
    this.req.push({
      updateTextStyle: {
        objectId: tid,
        textRange: { type: 'FIXED_RANGE', startIndex: t1.length, endIndex: (t1 + t2).length },
        fields: 'foregroundColor',
        style: { foregroundColor: { opaqueColor: rgb_(st.op === 1 ? '#1E7B34' : '#C00000') } },
      },
    });
    this.text(pg, 16, 27, 690, 12, [m['Regional'], m['SAM'], m['SBM'], 'YTD ' + d].filter(Boolean).join('  ·  '), {
      size: 8,
      color: C_.mute,
    });
    // kiri: identitas & status
    this.rect(pg, 16, 46, 220, 44, '#0B2D5C', 'ROUND_RECTANGLE');
    this.text(pg, 24, 49, 206, 16, m['Nama Koperasi'] || p.id, { size: 10, bold: true, color: C_.white });
    this.text(
      pg,
      24,
      66,
      206,
      22,
      'ID Tracker ' + p.id + '  ·  ' + [m['Kecamatan'], m['Kab/Kota']].filter(Boolean).join(', '),
      { size: 6, color: C_.white, valign: 'TOP' },
    );
    pill_(
      this,
      pg,
      24,
      96,
      204,
      14,
      st.opTxt.toUpperCase(),
      st.op === 1 ? '#1E7B34' : st.op ? '#C00000' : '#5B6B80',
      7,
    );
    pill_(
      this,
      pg,
      24,
      113,
      204,
      14,
      (st.po ? 'PO TERBIT' : 'BELUM ADA PO') + ' · ' + (st.sal ? 'SUDAH ADA PENYALURAN' : 'BELUM ADA PENYALURAN'),
      st.po ? '#2E6DB4' : '#5B6B80',
      6.5,
    );
    let reg = String(m['DDMS No Registrasi'] || ''),
      bulan = p.simTgl
        ? BULAN_[Number(String(p.simTgl).substr(5, 2)) - 1] + ' ' + String(p.simTgl).substr(0, 4)
        : 'bulan ini';
    let info: any[] = [
      ['Regional / SAM', [m['Regional'], m['SAM']].filter(Boolean).join(' / ')],
      ['SBM', m['SBM']],
      ['Agen', m['Agen Nama'] || '-'],
      ['Status survei', (p.survey && p.survey.hasil) || m['Survey Hasil'] || '-'],
      ['Registrasi DDMS', reg ? 'Terdaftar · ' + reg : m['DDMS Status'] || 'Belum didaftarkan'],
      ['PO ' + bulan, st.po ? 'Sudah ada' : 'Belum ada'],
      [
        'Realisasi penyaluran',
        p.ringkas && p.ringkas.terima
          ? fmtN_(p.ringkas.terima) + ' tabung (' + p.ringkas.kirim + 'x kirim)'
          : p.sim && p.sim.total
            ? fmtN_(p.sim.total) + ' tabung'
            : 'Belum ada',
      ],
      ['Survei terakhir', p.survey ? tglID_(p.survey.ts) : '-'],
    ];
    info.forEach((r?: any, i?: any) => {
      let y = 134 + i * 28;
      if (i % 2 === 0) self.rect(pg, 16, y, 220, 28, '#F1F5F9');
      self.text(pg, 22, y, 90, 28, r[0], { size: 7, color: C_.mute });
      let bad = (r[0].indexOf('PO ') === 0 || r[0] === 'Realisasi penyaluran') && /Belum/.test(r[1]);
      self.text(pg, 110, y, 124, 28, String(r[1] || '-'), { size: 7, bold: true, color: bad ? '#C00000' : C_.ink });
    });
    // tengah: data lokasi
    this.rect(pg, 246, 46, 190, 340, '#F8FAFC');
    this.text(pg, 252, 50, 180, 12, 'Data lokasi', { size: 8, bold: true, color: '#0B2D5C' });
    let dl: any[] = [
      ['Provinsi', m['Provinsi']],
      ['Kab/Kota', m['Kab/Kota']],
      ['Kecamatan', m['Kecamatan']],
      ['Desa/Kel', m['Desa/Kel']],
      ['Kode pos', m['Kode Pos']],
      ['Alamat', m['Alamat']],
      ['Manajer/PIC', m['Nama Manajer']],
      ['No HP', m['No HP']],
      ['Target prioritas', [m['Prioritas 2026'], m['Status Prioritas']].filter(Boolean).join(' · ') || '-'],
      ['PIC Agrinas', m['PIC Agrinas']],
      ['Koordinat', [m['Latitude'], m['Longitude']].filter(Boolean).join(', ')],
      ['Pendaftaran DDMS', m['DDMS Status'] || (reg ? 'Sudah terdaftar' : 'Belum didaftarkan')],
      ['Agen', m['Agen Nama'] ? m['Agen Nama'] + (m['Agen SoldTo'] ? ' (SoldTo ' + m['Agen SoldTo'] + ')' : '') : '-'],
      ['Update terakhir', m['Update Terakhir'] + (m['Diupdate Oleh'] ? ' oleh ' + m['Diupdate Oleh'] : '')],
    ];
    let yy = 66;
    dl.forEach((r?: any) => {
      let h = String(r[1] || '').length > 40 ? 30 : 20;
      self.text(pg, 252, yy, 62, h, r[0], { size: 6, color: C_.mute, valign: 'TOP' });
      self.text(pg, 314, yy, 118, h, String(r[1] || '-'), { size: 6, color: C_.ink, valign: 'TOP' });
      yy += h;
    });
    // kanan: foto + catatan
    let f = p.foto || [];
    this.photo(pg, 446, 46, 258, 196, f[0] && f[0].fileId);
    if (f[1]) this.photo(pg, 446, 244, 127, 50, f[1].fileId);
    if (f[2]) this.photo(pg, 577, 244, 127, 50, f[2].fileId);
    this.rect(pg, 446, f[1] ? 296 : 244, 258, 16, '#0B2D5C');
    this.text(
      pg,
      452,
      f[1] ? 296 : 244,
      250,
      16,
      'FOTO EVIDENCE  ·  ' + f.length + ' foto  ·  survei terakhir ' + (p.survey ? tglID_(p.survey.ts) : '-'),
      { size: 7, bold: true, color: C_.white },
    );
    let cy = f[1] ? 318 : 266;
    this.text(pg, 446, cy, 258, 12, 'CATATAN DI LAPANGAN', { size: 8, bold: true, color: '#0B2D5C' });
    this.text(
      pg,
      446,
      cy + 13,
      258,
      380 - cy - 26,
      p.survey && p.survey.catatan ? p.survey.catatan : 'Tidak ada catatan pada survei terakhir.',
      { size: 7, color: C_.ink, valign: 'TOP' },
    );
    this.text(
      pg,
      446,
      372,
      258,
      12,
      'Status gerai ' +
        st.opTxt +
        '  ·  ' +
        (st.po ? 'PO sudah terbit' : 'belum ada PO') +
        ' dan ' +
        (st.sal ? 'sudah ada penyaluran.' : 'belum ada penyaluran.'),
      { size: 7, bold: true, color: st.op === 1 ? '#1E7B34' : '#C00000' },
    );
    this.text(
      pg,
      16,
      392,
      690,
      10,
      'Sumber: Lokasi KDKMP, SIMELON & survey terakhir di tracker · foto: dokumentasi lapangan',
      { size: 5, color: C_.mute },
    );
  } //END evidenceSlide
  harianChart(pg?: any, x?: any, y?: any, w?: any, h?: any, L?: any): any {
    let self = this,
      n = L.length;
    if (!n) {
      this.text(pg, x, y + h / 2 - 10, w, 20, 'Belum ada data harian MAP untuk lokasi ini.', {
        size: 9,
        color: C_.mute,
        align: 'CENTER',
      });
      return;
    }
    let mx = 0;
    L.forEach((d?: any) => {
      mx = Math.max(mx, d[1], d[2], d[3]);
    });
    mx = Math.max(10, Math.ceil((mx * 1.15) / 10) * 10);
    let lx = x + 26,
      bw = w - 30,
      by = y + h - 16,
      bh = h - 34,
      step = bw / n,
      Y = (v?: any) => {
        return by - (bh * v) / mx;
      };
    let ticks = 5;
    for (let t = 0; t <= ticks; t++) {
      let v = Math.round((mx * t) / ticks),
        yy = Y(v);
      self.line(pg, lx, yy, lx + bw, yy, '#E5E7EB', 0.5);
      self.text(pg, x, yy - 5, 24, 10, String(v), { size: 5.5, color: C_.mute, align: 'END' });
    }
    // legenda
    self.rect(pg, x + 120, y, 14, 6, '#6DB33F');
    self.text(pg, x + 136, y - 3, 70, 12, 'Penerimaan agen', { size: 6, color: C_.ink });
    self.line(pg, x + 220, y + 3, x + 236, y + 3, '#F28C28', 1.5);
    self.text(pg, x + 238, y - 3, 60, 12, 'Stok harian', { size: 6, color: C_.ink });
    self.line(pg, x + 300, y + 3, x + 316, y + 3, '#16365C', 1.2, 'DASH');
    self.text(pg, x + 318, y - 3, 80, 12, 'Penyaluran ke pelanggan', { size: 6, color: C_.ink });
    L.forEach((d?: any, i?: any) => {
      let cx = lx + step * (i + 0.5);
      if (d[1] > 0) {
        let hh = (bh * d[1]) / mx;
        self.rect(pg, cx - step * 0.3, by - hh, step * 0.6, hh, '#6DB33F');
        self.text(pg, cx - 14, by - hh + 1, 28, 10, String(d[1]), {
          size: 5.5,
          bold: true,
          color: C_.white,
          align: 'CENTER',
        });
      }
      self.text(
        pg,
        cx - 16,
        by + 2,
        32,
        10,
        i === 0 || d[0].substr(8) === '01' ? tglPendek_(d[0]) : String(Number(d[0].substr(8))),
        { size: 5.5, color: C_.mute, align: 'CENTER' },
      );
      if (i) {
        let px = lx + step * (i - 0.5),
          p = L[i - 1];
        self.line(pg, px, Y(p[3]), cx, Y(d[3]), '#F28C28', 1.5);
        self.line(pg, px, Y(p[2]), cx, Y(d[2]), '#16365C', 1, 'DASH');
      }
      self.rect(pg, cx - 2, Y(d[3]) - 2, 4, 4, '#F28C28', 'ELLIPSE');
      self.rect(pg, cx - 1.6, Y(d[2]) - 1.6, 3.2, 3.2, '#16365C', 'DIAMOND');
      self.text(pg, cx - 14, Y(d[3]) - 11, 28, 9, String(d[3]), { size: 5.5, color: '#E07B1A', align: 'CENTER' });
    });
    self.line(pg, lx, by, lx + bw, by, '#9CA3AF', 0.75);
  } //END harianChart
  trenSlide(scope?: any, A?: any): any {
    let self = this,
      L = blnFill_(A, 12);
    if (!L.length) return;
    let pg = this.slide(null),
      bl = (ym?: any, p?: any) => {
        return BULAN_[Number(ym.substr(5, 2)) - 1].substr(0, 3) + (p ? ' ' + ym.substr(2, 2) : ' ' + ym.substr(0, 4));
      };
    let per = bl(L[0][0]) + ' – ' + bl(L[L.length - 1][0]);
    this.text(pg, 16, 4, 688, 22, 'TREN BULANAN PENERIMAAN, PENYALURAN & STOK LPG 3 KG', {
      size: 15,
      bold: true,
      color: '#16365C',
    });
    this.text(pg, 16, 25, 688, 12, scope + '  ·  data harian MAP  ·  ' + per, { size: 7.5, color: C_.mute });
    // KPI: 12 bulan terakhir vs 12 bulan sebelumnya
    let t = 0,
      s = 0,
      t0 = 0,
      s0 = 0,
      n = A.length,
      last = L[L.length - 1];
    A.slice(-12).forEach((x?: any) => {
      t += x[1];
      s += x[2];
    });
    A.slice(Math.max(n - 24, 0), Math.max(n - 12, 0)).forEach((x?: any) => {
      t0 += x[1];
      s0 += x[2];
    });
    let yoy = (a?: any, b?: any) => {
      return n >= 24 && b
        ? (a >= b ? '+' : '') + Math.round((100 * (a - b)) / b) + '% vs 12 bln sebelumnya'
        : 'total ' + Math.min(n, 12) + ' bulan terakhir';
    };
    let prev = L.length > 1 ? L[L.length - 2] : null,
      mom =
        prev && prev[2]
          ? (last[2] >= prev[2] ? '+' : '') + Math.round((100 * (last[2] - prev[2])) / prev[2]) + '% vs ' + bl(prev[0])
          : '';
    let K: any[] = [
      ['PENERIMAAN DARI AGEN', fmtN_(t) + ' tbg', yoy(t, t0), false],
      ['PENYALURAN KE PELANGGAN', fmtN_(s) + ' tbg', yoy(s, s0), true],
      ['SELL-THROUGH', t ? Math.round((100 * s) / t) + '%' : '-', 'penyaluran ÷ penerimaan', false],
      [
        'PENYALURAN ' + bl(last[0]).toUpperCase(),
        fmtN_(last[2]) + ' tbg',
        mom || fmtN_(last[5]) + ' lokasi aktif',
        false,
      ],
    ];
    K.forEach((k?: any, i?: any) => {
      let x = 16 + i * 173;
      self.rect(pg, x, 42, 167, 44, k[3] ? '#0B2D5C' : C_.white, 'ROUND_RECTANGLE', k[3] ? null : C_.line);
      let c = k[3] ? C_.white : '#0B2D5C';
      self.text(pg, x + 8, 44, 152, 10, k[0], { size: 6, bold: true, color: k[3] ? C_.white : C_.mute });
      self.text(pg, x + 8, 54, 152, 18, k[1], { size: 13, bold: true, color: c });
      self.text(pg, x + 8, 72, 152, 11, k[2], { size: 6, color: k[3] ? C_.white : C_.mute });
    });
    // grafik
    let x = 16,
      y = 92,
      w = 688,
      h = 178;
    this.rect(pg, x, y, w, h, C_.white, 'ROUND_RECTANGLE', C_.line);
    let mx = 0;
    L.forEach((d?: any) => {
      mx = Math.max(mx, d[1], d[2], d[3] || 0);
    });
    mx = Math.max(10, Math.ceil((mx * 1.15) / 10) * 10);
    let lx = x + 40,
      bw = w - 52,
      by = y + h - 18,
      bh = h - 44,
      step = bw / L.length,
      Y = (v?: any) => {
        return by - (bh * v) / mx;
      },
      cw = Math.min(step * 0.3, 20);
    for (let k = 0; k <= 4; k++) {
      let v = Math.round((mx * k) / 4),
        yy = Y(v);
      self.line(pg, lx, yy, lx + bw, yy, '#E5E7EB', 0.5);
      self.text(pg, x + 2, yy - 5, 36, 10, fmtN_(v), { size: 5.5, color: C_.mute, align: 'END' });
    }
    self.rect(pg, x + 200, y + 7, 12, 6, '#6DB33F');
    self.text(pg, x + 214, y + 4, 90, 12, 'Penerimaan dari agen', { size: 6, color: C_.ink });
    self.rect(pg, x + 310, y + 7, 12, 6, '#1E3A5F');
    self.text(pg, x + 324, y + 4, 100, 12, 'Penyaluran ke pelanggan', { size: 6, color: C_.ink });
    self.line(pg, x + 430, y + 10, x + 446, y + 10, '#F28C28', 1.5);
    self.text(pg, x + 448, y + 4, 90, 12, 'Stok akhir bulan', { size: 6, color: C_.ink });
    let P: any[] = [];
    L.forEach((d?: any, i?: any) => {
      let cx = lx + step * (i + 0.5);
      if (d[1] > 0) {
        let h1 = (bh * d[1]) / mx;
        self.rect(pg, cx - cw - 1, by - h1, cw, h1, '#6DB33F');
        self.text(pg, cx - cw - 13, by - h1 - 10, cw + 24, 9, fmtN_(d[1]), {
          size: 5,
          color: '#3F7F1F',
          align: 'CENTER',
        });
      }
      if (d[2] > 0) {
        let h2 = (bh * d[2]) / mx;
        self.rect(pg, cx + 1, by - h2, cw, h2, '#1E3A5F');
        self.text(pg, cx - 11, by - h2 - 10, cw + 24, 9, fmtN_(d[2]), { size: 5, color: '#1E3A5F', align: 'CENTER' });
      }
      self.text(pg, cx - 22, by + 3, 44, 10, bl(d[0], 1), { size: 6, color: C_.mute, align: 'CENTER' });
      if (d[3] !== null && d[3] !== undefined) P.push([cx, Y(d[3])]);
    });
    P.forEach((p?: any, i?: any) => {
      if (i) self.line(pg, P[i - 1][0], P[i - 1][1], p[0], p[1], '#F28C28', 1.5);
      self.rect(pg, p[0] - 2, p[1] - 2, 4, 4, '#F28C28', 'ELLIPSE');
    });
    self.line(pg, lx, by, lx + bw, by, '#9CA3AF', 0.75);
    // tabel per bulan
    let rowsT: any[] = [
      [
        'Penerimaan (tbg)',
        (d?: any) => {
          return fmtN_(d[1]);
        },
      ],
      [
        'Penyaluran (tbg)',
        (d?: any) => {
          return fmtN_(d[2]);
        },
      ],
      [
        'Sell-through',
        (d?: any) => {
          return d[1] ? Math.round((100 * d[2]) / d[1]) + '%' : '-';
        },
      ],
      [
        'Stok akhir (tbg)',
        (d?: any) => {
          return d[3] === null || d[3] === undefined ? '-' : fmtN_(d[3]);
        },
      ],
      [
        'Lokasi aktif',
        (d?: any) => {
          return fmtN_(d[5]);
        },
      ],
    ];
    let ty = 276,
      lw = 88,
      cwT = (688 - lw) / L.length;
    self.rect(pg, 16, ty, 688, 14, '#0B2D5C');
    self.text(pg, 20, ty, lw - 4, 14, 'Bulan', { size: 6.5, bold: true, color: C_.white });
    L.forEach((d?: any, i?: any) => {
      self.text(pg, 16 + lw + i * cwT, ty, cwT, 14, bl(d[0], 1), {
        size: 6.5,
        bold: true,
        color: C_.white,
        align: 'CENTER',
      });
    });
    rowsT.forEach((r?: any, ri?: any) => {
      let yy = ty + 14 + ri * 14;
      if (ri % 2 === 0) self.rect(pg, 16, yy, 688, 14, '#F1F5F9');
      self.text(pg, 20, yy, lw - 4, 14, r[0], { size: 6.5, color: C_.mute });
      L.forEach((d?: any, i?: any) => {
        self.text(pg, 16 + lw + i * cwT, yy, cwT, 14, r[1](d), {
          size: 6.5,
          bold: ri === 1,
          color: C_.ink,
          align: 'CENTER',
        });
      });
    });
    this.text(
      pg,
      16,
      362,
      600,
      20,
      'Stok akhir bulan = jumlah stok hari terakhir tiap lokasi di bulan tersebut. Data harian disimpan 30 hari terakhir; bulan sebelumnya dari ringkasan bulanan.',
      { size: 6, color: C_.mute, valign: 'TOP' },
    );
    this.text(pg, 600, 380, 100, 16, 'Tracker KDKMP • ' + this.page, { size: 8, color: C_.mute, align: 'END' });
  } //END trenSlide
  profilSlide(p?: any, hari?: any): any {
    let self = this,
      pg = this.slide(null),
      m = p.m,
      st = profStatus_(p),
      L = (p.harian || []).slice(-(hari || 18)),
      R = harianSummary(p.harian, 0);
    let per = L.length ? tglID_(L[0][0]) + ' – ' + tglID_(L[L.length - 1][0]) : 'belum ada data harian';
    this.text(pg, 16, 4, 688, 22, 'PROFIL GERAI KDKMP', { size: 16, bold: true, color: '#16365C', align: 'CENTER' });
    this.text(pg, 16, 24, 688, 12, 'Monitoring penerimaan, stok, dan penyaluran LPG 3 Kg · periode ' + per, {
      size: 8,
      color: C_.mute,
      align: 'CENTER',
    });
    this.rect(pg, 16, 44, 236, 50, '#0B2D5C', 'ROUND_RECTANGLE');
    this.text(pg, 24, 47, 222, 18, m['Nama Koperasi'] || p.id, { size: 12, bold: true, color: C_.white });
    this.text(
      pg,
      24,
      66,
      222,
      26,
      'ID Tracker ' +
        p.id +
        '  ·  ' +
        [m['Desa/Kel'], m['Kecamatan'], m['Kab/Kota'], m['Provinsi']].filter(Boolean).join(', '),
      { size: 6.5, color: C_.white, valign: 'TOP' },
    );
    pill_(
      this,
      pg,
      16,
      100,
      84,
      16,
      st.opTxt.toUpperCase(),
      st.op === 1 ? '#1E7B34' : st.op ? '#C00000' : '#5B6B80',
      6.5,
    );
    pill_(
      this,
      pg,
      104,
      100,
      148,
      16,
      (st.po ? 'PO TERBIT' : 'BELUM ADA PO') + ' · ' + (st.sal ? 'SUDAH ADA PENYALURAN' : 'BELUM ADA PENYALURAN'),
      '#2E6DB4',
      6,
    );
    let reg = String(m['DDMS No Registrasi'] || ''),
      bulan = p.simTgl
        ? BULAN_[Number(String(p.simTgl).substr(5, 2)) - 1] + ' ' + String(p.simTgl).substr(0, 4)
        : 'bulan ini';
    let info: any[] = [
      ['Regional / SAM', [m['Regional'], m['SAM']].filter(Boolean).join(' / ')],
      ['SBM', m['SBM']],
      ['Agen', m['Agen Nama'] || '-'],
      ['Status survei', (p.survey && p.survey.hasil) || m['Survey Hasil'] || '-'],
      ['Registrasi DDMS', reg ? 'Terdaftar · ' + reg : 'Belum didaftarkan'],
      ['PO ' + bulan, st.po ? 'Sudah ada' : 'Belum ada'],
      [
        'Realisasi penyaluran',
        R && R.terima
          ? fmtN_(R.terima) + ' tabung (' + R.kirim + 'x kirim)'
          : p.sim && p.sim.total
            ? fmtN_(p.sim.total) + ' tabung'
            : 'Belum ada',
      ],
      ['Survei terakhir', p.survey ? tglID_(p.survey.ts) : '-'],
    ];
    info.forEach((r?: any, i?: any) => {
      let y = 122 + i * 16;
      if (i % 2 === 0) self.rect(pg, 16, y, 236, 16, '#F1F5F9');
      self.text(pg, 22, y, 84, 16, r[0], { size: 6.5, color: C_.mute });
      self.text(pg, 104, y, 146, 16, String(r[1] || '-'), { size: 6.5, bold: true, color: C_.ink });
    });
    this.photo(pg, 16, 254, 236, 132, p.foto && p.foto[0] && p.foto[0].fileId);
    pill_(this, pg, 22, 368, 64, 12, 'FOTO GERAI', '#16365C', 6);
    // KPI
    let avgTxt = R && R.avg ? '±' + Math.round(R.avg) : '-';
    let K: any[] = [
      [
        'TOTAL PENERIMAAN AGEN',
        R ? fmtN_(R.terima) : '0',
        'tbg',
        R && R.kirim
          ? R.kirim + 'x kirim · ' + tglPendek_(R.kirimDari) + '–' + tglPendek_(R.kirimSampai)
          : 'belum ada kiriman',
        false,
      ],
      [
        'RATA-RATA PENJUALAN',
        avgTxt,
        'tbg/hari',
        R && R.salur
          ? fmtN_(R.salur) +
            ' tbg terjual' +
            (R.jualDari ? ' · ' + tglPendek_(R.jualDari) + '–' + tglPendek_(R.jualSampai) : '')
          : 'belum ada penjualan',
        true,
      ],
      [
        'STOK PER ' + (R ? tglPendek_(R.last).toUpperCase() : '-'),
        R ? fmtN_(R.stok) : '-',
        'tbg',
        R && R.cukup !== null ? 'cukup ±' + Math.round(R.cukup) + ' hari penjualan' : '',
        false,
      ],
    ];
    K.forEach((k?: any, i?: any) => {
      let x = 262 + i * 148;
      self.rect(pg, x, 44, 142, 50, k[4] ? '#0B2D5C' : C_.white, 'ROUND_RECTANGLE', k[4] ? null : C_.line);
      let c = k[4] ? C_.white : '#0B2D5C';
      self.text(pg, x + 8, 47, 130, 10, k[0], { size: 6, bold: true, color: k[4] ? C_.white : C_.mute });
      self.text(pg, x + 8, 57, 130, 20, k[1] + ' ' + k[2], { size: 14, bold: true, color: c });
      self.text(pg, x + 8, 79, 130, 12, k[3], { size: 6, color: k[4] ? C_.white : C_.mute });
    });
    this.rect(pg, 262, 100, 438, 190, C_.white, 'ROUND_RECTANGLE', C_.line);
    this.text(
      pg,
      270,
      103,
      420,
      14,
      'Penerimaan Agen vs Stok Harian vs Penyaluran  ·  ' +
        (m['Nama Koperasi'] || '').replace(/^Koperasi Desa /, 'KDMP '),
      { size: 9, bold: true, color: '#16365C' },
    );
    this.harianChart(pg, 268, 124, 426, 162, L);
    // insight
    this.rect(pg, 262, 296, 280, 90, C_.white, 'ROUND_RECTANGLE', C_.line);
    this.text(pg, 270, 299, 260, 12, 'INSIGHT', { size: 8, bold: true, color: '#0B2D5C' });
    let ins: any[] = [];
    if (R && R.lastIn) {
      if (R.cukup !== null)
        ins.push(
          'Kiriman ' +
            fmtN_(R.lastIn[1]) +
            ' tbg (' +
            tglPendek_(R.lastIn[0]) +
            ') menutup kebutuhan s.d. ±' +
            tglPendek_(ymdAdd(R.last, Math.round(R.cukup))) +
            '; jadwalkan kiriman berikutnya sebelum stok < ' +
            Math.ceil(R.avg * 2) +
            ' tbg (buffer 2 hari).',
        );
      ins.push(
        'Sell-through ' +
          Math.round(100 * R.sell) +
          '% (' +
          fmtN_(R.salur) +
          ' dari ' +
          fmtN_(R.terima) +
          ' tbg) — sisa ' +
          fmtN_(R.stok) +
          ' tbg di gerai.',
      );
      if (R.avg === 0) ins.push('Belum ada penjualan sejak penerimaan pertama — stok belum bergerak di gerai.');
    } else
      ins.push(
        st.po
          ? 'PO sudah terbit, belum ada penerimaan tercatat di data harian MAP.'
          : 'Belum ada PO dan belum ada penerimaan.',
      );
    this.text(pg, 270, 313, 266, 70, ins.join('\n'), { size: 7, color: C_.ink, valign: 'TOP' });
    this.rect(pg, 548, 296, 152, 90, '#EAF6EC', 'ROUND_RECTANGLE');
    this.text(pg, 556, 299, 140, 12, 'CATATAN LAPANGAN', { size: 8, bold: true, color: '#1E7B34' });
    this.text(
      pg,
      556,
      312,
      140,
      70,
      'Status gerai ' +
        st.opTxt +
        ' · ' +
        (st.po ? 'PO sudah terbit' : 'belum ada PO') +
        (st.sal ? ' dan sudah ada penyaluran.' : ' dan belum ada penyaluran.') +
        (p.survey && p.survey.catatan ? '\n' + p.survey.catatan : '') +
        '\n\nSumber: Lokasi KDKMP, data harian MAP, SIMELON, survey terakhir.',
      { size: 6, color: C_.ink, valign: 'TOP' },
    );
  } //END profilSlide
}
