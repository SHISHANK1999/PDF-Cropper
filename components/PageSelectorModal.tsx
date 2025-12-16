import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import Button from './Button';

interface PageSelectorModalProps {
  isOpen: boolean;
  title: string;
  totalPages: number;
  initialSelection: number[];
  cropsMap?: { [key: number]: any }; // To show indicators
  onConfirm: (selected: number[]) => void;
  onClose: () => void;
}

const PageSelectorModal: React.FC<PageSelectorModalProps> = ({
  isOpen, title, totalPages, initialSelection, cropsMap, onConfirm, onClose
}) => {
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (isOpen) {
      setSelected(new Set(initialSelection));
    }
  }, [isOpen, initialSelection]);

  if (!isOpen) return null;

  const togglePage = (p: number) => {
    const newSet = new Set(selected);
    if (newSet.has(p)) newSet.delete(p);
    else newSet.add(p);
    setSelected(newSet);
  };

  const handleSelectAll = () => {
    const all = new Set<number>();
    for(let i=1; i<=totalPages; i++) all.add(i);
    setSelected(all);
  };

  const handleDeselectAll = () => setSelected(new Set());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center">
            <h3 className="font-bold text-slate-800">{title}</h3>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X size={20} />
            </button>
        </div>
        
        <div className="p-4 bg-slate-50 border-b border-slate-100 flex gap-2">
            <button onClick={handleSelectAll} className="text-xs font-medium text-indigo-600 hover:text-indigo-700 px-2 py-1 rounded hover:bg-indigo-50 transition-colors">Select All</button>
            <div className="w-px bg-slate-300 h-4 self-center mx-1"></div>
            <button onClick={handleDeselectAll} className="text-xs font-medium text-slate-500 hover:text-slate-700 px-2 py-1 rounded hover:bg-slate-100 transition-colors">Deselect All</button>
            <span className="flex-1 text-right text-xs text-slate-400 self-center">{selected.size} pages selected</span>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
            <div className="grid grid-cols-5 sm:grid-cols-8 gap-3">
                {Array.from({length: totalPages}, (_, i) => i + 1).map(page => {
                    const isSelected = selected.has(page);
                    const hasCrop = cropsMap && !!cropsMap[page];
                    return (
                        <button
                            key={page}
                            onClick={() => togglePage(page)}
                            className={`
                                relative aspect-square rounded-lg flex flex-col items-center justify-center text-sm font-medium transition-all duration-200
                                ${isSelected 
                                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200 ring-2 ring-indigo-600 ring-offset-2' 
                                    : 'bg-white text-slate-600 border border-slate-200 hover:border-indigo-300 hover:bg-white hover:shadow-sm'}
                            `}
                        >
                            <span className="z-10">{page}</span>
                            {hasCrop && (
                                <span 
                                    className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-indigo-300' : 'bg-emerald-500'}`}
                                    title="Has crop"
                                ></span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>

        <div className="p-4 border-t border-slate-100 flex justify-end gap-2 bg-white rounded-b-xl">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={() => onConfirm(Array.from(selected))}>Confirm Selection</Button>
        </div>
      </div>
    </div>
  );
};

export default PageSelectorModal;