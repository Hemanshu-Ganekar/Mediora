import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export function ToastContainer() {
  const { toasts, dismissToast } = useAppStore();

  return (
    <div
      className="fixed top-5 right-6 z-50 flex flex-col gap-2 w-auto max-w-sm pointer-events-none no-print"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.tone === 'ok'
              ? CheckCircle2
              : t.tone === 'warn'
              ? AlertCircle
              : Info;
          const iconColor =
            t.tone === 'ok'
              ? 'text-[#1D6B39]'
              : t.tone === 'warn'
              ? 'text-[#9A5B04]'
              : 'text-[#B42318]';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 18, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 14, scale: 0.96 }}
              className="pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-full bg-white border border-black/10 shadow-[0_12px_30px_rgba(21,26,24,0.12)]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
                <span className="text-[14px] font-semibold text-[#151A18] whitespace-nowrap">
                  {t.text}
                </span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="p-1 rounded-full text-[#65706A] hover:text-[#151A18] soft-focus"
                aria-label="Close notice"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function SoftModal({
  open,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-2xl',
}: OverlayProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 no-print">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#151A18]/35 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`relative z-10 w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto bg-white rounded-[28px] border border-black/8 shadow-[0_24px_60px_rgba(21,26,24,0.18)] p-6`}
          >
            <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-black/6">
              <h2 className="text-[20px] font-bold text-[#151A18] tracking-tight">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="w-11 h-11 rounded-full bg-[#F3F6F3] hover:bg-[#E7EDE8] flex items-center justify-center text-[#151A18] soft-focus"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function RightDrawer({
  open,
  onClose,
  title,
  children,
}: Omit<OverlayProps, 'maxWidthClass'>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#151A18]/30 backdrop-blur-xs"
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="relative z-10 w-full max-w-[480px] h-full overflow-y-auto bg-white border-l border-black/8 shadow-[-20px_0_60px_rgba(21,26,24,0.14)] p-6 flex flex-col"
          >
            <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-black/6">
              <h2 className="text-[20px] font-bold text-[#151A18] tracking-tight">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="w-11 h-11 rounded-full bg-[#F3F6F3] hover:bg-[#E7EDE8] flex items-center justify-center text-[#151A18] soft-focus"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
