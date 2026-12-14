import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { Resend } from 'resend';
import { google } from 'googleapis';
import swaggerUi from 'swagger-ui-express';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ==========================================
// 1. CONFIGURACIÓN Y CLIENTES EXTERNOS
// ==========================================
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const JWT_SECRET = process.env.JWT_SECRET || 'aquachile_dev_secret_cambiar_en_produccion';
const ALLOW_TEST_DOMAINS = (process.env.ALLOW_TEST_DOMAINS || 'true').toLowerCase() === 'true';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.warn('⚠️ Faltan SUPABASE_URL o SUPABASE_KEY en el archivo .env');
}

const supabase = createClient(SUPABASE_URL || 'https://placeholder.supabase.co', SUPABASE_KEY || 'placeholder');
const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const ROLES_INTERNOS = ['Administrador', 'Analista', 'Evaluador', 'Jefatura', 'RRHH', 'Psicólogo'];
const ROLES_GESTION = ['Administrador', 'Analista', 'Evaluador', 'RRHH', 'Psicólogo'];
const ROLES_OFERTAS = ['Administrador', 'Analista', 'RRHH'];
const ESTADOS_SOLICITUD = ['Pendiente', 'En proceso', 'Finalizada', 'En Revisión', 'Fase 1', 'Fase 2', 'Aprobado', 'Rechazado'];
const ESTADOS_OFERTA = ['Borrador', 'Publicada', 'Despublicada', 'Cerrada'];
const MODALIDADES_VALIDAS = ['Presencial', 'Híbrida', 'Remota'];

const TIPOS_DOC_VALIDOS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];

const TIPOS_CV_VALIDOS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const uploadCv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (TIPOS_CV_VALIDOS.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Formato de CV no permitido. Solo se aceptan PDF o Word (.doc, .docx).'));
    }
  },
});

const uploadDocumento = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (TIPOS_DOC_VALIDOS.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Formato de documento no permitido. Solo se aceptan PDF, Word o TXT.'));
    }
  },
});

const solicitudLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: 'Demasiadas postulaciones desde esta IP. Intenta nuevamente más tarde.' },
});

// ==========================================
// 2. UTILIDADES AUXILIARES
// ==========================================
function sanitizarSegmento(texto = '') {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'postulante';
}

function limpiarNombreArchivo(originalname = 'archivo.pdf') {
  return String(originalname)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9.-]/g, '_');
}

function validarEmailCorporativo(email = '') {
  const limpio = String(email).trim().toLowerCase();
  if (!limpio.includes('@')) return false;
  if (limpio.endsWith('@aquachile.cl')) return true;
  return ALLOW_TEST_DOMAINS;
}

function normalizarEstadoKanban(estado = 'Pendiente') {
  if (estado === 'Pendiente') return 'Pendiente';
  if (['Finalizada', 'Aprobado', 'Rechazado'].includes(estado)) return 'Finalizada';
  return 'En proceso';
}

function esFormatoEmailValido(email = '') {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

// ==========================================
// 3. MIDDLEWARES DE SEGURIDAD Y ROLES
// ==========================================
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Acceso denegado. Token JWT no proporcionado.' });
  }
  const token = authHeader.slice(7);
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Token JWT inválido o expirado.' });
  }
}

function requireRoles(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.user || !rolesPermitidos.includes(req.user.rol)) {
      return res.status(403).json({
        error: `Permiso denegado. El rol "${req.user?.rol || 'Desconocido'}" no está autorizado para esta acción.`,
      });
    }
    return next();
  };
}

// ==========================================
// 4. INTEGRACIONES EXTERNAS (IA, RESEND, CALENDAR/MEET, DRIVE)
// ==========================================
async function analizarCvConGemini({ file, cargo, familiaCargo }) {
  const basePolitica = {
    modelo: 'gemini-2.5-flash',
    criterios: 'Correspondencia entre formación, experiencia previa, competencias técnicas y el cargo postulado.',
    sesgos_limitaciones:
      'El análisis automatizado puede subestimar trayectorias no tradicionales o formatos de CV complejos. No evalúa habilidades blandas en profundidad.',
    revision_humana_obligatoria: true,
    aviso: 'Herramienta de apoyo orientativo. Prohibido el descarte automático; toda decisión recae en el equipo de selección.',
  };

  if (!ai) {
    return {
      ...basePolitica,
      puntaje: 70,
      resumen: 'Análisis IA en modo contingencia (clave GEMINI_API_KEY no configurada). Requiere revisión directa del CV.',
      fortalezas: ['Postulación recibida y almacenada en carpeta privada'],
      preguntas_sugeridas: [
        `¿Qué experiencia previa considera más relevante para el cargo de ${cargo}?`,
        '¿Cómo gestiona situaciones operativas críticas bajo presión?',
      ],
      experiencia_rubro: false,
      recomendacion: 'Revisar manualmente',
    };
  }

  try {
    const prompt = `
Eres un asistente de apoyo para evaluación psicolaboral en AquaChile (industria acuícola).
Analiza el CV adjunto respecto al cargo "${cargo}" del área "${familiaCargo}".
IMPORTANTE: Tu respuesta es solo orientativa y nunca decide contrataciones ni descartes.
Responde ÚNICAMENTE un JSON válido con esta estructura exacta:
{
  "puntaje": 0-100,
  "resumen": "síntesis objetiva de máximo 3 líneas",
  "fortalezas": ["fortaleza 1", "fortaleza 2", "fortaleza 3"],
  "preguntas_sugeridas": ["pregunta de entrevista 1", "pregunta de entrevista 2"],
  "experiencia_rubro": true o false,
  "recomendacion": "Avanzar a entrevista" o "Revisar en detalle" o "Evaluar afinidad"
}
`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          inlineData: {
            mimeType: file.mimetype,
            data: file.buffer.toString('base64'),
          },
        },
        prompt,
      ],
    });

    const rawText = (response.text || '').replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(rawText);

    return {
      ...basePolitica,
      puntaje: Number(parsed.puntaje) || 65,
      resumen: parsed.resumen || 'Perfil analizado preliminarmente.',
      fortalezas: Array.isArray(parsed.fortalezas) ? parsed.fortalezas : [],
      preguntas_sugeridas: Array.isArray(parsed.preguntas_sugeridas) ? parsed.preguntas_sugeridas : [],
      experiencia_rubro: Boolean(parsed.experiencia_rubro),
      recomendacion: parsed.recomendacion || 'Revisar en detalle',
    };
  } catch (error) {
    console.error('Error en análisis Gemini:', error.message);
    return {
      ...basePolitica,
      puntaje: 60,
      resumen: 'No se pudo procesar automáticamente el contenido del archivo. Revisar CV directamente en carpeta privada.',
      fortalezas: ['Pendiente de revisión por especialista'],
      preguntas_sugeridas: [`Cuéntenos sobre su motivación para postular a ${cargo}.`],
      experiencia_rubro: false,
      recomendacion: 'Revisar manualmente',
    };
  }
}

async function registrarLogCorreo({ solicitudId, evento, destinatario, asunto, estado, resendId = null, detalleError = null }) {
  try {
    await supabase.from('logs_correos').insert([
      {
        solicitud_id: solicitudId || null,
        evento,
        destinatario,
        asunto,
        estado,
        resend_id: resendId,
        detalle_error: detalleError,
      },
    ]);
  } catch (err) {
    console.error('No se pudo registrar log de correo:', err.message);
  }
}

async function enviarCorreoResend({ solicitudId, evento, destinatario, asunto, html }) {
  if (!destinatario || !esFormatoEmailValido(destinatario)) {
    await registrarLogCorreo({
      solicitudId,
      evento,
      destinatario: destinatario || 'sin-destinatario',
      asunto,
      estado: 'omitido',
      detalleError: 'Dirección de correo no válida o ausente.',
    });
    return { ok: false, error: 'Destinatario inválido' };
  }

  if (!resend) {
    await registrarLogCorreo({
      solicitudId,
      evento,
      destinatario,
      asunto,
      estado: 'omitido',
      detalleError: 'RESEND_API_KEY no configurada en el servidor.',
    });
    return { ok: false, error: 'Resend no configurado' };
  }

  try {
    const from = process.env.EMAIL_FROM || 'AquaChile Selección <onboarding@resend.dev>';
    const { data, error } = await resend.emails.send({
      from,
      to: [destinatario],
      subject: asunto,
      html,
    });

    if (error) {
      await registrarLogCorreo({
        solicitudId,
        evento,
        destinatario,
        asunto,
        estado: 'error',
        detalleError: error.message || JSON.stringify(error),
      });
      return { ok: false, error: error.message };
    }

    await registrarLogCorreo({
      solicitudId,
      evento,
      destinatario,
      asunto,
      estado: 'enviado',
      resendId: data?.id || null,
    });
    return { ok: true, id: data?.id };
  } catch (error) {
    await registrarLogCorreo({
      solicitudId,
      evento,
      destinatario,
      asunto,
      estado: 'error',
      detalleError: error.message,
    });
    return { ok: false, error: error.message };
  }
}

