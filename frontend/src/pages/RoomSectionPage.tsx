import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Group, Select, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useLandingEvents, useRoomSections, useSectionTools } from '../hooks/useLanding';
import { useDocuments } from '../hooks/useDocuments';
import { useMaps } from '../hooks/useMaps';
import { useMembers } from '../hooks/useMembers';
import { useRoom } from '../hooks/useRooms';
import { useSessionZeroOverview } from '../hooks/useSessionZero';
import { useTags } from '../hooks/useTags';
import { useReadOnly } from '../hooks/useViewAs';
import { FullPageLoader, SignInRequired, SectionLoader } from '../components/PageState';
import { PageLayout } from '../components/PageLayout';
import { RoomTitleActions } from '../components/RoomTitleActions';
import { CreateDocumentModal } from '../components/CreateDocumentModal';
import { CreateMapModal } from '../components/maps/CreateMapModal';
import { canCreateDocuments, canManageTags } from '../lib/roomPermissions';
import { viewAsCandidates } from '../lib/viewAs';
import { EditModeButton } from '../components/landing/EditModeButton';
import { SectionBlock } from '../components/landing/SectionBlock';
import { SectionEditor } from '../components/landing/SectionEditor';
import { ToolBlock } from '../components/landing/ToolBlock';
import { ClockBlock } from '../components/clocks/ClockBlock';
import { SectionDescriptionEditor, SectionImageButton, SectionTitleEditor } from '../components/landing/SectionHeadingEditor';
import { blockContent, isBlockEmpty, type BlockSources } from '../components/landing/blockItems';
import { landingHref } from '../lib/landing';
import { blockHeading, featureLabel, groupLabel, sectionTitle } from '../lib/landingText';
import { markdownToPlain } from '../lib/markdownText';
import type { LandingSection } from '../types/landing';
import { PageHeading } from '../components/PageHeading';
import { DocumentMentionsProvider } from '../components/mentions/DocumentMentionsProvider';
import { TagFilter } from '../components/TagFilter';
import { filterDocumentsByTags } from '../lib/documentFilters';
import { DEFAULT_SORT, type DocumentSort } from '../lib/documentSorting';

/**
 * `/rooms/:roomId/sections/:sectionId`: a custom Section of the landing
 * (spec 55): its title and description, then its blocks, each listing what
 * the viewer sees of its source. The Master edits it in place
 * (`SectionEditor`). A page card's id leads to the page it opens.
 */
export function RoomSectionPage() {
  const { t } = useTranslation();
  const { roomId, sectionId } = useParams<{ roomId: string; sectionId: string }>();
  const { session, loading } = useSession();

  if (!roomId || !sectionId) return null;
  if (loading) return <FullPageLoader />;
  if (!session) return <SignInRequired>{t('documents.signInRequired')}</SignInRequired>;
  return <RoomSectionContent roomId={roomId} sectionId={sectionId} currentUserId={session.user.id} />;
}

