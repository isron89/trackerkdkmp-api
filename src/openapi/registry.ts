import { OpenAPIRegistry, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

extendZodWithOpenApi(z);

/**
 * Satu registry untuk seluruh API. Setiap modul mendaftarkan skema & path-nya
 * di file <modul>.schema.ts. openapi.json yang dihasilkan adalah KONTRAK dengan
 * repo tracker-kdkmp-web (web tipe TypeScript dari file ini).
 */
export const registry = new OpenAPIRegistry();
