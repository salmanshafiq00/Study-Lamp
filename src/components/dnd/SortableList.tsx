"use client";

import * as React from "react";
import {
  DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove, sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

interface SortableListProps<T> {
  items: T[];
  getId: (item: T) => string;
  onReorder: (newItems: T[]) => void;
  renderItem: (item: T, dragHandleProps: any, index: number) => React.ReactNode;
  className?: string;
}

/** A single-column, drag-reorderable list. Persists the new order via
 *  onReorder (caller is responsible for the Firestore write). */
export function SortableList<T>({ items, getId, onReorder, renderItem, className }: SortableListProps<T>) {
  const reducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const listRef = React.useRef<HTMLDivElement>(null);
  const flipRefs = React.useRef(new Map<string, HTMLDivElement>());
  const prevTopsRef = React.useRef(new Map<string, number>());
  const justDraggedRef = React.useRef(false);

  const setFlipRef = React.useCallback((id: string) => (node: HTMLDivElement | null) => {
    if (node) flipRefs.current.set(id, node);
    else flipRefs.current.delete(id);
  }, []);

  const orderKey = items.map(getId).join("\0");

  React.useLayoutEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const containerTop = container.getBoundingClientRect().top;
    const nextTops = new Map<string, number>();

    flipRefs.current.forEach((node, id) => {
      nextTops.set(id, node.getBoundingClientRect().top - containerTop);
    });

    const prevTops = prevTopsRef.current;
    const skipFlip = reducedMotion || justDraggedRef.current || prevTops.size === 0;
    justDraggedRef.current = false;

    if (!skipFlip) {
      const animatedNodes: HTMLDivElement[] = [];
      flipRefs.current.forEach((node, id) => {
        const prevTop = prevTops.get(id);
        const nextTop = nextTops.get(id);
        if (prevTop === undefined || nextTop === undefined) return;
        const delta = prevTop - nextTop;
        if (Math.abs(delta) < 2 || Math.abs(delta) > 600) return;
        node.style.transition = "none";
        node.style.transform = `translate3d(0, ${delta}px, 0)`;
        animatedNodes.push(node);
      });

      if (animatedNodes.length > 0) {
        // Flush initial inverted positions before transitioning back to 0.
        void container.offsetHeight;
        animatedNodes.forEach((node) => {
          node.style.transition = "transform var(--motion-base) var(--ease-enter)";
          node.style.transform = "";
          const onDone = (event: TransitionEvent) => {
            if (event.target !== node || event.propertyName !== "transform") return;
            node.style.transition = "";
            node.removeEventListener("transitionend", onDone);
          };
          node.addEventListener("transitionend", onDone);
        });
      }
    }

    prevTopsRef.current = nextTops;
  }, [orderKey, reducedMotion]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((i) => getId(i) === active.id);
    const newIndex = items.findIndex((i) => getId(i) === over.id);
    justDraggedRef.current = true;
    onReorder(arrayMove(items, oldIndex, newIndex));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map(getId)} strategy={verticalListSortingStrategy}>
        <div ref={listRef} className={className}>
          {items.map((item, index) => {
            const id = getId(item);
            return (
              <SortableRow key={id} id={id} reducedMotion={reducedMotion} flipRef={setFlipRef(id)}>
                {(dragHandleProps) => renderItem(item, dragHandleProps, index)}
              </SortableRow>
            );
          })}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({
  id,
  reducedMotion,
  flipRef,
  children,
}: {
  id: string;
  reducedMotion: boolean;
  flipRef: (node: HTMLDivElement | null) => void;
  children: (dragHandleProps: any) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: reducedMotion ? "none" : transition ? "transform var(--motion-base) var(--ease-enter)" : undefined,
    opacity: isDragging ? 0.6 : 1,
  };
  // Drag handles need `touch-action: none`, or mobile browsers intercept the
  // initial touch as a page-scroll gesture before dnd-kit's PointerSensor
  // (distance activation constraint) ever gets a chance to start the drag —
  // the most common reason drag-and-drop "does nothing" on touch devices.
  const dragHandleProps = { ...attributes, ...listeners, style: { touchAction: "none" as const } };

  return (
    <div ref={setNodeRef} style={style}>
      <div ref={flipRef}>
        {children(dragHandleProps)}
      </div>
    </div>
  );
}
