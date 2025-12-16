export interface NormalizedRect {
  x: number; // 0.0 to 1.0 (Percentage of width)
  y: number; // 0.0 to 1.0 (Percentage of height)
  width: number; // 0.0 to 1.0
  height: number; // 0.0 to 1.0
}

export interface PageCropMap {
  [pageIndex: number]: NormalizedRect;
}

export enum AppStatus {
  IDLE = 'IDLE',
  LOADING_PDF = 'LOADING_PDF',
  READY = 'READY',
  PROCESSING = 'PROCESSING',
  ERROR = 'ERROR',
  SUCCESS = 'SUCCESS',
}

export interface PDFMetadata {
  name: string;
  totalPages: number;
}
