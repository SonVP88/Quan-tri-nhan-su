import { Chart } from 'chart.js';

/** Chữ, đường lưới và cách viết số của biểu đồ theo nền sáng/tối đang dùng. Gọi trước khi vẽ. */
export function applyChartTheme(): void {
  const css = getComputedStyle(document.documentElement);
  Chart.defaults.color = css.getPropertyValue('--lark-subtext').trim();
  Chart.defaults.borderColor = css.getPropertyValue('--lark-border').trim();
  Chart.defaults.font.family = 'Inter, "Segoe UI", sans-serif';
  Chart.defaults.locale = 'vi-VN';
}
