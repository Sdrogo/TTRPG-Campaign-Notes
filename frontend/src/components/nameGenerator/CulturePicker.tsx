import { useEffect, useState } from 'react';
import {
  CloseButton,
  Combobox,
  Group,
  InputBase,
  Modal,
  ScrollArea,
  Text,
  TextInput,
  useCombobox,
} from '@mantine/core';
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { matchRange, nameCulture, nameCultureGroups, type NameCultureGroup } from '../../lib/nameCultures';
import type { NameCultureId } from '../../types/nameGenerator';

interface CulturePickerProps {
  value: NameCultureId;
  onChange: (culture: NameCultureId) => void;
  /** The last nationalities chosen, most recent first ("Recently used"). */
  recent: readonly NameCultureId[];
  /** A phone: the list opens full screen with the search on top (design, phone). */
  phone: boolean;
}

/** `text` with the part `search` finds in bold accent (design: search). */
function Highlighted({ text, search }: { text: string; search: string }) {
  const range = matchRange(text, search);
  if (!range) return <>{text}</>;
  const [start, end] = range;
  return (
    <>
      {text.slice(0, start)}
      <strong className="name-generator-match">{text.slice(start, end)}</strong>
      {text.slice(end)}
    </>
  );
}

/**
 * One row of the list: the label in the UI language and, for a culture not written in
 * Latin letters, its own name muted and its script as a small tag (design: rows).
 */
function CultureRow({ id, label, search }: { id: NameCultureId; label: string; search: string }) {
  const { t } = useTranslation();
  const culture = nameCulture(id)!;
  return (
    <>
      <span className="name-generator-culture-label">
        <Highlighted text={label} search={search} />
      </span>
      {culture.writing && (
        <>
          <span dir="auto" className="name-generator-native">
            <Highlighted text={culture.native} search={search} />
          </span>
          <span className="name-generator-script">{t(`nameGenerator.scripts.${culture.writing}`)}</span>
        </>
      )}
    </>
  );
}

/**
 * The nationality of the name generator (tickets #494 and #496, direction A): one
 * scrolling list, "Recently used" (the last 3) on top, then "Ex Libris's languages" and
 * seven areas, each alphabetical in the UI language, with headers that stay at the top
 * while their group scrolls. Search looks in every group but "Recently used", ignores
 * accents and also matches a culture's own name ("ქართ"); the first match is highlighted
 * so Enter picks it. On a phone the list opens full screen, the search on top.
 */
