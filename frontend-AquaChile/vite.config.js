import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Tailwind CSS v4 (utilidades + tema AquaChile definidos en src/tailwind.css)
  plugins: [react(), tailwindcss()],

  // Pruebas del frontend: Vitest + React Testing Library + user-event (entorno jsdom).
  // Ejecutar:  npm test            (corre las pruebas)
  //            npm run test:coverage (pruebas + reporte de cobertura en coverage/)
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: './coverage',
      // Módulos cubiertos por la suite: Dashboard de Jefatura, Kanban,
      // lógica de indicadores, permisos/estados (config) y sesión JWT (auth).
      include: [
        'src/dashboard/**/*.js',
        'src/components/DashboardJefatura.jsx',
        'src/components/TableroKanban.jsx',
        'src/config.js',
        'src/auth.js',
      ],
      thresholds: {
        lines: 85,
        statements: 85,
        functions: 85,
        branches: 80,
      },
    },
  },
})
