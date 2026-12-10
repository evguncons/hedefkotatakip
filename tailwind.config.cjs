module.exports = {
  content: {
    files: ["./index.html"],
    transform: { html: source => source.replace(/<!-- generated styles:start -->[\s\S]*?<!-- generated styles:end -->/, "") }
  },
  theme: {
    extend: {
      colors: {
        hedef: {
          50: '#fff1f2',
          100: '#ffe4e6',
          500: '#f43f5e',
          600: '#e11d48',
          700: '#be123c',
          800: '#9f1239',
          900: '#881337',
          dark: '#090d16',
          surface: '#0f172a',
          card: '#1e293b',
        }
      },
      boxShadow: {
        'glow-red': '0 0 25px -5px rgba(225, 29, 72, 0.35)',
        'glow-emerald': '0 0 25px -5px rgba(16, 185, 129, 0.35)',
        'glow-blue': '0 0 25px -5px rgba(37, 99, 235, 0.35)',
        'soft': '0 10px 30px -5px rgba(0, 0, 0, 0.05)',
        'card': '0 4px 20px -2px rgba(15, 23, 42, 0.06)',
      }
    }
  }
};
