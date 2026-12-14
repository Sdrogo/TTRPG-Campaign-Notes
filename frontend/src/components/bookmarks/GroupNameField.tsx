import { useState } from 'react';
import { TextInput } from '@mantine/core';
import { XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';

/** A group's name is at most this long, as on the backend (ticket #450). */
export const GROUP_NAME_MAX = 60;

interface GroupNameFieldProps {
  /** The field's accessible name ("Nome del nuovo gruppo", "Nuovo nome del gruppo"). */
  label: string;
  initial: string;
  saving: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}

/**
 * The inline field that names a new group or renames one (the design's
 * "Nuovo gruppo"): Enter saves a name that isn't blank, Esc or its × (for a
 * phone's keyboard, which has no Esc) gives up.
 */
export function GroupNameField({ label, initial, saving, onSave, onCancel }: GroupNameFieldProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  const trimmed = name.trim();

  return (
    <TextInput
      autoFocus
      size="sm"
      aria-label={label}
      placeholder={label}
      value={name}
      maxLength={GROUP_NAME_MAX}
      disabled={saving}
      description={name.length >= GROUP_NAME_MAX ? t('common.maxLength', { max: GROUP_NAME_MAX }) : undefined}
      onChange={(event) => setName(event.currentTarget.value)}
      rightSection={
        <LabeledActionIcon variant="subtle" color="gray" size="sm" aria-label={t('common.cancel')} onClick={onCancel}>
          <XIcon size={14} />
        </LabeledActionIcon>
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // Esc closes this field, not the panel around it.
          event.stopPropagation();
          onCancel();
        } else if (event.key === 'Enter' && trimmed) {
          event.preventDefault();
          onSave(trimmed);
        }
      }}
    />
  );
}
