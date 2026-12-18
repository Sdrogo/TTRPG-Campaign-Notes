import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readRecentRooms, recordRoomVisit, sortByRecent } from '../../lib/recentRooms';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('recentRooms (ticket 85 Decision 5)', () => {
  it('keeps the Rooms opened here newest first, each once', () => {
    recordRoomVisit('a');
    recordRoomVisit('b');
    recordRoomVisit('a');

    expect(readRecentRooms()).toEqual(['a', 'b']);
  });

  it('remembers at most 50 Rooms', () => {
    for (let index = 0; index < 60; index += 1) recordRoomVisit(`r${index}`);

    const ids = readRecentRooms();
    expect(ids).toHaveLength(50);
    expect(ids[0]).toBe('r59');
  });

  it('reads nothing from broken or foreign data', () => {
    localStorage.setItem('ttrpg.recentRooms', '{not json');
    expect(readRecentRooms()).toEqual([]);

    localStorage.setItem('ttrpg.recentRooms', '{}');
    expect(readRecentRooms()).toEqual([]);

    localStorage.setItem('ttrpg.recentRooms', JSON.stringify(['a', 3, null]));
    expect(readRecentRooms()).toEqual(['a']);
  });

  it('carries on when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(() => recordRoomVisit('a')).not.toThrow();
  });

  it('orders never-opened Rooms with numbers by value (#473)', () => {
    const rooms = [
      { id: 'c10', name: 'Campagna 10' },
      { id: 'c2', name: 'Campagna 2' },
    ];
    expect(sortByRecent(rooms, (room) => room.id, (room) => room.name).map((room) => room.id)).toEqual(['c2', 'c10']);
  });

  it('orders opened Rooms first, the others by name', () => {
    recordRoomVisit('z');
    recordRoomVisit('y');
    const rooms = [
      { id: 'x', name: 'Beta' },
      { id: 'z', name: 'Omega' },
      { id: 'w', name: 'Alfa' },
      { id: 'y', name: 'Zeta' },
    ];

    expect(sortByRecent(rooms, (room) => room.id, (room) => room.name).map((room) => room.id)).toEqual([
      'y',
      'z',
      'w',
      'x',
    ]);
  });
});
