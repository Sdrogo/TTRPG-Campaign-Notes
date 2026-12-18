import { describe, expect, it } from 'vitest';
import { sortDocuments } from '../../lib/documentSorting';
import type { Document } from '../../types/document';

const doc = (id: string, name: string): Document => ({
  id,
  roomId: 'r',
  name,
  description: '',
  visibility: 'room',
  images: [],
  tagIds: [],
  ownerIds: [],
  selectiveUserIds: [],
  notes: [],
  files: [],
  playedBy: null,
  subtitle: null,
});

const documents = [doc('a', 'Zanna'), doc('b', 'Città'), doc('c', 'alfa')];
const names = (list: Document[]) => list.map((d) => d.name);

describe('sortDocuments', () => {
  it('orders ascending by name, ignoring case and accents', () => {
    expect(names(sortDocuments(documents, 'name-asc'))).toEqual(['alfa', 'Città', 'Zanna']);
  });

  it('orders descending by name', () => {
    expect(names(sortDocuments(documents, 'name-desc'))).toEqual(['Zanna', 'Città', 'alfa']);
  });

  it('orders numbers in names by value, and Z-A is the exact reverse (#473)', () => {
    const numbered = ['Capitolo 10', 'Capitolo 2', 'Capitolo 11', 'Capitolo 1', 'Capitolo 9'].map((name, i) =>
      doc(String(i), name),
    );
    const expected = ['Capitolo 1', 'Capitolo 2', 'Capitolo 9', 'Capitolo 10', 'Capitolo 11'];
    expect(names(sortDocuments(numbered, 'name-asc'))).toEqual(expected);
    expect(names(sortDocuments(numbered, 'name-desc'))).toEqual([...expected].reverse());
  });

  it('does not mutate the input array', () => {
    sortDocuments(documents, 'name-desc');
    expect(names(documents)).toEqual(['Zanna', 'Città', 'alfa']);
  });
});
