import { register } from '../rpc/registry.js';
import { submitForm } from './forms.service.js';

register({
  submitForm: { guards: ['noAgen', 'scope1'], fn: (c, a) => submitForm(c, a[0], a[1], a[2], c.u) },
});
