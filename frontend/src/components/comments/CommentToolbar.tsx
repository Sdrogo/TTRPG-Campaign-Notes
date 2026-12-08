import { Badge, Button, Checkbox, Group, Popover, Select, Stack, TextInput } from '@mantine/core';
import { ArrowCounterClockwiseIcon, FunnelSimpleIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { DEFAULT_COMMENT_FILTERS, hasActiveFilters } from '../../lib/comments';
import type { CommentFilters, CommentSortOrder } from '../../types/comment';
import type { DocumentVisibility } from '../../types/document';
import { useTranslation } from 'react-i18next';

const VISIBILITY_LEVELS: DocumentVisibility[] = ['room', 'master', 'private', 'selective'];

interface CommentToolbarProps {
  filters: CommentFilters;
  onChange: (filters: CommentFilters) => void;
  authorOptions: { value: string; label: string }[];
}

/**
 * Search, sort and a "Filtri" button (authors, visibility, deleted) in the
 * Comments heading (spec 88_3). On a phone the sort moves into Filtri.
 */
export function CommentToolbar({ filters, onChange, authorOptions }: CommentToolbarProps) {
  const { t } = useTranslation();
  const sortOptions: { value: CommentSortOrder; label: string }[] = [
    { value: 'newest', label: t('comments.toolbar.sortNewest') },
    { value: 'oldest', label: t('comments.toolbar.sortOldest') },
    { value: 'author', label: t('comments.toolbar.sortAuthor') },
  ];
  const visibilityOptions = VISIBILITY_LEVELS.map((level) => ({
    value: level,
    label: t(`visibility.level.${level}`),
  }));
  const set = (patch: Partial<CommentFilters>) => onChange({ ...filters, ...patch });

  // Author, visibility and "hide deleted" sit behind one "Filtri" button,
  // with how many are on (spec 88_3); the query is not one of them.
  const activeCount =
    (filters.authorId !== null ? 1 : 0) +
    (filters.visibility !== null ? 1 : 0) +
    (filters.hideDeleted ? 1 : 0);
  const sort = (props: { visibleFrom?: 'sm'; hiddenFrom?: 'sm' }) => (
    <Select
      {...props}
      size="xs"
      aria-label={t('comments.toolbar.sortLabel')}
      data={sortOptions}
      value={filters.sort}
      onChange={(next) => next && set({ sort: next as CommentSortOrder })}
      allowDeselect={false}
      w={props.hiddenFrom ? undefined : 140}
      comboboxProps={{ withinPortal: false }}
    />
  );

  return (
    <Group gap="xs" align="center" wrap="nowrap" className="comment-toolbar">
      <TextInput
        size="xs"
        aria-label={t('comments.toolbar.searchLabel')}
        placeholder={t('comments.toolbar.searchPlaceholder')}
        leftSection={<MagnifyingGlassIcon size={16} />}
        value={filters.query}
        onChange={(event) => set({ query: event.currentTarget.value })}
        className="comment-toolbar-search"
      />
      {sort({ visibleFrom: 'sm' })}
      <Popover position="bottom-end" shadow="md" width={280}>
        <Popover.Target>
          <Button
            size="xs"
            variant="default"
            leftSection={<FunnelSimpleIcon size={16} />}
            rightSection={
              activeCount > 0 ? (
                <Badge size="xs" variant="filled" color="accent" circle>
                  {activeCount}
                </Badge>
              ) : undefined
            }
          >
            {t('comments.toolbar.filters')}
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap="sm">
            {sort({ hiddenFrom: 'sm' })}
            <Select
              size="xs"
              aria-label={t('comments.toolbar.authorLabel')}
              placeholder={t('comments.toolbar.authorPlaceholder')}
              data={authorOptions}
              value={filters.authorId}
              onChange={(authorId) => set({ authorId })}
              clearable
              searchable
              comboboxProps={{ withinPortal: false }}
            />
            <Select
              size="xs"
              aria-label={t('comments.toolbar.visibilityLabel')}
              placeholder={t('comments.toolbar.visibilityPlaceholder')}
              data={visibilityOptions}
              value={filters.visibility}
              onChange={(visibility) => set({ visibility: visibility as DocumentVisibility | null })}
              clearable
              comboboxProps={{ withinPortal: false }}
            />
            <Checkbox
              size="xs"
              label={t('comments.toolbar.hideDeleted')}
              checked={filters.hideDeleted}
              onChange={(event) => set({ hideDeleted: event.currentTarget.checked })}
            />
            {hasActiveFilters(filters) && (
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<ArrowCounterClockwiseIcon size={16} />}
                onClick={() => onChange({ ...DEFAULT_COMMENT_FILTERS, sort: filters.sort })}
              >
                {t('common.resetFilters')}
              </Button>
            )}
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}
