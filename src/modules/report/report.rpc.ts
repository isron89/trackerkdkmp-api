import { register } from '../rpc/registry.js';
import { isFull, sbmSet } from '../core/scope.js';
import { str } from '../../legacy/gas.js';
import { generateReport } from './report.service.js';

register({
  /** api0_ generateReport (Auth.gs:241): filter dipaksa sesuai cakupan akun */
  generateReport: {
    guards: ['noAgen'],
    fn: (c, a) => {
      const u = c.u;
      const o = (a[0] && typeof a[0] === 'object' ? { ...(a[0] as Record<string, unknown>) } : {}) as Record<
        string,
        unknown
      > & {
        filter: Record<string, unknown>;
      };
      o.filter = o.filter && typeof o.filter === 'object' ? { ...o.filter } : {};
      if (!isFull(u)) {
        if (u.Role === 'Region') o.filter.reg = u.Cakupan;
        if (u.Role === 'SAM') o.filter.sam = u.Cakupan;
        if (u.Role === 'SBM') {
          const SS = sbmSet(u);
          if (!(o.filter.sbm && SS[str(o.filter.sbm)])) {
            o.filter.sbm = '';
            o.filter.sbmIn = Object.keys(SS);
          }
        }
      }
      o.petugas = u.Nama;
      return generateReport(c, o);
    },
  },
});
