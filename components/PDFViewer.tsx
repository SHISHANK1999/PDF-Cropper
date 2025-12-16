import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { renderPageToCanvas } from '../services/pdfService';
import { NormalizedRect } from '../types';

interface PDFViewerProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageNumber: number;
  scale: number;
  currentCrop: NormalizedRect | null;
  onCropChange: (rect: NormalizedRect | null) => void;
  aspectRatio?: number | null; // width / height
}

type InteractionMode = 'IDLE' | 'DRAWING' | 'MOVING' | 'RESIZING';
type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const PDFViewer: React.FC<PDFViewerProps> = ({ 
  pdfDoc, 
  pageNumber, 
  scale, 
  currentCrop, 
  onCropChange,
  aspectRatio = null
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Interaction State
  const [mode, setMode] = useState<InteractionMode>('IDLE');
  const [tempRect, setTempRect] = useState<NormalizedRect | null>(null);
  const [canvasDims, setCanvasDims] = useState({ w: 0, h: 0 }); // Actual pixels

  // Refs
  const dragStartRef = useRef<{x: number, y: number} | null>(null);
  const initialRectRef = useRef<NormalizedRect | null>(null);
  const tempRectRef = useRef<NormalizedRect | null>(null);
  const activeHandleRef = useRef<ResizeHandle | null>(null);
  
  // Render page
  useEffect(() => {
    let active = true;
    const render = async () => {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        const viewport = await renderPageToCanvas(pdfDoc, pageNumber, canvasRef.current, scale);
        if (active) {
            setCanvasDims({ w: viewport.width, h: viewport.height });
        }
      } catch (err) {
        console.error("Error rendering page", err);
      }
    };
    render();
    return () => { active = false; };
  }, [pdfDoc, pageNumber, scale]);

  const getClientCoords = (e: MouseEvent | TouchEvent | React.MouseEvent | React.TouchEvent) => {
    if ('touches' in e) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    return { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
  };

  const getLocalPos = (clientX: number, clientY: number) => {
    if (!containerRef.current) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const processMove = useCallback((clientX: number, clientY: number) => {
    const start = dragStartRef.current;
    const initial = initialRectRef.current;
    if (!containerRef.current || !start || !initial) return;

    const containerRect = containerRef.current.getBoundingClientRect();
    const visualWidth = containerRect.width;
    const visualHeight = containerRect.height;
    if (visualWidth === 0 || visualHeight === 0) return;

    const currentLocal = getLocalPos(clientX, clientY);
    
    // Calculate raw deltas (normalized)
    const dx = (currentLocal.x - start.x) / visualWidth;
    const dy = (currentLocal.y - start.y) / visualHeight;

    let newRect = { ...initial };

    if (mode === 'MOVING') {
      newRect.x = initial.x + dx;
      newRect.y = initial.y + dy;

      // Clamp
      if (newRect.x < 0) newRect.x = 0;
      if (newRect.y < 0) newRect.y = 0;
      if (newRect.x + newRect.width > 1) newRect.x = 1 - newRect.width;
      if (newRect.y + newRect.height > 1) newRect.y = 1 - newRect.height;
    } 
    else if (mode === 'RESIZING' && activeHandleRef.current) {
       const handle = activeHandleRef.current;
       if (handle.includes('e')) newRect.width = initial.width + dx;
       if (handle.includes('w')) {
          newRect.x = initial.x + dx;
          newRect.width = initial.width - dx;
       }
       if (handle.includes('s')) newRect.height = initial.height + dy;
       if (handle.includes('n')) {
          newRect.y = initial.y + dy;
          newRect.height = initial.height - dy;
       }
    } 
    else if (mode === 'DRAWING') {
       newRect.width = dx;
       newRect.height = dy;
    }

    // Apply Aspect Ratio Constraint if needed (skip for moving)
    if (aspectRatio && mode !== 'MOVING') {
       // Current candidate dimensions (signed)
       let w = newRect.width;
       let h = newRect.height;
       
       // Calculate pixel dimensions
       const pxW = Math.abs(w * visualWidth);
       const pxH = Math.abs(h * visualHeight);

       // Determine dominant axis to drive the other
       // Standard approach: Use the larger pixel dimension based on ratio comparison
       
       let targetW = w;
       let targetH = h;
       
       if (pxW / aspectRatio > pxH) {
           // Width dominates
           const absH = Math.abs(w * visualWidth / aspectRatio) / visualHeight;
           targetH = (h < 0 ? -1 : 1) * absH;
       } else {
           // Height dominates
           const absW = Math.abs(h * visualHeight * aspectRatio) / visualWidth;
           targetW = (w < 0 ? -1 : 1) * absW;
       }

       // For DRAWING: simple assignment
       if (mode === 'DRAWING') {
           newRect.width = targetW;
           newRect.height = targetH;
       }
       // For RESIZING: we must respect anchors
       else if (mode === 'RESIZING' && activeHandleRef.current) {
           const handle = activeHandleRef.current;
           const oldRight = initial.x + initial.width;
           const oldBottom = initial.y + initial.height;

           // Apply sizes
           newRect.width = targetW;
           newRect.height = targetH;

           // Fix Origins
           if (handle.includes('w')) {
               newRect.x = oldRight - newRect.width; 
           }
           if (handle.includes('n')) {
               newRect.y = oldBottom - newRect.height;
           }
       }
    }

    // Normalize (handle negative width/height)
    const normalized = {
       x: newRect.width < 0 ? newRect.x + newRect.width : newRect.x,
       y: newRect.height < 0 ? newRect.y + newRect.height : newRect.y,
       width: Math.abs(newRect.width),
       height: Math.abs(newRect.height)
    };

    // Bounds check
    if (mode !== 'MOVING') {
       normalized.x = Math.max(0, Math.min(1, normalized.x));
       normalized.y = Math.max(0, Math.min(1, normalized.y));
       if (normalized.x + normalized.width > 1) normalized.width = 1 - normalized.x;
       if (normalized.y + normalized.height > 1) normalized.height = 1 - normalized.y;
    }

    setTempRect(normalized);
    tempRectRef.current = normalized;
  }, [mode, aspectRatio]);


  useEffect(() => {
    if (mode === 'IDLE') return;

    const onWindowMove = (e: MouseEvent | TouchEvent) => {
      if ('touches' in e) e.preventDefault();
      const { x, y } = getClientCoords(e);
      processMove(x, y);
    };

    const onWindowUp = () => {
      const finalRect = tempRectRef.current;
      if (finalRect && finalRect.width > 0.005 && finalRect.height > 0.005) {
        onCropChange(finalRect);
      } else if (mode === 'DRAWING') {
        onCropChange(null);
      }
      setMode('IDLE');
      setTempRect(null);
      tempRectRef.current = null;
      dragStartRef.current = null;
      initialRectRef.current = null;
      activeHandleRef.current = null;
    };

    window.addEventListener('mousemove', onWindowMove);
    window.addEventListener('mouseup', onWindowUp);
    window.addEventListener('touchmove', onWindowMove, { passive: false });
    window.addEventListener('touchend', onWindowUp);

    return () => {
      window.removeEventListener('mousemove', onWindowMove);
      window.removeEventListener('mouseup', onWindowUp);
      window.removeEventListener('touchmove', onWindowMove);
      window.removeEventListener('touchend', onWindowUp);
    };
  }, [mode, processMove, onCropChange]);

  const handleMouseDown = (e: React.MouseEvent | React.TouchEvent, action: InteractionMode, handle: ResizeHandle | null = null) => {
    e.stopPropagation();
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    if (containerRect.width === 0) return;

    const { x, y } = getClientCoords(e);
    const localPos = getLocalPos(x, y);
    
    dragStartRef.current = localPos;
    activeHandleRef.current = handle;
    
    let startRect: NormalizedRect;

    if (action === 'DRAWING') {
       onCropChange(null);
       const startXNorm = localPos.x / containerRect.width;
       const startYNorm = localPos.y / containerRect.height;
       startRect = { x: startXNorm, y: startYNorm, width: 0, height: 0 };
    } else {
       if (!currentCrop) return;
       startRect = { ...currentCrop };
    }

    initialRectRef.current = startRect;
    tempRectRef.current = startRect;
    setTempRect(startRect);
    setMode(action);
  };

  const activeRect = tempRect || currentCrop;

  const Handle = ({ dir }: { dir: ResizeHandle }) => {
    // Hide edge handles if aspect ratio is locked
    if (aspectRatio && dir.length === 1) return null;

    const cursorMap: Record<string, string> = {
        n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
        ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize'
    };
    
    const style: React.CSSProperties = {
        position: 'absolute',
        width: '12px', height: '12px',
        backgroundColor: 'white',
        border: '1px solid #4f46e5',
        borderRadius: '50%',
        boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
        cursor: cursorMap[dir],
        zIndex: 20,
        top: dir.includes('n') ? '-6px' : dir.includes('s') ? 'calc(100% - 6px)' : 'calc(50% - 6px)',
        left: dir.includes('w') ? '-6px' : dir.includes('e') ? 'calc(100% - 6px)' : 'calc(50% - 6px)',
    };

    return (
        <div 
            style={style} 
            onMouseDown={(e) => handleMouseDown(e, 'RESIZING', dir)}
            onTouchStart={(e) => handleMouseDown(e, 'RESIZING', dir)}
        />
    );
  };

  return (
    <div className="relative inline-block shadow-lg bg-slate-200 overflow-hidden rounded-md select-none touch-none">
      <div 
        ref={containerRef}
        className="relative"
        style={{ cursor: mode === 'IDLE' ? 'crosshair' : 'default' }}
        onMouseDown={(e) => handleMouseDown(e, 'DRAWING')}
        onTouchStart={(e) => handleMouseDown(e, 'DRAWING')}
      >
        <canvas ref={canvasRef} className="block max-w-full" />
        
        {activeRect && (
          <div
            className="absolute border-2 border-indigo-500 bg-indigo-500/20 shadow-[0_0_0_1px_rgba(255,255,255,0.5)] group"
            style={{
              left: `${activeRect.x * 100}%`,
              top: `${activeRect.y * 100}%`,
              width: `${activeRect.width * 100}%`,
              height: `${activeRect.height * 100}%`,
              cursor: 'move',
              zIndex: 10
            }}
            onMouseDown={(e) => handleMouseDown(e, 'MOVING')}
            onTouchStart={(e) => handleMouseDown(e, 'MOVING')}
          >
             {/* Info Tag: Shows dimensions in px and % */}
             <div className="absolute -top-8 left-0 bg-slate-900/90 backdrop-blur text-white text-[11px] font-medium px-2 py-1 rounded shadow-sm z-30 pointer-events-none whitespace-nowrap flex items-center gap-1">
                <span>{Math.round(activeRect.width * canvasDims.w)} &times; {Math.round(activeRect.height * canvasDims.h)} px</span>
                <span className="text-slate-300 font-normal border-l border-slate-600 pl-1 ml-1">
                  {Math.round(activeRect.width * 100)}% &times; {Math.round(activeRect.height * 100)}%
                </span>
             </div>

             <Handle dir="nw" />
             <Handle dir="n" />
             <Handle dir="ne" />
             <Handle dir="e" />
             <Handle dir="se" />
             <Handle dir="s" />
             <Handle dir="sw" />
             <Handle dir="w" />
          </div>
        )}
      </div>
    </div>
  );
};

export default PDFViewer;