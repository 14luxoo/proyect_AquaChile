# Sistema de Gestión de Postulaciones y Evaluación Psicolaboral — AquaChile

Plataforma web Full Stack diseñada para centralizar y optimizar el proceso de reclutamiento y selección de personal en AquaChile. El sistema abarca la recepción de postulaciones externas, el almacenamiento documental, el análisis orientativo de currículums mediante inteligencia artificial, la programación de entrevistas y el seguimiento por etapas bajo control de acceso basado en roles.

---

## Arquitectura y Stack Tecnológico

* **Frontend (`frontend-AquaChile`):** React, React Router DOM, Vite, CSS3.
* **Backend (`backend-AquaChile`):** Node.js, Express, Multer, JSON Web Tokens (JWT), Bcryptjs, Swagger UI.
* **Base de Datos y Almacenamiento:** Supabase (PostgreSQL y Supabase Storage).
* **Integraciones Externas:** Google Gemini API (evaluación preliminar de perfiles), Resend (notificaciones transaccionales por correo electrónico), Google Calendar API (agendamiento de entrevistas) y Google Apps Script / Drive (respaldo documental).

---

## Requisitos del Entorno

Para desplegar y ejecutar el proyecto en un entorno local se requiere:

* **Node.js:** Versión `20.0.0` o superior.
* **Git:** Cliente de control de versiones instalado.
* **Credenciales:** Archivos de variables de entorno (`.env`) con las claves de acceso a Supabase y servicios externos autorizados.

---

## Instalación y Configuración

### 1. Clonación del repositorio

Ejecute los siguientes comandos en una terminal para obtener el código fuente:

```bash
git clone [https://github.com/14luxoo/proyect_AquaChile.git](https://github.com/14luxoo/proyect_AquaChile.git)
cd proyect_AquaChile
```

En caso de trabajar sobre una rama de desarrollo específica, cámbiese a ella antes de continuar:

```bash
git checkout nombre_de_la_rama
```

### 2. Configuración del Servidor Backend

1. Acceda al directorio del servidor e instale las dependencias requeridas:

```bash
cd backend-AquaChile
npm install
```

2. Cree un archivo denominado `.env` en la raíz de `backend-AquaChile` con la siguiente estructura:

```env
PORT=5000
SUPABASE_URL=[https://su-proyecto.supabase.co](https://su-proyecto.supabase.co)
SUPABASE_KEY=su_clave_de_acceso_supabase
JWT_SECRET=su_clave_secreta_para_firma_de_tokens
GEMINI_API_KEY=su_clave_api_google_gemini
RESEND_API_KEY=su_clave_api_resend
EMAIL_FROM=seleccion@aquachile.cl
GOOGLE_CALENDAR_ID=primary
GOOGLE_CLIENT_EMAIL=cuenta-servicio@proyecto.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_DRIVE_WEBHOOK_URL=[https://script.google.com/macros/s/.../exec](https://script.google.com/macros/s/.../exec)
```

### 3. Configuración del Cliente Frontend

1. En una segunda terminal, acceda al directorio del cliente e instale sus dependencias:

```bash
cd frontend-AquaChile
npm install
```

2. Cree un archivo denominado `.env` en la raíz de `frontend-AquaChile` indicando la URL del servidor backend:

```env
VITE_API_URL=http://localhost:5000
```

---

## Ejecución en Entorno Local

Para operar la aplicación completa, mantenga ambos servicios activos de manera simultánea:

1. **Iniciar el servidor Backend (Terminal 1):**

```bash
cd backend-AquaChile
npm start
```

El servicio quedará operativo en `http://localhost:5000`. La documentación técnica de los endpoints (Swagger) estará disponible en `http://localhost:5000/api-docs`.

2. **Iniciar la aplicación Frontend (Terminal 2):**

```bash
cd frontend-AquaChile
npm run dev
```
aaaaa
La interfaz web quedará accesible en `http://localhost:5173`.

---

## Rutas y Control de Acceso

| Ruta | Nivel de Acceso | Descripción Funcional |
| :--- | :--- | :--- |
| `/` o `/postular` | Público | Portal de postulación externa y carga de currículum en formato PDF o Word (máx. 5 MB). |
| `/login` | Público | Autenticación de personal interno (Administradores, RRHH, Evaluadores y Psicólogos). |
| `/admin` | Privado (JWT) | Panel de gestión de candidatos, vistas Lista y Pipeline, revisión de análisis IA, agendamiento en Google Calendar e historial de auditoría. |