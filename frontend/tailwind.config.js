// Màu lấy từ biến CSS vẫn dùng được độ trong suốt, ví dụ bg-lark-canvas/50 (viết var() trần thì Tailwind bỏ qua phần /50).
const cssColor = (name) => `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        lark: {
          primary: '#3370FF',
          hover: '#245BDB',
          light: cssColor('--lark-light'),
          canvas: cssColor('--lark-canvas'),
          surface: cssColor('--lark-surface'),
          rowHover: cssColor('--lark-row-hover'),
          border: cssColor('--lark-border'),
          text: cssColor('--lark-text'),
          subtext: cssColor('--lark-subtext'),
          muted: cssColor('--lark-muted'),
          success: '#00B42A',
          successBg: cssColor('--lark-success-bg'),
          warning: '#D97706',
          warningBg: cssColor('--lark-warning-bg'),
          danger: '#F54A45',
          dangerBg: cssColor('--lark-danger-bg'),
          info: '#3370FF',
          infoBg: cssColor('--lark-info-bg'),
        }
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        control: '6px',
        card: '8px',
      }
    },
  },
  plugins: [],
}
