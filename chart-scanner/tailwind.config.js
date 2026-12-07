/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        green: { signal: "#00D97E" },
        red: { signal: "#FF3B55" },
        amber: { signal: "#FFB020" },
      },
    },
  },
  plugins: [],
};