function RoomSectionContent({ roomId, sectionId, currentUserId }: { roomId: string; sectionId: string; currentUserId: string }) {
  const { t } = useTranslation();
  const sections = useRoomSections(roomId);
  const room = useRoom(roomId, true);
  const members = useMembers(roomId, true);
  const readOnly = useReadOnly();
  useLandingEvents(roomId);
  const section = sections.data?.find((candidate) => candidate.id === sectionId);
  const me = members.data?.find((member) => member.userId === currentUserId);
  const isMaster = me?.role === 'master' && !readOnly;
  const canEdit = isMaster && Boolean(section?.canEdit);
  const [editing, setEditing] = useState(false);
  const blocks = section?.blocks ?? [];
  const navigate = useNavigate();
  // Ticket #488: the Documents page's heading actions, plus a create action
  // for each kind of content the Section's saved blocks list (D-13, also for
  // maps). None under "View as".
  const canCreate = canCreateDocuments(me, room.data) && !readOnly;
  const [creatingDocument, setCreatingDocument] = useState(false);
  const [creatingMap, setCreatingMap] = useState(false);
  const createActions = canCreate
    ? [
        ...(blocks.some((block) => block.kind === 'documents')
          ? [{ key: 'document', label: t('documents.create'), onClick: () => setCreatingDocument(true) }]
          : []),
        ...(blocks.some((block) => block.kind === 'maps')
          ? [{ key: 'map', label: t('maps.create'), onClick: () => setCreatingMap(true) }]
          : []),
      ]
    : [];
  const tags = useTags(roomId, true);
  const documents = useDocuments(roomId, editing || blocks.some((block) => block.kind === 'documents'));
  const maps = useMaps(roomId, editing || blocks.some((block) => block.kind === 'maps'));
  const overview = useSessionZeroOverview(roomId, editing || blocks.some((block) => block.kind === 'session_zero'));
  const tools = useSectionTools(roomId, sectionId, blocks.some((block) => block.kind === 'tool'));
  // The same filters as the Documents page (ticket 84 Decision 11: always in
  // view), for the Section's Documents blocks: `?tag=` (repeatable, AND)
  // narrows every block, `?sort=` orders their cards. Not while editing, where
  // the Master sees what each block holds.
  const [searchParams, setSearchParams] = useSearchParams();
  const tagFilter = editing ? [] : searchParams.getAll('tag');
  const sort = editing ? DEFAULT_SORT : ((searchParams.get('sort') as DocumentSort | null) ?? DEFAULT_SORT);
  const setTagFilter = (tagIds: string[]) => {
    const next = new URLSearchParams(searchParams);
    next.delete('tag');
    for (const id of tagIds) next.append('tag', id);
    setSearchParams(next, { replace: true });
  };
  const setSort = (value: DocumentSort) => {
    const next = new URLSearchParams(searchParams);
    if (value === DEFAULT_SORT) next.delete('sort');
    else next.set('sort', value);
    setSearchParams(next, { replace: true });
  };
  const sources: BlockSources = {
    documents: documents.data && filterDocumentsByTags(documents.data, tagFilter),
    maps: maps.data,
    overview: overview.data,
    tools: tools.data,
    tags: tags.data ?? [],
    documentSort: sort,
  };
  const documentBlocks = blocks.filter((block) => block.kind === 'documents');
  const showFilters = !editing && documentBlocks.length > 0 && Boolean(documents.data?.length);
  // Filtered down to nothing in every Documents block (that had something
  // before the filter): say so, with a way back.
  const noMatch =
    showFilters &&
    tagFilter.length > 0 &&
    documentBlocks.every((block) => isBlockEmpty(blockContent(block, sources))) &&
    documentBlocks.some((block) => !isBlockEmpty(blockContent(block, { ...sources, documents: documents.data })));

  return (
    <PageLayout
      backTo={landingHref(roomId)}
      backLabel={t('roomLanding.home')}
      roomId={roomId}
      showIndex
      index={section ? { current: section.id, detail: indexDetail(section, sources) } : undefined}
    >
      <DocumentMentionsProvider roomId={roomId} currentUserId={currentUserId}>
      {sections.isPending && <SectionLoader />}
      {sections.isError && <Text c="red">{t('roomLanding.loadError')}</Text>}
      {sections.data && !section && <Text c="dimmed">{t('roomLanding.notFound')}</Text>}
      {section && (
        <>
          <PageHeading
            crumbs={[{ label: room.data?.name ?? t('roomLanding.home'), to: landingHref(roomId) }]}
            title={canEdit && editing ? <SectionTitleEditor roomId={roomId} section={section} /> : sectionTitle(section)}
            titleAfter={
              canEdit && (
                <Group gap={4} wrap="nowrap">
                  {editing && <SectionImageButton roomId={roomId} section={section} />}
                  <EditModeButton editing={editing} onChange={setEditing} />
                </Group>
              )
            }
            actions={
              room.data &&
              me &&
              !readOnly && (
                <RoomTitleActions
                  roomId={roomId}
                  roomName={room.data.name}
                  isAdmin={me.isAdmin}
                  isMaster={isMaster}
                  canImport={canCreate}
                  currentUserId={currentUserId}
                  onLeft={() => navigate('/rooms')}
                  viewAsMembers={isMaster ? viewAsCandidates(members.data!) : undefined}
                  createActions={createActions}
                />
              )
            }
            description={
              canEdit && editing ? (
                <SectionDescriptionEditor roomId={roomId} section={section} />
              ) : (
                section.description && markdownToPlain(section.description, { separator: ' ' })
              )
            }
          />
          {showFilters && (
            <Group gap="sm" align="flex-end" wrap="wrap" className="documents-controls-panel">
              <TagFilter
                tags={sources.tags}
                value={tagFilter}
                onChange={setTagFilter}
                maw={{ base: '100%', sm: 320 }}
              />
              <Select
                aria-label={t('documents.sortLabel')}
                data={[
                  { value: 'name-asc', label: t('documents.sortNameAsc') },
                  { value: 'name-desc', label: t('documents.sortNameDesc') },
                ]}
                value={sort}
                onChange={(value) => value && setSort(value as DocumentSort)}
                allowDeselect={false}
                w={{ base: 'calc(50% - var(--mantine-spacing-sm) / 2)', sm: 180 }}
              />
            </Group>
          )}
          {noMatch && (
            <Group gap="xs">
              <Text c="dimmed">{t('documents.noMatchForTags', { count: tagFilter.length })}</Text>
              <Button size="xs" variant="subtle" onClick={() => setTagFilter([])}>
                {t('documents.showAll')}
              </Button>
            </Group>
          )}
          {canEdit && editing ? (
            <SectionEditor roomId={roomId} section={section} sources={sources} currentUserId={currentUserId} />
          ) : (
            <SectionBlocks
              roomId={roomId}
              section={section}
              sources={sources}
              isMaster={isMaster}
              currentUserId={currentUserId}
              filtered={noMatch}
            />
          )}
        </>
      )}
      <CreateDocumentModal
        opened={creatingDocument}
        onClose={() => setCreatingDocument(false)}
        roomId={roomId}
        canManageTags={canManageTags(me)}
        defaultVisibility={room.data?.defaultVisibility}
      />
      {creatingMap && (
        <CreateMapModal
          roomId={roomId}
          // `creatingMap` needs `me`, so the members have loaded.
          members={members.data!}
          creatorId={currentUserId}
          defaultVisibility={room.data?.defaultVisibility}
          onClose={() => setCreatingMap(false)}
        />
      )}
      </DocumentMentionsProvider>
    </PageLayout>
  );
}

