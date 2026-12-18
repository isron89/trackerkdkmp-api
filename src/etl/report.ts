/** Laporan Markdown untuk dikirim ke Pusat / dilampirkan di berita acara migrasi. */
import type { PrecheckResult } from './precheck.js';
import type { ReconcileResult } from './reconcile.js';
import type { EtlSummary } from './run.js';
import { str } from '../legacy/codec.js';

const cell = (v: unknown) => str(v).replace(/\|/g, '\\|').substring(0, 160);

function etlTable(s: EtlSummary) {
  const L = [
    '| Sheet | Tabel | Baris sumber | Dimuat | Kosong | Ditolak (blokir) | Kolom tak dikenal |',
    '|---|---|---:|---:|---:|---:|---|',
  ];
  for (const x of s.sheets)
    L.push(
      `| ${x.sheet}${x.bookFallback ? ' ⚠ buku lain' : ''} | ${x.table} | ${x.barisSumber} | ${x.dimuat} | ${x.kosong} | ${x.ditolak} | ${x.kolomTakDikenal.join(', ')} |`,
    );
  L.push(
    '',
    `PIN: ${s.props.pin} · sesi: ${s.props.sesi} · properti lain: ${s.props.lain} · file: ${s.files.file} · folder: ${s.files.folder}`,
  );
  L.push(
    `Rahasia cocok dengan sistem baru: ${
      Object.entries(s.props.rahasiaCocok)
        .map(([k, v]) => `${k}=${v === null ? 'tidak dicek' : v ? 'ya' : 'TIDAK'}`)
        .join(', ') || '-'
    }`,
  );
  L.push(`Penolakan: blokir ${s.rejects.blokir} · sel ${s.rejects.sel} · peringatan ${s.rejects.peringatan}`);
  return L.join('\n');
}

export function reportMarkdown(x: {
  precheck?: PrecheckResult;
  etl?: EtlSummary;
  reconcile?: ReconcileResult;
}): string {
  const L: string[] = [];
  if (x.precheck) {
    const p = x.precheck;
    L.push(
      '# Pre-check migrasi data Tracker KDKMP',
      '',
      `Waktu: ${p.ringkasan.mulai} · sumber: ${p.ringkasan.sumber}`,
      '',
    );
    L.push(
      p.bolehCutover
        ? '**Hasil: boleh lanjut ETL final.**'
        : '**Hasil: CUTOVER DIBLOKIR** — bersihkan temuan berlabel blokir di aplikasi lama, lalu jalankan pre-check lagi.',
      '',
    );
    L.push('## Ringkasan per sheet', '', etlTable(p.ringkasan), '');
    L.push(
      '## Baris ditolak / sel tidak terbaca',
      '',
      '| Jenis | Sheet | Baris sheet | Alasan |',
      '|---|---|---:|---|',
    );
    p.rejects.slice(0, 500).forEach((r) => L.push(`| ${r.severity} | ${r.sheet} | ${r.idx + 1} | ${cell(r.alasan)} |`));
    if (p.rejects.length > 500) L.push(`| … | | | ${p.rejects.length - 500} baris lagi (lihat tabel etl_reject) |`);
    L.push('', '## Temuan data (dipindah apa adanya, dilaporkan)', '');
    for (const t of p.temuan) {
      L.push(`### ${t.kode} — ${t.judul}: ${t.jumlah}`, '');
      t.contoh.forEach((c) => L.push('- ' + cell(c)));
      L.push('');
    }
  }
  if (x.etl)
    L.push('# Hasil ETL', '', `Run #${x.etl.runId} · ${x.etl.mulai} → ${x.etl.selesai}`, '', etlTable(x.etl), '');
  if (x.reconcile) {
    const r = x.reconcile;
    L.push(
      '# Rekonsiliasi',
      '',
      r.ok ? '**Hasil: COCOK** (0 selisih sel, agregat sama).' : '**Hasil: ADA SELISIH** — lihat tabel di bawah.',
      '',
    );
    L.push(
      '| Sheet | Baris sumber | Baris tabel | Selisih sel | Baris hilang | Format waktu dinormalisasi |',
      '|---|---:|---:|---:|---:|---:|',
    );
    r.sheets.forEach((s) =>
      L.push(`| ${s.sheet} | ${s.sumber} | ${s.tabel} | ${s.selisihSel} | ${s.barisHilang} | ${s.formatWaktu} |`),
    );
    L.push('', '## Agregat', '', '| Ukuran | Sumber | Tabel | Cocok |', '|---|---|---|---|');
    Object.entries(r.agregat).forEach(([k, v]) =>
      L.push(`| ${k} | ${cell(v.sumber)} | ${cell(v.tabel)} | ${v.cocok ? '✓' : '✗'} |`),
    );
    if (r.contoh.length) {
      L.push('', '## Contoh selisih', '', '| Sheet | Baris | Kolom | Sumber | Baru |', '|---|---:|---|---|---|');
      r.contoh.forEach((d) =>
        L.push(`| ${d.sheet} | ${d.idx + 1} | ${d.kolom} | ${cell(d.sumber)} | ${cell(d.baru)} |`),
      );
    }
  }
  return L.join('\n') + '\n';
}
