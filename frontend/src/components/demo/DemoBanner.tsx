import { useEffect, useRef } from 'react';
import { Button, Group, Menu, SegmentedControl, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { DotsThreeVerticalIcon, FlaskIcon } from '@phosphor-icons/react';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { useQueryClient } from '@tanstack/react-query';
import { matchPath, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { DEMO_DOCUMENTS_PATH, exitDemo } from '../../lib/demo/demoMode';
import { VIEW_AS_PARAM } from '../../lib/viewAs';
import { useViewAs } from '../../hooks/useViewAs';
import { useGoToTourStep } from '../../lib/demo/tour';
import { DemoTour } from './DemoTour';

// The sample Room's Players (`lib/demo/demoData.ts`): fixed, so the switch
// needs no request.
const DEMO_PLAYERS = [
  { id: 'd3e0c0de-0000-4000-8000-000000000002', name: 'Marco' },
  { id: 'd3e0c0de-0000-4000-8000-000000000003', name: 'Giulia' },
] as const;

// The pages a switch of viewer stays on; from any other it opens the sample
// Room's Documents.
const PREVIEW_PAGES = ['/rooms/:roomId/documents/*', '/rooms/:roomId/maps/*', '/rooms/:roomId/glossary'];

/**
 * The bar under the top bar while the Demo is on (spec 45_2, Decision 13):
 * what this is, who the visitor sees the Room as (the Master, or a Player
 * through spec 22b's preview), the guided tour (spec 45_3) and the ways out.
 * On a phone it keeps to one line (ticket 84 Decision 12): "Demo", the viewer
 * switch and a "⋮" holding the tour and the ways out.
 */
export function DemoBanner() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const queryClient = useQueryClient();
  const viewAs = useViewAs();
  const goToStep = useGoToTourStep();
  const wide = useMediaQuery('(min-width: 48em)', true);

  // The sample content follows the UI language (Italian or English): a
  // change of language reloads it.
  const shownLanguage = useRef(i18n.language);
  useEffect(() => {
    if (shownLanguage.current === i18n.language) return;
    shownLanguage.current = i18n.language;
    void queryClient.invalidateQueries();
  }, [i18n.language, queryClient]);

  // A full page load, like entering the Demo: the open page's queries are
  // bound to the cache they started in, so a switch in place would keep
  // showing what the previous viewer saw.
  const switchTo = (userId: string) => {
    const onRoomPage = PREVIEW_PAGES.some((pattern) => matchPath(pattern, location.pathname));
    const pathname = onRoomPage ? location.pathname : DEMO_DOCUMENTS_PATH;
    window.location.assign(userId === 'master' ? pathname : `${pathname}?${VIEW_AS_PARAM}=${userId}`);
  };

  const viewerSwitch = (
    <SegmentedControl
      size="xs"
      aria-labelledby={wide ? 'demo-view-as' : undefined}
      aria-label={wide ? undefined : t('demo.viewAs')}
      value={viewAs?.userId ?? 'master'}
      onChange={switchTo}
      data={[
        { value: 'master', label: t('roles.master') },
        ...DEMO_PLAYERS.map((player) => ({ value: player.id, label: player.name })),
      ]}
    />
  );

  if (!wide) {
    return (
      <Group className="demo-banner" role="status" justify="space-between" gap="xs" px="sm" py={6} wrap="nowrap">
        <Group gap={6} wrap="nowrap">
          <FlaskIcon size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
          <Text size="sm" fw={600} title={t('demo.banner')}>
            {t('demo.short')}
          </Text>
        </Group>
        <Group gap={4} wrap="nowrap" data-tour="view-as">
          {viewerSwitch}
          <Menu position="bottom-end" shadow="md">
            <Menu.Target>
              <LabeledActionIcon variant="subtle" color="gray" aria-label={t('demo.menu')}>
                <DotsThreeVerticalIcon size={20} />
              </LabeledActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => goToStep(0)}>{t('demo.restartTour')}</Menu.Item>
              <Menu.Item onClick={() => exitDemo('/')}>{t('demo.exit')}</Menu.Item>
              <Menu.Item onClick={() => exitDemo('/login')}>{t('landing.signIn')}</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
        <DemoTour />
      </Group>
    );
  }

  return (
    <Group className="demo-banner" role="status" justify="space-between" gap="xs" px="sm" py={6}>
      <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
        <FlaskIcon size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
        <Text size="sm" fw={500}>
          {t('demo.banner')}
        </Text>
      </Group>
      <Group gap="xs">
        <Group gap="xs" data-tour="view-as">
          <Text size="sm" c="dimmed" component="span" id="demo-view-as">
            {t('demo.viewAs')}
          </Text>
          {viewerSwitch}
        </Group>
        <Button size="compact-sm" variant="default" onClick={() => goToStep(0)}>
          {t('demo.restartTour')}
        </Button>
        <Button size="compact-sm" variant="default" onClick={() => exitDemo('/')}>
          {t('demo.exit')}
        </Button>
        <Button size="compact-sm" onClick={() => exitDemo('/login')}>
          {t('landing.signIn')}
        </Button>
      </Group>
      <DemoTour />
    </Group>
  );
}
