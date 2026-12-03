export type Entry = {
  id: number;
  project: string;
  description: string;
  hours: number;
  date: string;
  created_at: string;
};

export type EntryForm = { project: string; description: string; hours: string; date: string };
export type Summary = { project: string; hours: number };
export type EntryPage = { items: Entry[]; total: number; page: number; page_size: number };
export type Filters = { start_date: string; end_date: string; project: string };

export function localDate(value = new Date()) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function periodDates(period: string): { start_date: string; end_date: string } {
  const today = new Date();
  if (period === "all") return { start_date: "", end_date: "" };
  if (period === "today") return { start_date: localDate(), end_date: localDate() };
  if (period === "week") {
    const start = new Date(today);
    start.setDate(today.getDate() - (today.getDay() + 6) % 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { start_date: localDate(start), end_date: localDate(end) };
  }
  return {
    start_date: localDate(new Date(today.getFullYear(), today.getMonth(), 1)),
    end_date: localDate(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
  };
}

export function queryFor(filters: Filters, includeProject = true) {
  const query = new URLSearchParams();
  if (filters.start_date) query.set("start_date", filters.start_date);
  if (filters.end_date) query.set("end_date", filters.end_date);
  if (includeProject && filters.project) query.set("project", filters.project);
  return query;
}

export const formatHours = (hours: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(hours);

export const projectColors = [
  { dot: "bg-[#718468]", pill: "bg-[#edf2e9] text-[#536b48]", hex: "#718468" },
  { dot: "bg-[#a0abc0]", pill: "bg-[#eef0f7] text-[#73819d]", hex: "#a0abc0" },
  { dot: "bg-[#cca981]", pill: "bg-[#f8efe4] text-[#a3835d]", hex: "#cca981" },
  { dot: "bg-[#b49fad]", pill: "bg-[#f5edf1] text-[#9e7e94]", hex: "#b49fad" },
];

export const demoEntries: Entry[] = [
  ["Website redesign", "Homepage wireframes & exploration", 3.5],
  ["Brand identity", "Visual direction & moodboard", 2],
  ["Website redesign", "Design system components", 4],
  ["Mobile app", "Onboarding flow refinements", 2.5],
  ["Consulting", "Client strategy session", 1.5],
  ["Brand identity", "Logo concepts & iterations", 3],
  ["Website redesign", "Responsive layout design", 4],
  ["Mobile app", "User research synthesis", 2.5],
  ["Website redesign", "Client feedback & revisions", 3],
  ["Consulting", "Project planning", 1],
  ["Brand identity", "Typography exploration", 3],
  ["Mobile app", "Interaction design", 2.5],
].map(([project, description, hours], index) => {
  const day = new Date();
  day.setDate(Math.max(1, day.getDate() - Math.floor(index / 2)));
  return { id: 12 - index, project: String(project), description: String(description), hours: Number(hours), date: localDate(day), created_at: day.toISOString() };
});
