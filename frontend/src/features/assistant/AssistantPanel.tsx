import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Mic,
  MicOff,
  PanelRight,
  PhoneCall,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { apiUrl } from '../../lib/api';
import { ChatDraftPayload, ChatMessage, ChatSourceChip, RoleId } from '../../types';

type SpeechRecCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

interface AssistantPanelProps {
  roleOverride?: RoleId;
  compact?: boolean;
  onDockToggle?: () => void;
  isDocked?: boolean;
  onClose?: () => void;
}

export function AssistantPanel({
  roleOverride,
  compact = false,
  onDockToggle,
  isDocked = false,
  onClose,
}: AssistantPanelProps) {
  const navigate = useNavigate();
  const { t, language, bcp47 } = useI18n();
  const {
    role: storeRole,
    patients,
    activePatientId,
    chatContextPatientId,
    chatContextDetached,
    setChatContextDetached,
    chatSessions,
    activeChatSessionId,
    createChatSession,
    appendChatMessage,
    updateChatMessage,
    clearChatSession,
    setPendingVisitDraft,
    logAiUsed,
    pushToast,
  } = useAppStore();

  const effectiveRole: RoleId = roleOverride || storeRole || 'patient';

  const contextPatient = useMemo(() => {
    if (chatContextDetached) return null;
    if (effectiveRole === 'patient') {
      return patients.find((p) => p.id === activePatientId) || patients[0] || null;
    }
    if (effectiveRole === 'doctor' && chatContextPatientId) {
      return patients.find((p) => p.id === chatContextPatientId) || null;
    }
    return null;
  }, [effectiveRole, patients, activePatientId, chatContextPatientId, chatContextDetached]);

  const activeSession = useMemo(() => {
    const found = chatSessions.find(
      (s) => s.id === activeChatSessionId && s.role === effectiveRole
    );
    if (found) return found;
    return chatSessions.find((s) => s.role === effectiveRole) || null;
  }, [chatSessions, activeChatSessionId, effectiveRole]);

  useEffect(() => {
    if (!activeSession) {
      createChatSession(contextPatient?.id);
    }
  }, [activeSession, createChatSession, contextPatient?.id]);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const [listening, setListening] = useState(false);
  const [demoModeBadge, setDemoModeBadge] = useState(false);

  const listEndRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<InstanceType<SpeechRecCtor> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const messages = activeSession?.messages || [];

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recRef.current?.stop();
    };
  }, []);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );

  const suggestedChips = useMemo(() => {
    if (effectiveRole === 'patient') {
      return [
        t('assistant.patientChip1'),
        t('assistant.patientChip2'),
        t('assistant.patientChip3'),
      ];
    }
    if (effectiveRole === 'doctor') {
      return [
        t('assistant.doctorChip1'),
        t('assistant.doctorChip2'),
        t('assistant.doctorChip3'),
      ];
    }
    if (effectiveRole === 'staff') {
      return [t('assistant.staffChip1'), t('assistant.staffChip2')];
    }
    return [t('assistant.adminChip1'), t('assistant.adminChip2')];
  }, [effectiveRole, t]);

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || streaming) return;

    const sessionId = activeSession?.id || createChatSession(contextPatient?.id);
    setInput('');
    setErrorMsg('');
    setLastPrompt(prompt);

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: prompt,
      createdAt: new Date().toISOString(),
    };
    appendChatMessage(sessionId, userMsg);

    const botMsgId = `msg-a-${Date.now() + 1}`;
    appendChatMessage(sessionId, {
      id: botMsgId,
      role: 'assistant',
      text: '',
      createdAt: new Date().toISOString(),
    });

    setStreaming(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch(apiUrl('/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          language,
          patientId: effectiveRole === 'doctor' ? contextPatient?.id : undefined,
        }),
        credentials: 'include',
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        const errorBody = await resp.json().catch(() => ({}));
        throw new Error(
          typeof errorBody.detail === 'string'
            ? errorBody.detail
            : 'Could not reach the assistant service.'
        );
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const chunk of events) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          let payload: {
            type?: string;
            text?: string;
            emergency?: boolean;
            demo?: boolean;
            sources?: ChatSourceChip[];
            draft?: ChatDraftPayload;
            error?: string;
          };
          try {
            payload = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (payload.type === 'meta') {
            if (payload.demo) setDemoModeBadge(true);
            updateChatMessage(sessionId, botMsgId, {
              emergency: Boolean(payload.emergency),
              demo: Boolean(payload.demo),
              sources: payload.sources,
              draft: payload.draft,
            });
          } else if (payload.type === 'delta' && payload.text) {
            accText += payload.text;
            updateChatMessage(sessionId, botMsgId, { text: accText });
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'Assistant error');
          }
        }
      }

      logAiUsed(contextPatient?.id);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const message =
        err instanceof Error && err.message
          ? err.message
          : t('assistant.busyRetry');
      setErrorMsg(message);
      updateChatMessage(sessionId, botMsgId, {
        text: message,
      });
    } finally {
      setStreaming(false);
    }
  };

  const toggleMic = () => {
    if (!speechSupported) {
      pushToast(t('errors.micUnsupported'), 'warn');
      return;
    }
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = (
      (window as unknown as Record<string, SpeechRecCtor>).SpeechRecognition ||
      (window as unknown as Record<string, SpeechRecCtor>).webkitSpeechRecognition
    );
    const rec = new Ctor();
    rec.lang = bcp47;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = bcp47;
      window.speechSynthesis.speak(utt);
    } catch {
      // ignore speech errors
    }
  };

  const handleUseDraft = (draft: ChatDraftPayload) => {
    setPendingVisitDraft(draft);
    const targetPid = contextPatient?.id || patients[0]?.id;
    pushToast(t('assistant.useThis'), 'ok');
    navigate(`/app/doctor/visit/new?patient=${targetPid}`);
  };

  const handleSourceClick = (src: ChatSourceChip) => {
    if (src.route) {
      navigate(src.route);
      return;
    }
    if (src.visitId) {
      if (effectiveRole === 'patient') {
        navigate(`/app/patient/visits/${src.visitId}`);
      } else if (effectiveRole === 'doctor' && contextPatient) {
        navigate(`/app/doctor/patient/${contextPatient.id}`);
      }
    }
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-4 py-3 border-b border-black/8 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-full bg-[#151A18] text-[#C6F432] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </span>
          <span className="text-[15px] font-bold text-[#151A18] truncate">
            {t('assistant.title')}
          </span>
          {demoModeBadge && (
            <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[10px] font-bold shrink-0">
              {t('assistant.demoBadge')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeSession && messages.length > 0 && (
            <button
              type="button"
              onClick={() => clearChatSession(activeSession.id)}
              title={t('assistant.clearChat')}
              aria-label={t('assistant.clearChat')}
              className="w-8 h-8 rounded-full hover:bg-[#F2F6F2] flex items-center justify-center text-[#65706A] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          {onDockToggle && (
            <button
              type="button"
              onClick={onDockToggle}
              title={isDocked ? t('assistant.undock') : t('assistant.dockToSide')}
              aria-label={isDocked ? t('assistant.undock') : t('assistant.dockToSide')}
              className="w-8 h-8 rounded-full hover:bg-[#F2F6F2] flex items-center justify-center text-[#65706A] cursor-pointer"
            >
              <PanelRight className={`w-4 h-4 ${isDocked ? 'text-[#151A18]' : ''}`} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('assistant.close')}
              className="w-8 h-8 rounded-full hover:bg-[#F2F6F2] flex items-center justify-center text-[#65706A] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Role-scoped context chip */}
      {contextPatient && (effectiveRole === 'patient' || effectiveRole === 'doctor') && (
        <div className="px-4 py-2 bg-[#F6F9F6] border-b border-black/6 flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1D6B39] truncate">
            {t('assistant.usingContext', { name: contextPatient.healthCard.name.split(' ')[0] })}
          </span>
          <button
            type="button"
            onClick={() => setChatContextDetached(true)}
            className="w-5 h-5 rounded-full hover:bg-black/10 flex items-center justify-center text-[#65706A] cursor-pointer"
            aria-label="Detach context"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 min-h-0">
        {messages.length === 0 && (
          <div className="space-y-3 py-4">
            <div className="text-[13px] font-semibold text-[#65706A]">
              {t('assistant.title')}
            </div>
            <div className="flex flex-wrap gap-2">
              {suggestedChips.slice(0, 3).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendMessage(chip)}
                  className="px-3.5 py-2 rounded-full bg-[#F2F6F2] hover:bg-[#C6F432] text-[#151A18] text-[13px] font-semibold text-start transition-colors cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[88%] rounded-[18px] px-3.5 py-2.5 space-y-2 ${
                  isUser
                    ? 'bg-[#151A18] text-white'
                    : msg.emergency
                    ? 'bg-[#FEE2E2] border border-[#FCA5A5] text-[#B42318]'
                    : 'bg-[#F4F8F4] text-[#151A18]'
                }`}
              >
                {msg.emergency && (
                  <div className="flex items-center gap-2 font-bold text-[14px] text-[#B42318]">
                    <PhoneCall className="w-4 h-4 shrink-0" />
                    <span>{t('assistant.call108')}</span>
                  </div>
                )}

                <div className={`${compact ? 'text-[13px]' : 'text-[14px]'} whitespace-pre-wrap leading-relaxed`}>
                  {msg.text || (streaming && !isUser ? '...' : '')}
                </div>

                {!isUser && msg.emergency && (
                  <div className="text-[12px] font-semibold text-[#991B1B] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('assistant.emergencySub')}</span>
                  </div>
                )}

                {!isUser && msg.demo && !msg.emergency && (
                  <span className="inline-block px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[10px] font-bold">
                    {t('assistant.demoBadge')}
                  </span>
                )}

                {/* Source chips */}
                {!isUser && msg.sources && msg.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.sources.map((src, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleSourceClick(src)}
                        className="px-2.5 py-1 rounded-full bg-white border border-black/10 text-[11px] font-bold text-[#1D6B39] hover:bg-[#E9F2EC] cursor-pointer"
                      >
                        {src.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Doctor draft action buttons */}
                {!isUser && effectiveRole === 'doctor' && msg.draft && (
                  <div className="pt-2 border-t border-black/8 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-[#65706A]">
                      {t('assistant.draftLabel')}:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUseDraft(msg.draft!)}
                      className="px-3 py-1 rounded-full bg-[#151A18] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      {t('assistant.useThis')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        activeSession &&
                        updateChatMessage(activeSession.id, msg.id, { draft: undefined })
                      }
                      className="px-3 py-1 rounded-full bg-white border border-black/10 text-[#65706A] text-[11px] font-bold cursor-pointer"
                    >
                      {t('assistant.discard')}
                    </button>
                  </div>
                )}

                {!isUser && msg.text && (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => speakText(msg.text)}
                      aria-label={t('common.listen')}
                      className="w-6 h-6 rounded-full hover:bg-black/8 flex items-center justify-center text-[#65706A] cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {errorMsg && lastPrompt && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[14px] bg-[#FEF3C7] text-[12px] font-bold text-[#9A5B04]">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => sendMessage(lastPrompt)}
              className="inline-flex items-center gap-1 underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {t('assistant.retry')}
            </button>
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Input & Safety Footer */}
      <div className="px-3.5 py-3 border-t border-black/8 space-y-2 shrink-0 bg-white">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('assistant.inputPlaceholder')}
            className="flex-1 h-11 px-4 rounded-full bg-[#F4F8F4] border border-black/8 text-[14px] text-[#151A18] focus:outline-none focus:border-[#151A18]"
          />
          {speechSupported && (
            <button
              type="button"
              onClick={toggleMic}
              aria-label={t('common.dictate')}
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                listening ? 'bg-[#FEE2E2] text-[#B42318]' : 'bg-[#EEF2EE] text-[#151A18]'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            aria-label={t('assistant.send')}
            className="w-10 h-10 rounded-full bg-[#151A18] text-white disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
        <div className="text-[11px] text-[#65706A] text-center">
          {t('assistant.footer')}
        </div>
      </div>
    </div>
  );
}