function crearPlantillaCorreo({ titulo, saludo, cuerpo, pie = 'Equipo de Atracción de Talento — AquaChile' }) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
      <div style="background-color: #003b73; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">AquaChile · Gestión de Reclutamiento y Selección</h2>
      </div>
      <div style="padding: 24px; line-height: 1.6;">
        <h3 style="margin-top: 0; color: #003b73;">${titulo}</h3>
        <p>${saludo}</p>
        ${cuerpo}
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="font-size: 12px; color: #64748b; margin: 0;">${pie}<br/>Este mensaje no incluye documentos adjuntos por política de privacidad y resguardo de datos.</p>
      </div>
    </div>
  `;
}

async function enviarCvADrive({ file, candidato, email, familiaCargo, cargo, idSolicitud }) {
  const webhookUrl = process.env.GOOGLE_DRIVE_WEBHOOK_URL;
  if (!webhookUrl) {
    console.warn('[Drive] GOOGLE_DRIVE_WEBHOOK_URL no está configurado en .env: no se copia el CV a Drive.');
    return { ok: false, motivo: 'Webhook no configurado' };
  }
  try {
    const contenidoBase64 = file.buffer.toString('base64');
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      // text/plain evita la consulta previa (CORS) y Apps Script igual lo recibe en e.postData.contents
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify({
        // Formato que espera Code.gs (Apps Script)
        cv: { nombre: file.originalname, tipo: file.mimetype, contenidoBase64 },
        solicitante: { nombre: candidato, email: email || '' },
        candidato,
        familiaCargo,
        cargo,
        idSolicitud,
        // Campos del formato anterior, por compatibilidad con versiones antiguas del script
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileBase64: contenidoBase64,
      }),
    });

    // Apps Script responde 200 aunque falle: hay que leer su JSON { ok, error }.
    const texto = await resp.text();
    let data = null;
    try {
      data = JSON.parse(texto);
    } catch {
      data = null;
    }

    if (!resp.ok || !data || data.ok !== true) {
      const motivo =
        data?.error ||
        (resp.ok
          ? 'Respuesta inesperada del script (¿la implementación tiene acceso "Cualquier usuario"?)'
          : `HTTP ${resp.status}`);
      console.error(`[Drive] No se pudo copiar el CV de la solicitud ${idSolicitud}: ${motivo}`);
      return { ok: false, motivo };
    }

    console.log(`[Drive] CV de la solicitud ${idSolicitud} guardado en Drive: ${data.carpetaUrl || ''}`);
    return { ok: true, carpetaUrl: data.carpetaUrl, archivoUrl: data.archivoUrl };
  } catch (err) {
    console.error(`[Drive] Error de conexión con el script de Drive: ${err.message}`);
    return { ok: false, motivo: err.message };
  }
}

function getCalendarClient() {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || 'primary';

  // Opción 1 (recomendada): OAuth2 con la cuenta de Google dueña del calendario.
  // Permite generar el enlace de Google Meet y enviar invitaciones reales.
  const oauthId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const oauthSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const oauthRefresh = process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
  if (oauthId && oauthSecret && oauthRefresh) {
    const oauth = new google.auth.OAuth2(oauthId, oauthSecret);
    oauth.setCredentials({ refresh_token: oauthRefresh });
    return { calendar: google.calendar({ version: 'v3', auth: oauth }), calendarId };
  }

  // Opción 2: cuenta de servicio. Sin Google Workspace y delegación de dominio,
  // Google no permite Meet ni invitados, y se usa el fallback sin Meet.
  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!clientEmail || !privateKey) {
    return { calendar: null, calendarId };
  }

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });

  return { calendar: google.calendar({ version: 'v3', auth }), calendarId };
}

async function crearEventoCalendarConMeet({ summary, description, fechaInicio, fechaFin, participantes = [] }) {
  const { calendar, calendarId } = getCalendarClient();
  if (!calendar) {
    return {
      ok: false,
      error: 'Credenciales de Google Calendar no configuradas en el servidor.',
    };
  }

  const attendees = participantes
    .filter((email) => esFormatoEmailValido(email))
    .map((email) => ({ email }));

  const baseEvent = {
    summary,
    description,
    start: { dateTime: fechaInicio, timeZone: 'America/Santiago' },
    end: { dateTime: fechaFin, timeZone: 'America/Santiago' },
  };

  // Intento 1: Con Google Meet (conferenceData) e invitados reales
  try {
    const res = await calendar.events.insert({
      calendarId,
      conferenceDataVersion: 1,
      sendUpdates: 'all',
      requestBody: {
        ...baseEvent,
        attendees,
        conferenceData: {
          createRequest: {
            requestId: `aquachile-${crypto.randomUUID()}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      },
    });

    const meetUrl =
      res.data.hangoutLink ||
      res.data.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === 'video')?.uri ||
      null;

    return {
      ok: true,
      eventId: res.data.id,
      calendarUrl: res.data.htmlLink,
      meetUrl,
      modo: 'calendar_meet_completo',
    };
  } catch (firstErr) {
    // Intento 2 (Fallback controlado): Las Service Accounts sin Google Workspace Domain-Wide Delegation
    // suelen bloquear "attendees" o "hangoutsMeet". Creamos el evento real en Calendar dejando nota explícita.
    console.warn('Fallback Google Calendar (limitación Service Account):', firstErr.message);
    try {
      const listaParticipantes = participantes.join(', ');
      const resFallback = await calendar.events.insert({
        calendarId,
        requestBody: {
          ...baseEvent,
          description: `${description}\n\nParticipantes convocados: ${listaParticipantes}`,
        },
      });

      return {
        ok: true,
        eventId: resFallback.data.id,
        calendarUrl: resFallback.data.htmlLink,
        meetUrl: resFallback.data.hangoutLink || null,
        modo: 'calendar_sin_dwd',
        aviso:
          'Evento creado en Google Calendar. Para generación automática de Meet e invitaciones directas desde Service Account se requiere Google Workspace con Domain-Wide Delegation; se envió enlace y convocatoria por Resend.',
      };
    } catch (secondErr) {
      return { ok: false, error: secondErr.message };
    }
  }
}

