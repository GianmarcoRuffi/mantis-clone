import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        mantis: {
          50: '#f3faf0', 100: '#e2f3da', 200: '#c5e7b6', 300: '#a0d58b',
          400: '#80c86a', 500: '#74c365', 600: '#3e8334', 700: '#326f2b',
          800: '#2b5825', 900: '#254920', 950: '#11290e',
        },
      },
    },
  },
  plugins: [],
};
export default config;
