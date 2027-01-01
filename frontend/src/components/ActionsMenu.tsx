import { Fragment, type ReactNode } from 'react';
import { ActionIcon, Anchor, Button, Group, Menu, Stack, Text } from '@mantine/core';
import { ArrowRightIcon, CaretDownIcon, DotsThreeIcon, ToolboxIcon } from '@phosphor-icons/react';
import { Link, type To } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** One entry of an Actions menu: a dialog to open (`onClick`) or a page to go to (`to`). */
export interface ActionItem {
  key: string;
  label: ReactNode;
  /** One dimmed line under the name, where the name alone doesn't say what it does. */
  description?: ReactNode;
  icon: ReactNode;
  onClick?: () => void;
  to?: To;
  /** Navigation state for `to` (the back trail). */
  state?: unknown;
  /** Destructive: drawn in the danger colour; put it in the last group. */
  danger?: boolean;
  disabled?: boolean;
  /** Left out when the viewer may not use it. */
  hidden?: boolean;
  'data-tour'?: string;
}

/** A titled group of entries; a group with nothing to show is left out, with its title. */
export interface ActionGroup {
  key: string;
  label?: ReactNode;
  items: ActionItem[];
}

interface ActionsMenuProps {
  groups: ActionGroup[];
  /** The button's accessible name, starting with the visible "Azioni" (e.g. "Azioni per la Stanza X"). */
  'aria-label'?: string;
  /** A link at the bottom (the Room's "All tools →", ticket 84 Decision 9). */
  footer?: { label: ReactNode; to: To; state?: unknown };
  'data-tour'?: string;
  /**
   * A small, quiet "⋯ Azioni" under a list item (a Comment, spec 88) instead
   * of the page heading's full button.
   */
  compact?: boolean;
  /**
   * A 40 px icon button with no word on it, where a heading has no room for
   * "Azioni" (a geographic map's on a phone, ticket #544); its name is the
   * `aria-label`, or "Azioni".
   */
  iconOnly?: boolean;
  /** The icon-only button's icon instead of the toolbox (#552: "⋮" on Session 0's heading on a phone). */
  icon?: ReactNode;
  /** A dimmed line first in the menu, saying something about the page and doing nothing. */
  note?: ReactNode;
}

/**
 * A page's actions behind one labelled button (ticket 84 Decision 8), instead
 * of a row of unlabelled icons: "Azioni" with an icon and a chevron, opening a
 * menu grouped under titles, each entry with its icon, its name and, where
 * needed, a line saying what it does. Renders nothing when no entry, footer
 * or note is left.
 */
export function ActionsMenu({
  groups,
  'aria-label': ariaLabel,
  footer,
  'data-tour': dataTour,
  compact = false,
  iconOnly = false,
  icon,
  note,
}: ActionsMenuProps) {
  const { t } = useTranslation();
  const shown = groups
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.hidden) }))
    .filter((group) => group.items.length > 0);
  if (shown.length === 0 && !footer && !note) return null;
  return (
    <Menu position={compact ? 'bottom-start' : 'bottom-end'} shadow="md" width={compact ? 260 : 300}>
      <Menu.Target>
        {iconOnly ? (
          <ActionIcon size={40} variant="default" aria-label={ariaLabel ?? t('common.actions')} data-tour={dataTour}>
            {icon ?? <ToolboxIcon size={18} aria-hidden="true" />}
          </ActionIcon>
        ) : (
          <Button
            variant={compact ? 'subtle' : 'default'}
            color={compact ? 'gray' : undefined}
            size={compact ? 'compact-sm' : undefined}
            leftSection={
              compact ? (
                <DotsThreeIcon size={18} weight="bold" aria-hidden="true" />
              ) : (
                <ToolboxIcon size={18} aria-hidden="true" />
              )
            }
            rightSection={compact ? undefined : <CaretDownIcon size={14} aria-hidden="true" />}
            aria-label={ariaLabel}
            data-tour={dataTour}
          >
            <span className="actions-menu-label">{t('common.actions')}</span>
          </Button>
        )}
      </Menu.Target>
      <Menu.Dropdown>
        {note && (
          <Text size="sm" c="dimmed" px="sm" py={6}>
            {note}
          </Text>
        )}
        {shown.map((group, index) => (
          <Fragment key={group.key}>
            {(index > 0 || note) && <Menu.Divider />}
            {group.label && <Menu.Label>{group.label}</Menu.Label>}
            {group.items.map((item) => {
              const content = (
                <Stack gap={0}>
                  <span>{item.label}</span>
                  {item.description && (
                    <Text size="xs" c="dimmed" lh={1.3}>
                      {item.description}
                    </Text>
                  )}
                </Stack>
              );
              const common = {
                leftSection: item.icon,
                color: item.danger ? 'danger' : undefined,
                disabled: item.disabled,
                'data-tour': item['data-tour'],
              };
              return item.to !== undefined ? (
                <Menu.Item key={item.key} component={Link} to={item.to} state={item.state} {...common}>
                  {content}
                </Menu.Item>
              ) : (
                <Menu.Item key={item.key} onClick={item.onClick} {...common}>
                  {content}
                </Menu.Item>
              );
            })}
          </Fragment>
        ))}
        {footer && (
          <>
            {shown.length > 0 && <Menu.Divider />}
            <Group justify="flex-end" px="xs" py={4}>
              <Anchor component={Link} to={footer.to} state={footer.state} size="sm">
                <Group gap={4} wrap="nowrap" component="span">
                  {footer.label}
                  <ArrowRightIcon size={14} aria-hidden="true" />
                </Group>
              </Anchor>
            </Group>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
