import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument } from 'pdf-lib';
import { NormalizedRect, PageCropMap } from '../types';

// Configure PDF.js worker
// Using unpkg with the .mjs extension ensures we get the ES Module worker, 
// which is required when importing pdfjs-dist as a module.
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

export const loadPDF = async (file: File): Promise<pdfjsLib.PDFDocumentProxy> => {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  return loadingTask.promise;
};

export const renderPageToCanvas = async (
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number = 1.5
) => {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });

  // Set dimensions
  canvas.height = viewport.height;
  canvas.width = viewport.width;

  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not get canvas context');

  const renderContext = {
    canvasContext: context,
    viewport: viewport,
  };

  await page.render(renderContext as any).promise;
  return viewport;
};

/**
 * Parses a page range string (e.g., "1-3, 5, 8") into a sorted array of unique page numbers.
 */
export const parsePageRange = (rangeStr: string, totalPages: number): number[] => {
  if (!rangeStr || !rangeStr.trim()) return [];
  
  const pages = new Set<number>();
  const parts = rangeStr.split(/,|;/);

  parts.forEach(part => {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [start, end] = trimmed.split('-').map(Number);
      if (!isNaN(start) && !isNaN(end)) {
        const s = Math.max(1, Math.min(start, end));
        const e = Math.min(totalPages, Math.max(start, end));
        for (let i = s; i <= e; i++) pages.add(i);
      }
    } else {
      const p = Number(trimmed);
      if (!isNaN(p) && p >= 1 && p <= totalPages) {
        pages.add(p);
      }
    }
  });

  return Array.from(pages).sort((a, b) => a - b);
};

/**
 * Formats an array of page numbers into a readable range string (e.g., "1-3, 5").
 */
export const formatPageRange = (pages: number[]): string => {
  if (!pages || pages.length === 0) return "";
  const sorted = [...pages].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(", ");
};

export const cropAndSavePDF = async (
  file: File,
  cropMap: PageCropMap,
  totalPages: number,
  pagesToExport?: number[] // Array of 1-based page numbers. If undefined/empty, export all.
): Promise<Uint8Array> => {
  const fileArrayBuffer = await file.arrayBuffer();
  const pdfDoc = await PDFDocument.load(fileArrayBuffer);
  const pages = pdfDoc.getPages();

  // 1. Apply crops to all relevant pages in the original document
  for (let i = 0; i < totalPages; i++) {
    const pageNum = i + 1;
    const crop = cropMap[pageNum]; 
    
    if (crop) {
      const page = pages[i];
      const { width, height } = page.getSize();
      
      // Calculate crop coordinates (PDF-Lib uses bottom-left origin)
      const cropX = crop.x * width;
      const cropWidth = crop.width * width;
      const cropHeight = crop.height * height;
      const cropY = height - (crop.y * height) - cropHeight;

      page.setCropBox(cropX, cropY, cropWidth, cropHeight);
      page.setMediaBox(cropX, cropY, cropWidth, cropHeight);
    }
  }

  // 2. If specific pages are requested for export, create a new document
  if (pagesToExport && pagesToExport.length > 0) {
    // Check if we are exporting a subset
    const isAllPages = pagesToExport.length === totalPages && 
                       pagesToExport.every((p, i) => p === i + 1);

    if (!isAllPages) {
      const newPdfDoc = await PDFDocument.create();
      // copyPages takes 0-based indices
      const indices = pagesToExport.map(p => p - 1);
      
      // Copy pages from the already modified pdfDoc
      const copiedPages = await newPdfDoc.copyPages(pdfDoc, indices);
      copiedPages.forEach(page => newPdfDoc.addPage(page));
      
      return await newPdfDoc.save();
    }
  }

  // Otherwise, save the full modified document
  return await pdfDoc.save();
};