/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  theme: {
    extend: {
      colors: {
        lark: {
          primary: '#3370FF',
          hover: '#245BDB',
          light: '#EBF2FF',
          canvas: '#F5F6F7',
          surface: '#FFFFFF',
          rowHover: '#F2F3F5',
          border: '#DEE0E3',
          text: '#1F2329',
          subtext: '#646A73',
          muted: '#8F959E',
          success: '#00B42A',
          successBg: '#E8FFEA',
          warning: '#D97706',
          warningBg: '#FFF3E0',
          danger: '#F54A45',
          dangerBg: '#FEECEC',
          info: '#3370FF',
          infoBg: '#EBF2FF',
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
