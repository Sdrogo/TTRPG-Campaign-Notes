import { describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import { demoFetch } from '../../lib/demo/demoBackend';
import { DEMO_NAMES } from '../../lib/demo/demoNames';
import { NAME_CULTURES } from '../../lib/nameCultures';
import { GIULIA_ID, MARCO_ID, MASTER_ID, demoData } from '../../lib/demo/demoData';

const uid = (n: number) => `d3e0c0de-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MIRAI = uid(201);
const COLLECTOR = uid(203);
const JUN = uid(204);
const YUI = uid(205);
const REDDOOR = uid(207);
const LOBN = uid(202);
const NIGHT = uid(209);
const LEDGER = uid(210);
const KISSA = uid(211);
const FREE_MAP = uid(501);
const GEO_MAP = uid(502);
const PARK = uid(208);
const TERM = { favour: uid(1001), nightFolk: uid(1002), masquerade: uid(1003), court: uid(1004), lastPage: uid(1005) };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function get(path: string, viewAs: string | null = null): Promise<{ status: number; body: Json }> {
  const response = demoFetch(path, 'GET', viewAs);
  return { status: response.status, body: await response.json() };
}

const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe('demoData', () => {
  it('is Italian for an Italian UI and English for every other language', () => {
    expect(demoData('it').documents.find((doc) => doc.id === REDDOOR)!.name).toBe('La Porta Rossa');
    expect(demoData('en').documents.find((doc) => doc.id === REDDOOR)!.name).toBe('The Red Door');
    expect(demoData('de').documents.find((doc) => doc.id === REDDOOR)!.name).toBe('The Red Door');
    expect(demoData('en').room).toMatchObject({ name: 'Tokyo by Night', image_url: '/demo/ikebukuro.webp' });
    expect(demoData('it')).toBe(demoData('it'));
  });
});

describe('the sample relationship map', () => {
  it.each(['it', 'en', 'de'])('has a two-way relation with a label each way (ticket #529): %s', (language) => {
    const [map] = demoData(language).maps as unknown as { arrows: Record<string, unknown>[] }[];
    const labels = map.arrows.filter((arrow) => arrow.direction === 'both').map((arrow) => [arrow.label, arrow.reverse_label]);
    expect(labels).toEqual([language === 'it' ? ['si fida di lui', 'la protegge'] : ['trusts him', 'protects her']]);
  });
});

describe('demoFetch', () => {
  it('answers the signed-in user routes as the sample Room Master', async () => {
    expect((await get('/rooms')).body).toEqual([expect.objectContaining({ role: 'master', room: expect.objectContaining({ id: 'demo' }) })]);
    expect((await get('/account')).body).toMatchObject({ user_id: MASTER_ID, display_name: 'Morgan' });
    expect((await get('/account/friend-code')).body).toMatchObject({ code: 'DEMO' });
    expect((await get('/friends')).body).toEqual({ friends: [], incoming: [], outgoing: [] });
    expect((await get('/invitations/mine')).body).toEqual([]);
    expect((await get('/reveals/mine')).body).toEqual([]);
  });

  it('answers 404 outside the sample Room', async () => {
    expect((await get('/nowhere')).status).toBe(404);
    expect((await get('/rooms/another-room')).status).toBe(404);
    expect((await get('/rooms/demo/unknown')).status).toBe(404);
  });

  it('follows the UI language', async () => {
    expect((await get(`/rooms/demo/documents/${REDDOOR}`)).body.name).toBe('La Porta Rossa');
    await i18n.changeLanguage('en');
    expect((await get(`/rooms/demo/documents/${REDDOOR}`)).body.name).toBe('The Red Door');
  });

  it('answers the Room settings pages', async () => {
    expect((await get('/rooms/demo/members')).body).toHaveLength(3);
    expect((await get('/rooms/demo/members/x')).status).toBe(404);
    expect((await get('/rooms/demo/tags')).body).toHaveLength(7);
    expect((await get('/rooms/demo/tags/main')).body).toEqual([0, 1, 2, 3, 4].map((n) => ({ tag_ids: [uid(101 + n)] })));
    expect((await get(`/rooms/demo/tags/${uid(101)}/backlinks`)).body).toEqual([]);
    expect((await get(`/rooms/demo/tags/${uid(101)}/other`)).status).toBe(404);
    expect((await get('/rooms/demo/audit-log')).body).toEqual({ entries: [], next_before: null });
    expect((await get('/rooms/demo/exports')).body).toEqual([]);
    expect((await get('/rooms/demo/mention-suggestions')).body).toEqual({ sources: [] });
  });

  // Spec 64: the sample Room's Session 0 is already played; starting or changing it is a write.
  it('answers the Session 0 as a played snapshot, manageable by the Master only', async () => {
    const master = (await get('/rooms/demo/session-zero')).body;
    expect(master).toMatchObject({ started: true, can_manage: true, timer: null, hidden_modules: 0 });
    expect(master.modules.map((module: { kind: string }) => module.kind)).toEqual(['lines_veils', 'stars_wishes', 'questions', 'ddi', 'poll']);
    expect(master.lines_veils.map((column: { kind: string }) => column.kind)).toEqual(['must', 'veils', 'lines']);
    expect((await get('/rooms/demo/session-zero', MARCO_ID)).body.can_manage).toBe(false);
    expect((await get('/rooms/demo/session-zero/events')).status).toBe(404);
  });

  it('shows each viewer their own poll choice and the Session 0 at a glance', async () => {
    const pollOf = async (viewer: string | null) =>
      (await get('/rooms/demo/session-zero', viewer)).body.modules[4].polls[0];
    expect((await pollOf(MARCO_ID)).my_option_ids).toEqual([uid(752)]);
    expect((await pollOf(GIULIA_ID)).my_option_ids).toEqual([uid(751)]);
    expect((await pollOf(null)).options.find((option: { winner: boolean }) => option.winner)).toMatchObject({ count: 2 });
    const overview = (await get('/rooms/demo/session-zero/overview')).body;
    expect(overview).toMatchObject({ started: true, lines_veils: { must: 1, veils: 1, lines: 2 } });
    expect(overview.rounds[0].steps.map((step: { kind: string; cards: number }) => [step.kind, step.cards])).toEqual([
      ['lines_veils', 0],
      ['stars_wishes', 4],
      ['questions', 0],
      ['ddi', 0],
      ['poll', 0],
    ]);
    expect(overview.rounds[0].steps[4].polls).toHaveLength(1);
  });

  // Ticket #476 AC13: a Questions and a DDI step; a Player reads only their own answers and acceptance.
  it('answers the Questions and DDI steps as each viewer reads them', async () => {
    const steps = async (viewer: string | null) => {
      const modules = (await get('/rooms/demo/session-zero', viewer)).body.modules;
      return { questions: modules[2].questions, ddi: modules[3].ddi };
    };
    const master = await steps(null);
    expect(new Set(master.questions.answers.map((answer: { user_id: string }) => answer.user_id))).toEqual(new Set([GIULIA_ID, MARCO_ID]));
    expect(master.questions.answers.some((answer: { note_private: boolean }) => answer.note_private)).toBe(true);
    expect(master.questions).toMatchObject({ answers_revealed: false, creatable: 1 });
    expect(master.ddi.acceptances).toEqual([expect.objectContaining({ user_id: GIULIA_ID, outdated: false })]);
    expect((await get(`/rooms/demo/documents/${master.ddi.document_id}`)).status).toBe(200);

    const marco = await steps(MARCO_ID);
    expect(marco.questions.answers).toHaveLength(2);
    expect(marco.questions.answers.every((answer: { user_id: string; mine: boolean }) => answer.user_id === MARCO_ID && answer.mine)).toBe(true);
    expect(marco.questions).toMatchObject({ documents: [], can_create: true, creatable: 0 });
    expect(marco.ddi).toMatchObject({ acceptances: [], can_accept: true });
    expect((await get(`/rooms/demo/documents/${marco.ddi.document_id}`, MARCO_ID)).status).toBe(200);

    const giulia = await steps(GIULIA_ID);
    expect(giulia.questions.answers).toHaveLength(4);
    expect(giulia.questions).toMatchObject({ can_create: false, documents: [expect.objectContaining({ mine: true })] });
    expect(giulia.ddi).toMatchObject({ can_accept: false, acceptances: [expect.objectContaining({ mine: true })] });
  });

  // Specs 55, 60, 61, 64: the sample Room's landing, which the visitor can't edit.
  it('answers the landing as the page cards, the Sections and the Clocks Section', async () => {
    const sections = (await get('/rooms/demo/sections')).body as { kind: string; can_edit: boolean }[];
    expect(sections.map((section) => section.kind)).toEqual([
      'page_documents',
      'page_maps',
      'page_session_zero',
      'custom',
      'custom',
      'custom',
      'custom',
      'page_clocks',
    ]);
    const custom = sections.filter((section) => section.kind === 'custom') as unknown as { image_url: string | null; blocks: { kind: string }[] }[];
    expect(custom.map((section) => section.blocks.map((block) => block.kind))).toEqual([
      ['documents', 'documents'],
      ['documents', 'maps'],
      ['session_zero'],
      ['clocks'],
    ]);
    expect(custom[0].image_url).toBe('/demo/mirai.webp');
    expect(sections.every((section) => !section.can_edit)).toBe(true);
    expect((await get('/rooms/demo/sections/demo-page_maps')).status).toBe(404);
  });

  describe('Clocks (spec 61 Decision 30)', () => {
    type RawClock = { id: string; name: string; consequence: string | null; can_mark: boolean };

    it('lets the Master mark them and see the consequence; a Player neither', async () => {
      const master = (await get('/rooms/demo/clocks')).body as RawClock[];
      const marco = (await get('/rooms/demo/clocks', MARCO_ID)).body as RawClock[];
      expect(master).toHaveLength(5);
      expect(master.every((clock) => clock.can_mark)).toBe(true);
      expect(master.some((clock) => clock.consequence)).toBe(true);
      expect(marco.every((clock) => !clock.can_mark && clock.consequence === null)).toBe(true);
    });

    it('answers one clock and its empty history, else 404', async () => {
      const [first] = (await get('/rooms/demo/clocks')).body as RawClock[];
      expect(((await get(`/rooms/demo/clocks/${first.id}`)).body as RawClock).name).toBe(first.name);
      expect((await get(`/rooms/demo/clocks/${first.id}/history`)).body).toEqual({ entries: [], next_before: null });
      expect((await get(`/rooms/demo/clocks/${first.id}/marks`)).status).toBe(404);
      expect((await get('/rooms/demo/clocks/nope')).status).toBe(404);
    });

    it('answers the rules and the groups', async () => {
      expect(((await get('/rooms/demo/clock-rules')).body as { mark_kinds: unknown[] }).mark_kinds).toHaveLength(2);
      expect(((await get('/rooms/demo/clock-groups')).body as { mode: string }[]).map((group) => group.mode)).toEqual([
        'race',
        'turn',
      ]);
      expect((await get('/rooms/demo/clock-rules/labels')).status).toBe(404);
      expect((await get('/rooms/demo/clock-groups/x')).status).toBe(404);
    });
  });

  it('lists every Document for the Master and the characters a Player plays', async () => {
    const master = (await get('/rooms/demo/characters/mine')).body as { document_id: string }[];
    expect(master.map((c) => c.document_id)).toEqual(expect.arrayContaining([JUN, COLLECTOR]));
    expect((await get('/rooms/demo/characters/mine', MARCO_ID)).body).toEqual([
      expect.objectContaining({ document_id: JUN, name: 'Jun Takeda', image_url: '/demo/jun.webp', played_by: MARCO_ID }),
    ]);
  });

  describe('Documents', () => {
    it('shows the Master everything and a Player only what is shown to them', async () => {
      const master = ids((await get('/rooms/demo/documents')).body);
      const marco = ids((await get('/rooms/demo/documents', MARCO_ID)).body);
      const giulia = ids((await get('/rooms/demo/documents', GIULIA_ID)).body);

      expect(master).toEqual(expect.arrayContaining([COLLECTOR, KISSA]));
      expect(marco).not.toContain(COLLECTOR);
      expect(marco).toContain(KISSA);
      expect(giulia).not.toContain(KISSA);
      expect((await get('/rooms/demo/documents')).body[0]).toMatchObject({ unread_count: 0 });
    });

    it('answers a Document with the Notes the viewer sees', async () => {
      const master = (await get(`/rooms/demo/documents/${MIRAI}`)).body;
      const marco = (await get(`/rooms/demo/documents/${MIRAI}`, MARCO_ID)).body;
      const giulia = (await get(`/rooms/demo/documents/${YUI}`, GIULIA_ID)).body;

      expect(master.notes).toHaveLength(2);
      expect(master.notes[0]).toMatchObject({ position: 0, can_edit: true, relational_link: true });
      expect(marco.notes).toHaveLength(1);
      expect(marco.notes[0].can_edit).toBe(false);
      expect(giulia.notes[0]).toMatchObject({ visibility: 'selective', can_edit: true });
      expect((await get(`/rooms/demo/documents/${YUI}`, MARCO_ID)).body.notes).toEqual([]);
      expect((await get(`/rooms/demo/documents/${COLLECTOR}`, MARCO_ID)).status).toBe(404);
      expect((await get(`/rooms/demo/documents/${uid(999)}`)).status).toBe(404);
    });

    it('answers the Comments the viewer sees', async () => {
      const master = (await get(`/rooms/demo/documents/${NIGHT}/comments`)).body;
      const marco = (await get(`/rooms/demo/documents/${NIGHT}/comments`, MARCO_ID)).body;

      expect(master).toHaveLength(3);
      expect(marco).toHaveLength(2);
      expect(marco[0]).toMatchObject({ can_edit: true, can_pin: false, reactions: [{ emoji: '👀', count: 2, reacted_by_me: false }] });
      expect(marco[1]).toMatchObject({ parent_id: uid(401), parent_hidden: false, reactions: [{ reacted_by_me: true }] });
      expect((await get(`/rooms/demo/documents/${NIGHT}/comments/x`)).status).toBe(404);
    });

    it('answers where a Document is mentioned', async () => {
      const groups = (await get(`/rooms/demo/documents/${LEDGER}/backlinks`)).body;
      const kinds = groups.flatMap((group: { mentions: { kind: string }[] }) => group.mentions.map((m) => m.kind));

      expect(kinds).toEqual(expect.arrayContaining(['description', 'note', 'comment']));
      for (const group of groups) {
        for (const mention of group.mentions) expect(mention.excerpt).not.toContain('](doc:');
      }
      const forMarco = (await get(`/rooms/demo/documents/${LEDGER}/backlinks`, MARCO_ID)).body;
      expect(forMarco.length).toBeLessThan(groups.length);
    });

    it('answers the version history to the Master and suggestions as empty', async () => {
      const versions = (await get(`/rooms/demo/documents/${MIRAI}/versions`)).body;
      expect(versions.map((version: { id: string }) => version.id)).toEqual([uid(802), uid(801)]);
      expect(versions[0]).not.toHaveProperty('description');
      const newest = (await get(`/rooms/demo/documents/${MIRAI}/versions/${uid(802)}`)).body;
      expect(newest).toMatchObject({ subtitle: expect.any(String), notes: [expect.objectContaining({ title: expect.any(String) })] });
      expect((await get(`/rooms/demo/documents/${MIRAI}/versions/${uid(801)}`)).body.notes).toEqual([]);
      expect((await get(`/rooms/demo/documents/${MIRAI}/versions/1`)).status).toBe(404);
      expect((await get(`/rooms/demo/documents/${MIRAI}/versions`, MARCO_ID)).body).toEqual([]);
      expect((await get(`/rooms/demo/documents/${LOBN}/versions`)).body).toEqual([]);
      expect((await get(`/rooms/demo/documents/${MIRAI}/mention-suggestions`)).body).toEqual({ sources: [] });
      expect(await get(`/rooms/demo/documents/${MIRAI}/linked-map`)).toMatchObject({ status: 200, body: null });
      expect((await get(`/rooms/demo/documents/${MIRAI}/linked-map/x`)).status).toBe(404);
      expect((await get(`/rooms/demo/documents/${MIRAI}/files`)).status).toBe(404);
    });

    it('gives Documents their image', async () => {
      const doc = (await get(`/rooms/demo/documents/${MIRAI}`)).body;
      expect(doc.images).toEqual([expect.objectContaining({ url: '/demo/mirai.webp', is_favorite: true })]);
      expect((await get(`/rooms/demo/documents/${uid(210)}`)).body.images).toEqual([]);
    });

    it('draws a live mention map around the Document', async () => {
      const map = (await get(`/rooms/demo/documents/${MIRAI}/mention-map`)).body;

      expect(map).toMatchObject({ document_id: MIRAI, depth: 1, can_manage: true, documents_left_out: 0 });
      expect(map.cards[0]).toMatchObject({ document_id: MIRAI, x: 0, y: 0, size: 'large' });
      const linked = map.cards.map((card: { document_id: string }) => card.document_id);
      expect(linked).toEqual(expect.arrayContaining([LOBN, LEDGER]));
      expect(map.arrows.length).toBeGreaterThan(0);
      expect((await get(`/rooms/demo/documents/${MIRAI}/mention-map`, MARCO_ID)).body.can_manage).toBe(false);
      expect((await get(`/rooms/demo/documents/${MIRAI}/mention-map/preview`)).status).toBe(404);
    });

    it('has no mention map for a Document tied to nothing the viewer sees', async () => {
      const answers = await Promise.all(
        demoData('it').documents.map(async (doc) => await get(`/rooms/demo/documents/${doc.id}/mention-map`, GIULIA_ID)),
      );
      // `null`, as the API answers, not a 404.
      expect(answers).toContainEqual(expect.objectContaining({ status: 200, body: null }));
    });
  });

  describe('search', () => {
    it('finds Documents, Notes, Comments and Tags the viewer sees', async () => {
      const result = (await get('/rooms/demo/search?q=Registro&limit=20')).body;

      expect(result.documents.items.map((hit: { id: string }) => hit.id)).toContain(LEDGER);
      expect(result.notes.items.length).toBeGreaterThan(0);
      expect(result.comments.items.length).toBeGreaterThan(0);
      expect(result.documents.has_more).toBe(false);
      expect((await get('/rooms/demo/search?q=corte')).body.tags.items[0]).toMatchObject({ kind: 'tag', title: { highlights: [[3, 8]] } });
      expect((await get('/rooms/demo/search?q=legami')).body.notes.items[0].title.highlights).toEqual([[0, 6]]);
    });

    it('filters by kind and Tag and limits each group', async () => {
      const notesOnly = (await get('/rooms/demo/search?q=a&kind=note')).body;
      expect(notesOnly.documents.items).toEqual([]);
      expect(notesOnly.notes.items.length).toBeGreaterThan(0);

      const limited = (await get('/rooms/demo/search?q=a&limit=1')).body;
      expect(limited.documents).toMatchObject({ items: [expect.anything()], has_more: true });

      const tagged = (await get(`/rooms/demo/search?q=a&tag=${uid(102)}`)).body;
      expect(tagged.documents.items.map((hit: { id: string }) => hit.id).sort()).toEqual([JUN, YUI]);
    });

    it('finds nothing without a query, nor what the viewer cannot see', async () => {
      expect((await get('/rooms/demo/search')).body.documents.items).toEqual([]);
      expect((await get('/rooms/demo/search?q=Collezionista', MARCO_ID)).body.documents.items).toEqual([]);
    });
  });

  describe('the Glossary (ticket #555)', () => {
    it('lists the sample terms by term, in the API shape, with the Master managing them', async () => {
      const { status, body } = await get('/rooms/demo/glossary');

      expect(status).toBe(200);
      expect(body.map((entry: Json) => entry.term)).toEqual(['Corte Silenziosa', 'Favore', 'Gente della notte', 'Masquerade', 'Ultima pagina']);
      expect(body.find((entry: Json) => entry.id === TERM.court)).toEqual({
        id: TERM.court,
        term: 'Corte Silenziosa',
        aliases: ['la Corte'],
        definition: expect.stringContaining('Ikebukuro'),
        visibility: 'room',
        selective_user_ids: [],
        highlight: true,
        tag_ids: [uid(107)],
        documents: [
          { id: PARK, name: 'Il parco di Ikebukuro' },
          { id: COLLECTOR, name: 'La Collezionista' },
        ],
        created_at: expect.any(String),
        updated_at: expect.any(String),
        can_edit: true,
        can_delete: true,
      });
      expect(body.find((entry: Json) => entry.id === TERM.lastPage)).toMatchObject({ visibility: 'master' });
    });

    it.each([MARCO_ID, GIULIA_ID])('hides the Master only term and linked Document from a Player: %s', async (player) => {
      const { body } = await get('/rooms/demo/glossary', player);

      expect(ids(body)).toEqual([TERM.court, TERM.favour, TERM.nightFolk, TERM.masquerade]);
      // VR-10: a linked Document the Player can't see is left out.
      expect(body[0].documents).toEqual([{ id: PARK, name: 'Il parco di Ikebukuro' }]);
      expect(body.every((entry: Json) => !entry.can_edit && !entry.can_delete)).toBe(true);
      expect(JSON.stringify(body)).not.toContain('Ultima pagina');
    });

    it.each([
      ['it', ['Favore', 'Gente della notte', 'Masquerade', 'Corte Silenziosa', 'Ultima pagina']],
      ['en', ['Favour', 'Night-folk', 'Masquerade', 'Quiet Court', 'Last page']],
      ['de', ['Favour', 'Night-folk', 'Masquerade', 'Quiet Court', 'Last page']],
    ])('has the terms in every language demoData builds: %s', (language, terms) => {
      const glossary = demoData(language).glossary;

      expect(glossary.map((entry) => entry.term)).toEqual(terms);
      expect(glossary.every((entry) => entry.definition.length > 0)).toBe(true);
      expect(glossary.filter((entry) => entry.visibility === 'master').map((entry) => entry.id)).toEqual([TERM.lastPage]);
    });

    it('answers only the list: no other Glossary route is read', async () => {
      expect((await get(`/rooms/demo/glossary/${TERM.favour}`)).status).toBe(404);
    });

    it('finds terms in the search, by term, alias or definition, with the Glossary filter', async () => {
      const byTerm = (await get('/rooms/demo/search?q=masq&kind=glossary')).body;
      expect(byTerm.glossary).toEqual({
        items: [
          {
            kind: 'glossary',
            id: TERM.masquerade,
            document_id: null,
            document_name: null,
            title: { text: 'Masquerade', highlights: [[0, 4]] },
            excerpt: null,
          },
        ],
        has_more: false,
      });
      expect(byTerm.documents.items).toEqual([]);

      // An alias: the term is the title, unmarked.
      expect((await get('/rooms/demo/search?q=favori')).body.glossary.items).toContainEqual(
        expect.objectContaining({ id: TERM.favour, title: { text: 'Favore', highlights: [] } }),
      );
      // The definition, shown as read: the mention as the Document's name.
      const byText = (await get('/rooms/demo/search?q=valuta')).body.glossary.items;
      expect(ids(byText)).toEqual([TERM.favour]);
      expect(byText[0].excerpt.text).toContain('Il Registro dei Favori');
      expect(byText[0].excerpt.text).not.toContain('(doc:');
    });

    it('filters the terms found by kind and Tag, and limits them', async () => {
      expect((await get('/rooms/demo/search?q=a&kind=note')).body.glossary.items).toEqual([]);
      expect(ids((await get(`/rooms/demo/search?q=a&tag=${uid(107)}`)).body.glossary.items)).toEqual([TERM.court]);
      expect((await get('/rooms/demo/search?q=a&limit=1')).body.glossary).toMatchObject({ items: [expect.anything()], has_more: true });
      expect((await get('/rooms/demo/search')).body.glossary).toEqual({ items: [], has_more: false });
    });

    it('never finds the Master only term for a Player', async () => {
      expect(ids((await get('/rooms/demo/search?q=ultima pagina')).body.glossary.items)).toEqual([TERM.lastPage]);
      for (const player of [MARCO_ID, GIULIA_ID]) {
        expect((await get('/rooms/demo/search?q=ultima pagina', player)).body.glossary.items).toEqual([]);
        expect((await get('/rooms/demo/search?q=scadere&kind=glossary', player)).body.glossary.items).toEqual([]);
      }
    });

    it('refuses creating, editing and deleting a term with the read-only notice', async () => {
      for (const [path, method] of [
        ['/rooms/demo/glossary', 'POST'],
        [`/rooms/demo/glossary/${TERM.favour}`, 'PATCH'],
        [`/rooms/demo/glossary/${TERM.favour}`, 'DELETE'],
      ]) {
        const response = demoFetch(path, method, null);

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ detail: i18n.t('demo.readOnly') });
      }
      expect((await get('/rooms/demo/glossary')).body).toHaveLength(5);
    });
  });

  describe('maps', () => {
    it('lists the maps with the Documents the viewer sees', async () => {
      const master = (await get('/rooms/demo/maps')).body;
      const marco = (await get('/rooms/demo/maps', MARCO_ID)).body;

      expect(ids(master)).toEqual([FREE_MAP, GEO_MAP]);
      expect(master[0]).toMatchObject({ document_count: 5, can_edit: true });
      expect(master[0]).not.toHaveProperty('cards');
      expect(marco[0]).toMatchObject({ document_count: 4, can_edit: false });
    });

    it('gives the free map a color legend and the Room no presets (spec 68)', async () => {
      const map = (await get(`/rooms/demo/maps/${FREE_MAP}`)).body;
      expect(Object.keys(map.color_legend)).toEqual(['red', 'green', 'blue']);
      expect(map.legend_preset).toBeNull();
      expect((await get('/rooms/demo/map-legend-presets')).body).toEqual([]);
      expect((await get('/rooms/demo/map-legend-presets/some')).status).toBe(404);
    });

    it('leaves the hidden cards and their arrows off a free map', async () => {
      const master = (await get(`/rooms/demo/maps/${FREE_MAP}`)).body;
      const marco = (await get(`/rooms/demo/maps/${FREE_MAP}`, MARCO_ID)).body;

      expect(master.cards).toHaveLength(6);
      expect(master.arrows).toHaveLength(5);
      expect(master.cards[0].document).toMatchObject({ id: LEDGER, image: null });
      expect(master.cards[5]).toMatchObject({ document_id: null, document: null });
      expect(marco.cards).toHaveLength(5);
      expect(marco.arrows).toHaveLength(4);
    });

    it('answers a geographic map with its content apart', async () => {
      const summary = (await get(`/rooms/demo/maps/${GEO_MAP}`)).body;
      const master = (await get(`/rooms/demo/maps/${GEO_MAP}/geo`)).body;
      const giulia = (await get(`/rooms/demo/maps/${GEO_MAP}/geo`, GIULIA_ID)).body;

      expect(summary).toMatchObject({ kind: 'geographic', cards: [], groups: [], arrows: [] });
      expect(master.pins).toHaveLength(5);
      expect(master.areas[0].document).toBeNull();
      expect(master.background_url).toBe('/demo/marunouchi.webp');
      // Its names at the medium size for everyone (ticket #543).
      expect([summary.label_size, master.label_size, giulia.label_size]).toEqual(['medium', 'medium', 'medium']);
      expect(master.links).toHaveLength(2);
      expect(giulia.pins).toHaveLength(3);
      expect(giulia.links).toHaveLength(1);
    });

    it('answers 404 for anything else', async () => {
      expect((await get(`/rooms/demo/maps/${uid(999)}`)).status).toBe(404);
      expect((await get(`/rooms/demo/maps/${FREE_MAP}/geo`)).status).toBe(404);
      expect((await get(`/rooms/demo/maps/${GEO_MAP}/other`)).status).toBe(404);
    });
  });

  // Ticket #450: the Master's quick access list; a preview as a Player sees none.
  describe('bookmarks', () => {
    const PARK = uid(208);

    it("gives the Master their own groups and bookmarks, in display order", async () => {
      const { status, body } = await get('/rooms/demo/bookmarks');
      expect(status).toBe(200);
      expect(body.groups.map((group: Json) => group.name)).toEqual(['Il cast', 'Stasera']);
      expect(body.bookmarks.map((b: Json) => b.document_id ?? b.map_id)).toEqual([MIRAI, LOBN, COLLECTOR, REDDOOR, LEDGER, GEO_MAP, PARK]);
      expect(body.bookmarks[0]).toEqual({
        id: uid(911),
        document_id: MIRAI,
        group_id: uid(901),
        in_spotlight: false,
        is_new: false,
        name: 'Hoshino Mirai',
        subtitle: 'Il volto perfetto',
        tag_ids: [uid(101), uid(106)],
        image_url: '/demo/mirai.webp',
      });
    });

    // Ticket #467, AC11: the sample list holds a map, in either language.
    it("lists the geographic map's bookmark with its kind and name, and leaves out a map that is gone", async () => {
      const row = (await get('/rooms/demo/bookmarks')).body.bookmarks.find((b: Json) => b.map_id === GEO_MAP);
      expect(row).toEqual({
        id: uid(917),
        document_id: null,
        map_id: GEO_MAP,
        map_kind: 'geographic',
        group_id: uid(902),
        in_spotlight: false,
        is_new: false,
        name: 'Tokyo di notte',
        subtitle: null,
        tag_ids: [],
        image_url: null,
      });
      expect(demoData('en').bookmarks.find((b) => b.map_id === GEO_MAP)).toBeDefined();
      expect(demoData('en').maps.find((map) => map.id === GEO_MAP)!.name).toBe('Tokyo by night');

      const bookmarks = demoData('it').bookmarks;
      bookmarks.push({ id: 'gone', user_id: bookmarks[0].user_id, document_id: null, map_id: 'gone', group_id: null, spotlight: false, is_new: false });
      try {
        expect((await get('/rooms/demo/bookmarks')).body.bookmarks.map((b: Json) => b.id)).not.toContain('gone');
      } finally {
        bookmarks.pop();
      }
    });

    it("lets only the Master read whom to spotlight a map for", async () => {
      expect((await get(`/rooms/demo/maps/${GEO_MAP}/spotlight`)).body).toEqual({
        players: [
          { user_id: MARCO_ID, sees_document: true },
          { user_id: GIULIA_ID, sees_document: true },
        ],
      });
      const map = demoData('it').maps.find((candidate) => candidate.id === FREE_MAP)!;
      map.visibility = 'master';
      try {
        expect((await get(`/rooms/demo/maps/${FREE_MAP}/spotlight`)).body.players.map((p: Json) => p.sees_document)).toEqual([false, false]);
      } finally {
        map.visibility = 'room';
      }
      expect((await get(`/rooms/demo/maps/${GEO_MAP}/spotlight`, MARCO_ID)).status).toBe(403);
      expect((await get(`/rooms/demo/maps/${GEO_MAP}/spotlight/more`)).status).toBe(404);
    });

    // Security review of #450: bookmarks are private, so a preview as a Player
    // shows an empty list, as the API does under X-View-As.
    it('answers an empty list while previewing as a Player', async () => {
      for (const player of [MARCO_ID, GIULIA_ID]) {
        expect(await get('/rooms/demo/bookmarks', player)).toEqual({ status: 200, body: { groups: [], bookmarks: [] } });
      }
    });

    it('lets only the Master read whom to spotlight a Document for', async () => {
      const { body } = await get(`/rooms/demo/documents/${COLLECTOR}/spotlight`);
      expect(body).toEqual({
        players: [
          { user_id: MARCO_ID, sees_document: false },
          { user_id: GIULIA_ID, sees_document: false },
        ],
      });
      expect((await get(`/rooms/demo/documents/${KISSA}/spotlight`)).body.players).toEqual([
        { user_id: MARCO_ID, sees_document: true },
        { user_id: GIULIA_ID, sees_document: false },
      ]);
      expect((await get(`/rooms/demo/documents/${MIRAI}/spotlight`, MARCO_ID)).status).toBe(403);
      expect((await get(`/rooms/demo/documents/${MIRAI}/spotlight/more`)).status).toBe(404);
      expect((await get('/rooms/demo/bookmarks/more')).status).toBe(404);
    });
  });

  // Ticket #494, AC10: the name generator answers from a fixed sample, no backend call.
  describe('name generator', () => {
    const path = (query: string) => `/rooms/demo/name-generator?${query}`;

    it('gives six distinct names of the chosen culture, gender and form', async () => {
      const { status, body } = await get(path('culture=italian&gender=female&full=true&latin=true'));
      expect(status).toBe(200);
      expect(body.names).toHaveLength(6);
      expect(new Set(body.names).size).toBe(6);
      expect(body.names.every((name: string) => DEMO_NAMES.italian.names.fullFemale.includes(name))).toBe(true);

      const first = await get(path('culture=german&gender=male&full=false'));
      expect(first.body.names.every((name: string) => DEMO_NAMES.german.names.male.includes(name))).toBe(true);
    });

    it('mixes female and male names for any gender, also to Players', async () => {
      const { body } = await get(path('culture=french&gender=any&full=false'), MARCO_ID);
      const sample = DEMO_NAMES.french.names;
      expect(body.names.every((name: string) => [...sample.female, ...sample.male].includes(name))).toBe(true);
    });

    it('answers in the original script when asked, Latin letters by default', async () => {
      const original = await get(path('culture=japanese&gender=female&full=true&latin=false'));
      expect(original.body.names.every((name: string) => DEMO_NAMES.japanese.original!.fullFemale.includes(name))).toBe(true);
      const latin = await get(path('culture=russian'));
      expect(latin.body.names.every((name: string) => /^[A-Za-z' -]+$/.test(name))).toBe(true);
      // #537 AC7: Korean in both scripts, "Kim Min-jun" in Latin letters and Hangul as before.
      const korean = await get(path('culture=korean&gender=male&full=true'));
      expect(korean.body.names).toHaveLength(6);
      expect(korean.body.names.every((name: string) => /^[A-Z][a-z]+ [A-Z][a-z]*-[a-z]+$/.test(name))).toBe(true);
      const hangul = await get(path('culture=korean&gender=male&full=true&latin=false'));
      expect(hangul.body.names).toHaveLength(6);
      expect(hangul.body.names.every((name: string) => /^[\uAC00-\uD7A3]{3}$/.test(name))).toBe(true);
      // Arabic has one script only: `latin=false` changes nothing.
      const arabic = await get(path('culture=arabic&latin=false&full=false'));
      expect(arabic.body.names.every((name: string) => [...DEMO_NAMES.arabic.names.female, ...DEMO_NAMES.arabic.names.male].includes(name))).toBe(true);
    });

    it('refuses a value outside the closed lists, as the API does', async () => {
      expect((await get(path('culture=klingon'))).status).toBe(422);
      expect((await get(path('gender=female'))).status).toBe(422);
      expect((await get(path('culture=italian&gender=other'))).status).toBe(422);
      expect((await get('/rooms/demo/name-generator/more?culture=italian')).status).toBe(404);
    });

    // Ticket #496, AC9 and AC11: the new nationalities answer with no backend, and the
    // romanized Japanese and Chinese full names put the family name first.
    it('answers for the new nationalities, the family name first in Latin letters', async () => {
      const georgian = await get(path('culture=georgian&gender=female&full=true&latin=false'));
      expect(georgian.body.names.every((name: string) => DEMO_NAMES.georgian.original!.fullFemale.includes(name))).toBe(true);
      const latin = await get(path('culture=georgian&gender=female'));
      expect(latin.body.names.every((name: string) => /^[A-Za-z -]+$/.test(name))).toBe(true);
      expect((await get(path('culture=new_zealander'))).body.names).toHaveLength(6);
      expect(DEMO_NAMES.japanese.names.fullFemale[0]).toBe('Yamada Mikako');
      expect(DEMO_NAMES.chinese.names.fullMale.every((name) => !name.includes(' ') || name.split(' ').length === 2)).toBe(true);
    });

    it('has a sample for every culture of the picker', () => {
      for (const culture of NAME_CULTURES) {
        const entry = DEMO_NAMES[culture.id];
        expect(entry.names.fullFemale.length).toBeGreaterThanOrEqual(6);
        expect(entry.original !== undefined).toBe(culture.script === 'both');
      }
    });
  });

  describe('writes', () => {
    it('answers a Document visit without storing it', async () => {
      const response = demoFetch(`/rooms/demo/documents/${MIRAI}/read`, 'POST', null);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ revealed: { document: false } });
    });

    it('refuses every other write with the read-only notice', async () => {
      for (const [path, method] of [
        ['/rooms', 'POST'],
        [`/rooms/demo/documents/${MIRAI}`, 'PATCH'],
        [`/rooms/demo/documents/${MIRAI}`, 'DELETE'],
        // Ticket #450: bookmarks and the spotlight are writes like the others.
        ['/rooms/demo/bookmarks', 'POST'],
        [`/rooms/demo/bookmarks/${uid(911)}`, 'PATCH'],
        [`/rooms/demo/bookmarks/${uid(911)}`, 'DELETE'],
        ['/rooms/demo/bookmarks/groups', 'POST'],
        ['/rooms/demo/bookmarks/groups/order', 'PUT'],
        [`/rooms/demo/documents/${MIRAI}/spotlight`, 'POST'],
        [`/rooms/demo/maps/${GEO_MAP}/spotlight`, 'POST'],
      ]) {
        const response = demoFetch(path, method, null);
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ detail: 'La demo è in sola lettura: accedi per creare la tua Stanza.' });
      }
    });
  });
});
