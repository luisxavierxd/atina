import { describe, it, expect } from 'vitest';
import { checkGrid, isValidGridEntry } from '../../engine/grid';

describe('rejilla PAA: 2/3', () => {
  const key = '2/3';
  it.each(['2/3', '4/6', '.666', '.667'])('acepta %s', (e) => expect(checkGrid(e, key).correct).toBe(true));
  it.each(['.66', '.67', '0.66', '-2/3', '1 1/2', '√2', '0.666', '.6666', '', '2/'])('rechaza %s', (e) =>
    expect(checkGrid(e, key).correct).toBe(false));
});

describe('rejilla PAA: 2.5', () => {
  it.each(['2.5', '5/2', '10/4'])('acepta %s', (e) => expect(checkGrid(e, '2.5').correct).toBe(true));
  it.each(['2', '3', '2.4'])('rechaza %s', (e) => expect(checkGrid(e, '2.5').correct).toBe(false));
});

describe('rejilla PAA: enteros y fracciones grandes', () => {
  it('entero', () => expect(checkGrid('12', '12').correct).toBe(true));
  it('fracción que no cabe pide decimal máximo', () => {
    // 1/7 = 0.142857…; .142 o .143
    expect(checkGrid('.142', '1/7').correct).toBe(true);
    expect(checkGrid('.143', '1/7').correct).toBe(true);
    expect(checkGrid('1/7', '1/7').correct).toBe(true);
    expect(checkGrid('.14', '1/7').correct).toBe(false);
  });
  it('19/3 = 6.333…: 6.33 y 19/3', () => {
    expect(checkGrid('6.33', '19/3').correct).toBe(true);
    expect(checkGrid('19/3', '19/3').correct).toBe(true);
    expect(checkGrid('6.3', '19/3').correct).toBe(false);
  });
  it('accept[] agrega equivalentes', () => expect(checkGrid('7', '8', ['7']).correct).toBe(true));
  it('cero es válido', () => expect(checkGrid('0', '0').correct).toBe(true));
  it('división entre cero inválida', () => expect(isValidGridEntry('3/0').ok).toBe(false));
});

describe('validación en vivo', () => {
  it('reporta motivos', () => {
    expect(isValidGridEntry('-1').reason).toMatch(/negativ/i);
    expect(isValidGridEntry('12345').reason).toMatch(/4/);
    expect(isValidGridEntry('1 1/2').reason).toMatch(/mixt/i);
    expect(isValidGridEntry('1.2.3').ok).toBe(false);
    expect(isValidGridEntry('1/2/3').ok).toBe(false);
  });
});
