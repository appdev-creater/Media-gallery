import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { pushBackHandler } from "../lib/backRegistry";

interface MobileBottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxHeightClass?: string;
  surfaceClassName?: string;
  ariaLabel?: string;
  desktopHidden?: boolean;
}

export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  open,
  onClose,
  children,
  maxHeightClass = "max-h-[82vh]",
  surfaceClassName = "border-t border-black/10 bg-[#F4F4F6] dark:border-white/15 dark:bg-[#121318]",
  ariaLabel,
  desktopHidden = true,
}) => {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      setDragging(false);
      return;
    }
    return pushBackHandler(() => {
      onCloseRef.current();
      return true;
    });
  }, [open]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const scroller = scrollContainerRef.current;
    const target = e.target as HTMLElement;
    const onHandle = Boolean(target.closest("[data-sheet-handle]"));
    if (!onHandle && scroller && scroller.scrollTop > 4) {
      startYRef.current = null;
      return;
    }
    startYRef.current = e.touches[0].clientY;
    startTimeRef.current = Date.now();
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startYRef.current;
    if (dy > 6) {
      const scroller = scrollContainerRef.current;
      if (scroller && scroller.scrollTop > 4) {
        startYRef.current = null;
        setDragY(0);
        setDragging(false);
        return;
      }
      setDragging(true);
      setDragY(dy);
    } else if (dragging) {
      setDragY(0);
    }
  };

  const handleTouchEnd = () => {
    if (startYRef.current === null) return;
    const elapsed = Math.max(1, Date.now() - startTimeRef.current);
    const velocity = dragY / elapsed;
    const shouldClose = dragY > 90 || (dragY > 36 && velocity > 0.45);
    startYRef.current = null;
    setDragging(false);
    if (shouldClose) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  const backdropOpacity = Math.max(0.15, 1 - dragY / 320);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: backdropOpacity }}
          exit={{ opacity: 0 }}
          transition={{ duration: dragging ? 0 : 0.18 }}
          data-no-tab-swipe="true"
          className={`fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-xs ${
            desktopHidden ? "md:hidden" : ""
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          onClick={onClose}
        >
          <motion.div
            ref={scrollContainerRef}
            initial={{ y: "100%" }}
            animate={{ y: dragY }}
            exit={{ y: "100%" }}
            transition={
              dragging
                ? { type: "tween", duration: 0 }
                : { type: "spring", damping: 32, stiffness: 380, mass: 0.8 }
            }
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            className={`w-full ${maxHeightClass} overflow-y-auto rounded-t-3xl px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-2 shadow-2xl ${surfaceClassName}`}
          >
            <div
              data-sheet-handle="true"
              className="flex w-full cursor-grab items-center justify-center py-2 active:cursor-grabbing"
            >
              <div className="h-1 w-10 rounded-full bg-zinc-400/60 dark:bg-white/25" />
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface MobileMenuPageViewProps {
  pageKey: string;
  direction: number;
  children: React.ReactNode;
}

export const MobileMenuPageView: React.FC<MobileMenuPageViewProps> = ({
  pageKey,
  direction,
  children,
}) => {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pageKey}
        initial={{ opacity: 0, x: direction >= 0 ? 28 : -28 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: direction >= 0 ? -24 : 24 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};
