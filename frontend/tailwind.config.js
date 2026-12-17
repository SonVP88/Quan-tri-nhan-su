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
          light: 'var(--lark-light, #EBF2FF)',
          canvas: 'var(--lark-canvas, #F5F6F7)',
          surface: 'var(--lark-surface, #FFFFFF)',
          rowHover: 'var(--lark-row-hover, #F2F3F5)',
          border: 'var(--lark-border, #DEE0E3)',
          text: 'var(--lark-text, #1F2329)',
          subtext: 'var(--lark-subtext, #646A73)',
          muted: 'var(--lark-muted, #8F959E)',
          success: '#00B42A',
          successBg: 'var(--lark-success-bg, #E8FFEA)',
          warning: '#D97706',
          warningBg: 'var(--lark-warning-bg, #FFF3E0)',
          danger: '#F54A45',
          dangerBg: 'var(--lark-danger-bg, #FEECEC)',
          info: '#3370FF',
          infoBg: 'var(--lark-info-bg, #EBF2FF)',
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
