import { movementLabel, movementTone, TONE_CLASS } from "@/cash/movements";

/** شارة نوع الحركة بلونها الثابت. kind = "expense" لعرض المصروف. */
export function MovementBadge({ kind, direction, drawer }: { kind: string; direction: string; drawer: number }) {
  const label = kind === "expense" ? "مصروف" : movementLabel(kind, direction, drawer);
  const tone = kind === "expense" ? "expense" : movementTone(kind, direction, drawer);
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${TONE_CLASS[tone]}`}>
      {label}
    </span>
  );
}
