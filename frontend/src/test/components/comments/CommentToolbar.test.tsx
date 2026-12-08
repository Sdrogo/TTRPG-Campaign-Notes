import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_COMMENT_FILTERS } from '../../../lib/comments';
import { renderWithProviders } from '../../utils';
import { CommentToolbar } from '../../../components/comments/CommentToolbar';
import type { CommentFilters } from '../../../types/comment';

const authorOptions = [
  { value: 'user-1', label: 'Giocatore' },
  { value: 'user-2', label: 'Master' },
];

function render(filters: Partial<CommentFilters> = {}) {
  const onChange = vi.fn();
  renderWithProviders(
    <CommentToolbar
      filters={{ ...DEFAULT_COMMENT_FILTERS, ...filters }}
      onChange={onChange}
      authorOptions={authorOptions}
    />,
  );
  return { onChange, user: userEvent.setup() };
}

// Authors, visibility and "hide deleted" sit behind "Filtri" (spec 88_3).
async function openFilters(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Filtri/ }));
}

describe('CommentToolbar', () => {
  it('counts the filters that are on, not the query or the sort', () => {
    render({ query: 'x', sort: 'oldest', authorId: 'user-2', visibility: 'master', hideDeleted: true });

    expect(screen.getByRole('button', { name: /Filtri/ })).toHaveTextContent('3');
  });

  it('shows no count while no filter is on', () => {
    render({ query: 'x' });

    expect(screen.getByRole('button', { name: /Filtri/ })).toHaveTextContent(/^Filtri$/);
  });

  it('offers the sort inside Filtri too, for a phone', async () => {
    const { onChange, user } = render();
    await openFilters(user);

    const sorts = screen.getAllByRole('combobox', { name: 'Ordina commenti', hidden: true });
    expect(sorts).toHaveLength(2);
    await user.click(sorts[1]);
    await user.click(screen.getAllByText('Per autore').at(-1)!);

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, sort: 'author' });
  });

  it('reports a search query', async () => {
    const { onChange, user } = render();

    await user.type(screen.getByLabelText('Cerca nei commenti'), 's');

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, query: 's' });
  });

  it('reports a sort change', async () => {
    const { onChange, user } = render();

    await user.click(screen.getByRole('combobox', { name: 'Ordina commenti' }));
    await user.click(screen.getByText('Meno recenti'));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, sort: 'oldest' });
  });

  it('reports an author filter', async () => {
    const { onChange, user } = render();
    await openFilters(user);

    await user.click(screen.getByRole('combobox', { name: 'Filtra per autore' }));
    await user.click(screen.getByText('Master'));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, authorId: 'user-2' });
  });

  it('reports a visibility filter', async () => {
    const { onChange, user } = render();
    await openFilters(user);

    await user.click(screen.getByRole('combobox', { name: 'Filtra per visibilità' }));
    await user.click(screen.getByText('Solo Master'));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, visibility: 'master' });
  });

  it('reports the hide-deleted toggle', async () => {
    const { onChange, user } = render();
    await openFilters(user);

    await user.click(screen.getByLabelText('Nascondi eliminati'));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, hideDeleted: true });
  });

  // Nothing to reset when nothing is filtered.
  it('hides the reset button while no filter is active', async () => {
    const { user } = render();
    await openFilters(user);

    expect(screen.queryByRole('button', { name: /Azzera filtri/ })).not.toBeInTheDocument();
  });

  it('shows the reset button once a filter is active', async () => {
    const { user } = render({ hideDeleted: true });
    await openFilters(user);

    expect(screen.getByRole('button', { name: /Azzera filtri/ })).toBeInTheDocument();
  });

  // Sort is a preference, not a filter: resetting the filters shouldn't
  // throw away the order the reader chose.
  it('keeps the chosen sort order when resetting the filters', async () => {
    const { onChange, user } = render({ sort: 'author', query: 'sigillo', hideDeleted: true });
    await openFilters(user);

    await user.click(screen.getByRole('button', { name: /Azzera filtri/ }));

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COMMENT_FILTERS, sort: 'author' });
  });

  it('shows the active filters it was given', () => {
    render({ query: 'sigillo', sort: 'oldest' });

    expect(screen.getByLabelText('Cerca nei commenti')).toHaveValue('sigillo');
    expect(screen.getByRole('combobox', { name: 'Ordina commenti' })).toHaveValue('Meno recenti');
  });
});
