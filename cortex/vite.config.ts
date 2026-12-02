import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // Listen on the home network too, so Cortex opens on a phone or
    // tablet at http://<this PC's IP>:5173 (the Core API follows the
    // same host — see src/services/apiBase.ts)
    host: true,
    port: 5173,
  },
});
