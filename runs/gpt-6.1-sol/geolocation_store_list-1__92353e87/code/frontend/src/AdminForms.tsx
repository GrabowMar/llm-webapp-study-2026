import { useState, type FormEvent } from "react";
import { api, ApiError, type Store, type User } from "./api";
import Icon from "./Icon";

const inputClass = "mt-2 w-full rounded-lg border border-line bg-white px-3.5 py-3 text-sm transition placeholder:text-stone-400 focus:border-accent";
const primaryClass = "flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:bg-accent-dark disabled:opacity-50";

function ErrorMessage({ message }: { message: string }) {
  return message ? <div role="alert" className="mb-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />{message}</div> : null;
}

export function LoginForm({ onLogin }: { onLogin: (token: string, user: User) => void }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setFields({});
    try {
      const { token } = await api<{ token: string }>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
      const user = await api<User>("/auth/me", {}, token);
      if (!user.is_admin) {
        await api("/auth/logout", { method: "POST" }, token);
        setError("This sign-in is for the directory admin. Everyone can browse without an account.");
      } else {
        onLogin(token, user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in. Please try again.");
      if (err instanceof ApiError) setFields(err.fields);
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} noValidate>
    <ErrorMessage message={error} />
    <label className="block text-sm font-medium" htmlFor="username">Username</label>
    <input id="username" name="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} aria-invalid={!!fields.username} aria-describedby={fields.username ? "username-error" : undefined} />
    {fields.username && <p id="username-error" className="mt-1 text-xs text-red-700">{fields.username}</p>}
    <label className="mt-5 block text-sm font-medium" htmlFor="password">Password</label>
    <input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} aria-invalid={!!fields.password} aria-describedby={fields.password ? "password-error" : undefined} />
    {fields.password && <p id="password-error" className="mt-1 text-xs text-red-700">{fields.password}</p>}
    <button type="submit" disabled={pending} className={`${primaryClass} mt-6 w-full`}>{pending ? "Signing in…" : "Sign in"}<Icon name="arrow" className="h-4 w-4" /></button>
    <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-muted"><Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />Admin access is configured by the server’s ADMIN_PASSWORD environment variable. There is no default password.</p>
  </form>;
}

export function StoreForm({ store, token, onSaved, onCancel, onExpired }: { store?: Store; token: string; onSaved: () => void; onCancel: () => void; onExpired: () => void }) {
  const [values, setValues] = useState({ name: store?.name || "", address: store?.address || "", phone: store?.phone || "", latitude: store?.latitude.toString() || "", longitude: store?.longitude.toString() || "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setFields({});
    try {
      const body = { ...values, latitude: values.latitude.trim() ? Number(values.latitude) : null, longitude: values.longitude.trim() ? Number(values.longitude) : null };
      await api(store ? `/admin/stores/${store.id}` : "/admin/stores", { method: store ? "PUT" : "POST", body: JSON.stringify(body) }, token);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { onExpired(); return; }
      setError(err instanceof Error ? err.message : "Could not save this store.");
      if (err instanceof ApiError) setFields(err.fields);
    } finally {
      setPending(false);
    }
  }

  function field(name: keyof typeof values, label: string, placeholder: string, type = "text") {
    return <div><label htmlFor={`store-${name}`} className="block text-sm font-medium">{label}{name === "phone" && <span className="ml-1.5 text-xs font-normal text-muted">optional</span>}</label><input id={`store-${name}`} name={name} value={values[name]} onChange={(event) => setValues((previous) => ({ ...previous, [name]: event.target.value }))} type={type} step={type === "number" ? "any" : undefined} placeholder={placeholder} className={`${inputClass} ${fields[name] ? "border-red-400" : ""}`} aria-invalid={!!fields[name]} aria-describedby={fields[name] ? `${name}-error` : undefined} />{fields[name] && <p id={`${name}-error`} className="mt-1.5 text-xs text-red-700">{fields[name]}</p>}</div>;
  }

  return <form onSubmit={submit} noValidate>
    <ErrorMessage message={error} />
    <div className="space-y-5">{field("name", "Store name", "e.g. Bleecker Street")}{field("address", "Address", "Street address, city, state and ZIP")}{field("phone", "Phone", "+1 (212) 555-0100", "tel")}<div className="grid grid-cols-2 gap-4">{field("latitude", "Latitude", "40.7282", "number")}{field("longitude", "Longitude", "-73.9995", "number")}</div></div>
    <p className="mt-3 text-xs leading-relaxed text-muted">Coordinates place the store on the plot and make nearby searches possible.</p>
    <div className="mt-7 flex justify-end gap-3 border-t border-line pt-5"><button type="button" onClick={onCancel} disabled={pending} className="rounded-lg border border-line px-5 py-3 text-sm font-medium hover:bg-stone-100">Cancel</button><button type="submit" disabled={pending} className={primaryClass}>{pending ? "Saving…" : store ? "Save changes" : "Add store"}<Icon name="check" className="h-4 w-4" /></button></div>
  </form>;
}

export function DeleteForm({ store, token, onDeleted, onCancel, onExpired }: { store: Store; token: string; onDeleted: () => void; onCancel: () => void; onExpired: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function remove() {
    setPending(true);
    try {
      await api(`/admin/stores/${store.id}`, { method: "DELETE" }, token);
      onDeleted();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { onExpired(); return; }
      setError(err instanceof Error ? err.message : "Could not delete this store.");
    } finally {
      setPending(false);
    }
  }
  return <div><ErrorMessage message={error} /><div className="rounded-lg border border-line bg-white p-4"><p className="font-semibold">{store.name}</p><p className="mt-1 text-sm text-muted">{store.address}</p></div><p className="mt-5 text-sm leading-relaxed text-muted">This store will be removed from the directory and nearby searches. This action cannot be undone.</p><div className="mt-7 flex justify-end gap-3"><button disabled={pending} onClick={onCancel} className="rounded-lg border border-line px-5 py-3 text-sm font-medium hover:bg-stone-100">Keep store</button><button disabled={pending} onClick={remove} className={primaryClass}><Icon name="trash" className="h-4 w-4" />{pending ? "Deleting…" : "Delete store"}</button></div></div>;
}
