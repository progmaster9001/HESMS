import { AnimatePresence, motion } from 'framer-motion';
import { Skeleton } from '@mantine/core';
import { fadeVariants } from './motion';

/**
 * Cross-fades between a loading state and real content, using the centralized
 * fade variant. Data-driven pages use components/DataState.jsx instead (which
 * also covers error/empty states and doesn't wait on the exit animation); this
 * remains for a simple skeleton-to-content swap:
 *
 *   const { data, isLoading } = useEmployees();
 *   <LoadingTransition loading={isLoading}>
 *     {data && <EmployeeTable data={data} />}
 *   </LoadingTransition>
 *
 * Pass `skeleton` to control what shows while loading (defaults to a plain
 * Mantine Skeleton sized by `minHeight`).
 */
export default function LoadingTransition({ loading, children, skeleton, minHeight = 120 }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {loading ? (
        <motion.div key="loading" variants={fadeVariants} initial="initial" animate="animate" exit="exit">
          {skeleton ?? <Skeleton height={minHeight} radius="md" />}
        </motion.div>
      ) : (
        <motion.div key="content" variants={fadeVariants} initial="initial" animate="animate" exit="exit">
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
