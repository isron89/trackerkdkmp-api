import { register } from '../rpc/registry.js';
import {
  bulkDdms,
  bulkOps,
  bulkPrio,
  bulkPrioUbah,
  bulkSbmUbah,
  ddmsExport,
  kodeAgrinas,
  sbmCek,
} from './master.service.js';
import { kirimNotifCek, setCekUlang, surveyExport, tambahLokasi } from './lokasiBaru.service.js';

register({
  surveyExport: { guards: ['noAgen'], fn: (c, a) => surveyExport(c, a[0], c.u) },
  ddmsExport: { guards: ['noAgen'], fn: (c, a) => ddmsExport(c, a[0], c.u) },
  kodeAgrinas: { guards: ['noAgen'], fn: (c) => kodeAgrinas(c, c.u) },
  bulkDdms: { guards: ['noAgen'], fn: (c, a) => bulkDdms(c, a[0], !!a[1], c.u) },
  bulkPrio: { guards: ['pusat'], fn: (c, a) => bulkPrio(c, a[0], !!a[1], c.u) },
  bulkPrioUbah: { guards: ['pusat'], fn: (c, a) => bulkPrioUbah(c, a[0], !!a[1], c.u) },
  bulkSbmUbah: { guards: ['pusat'], fn: (c, a) => bulkSbmUbah(c, a[0], !!a[1], c.u) },
  sbmCek: { guards: ['pusat'], fn: (c) => sbmCek(c) },
  bulkOps: { guards: ['pusat'], fn: (c, a) => bulkOps(c, a[0], !!a[1], c.u) },
  setCekUlang: { guards: ['pusat'], write: true, fn: (c, a) => setCekUlang(c, a[0], c.u) },
  kirimNotifCek: {
    guards: ['pusat'],
    fn: (c, a) => {
      const o = a[0] as { semua?: unknown } | undefined;
      return kirimNotifCek(c, o?.semua ? {} : { hanya: c.u.Email }, c.u.Email);
    },
  },
  tambahLokasi: { guards: ['pusat'], fn: (c, a) => tambahLokasi(c, a[0], !!a[1], c.u, a[2]) },
});
