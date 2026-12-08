/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        elevated: "var(--bg-elevated)",
        well: "var(--bg-well)",
        "studio-border": "var(--border-subtle)",
        "studio-border-strong": "var(--border-strong)",
        "ink-main": "var(--text-primary)",
        "ink-sub": "var(--text-secondary)",
        "ink-dim": "var(--text-muted)",
        cobalt: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          soft: "var(--accent-soft)",
          border: "var(--accent-border)",
          text: "var(--accent-text)",
        },
        emeraldSig: {
          DEFAULT: "var(--sig-emerald)",
          bg: "var(--sig-emerald-bg)",
          border: "var(--sig-emerald-border)",
          text: "var(--sig-emerald-text)",
        },
        amberSig: {
          DEFAULT: "var(--sig-amber)",
          bg: "var(--sig-amber-bg)",
          border: "var(--sig-amber-border)",
          text: "var(--sig-amber-text)",
        },
        roseSig: {
          DEFAULT: "var(--sig-rose)",
          bg: "var(--sig-rose-bg)",
          border: "var(--sig-rose-border)",
          text: "var(--sig-rose-text)",
        },
      },
      borderRadius: {
        sm: "8px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        "2xl": "24px",
        full: "9999px",
      },
      fontFamily: {
        display: ["'Bricolage Grotesque'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        sans: ["'IBM Plex Sans'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["'IBM Plex Mono'", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        studio: "var(--shadow-card)",
        float: "var(--shadow-float)",
      },
    },
  },
  plugins: [],
};
