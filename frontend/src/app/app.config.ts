import { registerLocaleData } from '@angular/common';
import localeVi from '@angular/common/locales/vi';
import { ApplicationConfig, LOCALE_ID, importProvidersFrom, provideZoneChangeDetection } from '@angular/core';
import { NavigationError, PreloadAllModules, provideRouter, withNavigationErrorHandler, withPreloading } from '@angular/router';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TranslateLoader, TranslateModule } from '@ngx-translate/core';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { languageInterceptor } from './core/interceptors/language.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';

// Số và ngày hiển thị theo kiểu Việt Nam: 16.000.000
registerLocaleData(localeVi);

export function HttpLoaderFactory(http: HttpClient): TranslateHttpLoader {
  return new TranslateHttpLoader(http, '/assets/i18n/', '.json');
}

/** Vừa cài bản mới thì tệp của bản cũ không còn, tải lại trang một lần để lấy bản mới. */
function reloadWhenOutdated(event: NavigationError): void {
  if (!/dynamically imported module|Loading chunk|importing a module/i.test(String(event.error?.message))) return;
  const last = Number(sessionStorage.getItem('reload-at') ?? 0);
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem('reload-at', String(Date.now()));
  window.location.assign(event.url);
}

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: 'vi' },
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withPreloading(PreloadAllModules), withNavigationErrorHandler(reloadWhenOutdated)),
    provideHttpClient(withInterceptors([authInterceptor, languageInterceptor, errorInterceptor])),
    importProvidersFrom(
      TranslateModule.forRoot({
        defaultLanguage: 'vi',
        loader: {
          provide: TranslateLoader,
          useFactory: HttpLoaderFactory,
          deps: [HttpClient]
        }
      })
    )
  ]
};
