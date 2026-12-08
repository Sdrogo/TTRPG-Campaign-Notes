import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PostAsPicker } from '../../../components/comments/PostAsPicker';
import { pushRecentPostAs } from '../../../lib/postAs';
import { character } from '../../fixtures';
import { matchMediaQueries } from '../../media';
import { renderWithProviders } from '../../utils';
import type { Character } from '../../../types/character';
import type { Member } from '../../../types/member';
import type { Tag } from '../../../types/tag';

const me: Member = {
  userId: 'user-1',
  role: 'master',
  isAdmin: false,
  email: 'master@example.com',
  displayName: 'Master',
  pronouns: null,
  bio: null,
  avatarUrl: null,
};
const player: Member = { ...me, userId: 'user-2', role: 'player', displayName: 'Giulia' };

const tags: Tag[] = [
  { id: 'npc', name: 'NPC', category: null, mainPosition: 0 },
  { id: 'place', name: 'Luogo', category: null, mainPosition: 1 },
  { id: 'empty', name: 'Fazione', category: null, mainPosition: 2 },
];

const aria = character({ documentId: 'aria', name: 'Aria', playedBy: 'user-2', subtitle: 'Ladra' });
const kaito = character({
  documentId: 'kaito',
  name: 'Kaito',
  subtitle: 'Fixer di Neo-Kyoto',
  tagIds: ['npc'],
  imageUrl: 'http://img/kaito.webp',
});
const secret = character({
  documentId: 'secret',
  name: 'Ombra',
  visibility: 'master',
  tagIds: ['gone', 'npc'],
});
// Enough Documents for the large picker (spec 88 Decision 7).
const many: Character[] = [
  aria,
  kaito,
  secret,
  ...['Bar', 'Città Alta', 'Dock', 'Emporio'].map((name, i) =>
    character({ documentId: `place-${i}`, name, tagIds: ['place'] }),
  ),
];

function render(characters: Character[], props: Partial<Parameters<typeof PostAsPicker>[0]> = {}) {
  const onChange = vi.fn();
  renderWithProviders(
    <PostAsPicker
      roomId="room-1"
      characters={characters}
      value={null}
      onChange={onChange}
      members={[me, player]}
      currentUserId="user-1"
      {...props}
    />,
  );
  return { onChange, user: userEvent.setup() };
}

const open = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: /^Scrivi come/ }));
const optionNames = () =>
  screen.getAllByRole('option').map((option) => option.textContent ?? '');

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
  localStorage.clear();
});