// ==========================================
// 5. DOCUMENTACIÓN SWAGGER / OPENAPI 3.0
// ==========================================
const swaggerSpec = {
  openapi: '3.0.0',
  info: {
    title: 'API Gestión de Reclutamiento y Evaluación Psicolaboral — AquaChile',
    version: '2.0.0',
    description:
      'API REST monolítica del MVP AquaChile (DSY1104 EFT). Incluye portal público de ofertas, postulaciones con carpeta privada de documentos, notificaciones Resend con bitácora, agenda Google Calendar/Meet con reprogramación, flujo Kanban, dashboard de jefatura (solo lectura), análisis orientativo con Gemini y autenticación JWT / simulación Microsoft Entra ID.',
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/api/login': {
      post: { summary: 'Inicio de sesión con correo y contraseña (emite JWT)', tags: ['Autenticación'] },
    },
    '/api/auth/entra-simulado': {
      post: { summary: 'Simulación funcional de acceso corporativo Microsoft Entra ID (@aquachile.cl)', tags: ['Autenticación'] },
    },
    '/api/me': {
      get: { summary: 'Obtiene el perfil y rol del usuario autenticado', security: [{ bearerAuth: [] }], tags: ['Autenticación'] },
    },
    '/api/ofertas/publicas': {
      get: { summary: 'Lista ofertas laborales publicadas con filtros de búsqueda, categoría y modalidad', tags: ['Portal Público'] },
    },
    '/api/ofertas/publicas/{id}': {
      get: { summary: 'Obtiene detalle completo de una oferta laboral publicada', tags: ['Portal Público'] },
    },
    '/api/ofertas': {
      get: { summary: 'Lista todas las ofertas (borrador, publicadas, despublicadas y cerradas)', security: [{ bearerAuth: [] }], tags: ['Ofertas Laborales'] },
      post: { summary: 'Crea una nueva oferta laboral', security: [{ bearerAuth: [] }], tags: ['Ofertas Laborales'] },
    },
    '/api/ofertas/{id}': {
      put: { summary: 'Edita una oferta laboral existente', security: [{ bearerAuth: [] }], tags: ['Ofertas Laborales'] },
      delete: { summary: 'Elimina una oferta laboral', security: [{ bearerAuth: [] }], tags: ['Ofertas Laborales'] },
    },
    '/api/ofertas/{id}/estado': {
      patch: { summary: 'Cambia estado de oferta (Borrador, Publicada, Despublicada, Cerrada)', security: [{ bearerAuth: [] }], tags: ['Ofertas Laborales'] },
    },
    '/api/solicitudes': {
      post: { summary: 'Registra postulación, crea carpeta privada de CV, ejecuta IA Gemini y envía correos Resend', tags: ['Postulaciones y Solicitudes'] },
      get: { summary: 'Lista solicitudes y evaluaciones psicolaborales con filtros', security: [{ bearerAuth: [] }], tags: ['Postulaciones y Solicitudes'] },
    },
    '/api/solicitudes/{id}/cv': {
      get: { summary: 'Genera URL firmada temporal para descargar el CV privado', security: [{ bearerAuth: [] }], tags: ['Carpeta Privada'] },
    },
    '/api/solicitudes/{id}/documentos': {
      get: { summary: 'Lista documentos privados de la carpeta del postulante (CV, informe psicolaboral, transcripción) con URLs firmadas', security: [{ bearerAuth: [] }], tags: ['Carpeta Privada'] },
      post: { summary: 'Sube informe psicolaboral o anotaciones/transcripción a la carpeta privada', security: [{ bearerAuth: [] }], tags: ['Carpeta Privada'] },
    },
    '/api/solicitudes/{id}/evaluacion': {
      patch: { summary: 'Asigna evaluador, actualiza observaciones, resultado general y notifica por correo', security: [{ bearerAuth: [] }], tags: ['Evaluación y Kanban'] },
    },
    '/api/solicitudes/{id}/estado': {
      patch: { summary: 'Actualiza estado en Kanban (Pendiente → En proceso → Finalizada), registra bitácora y notifica', security: [{ bearerAuth: [] }], tags: ['Evaluación y Kanban'] },
    },
    '/api/solicitudes/{id}/entrevista': {
      post: { summary: 'Agenda entrevista en Google Calendar con enlace Meet e invitaciones', security: [{ bearerAuth: [] }], tags: ['Google Calendar y Meet'] },
    },
    '/api/entrevistas': {
      get: { summary: 'Consulta reservas de entrevistas agendadas y reprogramadas', security: [{ bearerAuth: [] }], tags: ['Google Calendar y Meet'] },
    },
    '/api/entrevistas/{entrevistaId}/reprogramar': {
      patch: { summary: 'Reprograma una entrevista existente en Google Calendar manteniendo consistencia en BD', security: [{ bearerAuth: [] }], tags: ['Google Calendar y Meet'] },
    },
    '/api/dashboard/jefatura': {
      get: { summary: 'Indicadores de gestión, carga por evaluador, plazos y casos atrasados (acceso Jefatura solo lectura)', security: [{ bearerAuth: [] }], tags: ['Dashboard Jefatura'] },
    },
    '/api/historial': {
      get: { summary: 'Bitácora de trazabilidad de cambios de estado y responsables', security: [{ bearerAuth: [] }], tags: ['Auditoría y Correos'] },
    },
    '/api/logs-correos': {
      get: { summary: 'Registro verificable de correos enviados y errores de Resend', security: [{ bearerAuth: [] }], tags: ['Auditoría y Correos'] },
    },
    '/api/usuarios': {
      post: { summary: 'Crea un nuevo usuario interno con validación de rol y dominio', security: [{ bearerAuth: [] }], tags: ['Usuarios'] },
    },
    '/api/usuarios/evaluadores': {
      get: { summary: 'Lista evaluadores y analistas disponibles para asignación', security: [{ bearerAuth: [] }], tags: ['Usuarios'] },
    },
  },
};

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// ==========================================
// 6. RUTAS PÚBLICAS Y SALUD DEL SERVICIO
// ==========================================
app.get('/', (req, res) => {
  res.status(200).send('API Backend AquaChile EFT operativa. Documentación en /api-docs');
});

app.get('/api/ofertas/publicas', async (req, res) => {
  try {
    const { categoria, modalidad, q } = req.query;
    const { data, error } = await supabase
      .from('ofertas')
      .select('*')
      .eq('publicada', true)
      .order('fecha_publicacion', { ascending: false });

    if (error) throw error;

    let resultado = (data || []).filter((o) => !o.estado || o.estado === 'Publicada');

    if (categoria && categoria !== 'Todas') {
      resultado = resultado.filter((o) => o.categoria?.toLowerCase() === String(categoria).toLowerCase());
    }
    if (modalidad && modalidad !== 'Todas') {
      resultado = resultado.filter((o) => o.modalidad?.toLowerCase() === String(modalidad).toLowerCase());
    }
    if (q) {
      const term = String(q).toLowerCase().trim();
      resultado = resultado.filter((o) =>
        `${o.cargo} ${o.categoria} ${o.ubicacion} ${o.descripcion}`.toLowerCase().includes(term)
      );
    }

    return res.status(200).json(resultado);
  } catch (error) {
    console.error('Error al listar ofertas públicas:', error);
    return res.status(500).json({ error: 'No se pudieron cargar las ofertas laborales.' });
  }
});

app.get('/api/ofertas/publicas/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('ofertas')
      .select('*')
      .eq('id', req.params.id)
      .eq('publicada', true)
      .maybeSingle();

    if (error) throw error;
    if (!data || (data.estado && data.estado !== 'Publicada')) {
      return res.status(404).json({ error: 'Oferta laboral no encontrada o cerrada.' });
    }
    return res.status(200).json(data);
  } catch (error) {
    console.error('Error al obtener detalle de oferta:', error);
    return res.status(500).json({ error: 'Error al consultar la oferta laboral.' });
  }
});

