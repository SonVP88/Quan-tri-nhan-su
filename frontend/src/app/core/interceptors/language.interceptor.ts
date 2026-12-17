import { HttpInterceptorFn } from '@angular/common/http';

const LANG_STORAGE_KEY = 'lark_hrm_lang';

export const languageInterceptor: HttpInterceptorFn = (req, next) => {
  // Skip adding Accept-Language if already explicitly set or loading local i18n assets
  if (req.url.includes('/assets/i18n/') || req.headers.has('Accept-Language')) {
    return next(req);
  }

  let lang = 'vi';
  if (typeof document !== 'undefined' && document.documentElement.lang) {
    lang = document.documentElement.lang.startsWith('en') ? 'en' : 'vi';
  } else if (typeof localStorage !== 'undefined') {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'en' || stored === 'vi') lang = stored;
  }

  return next(
    req.clone({
      setHeaders: {
        'Accept-Language': lang
      }
    })
  );
};

