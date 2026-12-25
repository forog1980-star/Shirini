import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, X } from 'lucide-react';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  backLabel?: string;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-2xl',
  backLabel = 'بازگشت',
}) => {
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const [showInnerTop, setShowInnerTop] = useState(false);

  useEffect(() => {
    if (!open) setShowInnerTop(false);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#2A1810]/45 backdrop-blur-xs p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`relative w-full ${maxWidthClass} max-h-[92vh] flex flex-col rounded-sm border border-[#E5D9C8] bg-[#FFFDF9] overflow-hidden shadow-md`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#EFE6D8] shrink-0 bg-[#FAF6F0]/60">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xs border border-[#E5D9C8] bg-[#FFFDF9] px-2.5 py-1 text-xs font-medium text-[#3D2417] hover:bg-[#EFE6D8] shrink-0"
            >
              {backLabel}
            </button>
            <h2 className="text-sm font-bold text-[#3D2417] truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xs text-[#5C4334] hover:bg-[#F3ECE1] transition-colors shrink-0"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div
          ref={scrollBodyRef}
          onScroll={(e) => setShowInnerTop(e.currentTarget.scrollTop >= 450)}
          className="overflow-y-auto p-4 relative"
        >
          {children}
        </div>
        <button
          type="button"
          onClick={() => scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-hidden={!showInnerTop}
          aria-label="به سمت بالا"
          title="به سمت بالا"
          tabIndex={showInnerTop ? 0 : -1}
          className={`absolute left-4 bottom-4 z-10 w-9 h-9 rounded-full border border-[#3D2417] bg-[#3D2417] text-[#FFFDF9] shadow-md flex items-center justify-center transition-all duration-200 ${
            showInnerTop
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-2 pointer-events-none'
          }`}
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="rounded-sm border border-dashed border-[#D8C6AF] bg-[#FFFDF9] px-5 py-8 text-center">
      <h3 className="text-sm font-semibold text-[#3D2417]">{title}</h3>
      <p className="mt-1.5 text-xs text-[#7C6556] max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center rounded-xs bg-[#3D2417] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#523221] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
