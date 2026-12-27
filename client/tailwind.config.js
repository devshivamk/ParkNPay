export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: { brand: { DEFAULT: '#0b57e3', dark: '#0846b8', light: '#e8f0fe' }, navy: { DEFAULT: '#0c2250', light: '#12336f' }, page: '#f3f6fd', ink: '#111a2e' },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(16,42,90,.05), 0 6px 20px rgba(16,42,90,.06)' },
    },
  },
  plugins: [],
};
