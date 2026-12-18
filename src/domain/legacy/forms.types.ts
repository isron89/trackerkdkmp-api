/** Bentuk skema form lama (Forms.gs). Hanya properti yang dipakai server. */
export interface FieldDef {
  key: string;
  label?: string;
  type: string;
  req?: boolean;
  options?: string[];
  reasons?: string[];
  accept?: string;
  show?: Record<string, unknown>;
  [k: string]: unknown;
}
export interface SectionDef {
  title: string;
  fields: FieldDef[];
  show?: Record<string, unknown>;
  [k: string]: unknown;
}
export interface FormDef {
  id: string;
  title: string;
  short?: string;
  icon?: string;
  sheet: string;
  derived?: string[];
  sections: SectionDef[];
  [k: string]: unknown;
}
export interface LegacyForms {
  VER_FORMS: string;
  FORMS: Record<string, FormDef>;
  FORM_ORDER: string[];
  STAGES: { id: number; label: string; color: string }[];
  TINDAK_RULES: [string, string, string][];
  OL_LBL: Record<string, string>;
}
