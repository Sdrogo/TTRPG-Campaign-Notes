import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Badge, Box, Drawer, Group, Popover, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { CaretDownIcon, MagnifyingGlassIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { CharacterAvatar } from '../CharacterAvatar';
import { UserAvatar } from '../UserAvatar';
import { VisibilityBadge } from '../VisibilityBadge';
import { findMember, memberDisplayName } from '../../lib/members';
import { moveActiveIndex } from '../../lib/documentMentions';
import {
  POST_AS_SEARCH_FROM,
  compareCharacterNames,
  highlightMatch,
  postAsSections,
  readRecentPostAs,
  searchCharacters,
  withTag,
} from '../../lib/postAs';
import type { Character } from '../../types/character';
import type { Member } from '../../types/member';
import type { Tag } from '../../types/tag';

interface PostAsPickerProps {
  roomId: string;
  /** What the author may write as (D-24): their Characters, every Document for the Master. */
  characters: Character[];
  /** The chosen Document, or null for yourself. */
  value: string | null;
  onChange: (documentId: string | null) => void;
  members: Member[];
  currentUserId: string;
  /** The Room's Main Tags, offered as filters when the list is long. */
  mainTags?: Tag[];
  /** The Documents the open Document mentions (spec 88 D1). */
  mentionedIds?: string[];
}

// One entry of the list: yourself (null) or a Character.
type Entry = Character | null;

// A titled run of entries; the first (you) has no title.
interface EntryGroup {
  key: string;
  label?: string;
  entries: Entry[];
}

/**
 * The composer's "Post as" (D-24, spec 88): a chip with the speaker's picture
 * and name that opens a picker. With many entries (the Master's whole Room)
 * the picker has a search, the Main Tags as filters, sections (you, recent,
 * mentioned in this Document, all A-Z) and, on a wide screen, a preview of the
 * highlighted entry; on a phone it is a bottom sheet. With few entries it is a
 * small plain list.
 */
export function PostAsPicker({
  roomId,
  characters,
  value,
  onChange,
  members,
  currentUserId,
  mainTags = [],
  mentionedIds = [],
}: PostAsPickerProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const [opened, setOpened] = useState(false);
  const me = findMember(members, currentUserId);
  const myName = memberDisplayName(me);
  const chosen = characters.find((c) => c.documentId === value) ?? null;
  const large = characters.length + 1 >= POST_AS_SEARCH_FROM;

  const pick = (entry: Entry) => {
    onChange(entry === null ? null : entry.documentId);
    setOpened(false);
  };

  const trigger = (
    <UnstyledButton
      className="post-as-trigger"
      data-open={opened || undefined}
      onClick={() => setOpened((current) => !current)}
      aria-label={t('characters.picker.trigger', { name: chosen?.name ?? myName })}
      aria-haspopup="dialog"
      aria-expanded={opened}
    >
      {chosen ? <CharacterAvatar character={chosen} size={24} /> : <UserAvatar user={me} size={24} />}
      <Text span size="sm" fw={600} className="post-as-trigger-name">
        {chosen?.name ?? myName}
      </Text>
      <CaretDownIcon size={12} aria-hidden="true" />
    </UnstyledButton>
  );

  const list = opened && (
    <PostAsList
      roomId={roomId}
      characters={characters}
      value={value}
      onPick={pick}
      members={members}
      me={me}
      myName={myName}
      mainTags={mainTags}
      mentionedIds={mentionedIds}
      large={large}
      preview={large && !phone}
    />
  );

  if (phone) {
    return (
      <>
        {trigger}
        <Drawer
          opened={opened}
          onClose={() => setOpened(false)}
          position="bottom"
          size={large ? '86%' : 'auto'}
          title={t('characters.postAs')}
          classNames={{ content: 'post-as-sheet' }}
        >
          {list}
        </Drawer>
      </>
    );
  }
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="top-start"
      shadow="md"
      width={large ? 720 : 300}
      trapFocus
    >
      <Popover.Target>{trigger}</Popover.Target>
      <Popover.Dropdown p={0} aria-label={t('characters.postAs')} role="dialog">
        {list}
      </Popover.Dropdown>
    </Popover>
  );
}

interface PostAsListProps {
  roomId: string;
  characters: Character[];
  value: string | null;
  onPick: (entry: Entry) => void;
  members: Member[];
  me: Member | undefined;
  myName: string;
  mainTags: Tag[];
  mentionedIds: string[];
  large: boolean;
  preview: boolean;
}

