"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import Image from "next/image";

type IssueStatus = "open" | "in_progress" | "resolved";
type Issue = { id: string; machine_id: string; title: string; description: string; status: IssueStatus; created_at: string };
type Maintenance = { id: string; machine_id: string | null; start_date: string; end_date: string; reason: string };
type Props = {
    buildingId: string | null;
    isAdmin: boolean;
    mode: "issues" | "admin";
    machines: { id: string; name: string }[];
    onMaintenanceChange: () => void;
};

function errorText(err: unknown, fallback: string) {
    if (typeof err === "object" && err !== null && "message" in err && typeof err.message === "string") return err.message;
    return fallback;
}

const labels: Record<IssueStatus, string> = { open: "Öppen", in_progress: "Pågår", resolved: "Löst" };
const field = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:outline-teal-700 disabled:opacity-50";
const card = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const button = "min-h-12 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50";


const PHOTO_BUCKET = "issue-photos";
const PHOTO_LIMIT = 5 * 1024 * 1024;
const PHOTO_TYPES: Record<string, string> = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
};

function validatePhoto(file: File) {
    if (!PHOTO_TYPES[file.type]) {
        throw new Error("Välj en JPG-, PNG- eller WebP-bild. HEIC stöds inte i den här versionen.");
    }
    if (file.size === 0 || file.size > PHOTO_LIMIT) {
        throw new Error("Bilden måste vara större än 0 byte och högst 5 MB.");
    }
}

function PrivateIssuePhoto({ path }: { path: string }) {
    const [url, setUrl] = useState("");
    const [error, setError] = useState("");
    const [refresh, setRefresh] = useState(0);
    useEffect(() => {
        let cancelled = false;
        setUrl(""); setError("");
        async function load() {
            try {
                const { data, error: signedError } = await createClient()
                    .storage.from(PHOTO_BUCKET).createSignedUrl(path, 300);
                if (signedError) throw signedError;
                if (!data?.signedUrl) throw new Error("Bildlänken saknas.");
                if (!cancelled) setUrl(data.signedUrl);
            } catch (err) {
                if (!cancelled) setError(errorText(err, "Kunde inte visa bilden."));
            }
        }
        void load();
        return () => { cancelled = true; };
    }, [path, refresh]);
    return (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
            {url && !error ? (
                <a href={url} target="_blank" rel="noreferrer" aria-label="Öppna bilden i en ny flik">
                    <Image src={url} alt="Bild som visar det anmälda problemet" width={1200} height={900} unoptimized className="max-h-72 w-full rounded-lg object-contain" onError={() => setError("Bilden kunde inte laddas. Försök hämta en ny länk.")} />
                </a>
            ) : error ? <p role="alert" className="break-words text-xs text-red-700">{error}</p> : <p role="status" className="text-xs text-slate-500">Hämtar bild...</p>}
            <button type="button" onClick={() => setRefresh((value) => value + 1)} className="mt-2 min-h-11 text-xs font-semibold text-teal-700 underline underline-offset-4">Hämta ny bildlänk</button>
        </div>
    );
}

