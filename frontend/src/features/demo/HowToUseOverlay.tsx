import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
  Volume2,
  User,
  Stethoscope,
  ClipboardList,
  Search,
  CheckCircle2,
  FileText,
  ShieldCheck,
  AlertTriangle,
  ScanLine,
  BarChart3,
  HeartPulse,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { DEMO_SLIDES, DemoRole, DemoSlide, pickCaption } from './demoSlides';

const SlideCanvas: React.FC<{ slide: DemoSlide; langLabel: string }> = ({ slide, langLabel }) => {
  const renderScene = () => {
    switch (slide.scene) {
      case 'login_otp':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-4">
            <div className="text-lg font-bold text-[#151A18]">Mediora</div>
            <div className="soft-subcard p-3 text-sm font-semibold text-[#151A18]">
              +91 98220 41102
            </div>
            <div className="grid grid-cols-4 gap-2">
              {['1', '2', '3', '4'].map((d) => (
                <div
                  key={d}
                  className="h-12 rounded-2xl bg-[#EEF4EA] border border-[#151A18]/10 flex items-center justify-center text-xl font-bold"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="pill-btn-black flex items-center justify-center text-sm">
              {langLabel}
            </div>
          </div>
        );
      case 'med_tick':
        return (
          <div className="w-full max-w-md mx-auto space-y-3">
            {[
              { n: 'Telma 40 · Morning', done: true },
              { n: 'Metformin 500 · Night', done: false },
            ].map((m, i) => (
              <div
                key={m.n}
                className={`soft-card p-4 flex items-center justify-between ${
                  i === 0 ? 'ring-2 ring-[#C6F432]' : ''
                }`}
              >
                <span className="font-bold text-[#151A18]">{m.n}</span>
                <span
                  className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    m.done ? 'bg-[#C6F432] text-[#151A18]' : 'bg-[#EEF2EE] text-[#65706A]'
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                </span>
              </div>
            ))}
          </div>
        );
      case 'health_card':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-lg">Aarav Kulkarni · 52M</div>
              <span className="rounded-full bg-[#C6F432] px-3 py-1 text-xs font-bold">O+</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="soft-subcard p-3">
                <div className="text-xs text-[#65706A]">BP</div>
                <div className="text-2xl font-bold tabular-nums">142/88</div>
              </div>
              <div className="soft-subcard p-3">
                <div className="text-xs text-[#65706A]">Sugar</div>
                <div className="text-2xl font-bold tabular-nums">158</div>
              </div>
            </div>
            <div className="rounded-full bg-red-100 text-red-900 px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" /> Penicillin
            </div>
          </div>
        );
      case 'search_hospital':
        return (
          <div className="w-full max-w-md mx-auto space-y-3">
            <div className="soft-card px-4 py-3 flex items-center gap-2 ring-2 ring-[#C6F432]">
              <Search className="h-5 w-5 text-[#151A18]" />
              <span className="font-semibold text-sm">City Hospital</span>
            </div>
            <div className="soft-card p-3 space-y-2">
              <div className="p-2.5 rounded-xl bg-[#F0FCD0] text-sm font-bold">
                City Hospital · Kothrud, Pune
              </div>
              <div className="p-2.5 rounded-xl bg-[#F6F9F6] text-sm font-semibold">
                City Hospital · Andheri, Mumbai
              </div>
            </div>
          </div>
        );
      case 'report_access':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EEF4EA] flex items-center justify-center">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <div className="font-bold text-sm">Blood Test · 12 Dec</div>
                <div className="text-xs text-[#65706A]">Original + System copy</div>
              </div>
            </div>
            <div className="soft-subcard p-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-bold">
                <ShieldCheck className="h-4 w-4 text-[#1D6B39]" /> Dr. Ananya Rao
              </span>
              <span className="rounded-full bg-[#151A18] text-white px-3 py-1 text-[11px] font-bold">
                Remove
              </span>
            </div>
          </div>
        );
      case 'doc_register':
      case 'staff_register':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-3">
            <div className="text-base font-bold">Quick Register (20s)</div>
            <div className="soft-subcard p-3 text-sm text-[#151A18] font-medium">Aarav Kulkarni</div>
            <div className="soft-subcard p-3 text-sm text-[#151A18] font-medium">+91 98220 41102</div>
            <div className="pill-btn-black flex items-center justify-center text-sm">
              {langLabel}
            </div>
          </div>
        );
      case 'doc_folder':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-lg">Ramesh Pawar · 61M</div>
              <span className="rounded-full bg-red-100 text-red-900 px-3 py-1 text-xs font-bold">
                Urgent
              </span>
            </div>
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-xs font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> Amoxicillin conflicts with Penicillin allergy
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="soft-subcard p-2 text-xs font-bold">BP 168/102</div>
              <div className="soft-subcard p-2 text-xs font-bold">Sugar 132</div>
              <div className="soft-subcard p-2 text-xs font-bold">SpO2 94%</div>
            </div>
          </div>
        );
      case 'doc_new_visit':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-3">
            <div className="flex items-center gap-2 font-bold">
              <HeartPulse className="h-5 w-5 text-[#1D6B39]" /> New Visit
            </div>
            <div className="flex flex-wrap gap-2">
              {['Fever', 'BP check', 'Sugar check'].map((c) => (
                <span key={c} className="rounded-full bg-[#C6F432] px-3 py-1 text-xs font-bold">
                  {c}
                </span>
              ))}
            </div>
            <div className="soft-subcard p-3 text-xs font-medium text-[#5A655F]">
              Telma 40 · 1-0-0 · 30 days
            </div>
          </div>
        );
      case 'doc_scan':
      case 'staff_scan':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-4 text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EEF4EA] flex items-center justify-center ring-4 ring-[#C6F432]/60">
              <ScanLine className="h-8 w-8 text-[#151A18]" />
            </div>
            <div className="text-sm font-bold">JPG · PNG · HEIC · TIFF · PDF</div>
            <div className="text-xs text-[#65706A]">Original file stays untouched</div>
          </div>
        );
      case 'doc_split':
        return (
          <div className="w-full max-w-lg mx-auto grid grid-cols-2 gap-3">
            <div className="soft-card p-4 space-y-2">
              <span className="rounded-full bg-[#151A18] text-white px-2.5 py-0.5 text-[10px] font-bold">
                Original
              </span>
              <div className="h-24 rounded-xl bg-[#EEF4EA] border border-[#151A18]/10 flex items-center justify-center">
                <div className="w-3/4 h-7 rounded bg-[#C6F432]/50 border-2 border-[#151A18]" />
              </div>
            </div>
            <div className="soft-card p-4 space-y-2">
              <span className="rounded-full bg-[#C6F432] text-[#151A18] px-2.5 py-0.5 text-[10px] font-bold">
                System copy
              </span>
              <div className="rounded-xl bg-[#F0FCD0] border border-[#151A18] p-2 text-xs font-bold">
                HbA1c · 7.1 %
              </div>
              <div className="rounded-xl bg-[#F6F9F6] p-2 text-xs">Creatinine · 0.9</div>
            </div>
          </div>
        );
      case 'doc_insights':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-3">
            <div className="flex items-center gap-2 font-bold">
              <BarChart3 className="h-5 w-5" /> Clinic Insights
            </div>
            <div className="flex items-end gap-3 h-24 pt-2">
              {[42, 74, 58, 92, 65].map((h, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-xl"
                  style={{
                    height: `${h}%`,
                    backgroundColor: i === 3 ? '#C6F432' : '#151A18',
                  }}
                />
              ))}
            </div>
          </div>
        );
      case 'staff_handover':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold">Original saved</div>
              <div className="text-xs text-[#65706A]">Waiting for Dr. Ananya Rao</div>
            </div>
            <div className="w-12 h-12 rounded-full bg-[#C6F432] flex items-center justify-center">
              <ArrowRight className="h-6 w-6" />
            </div>
          </div>
        );
      case 'ai_assistant':
        return (
          <div className="w-full max-w-md mx-auto soft-card p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-full bg-[#151A18] text-[#C6F432] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </span>
              <span className="font-bold text-[#151A18]">Assistant</span>
            </div>
            <div className="soft-subcard p-3 text-xs font-semibold text-[#151A18]">
              Summarize this patient · Check visit history
            </div>
            <div className="rounded-2xl bg-[#EEF8F0] p-3 text-xs font-bold text-[#1D6B39]">
              Answers in English, Hindi & Marathi · Call 108 safety rule
            </div>
          </div>
        );
    }
  };

  return (
    <div className="relative w-full min-h-[300px] lg:min-h-[340px] rounded-[28px] bg-[#EEF2EC] border border-[#151A18]/10 p-6 flex items-center justify-center overflow-hidden">
      <AnimatePresence mode="wait">
        <motion.div
          key={slide.id}
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -28 }}
          transition={{ duration: 0.28 }}
          className="w-full"
        >
          {renderScene()}
        </motion.div>
      </AnimatePresence>

      {/* Scripted cursor & tap pulse */}
      <motion.div
        animate={{ left: `${slide.cursorX}%`, top: `${slide.cursorY}%` }}
        transition={{ duration: 0.6, ease: 'easeInOut' }}
        className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2"
      >
        <motion.div
          animate={{ scale: [1, 1.8, 1], opacity: [0.7, 0, 0.7] }}
          transition={{ repeat: Infinity, duration: 1.6 }}
          className="w-10 h-10 rounded-full bg-[#C6F432]/70 border-2 border-[#151A18]"
        />
      </motion.div>
    </div>
  );
};