// ==========================================
// 7. POSTULACIÓN PÚBLICA + CARPETA PRIVADA + IA + RESEND
// ==========================================
app.post('/api/solicitudes', solicitudLimiter, uploadCv.single('cv'), async (req, res) => {
  try {
    const { ofertaId, nombreCandidato, emailCandidato, familiaCargo, nombreCargo } = req.body;
    const file = req.file;

    if (!nombreCandidato || String(nombreCandidato).trim().length < 3) {
      return res.status(400).json({ error: 'El nombre completo del postulante es obligatorio.' });
    }
    if (!emailCandidato || !esFormatoEmailValido(emailCandidato)) {
      return res.status(400).json({ error: 'Debes ingresar un correo electrónico válido.' });
    }
    if (!file) {
      return res.status(400).json({ error: 'Debes adjuntar tu currículum en formato PDF o Word (máx. 5 MB).' });
    }

    let cargoFinal = String(nombreCargo || '').trim();
    let familiaFinal = String(familiaCargo || '').trim();
    let ofertaVinculadaId = null;

    if (ofertaId) {
      const { data: oferta, error: ofertaErr } = await supabase
        .from('ofertas')
        .select('*')
        .eq('id', ofertaId)
        .eq('publicada', true)
        .maybeSingle();

      if (ofertaErr) throw ofertaErr;
      if (!oferta || (oferta.estado && oferta.estado !== 'Publicada')) {
        return res.status(404).json({ error: 'La oferta seleccionada ya no se encuentra disponible.' });
      }
      if (Number(oferta.cupos) <= 0) {
        return res.status(400).json({ error: 'Esta oferta ya no cuenta con vacantes disponibles.' });
      }
      cargoFinal = oferta.cargo;
      familiaFinal = oferta.categoria;
      ofertaVinculadaId = oferta.id;
    }

    if (!cargoFinal || !familiaFinal) {
      return res.status(400).json({ error: 'Debes indicar la oferta o el cargo y área al que postulas.' });
    }

    const candidatoLimpio = String(nombreCandidato).trim();
    const emailLimpio = String(emailCandidato).trim().toLowerCase();

    // Crear carpeta privada única: nombre-postulante_codigoUnico
    const codigoUnico = crypto.randomUUID().slice(0, 8);
    const carpetaCodigo = `${sanitizarSegmento(candidatoLimpio)}_${codigoUnico}`;
    const cvFileName = `CV_${limpiarNombreArchivo(file.originalname)}`;
    const cvPath = `${carpetaCodigo}/${cvFileName}`;

    const { error: storageError } = await supabase.storage
      .from('cvs')
      .upload(cvPath, file.buffer, { contentType: file.mimetype, upsert: false });

    if (storageError) throw storageError;

    // Análisis orientativo con IA Gemini (con revisión humana obligatoria)
    const analisisIA = await analizarCvConGemini({
      file,
      cargo: cargoFinal,
      familiaCargo: familiaFinal,
    });

    const { data: nuevaSolicitud, error: insertError } = await supabase
      .from('solicitudes')
      .insert([
        {
          oferta_id: ofertaVinculadaId,
          nombre_candidato: candidatoLimpio,
          email_candidato: emailLimpio,
          familia_cargo: familiaFinal,
          nombre_cargo: cargoFinal,
          carpeta_codigo: carpetaCodigo,
          cv_path: cvPath,
          cv_url: cvPath, // Solo se guarda la ruta interna, no URL pública expuesta
          analisis_ia: analisisIA,
          estado: 'Pendiente',
          resultado_general: 'Pendiente de evaluación',
        },
      ])
      .select('id, carpeta_codigo')
      .single();

    if (insertError) throw insertError;

    // Notificaciones verificables vía Resend (postulante + analista) + respaldo opcional Drive
    const emailAnalista = process.env.ANALYST_TEST_EMAIL || '';

    const [correoPostulante, correoAnalista, respaldoDrive] = await Promise.all([
      enviarCorreoResend({
        solicitudId: nuevaSolicitud.id,
        evento: 'confirmacion_postulante',
        destinatario: emailLimpio,
        asunto: `Confirmación de postulación — ${cargoFinal} | AquaChile`,
        html: crearPlantillaCorreo({
          titulo: 'Hemos recibido tu postulación',
          saludo: `Hola <strong>${candidatoLimpio}</strong>,`,
          cuerpo: `
            <p>Tu postulación para el cargo <strong>${cargoFinal}</strong> (${familiaFinal}) ha sido registrada correctamente.</p>
            <p><strong>Código de seguimiento:</strong> ${nuevaSolicitud.id}<br/>
            <strong>Identificador de carpeta documental:</strong> ${carpetaCodigo}</p>
            <p>Nuestro equipo de selección revisará tus antecedentes y te notificará los próximos pasos por este mismo medio.</p>
          `,
        }),
      }),
      emailAnalista
        ? enviarCorreoResend({
            solicitudId: nuevaSolicitud.id,
            evento: 'aviso_analista',
            destinatario: emailAnalista,
            asunto: `Nueva postulación recibida: ${cargoFinal} (${candidatoLimpio})`,
            html: crearPlantillaCorreo({
              titulo: 'Nueva postulación registrada en el portal',
              saludo: 'Estimado/a Analista de Selección,',
              cuerpo: `
                <p>Se ha recibido una nueva postulación en el sistema:</p>
                <ul>
                  <li><strong>Postulante:</strong> ${candidatoLimpio} (${emailLimpio})</li>
                  <li><strong>Cargo:</strong> ${cargoFinal} — ${familiaFinal}</li>
                  <li><strong>Carpeta privada:</strong> ${carpetaCodigo}</li>
                  <li><strong>Referencia IA orientativa:</strong> ${analisisIA.puntaje}/100 (sujeta a revisión humana)</li>
                </ul>
                <p>Ingresa al panel interno para revisar el CV privado y asignar un evaluador.</p>
              `,
            }),
          })
        : Promise.resolve({ ok: false }),
      enviarCvADrive({
        file,
        candidato: candidatoLimpio,
        email: emailLimpio,
        familiaCargo: familiaFinal,
        cargo: cargoFinal,
        idSolicitud: nuevaSolicitud.id,
      }),
    ]);

    return res.status(200).json({
      success: true,
      codigo: nuevaSolicitud.id,
      carpeta: carpetaCodigo,
      notificaciones: {
        postulante: correoPostulante.ok,
        analista: correoAnalista.ok,
        drive: respaldoDrive.ok,
      },
      message: 'Postulación registrada con éxito en carpeta privada.',
    });
  } catch (error) {
    console.error('Error al registrar postulación:', error);
    return res.status(500).json({ error: error.message || 'No se pudo procesar la postulación.' });
  }
});

// ==========================================
// 8. AUTENTICACIÓN JWT Y SIMULACIÓN MICROSOFT ENTRA ID
// ==========================================
app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
    }

    const emailLimpio = String(email).trim().toLowerCase();
    if (!validarEmailCorporativo(emailLimpio)) {
      return res.status(403).json({
        error: 'Acceso restringido a correos corporativos @aquachile.cl.',
      });
    }

    const { data: usuario, error } = await supabase
      .from('usuarios')
      .select('*')
      .eq('email', emailLimpio)
      .maybeSingle();

    if (error) throw error;
    if (!usuario) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    if (!ROLES_INTERNOS.includes(usuario.rol)) {
      return res.status(403).json({ error: 'Tu perfil no tiene acceso al panel interno.' });
    }

    const passwordValida = usuario.password?.startsWith('$2')
      ? await bcrypt.compare(password, usuario.password)
      : password === usuario.password;

    if (!passwordValida) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    const payload = {
      id: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      rol: usuario.rol,
      authProvider: 'local-jwt',
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
    return res.status(200).json({ token, usuario: payload });
  } catch (error) {
    console.error('Error en login:', error);
    return res.status(500).json({ error: 'Error interno al iniciar sesión.' });
  }
});

// Simulación funcional del flujo de acceso corporativo Microsoft Entra ID (Req. 14 EFT)
app.post('/api/auth/entra-simulado', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !esFormatoEmailValido(email)) {
      return res.status(400).json({ error: 'Ingresa un correo corporativo válido para Microsoft Entra ID.' });
    }

    const emailLimpio = String(email).trim().toLowerCase();
    if (!validarEmailCorporativo(emailLimpio)) {
      return res.status(403).json({
        error: 'Microsoft Entra ID requiere una cuenta del dominio corporativo @aquachile.cl.',
      });
    }

    const { data: usuario, error } = await supabase
      .from('usuarios')
      .select('id, nombre, email, rol')
      .eq('email', emailLimpio)
      .maybeSingle();

    if (error) throw error;
    if (!usuario || !ROLES_INTERNOS.includes(usuario.rol)) {
      return res.status(401).json({
        error: 'La cuenta no figura en el directorio autorizado de prueba de AquaChile.',
      });
    }

    const payload = {
      id: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      rol: usuario.rol,
      authProvider: 'microsoft-entra-id-simulado',
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
    return res.status(200).json({
      token,
      usuario: payload,
      nota_seguridad: 'Autenticación simulada de Microsoft Entra ID (OIDC/OAuth2) para entorno académico EFT.',
    });
  } catch (error) {
    console.error('Error en simulación Entra ID:', error);
    return res.status(500).json({ error: 'No se pudo completar el acceso corporativo simulado.' });
  }
});

app.get('/api/me', requireAuth, requireRoles(...ROLES_INTERNOS), (req, res) => {
  return res.status(200).json({ usuario: req.user });
});

// ==========================================
// 9. GESTIÓN INTERNA DE OFERTAS LABORALES
// ==========================================
app.get('/api/ofertas', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('ofertas')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Error al listar ofertas internas:', error);
    return res.status(500).json({ error: 'No se pudieron obtener las ofertas.' });
  }
});

