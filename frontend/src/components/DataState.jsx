import { Alert, Button, Loader, Paper, Stack, Text } from '@mantine/core';
import { motion } from 'framer-motion';
import { combineResources } from '../hooks/resourceStore';
import { fadeVariants } from '../motion/motion';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './DataState.module.css';
import { STATUS_COLORS } from '../theme/status';

/**
 * The four states of a data-driven screen in one place — Loading, Error, Empty, Success:
 *
 *   <DataState state={combineResources(departments, employees)} loadingLabel="Loading employees…"
 *              errorTitle="Unable to load employees." isEmpty={employees.data.length === 0}
 *              emptyLabel="No employees found.">
 *     {() => <EmployeeTable ... />}
 *   </DataState>
 *
 * `children` is a function so nothing that reads the data runs before the data exists. `card`
 * wraps the loading/error/empty states in the same bordered card the app's pages use. Loading shows
 * in the middle of the space below the page's header — or of the whole window with `fullScreen`
 * (the app's own start, before there's a sidebar). `compact` is for a section of a page or a dialog:
 * just the loader and its label, no taller than they are.
 */
export default function DataState({
  state,
  loadingLabel = 'Loading…',
  errorTitle = 'Unable to load data.',
  isEmpty = false,
  emptyLabel = 'Nothing here yet.',
  card = false,
  fullScreen = false,
  compact = false,
  children,
}) {
  // A single hook result goes through the same rules as several (see combineResources).
  const { isLoading, error, reload } = 'status' in state ? combineResources(state) : state;

  let fallback = null;
  if (isLoading) {
    fallback = (
      <Stack gap="sm" align="center" justify="center" className={classes.loading} data-full-screen={fullScreen || undefined} data-compact={compact || undefined} role="status" aria-live="polite">
        <Loader size="md" />
        <Text size="sm" c="dimmed">
          {loadingLabel}
        </Text>
      </Stack>
    );
  } else if (error) {
    fallback = (
      <div className={classes.box}>
        <Alert color={STATUS_COLORS.danger} variant="light" radius="md" title={errorTitle} role="alert" className={classes.alert}>
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{getErrorMessage(error)}</Text>
            {reload && (
              <Button size="compact-sm" variant="light" color="red" onClick={reload}>
                Try again
              </Button>
            )}
          </Stack>
        </Alert>
      </div>
    );
  } else if (isEmpty) {
    fallback = (
      <Text size="sm" c="dimmed" ta="center" className={classes.box}>
        {emptyLabel}
      </Text>
    );
  }

  const wrap = (node) =>
    card ? (
      <Paper withBorder radius="lg" shadow="xs">
        {node}
      </Paper>
    ) : (
      node
    );

  if (fallback) return wrap(fallback);

  // The content fades in, but is never held back waiting for the loader's exit animation (which
  // wouldn't run at all in a background tab).
  return (
    <motion.div variants={fadeVariants} initial="initial" animate="animate">
      {children()}
    </motion.div>
  );
}
