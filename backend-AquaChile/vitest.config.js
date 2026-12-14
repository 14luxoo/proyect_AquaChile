import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_KEY: 'test-supabase-key',
      JWT_SECRET: 'aquachile-eft-jwt-secret-2026',
      GEMINI_API_KEY: 'test-gemini-key',
      RESEND_API_KEY: 'test-resend-key',
      EMAIL_FROM: 'AquaChile Seleccion <onboarding@resend.dev>',
      ANALYST_TEST_EMAIL: 'analista.prueba@aquachile.cl',
      ALLOW_TEST_DOMAINS: 'true',
      GOOGLE_CALENDAR_ID: 'primary',
      GOOGLE_CLIENT_EMAIL: 'bot@aquachile.iam.gserviceaccount.com',
      GOOGLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nTEST\\n-----END PRIVATE KEY-----',
      GOOGLE_DRIVE_WEBHOOK_URL: 'https://script.google.com/macros/s/test/exec',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['server.js'],
      thresholds: {
        lines: 85,
      },
    },
  },
});