function validarPayloadOferta(body) {
  const { cargo, categoria, ubicacion, modalidad, cupos, descripcion, funciones, requisitos, beneficios, sueldo, estado } = body;
  if (!cargo || !categoria || !ubicacion || !descripcion || !funciones || !requisitos || !beneficios || !sueldo) {
    return 'Completa todos los campos obligatorios de la oferta laboral.';
  }
  if (!MODALIDADES_VALIDAS.includes(modalidad)) {
    return `Modalidad inválida. Valores permitidos: ${MODALIDADES_VALIDAS.join(', ')}.`;
  }
  if (cupos !== undefined && (Number.isNaN(Number(cupos)) || Number(cupos) < 0)) {
    return 'La cantidad de cupos debe ser un número mayor o igual a 0.';
  }
  if (estado && !ESTADOS_OFERTA.includes(estado)) {
    return `Estado de oferta inválido. Valores permitidos: ${ESTADOS_OFERTA.join(', ')}.`;
  }
  return null;
}

app.post('/api/ofertas', requireAuth, requireRoles(...ROLES_OFERTAS), async (req, res) => {
  try {
    const errorValidacion = validarPayloadOferta(req.body);
    if (errorValidacion) return res.status(400).json({ error: errorValidacion });

    const estadoFinal = req.body.estado || (req.body.publicada === false ? 'Borrador' : 'Publicada');
    const esPublicada = estadoFinal === 'Publicada';

    const { data, error } = await supabase
      .from('ofertas')
      .insert([
        {
          cargo: req.body.cargo.trim(),
          categoria: req.body.categoria.trim(),
          ubicacion: req.body.ubicacion.trim(),
          modalidad: req.body.modalidad,
          fecha_publicacion: req.body.fecha_publicacion || new Date().toISOString().slice(0, 10),
          fecha_cierre: req.body.fecha_cierre || null,
          cupos: Number(req.body.cupos ?? 1),
          descripcion: req.body.descripcion.trim(),
          funciones: req.body.funciones.trim(),
          requisitos: req.body.requisitos.trim(),
          beneficios: req.body.beneficios.trim(),
          sueldo: req.body.sueldo.trim(),
          estado: estadoFinal,
          publicada: esPublicada,
        },
      ])
      .select('*')
      .single();

    if (error) throw error;
    return res.status(201).json({ success: true, oferta: data });
  } catch (error) {
    console.error('Error al crear oferta:', error);
    return res.status(500).json({ error: 'No se pudo crear la oferta laboral.' });
  }
});

app.put('/api/ofertas/:id', requireAuth, requireRoles(...ROLES_OFERTAS), async (req, res) => {
  try {
    const errorValidacion = validarPayloadOferta(req.body);
    if (errorValidacion) return res.status(400).json({ error: errorValidacion });

    const cuposNum = Number(req.body.cupos ?? 1);
    let estadoFinal = req.body.estado || (req.body.publicada ? 'Publicada' : 'Despublicada');
    let motivoCierre = req.body.motivo_cierre || null;

    if (cuposNum === 0 && estadoFinal !== 'Cerrada') {
      estadoFinal = 'Cerrada';
      motivoCierre = motivoCierre || 'Cierre automático por falta de cupos';
    }

    const { data, error } = await supabase
      .from('ofertas')
      .update({
        cargo: req.body.cargo.trim(),
        categoria: req.body.categoria.trim(),
        ubicacion: req.body.ubicacion.trim(),
        modalidad: req.body.modalidad,
        fecha_cierre: req.body.fecha_cierre || null,
        cupos: cuposNum,
        descripcion: req.body.descripcion.trim(),
        funciones: req.body.funciones.trim(),
        requisitos: req.body.requisitos.trim(),
        beneficios: req.body.beneficios.trim(),
        sueldo: req.body.sueldo.trim(),
        estado: estadoFinal,
        motivo_cierre: motivoCierre,
        publicada: estadoFinal === 'Publicada',
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw error;
    return res.status(200).json({ success: true, oferta: data });
  } catch (error) {
    console.error('Error al editar oferta:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la oferta laboral.' });
  }
});

app.patch('/api/ofertas/:id/estado', requireAuth, requireRoles(...ROLES_OFERTAS), async (req, res) => {
  try {
    const { estado, motivo_cierre } = req.body;
    if (!ESTADOS_OFERTA.includes(estado)) {
      return res.status(400).json({ error: `Estado inválido. Usa: ${ESTADOS_OFERTA.join(', ')}.` });
    }

    const { data, error } = await supabase
      .from('ofertas')
      .update({
        estado,
        publicada: estado === 'Publicada',
        motivo_cierre: estado === 'Cerrada' ? motivo_cierre || 'Decisión administrativa' : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw error;
    return res.status(200).json({ success: true, oferta: data });
  } catch (error) {
    console.error('Error al cambiar estado de oferta:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el estado de la oferta.' });
  }
});

// Compatibilidad con endpoint anterior /publicar
app.patch('/api/ofertas/:id/publicar', requireAuth, requireRoles(...ROLES_OFERTAS), async (req, res) => {
  try {
    if (typeof req.body.publicada !== 'boolean') {
      return res.status(400).json({ error: 'El campo "publicada" debe ser booleano.' });
    }
    const estado = req.body.publicada ? 'Publicada' : 'Despublicada';
    const { data, error } = await supabase
      .from('ofertas')
      .update({ publicada: req.body.publicada, estado, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error) throw error;
    return res.status(200).json({ success: true, oferta: data });
  } catch (error) {
    return res.status(500).json({ error: 'No se pudo actualizar la publicación de la oferta.' });
  }
});

app.delete('/api/ofertas/:id', requireAuth, requireRoles(...ROLES_OFERTAS), async (req, res) => {
  try {
    const { error } = await supabase.from('ofertas').delete().eq('id', req.params.id);
    if (error) throw error;
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: 'No se pudo eliminar la oferta laboral.' });
  }
});

// ==========================================
// 10. SOLICITUDES, CARPETA PRIVADA DE DOCUMENTOS, EVALUACIÓN Y KANBAN
// ==========================================
app.get('/api/solicitudes', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { estado, responsable_id, oferta_id } = req.query;
    let query = supabase
      .from('solicitudes')
      .select(`
        *,
        responsable:usuarios!solicitudes_responsable_id_fkey(id, nombre, email, rol),
        analista:usuarios!solicitudes_analista_id_fkey(id, nombre, email, rol),
        entrevistas(*)
      `)
      .order('created_at', { ascending: false });

    if (estado && estado !== 'Todos') query = query.eq('estado', estado);
    if (responsable_id && responsable_id !== 'Todos') query = query.eq('responsable_id', responsable_id);
    if (oferta_id && oferta_id !== 'Todas') query = query.eq('oferta_id', oferta_id);

    const { data, error } = await query;
    if (error) {
      // Fallback si las foreign keys aún no tienen el nombre explícito en Supabase
      const fallback = await supabase.from('solicitudes').select('*').order('created_at', { ascending: false });
      if (fallback.error) throw fallback.error;
      return res.status(200).json(fallback.data || []);
    }

    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Error al obtener solicitudes:', error);
    return res.status(500).json({ error: 'No se pudieron cargar las solicitudes.' });
  }
});

// Descarga segura del CV privado (URL firmada 15 min)
app.get('/api/solicitudes/:id/cv', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { data: sol, error } = await supabase
      .from('solicitudes')
      .select('cv_path, cv_url')
      .eq('id', req.params.id)
      .maybeSingle();

    if (error) throw error;
    const ruta = sol?.cv_path || sol?.cv_url;
    if (!ruta) {
      return res.status(404).json({ error: 'No existe un CV registrado para esta postulación.' });
    }

    const rutaRelativa = ruta.includes('/cvs/') ? ruta.split('/cvs/')[1] : ruta;
    const { data: signed, error: signErr } = await supabase.storage
      .from('cvs')
      .createSignedUrl(rutaRelativa, 900);

    if (signErr) throw signErr;
    return res.status(200).json({ url: signed.signedUrl, expiraEnSegundos: 900 });
  } catch (error) {
    console.error('Error al generar URL firmada de CV:', error);
    return res.status(500).json({ error: 'No se pudo obtener acceso seguro al CV.' });
  }
});

