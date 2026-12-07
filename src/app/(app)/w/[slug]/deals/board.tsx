"use client";
// Kanban board (DEAL-002). Drag a card to reorder or change stage; the server
// recomputes the rank from the neighbours, applies the lifecycle and checks the
// version. Keyboard: focus a card, Space to pick up, arrows to move, Space to drop.
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  type CollisionDetection,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { Button, Input, Notice } from "@/components/ui/primitives";
import { moveDealAction } from "../_actions/crm";

export type BoardCard = {
  id: string;
  title: string;
  valueAmount: string | null;
  currency: string;
  company: string | null;
  contact: string | null;
  version: number;
};
export type BoardColumn = {
  stageId: string;
  name: string;
  kind: "OPEN" | "WON" | "LOST";
  probability: number | null;
  count: number;
  totals: { currency: string; amount: string }[];
  deals: BoardCard[];
};

type PendingMove = { dealId: string; toStageId: string; previousDealId: string | null; nextDealId: string | null; expectedVersion: number };

const COLUMN_PREFIX = "column:";

/** The column under the pointer wins; card corners decide only when the pointer is between columns. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length > 0) {
    const card = hits.find((h) => !String(h.id).startsWith(COLUMN_PREFIX));
    return card ? [card] : hits;
  }
  return closestCorners(args);
};

function formatValue(amount: string, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "code", maximumFractionDigits: 0 }).format(Number(amount));
  } catch {
    return `${currency} ${amount}`;
  }
}

function Card({ card, slug, dragging }: { card: BoardCard; slug: string; dragging?: boolean }) {
  return (
    <div className={`rounded-md border border-line bg-surface p-3 text-sm shadow-sm ${dragging ? "rotate-1 shadow-lg" : ""}`}>
      <Link href={`/w/${slug}/deals/${card.id}`} className="font-medium hover:underline" onPointerDown={(e) => e.stopPropagation()}>
        {card.title}
      </Link>
      {card.company || card.contact ? <p className="mt-0.5 truncate text-xs text-muted">{[card.company, card.contact].filter(Boolean).join(" · ")}</p> : null}
      <p className="tabular mt-1 text-xs font-medium">{card.valueAmount ? formatValue(card.valueAmount, card.currency) : <span className="text-faint">No value</span>}</p>
    </div>
  );
}

function SortableCard({ card, slug, disabled }: { card: BoardCard; slug: string; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      {...attributes}
      {...listeners}
      aria-roledescription="Deal card"
      className={disabled ? "" : "cursor-grab touch-none active:cursor-grabbing"}
    >
      <Card card={card} slug={slug} />
    </li>
  );
}

function Column({ column, slug, disabled }: { column: BoardColumn; slug: string; disabled: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN_PREFIX}${column.stageId}` });
  const tone = column.kind === "WON" ? "border-t-positive" : column.kind === "LOST" ? "border-t-faint" : "border-t-accent";
  return (
    <section aria-label={`${column.name} stage`} className={`flex w-72 shrink-0 flex-col rounded-lg border border-t-4 border-line bg-canvas ${tone}`}>
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{column.name}</h2>
          <span className="tabular text-xs text-muted">{column.count}</span>
        </div>
        <p className="tabular text-xs text-muted">
          {column.totals.length ? column.totals.map((t) => formatValue(t.amount, t.currency)).join(" + ") : "—"}
          {column.probability !== null && column.kind === "OPEN" ? ` · ${column.probability}%` : ""}
        </p>
      </header>
      <SortableContext items={column.deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className={`flex min-h-24 flex-1 flex-col gap-2 px-2 pb-3 ${isOver ? "bg-accent-soft/40" : ""}`}>
          {column.deals.map((card) => (
            <SortableCard key={card.id} card={card} slug={slug} disabled={disabled} />
          ))}
        </ul>
      </SortableContext>
      {column.count > column.deals.length ? <p className="px-3 pb-3 text-xs text-faint">Showing {column.deals.length} of {column.count}. Use the list view for the rest.</p> : null}
    </section>
  );
}

export function DealBoard({ slug, columns: initial, canMove }: { slug: string; columns: BoardColumn[]; canMove: boolean }) {
  const router = useRouter();
  const [columns, setColumns] = useState(initial);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingLost, setPendingLost] = useState<PendingMove | null>(null);
  const [lostReason, setLostReason] = useState("");
  const [, startTransition] = useTransition();
  const snapshot = useRef<BoardColumn[]>(initial);
  const origin = useRef<string | null>(null);

  // New server data (after router.refresh) replaces local state.
  const [synced, setSynced] = useState(initial);
  if (synced !== initial) {
    setSynced(initial);
    setColumns(initial);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const containerOf = (id: string, cols = columns) =>
    id.startsWith(COLUMN_PREFIX) ? id.slice(COLUMN_PREFIX.length) : cols.find((c) => c.deals.some((d) => d.id === id))?.stageId;

  const activeCard = useMemo(() => columns.flatMap((c) => c.deals).find((d) => d.id === activeId) ?? null, [columns, activeId]);

  function onDragStart(e: DragStartEvent) {
    setError(null);
    snapshot.current = columns;
    origin.current = containerOf(String(e.active.id)) ?? null;
    setActiveId(String(e.active.id));
  }

  function onDragOver(e: DragOverEvent) {
    const { active, over } = e;
    if (!over) return;
    const from = containerOf(String(active.id));
    const to = containerOf(String(over.id));
    if (!from || !to || from === to) return;
    setColumns((cols) => {
      const card = cols.find((c) => c.stageId === from)!.deals.find((d) => d.id === active.id)!;
      return cols.map((c) => {
        if (c.stageId === from) return { ...c, deals: c.deals.filter((d) => d.id !== active.id) };
        if (c.stageId === to) {
          const overIndex = c.deals.findIndex((d) => d.id === over.id);
          const index = overIndex >= 0 ? overIndex : c.deals.length;
          return { ...c, deals: [...c.deals.slice(0, index), card, ...c.deals.slice(index)] };
        }
        return c;
      });
    });
  }

  function commit(move: PendingMove, lost?: string) {
    startTransition(async () => {
      const result = await moveDealAction(slug, { ...move, lostReason: lost ?? null, source: "BOARD" });
      if (!result.ok) {
        setColumns(snapshot.current);
        setError(result.error);
      }
      router.refresh();
    });
  }

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    setActiveId(null);
    if (!over) {
      setColumns(snapshot.current);
      return;
    }
    const to = containerOf(String(over.id));
    if (!to) return;
    let next = columns;
    const column = columns.find((c) => c.stageId === to)!;
    const oldIndex = column.deals.findIndex((d) => d.id === active.id);
    const overIndex = column.deals.findIndex((d) => d.id === over.id);
    if (overIndex >= 0 && oldIndex !== overIndex) {
      next = columns.map((c) => (c.stageId === to ? { ...c, deals: arrayMove(c.deals, oldIndex, overIndex) } : c));
      setColumns(next);
    }
    const deals = next.find((c) => c.stageId === to)!.deals;
    const index = deals.findIndex((d) => d.id === active.id);
    const before = snapshot.current.find((c) => c.stageId === origin.current)?.deals.map((d) => d.id) ?? [];
    if (to === origin.current && before.indexOf(String(active.id)) === index) return; // dropped where it was
    const card = deals[index]!;
    const move: PendingMove = {
      dealId: card.id,
      toStageId: to,
      previousDealId: deals[index - 1]?.id ?? null,
      nextDealId: deals[index + 1]?.id ?? null,
      expectedVersion: card.version,
    };
    const target = next.find((c) => c.stageId === to)!;
    const fromKind = snapshot.current.find((c) => c.stageId === origin.current)?.kind;
    if (target.kind === "LOST" && fromKind !== "LOST") {
      setLostReason("");
      setPendingLost(move);
      return;
    }
    commit(move);
  }

  return (
    <>
      {error ? (
        <div className="mb-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      ) : null}
      {pendingLost ? (
        <div role="dialog" aria-modal="true" aria-labelledby="lost-title" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4">
          <form
            className="w-full max-w-sm space-y-3 rounded-lg border border-line bg-surface p-5 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault();
              if (!lostReason.trim()) return;
              const move = pendingLost;
              setPendingLost(null);
              commit(move, lostReason.trim());
            }}
          >
            <h2 id="lost-title" className="font-semibold">
              Why was this deal lost?
            </h2>
            <Input autoFocus value={lostReason} onChange={(e) => setLostReason(e.target.value)} placeholder="e.g. Chose a cheaper agency" maxLength={500} aria-label="Lost reason" />
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setPendingLost(null);
                  setColumns(snapshot.current);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!lostReason.trim()}>
                Mark as lost
              </Button>
            </div>
          </form>
        </div>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          setColumns(snapshot.current);
        }}
      >
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
          {columns.map((column) => (
            <Column key={column.stageId} column={column} slug={slug} disabled={!canMove} />
          ))}
        </div>
        <DragOverlay>{activeCard ? <Card card={activeCard} slug={slug} dragging /> : null}</DragOverlay>
      </DndContext>
    </>
  );
}
