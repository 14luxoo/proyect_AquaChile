import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import Login from './components/Login';
import AdminDashboard from './components/AdminDashboard';
import FormularioSolicitud from './FormularioSolicitud';
import './App.css';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

// Componente para proteger las rutas del Administrador
const ProtectedRoute = ({ user, children }) => {
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Cargar sesión persistida al iniciar
  useEffect(() => {
    const savedUser = localStorage.getItem('aquachile_user');
    if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch (error) {
        console.error('Error al parsear el usuario guardado:', error);
        localStorage.removeItem('aquachile_user');
      }
    }
    setLoading(false);
  }, []);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    localStorage.setItem('aquachile_user', JSON.stringify(userData));
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('aquachile_user');
  };

  // Función para procesar la solicitud enviando FormData al backend en Node/Express
  const handleSubmitSolicitud = async (solicitudData) => {
    try {
      const dataToSend = new FormData();
      dataToSend.append('nombreCandidato', solicitudData.nombreCandidato);
      dataToSend.append('emailCandidato', solicitudData.emailCandidato || '');
      dataToSend.append('familiaCargo', solicitudData.familiaCargo);
      dataToSend.append('nombreCargo', solicitudData.nombreCargo);

      if (solicitudData.cvFile) {
        dataToSend.append('cv', solicitudData.cvFile);
      }

      const response = await fetch(`${API_URL}/api/solicitudes`, {
        method: 'POST',
        body: dataToSend,
      });

      const result = await response.json();

      if (!response.ok) {
        return { ok: false, error: result.error || 'Error al enviar la solicitud' };
      }

      return { ok: true, codigo: result.codigo, aviso: result.aviso || '' };
    } catch (err) {
      return { ok: false, error: err.message || 'Error al conectar con el servidor.' };
    }
  };

  if (loading) {
    return <div className="loading-screen">Cargando aplicación...</div>;
  }

  return (
    <BrowserRouter>
      <Routes>
        {/* PÁGINA 1: Formulario Público de Postulaciones */}
        <Route
          path="/"
          element={<FormularioSolicitud onSubmitSolicitud={handleSubmitSolicitud} />}
        />
        <Route
          path="/postular"
          element={<FormularioSolicitud onSubmitSolicitud={handleSubmitSolicitud} />}
        />

        {/* PÁGINA 2 (A): Acceso/Login de Administradores */}
        <Route
          path="/login"
          element={
            !user ? (
              <Login onLoginSuccess={handleLoginSuccess} />
            ) : (
              <Navigate to="/admin" replace />
            )
          }
        />

        {/* PÁGINA 2 (B): Panel Privado (Dashboard) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute user={user}>
              <AdminDashboard user={user} onLogout={handleLogout} />
            </ProtectedRoute>
          }
        />

        {/* Redirección por defecto ante rutas desconocidas */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}