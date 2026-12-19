import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costoPromedio, diferenciasConteo, diferenciasStock, estadoStock, margen } from './bodega';

const comoObjeto = (m: Map<number, number>) => Object.fromEntries(m);

test('crear una orden: lo de bodega sale, lo escrito a mano no mueve nada', () => {
  const d = diferenciasStock([], [
    { productoId: 1, cantidad: 2 },
    { productoId: null, cantidad: 5 }, // repuesto libre
    { cantidad: 1 },
  ]);
  assert.deepEqual(comoObjeto(d), { 1: -2 });
});

test('editar una orden: solo se registra la diferencia', () => {
  const antes = [
    { productoId: 1, cantidad: '2.00' },
    { productoId: 2, cantidad: 1 },
  ];
  const despues = [
    { productoId: 1, cantidad: 3 }, // subió de 2 a 3 → sale 1 más
    { productoId: 3, cantidad: 1 }, // nuevo
    // el 2 se quitó → vuelve 1
  ];
  assert.deepEqual(comoObjeto(diferenciasStock(antes, despues)), { 1: -1, 2: 1, 3: -1 });
});

test('editar sin cambiar repuestos de bodega: no hay movimientos', () => {
  const items = [{ productoId: 1, cantidad: 2 }];
  assert.equal(diferenciasStock(items, [{ productoId: 1, cantidad: 1 }, { productoId: 1, cantidad: 1 }]).size, 0);
});

test('anular una orden: todo vuelve a bodega', () => {
  assert.deepEqual(comoObjeto(diferenciasStock([{ productoId: 4, cantidad: 1.5 }], [])), { 4: 1.5 });
});

test('costo promedio ponderado', () => {
  assert.equal(costoPromedio(8, 18, 4, 21), 19);
});

test('costo promedio con stock negativo o en cero: vale el costo de la compra', () => {
  assert.equal(costoPromedio(-1, 18, 4, 21), 21);
  assert.equal(costoPromedio(0, 18, 4, 21), 21);
});

test('estado del stock', () => {
  assert.equal(estadoStock(-1, 5), 'NEGATIVO');
  assert.equal(estadoStock(0, 5), 'AGOTADO');
  assert.equal(estadoStock(5, 5), 'BAJO');
  assert.equal(estadoStock(6, 5), 'OK');
  assert.equal(estadoStock(1, 0), 'OK');
});

test('inventario físico: solo los contados que no coinciden', () => {
  assert.deepEqual(
    diferenciasConteo([
      { productoId: 1, stockSistema: '0', contado: 8 },
      { productoId: 2, stockSistema: 3, contado: 3 },
      { productoId: 3, stockSistema: 2, contado: null }, // no se contó
      { productoId: 4, stockSistema: 5, contado: '4.5' },
    ]),
    [
      { productoId: 1, diferencia: 8 },
      { productoId: 4, diferencia: -0.5 },
    ],
  );
});

test('margen sobre el precio de venta', () => {
  assert.equal(margen(30, 20), 33.33);
  assert.equal(margen(0, 20), null);
});
