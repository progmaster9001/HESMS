import { Component } from 'react';
import { Alert, Button, Code, Group, Stack, Text } from '@mantine/core';
import { STATUS_COLORS } from '../theme/status';

/**
 * Catches an error while a page draws, so the rest of the app (sidebar, header) stays up and the
 * page says what went wrong instead of the whole window turning white. `resetKey` (the URL) clears
 * it when another page is opened.
 *
 *   <PageErrorBoundary resetKey={location.pathname}>{page}</PageErrorBoundary>
 */
export default class PageErrorBoundary extends Component {
  state = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error) {
    return { error };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error, info) {
    console.error('This page stopped working:', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // A module that couldn't load — usually the app was updated or restarted while open.
    const stale = /dynamically imported module|Importing a module script failed|MantineProvider/i.test(String(error?.message));
    return (
      <Stack p="lg" maw={720}>
        <Alert color={STATUS_COLORS.danger} variant="light" radius="md" title="This page stopped working">
          <Stack gap="xs">
            <Text size="sm">
              {stale
                ? 'Part of the app couldn’t be loaded — it was probably updated or restarted while this page was open. Reloading usually fixes it.'
                : 'Something went wrong while showing this page. Reload to try again; if it keeps happening, send the message below to whoever looks after the app.'}
            </Text>
            <Code block>{String(error?.message ?? error)}</Code>
            <Group gap="xs">
              <Button size="xs" onClick={() => window.location.reload()}>
                Reload page
              </Button>
            </Group>
          </Stack>
        </Alert>
      </Stack>
    );
  }
}