export function LaundrySupport({ buildingId, isAdmin, mode, machines, onMaintenanceChange }: Props) {
    const [client] = useState(() => createClient());
    const [issues, setIssues] = useState<Issue[]>([]);
    const [maintenance, setMaintenance] = useState<Maintenance[]>([]);
    const [loading, setLoading] = useState(true);
    const [refresh, setRefresh] = useState(0);
    const [loadError, setLoadError] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState("");
    const [reportMachine, setReportMachine] = useState("");
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [maintenanceMachine, setMaintenanceMachine] = useState("");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [reason, setReason] = useState("");
    const [photo, setPhoto] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState("");
    const [photoInputKey, setPhotoInputKey] = useState(0);
    const [photos, setPhotos] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!photo) { setPreviewUrl(""); return; }
        const objectUrl = URL.createObjectURL(photo);
        setPreviewUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [photo]);

    useEffect(() => {
        let cancelled = false;
        async function load() {
            setLoadError("");
            if (!buildingId || (mode === "admin" && !isAdmin)) {
                setLoading(false);
                setIssues([]);
                setMaintenance([]);
                return;
            }
            setLoading(true);
            try {
                let issueQuery = client.from("issue_reports").select("id,machine_id,title,description,status,created_at").eq("building_id", buildingId).order("created_at", { ascending: false });
                if (mode === "issues") {
                    const { data: authData, error: authError } = await client.auth.getUser();
                    if (authError) throw authError;
                    if (!authData.user) throw new Error("Logga in igen.");
                    issueQuery = issueQuery.eq("reported_by", authData.user.id);
                }
                const [issueResult, maintenanceResult] = await Promise.all([
                    issueQuery,
                    client.from("maintenance_periods").select("id,machine_id,start_date,end_date,reason").eq("building_id", buildingId).order("start_date", { ascending: false }),
                ]);
                if (issueResult.error) throw issueResult.error;
                if (maintenanceResult.error) throw maintenanceResult.error;
                const issueIds = (issueResult.data ?? []).map((issue) => issue.id);
                const photoMap: Record<string, string> = {};
                if (issueIds.length > 0) {
                    const { data: photoRows, error: photoError } = await client
                        .from("issue_report_photos")
                        .select("report_id,object_path")
                        .in("report_id", issueIds);
                    if (photoError) throw photoError;
                    for (const row of photoRows ?? []) photoMap[row.report_id] = row.object_path;
                }
                if (!cancelled) {
                    setPhotos(photoMap);
                    setIssues((issueResult.data ?? []) as Issue[]);
                    setMaintenance((maintenanceResult.data ?? []) as Maintenance[]);
                }
            } catch (err) {
                if (!cancelled) {
                    setLoadError(errorText(err, "Kunde inte hämta uppgifterna."));
                    setPhotos({});
                    setIssues([]);
                    setMaintenance([]);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        }
        void load();
        return () => { cancelled = true; };
    }, [client, buildingId, isAdmin, mode, refresh]);

    function clearFeedback() { setError(""); setMessage(""); }
    function machineName(id: string | null) {
        return id === null ? "Alla maskiner" : machines.find((machine) => machine.id === id)?.name ?? "Tvättmaskin";
    }
    function fail(err: unknown) {
        setError(errorText(err, "Något gick fel. Försök igen."));
    }

    function choosePhoto(file: File | undefined) {
        clearFeedback();
        setPhoto(null);
        if (!file) return;
        try { validatePhoto(file); setPhoto(file); }
        catch (err) { fail(err); setPhotoInputKey((value) => value + 1); }
    }

    async function uploadIssuePhoto(reportId: string, file: File) {
        validatePhoto(file);
        const { data: authData, error: authError } = await client.auth.getUser();
        if (authError) throw authError;
        if (!authData.user) throw new Error("Logga in igen för att ladda upp bilden.");
        const path = `${authData.user.id}/${reportId}/photo.${PHOTO_TYPES[file.type]}`;

        const { data: existing, error: existingError } = await client
            .from("issue_report_photos").select("object_path").eq("report_id", reportId).maybeSingle();
        if (existingError) throw existingError;
        if (existing) throw new Error("Ärendet har redan en bild. Uppdatera listan för att visa den.");

        // Remove an unlinked file left by a previous failed attempt.
        // Policies prohibit deleting a photo already linked to a report.
        const { error: cleanupError } = await client.storage.from(PHOTO_BUCKET).remove([path]);
        if (cleanupError) throw cleanupError;

        const { error: uploadError } = await client.storage.from(PHOTO_BUCKET).upload(path, file, {
            contentType: file.type, cacheControl: "60", upsert: false,
        });
        if (uploadError) throw uploadError;

        const { error: linkError } = await client.from("issue_report_photos").insert({ report_id: reportId, object_path: path });
        if (linkError) {
            // A response may fail after a successful insert. Verify before cleanup.
            const { data: linked, error: verifyError } = await client.from("issue_report_photos")
                .select("object_path").eq("report_id", reportId).maybeSingle();
            if (!verifyError && linked?.object_path === path) return;
            const { error: removeError } = await client.storage.from(PHOTO_BUCKET).remove([path]);
            if (removeError) {
                throw new Error(`${errorText(linkError, "Bilden kunde inte kopplas till ärendet.")} En uppladdad fil kan finnas kvar; kontakta ansvarig om problemet fortsätter.`);
            }
            throw linkError;
        }
    }

    async function addPhotoToIssue(reportId: string, file: File) {
        if (busy) return;
        clearFeedback();
        setBusy(`photo-${reportId}`);
        try {
            await uploadIssuePhoto(reportId, file);
            setMessage("Bilden är kopplad till ärendet. تم إرفاق الصورة بالبلاغ.");
        } catch (err) { fail(err); }
        finally { setRefresh((value) => value + 1); setBusy(""); }
    }

    async function submitIssue(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        clearFeedback();
        if (!buildingId || !reportMachine || !title.trim() || !description.trim()) {
            setError("Välj en maskin och fyll i rubrik och beskrivning."); return;
        }
        const selectedPhoto = photo;
        if (selectedPhoto) {
            try { validatePhoto(selectedPhoto); } catch (err) { fail(err); return; }
        }
        setBusy("report");
        try {
            const { data: report, error: insertError } = await client.from("issue_reports").insert({
                building_id: buildingId, machine_id: reportMachine,
                title: title.trim(), description: description.trim(),
            }).select("id").single();
            if (insertError) throw insertError;
            if (!report?.id) throw new Error("Kunde inte bekräfta ärendets ID. Uppdatera listan innan du försöker igen.");

            // The text is now saved. Clear its form even if the photo fails.
            setTitle(""); setDescription(""); setReportMachine("");
            setPhoto(null); setPhotoInputKey((value) => value + 1);
            if (selectedPhoto) {
                try {
                    await uploadIssuePhoto(report.id, selectedPhoto);
                    setMessage("Din felanmälan med bild är skickad. تم إرسال البلاغ والصورة.");
                } catch (photoError) {
                    setError(`Ärendet är sparat, men bilden kunde inte bekräftas. Skicka inte ärendet igen. Uppdatera listan och lägg vid behov till bilden på det befintliga ärendet. ${errorText(photoError, "Försök igen.")}`);
                }
            } else {
                setMessage("Din felanmälan är skickad. تم إرسال البلاغ.");
            }
            setRefresh((value) => value + 1);
        } catch (err) { fail(err); } finally { setBusy(""); }
    }

    async function updateStatus(id: string, status: IssueStatus) {
        if (busy || !isAdmin) return;
        clearFeedback(); setBusy(id);
        try {
            const { error: updateError } = await client.from("issue_reports").update({ status }).eq("id", id).select("id").single();
            if (updateError) throw updateError;
            setMessage("Ärendets status har uppdaterats.");
            setRefresh((value) => value + 1);
        } catch (err) { fail(err); } finally { setBusy(""); }
    }

    async function submitMaintenance(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy || !isAdmin) return;
        clearFeedback();
        if (!startDate || !endDate || endDate < startDate || !reason.trim()) {
            setError("Kontrollera datum och ange en anledning."); return;
        }
        setBusy("maintenance");
        try {
            const { error: rpcError } = await client.rpc("create_maintenance_period", {
                p_machine_id: maintenanceMachine || null,
                p_start_date: startDate, p_end_date: endDate, p_reason: reason.trim(),
            });
            if (rpcError) throw rpcError;
            setMessage("Underhållsperioden är sparad. تم حفظ فترة الصيانة.");
            setStartDate(""); setEndDate(""); setReason(""); setMaintenanceMachine("");
            setRefresh((value) => value + 1);
            onMaintenanceChange();
        } catch (err) { fail(err); } finally { setBusy(""); }
    }

    async function cancelMaintenance(id: string) {
        if (busy || !isAdmin) return;
        if (!window.confirm("Vill du ta bort underhållsperioden? Nya bokningar kan då bli möjliga.")) return;
        clearFeedback(); setBusy(id);
        try {
            const { error: rpcError } = await client.rpc("cancel_maintenance_period", { p_maintenance_id: id });
            if (rpcError) throw rpcError;
            setMessage("Underhållsperioden är borttagen.");
            setRefresh((value) => value + 1);
            onMaintenanceChange();
        } catch (err) { fail(err); } finally { setBusy(""); }
    }

    if (!buildingId) return <p className={card}>Ditt konto behöver kopplas till en byggnad och lägenhet. Kontakta ansvarig.</p>;
    if (mode === "admin" && !isAdmin) return <p role="alert" className={card}>Du har inte behörighet till administrationen.</p>;

    return (
        <div className="space-y-5">
            <div className="flex justify-end">
                <button type="button" disabled={loading || Boolean(busy)} onClick={() => { clearFeedback(); setRefresh((value) => value + 1); onMaintenanceChange(); }} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-600 disabled:opacity-50">Uppdatera</button>
            </div>
            {error && <p role="alert" dir="auto" className="break-words rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">{error}</p>}
            {message && <p role="status" dir="auto" className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm leading-6 text-teal-900">{message}</p>}
            {loadError && <p role="alert" className="break-words rounded-2xl bg-red-50 p-4 text-sm text-red-800">Kunde inte hämta listorna: {loadError}</p>}

            {mode === "issues" && (
                <section className={card}>
                    <h2 className="text-xl font-bold">Anmäl ett problem</h2>
                    <p className="mb-5 mt-2 text-sm leading-6 text-slate-500">Beskriv felet. En felanmälan stoppar inte bokningar automatiskt; ansvarig bedömer om underhåll behövs.</p>
                    <form onSubmit={submitIssue}>
                        <fieldset disabled={Boolean(busy)} className="min-w-0 space-y-4">
                            <div className="space-y-2"><label htmlFor="issue-machine" className="text-sm font-semibold">Tvättmaskin</label><select id="issue-machine" className={field} required value={reportMachine} onChange={(event) => { clearFeedback(); setReportMachine(event.target.value); }}><option value="">Välj maskin</option>{machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.name}</option>)}</select></div>
                            <div className="space-y-2"><label htmlFor="issue-title" className="text-sm font-semibold">Rubrik</label><input id="issue-title" className={field} required maxLength={120} value={title} placeholder="Till exempel: Maskinen startar inte" onChange={(event) => { clearFeedback(); setTitle(event.target.value); }} /></div>
                            <div className="space-y-2"><label htmlFor="issue-description" className="text-sm font-semibold">Beskrivning</label><textarea id="issue-description" className={field} rows={4} required maxLength={3000} value={description} placeholder="Vad hände och vilken maskin gäller det?" onChange={(event) => { clearFeedback(); setDescription(event.target.value); }} /></div>
                            <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
                                <label htmlFor="issue-photo" className="block text-sm font-semibold">Bild på problemet — valfritt</label>
                                <p id="issue-photo-help" className="text-xs leading-5 text-slate-500">En JPG-, PNG- eller WebP-bild, högst 5 MB. Undvik personer, nycklar och personliga uppgifter i bilden.</p>
                                <input key={photoInputKey} id="issue-photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="issue-photo-help" className="block min-h-11 w-full min-w-0 text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-teal-100 file:px-3 file:py-3 file:font-semibold file:text-teal-900" onChange={(event) => choosePhoto(event.target.files?.[0])} />
                                {previewUrl && <Image src={previewUrl} alt="Förhandsvisning av vald bild" width={1200} height={900} unoptimized className="max-h-64 w-full rounded-xl bg-white object-contain" onError={() => { setPhoto(null); setPhotoInputKey((value) => value + 1); setError("Bilden kan inte visas. Välj en annan JPG-, PNG- eller WebP-bild."); }} />}
                                {photo && <button type="button" onClick={() => { setPhoto(null); setPhotoInputKey((value) => value + 1); clearFeedback(); }} className="min-h-11 rounded-xl border border-red-200 bg-white px-3 text-sm font-semibold text-red-700">Ta bort vald bild</button>}
                            </div>
                            <button type="submit" className={`${button} w-full`}>{busy === "report" ? "Sparar ärende och eventuell bild..." : "Skicka felanmälan"}</button>
                        </fieldset>
                    </form>
                </section>
            )}

            {mode === "admin" && (
                <section className={card}>
                    <h2 className="text-xl font-bold">Planera underhåll</h2>
                    <p className="mb-5 mt-2 text-sm leading-6 text-slate-500">Gäller hela dagar, inklusive start- och slutdatum. Perioden kan inte sparas om berörda maskiner redan har aktiva bokningar.</p>
                    <form onSubmit={submitMaintenance}>
                        <fieldset disabled={Boolean(busy)} className="min-w-0 space-y-4">
                            <div className="space-y-2"><label htmlFor="maintenance-machine" className="text-sm font-semibold">Omfattning</label><select id="maintenance-machine" className={field} value={maintenanceMachine} onChange={(event) => { clearFeedback(); setMaintenanceMachine(event.target.value); }}><option value="">Alla maskiner i byggnaden</option>{machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.name}</option>)}</select></div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="min-w-0 space-y-2"><label htmlFor="maintenance-start" className="text-sm font-semibold">Från och med</label><input id="maintenance-start" className={`${field} min-w-0 max-w-full`} type="date" required value={startDate} onChange={(event) => { clearFeedback(); setStartDate(event.target.value); }} /></div>
                                <div className="min-w-0 space-y-2"><label htmlFor="maintenance-end" className="text-sm font-semibold">Till och med</label><input id="maintenance-end" className={`${field} min-w-0 max-w-full`} type="date" required min={startDate || undefined} value={endDate} onChange={(event) => { clearFeedback(); setEndDate(event.target.value); }} /></div>
                            </div>
                            <div className="space-y-2"><label htmlFor="maintenance-reason" className="text-sm font-semibold">Anledning</label><textarea id="maintenance-reason" className={field} rows={3} required maxLength={1000} value={reason} onChange={(event) => { clearFeedback(); setReason(event.target.value); }} /></div>
                            <button type="submit" className={`${button} w-full`}>{busy === "maintenance" ? "Sparar..." : "Spara underhåll"}</button>
                        </fieldset>
                    </form>
                </section>
            )}

            <section className={card}>
                <h2 className="mb-5 text-xl font-bold">{mode === "admin" ? "Byggnadens felanmälningar" : "Mina felanmälningar"}</h2>
                {loading ? <p role="status" className="text-sm text-slate-500">Hämtar ärenden...</p> : loadError ? <p className="text-sm text-slate-500">Försök uppdatera listorna.</p> : issues.length === 0 ? <p className="text-sm text-slate-500">Inga felanmälningar att visa.</p> : (
                    <ul className="space-y-4">{issues.map((issue) => (
                        <li key={issue.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                            <div className="flex items-start justify-between gap-3"><h3 className="min-w-0 break-words font-bold">{issue.title}</h3><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${issue.status === "resolved" ? "bg-teal-100 text-teal-800" : issue.status === "in_progress" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900"}`}>{labels[issue.status]}</span></div>
                            <p className="mt-2 text-xs text-slate-500">{machineName(issue.machine_id)} · {new Date(issue.created_at).toLocaleDateString("sv-SE")}</p>
                            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{issue.description}</p>
                            {photos[issue.id] ? <PrivateIssuePhoto path={photos[issue.id]} /> : mode === "issues" ? (
                                <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-3">
                                    <label htmlFor={`photo-${issue.id}`} className="mb-2 block text-xs font-semibold text-slate-600">Lägg till en bild i detta ärende (valfritt)</label>
                                    <input id={`photo-${issue.id}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} className="block min-h-11 w-full min-w-0 text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-3 file:text-teal-800" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void addPhotoToIssue(issue.id, file); }} />
                                    {busy === `photo-${issue.id}` && <p role="status" className="mt-2 text-xs text-teal-700">Laddar upp bilden...</p>}
                                </div>
                            ) : null}
                            {mode === "admin" && <div className="mt-4 space-y-2"><label htmlFor={`status-${issue.id}`} className="text-xs font-semibold text-slate-600">Ändra status</label><select id={`status-${issue.id}`} className={field} disabled={Boolean(busy)} value={issue.status} onChange={(event) => void updateStatus(issue.id, event.target.value as IssueStatus)}><option value="open">Öppen</option><option value="in_progress">Pågår</option><option value="resolved">Löst</option></select></div>}
                        </li>
                    ))}</ul>
                )}
            </section>

            <section className={card}>
                <h2 className="mb-5 text-xl font-bold">Underhållsperioder</h2>
                {loading ? <p role="status" className="text-sm text-slate-500">Hämtar underhåll...</p> : loadError ? <p className="text-sm text-slate-500">Försök uppdatera listorna.</p> : maintenance.length === 0 ? <p className="text-sm text-slate-500">Inga underhållsperioder att visa.</p> : (
                    <ul className="space-y-4">{maintenance.map((period) => <li key={period.id} className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><h3 className="font-bold text-amber-950">{machineName(period.machine_id)}</h3><p className="mt-2 text-sm font-medium text-amber-900">{period.start_date} – {period.end_date}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-amber-900">{period.reason}</p>{mode === "admin" && <button type="button" disabled={Boolean(busy)} onClick={() => void cancelMaintenance(period.id)} className="mt-4 min-h-11 w-full rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">{busy === period.id ? "Tar bort..." : "Ta bort underhåll"}</button>}</li>)}</ul>
                )}
            </section>
        </div>
    );
}
