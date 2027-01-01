import { Fragment, type ReactNode } from 'react';
import { Anchor, Group, Stack, Text, Title, VisuallyHidden } from '@mantine/core';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** One step up the hierarchy in a heading's breadcrumb (ticket 84 Decision 6). */
export interface Crumb {
  label: ReactNode;
  to: string;
}

interface PageHeadingProps {
  /** The page's name, its one `h1`. */
  title: ReactNode;
  /**
   * The small uppercase line above the title: on a Room's pages the Room's
   * name (its home page says "Home" there instead, since its title is the Room).
   */
  kicker?: ReactNode;
  /**
   * The way up instead of a plain kicker (ticket 84 Decision 6): the pages
   * above this one, outermost first, each a link, in the kicker's small type.
   */
  crumbs?: Crumb[];
  /**
   * Keeps the `h1` for screen readers and takes it off the screen, where a
   * control in `titleAfter` is the visible title (#552: Session 0's session
   * selector on a phone). The page still has its one `h1`.
   */
  titleHidden?: boolean;
  /** Small controls right after the title (an edit switch, a fold toggle). */
  titleAfter?: ReactNode;
  /** A dimmed line under the title. */
  description?: ReactNode;
  /** The page's own actions, on the right; they wrap under the title on a phone. */
  actions?: ReactNode;
  /**
   * A second, full-width row under the title row, above the rule (ticket
   * 490: Session 0's steps). Other pages have none.
   */
  below?: ReactNode;
  /** A class of the page's own beside `page-heading`, for a layout only it has (#552). */
  className?: string;
  /** A guided-tour target (spec 45_3) kept on the heading. */
  'data-tour'?: string;
}

/**
 * The way up from a page (ticket 84 Decision 6): its ancestors, outermost
 * first, each a link, in the kicker's small uppercase type.
 */
export function Crumbs({ crumbs }: { crumbs: Crumb[] }) {
  const { t } = useTranslation();
  return (
    <Text
      component="nav"
      aria-label={t('common.breadcrumb')}
      size="xs"
      c="dimmed"
      tt="uppercase"
      fw={600}
      className="page-heading-kicker page-heading-crumbs"
    >
      {crumbs.map((crumb, index) => (
        <Fragment key={crumb.to}>
          {index > 0 && <span aria-hidden="true"> › </span>}
          {/* Going up starts a fresh trail, like the hierarchy it follows. */}
          <Anchor component={Link} to={crumb.to} inherit c="dimmed" underline="hover">
            {crumb.label}
          </Anchor>
        </Fragment>
      ))}
    </Text>
  );
}

/**
 * Every page's heading row (spec 57c): optional kicker or breadcrumb (ticket 84), the `h1` at the h2
 * size, optional description, the page's actions on the right, and a fine rule
 * underneath (the `h1` can be kept for screen readers only, `titleHidden`). It replaces the three hand-made variants the pages had (kicker +
 * rule, rule only, nothing), so all pages start the same way. An optional
 * full-width row (`below`) sits under it, above the rule.
 */
export function PageHeading({
  title,
  kicker,
  crumbs,
  titleHidden = false,
  titleAfter,
  description,
  actions,
  below,
  className,
  'data-tour': dataTour,
}: PageHeadingProps) {
  return (
    <Stack gap="sm" className={className ? `page-heading ${className}` : 'page-heading'} data-tour={dataTour}>
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <Stack gap={2} style={{ minWidth: 0 }} className="page-heading-main">
          {crumbs && crumbs.length > 0 ? (
            <Crumbs crumbs={crumbs} />
          ) : (
            kicker && (
              <Text size="xs" c="dimmed" tt="uppercase" fw={600} className="page-heading-kicker">
                {kicker}
              </Text>
            )
          )}
          <Group gap="sm" wrap="nowrap" align="center" className="page-heading-title-row">
            {titleHidden ? (
              <VisuallyHidden component="h1">{title}</VisuallyHidden>
            ) : (
              <Title order={1} className="page-heading-title">
                {title}
              </Title>
            )}
            {titleAfter}
          </Group>
          {description && (
            <Text component="div" c="dimmed" size="sm" maw={720}>
              {description}
            </Text>
          )}
        </Stack>
        {actions && (
          <Group gap="xs" wrap="wrap" ml="auto" className="page-heading-actions">
            {actions}
          </Group>
        )}
      </Group>
      {below && <div className="page-heading-below">{below}</div>}
    </Stack>
  );
}
