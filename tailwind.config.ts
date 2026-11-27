import type { Config } from "tailwindcss";

const token = (name: string) => `hsl(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: ["./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    // Pages fill the shell next to the rail (left-aligned, like an app), with a gutter on phones only.
    container: { center: false, padding: "1rem", screens: {} },
    extend: {
      colors: {
        canvas: token("canvas"),
        background: token("background"),
        surface: token("surface"),
        foreground: token("foreground"),
        muted: { DEFAULT: token("muted"), foreground: token("muted-foreground") },
        border: token("border"),
        ring: token("ring"),
        primary: {
          DEFAULT: token("primary"),
          hover: token("primary-hover"),
          border: token("primary-border"),
          foreground: token("primary-foreground"),
        },
        secondary: token("secondary"),
        accent: { DEFAULT: token("accent"), foreground: token("accent-foreground") },
        success: { DEFAULT: token("success"), bg: token("success-bg") },
        danger: { bg: token("danger-bg") },
        tint: token("tint"),
        destructive: token("destructive"),
        overlay: token("overlay"),
      },
      borderRadius: { sm: "10px", md: "14px", lg: "20px", xl: "24px", "2xl": "28px" },
      fontFamily: {
        sans: ["var(--font-text)", "-apple-system", "BlinkMacSystemFont", "Helvetica Neue", "sans-serif"],
        display: ["var(--font-display)", "var(--font-text)", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SF Mono", "Menlo", "monospace"],
      },
      transitionTimingFunction: { apple: "cubic-bezier(0.4, 0, 0.2, 1)" },
    },
  },
  plugins: [],
};
export default config;
