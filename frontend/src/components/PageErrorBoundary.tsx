import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Group, Stack, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/**
 * What a page shows when drawing it throws: a line saying so, with a reload
 * and a way back to the Rooms, instead of a blank screen.
 */
function PageErrorMessage() {
  const { t } = useTranslation();
  return (
    <Stack component="main" align="center" justify="center" gap="md" p="md" style={{ minHeight: '100svh' }}>
      <Text ta="center">{t('common.pageError')}</Text>
      <Group justify="center">
        <Button onClick={() => window.location.reload()}>{t('common.reload')}</Button>
        <Button component={Link} to="/rooms" variant="outline" color="gray">
          {t('common.backToMyRooms')}
        </Button>
      </Group>
    </Stack>
  );
}

interface Props {
  children: ReactNode;
  /**
   * When it changes, a failed page is drawn again. `App` passes the
   * location's key, which changes on every navigation, also to the same path
   * ("Back to my Rooms" from a failed `/rooms`).
   */
  resetKey: string;
}

interface State {
  failed: boolean;
  /** The `resetKey` the state belongs to. */
  key: string;
}

/**
 * Catches an error thrown while drawing a page, so one broken component
 * doesn't unmount the whole app into a blank screen. Navigating (`resetKey`)
 * tries again; the pages themselves are not remounted.
 */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Page failed to render', error, info.componentStack);
  }

  render() {
    return this.state.failed ? <PageErrorMessage /> : this.props.children;
  }
}