// Consultar todos los documentos de la carpeta privada del postulante (CV, Informe, Transcripción)
app.get('/api/solicitudes/:id/documentos', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { data: sol, error } = await supabase
      .from('solicitudes')
      .select('id, carpeta_codigo, cv_path, informe_path, transcripcion_path, autorizacion_transcripcion')
      .eq('id', req.params.id)
      .maybeSingle();

    if (error) throw error;
    if (!sol) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const firmar = async (path) => {
      if (!path) return null;
      const cleanPath = path.includes('/cvs/') ? path.split('/cvs/')[1] : path;
      const { data } = await supabase.storage.from('cvs').createSignedUrl(cleanPath, 900);
      return data?.signedUrl || null;
    };

    const [cvUrl, informeUrl, transcripcionUrl] = await Promise.all([
      firmar(sol.cv_path),
      firmar(sol.informe_path),
      firmar(sol.transcripcion_path),
    ]);

    return res.status(200).json({
      carpeta: sol.carpeta_codigo,
      autorizacion_transcripcion: Boolean(sol.autorizacion_transcripcion),
      documentos: {
        cv: sol.cv_path ? { path: sol.cv_path, url: cvUrl } : null,
        informe_psicolaboral: sol.informe_path ? { path: sol.informe_path, url: informeUrl } : null,
        transcripcion_entrevista: sol.transcripcion_path ? { path: sol.transcripcion_path, url: transcripcionUrl } : null,
      },
    });
  } catch (error) {
    console.error('Error al consultar documentos de carpeta:', error);
    return res.status(500).json({ error: 'No se pudieron recuperar los documentos de la carpeta privada.' });
  }
});

// Subir Informe Psicolaboral o Transcripción/Anotaciones a la carpeta privada del postulante
app.post(
  '/api/solicitudes/:id/documentos',
  requireAuth,
  requireRoles(...ROLES_GESTION),
  uploadDocumento.single('archivo'),
  async (req, res) => {
    try {
      const { tipo, autorizacion_transcripcion } = req.body; // 'informe' | 'transcripcion'
      const file = req.file;

      if (!['informe', 'transcripcion'].includes(tipo)) {
        return res.status(400).json({ error: 'Tipo de documento inválido. Debe ser "informe" o "transcripcion".' });
      }
      if (!file) {
        return res.status(400).json({ error: 'Debes adjuntar un archivo válido (PDF, Word o TXT, máx. 5 MB).' });
      }
      if (tipo === 'transcripcion' && String(autorizacion_transcripcion) !== 'true') {
        return res.status(400).json({
          error: 'Para almacenar anotaciones o transcripción de entrevista se requiere confirmación de autorización explícita.',
        });
      }

      const { data: sol, error: solErr } = await supabase
        .from('solicitudes')
        .select('id, nombre_candidato, carpeta_codigo')
        .eq('id', req.params.id)
        .maybeSingle();

      if (solErr) throw solErr;
      if (!sol) return res.status(404).json({ error: 'Solicitud no encontrada.' });

      const carpeta = sol.carpeta_codigo || `${sanitizarSegmento(sol.nombre_candidato)}_${String(sol.id).slice(0, 8)}`;
      const prefijo = tipo === 'informe' ? 'INFORME_PSICOLABORAL' : 'TRANSCRIPCION_ENTREVISTA';
      const filePath = `${carpeta}/${prefijo}_${Date.now()}_${limpiarNombreArchivo(file.originalname)}`;

      const { error: uploadErr } = await supabase.storage
        .from('cvs')
        .upload(filePath, file.buffer, { contentType: file.mimetype, upsert: true });

      if (uploadErr) throw uploadErr;

      const updateFields =
        tipo === 'informe'
          ? { carpeta_codigo: carpeta, informe_path: filePath, updated_at: new Date().toISOString() }
          : {
              carpeta_codigo: carpeta,
              transcripcion_path: filePath,
              autorizacion_transcripcion: true,
              updated_at: new Date().toISOString(),
            };

      const { data: actualizada, error: updErr } = await supabase
        .from('solicitudes')
        .update(updateFields)
        .eq('id', req.params.id)
        .select('*')
        .single();

      if (updErr) throw updErr;

      return res.status(200).json({
        success: true,
        carpeta,
        tipo,
        path: filePath,
        solicitud: actualizada,
      });
    } catch (error) {
      console.error('Error al subir documento a carpeta privada:', error);
      return res.status(500).json({ error: 'No se pudo almacenar el documento en la carpeta privada.' });
    }
  }
);

// Asignar evaluador, registrar observaciones y resultado (Jefatura bloqueada con 403)
app.patch('/api/solicitudes/:id/evaluacion', requireAuth, requireRoles(...ROLES_GESTION), async (req, res) => {
  try {
    const { responsable_id, observaciones, resultado_general, fecha_limite } = req.body;

    const { data: actual, error: getErr } = await supabase
      .from('solicitudes')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (getErr) throw getErr;
    if (!actual) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const payloadUpdate = {
      responsable_id: responsable_id !== undefined ? responsable_id || null : actual.responsable_id,
      observaciones: observaciones !== undefined ? String(observaciones).trim() : actual.observaciones,
      resultado_general: resultado_general !== undefined ? String(resultado_general).trim() : actual.resultado_general,
      fecha_limite: fecha_limite || actual.fecha_limite,
      analista_id: actual.analista_id || req.user.id,
      updated_at: new Date().toISOString(),
    };

    const { data: actualizada, error: updErr } = await supabase
      .from('solicitudes')
      .update(payloadUpdate)
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (updErr) throw updErr;

    // Notificar asignación al evaluador si cambió de responsable
    if (responsable_id && String(responsable_id) !== String(actual.responsable_id)) {
      const { data: evaluador } = await supabase
        .from('usuarios')
        .select('nombre, email')
        .eq('id', responsable_id)
        .maybeSingle();

      if (evaluador?.email) {
        const destinatarioEval = process.env.ANALYST_TEST_EMAIL || evaluador.email;
        await enviarCorreoResend({
          solicitudId: actual.id,
          evento: 'asignacion_evaluador',
          destinatario: destinatarioEval,
          asunto: `Evaluación psicolaboral asignada: ${actual.nombre_candidato} (${actual.nombre_cargo})`,
          html: crearPlantillaCorreo({
            titulo: 'Nueva evaluación psicolaboral asignada',
            saludo: `Hola <strong>${evaluador.nombre}</strong>,`,
            cuerpo: `
              <p>Se te ha asignado la evaluación psicolaboral de <strong>${actual.nombre_candidato}</strong> para el cargo <strong>${actual.nombre_cargo}</strong>.</p>
              <p>Ingresa al panel interno de AquaChile para revisar la carpeta privada y agendar la entrevista correspondiente.</p>
            `,
          }),
        });
      }
    }

    return res.status(200).json({ success: true, solicitud: actualizada });
  } catch (error) {
    console.error('Error al actualizar evaluación:', error);
    return res.status(500).json({ error: 'No se pudo guardar la evaluación.' });
  }
});

