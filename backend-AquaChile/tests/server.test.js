import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mocks.dbHandler = () => ({ data: [], error: null });
  global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
});

const mocks = vi.hoisted(() => ({
  dbHandler: null,
  storageUpload: vi.fn(async () => ({ error: null })),
  storageSignedUrl: vi.fn(async (path) => ({
    data: { signedUrl: `https://storage.supabase.co/signed/${path}` },
    error: null,
  })),
  geminiGenerate: vi.fn(async () => ({
    text: JSON.stringify({
      puntaje: 89,
      resumen: 'Experiencia comprobable en centros de cultivo de salmónidos.',
      fortalezas: ['Gestión operativa', 'Liderazgo de turnos', 'Normativa Sernapesca'],
      preguntas_sugeridas: ['¿Cómo gestiona contingencias climáticas en mar?'],
      experiencia_rubro: true,
      recomendacion: 'Avanzar a entrevista',
    }),
  })),
  resendSend: vi.fn(async () => ({ data: { id: 're_test_123' }, error: null })),
  calendarInsert: vi.fn(async () => ({
    data: {
      id: 'gcal-evt-001',
      htmlLink: 'https://calendar.google.com/event?eid=001',
      hangoutLink: 'https://meet.google.com/abc-defg-hij',
    },
  })),
  calendarPatch: vi.fn(async () => ({
    data: {
      id: 'gcal-evt-001',
      htmlLink: 'https://calendar.google.com/event?eid=001-reprog',
      hangoutLink: 'https://meet.google.com/abc-defg-hij',
    },
  })),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table) => {
      const state = { table, op: 'select', filters: {}, payload: null };
      const builder = {
        select: vi.fn(() => builder),
        insert: vi.fn((payload) => {
          state.op = 'insert';
          state.payload = payload;
          return builder;
        }),
        update: vi.fn((payload) => {
          state.op = 'update';
          state.payload = payload;
          return builder;
        }),
        delete: vi.fn(() => {
          state.op = 'delete';
          return builder;
        }),
        eq: vi.fn((col, val) => {
          state.filters[col] = val;
          return builder;
        }),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        single: vi.fn(() => Promise.resolve(mocks.dbHandler(state, 'single'))),
        maybeSingle: vi.fn(() => Promise.resolve(mocks.dbHandler(state, 'maybeSingle'))),
        then: (resolve, reject) =>
          Promise.resolve(mocks.dbHandler(state, 'many')).then(resolve, reject),
      };
      return builder;
    },
    storage: {
      from: () => ({
        upload: mocks.storageUpload,
        createSignedUrl: mocks.storageSignedUrl,
      }),
    },
  }),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: function GoogleGenAI() {
    return { models: { generateContent: mocks.geminiGenerate } };
  },
}));

vi.mock('resend', () => ({
  Resend: function Resend() {
    return { emails: { send: mocks.resendSend } };
  },
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      JWT: function JWT() {
        return {};
      },
    },
    calendar: () => ({
      events: {
        insert: mocks.calendarInsert,
        patch: mocks.calendarPatch,
      },
    }),
  },
}));

import app from '../server.js';

const signToken = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });

const tokenAdmin = signToken({ id: 1, nombre: 'Admin AquaChile', email: 'admin.prueba@aquachile.cl', rol: 'Administrador' });
const tokenAnalista = signToken({ id: 2, nombre: 'Camila Riquelme', email: 'analista.prueba@aquachile.cl', rol: 'Analista' });
const tokenEvaluador = signToken({ id: 3, nombre: 'Rodrigo Valdés', email: 'evaluador.prueba@aquachile.cl', rol: 'Evaluador' });
const tokenJefatura = signToken({ id: 4, nombre: 'Patricia Muñoz', email: 'jefatura.prueba@aquachile.cl', rol: 'Jefatura' });
const tokenExterno = signToken({ id: 9, nombre: 'Externo', email: 'ext@correo.cl', rol: 'Postulante' });

const ofertaBase = {
  id: 'of-001',
  cargo: 'Jefe de Centro de Cultivo',
  categoria: 'Operaciones y Cultivo',
  ubicacion: 'Puerto Montt',
  modalidad: 'Presencial',
  fecha_publicacion: '2026-12-10',
  cupos: 2,
  descripcion: 'Liderar centro de cultivo en mar.',
  funciones: 'Supervisar turnos y biomasa.',
  requisitos: 'Ingeniero en Acuicultura.',
  beneficios: 'Seguro complementario.',
  sueldo: '$2.400.000',
  estado: 'Publicada',
  publicada: true,
};

