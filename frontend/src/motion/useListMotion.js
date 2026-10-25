import { useEntranceMotion } from './animationPreference';
import { listContainerVariants, listItemVariants } from './motion';

const STILL = {};

/**
 * The variants for a list whose rows come in one by one (motion.js' listContainerVariants and
 * listItemVariants) — or none below Animations: Full, where the rows are simply there.
 *
 *   const list = useListMotion();
 *   <MotionTbody variants={list.container} initial="hidden" animate="visible">…<MotionTr variants={list.item}>
 */
export default function useListMotion() {
  const entrances = useEntranceMotion();
  return entrances ? { container: listContainerVariants, item: listItemVariants } : { container: STILL, item: STILL };
}
