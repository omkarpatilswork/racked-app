"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import Avatar from "@/components/Avatar";
import ConfirmSheet from "@/components/ConfirmSheet";
import { LoadError, SkeletonList, needsMigration } from "@/components/admin/shared";
import { adminMemberSearch, friendlyDbError, type StaffMember } from "@/lib/data";
import { loadGym } from "@/lib/gym";
import { toast } from "@/lib/toast";
import { uploadRrPhoto, type Client } from "@/lib/rewards";
import {
  AMENITY_PRESETS,
  ROLES,
  adminDeleteGymCoach,
  adminDeleteGymPlan,
  adminGymData,
  adminSaveGymCoach,
  adminSaveGymPage,
  adminSaveGymPlan,
  adminSortGym,
  amenityIcon,
  hasHealthClaim,
  roleLabel,
  rupees,
  type AdminCoach,
  type AdminGymData,
  type AdminPlan,
  type CoachRole,
  type Hours,
  type Rate,
} from "@/lib/gymPage";

// R&R Controls -> Gym & page (0020): the gym's own page and the coaches.
// Tabs: Page · Photos · Amenities · Plans · Coaches. Every save goes in the
// staff log. Nothing shows to members until "Show the gym page" is on.
export type GymTab = "page" | "photos" | "amenities" | "plans" | "coaches";
export const GYM_TABS: { key: GymTab; label: string }[] = [
  { key: "page", label: "Page" },
  { key: "photos", label: "Photos" },
  { key: "amenities", label: "Amenities" },
  { key: "plans", label: "Plans" },
  { key: "coaches", label: "Coaches" },
];

function errMsg(err: unknown, fallback = "That didn't go through. Try again.") {
  const friendly = friendlyDbError(err);
  if (friendly) return friendly;
  const m = (err as { message?: string })?.message;
  return m && m.length < 110 && !/^[A-Z0-9]{5}$/.test(m) ? m : fallback;
}

export default function GymPageAdmin({ supabase, tab }: { supabase: Client; tab: GymTab }) {
  const [d, setD] = useState<AdminGymData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const load = useCallback(() => {
    adminGymData(supabase)
      .then((x) => {
        setD(x);
        setState("ready");
      })
      .catch((e) => setState(needsMigration(e) ? "missing" : "error"));
  }, [supabase]);
  useEffect(load, [load]);
  // keep Home's "at Club 360" link in step with the switch
  const reload = useCallback(() => {
    load();
    loadGym(true);
  }, [load]);

  if (state === "missing") {
    return (
      <div className="card" data-testid="needs-0020">
        <b>Turn on the gym page</b>
        <div className="faint" style={{ fontSize: 13, marginTop: 4 }}>
          Run database update <span className="num">0020_gym_page.sql</span> in Supabase → SQL Editor, then refresh.
        </div>
      </div>
    );
  }
  if (state === "error") return <LoadError onRetry={load} />;
  if (!d) return <SkeletonList rows={3} height={80} />;
  if (tab === "page") return <PageTab supabase={supabase} d={d} reload={reload} />;
  if (tab === "photos") return <PhotosTab supabase={supabase} d={d} reload={reload} />;
  if (tab === "amenities") return <AmenitiesTab supabase={supabase} d={d} reload={reload} />;
  if (tab === "plans") return <PlansTab supabase={supabase} d={d} reload={reload} />;
  return <CoachesTab supabase={supabase} d={d} reload={reload} />;
}

type TabProps = { supabase: Client; d: AdminGymData; reload: () => void };

