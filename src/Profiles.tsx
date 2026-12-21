// Rettighedsprofiler og rettigheder pr. medarbejder
import { useEffect, useState } from "react";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "./api";
import { Notice, XButton, XField } from "./Extensions";

type Catalog = { permissions: { key: string; label: string; description: string; group: string }[]; menus: { key: string; label: string }[] };
let catalogPromise: Promise<Catalog> | null = null;
const loadCatalog = () => (catalogPromise ||= api<Catalog>("/permission-catalog"));
const groups = (c?: Catalog) => [...new Set((c?.permissions || []).map((p) => p.group))];

export function ProfileSettings({ onChanged }: { onChanged?: () => void }) {
  const [profiles, setProfiles] = useState<any[]>([]),
    [catalog, setCatalog] = useState<Catalog>(),
    [editing, setEditing] = useState<any>(),
    [error, setError] = useState("");
  const load = () => api<any[]>("/permission-profiles").then(setProfiles).catch((e) => setError(e.message));
  useEffect(() => {
    void load();
    loadCatalog().then(setCatalog).catch(() => {});
  }, []);
  const label = (k: string) => catalog?.permissions.find((p) => p.key === k)?.label || k;
  async function remove(p: any) {
    if (!window.confirm(`Slet profilen "${p.name}"?`)) return;
    setError("");
    try {
      await api(`/permission-profiles/${p.id}`, { method: "DELETE" });
      await load();
      onChanged?.();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="card activity-card">
      <div className="card-head">
        <div>
          <h2>Rettighedsprofiler</h2>
          <p>Faste pakker af rettigheder og synlige menupunkter. Tildel en profil til medarbejderen under “Rettigheder” – og tilføj evt. enkelte rettigheder oveni.</p>
        </div>
        <XButton onClick={() => setEditing({ name: "", description: "", permissions: [], hidden_menus: [] })}>
          <Plus />
          Ny profil
        </XButton>
      </div>
      <Notice error={error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Profil</th>
              <th>Rettigheder</th>
              <th>Skjulte menupunkter</th>
              <th>Medarbejdere</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {profiles.map((p) => (
              <tr key={p.id} onClick={() => setEditing(p)}>
                <td>
                  <b>{p.name}</b>
                  <small>{p.description}</small>
                </td>
                <td>{p.permissions.length ? p.permissions.map(label).join(", ") : "Kun læse- og standardadgang"}</td>
                <td>
                  {p.hidden_menus.length ? p.hidden_menus.map((m: string) => catalog?.menus.find((x) => x.key === m)?.label || m).join(", ") : "Ingen"}
                  {(p.allowed_statuses?.length > 0 || p.allowed_queues?.length > 0) && (
                    <small>
                      {p.allowed_statuses?.length ? `Status: ${p.allowed_statuses.join(", ")}` : ""}
                      {p.allowed_statuses?.length && p.allowed_queues?.length ? " · " : ""}
                      {p.allowed_queues?.length ? `Køer: ${p.allowed_queues.join(", ")}` : ""}
                    </small>
                  )}
                </td>
                <td>{p.user_count}</td>
                <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                  <XButton kind="secondary" onClick={() => setEditing(p)}>
                    Redigér
                  </XButton>
                  <button className="icon-button" title="Slet profil" onClick={() => remove(p)}>
                    <Trash2 />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && catalog && (
        <ProfileDialog
          profile={editing}
          catalog={catalog}
          close={() => setEditing(undefined)}
          saved={() => {
            setEditing(undefined);
            void load();
            onChanged?.();
          }}
        />
      )}
    </section>
  );
}

function ProfileDialog({ profile, catalog, close, saved }: { profile: any; catalog: Catalog; close: () => void; saved: () => void }) {
  const [f, setF] = useState({ name: profile.name, description: profile.description || "", permissions: [...profile.permissions] as string[], hidden_menus: [...profile.hidden_menus] as string[], allowed_statuses: [...(profile.allowed_statuses || [])] as string[], allowed_queues: [...(profile.allowed_queues || [])] as string[] }),
    [lookups, setLookups] = useState<any>(),
    [error, setError] = useState("");
  useEffect(() => {
    api<any>("/lookups").then(setLookups).catch(() => {});
  }, []);
  const toggleAllowed = (list: "allowed_statuses" | "allowed_queues", all: string[], key: string, on: boolean) => {
    // Tom liste = alle tilladt. Første fravalg gør listen eksplicit.
    const current = f[list].length ? f[list] : all;
    const next = on ? [...new Set([...current, key])] : current.filter((x) => x !== key);
    setF({ ...f, [list]: next.length === all.length ? [] : next });
  };
  const toggle = (list: "permissions" | "hidden_menus", key: string, on: boolean) =>
    setF({ ...f, [list]: on ? [...f[list], key] : f[list].filter((x) => x !== key) });
  async function save() {
    setError("");
    try {
      await api(profile.id ? `/permission-profiles/${profile.id}` : "/permission-profiles", { method: profile.id ? "PUT" : "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form
        className="modal profile-modal"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="modal-head">
          <div>
            <span className="kicker">RETTIGHEDSPROFIL</span>
            <h2>{profile.id ? profile.name : "Ny profil"}</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        <div className="form-grid">
          <XField label="Navn">
            <input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </XField>
          <XField label="Beskrivelse">
            <input maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </XField>
        </div>
        <div className="profile-body">
          {groups(catalog).map((g) => (
            <div key={g}>
              <h3 className="dialog-sub">{g}</h3>
              <div className="permission-list">
                {catalog.permissions
                  .filter((p) => p.group === g)
                  .map((p) => (
                    <label key={p.key}>
                      <input type="checkbox" checked={f.permissions.includes(p.key)} onChange={(e) => toggle("permissions", p.key, e.target.checked)} />
                      <span>
                        <b>{p.label}</b>
                        <small>{p.description}</small>
                      </span>
                    </label>
                  ))}
              </div>
            </div>
          ))}
          <h3 className="dialog-sub">Synlige menupunkter</h3>
          <div className="permission-list menu-list">
            {catalog.menus.map((m) => (
              <label key={m.key}>
                <input type="checkbox" checked={!f.hidden_menus.includes(m.key)} onChange={(e) => toggle("hidden_menus", m.key, !e.target.checked)} />
                <span>
                  <b>{m.label}</b>
                </span>
              </label>
            ))}
          </div>
          {lookups && (["allowed_statuses", "allowed_queues"] as const).map((list) => {
            const all: string[] = list === "allowed_statuses" ? lookups.statuses.filter((x: string) => x !== "Afsluttet").concat("Afsluttet") : lookups.queues;
            return (
              <div key={list}>
                <h3 className="dialog-sub">{list === "allowed_statuses" ? "Må sætte status" : "Må lægge sager i kø"}</h3>
                <div className="permission-list menu-list">
                  {[...new Set(all)].map((x) => (
                    <label key={x}>
                      <input type="checkbox" checked={!f[list].length || f[list].includes(x)} onChange={(e) => toggleAllowed(list, [...new Set(all)], x, e.target.checked)} />
                      <span><b>{x}</b></span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="scan-idle">Status og kø: alle markeret = ingen begrænsning. Administratorer er aldrig begrænset.</p>
          <p className="scan-idle">Skjulte menupunkter fjernes fra menuen. Hvad medarbejderen må se og ændre, styres af rettighederne ovenfor og evt. “Kun egen butiks sager”.</p>
        </div>
        <Notice error={error} />
        <div className="modal-actions">
          <XButton type="button" kind="ghost" onClick={close}>
            Annuller
          </XButton>
          <XButton>Gem profil</XButton>
        </div>
      </form>
    </div>
  );
}

export function UserPermissionsDialog({ person, close, saved }: { person: any; close: () => void; saved?: () => void }) {
  const [items, setItems] = useState<any[]>([]),
    [profiles, setProfiles] = useState<any[]>([]),
    [profileId, setProfileId] = useState<string>(person.profile_id ? String(person.profile_id) : ""),
    [error, setError] = useState("");
  useEffect(() => {
    api<any[]>(`/users/${person.id}/permissions`).then(setItems).catch((e) => setError(e.message));
    api<any[]>("/permission-profiles").then(setProfiles).catch(() => {});
  }, []);
  const profile = profiles.find((p) => String(p.id) === profileId);
  const fromProfile = (key: string) => !!profile?.permissions.includes(key);
  async function save() {
    setError("");
    try {
      await api(`/users/${person.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({
          profile_id: profileId ? Number(profileId) : null,
          permissions: items.filter((x) => x.allowed && !fromProfile(x.permission)).map((x) => x.permission),
        }),
      });
      saved?.();
      close();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form
        className="modal profile-modal"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="modal-head">
          <div>
            <span className="kicker">RETTIGHEDER</span>
            <h2>{person.name}</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        <div className="form-grid">
          <XField label="Rettighedsprofil" wide>
            <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              <option value="">Ingen profil – kun rettighederne nedenfor</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.description ? ` – ${p.description}` : ""}
                </option>
              ))}
            </select>
          </XField>
        </div>
        <div className="profile-body">
          {[...new Set(items.map((x) => x.group))].map((g) => (
            <div key={g}>
              <h3 className="dialog-sub">{g}</h3>
              <div className="permission-list">
                {items
                  .filter((x) => x.group === g)
                  .map((p) => {
                    const viaProfile = fromProfile(p.permission);
                    return (
                      <label key={p.permission} className={viaProfile ? "via-profile" : ""}>
                        <input
                          type="checkbox"
                          disabled={viaProfile}
                          checked={viaProfile || p.allowed}
                          onChange={(e) => setItems(items.map((x) => (x.permission === p.permission ? { ...x, allowed: e.target.checked } : x)))}
                        />
                        <span>
                          <b>
                            {p.label}
                            {viaProfile && (
                              <em>
                                <ShieldCheck /> profil
                              </em>
                            )}
                          </b>
                          <small>{p.description}</small>
                        </span>
                      </label>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
        <Notice error={error} />
        <div className="modal-actions">
          <XButton type="button" kind="ghost" onClick={close}>
            Annuller
          </XButton>
          <XButton>Gem rettigheder</XButton>
        </div>
      </form>
    </div>
  );
}
