/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          50: '#fbf6ec',
          100: '#f4ecd9',
          200: '#e8dcc0',
          300: '#d8c79e',
          ink: '#2a221a',
        },
        coral: {
          50: '#fff1ea',
          200: '#f9c0a8',
          400: '#e87a4f',
          500: '#d65a2c',
          600: '#b13f17',
          700: '#82301a',
        },
        brass: {
          300: '#d8a850',
          500: '#a47317',
          700: '#5e4008',
        },
        kelp: {
          300: '#6a7551',
          500: '#3a4429',
          700: '#1f2614',
        },
        tide: {
          300: '#6cb1c4',
          500: '#1d6e8a',
          700: '#0c3f53',
        },
        reef: {
          300: '#79a98a',
          500: '#2f6b4a',
          700: '#163a26',
        },
        sun: {
          400: '#e2a23a',
          500: '#b56a14',
          700: '#6b3a08',
        },
        plankton: {
          300: '#66c5d2',
          500: '#0d8aa0',
          700: '#064752',
        },
        sea: {
          700: '#0f2030',
          900: '#060f1a',
        },
      },
      fontFamily: {
        display: ['Literata', 'EB Garamond', 'Noto Serif', 'serif'],
        body: ['Public Sans', 'Be Vietnam Pro', 'Noto Sans', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Roboto Mono', 'Noto Sans Mono', 'monospace'],
      },
      borderRadius: {
        card: '14px',
        bezel: '22px',
      },
      keyframes: {
        'tide-sweep': {
          '0%':   { transform: 'translateX(-30%)' },
          '100%': { transform: 'translateX(30%)' },
        },
        'indicator-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%':      { opacity: '0.45' },
        },
        'wave': {
          '0%, 100%': { transform: 'scaleY(0.4)' },
          '50%':      { transform: 'scaleY(1)' },
        },
      },
      animation: {
        'tide-sweep': 'tide-sweep 7.5s ease-in-out infinite alternate',
        'indicator-pulse': 'indicator-pulse 1.6s ease-in-out infinite',
        'wave': 'wave 1.5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
