// src/domain/legacy/forms.data.ts dari Forms.gs aplikasi lama.
// Pakai: node scripts/gen-forms.mjs ../source/services_tracker-kdkmp_1796972012.326367-d0b4b01229854626a2c7ba1b0698599a/src/Forms.gs && npx prettier --write src/domain/legacy/forms.data.ts
import vm from 'node:vm';
import fs from 'node:fs';
const p =
  process.argv[2] ?? '../source/services_tracker-kdkmp_1796972012.326367-d0b4b01229854626a2c7ba1b0698599a/src/Forms.gs';
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(p, 'utf8'), ctx);
const data = {
  VER_FORMS: ctx.VER_FORMS,
  FORMS: ctx.FORMS,
  FORM_ORDER: ctx.FORM_ORDER,
  STAGES: ctx.STAGES,
  TINDAK_RULES: ctx.TINDAK_RULES,
  OL_LBL: ctx.OL_LBL_,
};
const out = `/**\n * DIBANGKITKAN dari Forms.gs aplikasi lama (VER_FORMS ${ctx.VER_FORMS}) oleh scripts/gen-forms.mjs.\n * Skema form pengecekan, tahap, dan aturan tindak lanjut — data, bukan logika.\n * Jangan diedit manual: ubah sumbernya lalu bangkitkan ulang (key lama jangan diubah).\n */\n/* eslint-disable */\nimport type { LegacyForms } from './forms.types.js';\n\nexport const FORMS_DATA: LegacyForms = ${JSON.stringify(data, null, 1)};\n`;
fs.writeFileSync(new URL('../src/domain/legacy/forms.data.ts', import.meta.url), out);
// eslint-disable-next-line no-console
console.log('ok', out.length);
