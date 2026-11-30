/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        lark: {
          primary: '#3370FF',
          hover: '#245BDB',
          active: '#1D4ED8',
          bg: '#F5F6F7',
          card: '#FFFFFF',
          border: '#DEE0E3',
          text: '#1F2329',
          secondary: '#646A73',
          muted: '#8F959E',
          success: '#00B42A',
          warning: '#FF7D00',
          danger: '#F53F3F',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
