import { lazy, Suspense, useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { RoleId } from '../../types';

const AssistantPanel = lazy(() =>
  import('./AssistantPanel').then((module) => ({ default: module.AssistantPanel }))
);

export function AssistantFloatingButton({
  roleOverride,
  liftClass = 'bottom-6',
}: {
  roleOverride?: RoleId;
  liftClass?: string;
}) {
  const { t } = useI18n();
  const { chatUiMode, setChatUiMode } = useAppStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && chatUiMode !== 'closed') {
        setChatUiMode('closed');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatUiMode, setChatUiMode]);

  if (chatUiMode === 'docked') return null;

  return (
    <div className={`no-print fixed ${liftClass} end-6 z-40 flex flex-col items-end gap-3`}>
      {chatUiMode === 'popover' && (
        <div className="w-[380px] max-w-[92vw] h-[560px] max-h-[80vh] rounded-[24px] overflow-hidden border border-black/10 shadow-[0_24px_60px_rgba(21,26,24,0.18)] bg-white">
          <Suspense fallback={<div className="h-full grid place-items-center text-sm text-[#65706A]">Loading assistant...</div>}>
            <AssistantPanel
              compact
              roleOverride={roleOverride}
              onDockToggle={roleOverride ? undefined : () => setChatUiMode('docked')}
              onClose={() => setChatUiMode('closed')}
            />
          </Suspense>
        </div>
      )}

      <button
        type="button"
        onClick={() => setChatUiMode(chatUiMode === 'popover' ? 'closed' : 'popover')}
        aria-label={t('assistant.askAi')}
        className="group h-14 min-w-[56px] px-4 rounded-full bg-[#151A18] text-white shadow-[0_12px_30px_rgba(21,26,24,0.28)] hover:bg-[#222B27] inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
      >
        <Sparkles className="w-5 h-5 text-[#C6F432] shrink-0" />
        <span className="text-[14px] font-bold max-w-0 overflow-hidden whitespace-nowrap group-hover:max-w-[100px] transition-all duration-200">
          {t('assistant.askAi')}
        </span>
      </button>
    </div>
  );
}

export function AssistantDockedPanel() {
  const { chatUiMode, chatDockWidth, setChatDockWidth, setChatUiMode } = useAppStore();
  const draggingRef = useRef(false);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const next = Math.max(360, Math.min(540, window.innerWidth - e.clientX));
      setChatDockWidth(next);
    };
    const onUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [setChatDockWidth]);

  if (chatUiMode !== 'docked') return null;

  return (
    <aside
      style={{ width: `${chatDockWidth}px` }}
      className="no-print fixed inset-y-0 end-0 z-30 bg-white border-s border-black/10 shadow-[-10px_0_32px_rgba(21,26,24,0.08)] flex"
    >
      {/* Left drag resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        onMouseDown={() => {
          draggingRef.current = true;
          document.body.style.cursor = 'col-resize';
        }}
        className="w-1.5 hover:bg-[#C6F432] transition-colors cursor-col-resize shrink-0"
      />
      <div className="flex-1 min-w-0 h-full">
        <Suspense fallback={<div className="h-full grid place-items-center text-sm text-[#65706A]">Loading assistant...</div>}>
          <AssistantPanel
            isDocked
            onDockToggle={() => setChatUiMode('popover')}
            onClose={() => setChatUiMode('closed')}
          />
        </Suspense>
      </div>
    </aside>
  );
}