const solicitudBase = {
  id: 101,
  oferta_id: 'of-001',
  nombre_candidato: 'Javiera Contreras',
  email_candidato: 'javiera.contreras@ejemplo.cl',
  familia_cargo: 'Operaciones y Cultivo',
  nombre_cargo: 'Jefe de Centro de Cultivo',
  carpeta_codigo: 'javiera-contreras_a1b2c3d4',
  cv_path: 'javiera-contreras_a1b2c3d4/CV_Javiera.pdf',
  informe_path: 'javiera-contreras_a1b2c3d4/INFORME_PSICOLABORAL.pdf',
  transcripcion_path: 'javiera-contreras_a1b2c3d4/TRANSCRIPCION.txt',
  autorizacion_transcripcion: true,
  responsable_id: 3,
  estado: 'Pendiente',
  fecha_limite: '2026-12-01',
  created_at: '2026-11-25T10:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.dbHandler = () => ({ data: [], error: null });
  global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
});

describe('1. Salud, Swagger y Portal Público de Ofertas', () => {
  it('responde en / y /api-docs', async () => {
    const resRoot = await request(app).get('/');
    expect(resRoot.status).toBe(200);
    expect(resRoot.text).toContain('API Backend AquaChile');

    const resDocs = await request(app).get('/api-docs/');
    expect([200, 301]).toContain(resDocs.status);
  });

  it('GET /api/ofertas/publicas filtra por categoría, modalidad y búsqueda', async () => {
    mocks.dbHandler = () => ({ data: [ofertaBase], error: null });

    const res = await request(app)
      .get('/api/ofertas/publicas')
      .query({ categoria: 'Operaciones y Cultivo', modalidad: 'Presencial', q: 'Puerto Montt' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('GET /api/ofertas/publicas/:id devuelve oferta publicada o 404', async () => {
    mocks.dbHandler = ({ filters }) =>
      filters.id === 'of-001' ? { data: ofertaBase, error: null } : { data: null, error: null };

    expect((await request(app).get('/api/ofertas/publicas/of-001')).status).toBe(200);
    expect((await request(app).get('/api/ofertas/publicas/no-existe')).status).toBe(404);
  });
});

describe('2. Postulación Pública, Carpeta Privada, IA Gemini y Correos Resend', () => {
  it('valida datos obligatorios, formato de archivo, cupos agotados y crea carpeta privada + correos', async () => {
    expect((await request(app).post('/api/solicitudes').send({})).status).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/solicitudes')
          .field('nombreCandidato', 'Javiera Contreras')
          .field('emailCandidato', 'correo-malo')
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/solicitudes')
          .field('nombreCandidato', 'Javiera Contreras')
          .field('emailCandidato', 'javiera@ejemplo.cl')
      ).status
    ).toBe(400);

    const badFile = await request(app)
      .post('/api/solicitudes')
      .field('nombreCandidato', 'Javiera Contreras')
      .field('emailCandidato', 'javiera@ejemplo.cl')
      .attach('cv', Buffer.from('hola'), { filename: 'cv.txt', contentType: 'text/plain' });
    expect(badFile.status).toBe(400);

    mocks.dbHandler = ({ table }) =>
      table === 'ofertas' ? { data: { ...ofertaBase, cupos: 0 }, error: null } : { data: null, error: null };

    const sinCupos = await request(app)
      .post('/api/solicitudes')
      .field('ofertaId', 'of-001')
      .field('nombreCandidato', 'Javiera Contreras')
      .field('emailCandidato', 'javiera@ejemplo.cl')
      .attach('cv', Buffer.from('%PDF-1.4'), { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(sinCupos.status).toBe(400);

    mocks.dbHandler = ({ table, op }) => {
      if (table === 'ofertas') return { data: ofertaBase, error: null };
      if (table === 'solicitudes' && op === 'insert') {
        return { data: { id: 101, carpeta_codigo: 'javiera-contreras_a1b2c3d4' }, error: null };
      }
      return { data: [], error: null };
    };

    const okRes = await request(app)
      .post('/api/solicitudes')
      .field('ofertaId', 'of-001')
      .field('nombreCandidato', 'Javiera Contreras')
      .field('emailCandidato', 'javiera@ejemplo.cl')
      .attach('cv', Buffer.from('%PDF-1.4 contenido'), { filename: 'CV_Javiera.pdf', contentType: 'application/pdf' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.carpeta).toMatch(/^javiera-contreras_/);
    expect(mocks.storageUpload).toHaveBeenCalledTimes(1);
    expect(mocks.geminiGenerate).toHaveBeenCalledTimes(1);
    expect(mocks.resendSend).toHaveBeenCalledTimes(2);
  });

  it('maneja fallback si Gemini o Resend devuelven error', async () => {
    mocks.geminiGenerate.mockRejectedValueOnce(new Error('Cuota excedida'));
    mocks.resendSend.mockResolvedValueOnce({ data: null, error: { message: 'Sandbox limitado' } });
    mocks.dbHandler = ({ table, op }) => {
      if (table === 'solicitudes' && op === 'insert') {
        return { data: { id: 102, carpeta_codigo: 'pedro-silva_12345678' }, error: null };
      }
      return { data: [], error: null };
    };

    const res = await request(app)
      .post('/api/solicitudes')
      .field('nombreCandidato', 'Pedro Silva')
      .field('emailCandidato', 'pedro@ejemplo.cl')
      .field('nombreCargo', 'Operario de Planta')
      .field('familiaCargo', 'Planta de Procesos')
      .attach('cv', Buffer.from('%PDF-1.4'), { filename: 'cv_pedro.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(200);
    expect(res.body.notificaciones.postulante).toBe(false);
  });
});

describe('3. Autenticación JWT, Roles y Simulación Microsoft Entra ID', () => {
  it('autentica en /api/login, valida /api/auth/entra-simulado y protege /api/me', async () => {
    const hash = await bcrypt.hash('AquaChile2026!', 10);

    expect((await request(app).post('/api/login').send({ email: '', password: '' })).status).toBe(400);

    mocks.dbHandler = () => ({
      data: { id: 1, nombre: 'Admin', email: 'admin.prueba@aquachile.cl', rol: 'Administrador', password: hash },
      error: null,
    });

    const loginOk = await request(app)
      .post('/api/login')
      .send({ email: 'admin.prueba@aquachile.cl', password: 'AquaChile2026!' });
    expect(loginOk.status).toBe(200);
    expect(loginOk.body.token).toBeDefined();

    const badPass = await request(app)
      .post('/api/login')
      .send({ email: 'admin.prueba@aquachile.cl', password: 'Erronea' });
    expect(badPass.status).toBe(401);

    expect((await request(app).post('/api/auth/entra-simulado').send({ email: 'invalido' })).status).toBe(400);
    const entraOk = await request(app)
      .post('/api/auth/entra-simulado')
      .send({ email: 'admin.prueba@aquachile.cl' });
    expect(entraOk.status).toBe(200);
    expect(entraOk.body.usuario.authProvider).toBe('microsoft-entra-id-simulado');

    expect((await request(app).get('/api/me')).status).toBe(401);
    expect((await request(app).get('/api/me').set('Authorization', 'Bearer malo')).status).toBe(401);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${tokenExterno}`)).status).toBe(403);
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${tokenJefatura}`)).status).toBe(200);
  });
});

describe('4. CRUD de Ofertas Laborales (Borrador, Publicada, Despublicada y Cerrada)', () => {
  it('ejecuta ciclo completo y bloquea escritura a Jefatura', async () => {
    mocks.dbHandler = ({ op }) =>
      op === 'insert' || op === 'update' ? { data: ofertaBase, error: null } : { data: [ofertaBase], error: null };

    expect(
      (await request(app).post('/api/ofertas').set('Authorization', `Bearer ${tokenJefatura}`).send(ofertaBase)).status
    ).toBe(403);

    expect(
      (await request(app).post('/api/ofertas').set('Authorization', `Bearer ${tokenAnalista}`).send({ cargo: 'X' })).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/ofertas')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ ...ofertaBase, modalidad: 'Otra' })
      ).status
    ).toBe(400);

    expect(
      (await request(app).post('/api/ofertas').set('Authorization', `Bearer ${tokenAnalista}`).send(ofertaBase)).status
    ).toBe(201);
    expect((await request(app).get('/api/ofertas').set('Authorization', `Bearer ${tokenJefatura}`)).status).toBe(200);
    expect(
      (
        await request(app)
          .put('/api/ofertas/of-001')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ ...ofertaBase, cupos: 0 })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch('/api/ofertas/of-001/estado')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ estado: 'Invalido' })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch('/api/ofertas/of-001/estado')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ estado: 'Cerrada', motivo_cierre: 'Decisión administrativa' })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch('/api/ofertas/of-001/publicar')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ publicada: 'si' })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch('/api/ofertas/of-001/publicar')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ publicada: false })
      ).status
    ).toBe(200);
    expect((await request(app).delete('/api/ofertas/of-001').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(200);
  });
});

