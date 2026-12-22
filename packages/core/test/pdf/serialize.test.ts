import { expect, test } from 'vitest';
import { serializePdfValue } from '../../src/pdf/serialize.ts';

test('writes every kind of value in PDF syntax', () => {
  const value = {
    dict: { Type: 'Font', W: [1, [600, 0.12345]], File: { ref: 'a' }, Name: { text: 'Adobe' }, Empty: { dict: {} } },
  };
  expect(serializePdfValue(value, (id) => `${id === 'a' ? 7 : 0} 0 R`)).toBe(
    '<</Type /Font /W [1 [600 0.123]] /File 7 0 R /Name (Adobe) /Empty <<>>>>',
  );
});
