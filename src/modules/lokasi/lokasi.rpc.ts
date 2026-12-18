/** Method lama modul lokasi -> registry */
import { register } from '../rpc/registry.js';
import { fail } from '../core/ctx.js';
import { isMgr } from '../core/scope.js';
import { filePreview, fileView, uploadFile } from '../files/files.service.js';
import { bootstrap, cacheKey, getDesa, getDetail, mgrBootstrap, pubUser } from './lokasi.service.js';
import { scopedIndex } from './index.service.js';

register({
  getBootstrap: (c, a) => (isMgr(c.u) ? mgrBootstrap(c, c.u) : bootstrap(c, c.u, a[0])),
  me: (c) => pubUser(c, c.u),
  getIndex: (c, a) => scopedIndex(c, c.u, a[0]),
  cacheKey: (c) => cacheKey(c, c.u),
  // modul HTML lama dimuat sesuai kebutuhan; frontend Vue membundel sendiri
  getModule: (_c, a) => fail('Modul tidak dikenal: ' + String(a[0])),
  getDesa: (c, a) => getDesa(c, a[0]),
  getDetail: { guards: ['scope0'], fn: (c, a) => getDetail(c, a[0]) },
  getFilePreview: { guards: ['file0'], fn: (c, a) => filePreview(c, a[0]) },
  getFileView: { guards: ['file0'], fn: (c, a) => fileView(c, a[0]) },
  uploadFile: { guards: ['scope0'], fn: (c, a) => uploadFile(c, a[0], a[1], a[2], a[3], a[4]) },
});
