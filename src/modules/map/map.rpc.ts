import { register } from '../rpc/registry.js';
import { str } from '../../legacy/gas.js';
import {
  bulkMapHarian,
  bulkSimelon,
  getMapTren,
  getProfil,
  getSimelon,
  getStokMon,
  rebuildMapRekap,
  setStokCfg,
  setStokTl,
  setTargetGerai,
} from './map.service.js';
import { checkScope } from '../core/scope.js';

register({
  getSimelon: { guards: ['noAgen'], fn: (c) => getSimelon(c, c.u) },
  bulkSimelon: { guards: ['pusat'], fn: (c, a) => bulkSimelon(c, a[0], !!a[1], c.u, a[2]) },
  bulkMapHarian: { guards: ['noAgen'], fn: (c, a) => bulkMapHarian(c, a[0], !!a[1], c.u) },
  getProfil: {
    guards: ['noAgen'],
    fn: async (c, a) => {
      await checkScope(c, c.u, str(a[0]));
      return getProfil(c, str(a[0]));
    },
  },
  getMapTren: { guards: ['noAgen'], fn: (c) => getMapTren(c, c.u) },
  rebuildMapRekap: { guards: ['pusat'], write: true, fn: (c) => rebuildMapRekap(c) },
  getStokMon: (c) => getStokMon(c, c.u),
  setStokTl: (c, a) => setStokTl(c, c.u, str(a[0] || ''), a[1] || {}),
  setStokCfg: { guards: ['pusat'], fn: (c, a) => setStokCfg(c, a[0], c.u) },
  setTargetGerai: { guards: ['pusat'], fn: (c, a) => setTargetGerai(c, a[0]) },
});
