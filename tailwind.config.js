/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        hextech: {
          bg: "#070A12",
          panel: "#0D1322",
          card: "#121A2E",
          border: "#1E2942",
          gold: "#C89B3C",
          goldLight: "#F0E6D2",
          cyan: "#0AC8B9",
          crimson: "#F43F5E",
        },
      },
      boxShadow: {
        hextech: "0 0 28px -6px rgba(200, 155, 60, 0.25)",
        crimson: "0 0 32px -4px rgba(244, 63, 94, 0.38)",
        cyan: "0 0 24px -6px rgba(10, 200, 185, 0.28)",
      },
    },
  },
  plugins: [],
};
