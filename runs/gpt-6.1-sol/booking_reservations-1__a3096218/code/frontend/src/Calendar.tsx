import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { localDate } from "./api";

type Props = { value: string; onChange: (value: string) => void };

export default function Calendar({ value, onChange }: Props) {
  const [month, setMonth] = useState(() => new Date(`${value.slice(0, 7)}-01T12:00:00`));
  const today = localDate();
  const start = month.getDay();
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((start + count) / 7) * 7;

  function move(direction: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + direction, 1, 12));
  }

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <span className="text-sm font-semibold">{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</span>
        <div className="flex gap-1">
          <button type="button" onClick={() => move(-1)} aria-label="Previous month" className="rounded-md p-1.5 text-muted transition hover:bg-sage hover:text-forest"><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => move(1)} aria-label="Next month" className="rounded-md p-1.5 text-muted transition hover:bg-sage hover:text-forest"><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-2 text-center">
        {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <span key={index} className="pb-2 text-[10px] font-medium text-muted">{day}</span>)}
        {Array.from({ length: cells }, (_, index) => {
          const number = index - start + 1;
          if (number < 1 || number > count) return <span key={index} />;
          const day = localDate(new Date(month.getFullYear(), month.getMonth(), number, 12));
          const selected = day === value;
          return (
            <button
              type="button"
              key={index}
              onClick={() => onChange(day)}
              aria-label={new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "full" })}
              aria-pressed={selected}
              aria-current={day === today ? "date" : undefined}
              className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs transition ${selected ? "bg-forest font-semibold text-white shadow-sm" : "hover:bg-sage"} ${day < today && !selected ? "text-muted/60" : ""}`}
            >
              {number}
              {day === today && !selected && <span className="absolute bottom-1 h-0.5 w-0.5 rounded-full bg-forest" />}
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-[11px] text-muted">
        <span className="flex items-center gap-1.5"><span className="h-1 w-1 rounded-full bg-forest" /> Today</span>
        <button type="button" className="font-medium text-forest hover:underline" onClick={() => { setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12)); onChange(today); }}>Back to today</button>
      </div>
    </div>
  );
}
