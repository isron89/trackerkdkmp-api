/* Harness golden master: menjalankan kode .gs ASLI dari tracker-kdkmp-gcp di dalam proses tes
 * (memakai lib/gas.js milik aplikasi lama + penyimpanan memori), sehingga keluaran sistem lama
 * bisa dibandingkan langsung dengan port TypeScript pada data yang sama.
 * Lokasi aplikasi lama: env LEGACY_APP_DIR (default ../tracker-kdkmp-gcp/app). */
'use strict';
const path = require('path');
const fs = require('fs');

function legacyDir() {
  // resolve ke absolut: require() relatif dihitung dari folder file ini, bukan cwd
  const d = path.resolve(process.env.LEGACY_APP_DIR || path.resolve(__dirname, '../../../tracker-kdkmp-gcp/app'));
  return fs.existsSync(path.join(d, 'lib/gas.js')) ? d : null;
}

/** bridge palsu: file disimpan di memori (pengganti Cloud Storage / SMTP worker) */
function memBridge() {
  const blobs = new Map(),
    mails = [],
    pptx = [];
  return {
    blobs,
    mails,
    pptx,
    call(op, ...a) {
      if (op === 'putFile') {
        blobs.set(a[0], a[1]);
        return true;
      }
      if (op === 'getFile') return blobs.has(a[0]) ? blobs.get(a[0]) : null;
      if (op === 'delFile') {
        blobs.delete(a[0]);
        return true;
      }
      if (op === 'buildPptx') {
        pptx.push(a[0]); // daftar request Slides yang disusun Deck_ (dibandingkan dengan port)
        return Buffer.from('PK').toString('base64');
      }
      if (op === 'sendMail' || op === 'mail') {
        mails.push(a);
        return true;
      }
      throw new Error('bridge op tidak didukung di harness: ' + op);
    },
    terminate() {},
  };
}

/**
 * Buat runtime lama. data = { books:[{id,title,main,sheets:[{name,rows}]}] }, props = Script Properties awal.
 * now: fungsi Date.now palsu (opsional) agar keluaran deterministik.
 */
function createLegacy(opts) {
  const dir = legacyDir();
  if (!dir) throw new Error('Aplikasi lama tidak ditemukan (set LEGACY_APP_DIR)');
  const { createContext } = require(path.join(dir, 'lib/gas.js'));
  const { memoryStore } = require(path.join(dir, 'lib/store.js'));
  const store = memoryStore(opts.data);
  Object.assign(store.props, opts.props || {});
  Object.assign(store.files, opts.files || {});
  const bridge = memBridge();
  const G = createContext({
    srcDir: path.join(dir, 'src'),
    store,
    bridge,
    ownerEmail: opts.owner || 'owner@kdkmp.test',
    appUrl: 'https://app.test',
    mainId: 'MAIN',
  });
  G.loadBooks(opts.data || { books: [] });
  const owner = opts.owner || 'owner@kdkmp.test';
  return {
    G,
    store,
    bridge,
    ctx: G.ctx,
    /** jalankan fungsi .gs sebagai owner (menu admin) */
    asOwner(fn) {
      return G.runAs(owner, () => fn(G.ctx));
    },
    /** panggil RPC api(token, method, args) seperti browser */
    api(token, method, args) {
      return G.runAs('', () => G.ctx.api(token, method, args || []));
    },
    /** buat sesi langsung (melewati OTP) untuk email terdaftar */
    login(email) {
      return G.runAs('', () => {
        const u = G.ctx.usersMap_()[email];
        if (!u) throw new Error('user tidak ada: ' + email);
        return G.ctx.createSession_(email, u, 'otp').token;
      });
    },
    /** isi sheet sebagai array baris (baris 0 = header) */
    sheet(name) {
      const B = G.main();
      const sh = B._s[name] || null;
      return sh ? sh.getDataRange().getValues() : null;
    },
    /** semua sheet semua buku dalam format gas_row (encoded) — untuk ETL */
    dump() {
      const { enc } = require(path.join(dir, 'lib/gas.js'));
      const out = [];
      Object.values(G.BOOKS).forEach((B) => {
        Object.keys(B._s).forEach((name) => {
          const sh = B._s[name];
          const rows = sh.getDataRange ? sh.getDataRange().getValues() : [];
          out.push({ book: B.getId(), main: B === G.main(), sheet: name, rows: rows.map((r) => r.map(enc)) });
        });
      });
      return {
        sheets: out,
        props: Object.assign({}, store.props),
        files: Object.assign({}, store.files),
        folders: Object.assign({}, store.folders),
      };
    },
  };
}

module.exports = { createLegacy, legacyDir };
