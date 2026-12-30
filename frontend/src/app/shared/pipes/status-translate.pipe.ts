import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

@Pipe({
  name: 'statusTranslate',
  standalone: true,
  pure: false
})
export class StatusTranslatePipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(value?: string | null, group = 'STATUS'): string {
    if (!value) return '';
    if (group === 'ROLE') {
      // Bước duyệt có thể gồm nhiều vai trò hoặc ghi chú, ví dụ "DirectManager|HR", "HR (Handover)"
      if (value.includes('|')) return value.split('|').map((v) => this.transform(v.trim(), group)).join(' / ');
      if (/^Chuy.n ti.p b.i/.test(value)) return this.transform('Forwarded', group);
      const noted = /^([^()]+) \((.+)\)$/.exec(value);
      if (noted) return `${this.transform(noted[1], group)} (${this.transform(noted[2], group)})`;
      const [kind, level] = value.split(':');
      if (kind === 'Role' && level) return level;
      if (level) return this.translate.instant(`ROLE.${kind}Level`, { level });
    }
    if (group === 'SOURCE' && value.includes(':')) {
      const [source, ...detail] = value.split(':');
      return `${this.transform(source, group)}: ${detail.join(':')}`;
    }
    const key = `${group}.${value}`;
    const translated = this.translate.instant(key);
    return translated === key ? value : translated;
  }
}

