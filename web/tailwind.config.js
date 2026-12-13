/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          bg: "#0b0c10",
          surface: "#13151c",
          elevated: "#181b24",
          border: "#232632",
        },
        studio: {
          bg: "#0b0c10",
          card: "#13151c",
          border: "#232632",
          rose: "#f43f5e",
          cobalt: "#3b82f6",
        },
        zinc: {
          700: "#2a2e3d",
          800: "#232632",
          900: "#13151c",
          950: "#0b0c10",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
