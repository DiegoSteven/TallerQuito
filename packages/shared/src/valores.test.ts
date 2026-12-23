import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularTotales, validarDescuento } from './valores';

const items = [
  { cantidad: 2, precioUnitario: 35 },
  { cantidad: 1, precioUnitario: 50 },
];

test('sin IVA (o sin preguntar todavía) el total es el subtotal', () => {
  const esperado = { subtotal: 120, descuento: 0, iva: 0, total: 120 };
  assert.deepEqual(calcularTotales(items), esperado);
  assert.deepEqual(calcularTotales(items, 0, 0), esperado);
});

test('más IVA aumenta el 15 %', () => {
  assert.deepEqual(calcularTotales(items, 0, 15), { subtotal: 120, descuento: 0, iva: 18, total: 138 });
});

test('el descuento se resta antes del IVA', () => {
  assert.deepEqual(calcularTotales(items, 10, 15), { subtotal: 120, descuento: 10, iva: 16.5, total: 126.5 });
  assert.deepEqual(calcularTotales(items, 10, 0), { subtotal: 120, descuento: 10, iva: 0, total: 110 });
});

test('redondea a centavos', () => {
  assert.deepEqual(calcularTotales([{ cantidad: 1.5, precioUnitario: 0.67 }]), { subtotal: 1.01, descuento: 0, iva: 0, total: 1.01 });
  assert.deepEqual(calcularTotales([{ cantidad: 3, precioUnitario: 0.1 }], 0, 15), { subtotal: 0.3, descuento: 0, iva: 0.05, total: 0.35 });
});

test('el descuento no puede pasar del subtotal ni ser negativo', () => {
  assert.equal(validarDescuento(120, 120), null);
  assert.match(validarDescuento(120.01, 120)!, /mayor que el subtotal/);
  assert.match(validarDescuento(-1, 120)!, /no es válido/);
  assert.match(validarDescuento(NaN, 120)!, /no es válido/);
});
