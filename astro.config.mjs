import react from "@astrojs/react";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://na2gumo.pages.dev",
  output: "static",
  integrations: [react()],
});
