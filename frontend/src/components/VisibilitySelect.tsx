import { Select, type SelectProps } from '@mantine/core';
import type { DocumentVisibility } from '../types/document';
import { useTranslation } from 'react-i18next';

const LEVELS: DocumentVisibility[] = ['room', 'master', 'private', 'selective'];

interface VisibilitySelectProps extends Omit<SelectProps, 'data' | 'value' | 'onChange'> {
  subject: 'document' | 'comment' | 'glossary';
  value: DocumentVisibility;
  onChange: (value: DocumentVisibility) => void;
  /** The levels offered, in their usual order; all of them by default. */
  levels?: DocumentVisibility[];
  /**
   * The field shows only the level's short name ("Stanza"), the list keeps
   * the full description: the compact Comment composer (spec 88).
   */
  compact?: boolean;
}

/**
 * Picks a visibility level. The labels depend on `subject`: a Document's level
 * is described in terms of its Owners, a Comment's or a Glossary entry's in
 * terms of its author.
 */
export function VisibilitySelect({
  subject,
  value,
  onChange,
  levels = LEVELS,
  compact = false,
  ...props
}: VisibilitySelectProps) {
  const { t } = useTranslation();
  // What the level means depends on what it's set on: a Document's "owner"
  // is its Owner list, a Comment's is its author (VR-03).
  const data = LEVELS.filter((level) => levels.includes(level)).map((level) => ({
    value: level,
    label:
      subject === 'document'
        ? t(`visibility.documentOption.${level}`)
        : subject === 'glossary'
          ? t(`visibility.glossaryOption.${level}`)
          : t(`visibility.commentOption.${level}`),
  }));

  const long = new Map<string, string>(data.map((option) => [option.value, option.label]));
  return (
    <Select
      {...props}
      data={
        compact
          ? data.map((option) => ({ value: option.value, label: t(`visibility.level.${option.value}`) }))
          : data
      }
      renderOption={compact ? ({ option }) => long.get(option.value) : undefined}
      value={value}
      onChange={(next) => next && onChange(next as DocumentVisibility)}
      allowDeselect={false}
    />
  );
}