describe('5. Carpeta Privada (CV, Informe, Transcripción), Evaluaciones y Kanban', () => {
  it('consulta URLs firmadas, exige autorización en transcripciones y bloquea escritura a Jefatura', async () => {
    mocks.dbHandler = ({ table, op }, mode) => {
      if (table === 'solicitudes' && op === 'select') {
        return { data: mode === 'many' ? [solicitudBase] : solicitudBase, error: null };
      }
      if (table === 'solicitudes' && op === 'update') {
        return { data: { ...solicitudBase, estado: 'En proceso' }, error: null };
      }
      if (table === 'usuarios') {
        return { data: { id: 3, nombre: 'Rodrigo Valdés', email: 'evaluador.prueba@aquachile.cl', rol: 'Evaluador' }, error: null };
      }
      return { data: [], error: null };
    };

    expect(
      (
        await request(app)
          .get('/api/solicitudes')
          .query({ estado: 'Pendiente', responsable_id: '3', oferta_id: 'of-001' })
          .set('Authorization', `Bearer ${tokenAnalista}`)
      ).status
    ).toBe(200);

    const cvRes = await request(app).get('/api/solicitudes/101/cv').set('Authorization', `Bearer ${tokenJefatura}`);
    expect(cvRes.status).toBe(200);
    expect(cvRes.body.url).toContain('signed/');

    const docsRes = await request(app).get('/api/solicitudes/101/documentos').set('Authorization', `Bearer ${tokenEvaluador}`);
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.documentos.informe_psicolaboral.url).toContain('signed/');

    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/documentos')
          .set('Authorization', `Bearer ${tokenJefatura}`)
          .field('tipo', 'informe')
      ).status
    ).toBe(403);

    const sinAut = await request(app)
      .post('/api/solicitudes/101/documentos')
      .set('Authorization', `Bearer ${tokenEvaluador}`)
      .field('tipo', 'transcripcion')
      .field('autorizacion_transcripcion', 'false')
      .attach('archivo', Buffer.from('Anotaciones'), { filename: 'notas.txt', contentType: 'text/plain' });
    expect(sinAut.status).toBe(400);

    const informeOk = await request(app)
      .post('/api/solicitudes/101/documentos')
      .set('Authorization', `Bearer ${tokenEvaluador}`)
      .field('tipo', 'informe')
      .attach('archivo', Buffer.from('%PDF-1.4'), { filename: 'informe.pdf', contentType: 'application/pdf' });
    expect(informeOk.status).toBe(200);

    const transcOk = await request(app)
      .post('/api/solicitudes/101/documentos')
      .set('Authorization', `Bearer ${tokenEvaluador}`)
      .field('tipo', 'transcripcion')
      .field('autorizacion_transcripcion', 'true')
      .attach('archivo', Buffer.from('Transcripcion entrevista'), { filename: 'entrevista.txt', contentType: 'text/plain' });
    expect(transcOk.status).toBe(200);

    expect(
      (
        await request(app)
          .patch('/api/solicitudes/101/evaluacion')
          .set('Authorization', `Bearer ${tokenJefatura}`)
          .send({ observaciones: 'Intento Jefatura' })
      ).status
    ).toBe(403);

    const evalOk = await request(app)
      .patch('/api/solicitudes/101/evaluacion')
      .set('Authorization', `Bearer ${tokenAnalista}`)
      .send({ responsable_id: 99, observaciones: 'Buen ajuste técnico', resultado_general: 'Recomendable' });
    expect(evalOk.status).toBe(200);

    expect(
      (
        await request(app)
          .patch('/api/solicitudes/101/estado')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ estado: 'EstadoFalso' })
      ).status
    ).toBe(400);

    for (const estado of ['En proceso', 'Rechazado', 'Finalizada']) {
      const r = await request(app)
        .patch('/api/solicitudes/101/estado')
        .set('Authorization', `Bearer ${tokenEvaluador}`)
        .send({ estado, comentario: `Paso a ${estado}` });
      expect(r.status).toBe(200);
    }
  });
});

