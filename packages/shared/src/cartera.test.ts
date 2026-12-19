import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limpiarPlaca, limpiarTelefono, nombreParaGuardar, prepararCartera } from './cartera';

test('cartera: placas de 3 números se completan con 0 y el teléfono recupera su 0', () => {
  assert.deepEqual(limpiarPlaca('pba 123'), { placa: 'PBA-0123', valida: true });
  assert.deepEqual(limpiarPlaca('PBA-1234'), { placa: 'PBA-1234', valida: true });
  assert.equal(limpiarPlaca('XX').valida, false);
  assert.equal(limpiarTelefono(984410000), '0984410000');
  assert.equal(limpiarTelefono('02 289 1234'), '022891234');
});

test('cartera: une filas del mismo cliente y suma sus vehículos', () => {
  const r = prepararCartera(
    [
      { fila: 2, nombre: 'Sr. José Pérez', telefono: '984410000', placa: 'PBA1234', marca: 'Chevrolet', km: 50000 },
      { fila: 3, nombre: 'JOSE PEREZ', placa: 'pba-1234', km: 62000 },
      { fila: 4, nombre: 'José Pérez', placa: 'PCQ5985', marca: 'Kia' },
      { fila: 5, nombre: 'Ana Ruiz', placa: '' },
    ],
    false,
  );
  assert.equal(r.clientes.length, 2);
  assert.equal(r.clientes[0].nombre, 'José Pérez');
  assert.equal(r.clientes[0].telefono, '0984410000');
  assert.equal(r.vehiculos.length, 2);
  assert.equal(r.vehiculos.find((v) => v.placa === 'PBA-1234')?.kmActual, 62000);
});

test('cartera: con columna ESTADO solo entra lo verificado; placa con dos dueños no entra', () => {
  const r = prepararCartera(
    [
      { fila: 2, nombre: 'Ana Ruiz', placa: 'PBA1234', estado: 'Verificado' },
      { fila: 3, nombre: 'Luis Mora', placa: 'PBA1234', estado: 'Corregido' },
      { fila: 4, nombre: 'Eva Paz', placa: 'PCQ5985', estado: 'Por verificar' },
    ],
    true,
  );
  assert.equal(r.clientes.length, 2);
  assert.equal(r.vehiculos.length, 0);
  assert.deepEqual(
    r.avisos.map((a) => [a.fila, a.tipo]),
    [
      [3, 'ERROR'],
      [4, 'OMITIDA'],
    ],
  );
});

test('cartera: el nombre guardado conserva tildes y quita el "Sr."', () => {
  assert.equal(nombreParaGuardar('SR. JOSÉ DE LA TORRE'), 'José de la Torre');
  assert.equal(nombreParaGuardar('Sra. María Clara Pérez'), 'María Clara Pérez');
  assert.equal(nombreParaGuardar('Magníficas S.A.'), 'Magníficas S.A.');
});
