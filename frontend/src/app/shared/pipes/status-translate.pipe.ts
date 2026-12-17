import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

@Pipe({
  name: 'statusTranslate',
  standalone: true,
  pure: false
})
export class StatusTranslatePipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(value?: string | null): string {
    if (!value) return '';
    const key = `STATUS.${value}`;
    const translated = this.translate.instant(key);
    return translated === key ? value : translated;
  }
}