// The picker's content, mounted only while open so the search and the
// recent speakers start fresh each time.
function PostAsList({
  roomId,
  characters,
  value,
  onPick,
  members,
  me,
  myName,
  mainTags,
  mentionedIds,
  large,
  preview,
}: PostAsListProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [tagId, setTagId] = useState<string | null>(null);
  const [recentIds] = useState(() => readRecentPostAs(roomId));
  const [active, setActive] = useState(0);

  const chips = useMemo(
    () =>
      mainTags
        .map((tag) => ({ tag, count: withTag(characters, tag.id).length }))
        .filter((chip) => chip.count > 0),
    [mainTags, characters],
  );
  const tagNames = useMemo(() => new Map(mainTags.map((tag) => [tag.id, tag.name])), [mainTags]);

  // Groups of rows in display order; `entries` is the same rows, flat, for
  // the keyboard. A row may appear twice (recent and A-Z): its key says where.
  const groups = useMemo((): EntryGroup[] => {
    if (!large) {
      return [{ key: 'all', entries: [null, ...[...characters].sort(compareCharacterNames)] }];
    }
    const filtered = withTag(characters, tagId);
    if (query.trim()) return [{ key: 'found', entries: searchCharacters(filtered, query) }];
    const sections = postAsSections(filtered, recentIds, mentionedIds);
    const all: EntryGroup[] = [
      { key: 'you', entries: tagId === null ? [null] : [] },
      { key: 'recent', label: t('characters.picker.recent'), entries: sections.recent },
      { key: 'mentioned', label: t('characters.picker.mentioned'), entries: sections.mentioned },
      { key: 'all', label: t('characters.picker.all'), entries: sections.all },
    ];
    return all.filter((group) => group.entries.length > 0);
  }, [large, characters, tagId, query, recentIds, mentionedIds, t]);
  const entries = groups.flatMap((group) => group.entries);
  const current = Math.min(active, Math.max(entries.length - 1, 0));
  const activeEntry: Entry | undefined = entries[current];

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(moveActiveIndex(current, entries.length, event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' && activeEntry !== undefined) {
      event.preventDefault();
      onPick(activeEntry);
    }
  };

  let index = -1;
  const rows = groups.map((group) => (
    <Box key={group.key} role="group" aria-label={group.label ?? t('characters.postAs')}>
      {group.label && (
        <Text className="post-as-group" size="xs" fw={700} c="dimmed" tt="uppercase">
          {group.label}
        </Text>
      )}
      {group.entries.map((entry) => {
        index += 1;
        const rowIndex = index;
        const id = entry?.documentId ?? null;
        return (
          <PostAsRow
            key={`${group.key}-${id ?? 'you'}`}
            id={`${listId}-${rowIndex}`}
            entry={entry}
            me={me}
            myName={myName}
            members={members}
            tagNames={tagNames}
            query={query}
            selected={id === value}
            active={rowIndex === current}
            onHover={() => setActive(rowIndex)}
            onPick={() => onPick(entry)}
          />
        );
      })}
    </Box>
  ));

  const listbox = (
    <Box
      role="listbox"
      id={listId}
      aria-label={t('characters.postAs')}
      className="post-as-list"
      data-large={large || undefined}
      // A short list has no search field: it takes the keys itself.
      tabIndex={large ? -1 : 0}
      data-autofocus={large ? undefined : true}
      onKeyDown={large ? undefined : onKeyDown}
      aria-activedescendant={large ? undefined : `${listId}-${current}`}
    >
      {entries.length === 0 ? (
        <Text size="sm" c="dimmed" p="md" ta="center">
          {t('characters.picker.noMatch')}
        </Text>
      ) : (
        rows
      )}
    </Box>
  );

  if (!large) {
    return <Box p={6}>{listbox}</Box>;
  }

  return (
    <Box className="post-as-picker" data-preview={preview || undefined}>
      <Stack gap={0} className="post-as-main">
        <Stack gap={8} className="post-as-head">
          <TextInput
            data-autofocus
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={t('characters.picker.searchPlaceholder')}
            aria-label={t('characters.picker.searchLabel')}
            aria-controls={listId}
            aria-activedescendant={entries.length > 0 ? `${listId}-${current}` : undefined}
            leftSection={<MagnifyingGlassIcon size={16} aria-hidden="true" />}
            rightSection={
              query.trim() ? (
                <Text size="xs" c="dimmed" pr={6}>
                  {entries.length}
                </Text>
              ) : undefined
            }
            rightSectionWidth={40}
          />
          {chips.length > 0 && (
            <Group gap={6} wrap="nowrap" className="post-as-chips">
              <TagChip label={t('characters.picker.allTags')} count={characters.length} on={tagId === null} onClick={() => setTagId(null)} />
              {chips.map(({ tag, count }) => (
                <TagChip
                  key={tag.id}
                  label={tag.name}
                  count={count}
                  on={tagId === tag.id}
                  onClick={() => {
                    setTagId(tagId === tag.id ? null : tag.id);
                    setActive(0);
                  }}
                />
              ))}
            </Group>
          )}
        </Stack>
        {listbox}
        {preview && (
          <Text size="xs" c="dimmed" className="post-as-foot">
            {t('characters.picker.keyboardHint')}
          </Text>
        )}
      </Stack>
      {preview && activeEntry !== undefined && (
        <PostAsPreview entry={activeEntry} me={me} myName={myName} members={members} tagNames={tagNames} />
      )}
    </Box>
  );
}

