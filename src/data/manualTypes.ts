export type ManualDiagramId =
  | 'overview_flow'
  | 'barcode_sku'
  | 'pos_checkout'
  | 'tax_discount'
  | 'sync_lifecycle'
  | 'backup_restore';

export interface ManualTable {
  headers: string[];
  rows: string[][];
}

export interface ManualChapter {
  number: number;
  id: string;
  title: string;
  summary: string;
  steps: string[];
  notes?: string[];
  warning?: string;
  diagram?: ManualDiagramId;
  table?: ManualTable;
}

export interface UserManualDocument {
  language: 'en' | 'ur';
  dir: 'ltr' | 'rtl';
  title: string;
  subtitle: string;
  version: string;
  updatedLabel: string;
  pdfFilename: string;
  coverNote: string;
  chapters: ManualChapter[];
}