describe('6. Google Calendar + Meet (Reserva y Reprogramación) y Dashboard de Jefatura', () => {
  it('agenda con Meet, usa fallback controlado sin DWD y reprograma manteniendo persistencia', async () => {
    const reservaBase = {
      id: 'ent-001',
      solicitud_id: 101,
      google_event_id: 'gcal-evt-001',
      fecha_inicio: '2026-12-16T14:00:00.000Z',
      fecha_fin: '2026-12-16T14:45:00.000Z',
      meet_url: 'https://meet.google.com/abc-defg-hij',
      calendar_url: 'https://calendar.google.com/event?eid=001',
      estado: 'Agendada',
    };

    mocks.dbHandler = ({ table, op }, mode) => {
      if (table === 'solicitudes') return { data: solicitudBase, error: null };
      if (table === 'entrevistas' && op === 'select') {
        return { data: mode === 'many' ? [reservaBase] : reservaBase, error: null };
      }
      if (table === 'entrevistas' && (op === 'insert' || op === 'update')) {
        return { data: { ...reservaBase, estado: op === 'update' ? 'Reprogramada' : 'Agendada' }, error: null };
      }
      return { data: [], error: null };
    };

    expect(
      (await request(app).post('/api/solicitudes/101/entrevista').set('Authorization', `Bearer ${tokenEvaluador}`).send({})).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/entrevista')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ fechaInicio: '2026-12-16T15:00:00.000Z', fechaFin: '2026-12-16T14:00:00.000Z' })
      ).status
    ).toBe(400);

    const okAgendar = await request(app)
      .post('/api/solicitudes/101/entrevista')
      .set('Authorization', `Bearer ${tokenEvaluador}`)
      .send({
        fechaInicio: '2026-12-16T14:00:00.000Z',
        fechaFin: '2026-12-16T14:45:00.000Z',
        notas: 'Entrevista por competencias',
      });
    expect(okAgendar.status).toBe(200);
    expect(okAgendar.body.meetUrl).toContain('meet.google.com');

    mocks.calendarInsert.mockRejectedValueOnce(new Error('Domain-Wide Delegation required'));
    const fallbackAgendar = await request(app)
      .post('/api/solicitudes/101/entrevista')
      .set('Authorization', `Bearer ${tokenEvaluador}`)
      .send({
        fechaInicio: '2026-12-17T14:00:00.000Z',
        fechaFin: '2026-12-17T14:45:00.000Z',
      });
    expect(fallbackAgendar.status).toBe(200);
    expect(fallbackAgendar.body.aviso).toContain('Domain-Wide Delegation');

    expect(
      (await request(app).get('/api/entrevistas').query({ solicitud_id: '101' }).set('Authorization', `Bearer ${tokenJefatura}`)).status
    ).toBe(200);

    const reprogOk = await request(app)
      .patch('/api/entrevistas/ent-001/reprogramar')
      .set('Authorization', `Bearer ${tokenEvaluador}`)
      .send({
        fechaInicio: '2026-12-18T16:00:00.000Z',
        fechaFin: '2026-12-18T16:45:00.000Z',
        notas: 'Reprogramado a solicitud de postulante',
      });
    expect(reprogOk.status).toBe(200);
    expect(reprogOk.body.entrevista.estado).toBe('Reprogramada');
    expect(mocks.calendarPatch).toHaveBeenCalledTimes(1);
  });

  it('calcula indicadores reales, carga por evaluador y casos atrasados en /api/dashboard/jefatura', async () => {
    mocks.dbHandler = ({ table }) => {
      if (table === 'solicitudes') {
        return {
          data: [
            solicitudBase,
            { ...solicitudBase, id: 102, estado: 'En proceso', fecha_limite: '2027-01-20', created_at: new Date().toISOString() },
            { ...solicitudBase, id: 103, estado: 'Finalizada', responsable_id: null },
          ],
          error: null,
        };
      }
      if (table === 'ofertas') return { data: [ofertaBase, { ...ofertaBase, id: 'of-002', publicada: false, estado: 'Cerrada' }], error: null };
      if (table === 'entrevistas') return { data: [{ id: 'e-1', estado: 'Agendada' }], error: null };
      if (table === 'usuarios') return { data: [{ id: 3, nombre: 'Rodrigo Valdés', email: 'evaluador.prueba@aquachile.cl', rol: 'Evaluador' }], error: null };
      return { data: [], error: null };
    };

    const dashRes = await request(app)
      .get('/api/dashboard/jefatura')
      .set('Authorization', `Bearer ${tokenJefatura}`);

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.solo_lectura).toBe(true);
    expect(dashRes.body.resumen.total_postulaciones).toBe(3);
    expect(dashRes.body.resumen.casos_atrasados).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.carga_por_evaluador.length).toBeGreaterThanOrEqual(1);
  });
});

