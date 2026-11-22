// ==========================================
// 1. IMPORTACIONES
// ==========================================
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { Resend } from 'resend';
import { google } from 'googleapis';

// ==========================================
// 2. CONFIGURACIÓN Y VARIABLES DE ENTORNO
// ==========================================
dotenv.config();

const {
  SUPABASE_URL,
  SUPABASE_KEY,
  JWT_SECRET,
  GEMINI_API_KEY,
  RESEND_API_KEY,
  EMAIL_FROM,
  GOOGLE_CALENDAR_ID,
  GOOGLE_CLIENT_EMAIL,
  GOOGLE_PRIVATE_KEY,
} = process.env;

// Opcional: URL (termina en /exec) del script de Google Apps Script que guarda los CV en Drive.
const GOOGLE_DRIVE_WEBHOOK_URL = (process.env.GOOGLE_DRIVE_WEBHOOK_URL || '').trim();

if (!SUPABASE_URL || !SUPABASE_KEY || !JWT_SECRET) {
  console.error(
    'Faltan variables en el .env: SUPABASE_URL, SUPABASE_KEY y JWT_SECRET son obligatorias.'
  );
  process.exit(1);
}

const app = express();

const allowedOrigins = (
  process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:5174'
)
  .split(',')
  .map((o) => o.trim());

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Origen no permitido por CORS'));
    },
  })
);
app.use(express.json());

// ==========================================
// 3. CONEXIÓN A SUPABASE Y SERVICIOS
// ==========================================
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const ai = GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: GEMINI_API_KEY, apiVersion: 'v1beta' })
  : null;

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

let calendar = null;
if (GOOGLE_CALENDAR_ID && GOOGLE_CLIENT_EMAIL && GOOGLE_PRIVATE_KEY) {
  const calendarAuth = new google.auth.JWT({
    email: GOOGLE_CLIENT_EMAIL,
    key: GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });
  calendar = google.calendar({ version: 'v3', auth: calendarAuth });
}

const TIPOS_PERMITIDOS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // Max 5MB
  fileFilter: (req, file, cb) => {
    if (TIPOS_PERMITIDOS.includes(file.mimetype)) return cb(null, true);
    return cb(new Error('Solo se permiten archivos PDF o Word (.doc, .docx).'));
  },
});

const ESTADOS_VALIDOS = ['Pendiente', 'En Revisión', 'Aprobado', 'Rechazado'];

// Roles habilitados para iniciar sesión y operar el panel de administración
const ROLES_PERMITIDOS = [
  'admin',
  'administrador',
  'evaluador',
  'rrhh',
];

const esUsuarioValidoPanel = (rol) =>
  ROLES_PERMITIDOS.includes(String(rol || '').trim().toLowerCase());

// ==========================================
// 4. MIDDLEWARES DE SEGURIDAD
// ==========================================
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'No autenticado.' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: 'Sesión inválida o expirada.' });
  }
}

function requireAdmin(req, res, next) {
  if (!esUsuarioValidoPanel(req.user?.rol)) {
    return res.status(403).json({ error: 'No tienes permisos para esta acción.' });
  }
  return next();
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Intenta de nuevo en unos minutos.' },
});

const solicitudLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Has enviado demasiadas solicitudes. Intenta más tarde.' },
});

// ==========================================
// FUNCIONES AUXILIARES (DRIVE, GEMINI, RESEND)
// ==========================================

async function enviarCvADrive({ file, candidato, familiaCargo, cargo, idSolicitud }) {
  if (!GOOGLE_DRIVE_WEBHOOK_URL || !file) return { ok: true, omitido: true };

  try {
    const respuesta = await fetch(GOOGLE_DRIVE_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        idSolicitud,
        candidato,
        familiaCargo,
        cargo,
        cv: {
          nombre: file.originalname,
          tipo: file.mimetype,
          contenidoBase64: file.buffer.toString('base64'),
        },
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!respuesta.ok) throw new Error(`Apps Script respondió ${respuesta.status}`);

    const resultado = await respuesta.json().catch(() => null);
    if (!resultado || resultado.ok === false) {
      throw new Error(resultado?.error || 'Respuesta inválida de Apps Script.');
    }
    return { ok: true };
  } catch (err) {
    console.error('Error al guardar el CV en Google Drive:', err.message);
    return { ok: false, error: err.message };
  }
}

