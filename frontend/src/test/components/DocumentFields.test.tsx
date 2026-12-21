import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { renderWithProviders } from '../utils';
import { DocumentFields } from '../../components/DocumentFields';
import type { DocumentFormValues } from '../../types/document';
import type { Tag } from '../../types/tag';

vi.mock('../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));

const tags: Tag[] = [
  { id: 'tag-1', name: 'Luoghi', category: null, mainPosition: null },
  { id: 'tag-2', name: 'PNG', category: null, mainPosition: null },
];

function render(
  overrides: Partial<DocumentFormValues> = {},
  props: { inlineMeta?: boolean; canCreateTag?: boolean; withNameGenerator?: boolean } = {},
) {
  const onChange = vi.fn();
  renderWithProviders(
    <DocumentFields
      values={{
        name: '',
        subtitle: '',
        description: '',
        visibility: 'room',
        tagIds: [],
        ...overrides,
      }}
      onChange={onChange}
      tags={tags}
      roomId="room-1"
      canCreateTag={props.canCreateTag ?? false}
      inlineMeta={props.inlineMeta}
      withNameGenerator={props.withNameGenerator}
    />,
  );
  return { onChange, user: userEvent.setup() };
}

describe('DocumentFields', () => {
  // Ticket #494: only the create dialog and edit mode ask for the generator.
  it('has no name generator unless asked for', () => {
    render();
    expect(screen.queryByRole('button', { name: 'Genera un nome' })).not.toBeInTheDocument();
  });

  // AC1: the dice sits in the Name field and in the description's toolbar; a name
  // picked there replaces the field's text (design decision 2).
  it('puts a generated name in the Name field', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ names: ['Chiara Gualtieri', 'Giulia Rossi'] });
    const { onChange, user } = render({ name: 'Bozza', description: 'testo' }, { withNameGenerator: true });
    const name = screen.getByRole('textbox', { name: /Nome/ });
    const [inField, inToolbar] = screen.getAllByRole('button', { name: 'Genera un nome' });
    expect(name.parentElement!.contains(inField)).toBe(true);
    expect(within(screen.getByRole('toolbar', { name: 'Formattazione' })).getByRole('button', { name: 'Genera un nome' })).toBe(inToolbar);

    await user.click(inField);
    await user.click(await screen.findByRole('button', { name: 'Giulia Rossi' }));

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Giulia Rossi', description: 'testo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(name).toHaveFocus();
  });

  // Typed in through the browser where it can, so Ctrl+Z undoes it.
  it('types the name in through the browser when it can', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ names: ['Giulia Rossi'] });
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    try {
      const { onChange, user } = render({ name: 'Bozza' }, { withNameGenerator: true });
      const name = screen.getByRole('textbox', { name: /Nome/ }) as HTMLInputElement;
      await user.click(screen.getAllByRole('button', { name: 'Genera un nome' })[0]);
      onChange.mockClear();
      await user.click(await screen.findByRole('button', { name: 'Giulia Rossi' }));

      expect(execCommand).toHaveBeenCalledWith('insertText', false, 'Giulia Rossi');
      expect([name.selectionStart, name.selectionEnd]).toEqual([0, 5]);
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      delete (document as { execCommand?: unknown }).execCommand;
    }
  });

  // The Document edit form puts Visibility, Tags and New tag on one row.
  it.each([true, false])('keeps every field with inlineMeta (canCreateTag %s)', (canCreateTag) => {
    render({}, { inlineMeta: true, canCreateTag });

    expect(screen.getByRole('combobox', { name: 'Visibilità' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Tag' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Nuovo tag' }) !== null).toBe(canCreateTag);
    expect(document.querySelector('.mantine-Grid-root')).not.toBeNull();
  });

  it('stacks Visibility, Tags and New tag without inlineMeta', () => {
    render({}, { canCreateTag: true });

    expect(screen.getByRole('textbox', { name: 'Nuovo tag' })).toBeInTheDocument();
    expect(document.querySelector('.mantine-Grid-root')).toBeNull();
  });

  // Spec 28_0 S1: an optional one-line subtitle, capped like the backend.
  it('edits the subtitle under the name, at most 120 characters', async () => {
    const { onChange, user } = render({ name: 'Mirai', subtitle: 'La' });

    const subtitle = screen.getByRole('textbox', { name: 'Sottotitolo' });
    expect(subtitle).toHaveAttribute('maxlength', '120');
    await user.type(subtitle, '!');

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Mirai', subtitle: 'La!' }),
    );
  });

  it('shows the values it was given', () => {
    render({ name: 'Il Cancello', description: 'Una porta.', tagIds: ['tag-1'] });

    expect(screen.getByRole('textbox', { name: /Nome/ })).toHaveValue('Il Cancello');
    expect(screen.getByRole('textbox', { name: /Descrizione/ })).toHaveValue('Una porta.');
  });

  it('reports a name change without dropping the other fields', async () => {
    const { onChange, user } = render({ description: 'Una porta.' });

    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'I');

    expect(onChange).toHaveBeenCalledWith({
      name: 'I',
      subtitle: '',
      description: 'Una porta.',
      visibility: 'room',
      tagIds: [],
    });
  });

  it('reports a description change', async () => {
    const { onChange, user } = render({ name: 'Il Cancello' });

    await user.type(screen.getByRole('textbox', { name: /Descrizione/ }), 'U');

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'U', name: 'Il Cancello' }),
    );
  });

  it('reports a visibility change', async () => {
    const { onChange, user } = render();

    await user.click(screen.getByRole('combobox', { name: 'Visibilità' }));
    await user.click(screen.getByText('Solo Master'));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'master' }));
  });

  it('reports a Tag selection', async () => {
    const { onChange, user } = render();

    await user.click(screen.getByRole('combobox', { name: 'Tag' }));
    await user.click(screen.getByText('Luoghi'));

    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ tagIds: ['tag-1'] }));
  });

  it('explains that # links another Document', () => {
    render();

    expect(screen.getByText('Scrivi # per collegare un altro Documento.')).toBeInTheDocument();
  });

  it('marks the name as required', () => {
    render();

    expect(screen.getByRole('textbox', { name: /Nome/ })).toBeRequired();
  });

  // Spec 10: creating a Tag inline is only offered to whoever may manage Tags.
  it('hides the inline Tag creator by default', () => {
    render();

    expect(screen.queryByRole('textbox', { name: 'Nuovo tag' })).not.toBeInTheDocument();
  });

  it('offers the inline Tag creator when the viewer may create Tags', () => {
    const onChange = vi.fn();
    renderWithProviders(
      <DocumentFields
        values={{ name: '', subtitle: '', description: '', visibility: 'room', tagIds: [] }}
        onChange={onChange}
        tags={tags}
        roomId="room-1"
        canCreateTag
      />,
    );

    expect(screen.getByRole('textbox', { name: 'Nuovo tag' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Aggiungi/ })).toBeInTheDocument();
  });
});