// Cambio de estado Kanban (Pendiente → En proceso → Finalizada) con bitácora y notificación Resend
app.patch('/api/solicitudes/:id/estado', requireAuth, requireRoles(...ROLES_GESTION), async (req, res) => {
  try {
    const { estado, comentario = '', resultado_final = '' } = req.body;
    if (!ESTADOS_SOLICITUD.includes(estado)) {
      return res.status(400).json({ error: `Estado no válido. Permitidos: ${ESTADOS_SOLICITUD.join(', ')}.` });
    }

    const { data: actual, error: getErr } = await supabase
      .from('solicitudes')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (getErr) throw getErr;
    if (!actual) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const { data: actualizada, error: updErr } = await supabase
      .from('solicitudes')
      .update({
        estado,
        resultado_general: resultado_final || actual.resultado_general,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (updErr) throw updErr;

    await supabase.from('historial_cambios').insert([
      {
        solicitud_id: actual.id,
        usuario_id: req.user.id,
        estado_anterior: actual.estado,
        estado_nuevo: estado,
        comentario: comentario || `Actualizado por ${req.user.nombre}`,
      },
    ]);

    // Enviar notificación respetuosa de avance, cierre o rechazo al postulante
    if (actual.email_candidato) {
      const esCierre = ['Finalizada', 'Aprobado', 'Rechazado'].includes(estado);
      const asunto = esCierre
        ? `Cierre de proceso de selección — ${actual.nombre_cargo} | AquaChile`
        : `Actualización de tu postulación — ${actual.nombre_cargo} | AquaChile`;

      const mensajeCuerpo =
        estado === 'Rechazado'
          ? `<p>Agradecemos sinceramente tu interés y el tiempo dedicado al proceso de selección para el cargo <strong>${actual.nombre_cargo}</strong>.</p>
             <p>En esta oportunidad hemos decidido continuar con otros perfiles que se ajustan de forma más específica a los requerimientos actuales del cargo. Mantendremos tus antecedentes con el mayor respeto para futuras oportunidades.</p>`
          : esCierre
          ? `<p>Te informamos que tu proceso de evaluación para el cargo <strong>${actual.nombre_cargo}</strong> ha llegado a la etapa <strong>${estado}</strong>.</p>
             <p>${comentario || 'Nuestro equipo de Personas y Cultura se pondrá en contacto contigo para indicar los pasos finales.'}</p>`
          : `<p>Te informamos que tu postulación al cargo <strong>${actual.nombre_cargo}</strong> avanzó al estado <strong>${estado}</strong>.</p>
             <p>${comentario || 'Pronto recibirás novedades sobre las siguientes etapas del proceso.'}</p>`;

      await enviarCorreoResend({
        solicitudId: actual.id,
        evento: esCierre ? 'cierre_proceso' : 'cambio_estado',
        destinatario: actual.email_candidato,
        asunto,
        html: crearPlantillaCorreo({
          titulo: esCierre ? 'Actualización final de tu proceso' : 'Avance en tu proceso de selección',
          saludo: `Estimado/a <strong>${actual.nombre_candidato}</strong>,`,
          cuerpo: mensajeCuerpo,
        }),
      });
    }

    return res.status(200).json({ success: true, solicitud: actualizada });
  } catch (error) {
    console.error('Error al cambiar estado:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el estado de la solicitud.' });
  }
});

// ==========================================
// 11. AGENDA DE ENTREVISTAS (GOOGLE CALENDAR + MEET + REPROGRAMACIÓN)
// ==========================================
app.get('/api/entrevistas', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { solicitud_id } = req.query;
    let query = supabase.from('entrevistas').select('*').order('fecha_inicio', { ascending: true });
    if (solicitud_id) query = query.eq('solicitud_id', solicitud_id);

    const { data, error } = await query;
    if (error) throw error;
    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Error al consultar entrevistas:', error);
    return res.status(500).json({ error: 'No se pudieron obtener las entrevistas agendadas.' });
  }
});

app.post('/api/solicitudes/:id/entrevista', requireAuth, requireRoles(...ROLES_GESTION), async (req, res) => {
  try {
    const { fechaInicio, fechaFin, notas = '', emailEvaluador } = req.body;
    if (!fechaInicio || !fechaFin) {
      return res.status(400).json({ error: 'Debes indicar fecha/hora de inicio y término de la entrevista.' });
    }
    if (new Date(fechaFin) <= new Date(fechaInicio)) {
      return res.status(400).json({ error: 'La hora de término debe ser posterior a la hora de inicio.' });
    }

    const { data: sol, error: solErr } = await supabase
      .from('solicitudes')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (solErr) throw solErr;
    if (!sol) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const participantes = [sol.email_candidato, emailEvaluador || req.user.email].filter(Boolean);

    const evento = await crearEventoCalendarConMeet({
      summary: `Entrevista Psicolaboral AquaChile — ${sol.nombre_candidato} (${sol.nombre_cargo})`,
      description: `Evaluación psicolaboral para el cargo ${sol.nombre_cargo}.\nPostulante: ${sol.nombre_candidato}\nNotas: ${notas}`,
      fechaInicio,
      fechaFin,
      participantes,
    });

    if (!evento.ok) {
      return res.status(502).json({ error: `Error al agendar en Google Calendar: ${evento.error}` });
    }

    const { data: reserva, error: resErr } = await supabase
      .from('entrevistas')
      .insert([
        {
          solicitud_id: sol.id,
          google_event_id: evento.eventId,
          fecha_inicio: fechaInicio,
          fecha_fin: fechaFin,
          meet_url: evento.meetUrl,
          calendar_url: evento.calendarUrl,
          estado: 'Agendada',
          participantes,
          notas,
          creado_por: req.user.id,
        },
      ])
      .select('*')
      .single();

    if (resErr) throw resErr;

    await supabase
      .from('solicitudes')
      .update({
        entrevista_link: evento.meetUrl || evento.calendarUrl,
        entrevista_fecha: fechaInicio,
        estado: sol.estado === 'Pendiente' ? 'En proceso' : sol.estado,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sol.id);

    // Notificar convocatoria de entrevista al postulante vía Resend
    if (sol.email_candidato) {
      await enviarCorreoResend({
        solicitudId: sol.id,
        evento: 'entrevista_agendada',
        destinatario: sol.email_candidato,
        asunto: `Entrevista Psicolaboral Agendada — ${sol.nombre_cargo} | AquaChile`,
        html: crearPlantillaCorreo({
          titulo: 'Tu entrevista psicolaboral ha sido agendada',
          saludo: `Hola <strong>${sol.nombre_candidato}</strong>,`,
          cuerpo: `
            <p>Te invitamos a tu entrevista psicolaboral para el cargo <strong>${sol.nombre_cargo}</strong>.</p>
            <ul>
              <li><strong>Inicio:</strong> ${new Date(fechaInicio).toLocaleString('es-CL')}</li>
              <li><strong>Término:</strong> ${new Date(fechaFin).toLocaleString('es-CL')}</li>
              ${evento.meetUrl ? `<li><strong>Enlace Google Meet:</strong> <a href="${evento.meetUrl}">${evento.meetUrl}</a></li>` : ''}
              ${evento.calendarUrl ? `<li><strong>Ver en Google Calendar:</strong> <a href="${evento.calendarUrl}">Abrir evento</a></li>` : ''}
            </ul>
            ${notas ? `<p><strong>Indicaciones:</strong> ${notas}</p>` : ''}
          `,
        }),
      });
    }

    return res.status(200).json({
      success: true,
      entrevista: reserva,
      eventLink: evento.calendarUrl,
      meetUrl: evento.meetUrl,
      aviso: evento.aviso || null,
    });
  } catch (error) {
    console.error('Error al agendar entrevista:', error);
    return res.status(500).json({ error: 'No se pudo agendar la entrevista.' });
  }
});

app.patch('/api/entrevistas/:entrevistaId/reprogramar', requireAuth, requireRoles(...ROLES_GESTION), async (req, res) => {
  try {
    const { fechaInicio, fechaFin, notas } = req.body;
    if (!fechaInicio || !fechaFin) {
      return res.status(400).json({ error: 'Debes indicar la nueva fecha/hora de inicio y término.' });
    }
    if (new Date(fechaFin) <= new Date(fechaInicio)) {
      return res.status(400).json({ error: 'La hora de término debe ser posterior a la hora de inicio.' });
    }

    const { data: reservaActual, error: getErr } = await supabase
      .from('entrevistas')
      .select('*')
      .eq('id', req.params.entrevistaId)
      .maybeSingle();

    if (getErr) throw getErr;
    if (!reservaActual) return res.status(404).json({ error: 'Reserva de entrevista no encontrada.' });

    const { calendar, calendarId } = getCalendarClient();
    let calendarUrl = reservaActual.calendar_url;
    let meetUrl = reservaActual.meet_url;

    if (calendar && reservaActual.google_event_id) {
      try {
        const updated = await calendar.events.patch({
          calendarId,
          eventId: reservaActual.google_event_id,
          requestBody: {
            start: { dateTime: fechaInicio, timeZone: 'America/Santiago' },
            end: { dateTime: fechaFin, timeZone: 'America/Santiago' },
            ...(notas ? { description: `Entrevista reprogramada.\nNotas: ${notas}` } : {}),
          },
        });
        calendarUrl = updated.data.htmlLink || calendarUrl;
        meetUrl = updated.data.hangoutLink || meetUrl;
      } catch (calErr) {
        return res.status(502).json({ error: `No se pudo actualizar el evento en Google Calendar: ${calErr.message}` });
      }
    }

    const { data: reservaActualizada, error: updErr } = await supabase
      .from('entrevistas')
      .update({
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        notas: notas !== undefined ? notas : reservaActual.notas,
        calendar_url: calendarUrl,
        meet_url: meetUrl,
        estado: 'Reprogramada',
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.entrevistaId)
      .select('*')
      .single();

    if (updErr) throw updErr;

    await supabase
      .from('solicitudes')
      .update({
        entrevista_fecha: fechaInicio,
        entrevista_link: meetUrl || calendarUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', reservaActual.solicitud_id);

    // Notificar reprogramación al postulante
    const { data: sol } = await supabase
      .from('solicitudes')
      .select('nombre_candidato, email_candidato, nombre_cargo')
      .eq('id', reservaActual.solicitud_id)
      .maybeSingle();

    if (sol?.email_candidato) {
      await enviarCorreoResend({
        solicitudId: reservaActual.solicitud_id,
        evento: 'entrevista_reprogramada',
        destinatario: sol.email_candidato,
        asunto: `Reprogramación de entrevista — ${sol.nombre_cargo} | AquaChile`,
        html: crearPlantillaCorreo({
          titulo: 'Tu entrevista psicolaboral fue reprogramada',
          saludo: `Hola <strong>${sol.nombre_candidato}</strong>,`,
          cuerpo: `
            <p>Te informamos el nuevo horario de tu entrevista para el cargo <strong>${sol.nombre_cargo}</strong>:</p>
            <ul>
              <li><strong>Nuevo inicio:</strong> ${new Date(fechaInicio).toLocaleString('es-CL')}</li>
              <li><strong>Nuevo término:</strong> ${new Date(fechaFin).toLocaleString('es-CL')}</li>
              ${meetUrl ? `<li><strong>Enlace Meet:</strong> <a href="${meetUrl}">${meetUrl}</a></li>` : ''}
            </ul>
          `,
        }),
      });
    }

    return res.status(200).json({ success: true, entrevista: reservaActualizada });
  } catch (error) {
    console.error('Error al reprogramar entrevista:', error);
    return res.status(500).json({ error: 'No se pudo reprogramar la entrevista.' });
  }
});

// ==========================================
// 12. DASHBOARD DE JEFATURA (SOLO LECTURA + INDICADORES REALES)
// ==========================================
app.get('/api/dashboard/jefatura', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { responsable_id, estado } = req.query;

    const [solRes, ofRes, entRes, usrRes] = await Promise.all([
      supabase.from('solicitudes').select('*'),
      supabase.from('ofertas').select('id, cargo, estado, publicada, cupos'),
      supabase.from('entrevistas').select('*'),
      supabase.from('usuarios').select('id, nombre, email, rol'),
    ]);

    if (solRes.error) throw solRes.error;
    if (ofRes.error) throw ofRes.error;

    let solicitudes = solRes.data || [];
    if (responsable_id && responsable_id !== 'Todos') {
      solicitudes = solicitudes.filter((s) => String(s.responsable_id) === String(responsable_id));
    }
    if (estado && estado !== 'Todos') {
      solicitudes = solicitudes.filter((s) => normalizarEstadoKanban(s.estado) === estado || s.estado === estado);
    }

    const ofertas = ofRes.data || [];
    const entrevistas = entRes.data || [];
    const usuariosMap = new Map((usrRes.data || []).map((u) => [String(u.id), u]));
    const hoy = new Date();

    const resumen = {
      total_postulaciones: solicitudes.length,
      pendientes: 0,
      en_proceso: 0,
      finalizadas: 0,
      entrevistas_agendadas: entrevistas.filter((e) => ['Agendada', 'Reprogramada'].includes(e.estado)).length,
      ofertas_activas: ofertas.filter((o) => o.publicada).length,
      ofertas_cerradas: ofertas.filter((o) => o.estado === 'Cerrada').length,
      casos_atrasados: 0,
    };

    const cargaPorEvaluadorMap = {};
    const casosAtrasados = [];

    for (const s of solicitudes) {
      const etapa = normalizarEstadoKanban(s.estado);
      if (etapa === 'Pendiente') resumen.pendientes += 1;
      else if (etapa === 'En proceso') resumen.en_proceso += 1;
      else resumen.finalizadas += 1;

      const evalId = s.responsable_id ? String(s.responsable_id) : 'sin-asignar';
      const evalInfo = usuariosMap.get(evalId);
      const evalNombre = evalInfo ? evalInfo.nombre : 'Sin evaluador asignado';

      if (!cargaPorEvaluadorMap[evalId]) {
        cargaPorEvaluadorMap[evalId] = {
          responsable_id: evalId,
          nombre: evalNombre,
          total: 0,
          pendientes: 0,
          en_proceso: 0,
          finalizadas: 0,
          atrasados: 0,
        };
      }

      cargaPorEvaluadorMap[evalId].total += 1;
      if (etapa === 'Pendiente') cargaPorEvaluadorMap[evalId].pendientes += 1;
      else if (etapa === 'En proceso') cargaPorEvaluadorMap[evalId].en_proceso += 1;
      else cargaPorEvaluadorMap[evalId].finalizadas += 1;

      // Detectar retraso: solicitud abierta cuya fecha_limite expiró o con más de 5 días sin cierre
      const fechaLimite = s.fecha_limite ? new Date(s.fecha_limite) : null;
      const diasTranscurridos = Math.floor((hoy - new Date(s.created_at)) / (1000 * 60 * 60 * 24));
      const estaAtrasada =
        etapa !== 'Finalizada' && ((fechaLimite && hoy > fechaLimite) || diasTranscurridos > 5);

      if (estaAtrasada) {
        resumen.casos_atrasados += 1;
        cargaPorEvaluadorMap[evalId].atrasados += 1;
        casosAtrasados.push({
          id: s.id,
          nombre_candidato: s.nombre_candidato,
          nombre_cargo: s.nombre_cargo,
          estado: s.estado,
          evaluador: evalNombre,
          dias_abierta: diasTranscurridos,
          fecha_limite: s.fecha_limite,
        });
      }
    }

    return res.status(200).json({
      solo_lectura: req.user.rol === 'Jefatura',
      resumen,
      carga_por_evaluador: Object.values(cargaPorEvaluadorMap),
      casos_atrasados: casosAtrasados,
    });
  } catch (error) {
    console.error('Error en dashboard jefatura:', error);
    return res.status(500).json({ error: 'No se pudieron calcular los indicadores de gestión.' });
  }
});

// ==========================================
// 13. BITÁCORA, LOGS DE CORREOS Y GESTIÓN DE USUARIOS
// ==========================================
app.get('/api/historial', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('historial_cambios')
      .select('*, solicitudes(nombre_candidato, nombre_cargo), usuarios(nombre, rol)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Error al cargar historial:', error);
    return res.status(500).json({ error: 'No se pudo obtener el historial de cambios.' });
  }
});

