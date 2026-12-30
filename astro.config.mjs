import { defineConfig } from "astro/config";
import react from "@astrojs/react";

export default defineConfig({
  site: "https://na2gumo.pages.dev",
  output: "static",
  integrations: [react()],
});