function Field({ id, label, hint, children }: { id: string; label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

function Switch({ on, label, sub, onChange, testId }: { on: boolean; label: string; sub?: string; onChange: (v: boolean) => void; testId?: string }) {
  return (
    <button type="button" className="list-row" role="switch" aria-checked={on} onClick={() => onChange(!on)} style={{ padding: "12px 2px" }} data-testid={testId}>
      <span style={{ flex: 1, textAlign: "left" }}>
        {label}
        {sub && <span className="field-hint" style={{ display: "block", margin: "2px 0 0" }}>{sub}</span>}
      </span>
      <span className="switch" aria-hidden="true">
        <i />
      </span>
    </button>
  );
}

function SaveBar({ busy, err, onSave, label = "Save", testId }: { busy: boolean; err: string | null; onSave: () => void; label?: string; testId?: string }) {
  return (
    <>
      {err && (
        <p className="field-error" role="alert">
          {err}
        </p>
      )}
      <button type="button" className="btn btn-yellow" disabled={busy} onClick={onSave} data-testid={testId}>
        {busy ? "Saving…" : label}
      </button>
    </>
  );
}

function ClaimWarn({ text }: { text: string | null | undefined }) {
  if (!hasHealthClaim(text)) return null;
  return (
    <div className="ed-warn" role="note" data-testid="claim-warn">
      <Icon name="info" />
      <span>Take out body or health promises (like &ldquo;lose 5 kg&rdquo; or &ldquo;fix back pain&rdquo;). They aren&rsquo;t allowed on Racked.</span>
    </div>
  );
}

// ---- Page -----------------------------------------------------------------------
function PageTab({ supabase, d, reload }: TabProps) {
  const s = d.settings;
  const [f, setF] = useState({
    show_gym_page: s.show_gym_page,
    gym_about: s.gym_about || "",
    gym_address: s.gym_address || "",
    gym_map_url: s.gym_map_url || "",
    gym_desk_phone: s.gym_desk_phone || "",
    gym_free_trial: s.gym_free_trial,
    week: s.gym_hours?.week || null,
    sun: s.gym_hours?.sun || null,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const hours: Hours = { week: f.week, sun: f.sun };
      await adminSaveGymPage(supabase, {
        show_gym_page: f.show_gym_page,
        gym_about: f.gym_about,
        gym_address: f.gym_address,
        gym_map_url: f.gym_map_url,
        gym_desk_phone: f.gym_desk_phone,
        gym_free_trial: f.gym_free_trial,
        gym_hours: hours,
      });
      toast(f.show_gym_page ? "Saved. The gym page is live." : "Saved. The page is hidden from members.");
      reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const times = (k: "week" | "sun", label: string) => {
    const v = f[k];
    return (
      <div className="ed-hours">
        <span>{label}</span>
        {v ? (
          <>
            <input className="field" type="time" aria-label={`${label} opens`} value={v[0]} onChange={(e) => set(k, [e.target.value || "06:00", v[1]])} />
            <input className="field" type="time" aria-label={`${label} closes`} value={v[1] === "24:00" ? "23:59" : v[1]} onChange={(e) => set(k, [v[0], e.target.value || "22:00"])} />
          </>
        ) : (
          <span className="faint" style={{ fontSize: 13, fontWeight: 600 }}>Closed</span>
        )}
        <span />
        <button type="button" className="text-btn" style={{ gridColumn: "2 / -1", justifySelf: "start" }} onClick={() => set(k, v ? null : k === "sun" ? ["07:00", "13:00"] : ["05:30", "23:00"])}>
          {v ? "Mark as closed" : "Add opening times"}
        </button>
      </div>
    );
  };

  return (
    <>
      <section className="card" data-testid="gp-page">
        <div className="row" style={{ alignItems: "baseline" }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>The gym page</div>
          <a className="text-btn ext" href="/gym" target="_blank" rel="noopener noreferrer">
            <Icon name="external" /> Preview
          </a>
        </div>
        <p className="field-hint" style={{ marginTop: 2 }}>
          Members open it by tapping the gym&rsquo;s name on Home. Anyone with the link can see it (racked.site/gym).
        </p>
        <Switch on={f.show_gym_page} label="Show the gym page" sub="Off = hidden from members; staff can still preview it." onChange={(v) => set("show_gym_page", v)} testId="gp-show" />
        <div className="faint" style={{ fontSize: 12.5, fontWeight: 700 }} data-testid="gp-stats">
          This week: <b className="num">{d.page.views_7d}</b> page views · <b className="num">{d.page.desk_7d}</b> WhatsApp taps
        </div>
      </section>

      <section className="card">
        <div className="stack">
          <Field id="gp-about" label="About" hint={<span className="ed-count"><span>A few lines about the gym. No links.</span><span className="num">{f.gym_about.length} / 600</span></span>}>
            <textarea id="gp-about" className="field" rows={4} maxLength={600} value={f.gym_about} onChange={(e) => set("gym_about", e.target.value)} placeholder="e.g. A big strength floor in Kharadi with a cardio deck and coaches on the floor from 6 am." />
          </Field>
          <ClaimWarn text={f.gym_about} />
          <Field id="gp-desk" label="Front desk WhatsApp" hint="Members' booking and membership questions go here. A coach's own number is never shown.">
            <input id="gp-desk" className="field" inputMode="tel" maxLength={20} value={f.gym_desk_phone} onChange={(e) => set("gym_desk_phone", e.target.value)} placeholder="98765 43210" />
          </Field>
          <Field id="gp-addr" label="Address">
            <input id="gp-addr" className="field" maxLength={160} value={f.gym_address} onChange={(e) => set("gym_address", e.target.value)} placeholder="Building, road, Kharadi, Pune" />
          </Field>
          <Field id="gp-map" label="Google Maps link (optional)" hint="Leave empty and Directions searches the address.">
            <input id="gp-map" className="field" inputMode="url" value={f.gym_map_url} onChange={(e) => set("gym_map_url", e.target.value)} placeholder="https://maps.app.goo.gl/…" />
          </Field>
          <div>
            <div className="field-label">Opening hours</div>
            {times("week", "Mon–Sat")}
            {times("sun", "Sunday")}
          </div>
          <Switch on={f.gym_free_trial} label="Coaches offer a free trial session" sub="The coach button says “Book a free trial session”. Only switch on if the gym agrees." onChange={(v) => set("gym_free_trial", v)} />
        </div>
      </section>
      <SaveBar busy={busy} err={err} onSave={save} testId="gp-save" />
    </>
  );
}

// ---- Photos ---------------------------------------------------------------------
function PhotoStrip({
  supabase,
  photos,
  max,
  onChange,
  wide,
  folder,
  label,
}: {
  supabase: Client;
  photos: string[];
  max: number;
  onChange: (p: string[]) => void;
  wide?: boolean;
  folder: "gym" | "coaches";
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function pick(files: FileList | null) {
    if (!files || !files.length) return;
    setBusy(true);
    setErr(null);
    const out = [...photos];
    try {
      for (const file of Array.from(files).slice(0, max - photos.length)) {
        out.push(await uploadRrPhoto(supabase, file, folder));
        onChange([...out]);
      }
    } catch (e) {
      const m = (e as { message?: string })?.message || "";
      setErr(/bucket|not found|row-level|security|policy/i.test(m) ? "Uploads aren't set up yet (database update 0012)." : m || "Upload failed. Try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div>
      <div className="ed-photos" data-testid={`photos-${folder}`}>
        {photos.map((p, n) => (
          <div key={p} className={`ed-photo${wide ? " wide" : ""}${n === 0 ? " main" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p} alt={`${label} ${n + 1}`} />
            {n > 0 && (
              <button type="button" className="ed-photo-l" aria-label={`Make photo ${n + 1} the main photo`} onClick={() => onChange([p, ...photos.filter((x) => x !== p)])}>
                <Icon name="star" />
              </button>
            )}
            <button type="button" className="ed-photo-x" aria-label={`Remove photo ${n + 1}`} onClick={() => onChange(photos.filter((x) => x !== p))}>
              <Icon name="x" />
            </button>
          </div>
        ))}
        {photos.length < max && (
          <button type="button" className={`ed-photo-add${wide ? " wide" : ""}`} onClick={() => input.current?.click()} disabled={busy} aria-label={`Add ${label.toLowerCase()}`} data-testid={`add-photo-${folder}`}>
            {busy ? <span className="faint" style={{ fontSize: 11 }}>Uploading…</span> : <Icon name="camera" />}
          </button>
        )}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => pick(e.target.files)} data-testid={`file-${folder}`} />
      </div>
      <div className="field-hint">
        {photos.length} of {max} · the first one is the main photo (tap ★ to change it)
      </div>
      {err && (
        <p className="field-error" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

function PhotosTab({ supabase, d, reload }: TabProps) {
  const [photos, setPhotos] = useState<string[]>(d.settings.gym_photos || []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await adminSaveGymPage(supabase, { gym_photos: photos });
      toast("Photos saved");
      reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="card" data-testid="gp-photos">
        <div style={{ fontWeight: 800, fontSize: 16 }}>Gym photos</div>
        <p className="field-hint" style={{ marginTop: 2, marginBottom: 12 }}>
          Up to 8, wide photos of the floor work best. No members&rsquo; faces without their OK.
        </p>
        <PhotoStrip supabase={supabase} photos={photos} max={8} onChange={setPhotos} wide folder="gym" label="Gym photo" />
      </section>
      <SaveBar busy={busy} err={err} onSave={save} label="Save photos" testId="gp-photos-save" />
    </>
  );
}

// ---- Amenities ------------------------------------------------------------------
function AmenitiesTab({ supabase, d, reload }: TabProps) {
  const [list, setList] = useState<string[]>(d.settings.gym_amenities || []);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const has = (l: string) => list.some((x) => x.toLowerCase() === l.toLowerCase());
  const toggle = (l: string) => setList((x) => (has(l) ? x.filter((y) => y.toLowerCase() !== l.toLowerCase()) : x.length >= 15 ? x : [...x, l]));
  const customs = list.filter((l) => !AMENITY_PRESETS.some((a) => a.label.toLowerCase() === l.toLowerCase()));
  function addOwn() {
    const v = own.trim().replace(/\s+/g, " ").slice(0, 24);
    if (!v || has(v) || list.length >= 15) return;
    setList((x) => [...x, v]);
    setOwn("");
  }
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await adminSaveGymPage(supabase, { gym_amenities: list });
      toast("Amenities saved");
      reload();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="card" data-testid="gp-amenities">
        <div className="row" style={{ alignItems: "baseline" }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Amenities</div>
          <span className="faint num" style={{ fontSize: 12, fontWeight: 700 }}>
            {list.length} / 15
          </span>
        </div>
        <p className="field-hint" style={{ marginTop: 2, marginBottom: 12 }}>
          Tap what the gym has. They show in this order.
        </p>
        <div className="ed-chips">
          {[...AMENITY_PRESETS.map((a) => a.label), ...customs].map((l) => (
            <button key={l} type="button" aria-pressed={has(l)} onClick={() => toggle(l)}>
              <Icon name={amenityIcon(l)} />
              {l}
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12, gap: 8 }}>
          <input className="field" maxLength={24} value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOwn()} placeholder="Add your own, e.g. Boxing ring" aria-label="Add your own amenity" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={addOwn} disabled={!own.trim()}>
            Add
          </button>
        </div>
      </section>
      <SaveBar busy={busy} err={err} onSave={save} label="Save amenities" testId="gp-amen-save" />
    </>
  );
}

// ---- reorder helper -------------------------------------------------------------
function moved<T extends { id: number }>(list: T[], id: number, dir: -1 | 1): T[] {
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// ---- Plans ----------------------------------------------------------------------
function PlansTab({ supabase, d, reload }: TabProps) {
  const [plans, setPlans] = useState<AdminPlan[]>(d.plans);
  const [edit, setEdit] = useState<Partial<AdminPlan> | null>(null);
  const [note, setNote] = useState(d.settings.gym_price_note || "");
  const [busy, setBusy] = useState(false);
  useEffect(() => setPlans(d.plans), [d.plans]);

  async function move(id: number, dir: -1 | 1) {
    const next = moved(plans, id, dir);
    setPlans(next);
    try {
      await adminSortGym(supabase, "plans", next.map((p) => p.id));
    } catch (e) {
      toast(errMsg(e));
      reload();
    }
  }
  async function saveNote() {
    setBusy(true);
    try {
      await adminSaveGymPage(supabase, { gym_price_note: note });
      toast("Saved");
      reload();
    } catch (e) {
      toast(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (edit) return <PlanForm supabase={supabase} plan={edit} onDone={() => (setEdit(null), reload())} onCancel={() => setEdit(null)} />;
  return (
    <>
      <section className="card" data-testid="gp-plans">
        <div className="row" style={{ alignItems: "baseline" }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Plans</div>
          <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Prices in ₹, as the gym lists them</span>
        </div>
        <div style={{ marginTop: 10 }}>
          {plans.length === 0 && <p className="faint" style={{ fontSize: 13.5, margin: "4px 0" }}>No plans yet. Add the day pass, monthly, quarterly and yearly.</p>}
          {plans.map((p, n) => (
            <div key={p.id} className={`ed-item${p.active ? "" : " off"}`} data-testid="gp-plan-row">
              <span className="ed-side" style={{ flexDirection: "column" }}>
                <button type="button" className="iconbtn" aria-label={`Move ${p.name} up`} disabled={n === 0} onClick={() => move(p.id, -1)}>
                  <Icon name="up" />
                </button>
                <button type="button" className="iconbtn" aria-label={`Move ${p.name} down`} disabled={n === plans.length - 1} onClick={() => move(p.id, 1)}>
                  <Icon name="down" />
                </button>
              </span>
              <button type="button" onClick={() => setEdit(p)} style={{ textAlign: "left", background: "none", border: 0, padding: 0, color: "inherit", cursor: "pointer", minWidth: 0 }} aria-label={`Edit ${p.name}`}>
                <b>{p.name}</b>
                {p.best && <span className="gold">BEST VALUE</span>}
                <div className="sub">
                  {[p.length, p.mrp ? `MRP ${rupees(p.mrp)}` : null, p.includes.length ? `${p.includes.length} included` : null, p.active ? null : "Hidden"].filter(Boolean).join(" · ") || "Tap to edit"}
                </div>
              </button>
              <span className="pr">{rupees(p.price)}</span>
            </div>
          ))}
        </div>
        <button type="button" className="ed-add" onClick={() => setEdit({ active: true, includes: [] })} data-testid="gp-add-plan">
          <Icon name="plus" /> Add a plan
        </button>
      </section>
      <section className="card">
        <Field id="gp-note" label="Note next to the prices (optional)" hint="The page also says when prices last changed.">
          <input id="gp-note" className="field" maxLength={40} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Prices incl. GST" />
        </Field>
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={saveNote}>
          Save note
        </button>
      </section>
    </>
  );
}

function PlanForm({ supabase, plan, onDone, onCancel }: { supabase: Client; plan: Partial<AdminPlan>; onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({
    name: plan.name || "",
    length: plan.length || "",
    price: plan.price != null ? String(plan.price) : "",
    mrp: plan.mrp != null ? String(plan.mrp) : "",
    includes: [...(plan.includes || []), "", "", "", ""].slice(0, 4),
    best: !!plan.best,
    active: plan.active !== false,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  async function save() {
    if (!f.name.trim()) return setErr("Give the plan a name");
    if (!/^\d+$/.test(f.price.replace(/[,\s₹]/g, ""))) return setErr("Add the price in rupees, like 2500");
    setBusy(true);
    setErr(null);
    try {
      await adminSaveGymPlan(supabase, {
        id: plan.id,
        name: f.name,
        length: f.length,
        price: Number(f.price.replace(/[,\s₹]/g, "")),
        mrp: f.mrp.trim() ? Number(f.mrp.replace(/[,\s₹]/g, "")) : null,
        includes: f.includes.map((x) => x.trim()).filter(Boolean),
        best: f.best,
        active: f.active,
      });
      toast("Plan saved");
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!plan.id) return;
    setBusy(true);
    try {
      await adminDeleteGymPlan(supabase, plan.id);
      toast("Plan deleted");
      onDone();
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  }
  return (
    <section className="card" data-testid="gp-plan-form">
      <div style={{ fontWeight: 800, fontSize: 16 }}>{plan.id ? "Edit plan" : "New plan"}</div>
      <div className="stack" style={{ marginTop: 12 }}>
        <div className="rw-form-row">
          <Field id="pl-name" label="Name">
            <input id="pl-name" className="field" maxLength={40} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Quarterly" />
          </Field>
          <Field id="pl-len" label="How long">
            <input id="pl-len" className="field" maxLength={40} value={f.length} onChange={(e) => set("length", e.target.value)} placeholder="e.g. 3 months" />
          </Field>
        </div>
        <div className="rw-form-row">
          <Field id="pl-price" label="Price ₹">
            <input id="pl-price" className="field" inputMode="numeric" value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="6500" />
          </Field>
          <Field id="pl-mrp" label="MRP ₹ (optional)" hint="Shows crossed out if it's more than the price.">
            <input id="pl-mrp" className="field" inputMode="numeric" value={f.mrp} onChange={(e) => set("mrp", e.target.value)} placeholder="7500" />
          </Field>
        </div>
        <div>
          <div className="field-label">What&rsquo;s included (up to 4, short)</div>
          <div className="stack" style={{ gap: 6 }}>
            {f.includes.map((x, i) => (
              <input key={i} className="field" maxLength={24} value={x} aria-label={`Included ${i + 1}`} placeholder={["All floors", "Locker", "1 free PT session", "Freeze 1 month"][i]} onChange={(e) => set("includes", f.includes.map((y, j) => (j === i ? e.target.value : y)))} />
            ))}
          </div>
        </div>
        <Switch on={f.best} label="Best value" sub="A gold BEST VALUE flag. Only one plan can have it." onChange={(v) => set("best", v)} />
        <Switch on={f.active} label="Show on the page" onChange={(v) => set("active", v)} />
      </div>
      {err && (
        <p className="field-error" role="alert">
          {err}
        </p>
      )}
      <div className="ed-save">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-yellow" onClick={save} disabled={busy} data-testid="pl-save">
          {busy ? "Saving…" : "Save plan"}
        </button>
      </div>
      {plan.id && (
        <button type="button" className="text-btn" style={{ marginTop: 12, color: "var(--danger)" }} onClick={() => setDel(true)}>
          Delete this plan
        </button>
      )}
      <ConfirmSheet open={del} title={`Delete ${plan.name}?`} body="It comes off the page straight away." confirmLabel="Delete" danger busy={busy} onConfirm={remove} onClose={() => setDel(false)} />
    </section>
  );
}

// ---- Coaches --------------------------------------------------------------------
function CoachesTab({ supabase, d, reload }: TabProps) {
  const [coaches, setCoaches] = useState<AdminCoach[]>(d.coaches);
  const [edit, setEdit] = useState<Partial<AdminCoach> | null>(null);
  useEffect(() => setCoaches(d.coaches), [d.coaches]);
  async function move(id: number, dir: -1 | 1) {
    const next = moved(coaches, id, dir);
    setCoaches(next);
    try {
      await adminSortGym(supabase, "coaches", next.map((c) => c.id));
    } catch (e) {
      toast(errMsg(e));
      reload();
    }
  }
  if (edit) {
    const taken = d.coaches.filter((c) => c.id !== edit.id && c.house_name).map((c) => (c.house_name || "").toLowerCase());
    return <CoachForm supabase={supabase} coach={edit} houseNames={d.house_names.filter((h) => !taken.includes(h.toLowerCase()))} onDone={() => (setEdit(null), reload())} onCancel={() => setEdit(null)} />;
  }
  return (
    <section className="card" data-testid="gp-coaches">
      <div className="row" style={{ alignItems: "baseline" }}>
        <div style={{ fontWeight: 800, fontSize: 16 }}>Coaches</div>
        <span className="faint" style={{ fontSize: 12, fontWeight: 600 }}>Gold COACH badge on every board</span>
      </div>
      <div style={{ marginTop: 10 }}>
        {coaches.length === 0 && <p className="faint" style={{ fontSize: 13.5, margin: "4px 0" }}>No coaches yet. Add the trainers and house lifters who said yes.</p>}
        {coaches.map((c, n) => {
          const sub = [roleLabel(c.role), c.house_lifts ? `${c.house_lifts} house ${c.house_lifts === 1 ? "lift" : "lifts"}` : null, c.member ? `linked to ${c.member.name || "an account"}` : null, c.active ? null : "Hidden"]
            .filter(Boolean)
            .join(" · ");
          return (
            <div key={c.id} className={`ed-item${c.active ? "" : " off"}`} data-testid="gp-coach-row">
              <span className={c.active ? "coach" : ""}>
                <Avatar name={c.name} url={c.photos[0] || c.member?.avatar_url || null} size={44} />
              </span>
              <button type="button" onClick={() => setEdit(c)} style={{ textAlign: "left", background: "none", border: 0, padding: 0, color: "inherit", cursor: "pointer", minWidth: 0 }} aria-label={`Edit ${c.name}`}>
                <b>{c.name}</b>
                {c.active && (
                  <span className="cb-tag" aria-hidden="true">
                    <Icon name="bolt" />
                    COACH
                  </span>
                )}
                <div className="sub">{sub}</div>
                {c.active && (
                  <div className="stats">
                    <span>
                      This week <b className="num">{c.views_7d}</b> profile views
                    </span>
                    <span>
                      <b className="num">{c.trials_7d}</b> trial taps
                    </span>
                  </div>
                )}
              </button>
              <span className="ed-side" style={{ flexDirection: "column" }}>
                <button type="button" className="iconbtn" aria-label={`Move ${c.name} up`} disabled={n === 0} onClick={() => move(c.id, -1)}>
                  <Icon name="up" />
                </button>
                <button type="button" className="iconbtn" aria-label={`Move ${c.name} down`} disabled={n === coaches.length - 1} onClick={() => move(c.id, 1)}>
                  <Icon name="down" />
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <button type="button" className="ed-add" onClick={() => setEdit({ role: "trainer", active: true, specialties: [], photos: [], rates: [] })} data-testid="gp-add-coach">
        <Icon name="plus" /> Add a coach
      </button>
    </section>
  );
}

const SPECIALTY_PRESETS = ["Strength", "Powerlifting", "Bodybuilding", "Beginners", "Form checks", "Mobility", "Functional", "Calisthenics", "Sports conditioning", "Women's training"];

function CoachForm({
  supabase,
  coach,
  houseNames,
  onDone,
  onCancel,
}: {
  supabase: Client;
  coach: Partial<AdminCoach>;
  houseNames: string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const isNew = !coach.id;
  const [f, setF] = useState({
    name: coach.name || "",
    role: (coach.role || "trainer") as CoachRole,
    years: coach.years != null ? String(coach.years) : "",
    cert: coach.cert || "",
    specialties: coach.specialties || [],
    bio: coach.bio || "",
    photos: coach.photos || [],
    rates: (coach.rates || []).map((r) => ({ label: r.label, price: String(r.price) })),
    timings: coach.timings || "",
    instagram: coach.instagram || "",
    house_name: coach.house_name || "",
    active: coach.active !== false,
  });
  const [member, setMember] = useState<{ id: string; name: string | null; avatar_url: string | null } | null>(coach.member || null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<StaffMember[]>([]);
  const [own, setOwn] = useState("");
  const [ok, setOk] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (member || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      adminMemberSearch(supabase, q.trim()).then((r) => setResults(r.slice(0, 5)), () => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, member, supabase]);

  const hasSp = (s: string) => f.specialties.some((x) => x.toLowerCase() === s.toLowerCase());
  const toggleSp = (s: string) => set("specialties", hasSp(s) ? f.specialties.filter((x) => x.toLowerCase() !== s.toLowerCase()) : f.specialties.length >= 5 ? f.specialties : [...f.specialties, s]);
  const customSp = f.specialties.filter((s) => !SPECIALTY_PRESETS.some((p) => p.toLowerCase() === s.toLowerCase()));

  async function save() {
    if (!f.name.trim()) return setErr("Add the coach's name");
    if (!ok) return setErr("Tick the box once they've said OK to being on the page");
    const rates: Rate[] = [];
    for (const r of f.rates) {
      if (!r.label.trim() && !r.price.trim()) continue;
      const n = Number(r.price.replace(/[,\s₹]/g, ""));
      if (!r.label.trim() || !Number.isFinite(n)) return setErr("Each rate needs what it is and a price in rupees");
      rates.push({ label: r.label.trim(), price: Math.round(n) });
    }
    setBusy(true);
    setErr(null);
    try {
      await adminSaveGymCoach(supabase, {
        id: coach.id,
        name: f.name,
        role: f.role,
        years: f.years.trim() ? Number(f.years) : null,
        cert: f.cert,
        specialties: f.specialties,
        bio: f.bio,
        photos: f.photos,
        rates,
        timings: f.timings,
        instagram: f.instagram,
        house_name: f.house_name || null,
        uid: member?.id || null,
        active: f.active,
      });
      toast(isNew ? "Coach added" : "Coach saved");
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!coach.id) return;
    setBusy(true);
    try {
      await adminDeleteGymCoach(supabase, coach.id);
      toast("Coach removed");
      onDone();
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <section className="card" data-testid="gp-coach-form">
      <div className="row" style={{ alignItems: "baseline" }}>
        <div style={{ fontWeight: 800, fontSize: 16 }}>{isNew ? "New coach" : "Edit coach"}</div>
        {!isNew && coach.slug && (
          <a className="text-btn ext" href={`/gym/coach/${coach.slug}`} target="_blank" rel="noopener noreferrer">
            <Icon name="external" /> Preview
          </a>
        )}
      </div>
      <div className="stack" style={{ marginTop: 12 }}>
        <div>
          <div className="field-label">Photos (up to 5)</div>
          <PhotoStrip supabase={supabase} photos={f.photos} max={5} onChange={(p) => set("photos", p)} folder="coaches" label="Coach photo" />
        </div>
        <div className="rw-form-row">
          <Field id="co-name" label="Name">
            <input id="co-name" className="field" maxLength={40} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Vikram Joshi" />
          </Field>
          <Field id="co-role" label="Role">
            <select id="co-role" className="field" value={f.role} onChange={(e) => set("role", e.target.value as CoachRole)}>
              {ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="rw-form-row">
          <Field id="co-years" label="Years coaching">
            <input id="co-years" className="field" inputMode="numeric" maxLength={2} value={f.years} onChange={(e) => set("years", e.target.value.replace(/\D/g, ""))} placeholder="9" />
          </Field>
          <Field id="co-cert" label="Certification">
            <input id="co-cert" className="field" maxLength={24} value={f.cert} onChange={(e) => set("cert", e.target.value)} placeholder="e.g. ACE" />
          </Field>
        </div>
        <div>
          <div className="field-label">Best at (up to 5)</div>
          <div className="ed-chips">
            {[...SPECIALTY_PRESETS, ...customSp].map((s) => (
              <button key={s} type="button" aria-pressed={hasSp(s)} onClick={() => toggleSp(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="row" style={{ marginTop: 8, gap: 8 }}>
            <input
              className="field"
              maxLength={24}
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              placeholder="Add your own"
              aria-label="Add your own specialty"
              onKeyDown={(e) => {
                if (e.key === "Enter" && own.trim()) {
                  toggleSp(own.trim());
                  setOwn("");
                }
              }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!own.trim() || f.specialties.length >= 5}
              onClick={() => {
                toggleSp(own.trim());
                setOwn("");
              }}
            >
              Add
            </button>
          </div>
        </div>
        <Field id="co-bio" label="In my words" hint={<span className="ed-count"><span>Their own words. No links, no body or health promises.</span><span className="num">{f.bio.length} / 280</span></span>}>
          <textarea id="co-bio" className="field" rows={3} maxLength={280} value={f.bio} onChange={(e) => set("bio", e.target.value)} placeholder="e.g. Strong basics first, then we chase numbers. Beginners welcome." />
        </Field>
        <ClaimWarn text={f.bio} />
        <div>
          <div className="field-label">Personal training rates (up to 4)</div>
          {f.rates.map((r, i) => (
            <div key={i} className="ed-rate">
              <input className="field" maxLength={40} value={r.label} aria-label={`Rate ${i + 1}: what`} placeholder={["1 session · 60 min", "12 sessions · 1 month", "36 sessions · 3 months", "Couple · 1 month"][i]} onChange={(e) => set("rates", f.rates.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input className="field" inputMode="numeric" value={r.price} aria-label={`Rate ${i + 1}: price in rupees`} placeholder="₹" onChange={(e) => set("rates", f.rates.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
              <button type="button" className="iconbtn" aria-label={`Remove rate ${i + 1}`} onClick={() => set("rates", f.rates.filter((_, j) => j !== i))}>
                <Icon name="x" />
              </button>
            </div>
          ))}
          {f.rates.length < 4 && (
            <button type="button" className="text-btn" style={{ marginTop: 8 }} onClick={() => set("rates", [...f.rates, { label: "", price: "" }])}>
              + Add a rate
            </button>
          )}
          <div className="field-hint">Use &ldquo; · &rdquo; for a small second line, e.g. 1 session · 60 min</div>
        </div>
        <Field id="co-time" label="On the floor (optional)">
          <input id="co-time" className="field" maxLength={80} value={f.timings} onChange={(e) => set("timings", e.target.value)} placeholder="e.g. Mon–Sat, 6–11 am and 5–9 pm" />
        </Field>
        <Field id="co-ig" label="Instagram (optional)">
          <input id="co-ig" className="field" maxLength={60} value={f.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@handle" />
        </Field>

        <div>
          <div className="field-label">Their Racked account (optional)</div>
          <div className="field-hint" style={{ marginTop: 0, marginBottom: 6 }}>
            Their own sets get the COACH badge. Coaches don&rsquo;t win members&rsquo; prizes.
          </div>
          {member ? (
            <div className="ed-link coach" data-testid="co-linked">
              <Avatar name={member.name} url={member.avatar_url} size={32} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{member.name || "Member"}</b>
                <span className="sub">Linked</span>
              </div>
              <button type="button" className="text-btn" onClick={() => setMember(null)}>
                Remove
              </button>
            </div>
          ) : (
            <>
              <input className="field" placeholder="Search a member by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search a member to link" data-testid="co-search" />
              {results.length > 0 && (
                <div className="chip-row" style={{ marginTop: 8 }}>
                  {results.map((m) => (
                    <button key={m.id} type="button" className="chip" onClick={() => (setMember({ id: m.id, name: m.display_name, avatar_url: m.avatar_url }), setQ(""))}>
                      {m.display_name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        <Field id="co-house" label="Their house lifts (optional)" hint="House lifts entered under this name get the COACH badge.">
          <select id="co-house" className="field" value={f.house_name} onChange={(e) => set("house_name", e.target.value)} data-testid="co-house">
            <option value="">None</option>
            {[...new Set([...(f.house_name ? [f.house_name] : []), ...houseNames])].map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </Field>
        <Switch on={f.active} label="Show on the page" sub="Off = hidden, and no COACH badge on the boards." onChange={(v) => set("active", v)} />
        {isNew && (
          <label className="row" style={{ gap: 10, justifyContent: "flex-start", fontSize: 13.5, fontWeight: 600 }}>
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} data-testid="co-consent" />
            They&rsquo;ve said OK to being on this page (photos, words and rates).
          </label>
        )}
      </div>
      {err && (
        <p className="field-error" role="alert">
          {err}
        </p>
      )}
      <div className="ed-save">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-yellow" onClick={save} disabled={busy} data-testid="co-save">
          {busy ? "Saving…" : "Save coach"}
        </button>
      </div>
      {!isNew && (
        <button type="button" className="text-btn" style={{ marginTop: 12, color: "var(--danger)" }} onClick={() => setDel(true)}>
          Remove {f.name || "this coach"}
        </button>
      )}
      <ConfirmSheet
        open={del}
        title={`Remove ${coach.name}?`}
        body="Their profile and COACH badge go straight away. Their sets and house lifts stay on the boards."
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={remove}
        onClose={() => setDel(false)}
      />
    </section>
  );
}
