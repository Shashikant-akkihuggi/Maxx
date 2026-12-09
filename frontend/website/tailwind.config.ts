import type { Config } from "tailwindcss";
import preset from "@max/ui/tailwind";

export default {
  presets: [preset],
  content: [
    "./index.html",
    "./app/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./landing-page/**/*.{ts,tsx}",
    "./authentication/**/*.{ts,tsx}",
    "./workspace/**/*.{ts,tsx}",
    "../../shared/ui/src/**/*.{ts,tsx}",
    "../../shared/utilities/src/**/*.{ts,tsx}",
  ],
} satisfies Config;
