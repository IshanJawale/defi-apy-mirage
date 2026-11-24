import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" so the built site also works when opened from any folder or static host
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5173, open: false },
  build: { chunkSizeWarningLimit: 1600 },
});