app.get('/api/logs-correos', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('logs_correos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Error al obtener logs de correos:', error);
    return res.status(500).json({ error: 'No se pudieron obtener los registros de correo.' });
  }
});

app.get('/api/usuarios/evaluadores', requireAuth, requireRoles(...ROLES_INTERNOS), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('usuarios')
      .select('id, nombre, email, rol')
      .order('nombre', { ascending: true });

    if (error) throw error;
    const filtrados = (data || []).filter((u) => ROLES_GESTION.includes(u.rol));
    return res.status(200).json(filtrados);
  } catch (error) {
    return res.status(500).json({ error: 'No se pudo cargar la lista de evaluadores.' });
  }
});

app.post('/api/usuarios', requireAuth, requireRoles('Administrador'), async (req, res) => {
  try {
    const { nombre, email, rol, password } = req.body;
    if (!nombre || !email || !rol || !password) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }
    if (!ROLES_INTERNOS.includes(rol)) {
      return res.status(400).json({ error: `Rol inválido. Permitidos: ${ROLES_INTERNOS.join(', ')}.` });
    }
    if (!validarEmailCorporativo(email)) {
      return res.status(400).json({ error: 'El correo debe pertenecer al dominio @aquachile.cl.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const { data, error } = await supabase
      .from('usuarios')
      .insert([{ nombre: nombre.trim(), email: email.trim().toLowerCase(), rol, password: passwordHash }])
      .select('id, nombre, email, rol')
      .single();

    if (error) throw error;
    return res.status(201).json({ success: true, usuario: data });
  } catch (error) {
    console.error('Error al crear usuario:', error);
    return res.status(500).json({ error: error.message || 'No se pudo crear el usuario.' });
  }
});

// Manejo global de errores (incluye Multer: tamaño > 5MB o formato inválido)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'El archivo excede el tamaño máximo permitido de 5 MB.' });
    }
    return res.status(400).json({ error: `Error al subir archivo: ${err.message}` });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Error en la solicitud.' });
  }
  return next();
});

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Servidor backend AquaChile corriendo en http://localhost:${PORT}`);
    console.log(`Swagger/OpenAPI disponible en http://localhost:${PORT}/api-docs`);
  });
}

export default app;