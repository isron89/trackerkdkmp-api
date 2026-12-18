import { register } from '../rpc/registry.js';
import {
  addAgen,
  agenLog,
  bulkPo,
  bulkStok,
  getDocData,
  getTrx,
  saveAgenProfil,
  saveTrx,
  setStokMap,
} from './trx.service.js';

register({
  getTrx: (c) => getTrx(c, c.u),
  getDocData: (c, a) => getDocData(c, a[0], c.u),
  agenLog: (c) => agenLog(c, c.u),
  saveAgenProfil: (c, a) => saveAgenProfil(c, a[0], a[1], c.u),
  addAgen: { guards: ['noAgen'], fn: (c, a) => addAgen(c, a[0], c.u) },
  saveTrx: (c, a) => saveTrx(c, a[0], a[1], c.u),
  bulkPo: (c, a) => bulkPo(c, a[0], !!a[1], c.u),
  bulkStok: { guards: ['noAgen'], fn: (c, a) => bulkStok(c, a[0], !!a[1], c.u) },
  setStokMap: (c, a) => setStokMap(c, a[0], a[1], a[2], c.u),
});
