import { useState } from 'react';
import {
  CloseButton,
  Group,
  InputBase,
  Modal,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
  type ComboboxItem,
  type ComboboxParsedItemGroup,
  type ComboboxParsedItem,
} from '@mantine/core';
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { cultureMatches, nameCulture, nameCultureGroups, type NameCultureGroup } from '../../lib/nameCultures';
import type { NameCultureId } from '../../types/nameGenerator';

interface CulturePickerProps {
  value: NameCultureId;
  onChange: (culture: NameCultureId) => void;
  /** A phone: the list opens full screen with the search on top (design, phone). */
  phone: boolean;
}

/** A culture's own name beside its label, muted, when it isn't written in Latin letters. */
function NativeName({ id }: { id: NameCultureId }) {
  const culture = nameCulture(id)!;
  if (culture.script === 'latin') return null;
  return (
    <Text span size="xs" c="dimmed" dir="auto" className="name-generator-native">
      {culture.native}
    </Text>
  );
}

/**
 * The nationality of the name generator (ticket #494): a searchable list in two groups,
 * "Ex Libris's languages" then "Others", alphabetical in the UI language. Search ignores
 * accents and also matches a culture's own name ("日本"). On a phone the list opens full
 * screen, the search on top, so the keyboard doesn't cover the results.
 */
export function CulturePicker({ value, onChange, phone }: CulturePickerProps) {
  const { t } = useTranslation();
  const label = (id: NameCultureId) => t(`nameGenerator.cultures.${id}`);
  const groupLabel = (group: NameCultureGroup['group']) =>
    group === 'ui' ? t('nameGenerator.groupUi', { app: t('app.name') }) : t('nameGenerator.groupOther');
  const [search, setSearch] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const nothingFound = t('nameGenerator.noNationality', { query: search.trim() });

  if (phone) {
    const groups = nameCultureGroups(label, search);
    const closeList = () => setListOpen(false);
    const choose = (id: NameCultureId) => {
      onChange(id);
      closeList();
      setSearch('');
    };
    return (
      <>
        <InputBase
          component="button"
          type="button"
          label={t('nameGenerator.nationality')}
          rightSection={<CaretDownIcon size={14} aria-hidden="true" />}
          onClick={() => setListOpen(true)}
          aria-haspopup="dialog"
          pointer
        >
          {label(value)}
        </InputBase>
        <Modal
          opened={listOpen}
          onClose={closeList}
          fullScreen
          withCloseButton={false}
          // Escape is handled below: Mantine's would reach the sheet around too.
          closeOnEscape={false}
          title={t('nameGenerator.nationality')}
          aria-label={t('nameGenerator.nationality')}
          padding={0}
        >
          {/* Escape closes this list only, back to the generator's sheet. */}
          <div
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              closeList();
            }}
          >
            <Group className="name-generator-search" gap="xs" wrap="nowrap" p="sm">
              <TextInput
                data-autofocus
                style={{ flex: 1 }}
                leftSection={<MagnifyingGlassIcon size={16} aria-hidden="true" />}
                aria-label={t('nameGenerator.nationalitySearch')}
                placeholder={t('nameGenerator.nationalitySearch')}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
              <CloseButton aria-label={t('common.close')} onClick={closeList} />
            </Group>
            <ScrollArea.Autosize mah="calc(100dvh - 72px)" px="sm" pb="sm">
              {groups.length === 0 ? (
                <Text size="sm" c="dimmed" py="md">
                  {nothingFound}
                </Text>
              ) : (
                groups.map(({ group, cultures }) => (
                  <Stack key={group} gap={0} role="group" aria-label={groupLabel(group)} mb="sm">
                    <Text size="xs" c="dimmed" tt="uppercase" py={6}>
                      {groupLabel(group)}
                    </Text>
                    {cultures.map(({ culture, label: text }) => (
                      <UnstyledButton
                        key={culture.id}
                        className="name-generator-culture"
                        aria-pressed={culture.id === value}
                        onClick={() => choose(culture.id)}
                      >
                        <span>{text}</span>
                        <NativeName id={culture.id} />
                        {culture.id === value && <CheckIcon size={16} aria-hidden="true" />}
                      </UnstyledButton>
                    ))}
                  </Stack>
                ))
              )}
            </ScrollArea.Autosize>
          </div>
        </Modal>
      </>
    );
  }

  const data = nameCultureGroups(label).map(({ group, cultures }) => ({
    group: groupLabel(group),
    items: cultures.map(({ culture, label: text }) => ({ value: culture.id, label: text })),
  }));
  // Mantine's own filter only reads the label: this one also ignores accents and reads
  // the culture's own name. Every option is in one of the two groups.
  const filter = ({ options, search: query }: { options: ComboboxParsedItem[]; search: string }) =>
    (options as ComboboxParsedItemGroup[])
      .map((entry) => ({
        ...entry,
        items: entry.items.filter((item) => cultureMatches(query, item.label, nameCulture(item.value)!)),
      }))
      .filter((entry) => entry.items.length > 0);
  return (
    <Select
      label={t('nameGenerator.nationality')}
      data={data}
      value={value}
      // Never null: `allowDeselect` is off.
      onChange={(next) => onChange(next as NameCultureId)}
      searchable
      allowDeselect={false}
      searchValue={search}
      onSearchChange={setSearch}
      filter={filter}
      // Typing highlights the first match, so Enter picks it with no arrow key.
      selectFirstOptionOnChange
      nothingFoundMessage={nothingFound}
      maxDropdownHeight={280}
      // Inside the popover: a portal would read as a click outside it.
      comboboxProps={{ withinPortal: false }}
      renderOption={({ option }: { option: ComboboxItem }) => (
        <Group justify="space-between" gap="xs" wrap="nowrap" w="100%">
          <span>{option.label}</span>
          <NativeName id={option.value as NameCultureId} />
        </Group>
      )}
    />
  );
}
