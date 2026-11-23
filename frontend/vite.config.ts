import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.FRONTEND_PORT || 5173),
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${process.env.NODE_BACKEND_PORT || 4174}`,
        changeOrigin: false,
      },
    },
  },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
