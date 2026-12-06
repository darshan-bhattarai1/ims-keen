/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: { brand: { DEFAULT: "#b91c1c", dark: "#991b1b", soft: "#fef2f2" } },
      boxShadow: { card: "0 6px 24px rgba(15, 23, 42, .06)" }
    }
  },
  plugins: []
};
