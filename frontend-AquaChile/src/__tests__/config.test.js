// Pruebas de permisos por rol y estados del flujo (config.js).
import { describe, it, expect } from 'vitest';
import { ROLES, ESTADOS, permisosDe, normalizarEstado, MAX_CV_BYTES } from '../config';

describe('permisosDe', () => {
  it('la Jefatura solo puede consultar (solo lectura)', () => {
    const p = permisosDe(ROLES.JEFATURA);
    expect(p.verDashboardJefatura).toBe(true);
    expect(p.soloLectura).toBe(true);
    expect(p.cambiarEstado).toBe(false);
    expect(p.gestionarOfertas).toBe(false);
    expect(p.crearUsuarios).toBe(false);
  });

  it('el Administrador tiene todos los permisos', () => {
    const p = permisosDe(ROLES.ADMIN);
    expect(p.crearUsuarios && p.gestionarOfertas && p.cambiarEstado && p.verDashboardJefatura).toBe(true);
    expect(p.soloLectura).toBe(false);
  });

  it('el Evaluador evalúa y cambia estados, pero no gestiona ofertas ni ve el dashboard', () => {
    const p = permisosDe(ROLES.EVALUADOR);
    expect(p.evaluarCandidatos && p.cambiarEstado && p.subirDocumentos).toBe(true);
    expect(p.gestionarOfertas || p.verDashboardJefatura).toBe(false);
  });

  it('el Analista gestiona ofertas y ve el historial', () => {
    const p = permisosDe(ROLES.ANALISTA);
    expect(p.gestionarOfertas && p.verHistorial).toBe(true);
    expect(p.crearUsuarios).toBe(false);
  });

  it('un rol desconocido no tiene ningún permiso', () => {
    const p = permisosDe('Invitado');
    expect(Object.values(p).every((v) => v === false)).toBe(true);
    expect(Object.values(permisosDe(ROLES.RECLUTADOR)).some(Boolean)).toBe(false);
  });
});

describe('normalizarEstado', () => {
  it('convierte estados antiguos al flujo Kanban vigente', () => {
    expect(normalizarEstado('En Revisión')).toBe('En proceso');
    expect(normalizarEstado('Aprobado')).toBe('Finalizada');
    expect(normalizarEstado('Informe enviado')).toBe('Finalizada');
  });

  it('mantiene los estados vigentes y usa Pendiente por defecto', () => {
    ESTADOS.forEach((e) => expect(normalizarEstado(e)).toBe(e));
    expect(normalizarEstado(undefined)).toBe('Pendiente');
    expect(normalizarEstado('')).toBe('Pendiente');
  });
});

it('el CV admite hasta 5 MB', () => {
  expect(MAX_CV_BYTES).toBe(5 * 1024 * 1024);
});
