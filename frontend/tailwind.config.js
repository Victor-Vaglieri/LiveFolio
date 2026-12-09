/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        background: "rgb(var(--background) / <alpha-value>)",
        foreground: "rgb(var(--foreground) / <alpha-value>)",
        vscode: {
          bg: "rgb(var(--background) / <alpha-value>)",
          sidebar: "rgb(var(--surface) / <alpha-value>)",
          surface2: "rgb(var(--surface-2) / <alpha-value>)",
          activityBar: "rgb(var(--surface) / <alpha-value>)",
          statusBar: "rgb(var(--surface) / <alpha-value>)",
          tab: "rgb(var(--surface) / <alpha-value>)",
          tabActive: "rgb(var(--background) / <alpha-value>)",
          border: "rgb(var(--border) / <alpha-value>)",
          text: "rgb(var(--foreground) / <alpha-value>)",
          heading: "rgb(var(--foreground-strong) / <alpha-value>)",
          highlight: "rgb(var(--accent) / <alpha-value>)",
          accentHover: "rgb(var(--accent-hover) / <alpha-value>)",
          comment: "rgb(var(--text-muted) / <alpha-value>)",
          selection: "rgb(var(--selection) / <alpha-value>)",
          hover: "rgb(var(--surface-hover) / <alpha-value>)",
          success: "rgb(var(--success) / <alpha-value>)",
          string: "rgb(var(--string) / <alpha-value>)",
          icon: {
            json: "rgb(var(--icon-json) / <alpha-value>)",
            md: "rgb(var(--icon-md) / <alpha-value>)",
            log: "rgb(var(--icon-log) / <alpha-value>)",
            code: "rgb(var(--icon-code) / <alpha-value>)",
            stats: "rgb(var(--icon-stats) / <alpha-value>)",
            goal: "rgb(var(--icon-goal) / <alpha-value>)",
          },
        },
      },
    },
  },
  plugins: [],
};