export function CulturePicker({ value, onChange, recent, phone }: CulturePickerProps) {
  const { t } = useTranslation();
  const label = (id: NameCultureId) => t(`nameGenerator.cultures.${id}`);
  const groupLabel = (group: NameCultureGroup['group']) =>
    group === 'ui' ? t('nameGenerator.groupUi', { app: t('app.name') }) : t(`nameGenerator.groups.${group}`);
  const [search, setSearch] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const combobox = useCombobox({ onDropdownClose: () => setSearch('') });
  // The phone's full-screen list is always open: the same keyboard model (arrows, Enter on
  // the highlighted option) and the same roles as the desktop dropdown (#496 fix round).
  const phoneList = useCombobox({ opened: true });
  const groups = nameCultureGroups(label, search, recent);
  const nothingFound = t('nameGenerator.noNationality', { query: search.trim() });

  // Typing highlights the first match, so Enter picks it with no arrow key.
  useEffect(() => {
    if (search) (phone ? phoneList : combobox).selectFirstOption();
    // `combobox` is a new object on every render: only a new search moves the highlight.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  /** A group's header: its title and, but for "Recently used", how many it holds. */
  const header = ({ group, cultures }: NameCultureGroup) => (
    <>
      <span>{groupLabel(group)}</span>
      {/* The space keeps "Europe 28" apart for a screen reader; flex hides it on screen. */}
      {group !== 'recent' && <> <span className="name-generator-group-count">{cultures.length}</span></>}
    </>
  );

  if (phone) {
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
            <Combobox
              store={phoneList}
              withinPortal={false}
              classNames={{ groupLabel: 'name-generator-group-label', option: 'name-generator-option' }}
              onOptionSubmit={(option) => choose(option.slice(option.indexOf(':') + 1) as NameCultureId)}
            >
              <Group className="name-generator-search" gap="xs" wrap="nowrap" p="sm">
                <Combobox.EventsTarget withExpandedAttribute>
                  <TextInput
                    data-autofocus
                    style={{ flex: 1 }}
                    leftSection={<MagnifyingGlassIcon size={16} aria-hidden="true" />}
                    aria-label={t('nameGenerator.nationalitySearch')}
                    placeholder={t('nameGenerator.nationalitySearch')}
                    autoComplete="off"
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                  />
                </Combobox.EventsTarget>
                <CloseButton aria-label={t('common.close')} onClick={closeList} />
              </Group>
              <ScrollArea.Autosize mah="calc(100dvh - 72px)" px="sm" pb="sm">
                {groups.length === 0 ? (
                  <Text size="sm" c="dimmed" py="md">
                    {nothingFound}
                  </Text>
                ) : (
                  <Combobox.Options>
                    {groups.map((entry) => (
                      <Combobox.Group key={entry.group} label={header(entry)}>
                        {entry.cultures.map(({ culture, label: text }) => (
                          <Combobox.Option
                            key={culture.id}
                            className="name-generator-culture"
                            value={`${entry.group}:${culture.id}`}
                            active={culture.id === value}
                            data-current={(entry.group === 'recent' && culture.id === value) || undefined}
                          >
                            <CultureRow id={culture.id} label={text} search={search} />
                            {culture.id === value && <CheckIcon size={16} aria-hidden="true" />}
                          </Combobox.Option>
                        ))}
                      </Combobox.Group>
                    ))}
                  </Combobox.Options>
                )}
              </ScrollArea.Autosize>
            </Combobox>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <Combobox
      store={combobox}
      // Inside the popover: a portal would read as a click outside it.
      withinPortal={false}
      classNames={{ groupLabel: 'name-generator-group-label', option: 'name-generator-option' }}
      onOptionSubmit={(option) => {
        // An option is `<group>:<id>`: a culture is listed twice when recently used.
        onChange(option.slice(option.indexOf(':') + 1) as NameCultureId);
        combobox.closeDropdown();
      }}
    >
      {/* `withExpandedAttribute`: a `combobox` role and `aria-expanded`, as in Mantine's Select. */}
      <Combobox.Target withExpandedAttribute autoComplete="off">
        <InputBase
          label={t('nameGenerator.nationality')}
          rightSection={<Combobox.Chevron />}
          rightSectionPointerEvents="none"
          value={combobox.dropdownOpened ? search : label(value)}
          placeholder={label(value)}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            combobox.openDropdown();
          }}
          onClick={() => combobox.openDropdown()}
          onFocus={() => combobox.openDropdown()}
          onBlur={() => combobox.closeDropdown()}
        />
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Options>
          <ScrollArea.Autosize mah={360} type="scroll" className="name-generator-cultures">
            {groups.length === 0 ? (
              <Combobox.Empty>{nothingFound}</Combobox.Empty>
            ) : (
              groups.map((entry) => (
                <Combobox.Group key={entry.group} label={header(entry)}>
                  {entry.cultures.map(({ culture, label: text }) => (
                    <Combobox.Option
                      key={culture.id}
                      value={`${entry.group}:${culture.id}`}
                      active={culture.id === value}
                      data-current={(entry.group === 'recent' && culture.id === value) || undefined}
                    >
                      <CultureRow id={culture.id} label={text} search={search} />
                    </Combobox.Option>
                  ))}
                </Combobox.Group>
              ))
            )}
          </ScrollArea.Autosize>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}
