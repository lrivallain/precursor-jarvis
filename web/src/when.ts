/** "à l'instant", "il y a 5 min", "hier 18:04", "12/12 09:30": when a session was last used. */
export function whenLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso.endsWith("Z") || /[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  const minutes = Math.round((now.getTime() - at.getTime()) / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const time = at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86400000);
  if (days === 0) return `aujourd'hui ${time}`;
  if (days === 1) return `hier ${time}`;
  const date = at.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  return `${date} ${time}`;
}