describe('7. Historial, Logs de Correos y Creación de Usuarios', () => {
  it('consulta auditoría/logs y restringe creación de usuarios solo a Administrador', async () => {
    mocks.dbHandler = ({ table }) => {
      if (table === 'usuarios') {
        return { data: [{ id: 3, nombre: 'Rodrigo Valdés', email: 'evaluador.prueba@aquachile.cl', rol: 'Evaluador' }], error: null };
      }
      return { data: [], error: null };
    };

    expect((await request(app).get('/api/historial').set('Authorization', `Bearer ${tokenJefatura}`)).status).toBe(200);
    expect((await request(app).get('/api/logs-correos').set('Authorization', `Bearer ${tokenAnalista}`)).status).toBe(200);
    expect((await request(app).get('/api/usuarios/evaluadores').set('Authorization', `Bearer ${tokenAnalista}`)).status).toBe(200);

    expect(
      (
        await request(app)
          .post('/api/usuarios')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ nombre: 'Test', email: 'nuevo@aquachile.cl', rol: 'Evaluador', password: 'Password123' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .post('/api/usuarios')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send({ nombre: 'Test', email: 'nuevo@aquachile.cl', rol: 'Evaluador', password: '123' })
      ).status
    ).toBe(400);

    mocks.dbHandler = () => ({
      data: { id: 10, nombre: 'Nuevo Evaluador', email: 'nuevo@aquachile.cl', rol: 'Evaluador' },
      error: null,
    });

    const created = await request(app)
      .post('/api/usuarios')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ nombre: 'Nuevo Evaluador', email: 'nuevo@aquachile.cl', rol: 'Evaluador', password: 'Password123' });
    expect(created.status).toBe(201);
  });
});
describe('8. Validaciones adicionales, casos borde y manejo de errores (400/404/500/502)', () => {
  it('cubre validaciones 400, recursos no encontrados 404, archivo > 5MB y fallos de integraciones 502', async () => {
    // Postulación sin oferta ni cargo/familia
    const sinCargo = await request(app)
      .post('/api/solicitudes')
      .field('nombreCandidato', 'Javiera Contreras')
      .field('emailCandidato', 'javiera@ejemplo.cl')
      .attach('cv', Buffer.from('%PDF-1.4'), { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(sinCargo.status).toBe(400);

    // Archivo que excede el límite de 5 MB (Multer LIMIT_FILE_SIZE)
    const archivoGrande = await request(app)
      .post('/api/solicitudes')
      .field('nombreCandidato', 'Javiera Contreras')
      .field('emailCandidato', 'javiera@ejemplo.cl')
      .attach('cv', Buffer.alloc(5 * 1024 * 1024 + 16), { filename: 'grande.pdf', contentType: 'application/pdf' });
    expect(archivoGrande.status).toBe(400);

    // Oferta inexistente al postular
    mocks.dbHandler = () => ({ data: null, error: null });
    const ofertaInexistente = await request(app)
      .post('/api/solicitudes')
      .field('ofertaId', 'of-999')
      .field('nombreCandidato', 'Javiera Contreras')
      .field('emailCandidato', 'javiera@ejemplo.cl')
      .attach('cv', Buffer.from('%PDF-1.4'), { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(ofertaInexistente.status).toBe(404);

    // Login: usuario inexistente (401) y rol no interno (403)
    expect(
      (await request(app).post('/api/login').send({ email: 'noexiste@aquachile.cl', password: 'AquaChile2026!' })).status
    ).toBe(401);

    mocks.dbHandler = () => ({
      data: { id: 9, nombre: 'Externo', email: 'ext@aquachile.cl', rol: 'Postulante', password: '123' },
      error: null,
    });
    expect(
      (await request(app).post('/api/login').send({ email: 'ext@aquachile.cl', password: '123' })).status
    ).toBe(403);

    // Entra ID simulado: cuenta fuera del directorio autorizado
    mocks.dbHandler = () => ({ data: null, error: null });
    expect(
      (await request(app).post('/api/auth/entra-simulado').send({ email: 'desconocido@aquachile.cl' })).status
    ).toBe(401);

    // Validaciones extra en ofertas y usuarios
    expect(
      (
        await request(app)
          .post('/api/ofertas')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ ...ofertaBase, cupos: -1 })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/ofertas')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ ...ofertaBase, estado: 'EstadoDesconocido' })
      ).status
    ).toBe(400);

    expect(
      (await request(app).put('/api/ofertas/of-001').set('Authorization', `Bearer ${tokenAnalista}`).send({})).status
    ).toBe(400);

    expect(
      (await request(app).post('/api/usuarios').set('Authorization', `Bearer ${tokenAdmin}`).send({ nombre: 'Solo' })).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/usuarios')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send({ nombre: 'Test', email: 'nuevo@aquachile.cl', rol: 'RolInvalido', password: 'Password123' })
      ).status
    ).toBe(400);

    // Recursos 404 y validaciones de carpeta privada
    expect((await request(app).get('/api/solicitudes/999/cv').set('Authorization', `Bearer ${tokenAnalista}`)).status).toBe(404);
    expect((await request(app).get('/api/solicitudes/999/documentos').set('Authorization', `Bearer ${tokenAnalista}`)).status).toBe(404);

    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/documentos')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .field('tipo', 'otro')
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/documentos')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .field('tipo', 'informe')
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/documentos')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .field('tipo', 'informe')
          .attach('archivo', Buffer.from('img'), { filename: 'foto.png', contentType: 'image/png' })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/solicitudes/999/documentos')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .field('tipo', 'informe')
          .attach('archivo', Buffer.from('%PDF-1.4'), { filename: 'inf.pdf', contentType: 'application/pdf' })
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch('/api/solicitudes/999/evaluacion')
          .set('Authorization', `Bearer ${tokenAnalista}`)
          .send({ observaciones: 'No existe' })
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .patch('/api/solicitudes/999/estado')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ estado: 'En proceso' })
      ).status
    ).toBe(404);

    expect(
      (
        await request(app)
          .post('/api/solicitudes/999/entrevista')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ fechaInicio: '2026-12-16T14:00:00.000Z', fechaFin: '2026-12-16T14:45:00.000Z' })
      ).status
    ).toBe(404);

    // Validaciones y 404 en reprogramación de entrevistas
    expect(
      (await request(app).patch('/api/entrevistas/ent-001/reprogramar').set('Authorization', `Bearer ${tokenEvaluador}`).send({})).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .patch('/api/entrevistas/ent-001/reprogramar')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ fechaInicio: '2026-12-16T15:00:00.000Z', fechaFin: '2026-12-16T14:00:00.000Z' })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .patch('/api/entrevistas/ent-999/reprogramar')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ fechaInicio: '2026-12-18T16:00:00.000Z', fechaFin: '2026-12-18T16:45:00.000Z' })
      ).status
    ).toBe(404);

    // Fallo total en Google Calendar (502 al crear y al reprogramar)
        mocks.dbHandler = ({ table }, mode) => {
          if (table === 'solicitudes') {
            return { data: mode === 'many' ? [solicitudBase] : solicitudBase, error: null };
          }
          if (table === 'entrevistas') {
            const ent = {
              id: 'ent-001',
              solicitud_id: 101,
              google_event_id: 'gcal-evt-001',
              calendar_url: 'https://calendar.google.com/event?eid=001',
              meet_url: 'https://meet.google.com/abc-defg-hij',
              notas: '',
            };
            return { data: mode === 'many' ? [ent] : ent, error: null };
          }
          return { data: [], error: null };
        };

    mocks.calendarInsert
      .mockRejectedValueOnce(new Error('DWD bloqueado'))
      .mockRejectedValueOnce(new Error('Calendar caído'));
    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/entrevista')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ fechaInicio: '2026-12-16T14:00:00.000Z', fechaFin: '2026-12-16T14:45:00.000Z' })
      ).status
    ).toBe(502);

    mocks.calendarPatch.mockRejectedValueOnce(new Error('Error al reprogramar en Google'));
    expect(
      (
        await request(app)
          .patch('/api/entrevistas/ent-001/reprogramar')
          .set('Authorization', `Bearer ${tokenEvaluador}`)
          .send({ fechaInicio: '2026-12-18T16:00:00.000Z', fechaFin: '2026-12-18T16:45:00.000Z' })
      ).status
    ).toBe(502);

    // Excepción en Resend y Drive + filtros en Dashboard de Jefatura
    mocks.resendSend.mockRejectedValueOnce(new Error('Error de red Resend'));
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('Webhook Drive caído'));
    const dashFiltrado = await request(app)
      .get('/api/dashboard/jefatura')
      .query({ responsable_id: '3', estado: 'Pendiente' })
      .set('Authorization', `Bearer ${tokenJefatura}`);
    expect(dashFiltrado.status).toBe(200);
  });

  it('devuelve HTTP 500 de forma consistente ante fallos de base de datos', async () => {
    mocks.dbHandler = () => ({ data: null, error: new Error('Error simulado de Supabase') });

    expect((await request(app).get('/api/ofertas/publicas')).status).toBe(500);
    expect((await request(app).get('/api/ofertas/publicas/of-001')).status).toBe(500);
    expect((await request(app).post('/api/login').send({ email: 'a@aquachile.cl', password: '123' })).status).toBe(500);
    expect((await request(app).post('/api/auth/entra-simulado').send({ email: 'a@aquachile.cl' })).status).toBe(500);
    expect((await request(app).get('/api/ofertas').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(500);
    expect((await request(app).post('/api/ofertas').set('Authorization', `Bearer ${tokenAdmin}`).send(ofertaBase)).status).toBe(500);
    expect((await request(app).put('/api/ofertas/of-001').set('Authorization', `Bearer ${tokenAdmin}`).send(ofertaBase)).status).toBe(500);
    expect(
      (await request(app).patch('/api/ofertas/of-001/estado').set('Authorization', `Bearer ${tokenAdmin}`).send({ estado: 'Cerrada' })).status
    ).toBe(500);
    expect(
      (await request(app).patch('/api/ofertas/of-001/publicar').set('Authorization', `Bearer ${tokenAdmin}`).send({ publicada: true })).status
    ).toBe(500);
    expect((await request(app).delete('/api/ofertas/of-001').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(500);
    expect((await request(app).get('/api/solicitudes').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(500);
    expect((await request(app).get('/api/solicitudes/101/cv').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(500);
    expect((await request(app).get('/api/solicitudes/101/documentos').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(500);
    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/documentos')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .field('tipo', 'informe')
          .attach('archivo', Buffer.from('%PDF-1.4'), { filename: 'inf.pdf', contentType: 'application/pdf' })
      ).status
    ).toBe(500);
    expect(
      (await request(app).patch('/api/solicitudes/101/evaluacion').set('Authorization', `Bearer ${tokenAdmin}`).send({ observaciones: 'x' })).status
    ).toBe(500);
    expect(
      (await request(app).patch('/api/solicitudes/101/estado').set('Authorization', `Bearer ${tokenAdmin}`).send({ estado: 'En proceso' })).status
    ).toBe(500);
    expect((await request(app).get('/api/entrevistas').set('Authorization', `Bearer ${tokenAdmin}`)).status).toBe(500);
    expect(
      (
        await request(app)
          .post('/api/solicitudes/101/entrevista')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send({ fechaInicio: '2026-12-16T14:00:00.000Z', fechaFin: '2026-12-16T14:45:00.000Z' })
      ).status
    ).toBe(500);
    expect(
      (
        await request(app)
          .patch('/api/entrevistas/ent-001/reprogramar')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send({ fechaInicio: '2026-12-18T16:00:00.000Z', fechaFin: '2026-12-18T16:45:00.000Z' })
      ).status
    ).toBe(500);
    expect((await request(app).get('/api/dashboard/jefatura').set('Authorization', `Bearer ${tokenJefatura}`)).status).toBe(500);
    expect((await request(app).get('/api/historial').set('Authorization', `Bearer ${tokenJefatura}`)).status).toBe(500);
    expect((await request(app).get('/api/logs-correos').set('Authorization', `Bearer ${tokenAnalista}`)).status).toBe(500);
    expect((await request(app).get('/api/usuarios/evaluadores').set('Authorization', `Bearer ${tokenAnalista}`)).status).toBe(500);
    expect(
      (
        await request(app)
          .post('/api/usuarios')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send({ nombre: 'Nuevo', email: 'nuevo@aquachile.cl', rol: 'Evaluador', password: 'Password123' })
      ).status
    ).toBe(500);
  });
});