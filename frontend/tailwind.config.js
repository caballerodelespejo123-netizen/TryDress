/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Cormorant Garamond"', '"Noto Serif SC"', 'Georgia', 'serif'],
        sans: ['"Inter"', '"Noto Sans SC"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        ivory: '#FAF9F7',
        alabaster: '#F4F1EC',
        stone: {
          50: '#F8F7F5',
          100: '#EFECE7',
          200: '#E2DDD5',
          300: '#CBC5BC',
          400: '#A69F95',
          500: '#7D766D',
          600: '#5C564F',
          700: '#3D3935',
          800: '#252320',
          900: '#141312',
        },
        champagne: {
          DEFAULT: '#C2A882',
          light: '#DDD0BA',
          dark: '#9A7F58',
        },
        silver: {
          cool: '#C4C8CE',
        },
      },
      boxShadow: {
        glass: '0 8px 32px rgba(20, 19, 18, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.72)',
        'glass-hover': '0 12px 36px rgba(20, 19, 18, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
        'glass-dark': '0 16px 40px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
        editorial: '0 20px 50px -24px rgba(20, 19, 18, 0.14)',
      },
    },
  },
  plugins: [],
};
