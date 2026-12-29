import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type AppLocale = 'en' | 'kn' | 'hi'

const TRANSLATIONS: Record<AppLocale, Record<string, string>> = {
  en: {
    'nav.citizen': 'Citizen Portal',
    'nav.admin': 'Admin Dashboard',
    'nav.map': 'Interactive Map',
    'nav.globe': 'Terra 3D Earth',
    'nav.reports': 'Reports Queue',
    'nav.analytics': 'Health & Forecast',
    'nav.digitalTwin': 'Digital Twin',
    'nav.intelligence': 'Intelligence Engine',
    'nav.guide': 'User Guide',
    'nav.landing': 'Landing Page',
    'btn.report': 'Report Issue',
    'btn.confirm': 'Confirm Issue',
    'btn.confirmed': 'Confirmed',
    'btn.saveDraft': 'Save Draft',
    'citizen.heroTitle': 'Spot a community infrastructure issue?',
    'citizen.heroSubtitle':
      'Attach a photo, dictate in English, Kannada, or Hindi, pin the location, and track progress transparently.',
    'citizen.draftsTitle': 'Saved Offline Drafts',
    'citizen.achievementsTitle': 'Community Achievements',
    'citizen.trackTitle': 'Track Submitted & Nearby Reports',
    'status.open': 'Open',
    'status.triaged': 'Triaged',
    'status.in_progress': 'In Progress',
    'status.resolved': 'Resolved',
    'status.dismissed': 'Dismissed',
  },
  kn: {
    'nav.citizen': 'ನಾಗರಿಕ ಪೋರ್ಟಲ್',
    'nav.admin': 'ಆಡಳಿತ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    'nav.map': 'ಸಂವಾದಾತ್ಮಕ ನಕ್ಷೆ',
    'nav.globe': 'ಟೆರ್ರಾ 3D ಭೂಮಿ',
    'nav.reports': 'ವರದಿಗಳ ಪಟ್ಟಿ',
    'nav.analytics': 'ಆರೋಗ್ಯ ಮತ್ತು ಮುನ್ನೋಟ',
    'nav.digitalTwin': 'ಡಿಜಿಟಲ್ ಟ್ವಿನ್',
    'nav.intelligence': 'ಬುದ್ಧಿಮತ್ತೆ ಎಂಜಿನ್',
    'nav.guide': 'ಬಳಕೆದಾರ ಮಾರ್ಗದರ್ಶಿ',
    'nav.landing': 'ಮುಖಪುಟ',
    'btn.report': 'ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ',
    'btn.confirm': 'ಸಮಸ್ಯೆ ದೃಢೀಕರಿಸಿ',
    'btn.confirmed': 'ದೃಢೀಕರಿಸಲಾಗಿದೆ',
    'btn.saveDraft': 'ಕರಡು ಉಳಿಸಿ',
    'citizen.heroTitle': 'ಸಮುದಾಯದ ಮೂಲಸೌಕರ್ಯ ಸಮಸ್ಯೆ ಕಂಡುಬಂದಿದೆಯೇ?',
    'citizen.heroSubtitle':
      'ಫೋಟೋ ಲಗತ್ತಿಸಿ, ಕನ್ನಡ, ಇಂಗ್ಲಿಷ್ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಧ್ವನಿ ಮೂಲಕ ವಿವರಿಸಿ, ಸ್ಥಳ ಗುರುತಿಸಿ ಮತ್ತು ಪ್ರಗತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.',
    'citizen.draftsTitle': 'ಉಳಿಸಿದ ಆಫ್‌ಲೈನ್ ಕರಡುಗಳು',
    'citizen.achievementsTitle': 'ಸಮುದಾಯದ ಸಾಧನೆಗಳು',
    'citizen.trackTitle': 'ಸಲ್ಲಿಸಿದ ಮತ್ತು ಹತ್ತಿರದ ವರದಿಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ',
    'status.open': 'ತೆರೆದಿದೆ',
    'status.triaged': 'ವಿಂಗಡಿಸಲಾಗಿದೆ',
    'status.in_progress': 'ಪ್ರಗತಿಯಲ್ಲಿದೆ',
    'status.resolved': 'ಪರಿಹರಿಸಲಾಗಿದೆ',
    'status.dismissed': 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
  },
  hi: {
    'nav.citizen': 'नागरिक पोर्टल',
    'nav.admin': 'प्रशासन डैशबोर्ड',
    'nav.map': 'इंटरैक्टिव मानचित्र',
    'nav.globe': 'टेरा 3D अर्थ',
    'nav.reports': 'रिपोर्ट कतार',
    'nav.analytics': 'स्वास्थ्य और पूर्वानुमान',
    'nav.digitalTwin': 'डिजिटल ट्विन',
    'nav.intelligence': 'इंटेलिजेंस इंजन',
    'nav.guide': 'उपयोगकर्ता गाइड',
    'nav.landing': 'होम पेज',
    'btn.report': 'समस्या दर्ज करें',
    'btn.confirm': 'पुष्टि करें',
    'btn.confirmed': 'पुष्टि की गई',
    'btn.saveDraft': 'ड्राफ्ट सहेजें',
    'citizen.heroTitle': 'क्या कोई बुनियादी ढाँचा समस्या दिखी?',
    'citizen.heroSubtitle':
      'फ़ोटो जोड़ें, अंग्रेज़ी, कन्नड़ या हिंदी में बोलकर रिपोर्ट करें, लोकेशन पिन करें और स्थिति ट्रैक करें।',
    'citizen.draftsTitle': 'सहेजे गए ऑफ़लाइन ड्राफ्ट',
    'citizen.achievementsTitle': 'सामुदायिक उपलब्धियाँ',
    'citizen.trackTitle': 'दर्ज और नजदीकी रिपोर्ट ट्रैक करें',
    'status.open': 'खुला',
    'status.triaged': 'जाँच में',
    'status.in_progress': 'प्रगति पर',
    'status.resolved': 'हल हो गया',
    'status.dismissed': 'बंद किया गया',
  },
}

const LOCALE_KEY = 'civicsignal_locale'

interface I18nContextValue {
  locale: AppLocale
  setLocale: (locale: AppLocale) => void
  t: (key: string) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => {
    try {
      const saved = localStorage.getItem(LOCALE_KEY) as AppLocale | null
      if (saved === 'en' || saved === 'kn' || saved === 'hi') return saved
    } catch {
      // ignore
    }
    return 'en'
  })

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next)
    try {
      localStorage.setItem(LOCALE_KEY, next)
    } catch {
      // ignore
    }
  }, [])

  const t = useCallback(
    (key: string) => TRANSLATIONS[locale][key] ?? TRANSLATIONS.en[key] ?? key,
    [locale]
  )

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within an I18nProvider')
  return ctx
}
