import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/",
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            // Keep React core, scheduler, react-dom and router together so Vite/Rolldown
            // never leaks async-only chunks (like recharts, framer-motion, or katex)
            // into the initial entry preload.
            if (
              id.includes("react-dom") ||
              id.includes("react-router") ||
              id.includes("scheduler") ||
              id.includes("react-is") ||
              /[\\/]node_modules[\\/]react[\\/]/.test(id)
            ) return "vendor";

            return undefined;
          }
          // Split large data files into separate async chunks
          if (id.includes("/data/neetBlogs")) return "data-neet";
          if (id.includes("/data/colleges.js")) return "data-colleges";
          if (id.includes("/data/premiumClass")) return "data-premium";
        },
      },
    },
  },
});