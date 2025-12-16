import React, { useState, useCallback } from 'react';
import { Download, Eraser, Layers, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle, FileInput, Scan, Grid, Ratio, Settings2, RefreshCw, FileCheck } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';

import FileUpload from './components/FileUpload';
import PDFViewer from './components/PDFViewer';
import Button from './components/Button';
import PageSelectorModal from './components/PageSelectorModal';
import { loadPDF, cropAndSavePDF } from './services/pdfService';
import { NormalizedRect, PageCropMap, AppStatus } from './types';

function App() {
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [file, setFile] = useState<File | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [cropMap, setCropMap] = useState<PageCropMap>({});
  const [notification, setNotification] = useState<{msg: string, type: 'success' | 'error'} | null>(null);

  // Settings State
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const [exportPages, setExportPages] = useState<number[] | null>(null); // null means ALL pages

  // Modal State
  const [modalConfig, setModalConfig] = useState<{
    isOpen: boolean;
    type: 'APPLY' | 'EXPORT';
    title: string;
    initialSelection: number[];
  }>({
    isOpen: false,
    type: 'APPLY',
    title: '',
    initialSelection: []
  });

  // --- Handlers ---

  const handleFileSelect = async (selectedFile: File) => {
    setStatus(AppStatus.LOADING_PDF);
    setFile(selectedFile);
    try {
      const doc = await loadPDF(selectedFile);
      setPdfDoc(doc);
      setTotalPages(doc.numPages);
      setCurrentPage(1);
      
      // Defaults
      setCropMap({});
      setExportPages(null); 
      setAspectRatio(null);
      
      setStatus(AppStatus.READY);
      showNotification("PDF loaded successfully", 'success');
    } catch (err) {
      console.error(err);
      setStatus(AppStatus.ERROR);
      showNotification("Failed to load PDF", 'error');
    }
  };

  const handleNewFile = () => {
    if (Object.keys(cropMap).length > 0) {
      if (!confirm("Discard current changes and open a new file?")) return;
    }
    
    // Soft reset application state
    setFile(null);
    setPdfDoc(null);
    setCurrentPage(1);
    setTotalPages(0);
    setCropMap({});
    setAspectRatio(null);
    setExportPages(null);
    setNotification(null);
    setStatus(AppStatus.IDLE);
  };

  const showNotification = (msg: string, type: 'success' | 'error') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleCropChange = useCallback((rect: NormalizedRect | null) => {
    setCropMap(prev => {
      const newMap = { ...prev };
      if (rect) {
        newMap[currentPage] = rect;
      } else {
        delete newMap[currentPage];
      }
      return newMap;
    });
  }, [currentPage]);

  const handleApplyToPages = (targetPages: number[]) => {
    const currentCrop = cropMap[currentPage];
    if (!currentCrop) {
      showNotification("No crop selected on current page", 'error');
      return;
    }

    setCropMap(prev => {
      const newMap = { ...prev };
      targetPages.forEach(p => {
        newMap[p] = { ...currentCrop };
      });
      return newMap;
    });
    showNotification(`Applied crop to ${targetPages.length} pages`, 'success');
  };

  const handleResetCurrent = () => {
    handleCropChange(null);
  };

  const handleGlobalReset = () => {
    if (confirm("Are you sure you want to reset all crops and settings?")) {
      setCropMap({});
      setAspectRatio(null);
      setExportPages(null);
      showNotification("All settings reset to default", 'success');
    }
  };

  const handleDownload = async () => {
    if (!file) return;

    setStatus(AppStatus.PROCESSING);
    try {
      const modifiedPdfBytes = await cropAndSavePDF(file, cropMap, totalPages, exportPages || undefined);
      
      const blob = new Blob([modifiedPdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cropped-${file.name}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      setStatus(AppStatus.SUCCESS);
      showNotification("PDF Downloaded!", 'success');
      setTimeout(() => setStatus(AppStatus.READY), 2000);
    } catch (error) {
      console.error(error);
      setStatus(AppStatus.ERROR);
      showNotification("Error generating PDF", 'error');
    }
  };

  const changePage = (delta: number) => {
    const next = currentPage + delta;
    if (next >= 1 && next <= totalPages) {
      setCurrentPage(next);
    }
  };

  // --- Modal Logic ---

  const openPageSelector = (type: 'APPLY' | 'EXPORT') => {
    let initial: number[] = [];
    
    if (type === 'APPLY') {
        // For applying, default to just the current page selected
        initial = [currentPage]; 
    } else {
        // For export, default to current export selection OR all pages if null
        initial = exportPages ? exportPages : Array.from({length: totalPages}, (_, i) => i + 1);
    }
    
    setModalConfig({
        isOpen: true,
        type,
        title: type === 'APPLY' ? 'Select Pages to Apply Crop' : 'Select Pages to Export',
        initialSelection: initial
    });
  };

  const handleModalConfirm = (selected: number[]) => {
    if (modalConfig.type === 'APPLY') {
        handleApplyToPages(selected);
    } else {
        // If all pages selected, set to null (meaning "All")
        setExportPages(selected.length === totalPages ? null : selected);
    }
    setModalConfig(prev => ({ ...prev, isOpen: false }));
  };

  // --- Derived State & Options ---

  const currentCrop = cropMap[currentPage] || null;
  const hasCrops = Object.keys(cropMap).length > 0;
  const exportCount = exportPages ? exportPages.length : totalPages;

  const ratioOptions = [
    { label: 'Free Selection', value: null },
    { label: 'Square (1:1)', value: 1 },
    { label: 'Portrait (3:4)', value: 3/4 },
    { label: 'Landscape (4:3)', value: 4/3 },
    { label: 'Portrait (9:16)', value: 9/16 },
    { label: 'Landscape (16:9)', value: 16/9 },
    { label: 'A4 Portrait', value: 1 / 1.414 },
    { label: 'A4 Landscape', value: 1.414 },
    { label: 'Letter Portrait', value: 8.5 / 11 },
    { label: 'Letter Landscape', value: 11 / 8.5 },
  ];

  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 shadow-sm z-10 sticky top-0">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <div className="bg-indigo-600 text-white p-1.5 rounded-lg">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"></path><path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"></path></svg>
            </div>
            <h1 className="text-xl font-bold text-slate-800 tracking-tight">Precision PDF Cropper</h1>
          </div>
          {status !== AppStatus.IDLE && (
            <Button variant="ghost" onClick={handleNewFile} className="text-sm text-slate-500 hover:text-slate-800">
              <RefreshCw size={14} className="mr-2"/> New File
            </Button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow p-4 md:p-6 lg:p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto h-full">
          
          {/* Notification Toast */}
          {notification && (
            <div className={`fixed top-24 right-6 z-50 px-5 py-3 rounded-lg shadow-xl flex items-center space-x-3 animate-in slide-in-from-right duration-300
              ${notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-500 text-white'}
            `}>
              {notification.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              <span className="font-medium">{notification.msg}</span>
            </div>
          )}

          {status === AppStatus.IDLE && (
            <div className="max-w-xl mx-auto mt-20 fade-in">
              <div className="text-center mb-10">
                <h2 className="text-4xl font-extrabold text-slate-900 mb-4">Crop PDFs Instantly</h2>
                <p className="text-slate-500 text-lg">Secure, client-side processing. No upload limits.</p>
              </div>
              <FileUpload onFileSelect={handleFileSelect} />
            </div>
          )}

          {(status === AppStatus.LOADING_PDF) && (
            <div className="flex flex-col items-center justify-center h-[60vh]">
               <div className="w-16 h-16 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mb-6"></div>
               <p className="text-slate-600 font-medium text-lg">Analyzing document...</p>
            </div>
          )}

          {(status === AppStatus.READY || status === AppStatus.PROCESSING || status === AppStatus.SUCCESS || status === AppStatus.ERROR) && pdfDoc && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start h-full">
              
              {/* Left Column: Canvas & Navigation */}
              <div className="lg:col-span-8 flex flex-col items-center">
                {/* Pagination Controls */}
                <div className="bg-white px-4 py-2 rounded-full shadow-sm border border-slate-200 mb-6 flex items-center space-x-4">
                  <button 
                    onClick={() => changePage(-1)} 
                    disabled={currentPage === 1}
                    className="p-2 hover:bg-slate-100 rounded-full disabled:opacity-30 text-slate-600 transition-colors"
                  >
                    <ChevronLeft size={24} />
                  </button>
                  <span className="font-semibold text-slate-700 w-32 text-center select-none">
                    Page {currentPage} <span className="text-slate-400 font-normal">/ {totalPages}</span>
                  </span>
                  <button 
                    onClick={() => changePage(1)} 
                    disabled={currentPage === totalPages}
                    className="p-2 hover:bg-slate-100 rounded-full disabled:opacity-30 text-slate-600 transition-colors"
                  >
                    <ChevronRight size={24} />
                  </button>
                </div>

                {/* The PDF Viewer */}
                <div className="relative w-full flex justify-center bg-slate-200/50 rounded-xl p-8 border border-slate-200/60 overflow-hidden min-h-[500px]">
                   <div className="relative shadow-2xl transition-transform duration-200">
                     <PDFViewer 
                        pdfDoc={pdfDoc}
                        pageNumber={currentPage}
                        scale={1.2}
                        currentCrop={currentCrop}
                        onCropChange={handleCropChange}
                        aspectRatio={aspectRatio}
                     />
                   </div>
                </div>
                
                {/* Helper Text */}
                <div className="mt-4 flex items-center gap-2 text-sm text-slate-400">
                   <Scan size={14} />
                   <span>Drag to crop. {aspectRatio ? "Ratio locked." : "Resize freely."}</span>
                </div>
              </div>

              {/* Right Column: Simplified Controls */}
              <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
                
                {/* 1. Crop Settings Card */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                   <div className="flex items-center gap-2 mb-4 text-slate-800 font-bold text-sm uppercase tracking-wider">
                     <Settings2 size={16} className="text-indigo-500"/> Crop Settings
                   </div>
                   
                   <div className="space-y-4">
                      {/* Ratio Selector */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1.5 ml-1">Aspect Ratio</label>
                        <div className="relative">
                          <Ratio className="absolute left-3 top-2.5 text-slate-400" size={16} />
                          <select 
                             className="w-full text-sm border-slate-200 bg-slate-50 rounded-lg pl-9 pr-3 py-2.5 focus:ring-2 focus:ring-indigo-500 outline-none hover:bg-slate-100 transition-colors cursor-pointer appearance-none font-medium text-slate-700"
                             value={aspectRatio === null ? "null" : aspectRatio}
                             onChange={(e) => {
                               const val = e.target.value === "null" ? null : parseFloat(e.target.value);
                               setAspectRatio(val);
                               handleCropChange(null);
                             }}
                          >
                              {ratioOptions.map(opt => (
                                  <option key={opt.label} value={opt.value ?? "null"}>{opt.label}</option>
                              ))}
                          </select>
                        </div>
                      </div>

                      <div className="border-t border-slate-100 my-2"></div>

                      {/* Current Page Actions */}
                      <div className="flex gap-2">
                        <Button 
                          onClick={handleResetCurrent} 
                          variant="secondary" 
                          className="flex-1 text-xs h-9"
                          disabled={!currentCrop}
                          title="Clear crop on this page"
                        >
                          <Eraser size={14} className="mr-2" /> Clear Selection
                        </Button>
                      </div>
                      
                      {/* Batch Actions */}
                      <div className="space-y-2 pt-2">
                          <p className="text-xs font-semibold text-slate-500 ml-1">Apply Current Crop To:</p>
                          <div className="grid grid-cols-2 gap-2">
                            <Button 
                                onClick={() => handleApplyToPages(Array.from({length: totalPages}, (_, i) => i + 1))} 
                                variant="secondary" 
                                className="text-xs h-10 hover:border-indigo-300 hover:text-indigo-600"
                                disabled={!currentCrop}
                            >
                                <Layers size={14} className="mr-2" /> All Pages
                            </Button>
                            <Button 
                                onClick={() => openPageSelector('APPLY')}
                                variant="secondary"
                                className="text-xs h-10 hover:border-indigo-300 hover:text-indigo-600"
                                disabled={!currentCrop}
                            >
                                <Grid size={14} className="mr-2" /> Select Pages...
                            </Button>
                          </div>
                      </div>
                   </div>
                </div>

                {/* 2. Export & Download Card */}
                <div className="bg-indigo-50/50 rounded-2xl border border-indigo-100 p-6">
                  <div className="flex items-center gap-2 mb-4 text-indigo-900 font-bold text-sm uppercase tracking-wider">
                    <Download size={16} className="text-indigo-600"/> Export & Download
                  </div>

                  <div className="mb-6 bg-white p-3 rounded-xl border border-indigo-100 shadow-sm">
                    <div className="flex justify-between items-center mb-1">
                        <span className="text-xs font-semibold text-indigo-400 uppercase">Target Pages</span>
                        <button onClick={() => openPageSelector('EXPORT')} className="text-[10px] font-bold text-indigo-600 hover:underline">CHANGE</button>
                    </div>
                    <div className="flex items-center gap-2 text-indigo-800 font-medium">
                        <FileCheck size={18} />
                        <span>{exportPages ? `${exportPages.length} Pages Selected` : `All ${totalPages} Pages`}</span>
                    </div>
                    <div className="text-xs text-indigo-400 mt-1 pl-6.5">
                       {Object.keys(cropMap).length} pages cropped
                    </div>
                  </div>

                  <Button 
                    onClick={handleDownload} 
                    className="w-full h-12 text-base shadow-lg shadow-indigo-200 hover:shadow-indigo-300 transform transition-all active:scale-[0.98]"
                    isLoading={status === AppStatus.PROCESSING}
                  >
                    Download PDF
                  </Button>
                  
                  <div className="mt-4 text-center">
                    <button 
                        onClick={handleGlobalReset}
                        className="text-xs font-medium text-slate-400 hover:text-red-500 transition-colors flex items-center justify-center gap-1 mx-auto"
                    >
                        <RefreshCw size={12}/> Reset to Defaults
                    </button>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* Page Selector Modal */}
          <PageSelectorModal 
            isOpen={modalConfig.isOpen}
            title={modalConfig.title}
            totalPages={totalPages}
            initialSelection={modalConfig.initialSelection}
            cropsMap={cropMap}
            onConfirm={handleModalConfirm}
            onClose={() => setModalConfig(prev => ({...prev, isOpen: false}))}
          />
        </div>
      </main>
    </div>
  );
}

export default App;