describe('PostAsPicker, few entries', () => {
  it('shows who writes and opens a small plain list, you first then A-Z', async () => {
    const { user } = render([kaito, aria]);

    expect(screen.getByRole('button', { name: 'Scrivi come: Master' })).toBeInTheDocument();
    await open(user);

    expect(screen.queryByRole('textbox', { name: 'Cerca chi scrive' })).not.toBeInTheDocument();
    expect(optionNames()).toEqual([
      expect.stringContaining('Master'),
      expect.stringContaining('Aria'),
      expect.stringContaining('Kaito'),
    ]);
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Interpretato da Giulia · Ladra')).toBeInTheDocument();
  });

  it('picks with a click and closes', async () => {
    const { onChange, user } = render([kaito, aria]);
    await open(user);

    await user.click(screen.getByRole('option', { name: /Kaito/ }));

    expect(onChange).toHaveBeenCalledWith('kaito');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('moves with the arrows and picks with Enter, yourself included', async () => {
    const { onChange, user } = render([kaito, aria], { value: 'aria' });
    expect(screen.getByRole('button', { name: 'Scrivi come: Aria' })).toBeInTheDocument();
    await open(user);

    const list = screen.getByRole('listbox');
    list.focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('aria');

    // Other keys do nothing; Enter on the first entry writes as yourself.
    await open(user);
    screen.getByRole('listbox').focus();
    await user.keyboard('{ArrowUp}{ArrowDown}a{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('closes on a second click of the chip', async () => {
    const { user } = render([aria]);
    await open(user);
    await open(user);

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('PostAsPicker, the whole Room', () => {
  it('lists you, recent, mentioned and A-Z, with a preview of the active entry', async () => {
    pushRecentPostAs('room-1', 'kaito');
    const { user } = render(many, { mainTags: tags, mentionedIds: ['aria', 'nobody'] });
    await open(user);

    expect(screen.getByRole('textbox', { name: 'Cerca chi scrive' })).toBeInTheDocument();
    const groups = screen.getAllByRole('group');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Scrivi come',
      'Recenti',
      'Citati in questo Documento',
      'Tutti, dalla A alla Z',
    ]);
    expect(within(groups[1]).getByText('Kaito')).toBeInTheDocument();
    expect(within(groups[2]).getByText('Aria')).toBeInTheDocument();
    expect(screen.getByText(/Invio per confermare/)).toBeInTheDocument();
    // The preview starts on you.
    const preview = screen.getByTestId('post-as-preview');
    expect(within(preview).getByText('Master')).toBeInTheDocument();
    expect(within(preview).getByText('Te stesso')).toBeInTheDocument();
  });

  it('previews what the mouse is on, and warns about a Document not all see', async () => {
    const { user } = render(many, { mainTags: tags });
    await open(user);

    await user.hover(screen.getByRole('option', { name: /Kaito/ }));
    let preview = screen.getByTestId('post-as-preview');
    expect(within(preview).getByRole('img', { name: 'Kaito' })).toHaveAttribute(
      'src',
      'http://img/kaito.webp',
    );
    expect(within(preview).getByText('Fixer di Neo-Kyoto')).toBeInTheDocument();
    expect(within(preview).getByText('NPC')).toBeInTheDocument();
    expect(within(preview).queryByText(/Non tutti i membri/)).not.toBeInTheDocument();

    await user.hover(screen.getByRole('option', { name: /Ombra/ }));
    preview = screen.getByTestId('post-as-preview');
    expect(within(preview).getByText(/leggerà il commento come scritto da Master/)).toBeInTheDocument();

    await user.hover(screen.getByRole('option', { name: /Aria/ }));
    preview = screen.getByTestId('post-as-preview');
    expect(within(preview).getByText('Interpretato da Giulia')).toBeInTheDocument();
    expect(within(preview).getByText('Ladra')).toBeInTheDocument();
  });

  it('searches by name or subtitle, highlights it, and says when nothing matches', async () => {
    const { onChange, user } = render(many, { mainTags: tags });
    await open(user);
    const search = screen.getByRole('textbox', { name: 'Cerca chi scrive' });

    await user.type(search, 'neo');
    expect(optionNames()).toEqual([expect.stringContaining('Kaito')]);
    expect(screen.getByText('Neo').tagName).toBe('MARK');
    expect(screen.getByText('1')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'citta');
    expect(screen.getByText('Città').tagName).toBe('MARK');

    await user.clear(search);
    await user.type(search, 'zzz');
    expect(screen.getByText('Nessun Documento trovato')).toBeInTheDocument();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(onChange).not.toHaveBeenCalled();

    await user.clear(search);
    await user.type(search, 'a');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith(expect.any(String));
  });

  it('filters by a Main Tag, counting each, and lets go of it', async () => {
    const { user } = render(many, { mainTags: tags });
    await open(user);

    // A Main Tag nobody carries is not offered.
    expect(screen.queryByRole('button', { name: /Fazione/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Tutti7$/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /^NPC2$/ }));

    expect(optionNames()).toEqual([expect.stringContaining('Kaito'), expect.stringContaining('Ombra')]);
    expect(screen.getByRole('button', { name: /^NPC2$/ })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /^NPC2$/ }));
    expect(optionNames()).toHaveLength(8);
    await user.click(screen.getByRole('button', { name: /^Luogo4$/ }));
    await user.click(screen.getByRole('button', { name: /^Tutti7$/ }));
    expect(optionNames()).toHaveLength(8);
  });

  it('shows no chips without Main Tags', async () => {
    const { user } = render(many);
    await open(user);

    expect(screen.queryByRole('button', { name: /^Tutti/ })).not.toBeInTheDocument();
  });

  it('opens as a bottom sheet on a phone, without the preview', async () => {
    restore = matchMediaQueries(['(max-width: 48em)']);
    const { onChange, user } = render(many, { mainTags: tags });
    await open(user);

    expect(await screen.findByRole('dialog', { name: 'Scrivi come' })).toBeInTheDocument();
    expect(screen.queryByTestId('post-as-preview')).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Bar/ }));
    expect(onChange).toHaveBeenCalledWith('place-0');
  });

  it('opens a short sheet on a phone with few entries, closing on Escape', async () => {
    restore = matchMediaQueries(['(max-width: 48em)']);
    const { user } = render([aria]);
    await open(user);

    expect(await screen.findByRole('dialog', { name: 'Scrivi come' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
