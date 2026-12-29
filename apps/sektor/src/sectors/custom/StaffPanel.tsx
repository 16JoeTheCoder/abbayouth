/** Owner-only AbbaYouth staff list (the `roles` table). The server enforces every rule; this only shows them. */
import { Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { confirmDialog, toast } from "../../admin/lib/dialog";
import { timeAgo } from "../../admin/lib/format";
import { Empty, ErrorState, IconButton, PageHeader, Skeleton } from "../../admin/ui/kit";

interface Row { email: string; role: string; added_at: number; added_by: string | null; last_seen: number | null }
interface Person { email: string; roles: string[]; addedAt: number; addedBy: string | null; lastSeen: number | null }

const ROLES: Record<string, string> = { admin: "Admin", shop_manager: "Shop manager", registration: "Registration" };
const label = (role: string) => (role === "creator" ? "Creator" : (ROLES[role] ?? role));
const when = (at: number) => new Date(at).toISOString();

async function call<T>(change?: object): Promise<T> {
  const res = await fetch("/api/host/staff", change ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) } : undefined);
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? "The staff list could not be reached.");
  return data;
}

function group(rows: Row[]): Person[] {
  const people = new Map<string, Person>();
  for (const row of rows) {
    const person = people.get(row.email);
    if (!person) people.set(row.email, { email: row.email, roles: [row.role], addedAt: row.added_at, addedBy: row.added_by, lastSeen: row.last_seen });
    else {
      person.roles.push(row.role);
      if (row.added_at < person.addedAt) Object.assign(person, { addedAt: row.added_at, addedBy: row.added_by });
    }
  }
  return [...people.values()];
}

export default function StaffPanel() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try { setPeople(group((await call<{ roles: Row[] }>()).roles)); } catch (cause) { setError((cause as Error).message); }
  }, []);
  useEffect(() => void load(), [load]);

  const change = async (body: object, done: string) => {
    try { await call(body); toast(done); } catch (cause) { toast((cause as Error).message, "warn"); }
    await load();
  };
  const remove = async (email: string) => {
    if (!(await confirmDialog({ title: `Remove ${email}?`, body: "They lose all AbbaYouth roles straight away.", confirmLabel: "Remove", tone: "danger" }))) return;
    await change({ email, remove: true }, `${email} removed.`);
  };

  return (
    <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
      <PageHeader title="Staff" detail="Who can use the AbbaYouth tools, from the sign-in roles list. Add new people in the Studio." />
      {error ? <ErrorState message={error} onRetry={() => void load()} />
        : !people ? <Skeleton className="h-64" />
        : people.length === 0 ? <Empty icon={Users} title="No staff yet" />
        : (
          <ul className="card divide-y divide-line" data-testid="staff-list">
            {people.map((person) => (
              <li key={person.email} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{person.email}</p>
                  <p className="text-xs text-dim">
                    Added {new Date(person.addedAt).toLocaleDateString()}{person.addedBy ? ` by ${person.addedBy}` : ""}
                    {" · "}{person.lastSeen ? `Last seen ${timeAgo(when(person.lastSeen))}` : "Not seen yet"}
                  </p>
                </div>
                {person.roles.includes("creator") ? <span className="badge">{person.roles.map(label).join(", ")}</span> : (
                  <>
                    <select className="input w-52" aria-label={`Role for ${person.email}`} value={person.roles.length === 1 ? person.roles[0] : ""}
                      onChange={(event) => void change({ email: person.email, role: event.target.value }, `${person.email} is now ${label(event.target.value)}.`)}>
                      {person.roles.length > 1 && <option value="" disabled>{person.roles.map(label).join(", ")}</option>}
                      {Object.entries(ROLES).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                    <IconButton label={`Remove ${person.email}`} icon={Trash2} onClick={() => void remove(person.email)} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