export const HowToUseOverlay: React.FC = () => {
  const open = useAppStore((s) => s.demoOverlayOpen);
  const initialRole = useAppStore((s) => s.demoOverlayRole);
  const closeDemoOverlay = useAppStore((s) => s.closeDemoOverlay);
  const easyMode = useAppStore((s) => s.easyMode);
  const { language, bcp47, t } = useI18n();

  const [selectedRole, setSelectedRole] = useState<DemoRole | null>(initialRole);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<'normal' | 'slow'>(easyMode ? 'slow' : 'normal');
  const [dontShow, setDontShow] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  useEffect(() => {
    setSelectedRole(initialRole);
    setStepIdx(0);
    setPlaying(true);
    setSpeed(easyMode ? 'slow' : 'normal');
  }, [open, initialRole, easyMode]);

  // Check if a pre-recorded MP4 exists in public/videos/{role}-{lang}.mp4
  useEffect(() => {
    if (!open || !selectedRole) {
      setVideoUrl(null);
      return;
    }
    const candidate = `/videos/${selectedRole}-${language}.mp4`;
    fetch(candidate, { method: 'HEAD' })
      .then((res) => setVideoUrl(res.ok ? candidate : null))
      .catch(() => setVideoUrl(null));
  }, [open, selectedRole, language]);

  const slides = selectedRole ? DEMO_SLIDES[selectedRole] : [];
  const currentSlide = slides[stepIdx] || slides[0];

  useEffect(() => {
    if (!open || !selectedRole || !playing || videoUrl) return;
    const ms = speed === 'slow' ? 5200 : 3400;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1 < slides.length ? prev + 1 : prev));
    }, ms);
    return () => window.clearInterval(timer);
  }, [open, selectedRole, playing, speed, slides.length, videoUrl]);

  // Stop auto-advance on last slide
  useEffect(() => {
    if (selectedRole && stepIdx === slides.length - 1) {
      setPlaying(false);
    }
  }, [stepIdx, selectedRole, slides.length]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDemoOverlay(dontShow);
      else if (e.key === ' ' && selectedRole) {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight' && selectedRole) {
        setStepIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && selectedRole) {
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, selectedRole, slides.length, dontShow, closeDemoOverlay]);

  if (!open) return null;

  const caption = currentSlide ? pickCaption(currentSlide.caption, language) : '';
  const highlightLabel = currentSlide?.highlightLabel
    ? pickCaption(currentSlide.highlightLabel, language)
    : t('common.next');

  const speakCaption = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !caption) return;
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(caption);
      utt.lang = bcp47;
      utt.rate = speed === 'slow' ? 0.8 : 0.95;
      window.speechSynthesis.speak(utt);
    } catch {
      // ignore speech errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] bg-[#EEF2EC]/95 backdrop-blur-sm flex items-center justify-center p-4 lg:p-8"
    >
      <div className="soft-card w-full max-w-3xl p-6 lg:p-8 space-y-5 max-h-[94vh] overflow-auto">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="text-lg font-bold text-[#151A18]">{t('common.howToUse')}</div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => closeDemoOverlay(dontShow)}
              className="rounded-full bg-[#EEF2EE] px-4 py-1.5 text-xs font-bold text-[#151A18] hover:bg-[#DCE5DC] cursor-pointer"
            >
              {t('common.skip')}
            </button>
            <button
              type="button"
              onClick={() => closeDemoOverlay(dontShow)}
              aria-label={t('common.close')}
              className="w-9 h-9 rounded-full bg-white border border-[#151A18]/12 flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Role Selector if opened neutrally */}
        {!selectedRole ? (
          <div className="py-6 space-y-5 text-center">
            <h2 className="text-2xl font-bold text-[#151A18]">{t('common.whoAreYou')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(
                [
                  { id: 'patient', icon: User, label: t('common.patient') },
                  { id: 'doctor', icon: Stethoscope, label: t('common.doctor') },
                  { id: 'staff', icon: ClipboardList, label: t('common.staff') },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedRole(item.id);
                    setStepIdx(0);
                    setPlaying(true);
                  }}
                  className="soft-subcard p-7 hover:bg-[#E9F8B8] border border-[#151A18]/10 transition-colors flex flex-col items-center gap-3 cursor-pointer"
                >
                  <item.icon className="h-10 w-10 text-[#151A18]" />
                  <span className="text-lg font-bold text-[#151A18]">{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : videoUrl ? (
          <div className="space-y-4">
            <video controls className="w-full rounded-[24px] bg-black" src={videoUrl}>
              <track
                kind="captions"
                src={`/videos/${selectedRole}-${language}.vtt`}
                srcLang={language}
                default
              />
            </video>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => closeDemoOverlay(dontShow)}
                className="pill-btn-black px-8 text-base cursor-pointer"
              >
                {t('common.start')}
              </button>
            </div>
          </div>
        ) : (
          currentSlide && (
            <div className="space-y-5">
              <SlideCanvas slide={currentSlide} langLabel={highlightLabel} />

              {/* Caption + manual speaker */}
              <div className="flex items-center justify-between gap-3 px-1">
                <p className="text-lg lg:text-xl font-bold text-[#151A18]">{caption}</p>
                <button
                  type="button"
                  onClick={speakCaption}
                  aria-label={t('common.listen')}
                  className="w-10 h-10 rounded-full bg-[#F2F6F1] border border-[#151A18]/12 flex items-center justify-center shrink-0 hover:bg-[#C6F432] cursor-pointer"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>

              {/* Dots */}
              <div className="flex items-center justify-center gap-2">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-2.5 rounded-full transition-all cursor-pointer ${
                      idx === stepIdx ? 'w-8 bg-[#151A18]' : 'w-2.5 bg-[#151A18]/20'
                    }`}
                  />
                ))}
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#151A18]/8">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                    disabled={stepIdx === 0}
                    className="w-10 h-10 rounded-full bg-[#EEF2EE] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                    aria-label={t('common.back')}
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="h-10 px-4 rounded-full bg-[#EEF2EE] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    <span>{playing ? t('common.pause') : t('common.play')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.min(slides.length - 1, i + 1))}
                    disabled={stepIdx === slides.length - 1}
                    className="w-10 h-10 rounded-full bg-[#EEF2EE] disabled:opacity-40 flex items-center justify-center cursor-pointer"
                    aria-label={t('common.next')}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStepIdx(0);
                      setPlaying(true);
                    }}
                    className="w-10 h-10 rounded-full bg-[#EEF2EE] flex items-center justify-center cursor-pointer"
                    title={t('common.replay')}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeed((s) => (s === 'normal' ? 'slow' : 'normal'))}
                    className="h-10 px-3 rounded-full bg-white border border-[#151A18]/12 text-xs font-bold cursor-pointer"
                  >
                    {speed === 'slow' ? t('common.slow') : t('common.normal')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => closeDemoOverlay(dontShow)}
                  className="pill-btn-black px-7 text-sm cursor-pointer"
                >
                  {t('common.start')}
                </button>
              </div>
            </div>
          )
        )}

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#5A655F] cursor-pointer">
          <input
            type="checkbox"
            checked={dontShow}
            onChange={(e) => setDontShow(e.target.checked)}
          />
          <span>{t('common.dontShowAgain')}</span>
        </label>
      </div>
    </div>
  );
};
