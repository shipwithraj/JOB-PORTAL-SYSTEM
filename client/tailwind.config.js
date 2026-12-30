/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Fraunces', 'ui-serif', 'Georgia', 'serif'],
      },
      colors: {
        ink: {
          50: '#f6f7fb', 100: '#eceef5', 200: '#d9dce8', 300: '#b7bcd1', 400: '#8a90ab',
          500: '#666c88', 600: '#4d5170', 700: '#383b54', 800: '#24263a', 900: '#14151f', 950: '#0a0a12',
        },
        brand: {
          50: '#eef1fd', 100: '#dde3fb', 200: '#b9c3f6', 300: '#8d9aee', 400: '#6674e2',
          500: '#4a52d1', 600: '#3a3fb4', 700: '#2f3391', 800: '#282b73', 900: '#23255e', 950: '#161732',
        },
        gold: {
          50: '#fdf8ec', 100: '#faedc9', 200: '#f3d68d', 300: '#eabd52', 400: '#dfa02e',
          500: '#c17f1d', 600: '#9c6318', 700: '#7a4d17', 800: '#5f3d18', 900: '#4f3417',
        },
      },
      boxShadow: {
        card: '0 1px 2px -1px rgb(20 21 31 / 0.06), 0 10px 24px -12px rgb(20 21 31 / 0.14)',
        'card-hover': '0 2px 4px -1px rgb(20 21 31 / 0.08), 0 24px 48px -16px rgb(20 21 31 / 0.24)',
        pop: '0 1px 1px rgb(20 21 31 / 0.05), 0 8px 20px -6px rgb(35 37 94 / 0.35)',
        'pop-lg': '0 4px 8px rgb(20 21 31 / 0.06), 0 20px 45px -10px rgb(35 37 94 / 0.4)',
        'inner-line': 'inset 0 1px 0 0 rgb(255 255 255 / 0.6)',
        glow: '0 0 0 1px rgb(74 82 209 / 0.08), 0 20px 60px -12px rgb(74 82 209 / 0.35)',
        nav: '0 1px 2px rgb(20 21 31 / 0.04), 0 12px 32px -8px rgb(20 21 31 / 0.16)',
      },
      backgroundImage: {
        grain: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.035'/%3E%3C/svg%3E\")",
        mesh: 'radial-gradient(ellipse 80% 60% at 15% -10%, rgb(74 82 209 / 0.35), transparent 60%), radial-gradient(ellipse 60% 50% at 100% 0%, rgb(223 160 46 / 0.25), transparent 55%), radial-gradient(ellipse 60% 60% at 50% 120%, rgb(74 82 209 / 0.2), transparent 60%)',
      },
      borderRadius: { '4xl': '2rem' },
      keyframes: {
        'fade-in': { '0%': { opacity: 0, transform: 'translateY(4px)' }, '100%': { opacity: 1, transform: 'none' } },
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(14px)' }, '100%': { opacity: 1, transform: 'none' } },
        'scale-in': { '0%': { opacity: 0, transform: 'scale(.96)' }, '100%': { opacity: 1, transform: 'scale(1)' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
      },
      animation: {
        'fade-in': 'fade-in .2s ease-out',
        'fade-up': 'fade-up .6s cubic-bezier(.16,1,.3,1)',
        'scale-in': 'scale-in .15s ease-out',
        float: 'float 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