/** The Section's blocks for reading; a short empty state when none has anything to show. */
function SectionBlocks({
  roomId,
  section,
  sources,
  isMaster,
  currentUserId,
  filtered,
}: {
  roomId: string;
  section: LandingSection;
  sources: BlockSources;
  isMaster: boolean;
  currentUserId: string;
  /** The Tag filter emptied every Documents block: that is said above, not as an empty Section. */
  filtered: boolean;
}) {
  const { t } = useTranslation();
  const contents = section.blocks.map((block) => blockContent(block, sources));
  const allEmpty = contents.every(isBlockEmpty);
  if (allEmpty && !isMaster && filtered && section.blocks.length > 0) return null;
  if (section.blocks.length === 0 || (allEmpty && !isMaster)) {
    return <Text c="dimmed">{t('roomLanding.sectionEmpty')}</Text>;
  }
  return (
    <Stack gap="xl" data-tour="section-blocks">
      {section.blocks.map((block, index) =>
        block.kind === 'clocks' ? (
          <ClockBlock
            key={block.id}
            roomId={roomId}
            block={block}
            heading={blockHeading(block, sources.tags)}
            isMaster={isMaster}
            currentUserId={currentUserId}
          />
        ) : block.kind === 'tool' ? (
          <ToolBlock
            key={block.id}
            roomId={roomId}
            sectionId={section.id}
            block={block}
            heading={blockHeading(block, sources.tags)}
            tool={sources.tools?.tools.find((tool) => tool.moduleId === block.moduleId)}
            revision={sources.tools?.revision ?? 0}
            loading={!sources.tools}
            isMaster={isMaster}
          />
        ) : (
        <SectionBlock
          key={block.id}
          roomId={roomId}
          block={block}
          heading={blockHeading(block, sources.tags)}
          content={contents[index]}
          isMaster={isMaster}
          cardActions
        />
        ),
      )}
    </Stack>
  );
}

/** What the Index lists of the Section on screen: each block with its groups or features. */
function indexDetail(section: LandingSection, sources: BlockSources) {
  return {
    title: sectionTitle(section),
    entries: section.blocks.map((block) => ({
      id: block.id,
      label: blockHeading(block, sources.tags),
      children:
        block.kind === 'documents'
          ? block.groups.map((group) => groupLabel(group, sources.tags))
          : block.kind === 'session_zero' && block.features.length > 1
            ? block.features.map(featureLabel)
            : [],
    })),
  };
}
