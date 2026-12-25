import { useMemo } from 'react';
import { MessageSquare, PanelRight, Plus } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { AssistantPanel } from './AssistantPanel';

export function AssistantPage() {
  const { t } = useI18n();
  const {
    role,
    chatSessions,
    activeChatSessionId,
    selectChatSession,
    createChatSession,
    setChatUiMode,
    chatContextPatientId,
  } = useAppStore();

  const roleSessions = useMemo(
    () => chatSessions.filter((s) => s.role === (role || 'patient')),
    [chatSessions, role]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('assistant.title')}
        </h1>
        <button
          type="button"
          onClick={() => setChatUiMode('docked')}
          className="min-h-[44px] px-5 rounded-full bg-white border border-black/10 hover:bg-[#F4F8F4] text-[13px] font-bold text-[#151A18] inline-flex items-center gap-2 cursor-pointer"
        >
          <PanelRight className="w-4 h-4" />
          <span>{t('assistant.dockToSide')}</span>
        </button>
      </div>

      <div className="grid grid-cols-12 gap-5 h-[calc(100vh-200px)] min-h-[540px]">
        {/* History column */}
        <aside className="col-span-12 md:col-span-4 lg:col-span-3 soft-card p-4 flex flex-col gap-3 overflow-y-auto">
          <button
            type="button"
            onClick={() => createChatSession(chatContextPatientId || undefined)}
            className="w-full pill-btn-black min-h-[44px] text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('assistant.newChat')}</span>
          </button>

          <div className="text-[12px] font-bold text-[#65706A] px-1">
            {t('assistant.history')}
          </div>

          <div className="space-y-1.5">
            {roleSessions.map((sess) => {
              const active = sess.id === activeChatSessionId;
              return (
                <button
                  key={sess.id}
                  type="button"
                  onClick={() => selectChatSession(sess.id)}
                  className={`w-full px-3.5 py-2.5 rounded-[14px] text-start flex items-center gap-2.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#151A18] text-white'
                      : 'bg-[#F6F9F6] text-[#151A18] hover:bg-[#E7F1E8]'
                  }`}
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span className="text-[13px] font-semibold truncate">
                    {sess.title}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Active chat column */}
        <section className="col-span-12 md:col-span-8 lg:col-span-9 soft-card overflow-hidden flex flex-col min-h-0">
          <AssistantPanel
            onDockToggle={() => setChatUiMode('docked')}
          />
        </section>
      </div>
    </div>
  );
}
