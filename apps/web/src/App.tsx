import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Inicio } from './pages/Inicio';
import { FichaVehiculo } from './pages/FichaVehiculo';
import { Pendientes } from './pages/Pendientes';
import { Recordatorios } from './pages/Recordatorios';
import { OrdenForm } from './pages/OrdenForm';
import { OrdenDetalle } from './pages/OrdenDetalle';
import { Ordenes } from './pages/Ordenes';
import { MantenimientoLanding } from './pages/MantenimientoLanding';
import { Usuarios } from './pages/Usuarios';
import { Clientes } from './pages/Clientes';
import { Vehiculos } from './pages/Vehiculos';
import { Catalogo } from './pages/Catalogo';
import { MiCuenta } from './pages/MiCuenta';
import { Bodega } from './pages/Bodega';
import { Estadisticas } from './pages/Estadisticas';
import { Importar } from './pages/Importar';
import { ProductoFicha } from './pages/ProductoFicha';
import { Compras } from './pages/Compras';
import { Inventario } from './pages/Inventario';
import { BODEGA_ACTIVA } from '@taller/shared';

export function App() {
  const { usuario } = useAuth();

  if (!usuario) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        <Route path="vehiculos/:id" element={<FichaVehiculo />} />
        <Route path="pendientes" element={<Pendientes />} />
        <Route path="recordatorios" element={<Recordatorios />} />
        <Route path="ordenes" element={<Ordenes />} />
        <Route path="ordenes/nueva" element={<OrdenForm />} />
        <Route path="ordenes/:id" element={<OrdenDetalle />} />
        <Route path="ordenes/:id/editar" element={<OrdenForm key="editar" />} />
        <Route path="vehiculos" element={<Vehiculos />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="estadisticas" element={usuario.rol === 'DUENO' ? <Estadisticas /> : <Navigate to="/" replace />} />
        <Route path="catalogo" element={usuario.rol === 'DUENO' ? <Catalogo /> : <Navigate to="/" replace />} />
        <Route path="usuarios" element={usuario.rol === 'DUENO' ? <Usuarios /> : <Navigate to="/" replace />} />
        <Route path="mi-cuenta" element={<MiCuenta />} />
        <Route path="importar" element={usuario.rol === 'DUENO' ? <Importar /> : <Navigate to="/" replace />} />
        <Route path="landing" element={<MantenimientoLanding />} />
        {/* Bodega apagada hasta integrarla (BODEGA_ACTIVA en packages/shared/src/bodega.ts) */}
        {BODEGA_ACTIVA && (
          <>
            <Route path="bodega" element={<Bodega />} />
            <Route path="bodega/compras" element={usuario.rol !== 'MECANICO' ? <Compras /> : <Navigate to="/bodega" replace />} />
            <Route path="bodega/inventario" element={usuario.rol !== 'MECANICO' ? <Inventario /> : <Navigate to="/bodega" replace />} />
            <Route path="bodega/:id" element={<ProductoFicha />} />
          </>
        )}
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
