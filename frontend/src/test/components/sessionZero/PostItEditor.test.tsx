import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PostItEditor } from '../../../components/sessionZero/PostItEditor';
import { renderWithProviders } from '../../utils';

describe('PostItEditor', () => {
  // Decision 12, spec 82 Decision 6: the characters left show only near the limit, then as a warning.
  it('saves the trimmed text', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<PostItEditor submitLabel="Salva bozza" busy={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(screen.queryByText(/caratteri rimasti/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salva bozza' })).toBeDisabled();

    await user.type(screen.getByRole('textbox', { name: 'Testo del post-it' }), ' Ciao ');
    await user.click(screen.getByRole('button', { name: 'Salva bozza' }));
    expect(onSubmit).toHaveBeenCalledWith('Ciao');
  });

  it('counts the characters left near the limit', () => {
    renderWithProviders(
      <PostItEditor initial={'x'.repeat(1800)} submitLabel="Salva" busy={false} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText('200 caratteri rimasti')).toBeInTheDocument();
  });

  it('warns near the limit and waits while a write is on its way', () => {
    renderWithProviders(
      <PostItEditor initial={'x'.repeat(1999)} submitLabel="Salva" busy onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText('1 carattere rimasto')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
  });
});
