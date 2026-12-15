import { describe, expect, it } from 'vitest';
import { demoData } from '../../lib/demo/demoData';
import { landingPreview, refuseCreate } from '../../lib/demo/landingPreview';

describe('landingPreview (ticket #459)', () => {
  it('reads Hoshino Mirai, her Notes and the cast from the Italian sample Room', () => {
    const preview = landingPreview(demoData('it'));

    expect(preview.roomName).toBe('Tokyo by Night');
    expect(preview.document.name).toBe('Hoshino Mirai');
    expect(preview.document.subtitle).toBe('Il volto perfetto');
    expect(preview.tagNames).toEqual(['PNG', 'Shibuya di notte']);
    expect(preview.sharedNotes.map((note) => note.title)).toEqual(['Legami']);
    expect(preview.secretNote.title).toBe('Cosa nasconde');
    expect(preview.secretNote.visibility).toBe('master');
    // Its "Solo Master." opening would contradict the Rivelato badge a Player sees.
    expect(preview.secretNote.description).toMatch(/^Mirai ha scritto lei l'ultima pagina di /);
    expect(preview.master.name).toBe('Morgan');
    expect(preview.players.map((player) => player.name)).toEqual(['Marco', 'Giulia']);
  });

  it('reads the English sample Room for any other language', () => {
    const preview = landingPreview(demoData('de'));

    expect(preview.roomName).toBe('Tokyo by Night');
    expect(preview.tagNames).toEqual(['NPC', 'Shibuya at night']);
    expect(preview.sharedNotes.map((note) => note.title)).toEqual(['Ties']);
    expect(preview.secretNote.title).toBe('What she hides');
    expect(preview.secretNote.description).toMatch(/^Mirai wrote the last page of /);
  });

  it('leaves the Demo\'s own copy of the Note as it is', () => {
    const data = demoData('en');
    landingPreview(data);

    const note = data.notes.find((n) => n.title === 'What she hides')!;
    expect(note.description).toMatch(/^Master only\. Mirai wrote/);
  });

  it('drops only a leading label, not the same words later in the text', () => {
    const data = demoData('it');
    const secret = data.notes.find((n) => n.title === 'Cosa nasconde')!;
    secret.description = 'Mirai lo sa. Solo Master. Fine.';

    expect(landingPreview(data).secretNote.description).toBe('Mirai lo sa. Solo Master. Fine.');
  });

  it('resolves mentions only to Documents every member sees, and offers to create nothing', async () => {
    const { mentions } = landingPreview(demoData('en'));

    expect(mentions.documents.map((d) => d.name)).toContain('The Ledger of Favours');
    // "The Net Café" is Marco's Private Document.
    expect(mentions.documents.map((d) => d.name)).not.toContain('The Net Café');
    expect(mentions.documents.every((d) => d.visibility === 'room')).toBe(true);
    expect(mentions.canCreateDocument).toBe(false);
    expect(mentions.canCreateTag).toBe(false);
    expect(mentions.create).toBe(refuseCreate);
    await expect(refuseCreate()).rejects.toThrow('read-only');
  });
});
