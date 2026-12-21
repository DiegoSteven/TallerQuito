import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svgFirma, validarFirma, type TrazosFirma } from './firma';

const buena: TrazosFirma = [[[10, 10], [100, 60], [200, 20]], [[50, 90]]];

test('acepta una firma normal', () => assert.equal(validarFirma(buena), null));

test('rechaza firmas vacías, muy cortas o mal formadas', () => {
  assert.match(validarFirma([])!, /Falta/);
  assert.match(validarFirma(null)!, /Falta/);
  assert.match(validarFirma([[[10, 10], [12, 12]]])!, /muy corta/);
  assert.match(validarFirma([[]])!, /inválida/);
  assert.match(validarFirma([[['1"/><script>', 2]]])!, /inválida/);
  assert.match(validarFirma([[[1.5, 2]]])!, /inválida/);
  assert.match(validarFirma([[[0, 0], [601, 10]]])!, /fuera/);
  assert.match(validarFirma(Array(201).fill([[1, 1]]))!, /demasiados/);
  assert.match(validarFirma([Array(6001).fill([1, 1])])!, /demasiado larga/);
});

test('el SVG se recorta a lo dibujado', () => {
  const svg = svgFirma(buena);
  assert.match(svg, /viewBox="4 4 202 92"/);
  assert.equal(svg.match(/<path/g)!.length, 2);
});
