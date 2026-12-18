/**
 * CLI migrasi data.
 *   npm run etl -- precheck   [--report laporan.md]
 *   npm run etl -- run        [--report laporan.md]     (ETL penuh, satu transaksi)
 *   npm run etl -- reconcile  [--report laporan.md]
 * Env: SOURCE_DATABASE_URL (DB aplikasi lama, read only), DATABASE_URL (DB baru),
 *      AUTH_SALT & IDX_KEY_SECRET (opsional, dicocokkan dengan sumber; tidak diprint).
 */
import { writeFileSync } from 'node:fs';
import pg from 'pg';
import '../lib/db.js'; // pemasang type parser (date/json)
import { precheck } from './precheck.js';
import { reconcile } from './reconcile.js';
import { runEtl } from './run.js';
import { PgGasSource } from './source.js';
import { reportMarkdown } from './report.js';

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const reportAt = rest.indexOf('--report');
  const reportPath = reportAt >= 0 ? rest[reportAt + 1] : undefined;
  const src = process.env.SOURCE_DATABASE_URL;
  const dst = process.env.DATABASE_URL;
  if (!src || !dst || !cmd || !['precheck', 'run', 'reconcile'].includes(cmd)) {
    console.error(
      'Pakai: SOURCE_DATABASE_URL=… DATABASE_URL=… npm run etl -- precheck|run|reconcile [--report file.md]',
    );
    process.exit(2);
  }
  const source = new PgGasSource(src);
  const pool = new pg.Pool({ connectionString: dst, max: 4, options: '-c timezone=Asia/Jakarta' });
  const secrets = { AUTH_SALT: process.env.AUTH_SALT, IDX_KEY_SECRET: process.env.IDX_KEY_SECRET };
  const log = (m: string) => console.error('·', m);
  let code = 0;
  try {
    if (cmd === 'precheck') {
      const r = await precheck(source, pool, { secrets, log });
      console.log(
        JSON.stringify(
          {
            bolehCutover: r.bolehCutover,
            rejects: r.ringkasan.rejects,
            temuan: r.temuan.map((t) => [t.kode, t.jumlah]),
          },
          null,
          2,
        ),
      );
      if (reportPath) writeFileSync(reportPath, reportMarkdown({ precheck: r }));
      code = r.bolehCutover ? 0 : 1;
    } else if (cmd === 'run') {
      const r = await runEtl(source, pool, { secrets, log });
      console.log(JSON.stringify({ runId: r.runId, blokir: r.blokir, rejects: r.rejects }, null, 2));
      if (reportPath) writeFileSync(reportPath, reportMarkdown({ etl: r }));
      code = r.blokir ? 1 : 0;
    } else {
      const r = await reconcile(source, pool);
      console.log(JSON.stringify({ ok: r.ok, sheets: r.sheets.filter((s) => s.selisihSel || s.barisHilang) }, null, 2));
      if (reportPath) writeFileSync(reportPath, reportMarkdown({ reconcile: r }));
      code = r.ok ? 0 : 1;
    }
  } finally {
    await source.close();
    await pool.end();
  }
  process.exit(code);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
