import { useState } from 'react';
import { Anchor, Badge, Collapse, Group, Stack, Title, UnstyledButton } from '@mantine/core';
import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useBacklinks } from '../../hooks/useBacklinks';
import { useBackState } from '../../lib/backNav';
import { backlinkHref } from '../../lib/backlinks';
import { displayNameFor } from '../../lib/members';
import { PageCard } from '../PageCard';
import { MentionText } from './MentionText';
import { markdownToPlain } from '../../lib/markdownText';
import type { Backlink, BacklinkTarget } from '../../types/backlink';
import type { Member } from '../../types/member';

interface BacklinksProps {
  roomId: string;
  target: BacklinkTarget;
  members: Member[];
}

/**
 * "Mentioned in" (spec 20 Decisions 4, 6 and 8): the Documents that mention
 * a Document or a Tag, each with where it does (the description, a Note, a
 * Comment) and the text around it, its mentions under their targets' current
 * names (the excerpt keeps the tokens). The backend already left out what the
 * viewer may not see. Collapsible (closed by default), and not shown at all while empty.
 */
export function Backlinks({ roomId, target, members }: BacklinksProps) {
  const { t } = useTranslation();
  const backState = useBackState();
  const backlinks = useBacklinks(roomId, target);
  const [expanded, setExpanded] = useState(false);
  const groups = backlinks.data ?? [];

  if (groups.length === 0) {
    return null;
  }

  const count = groups.reduce((total, group) => total + group.mentions.length, 0);
  const where = (mention: Backlink) => {
    if (mention.kind === 'note') {
      return t('backlinks.inNote', { title: mention.noteTitle });
    }
    if (mention.kind === 'comment') {
      return t('backlinks.inComment', { name: displayNameFor(members, mention.commentAuthorId!) });
    }
    return t('backlinks.inDescription');
  };

  return (
    <PageCard py={expanded ? 'md' : 'xs'}>
      <Stack gap="xs" data-testid="backlinks">
        <UnstyledButton
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          style={{ alignSelf: 'flex-start' }}
        >
          <Group gap="xs">
            {expanded ? (
              <CaretDownIcon size={18} aria-hidden="true" />
            ) : (
              <CaretRightIcon size={18} aria-hidden="true" />
            )}
            <Title order={2} fz="h3" style={{ fontFamily: 'var(--font-display)' }}>
              {t('backlinks.title')}
            </Title>
            <Badge variant="light" color="gray">
              {count}
            </Badge>
          </Group>
        </UnstyledButton>
        <Collapse expanded={expanded}>
          <Stack gap="md">
            {groups.map((group) => (
              <Stack key={group.documentId} gap={6}>
                <Anchor
                  component={Link}
                  to={`/rooms/${roomId}/documents/${group.documentId}`}
                  state={backState}
                  fw={600}
                  c="var(--accent-primary)"
                >
                  {group.documentName}
                </Anchor>
                {group.mentions.map((mention, index) => (
                  <Stack
                    key={index}
                    gap={2}
                    pl="sm"
                    style={{ borderLeft: '2px solid var(--border-default)' }}
                  >
                    <Anchor
                      component={Link}
                      to={backlinkHref(roomId, group.documentId, mention)}
                      state={backState}
                      size="xs"
                      c="dimmed"
                    >
                      {where(mention)}
                    </Anchor>
                    <MentionText size="sm" text={markdownToPlain(mention.excerpt, { separator: ' ' })} style={{ overflowWrap: 'anywhere' }} />
                  </Stack>
                ))}
              </Stack>
            ))}
          </Stack>
        </Collapse>
      </Stack>
    </PageCard>
  );
}
