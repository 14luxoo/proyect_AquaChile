import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import Login from './components/Login';
import AdminDashboard from './components/AdminDashboard';
import FormularioSolicitud from './FormularioSolicitud';
import { API_URL, getSession, clearSession } from './auth';
import './App.css';
import './admin-modern.css';

const ProtectedRoute = ({ user, children }) => {
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const session = getSession();
    const savedUser = localStorage.getItem('aquachile_user');

    if (session?.usuario && session?.token) {
      setUser(session.usuario);
    } else if (savedUser) {
      try {
        setUser(JSON.parse(savedUser));
      } catch {
        clearSession();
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
    clearSession();
  };

  const handleSubmitSolicitud = async (solicitudData) => {
    try {
      const dataToSend = new FormData();
      dataToSend.append('nombreCandidato', solicitudData.nombreCandidato);
      dataToSend.append('emailCandidato', solicitudData.emailCandidato || '');
      dataToSend.append('familiaCargo', solicitudData.familiaCargo);
      dataToSend.append('nombreCargo', solicitudData.nombreCargo);

      if (solicitudData.ofertaId) {
        dataToSend.append('ofertaId', String(solicitudData.ofertaId));
      }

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

      return {
        ok: true,
        codigo: result.codigo || result.carpeta,
        aviso: result.aviso || '',
      };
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
        <Route
          path="/"
          element={<FormularioSolicitud onSubmitSolicitud={handleSubmitSolicitud} />}
        />
        <Route
          path="/postular"
          element={<FormularioSolicitud onSubmitSolicitud={handleSubmitSolicitud} />}
        />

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

        <Route
          path="/admin"
          element={
            <ProtectedRoute user={user}>
              <AdminDashboard user={user} onLogout={handleLogout} />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}