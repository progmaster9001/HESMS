import { AnimatePresence, motion } from 'framer-motion';
import { useLocation, useOutlet } from 'react-router-dom';
import { pageVariants } from '../motion/motion';

/**
 * Drop-in replacement for React Router's <Outlet /> that fades/rises between
 * pages using the centralized `pageVariants`. Needs `useOutlet()` rather than
 * rendering <Outlet/> directly — AnimatePresence detects an enter/exit by a
 * change of its *immediate child*, and <Outlet/> is the same element identity
 * across every navigation (React just re-renders it in place), so nothing
 * would ever "exit" for it to animate. useOutlet() instead returns the actual
 * matched page element, which we key by the URL and hand straight to
 * AnimatePresence, so a route change really does swap its child.
 */
export default function AnimatedOutlet() {
  const location = useLocation();
  const element = useOutlet();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={location.pathname} variants={pageVariants} initial="initial" animate="animate" exit="exit">
        {element}
      </motion.div>
    </AnimatePresence>
  );
}