function TagChip({ label, count, on, onClick }: { label: string; count: number; on: boolean; onClick: () => void }) {
  return (
    <UnstyledButton className="post-as-chip" data-on={on || undefined} aria-pressed={on} onClick={onClick}>
      {label}
      <span className="post-as-chip-count">{count}</span>
    </UnstyledButton>
  );
}

interface PostAsRowProps {
  id: string;
  entry: Entry;
  me: Member | undefined;
  myName: string;
  members: Member[];
  tagNames: Map<string, string>;
  query: string;
  selected: boolean;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}

function PostAsRow({ id, entry, me, myName, members, tagNames, query, selected, active, onHover, onPick }: PostAsRowProps) {
  const { t } = useTranslation();
  const firstTag = entry?.tagIds.map((tagId) => tagNames.get(tagId)).find((name) => name !== undefined);
  const subtitle =
    entry === null
      ? t('characters.picker.you')
      : [entry.playedBy && t('characters.playedByLine', { name: memberDisplayName(findMember(members, entry.playedBy)) }), entry.subtitle]
          .filter(Boolean)
          .join(' · ');
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      data-active={active || undefined}
      className="post-as-row"
      onMouseEnter={onHover}
      onClick={onPick}
    >
      {entry === null ? <UserAvatar user={me} size={40} /> : <Thumb character={entry} />}
      <Box style={{ minWidth: 0 }}>
        <Text size="sm" fw={600} truncate>
          {entry === null ? myName : <Highlighted text={entry.name} query={query} />}
        </Text>
        {subtitle && (
          <Text size="xs" c="dimmed" truncate>
            {entry?.subtitle ? <Highlighted text={subtitle} query={query} /> : subtitle}
          </Text>
        )}
      </Box>
      <Group gap={4} wrap="nowrap">
        {entry && entry.visibility !== 'room' && <VisibilityBadge visibility={entry.visibility} size="xs" compact />}
        {firstTag && (
          <Badge size="xs" variant="light" color="gray">
            {firstTag}
          </Badge>
        )}
      </Group>
    </div>
  );
}

function Highlighted({ text, query }: { text: string; query: string }): ReactNode {
  return highlightMatch(text, query).map((part, index) =>
    part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>,
  );
}

// A square picture that loads only when it scrolls near (spec 88 Decision 8),
// or the name's first letter when the viewer sees no image.
function Thumb({ character, size = 40 }: { character: Character; size?: number }) {
  return (
    <Box className="post-as-thumb" w={size} h={size}>
      {character.imageUrl ? (
        <img src={character.imageUrl} alt="" loading="lazy" />
      ) : (
        <span aria-hidden="true">{Array.from(character.name)[0]?.toLocaleUpperCase()}</span>
      )}
    </Box>
  );
}

interface PostAsPreviewProps {
  entry: Entry;
  me: Member | undefined;
  myName: string;
  members: Member[];
  tagNames: Map<string, string>;
}

// The wide screen's preview of the highlighted entry; it warns when not every
// member sees the Document, since they will read the real author (D-25).
function PostAsPreview({ entry, me, myName, members, tagNames }: PostAsPreviewProps) {
  const { t } = useTranslation();
  if (entry === null) {
    return (
      <Stack className="post-as-preview" gap={8} align="center" justify="center" data-testid="post-as-preview">
        <UserAvatar user={me} size={120} />
        <Text fw={600}>{myName}</Text>
        <Text size="sm" c="dimmed">
          {t('characters.picker.you')}
        </Text>
      </Stack>
    );
  }
  const tags = entry.tagIds.map((tagId) => tagNames.get(tagId)).filter((name): name is string => name !== undefined);
  return (
    <Stack className="post-as-preview" gap={8} data-testid="post-as-preview">
      <Box className="post-as-preview-image">
        {entry.imageUrl ? <img src={entry.imageUrl} alt={entry.name} /> : <CharacterAvatar character={entry} size={120} />}
      </Box>
      <Text className="post-as-preview-name">{entry.name}</Text>
      {entry.subtitle && (
        <Text size="sm" c="dimmed">
          {entry.subtitle}
        </Text>
      )}
      {entry.playedBy && (
        <Text size="sm" c="dimmed">
          {t('characters.playedByLine', { name: memberDisplayName(findMember(members, entry.playedBy)) })}
        </Text>
      )}
      {(tags.length > 0 || entry.visibility !== 'room') && (
        <Group gap={4}>
          {entry.visibility !== 'room' && <VisibilityBadge visibility={entry.visibility} size="xs" />}
          {tags.map((name) => (
            <Badge key={name} size="xs" variant="light" color="gray">
              {name}
            </Badge>
          ))}
        </Group>
      )}
      {entry.visibility !== 'room' && (
        <Group gap={6} wrap="nowrap" align="flex-start" className="post-as-warning">
          <WarningIcon size={16} aria-hidden="true" style={{ flex: 'none', marginTop: 2 }} />
          <Text size="xs">{t('characters.picker.hiddenWarning', { name: myName })}</Text>
        </Group>
      )}
    </Stack>
  );
}
