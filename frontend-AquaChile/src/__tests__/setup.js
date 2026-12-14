// Configuración común de las pruebas (Vitest + React Testing Library).
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Desmonta lo renderizado y limpia la sesión entre pruebas.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