async function analizarCvConGemini({ file, cargo, familiaCargo }) {
  if (!ai || !file) return null;

  try {
    const prompt = `Eres un reclutador experto de AquaChile (empresa líder en industria acuícola y salmonera en Chile).
Analiza el CV adjunto para el cargo de "${cargo}" (Área: ${familiaCargo}).
Responde ÚNICAMENTE con un JSON válido que siga exactamente esta estructura:
{
  "puntaje": 85,
  "resumen": "Resumen profesional del candidato en 2 líneas.",
  "fortalezas": ["Fortaleza 1", "Fortaleza 2", "Fortaleza 3"],
  "experiencia_rubro": true,
  "recomendacion": "Avanzar"
}
Nota: "puntaje" debe ser un número entero del 0 al 100, y "recomendacion" solo puede ser "Avanzar", "Revisar" o "Descartar".`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        prompt,
        {
          inlineData: {
            data: file.buffer.toString('base64'),
            mimeType: file.mimetype,
          },
        },
      ],
      config: {
        responseMimeType: 'application/json',
      },
    });

    return JSON.parse(response.text);
  } catch (err) {
    console.error('Error al analizar CV con Gemini:', err.message);
    return null;
  }
}

async function enviarCorreoConfirmacion({ email, nombre, cargo, codigo }) {
  if (!resend || !email) return { ok: false, omitido: true };

  try {
    const { data, error } = await resend.emails.send({
      from: EMAIL_FROM || 'AquaChile Selección <onboarding@resend.dev>',
      to: 'al.mancillav@duocuc.cl', // Redirige las pruebas a tu correo autorizado
      subject: `Confirmación de postulación: ${cargo} - AquaChile`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #005596;">¡Hola, ${nombre}!</h2>
          <p>Hemos recibido correctamente tu postulación para el cargo de <strong>${cargo}</strong> en <strong>AquaChile</strong>.</p>
          <p><strong>Código de seguimiento:</strong> #${codigo}</p>
          <p>Nuestro equipo de Selección revisará tus antecedentes y te contactará en caso de avanzar a la etapa de entrevistas.</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
          <p style="font-size: 12px; color: #64748b;">Equipo de Personas y Selección · AquaChile</p>
        </div>
      `,
    });

    if (error) {
      console.error('Resend rechazó el envío:', error.message);
      return { ok: false, error: error.message };
    }

    return { ok: true, id: data?.id };
  } catch (err) {
    console.error('Error inesperado al enviar correo:', err.message);
    return { ok: false, error: err.message };
  }
}
// ==========================================
// 5. RUTAS PÚBLICAS
// ==========================================

app.get('/', (req, res) => {
  res.send('API Backend AquaChile funcionando correctamente');
});

// POST: Enviar solicitud (Supabase + Gemini + Drive + Resend)
app.post(
  '/api/solicitudes',
  solicitudLimiter,
  upload.single('cv'),
  async (req, res) => {
    try {
      const { nombreCandidato, emailCandidato, familiaCargo, nombreCargo } = req.body;
      const file = req.file;

      if (!nombreCandidato || !familiaCargo || !nombreCargo) {
        return res.status(400).json({ error: 'Faltan campos obligatorios.' });
      }

      const candidatoLimpio = String(nombreCandidato).trim();
      const emailLimpio = emailCandidato
        ? String(emailCandidato).trim().toLowerCase()
        : null;
      const familiaLimpia = String(familiaCargo).trim();
      const cargoLimpio = String(nombreCargo).trim();

      let cvUrl = null;

      if (file) {
        const cleanFileName = file.originalname
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9.-]/g, '_');

        const fileName = `${Date.now()}_${cleanFileName}`;

        const { error: storageError } = await supabase.storage
          .from('cvs')
          .upload(fileName, file.buffer, { contentType: file.mimetype });

        if (storageError) throw storageError;

        const { data: publicUrlData } = supabase.storage
          .from('cvs')
          .getPublicUrl(fileName);

        cvUrl = publicUrlData.publicUrl;
      }

      // 1. Analizar CV con Gemini
      const analisisIA = await analizarCvConGemini({
        file,
        cargo: cargoLimpio,
        familiaCargo: familiaLimpia,
      });

      // 2. Guardar en Supabase
      const { data: nuevaSolicitud, error } = await supabase
        .from('solicitudes')
        .insert([
          {
            nombre_candidato: candidatoLimpio,
            email_candidato: emailLimpio,
            familia_cargo: familiaLimpia,
            nombre_cargo: cargoLimpio,
            cv_url: cvUrl,
            analisis_ia: analisisIA,
            estado: 'Pendiente',
          },
        ])
        .select('id')
        .single();

      if (error) throw error;

      // 3. Ejecutar Drive y Correo de confirmación en paralelo
      const [drive, correo] = await Promise.all([
        enviarCvADrive({
          file,
          candidato: candidatoLimpio,
          familiaCargo: familiaLimpia,
          cargo: cargoLimpio,
          idSolicitud: nuevaSolicitud?.id,
        }),
        enviarCorreoConfirmacion({
          email: emailLimpio,
          nombre: candidatoLimpio,
          cargo: cargoLimpio,
          codigo: nuevaSolicitud?.id,
        }),
      ]);

      const avisos = [];
      if (!drive.ok) avisos.push('No se pudo copiar el CV a Google Drive.');
      if (emailLimpio && !correo.ok)
        avisos.push('No se pudo enviar el correo de confirmación.');

      return res.status(200).json({
        success: true,
        codigo: nuevaSolicitud?.id,
        message: 'Solicitud enviada con éxito',
        aviso: avisos.join(' '),
      });
    } catch (error) {
      console.error('Error al guardar solicitud:', error);
      return res.status(500).json({ error: 'No se pudo guardar la solicitud.' });
    }
  }
);

// POST: Login
app.post('/api/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  try {
    const cleanEmail = email ? String(email).trim().toLowerCase() : '';
    const cleanPassword = password ? String(password).trim() : '';

    if (!cleanEmail || !cleanPassword) {
      return res.status(400).json({ error: 'Correo y contraseña son obligatorios.' });
    }

    const { data: usuario, error } = await supabase
      .from('usuarios')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (error) {
      console.error('Error de Supabase en login:', error.message);
      return res.status(500).json({ error: 'Error al consultar la base de datos.' });
    }

    if (!usuario) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const guardada = String(usuario.password || '').trim();
    const estaCifrada = /^\$2[aby]\$/.test(guardada);

    let valida = false;
    if (estaCifrada) {
      valida = await bcrypt.compare(cleanPassword, guardada);
    } else {
      valida = guardada === cleanPassword;
      if (valida) {
        const nuevoHash = await bcrypt.hash(cleanPassword, 10);
        await supabase
          .from('usuarios')
          .update({ password: nuevoHash })
          .eq('id', usuario.id);
      }
    }

    if (!valida) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    if (!esUsuarioValidoPanel(usuario.rol)) {
      return res
        .status(403)
        .json({ error: `Tu rol (${usuario.rol}) no tiene permisos para acceder al panel.` });
    }

    const payload = {
      id: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre || 'Administrador',
      rol: usuario.rol,
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });

    return res.status(200).json({ success: true, token, usuario: payload });
  } catch (err) {
    console.error('Error en el servidor durante el login:', err);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

// ==========================================
// 6. RUTAS PROTEGIDAS
// ==========================================

app.get('/api/me', requireAuth, requireAdmin, (req, res) => {
  const { id, email, nombre, rol } = req.user;
  res.status(200).json({ usuario: { id, email, nombre, rol } });
});

app.get('/api/solicitudes', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('solicitudes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.status(200).json(data);
  } catch (error) {
    console.error('Error al obtener solicitudes:', error);
    res.status(500).json({ error: 'No se pudieron obtener las solicitudes.' });
  }
});

// POST: Agendar entrevista en Google Calendar + Notificar por Resend
app.post(
  '/api/solicitudes/:id/entrevista',
  requireAuth,
  requireAdmin,
  async (req, res) => {
    if (!calendar) {
      return res.status(503).json({
        error: 'Google Calendar no está configurado en las variables de entorno.',
      });
    }

    const { id } = req.params;
    const { fechaInicio, fechaFin, notas, emailCandidato } = req.body;

    if (!fechaInicio || !fechaFin) {
      return res
        .status(400)
        .json({ error: 'Fecha de inicio y fin son obligatorias.' });
    }

    try {
      const { data: solicitud, error: fetchError } = await supabase
        .from('solicitudes')
        .select('nombre_candidato, email_candidato, nombre_cargo, familia_cargo')
        .eq('id', id)
        .single();

      if (fetchError || !solicitud) {
        return res.status(404).json({ error: 'Solicitud no encontrada.' });
      }

      const correoDestino = emailCandidato || solicitud.email_candidato;

      const evento = {
        summary: `Entrevista AquaChile: ${solicitud.nombre_candidato} - ${solicitud.nombre_cargo}`,
        description: `Entrevista para el cargo de ${solicitud.nombre_cargo} (${solicitud.familia_cargo}).\nCandidato: ${solicitud.nombre_candidato} (${correoDestino || 'Sin correo'})\nAgendado por: ${req.user.nombre}\nNotas: ${notas || 'Sin notas adicionales.'}`,
        start: { dateTime: fechaInicio, timeZone: 'America/Santiago' },
        end: { dateTime: fechaFin, timeZone: 'America/Santiago' },
        reminders: { useDefault: true },
      };

      const calResponse = await calendar.events.insert({
        calendarId: GOOGLE_CALENDAR_ID,
        requestBody: evento,
      });

      const eventLink = calResponse.data.htmlLink;

      await supabase
        .from('solicitudes')
        .update({
          entrevista_link: eventLink,
          entrevista_fecha: fechaInicio,
          estado: 'En Revisión',
        })
        .eq('id', id);

      if (resend && correoDestino) {
        const fechaLegible = new Date(fechaInicio).toLocaleString('es-CL', {
          dateStyle: 'full',
          timeStyle: 'short',
          timeZone: 'America/Santiago',
        });

        await resend.emails
          .send({
            from: EMAIL_FROM || 'AquaChile Selección <onboarding@resend.dev>',
            to: correoDestino,
            subject: `Citación a Entrevista: ${solicitud.nombre_cargo} - AquaChile`,
            html: `
              <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #005596;">¡Hola, ${solicitud.nombre_candidato}!</h2>
                <p>Te invitamos a participar en tu entrevista psicolaboral para el cargo de <strong>${solicitud.nombre_cargo}</strong> en <strong>AquaChile</strong>.</p>
                <p><strong>Fecha y hora:</strong> ${fechaLegible} (Hora Chile)</p>
                ${notas ? `<p><strong>Enlace / Indicaciones:</strong> ${notas}</p>` : ''}
                <p style="margin-top: 20px;">
                  <a href="${eventLink}" style="background-color: #005596; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block;">
                    Ver evento en Google Calendar
                  </a>
                </p>
                <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
                <p style="font-size: 12px; color: #64748b;">Equipo de Personas y Selección · AquaChile</p>
              </div>
            `,
          })
          .catch((e) => console.error('Error al enviar correo de entrevista:', e.message));
      }

      return res.status(200).json({
        success: true,
        message: 'Entrevista agendada en Google Calendar',
        eventLink,
      });
    } catch (error) {
      console.error('Error al agendar en Google Calendar:', error);
      return res
        .status(500)
        .json({ error: error.message || 'No se pudo agendar la entrevista en Google Calendar.' });
    }
  }
);

app.get('/api/historial', requireAuth, requireAdmin, async (req, res) => {
  try {
    const limite = Math.min(parseInt(req.query.limit, 10) || 200, 500);

    let consulta = supabase
      .from('historial_cambios')
      .select(
        'id, solicitud_id, estado_anterior, estado_nuevo, created_at, solicitudes(nombre_candidato, nombre_cargo), usuarios(nombre, email)'
      )
      .order('created_at', { ascending: false })
      .limit(limite);

    if (req.query.solicitud_id) {
      consulta = consulta.eq('solicitud_id', req.query.solicitud_id);
    }

    const { data, error } = await consulta;

    if (error) throw error;

    res.status(200).json(data);
  } catch (error) {
    console.error('Error al obtener historial:', error);
    res.status(500).json({ error: 'No se pudo obtener el historial.' });
  }
});

app.patch(
  '/api/solicitudes/:id/estado',
  requireAuth,
  requireAdmin,
  async (req, res) => {
    const { id } = req.params;
    const { estado } = req.body;

    if (!estado || !ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({
        error: `Estado inválido. Valores permitidos: ${ESTADOS_VALIDOS.join(', ')}.`,
      });
    }

    try {
      const { data: actual } = await supabase
        .from('solicitudes')
        .select('estado')
        .eq('id', id)
        .maybeSingle();
      const estadoAnterior = actual?.estado || 'Pendiente';

      const { data: previo } = await supabase
        .from('historial_cambios')
        .select('id')
        .eq('solicitud_id', id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const { data, error } = await supabase
        .from('solicitudes')
        .update({ estado })
        .eq('id', id)
        .select();

      if (error) {
        console.error('Error Supabase al actualizar estado:', error.message);
        return res.status(400).json({ error: 'No se pudo actualizar el estado.' });
      }

      if (data?.length && estadoAnterior !== estado) {
        try {
          const { data: ultimo } = await supabase
            .from('historial_cambios')
            .select('id, usuario_id')
            .eq('solicitud_id', id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (ultimo && ultimo.id !== previo?.id) {
            if (!ultimo.usuario_id) {
              await supabase
                .from('historial_cambios')
                .update({ usuario_id: req.user.id })
                .eq('id', ultimo.id);
            }
          } else {
            await supabase.from('historial_cambios').insert([
              {
                solicitud_id: id,
                usuario_id: req.user.id,
                estado_anterior: estadoAnterior,
                estado_nuevo: estado,
              },
            ]);
          }
        } catch (histError) {
          console.error('Error al registrar historial:', histError);
        }
      }

      res
        .status(200)
        .json({ success: true, message: 'Estado actualizado correctamente', data });
    } catch (error) {
      console.error('Error al actualizar estado:', error);
      res.status(500).json({ error: 'Error interno al actualizar el estado' });
    }
  }
);

app.post('/api/usuarios', requireAuth, requireAdmin, async (req, res) => {
  const { nombre, email, rol, password } = req.body;

  if (!nombre || !email || !rol || !password) {
    return res.status(400).json({ error: 'Faltan campos obligatorios.' });
  }

  const passwordLimpia = String(password).trim();

  if (passwordLimpia.length < 8) {
    return res
      .status(400)
      .json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  }

  try {
    const passwordHash = await bcrypt.hash(passwordLimpia, 10);

    const { data, error } = await supabase
      .from('usuarios')
      .insert([
        {
          nombre: String(nombre).trim(),
          email: String(email).trim().toLowerCase(),
          rol: String(rol).trim(),
          password: passwordHash,
        },
      ])
      .select('id, nombre, email, rol');

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'Ya existe un usuario con ese correo.' });
      }
      throw error;
    }

    res.status(200).json({ success: true, message: 'Usuario creado con éxito', data });
  } catch (error) {
    console.error('Error al crear usuario:', error);
    res.status(500).json({ error: 'No se pudo crear el usuario.' });
  }
});

// ==========================================
// 7. MANEJO DE ERRORES
// ==========================================
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const mensaje =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'El archivo supera el máximo de 5 MB.'
        : err.message;
    return res.status(400).json({ error: mensaje });
  }
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  return next();
});

// ==========================================
// 8. INICIALIZACIÓN
// ==========================================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Servidor backend corriendo en http://localhost:${PORT}`);
});