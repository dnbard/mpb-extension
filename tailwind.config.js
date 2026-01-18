/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './src/**/*.{js,ts,jsx,tsx,html}',
  ],
  theme: {
    extend: {
      colors: {
        mpb: {
          primary: '#00a0dc',
          secondary: '#1a1a1a',
          accent: '#ff6b35',
        },
      },
    },
  },
  plugins: [],
};
