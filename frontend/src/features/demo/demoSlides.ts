import type { LanguageId } from '../../types';

export type DemoRole = 'patient' | 'doctor' | 'staff';

export interface DemoSlide {
  id: string;
  scene:
    | 'login_otp'
    | 'med_tick'
    | 'health_card'
    | 'search_hospital'
    | 'report_access'
    | 'doc_register'
    | 'doc_folder'
    | 'doc_new_visit'
    | 'doc_scan'
    | 'doc_split'
    | 'doc_insights'
    | 'staff_register'
    | 'staff_scan'
    | 'staff_handover'
    | 'ai_assistant';
  cursorX: number; // %
  cursorY: number; // %
  caption: {
    en: string;
    hi: string;
    mr: string;
  };
  highlightLabel?: {
    en: string;
    hi: string;
    mr: string;
  };
}

export const DEMO_SLIDES: Record<DemoRole, DemoSlide[]> = {
  patient: [
    {
      id: 'p1',
      scene: 'login_otp',
      cursorX: 52,
      cursorY: 66,
      caption: {
        en: 'Sign in with your phone number and OTP.',
        hi: 'फ़ोन नंबर और OTP से लॉग इन करें।',
        mr: 'फोन नंबर आणि OTP ने लॉग इन करा.',
      },
      highlightLabel: { en: 'Phone + OTP', hi: 'फ़ोन + OTP', mr: 'फोन + OTP' },
    },
    {
      id: 'p2',
      scene: 'med_tick',
      cursorX: 74,
      cursorY: 48,
      caption: {
        en: 'Tap once to tick today’s medicines.',
        hi: 'आज की दवा पर एक बार टिक करें।',
        mr: 'आजच्या औषधावर एकदा टिक करा.',
      },
      highlightLabel: { en: 'Mark taken', hi: 'ले ली', mr: 'घेतले' },
    },
    {
      id: 'p3',
      scene: 'health_card',
      cursorX: 38,
      cursorY: 50,
      caption: {
        en: 'Keep your Health Card ready for any doctor.',
        hi: 'अपना हेल्थ कार्ड हर डॉक्टर के लिए तैयार रखें।',
        mr: 'तुमचे हेल्थ कार्ड प्रत्येक डॉक्टरसाठी तयार ठेवा.',
      },
      highlightLabel: { en: 'My Health Card', hi: 'मेरा हेल्थ कार्ड', mr: 'माझे हेल्थ कार्ड' },
    },
    {
      id: 'p4',
      scene: 'search_hospital',
      cursorX: 50,
      cursorY: 34,
      caption: {
        en: 'Search any hospital, doctor, illness, or pill.',
        hi: 'अस्पताल, डॉक्टर, बीमारी या दवा तुरंत खोजें।',
        mr: 'रुग्णालय, डॉक्टर, आजार किंवा औषध लगेच शोधा.',
      },
      highlightLabel: { en: 'Smart Search', hi: 'खोजें', mr: 'शोधा' },
    },
    {
      id: 'p5',
      scene: 'report_access',
      cursorX: 66,
      cursorY: 62,
      caption: {
        en: 'Upload reports and control who sees records.',
        hi: 'रिपोर्ट अपलोड करें और अनुमति चुनें।',
        mr: 'अहवाल अपलोड करा आणि परवानगी नियंत्रित करा.',
      },
      highlightLabel: { en: 'Access', hi: 'अनुमति', mr: 'परवानगी' },
    },
    {
      id: 'p6',
      scene: 'ai_assistant',
      cursorX: 74,
      cursorY: 70,
      caption: {
        en: 'Ask the Assistant anytime for plain answers.',
        hi: 'किसी भी समय सहायक से सरल जवाब पूछें।',
        mr: 'कधीही सहाय्यकाला सोपी उत्तरे विचारा.',
      },
      highlightLabel: { en: 'Ask AI', hi: 'AI से पूछें', mr: 'AI ला विचारा' },
    },
  ],
  doctor: [
    {
      id: 'd1',
      scene: 'doc_register',
      cursorX: 62,
      cursorY: 36,
      caption: {
        en: 'Find or register a patient in seconds.',
        hi: 'मरीज़ को सेकंडों में खोजें या जोड़ें।',
        mr: 'रुग्णाला सेकंदात शोधा किंवा नोंदवा.',
      },
      highlightLabel: { en: 'New patient', hi: 'नया मरीज़', mr: 'नवीन रुग्ण' },
    },
    {
      id: 'd2',
      scene: 'doc_folder',
      cursorX: 46,
      cursorY: 32,
      caption: {
        en: 'Read status and allergy alerts first.',
        hi: 'पहले स्थिति और एलर्जी अलर्ट देखें।',
        mr: 'प्रथम स्थिती आणि अ‍ॅलर्जी अलर्ट पहा.',
      },
      highlightLabel: { en: 'Status header', hi: 'स्थिति', mr: 'स्थिती' },
    },
    {
      id: 'd3',
      scene: 'doc_new_visit',
      cursorX: 56,
      cursorY: 58,
      caption: {
        en: 'Log a visit or dictate notes fast.',
        hi: 'नई विज़िट जोड़ें या बोलकर लिखें।',
        mr: 'नवीन भेट नोंदवा किंवा बोलून लिहा.',
      },
      highlightLabel: { en: 'New visit', hi: 'नई विज़िट', mr: 'नवीन भेट' },
    },
    {
      id: 'd4',
      scene: 'doc_scan',
      cursorX: 70,
      cursorY: 68,
      caption: {
        en: 'Scan any slip and confirm before saving.',
        hi: 'पर्ची स्कैन करें और सेव से पहले जाँचें।',
        mr: 'कागद स्कॅन करा आणि जतन करण्यापूर्वी तपासा.',
      },
      highlightLabel: { en: 'Confirm & save', hi: 'पुष्टि करें', mr: 'खात्री करा' },
    },
    {
      id: 'd5',
      scene: 'doc_split',
      cursorX: 62,
      cursorY: 50,
      caption: {
        en: 'Compare original image beside system copy.',
        hi: 'मूल कॉपी और सिस्टम कॉपी साथ देखें।',
        mr: 'मूळ प्रत आणि सिस्टम प्रत एकत्र पहा.',
      },
      highlightLabel: { en: 'Original | System', hi: 'मूल | सिस्टम', mr: 'मूळ | सिस्टम' },
    },
    {
      id: 'd6',
      scene: 'doc_insights',
      cursorX: 52,
      cursorY: 54,
      caption: {
        en: 'Review anonymised clinic trends in Insights.',
        hi: 'सारांश में अनाम क्लिनिक आँकड़े देखें।',
        mr: 'सारांश मध्ये निनावी आकडेवारी पहा.',
      },
      highlightLabel: { en: 'Insights', hi: 'सारांश', mr: 'सारांश' },
    },
    {
      id: 'd7',
      scene: 'ai_assistant',
      cursorX: 72,
      cursorY: 68,
      caption: {
        en: 'Use the Assistant to summarize records or draft visit notes.',
        hi: 'सहायक से रिकॉर्ड सारांश या विज़िट ड्राफ्ट बनाएँ।',
        mr: 'सहाय्यकाच्या मदतीने सारांश किंवा भेट मसुदा तयार करा.',
      },
      highlightLabel: { en: 'Assistant', hi: 'सहायक', mr: 'सहाय्यक' },
    },
  ],
  staff: [
    {
      id: 's1',
      scene: 'staff_register',
      cursorX: 50,
      cursorY: 46,
      caption: {
        en: 'Register a patient with three quick fields.',
        hi: 'तीन आसान विवरण से मरीज़ जोड़ें।',
        mr: 'तीन सोप्या माहितीने रुग्ण नोंदवा.',
      },
      highlightLabel: { en: 'Register', hi: 'रजिस्टर', mr: 'नोंदणी' },
    },
    {
      id: 's2',
      scene: 'staff_scan',
      cursorX: 52,
      cursorY: 58,
      caption: {
        en: 'Upload clear originals without changing them.',
        hi: 'मूल दस्तावेज़ बिना बदले अपलोड करें।',
        mr: 'मूळ कागदपत्र न बदलता अपलोड करा.',
      },
      highlightLabel: { en: 'Scan original', hi: 'स्कैन करें', mr: 'स्कॅन करा' },
    },
    {
      id: 's3',
      scene: 'staff_handover',
      cursorX: 64,
      cursorY: 56,
      caption: {
        en: 'Hand the folder over for doctor check.',
        hi: 'डॉक्टर की जाँच के लिए फ़ाइल भेजें।',
        mr: 'डॉक्टरांच्या तपासणीसाठी फाईल पाठवा.',
      },
      highlightLabel: { en: 'Hand over', hi: 'आगे भेजें', mr: 'पुढे पाठवा' },
    },
    {
      id: 's4',
      scene: 'ai_assistant',
      cursorX: 70,
      cursorY: 68,
      caption: {
        en: 'Tap Ask AI for quick desk steps.',
        hi: 'त्वरित मदद के लिए AI से पूछें।',
        mr: 'त्वरित मदतीसाठी AI ला विचारा.',
      },
      highlightLabel: { en: 'Ask AI', hi: 'AI से पूछें', mr: 'AI ला विचारा' },
    },
  ],
};

export function pickCaption(
  map: { en: string; hi: string; mr: string },
  lang: LanguageId
): string {
  if (lang === 'hi') return map.hi;
  if (lang === 'mr') return map.mr;
  return map.en;
}
