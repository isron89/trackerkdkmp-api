import { register } from '../rpc/registry.js';
import { str } from '../../legacy/gas.js';
import { bulkPjs, bulkUsers, deleteUser, listUsers, mgrKandidat, resetPin, saveUser } from './users.service.js';
import { mgrHome, mgrSubmit } from '../manager/manager.service.js';
import { pdpAck, pdpCfgSet } from '../pdp/pdp.service.js';

register({
  listUsers: { guards: ['admin'], fn: (c) => listUsers(c, c.u) },
  mgrKandidat: { guards: ['admin'], fn: (c) => mgrKandidat(c, c.u) },
  saveUser: { guards: ['admin'], fn: (c, a) => saveUser(c, a[0], a[1], c.u) },
  deleteUser: { guards: ['admin'], fn: (c, a) => deleteUser(c, a[0], c.u) },
  resetPin: { guards: ['admin'], fn: (c, a) => resetPin(c, a[0], c.u) },
  bulkUsers: { guards: ['admin'], fn: (c, a) => bulkUsers(c, a[0], !!a[1], c.u) },
  bulkPjs: { guards: ['admin'], fn: (c, a) => bulkPjs(c, a[0], !!a[1], c.u) },
  mgrHome: (c) => mgrHome(c, c.u),
  mgrSubmit: (c, a) => mgrSubmit(c, c.u, str(a[0] || ''), a[1] || {}),
  ackPdp: (c, a) => pdpAck(c, c.u, str(a[0] || '')),
  setPdpCfg: { guards: ['pusat'], fn: (c, a) => pdpCfgSet(c, c.u, a[0] || {}) },
});
