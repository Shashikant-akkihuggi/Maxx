import type { Config } from "tailwindcss";
import preset from "@max/ui/tailwind";

export default {
  presets: [preset],
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx}",
    "../../shared/ui/src/**/*.{ts,tsx}",
    "../../shared/utilities/src/**/*.{ts,tsx}",
  ],
} satisfies Config;
