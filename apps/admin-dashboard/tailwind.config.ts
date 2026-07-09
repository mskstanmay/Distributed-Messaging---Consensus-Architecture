import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0F172A",
        ember: "#C2410C",
        sand: "#F8F3E8",
        moss: "#124E3B",
        brass: "#9A6B18",
      },
      boxShadow: {
        panel: "0 18px 55px rgba(15, 23, 42, 0.16)",
      },
    },
  },
  plugins: [],
};

export default config;
