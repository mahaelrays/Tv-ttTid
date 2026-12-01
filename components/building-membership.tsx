"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type JoinRequest = {
    id: string;
    apartment_number: string;
    applicant_name: string;
    applicant_email: string;
    status: "pending" | "approved" | "rejected";
    created_at: string;
    reviewed_at: string | null;
    decision_reason: string;
};
const requestFields = "id,apartment_number,applicant_name,applicant_email,status,created_at,reviewed_at,decision_reason";
const card = "rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const field = "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 disabled:opacity-50";
const primary = "min-h-12 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const statusLabels = { pending: "Väntar på godkännande", approved: "Godkänd", rejected: "Avslagen" };
function errorText(err: unknown) {
    return typeof err === "object" && err !== null && "message" in err && typeof err.message === "string"
        ? err.message : "Något gick fel. Försök igen.";
}

export function MemberJoinPanel({ fullName, canRequest, onMembershipChange }: {
    fullName: string;
    canRequest: boolean;
    onMembershipChange: () => void;
}) {
    const [client] = useState(() => createClient());
    const [requests, setRequests] = useState<JoinRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [loadError, setLoadError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [code, setCode] = useState("");
    const [apartment, setApartment] = useState("");

    useEffect(() => {
        let cancelled = false;
        async function load() {
            setLoading(true); setLoadError("");
            try {
                const { data: authData, error: authError } = await client.auth.getUser();
                if (authError) throw authError;
                if (!authData.user) throw new Error("Logga in igen.");
                const [profileResult, requestResult] = await Promise.all([
                    client.from("profiles").select("building_id,apartment_number").eq("id", authData.user.id).single(),
                    client.from("join_requests").select(requestFields).eq("user_id", authData.user.id).order("created_at", { ascending: false }).limit(10),
                ]);
                if (profileResult.error) throw profileResult.error;
                if (requestResult.error) throw requestResult.error;
                if (cancelled) return;
                setRequests((requestResult.data ?? []) as JoinRequest[]);
                if (profileResult.data.building_id && profileResult.data.apartment_number?.trim()) onMembershipChange();
            } catch (err) {
                if (!cancelled) setLoadError(errorText(err));
            } finally { if (!cancelled) setLoading(false); }
        }
        void load();
        return () => { cancelled = true; };
    }, [client, refresh, onMembershipChange]);

    const pending = requests.find((request) => request.status === "pending");
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy || loading || loadError || pending || !canRequest) return;
        setError(""); setMessage(""); setBusy(true);
        try {
            const { error: rpcError } = await client.rpc("submit_join_request", {
                p_invite_code: code.trim(), p_apartment_number: apartment.trim(),
            });
            if (rpcError) throw rpcError;
            setMessage("Din ansökan är skickad till ansvarig. تم إرسال طلب الانضمام.");
            setCode(""); setApartment("");
            setRefresh((value) => value + 1);
        } catch (err) {
            setError(errorText(err));
        } finally { setBusy(false); }
    }

    return (
        <div className="space-y-5">
            <section className={card}>
                <h2 className="text-xl font-bold">Anslut till din byggnad</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">Ditt konto behöver godkännas för rätt lägenhet innan du kan boka eller skicka felanmälningar. Be ansvarig om byggnadskoden.</p>
                {loadError && <p role="alert" className="mt-4 break-words rounded-xl bg-red-50 p-4 text-sm text-red-800">{loadError}</p>}
                {error && <p role="alert" dir="auto" className="mt-4 break-words rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800">{error}</p>}
                {message && <p role="status" dir="auto" className="mt-4 rounded-xl bg-teal-50 p-4 text-sm leading-6 text-teal-900">{message}</p>}
                {loading ? <p role="status" className="mt-5 text-sm text-slate-500">Kontrollerar din ansökan...</p> : pending ? (
                    <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                        <h3 className="font-bold text-amber-950">Väntar på godkännande</h3>
                        <p className="mt-2 text-sm leading-6 text-amber-900">Ansökan gäller lägenhet {pending.apartment_number}. Ansvarig behöver kontrollera dina uppgifter innan kontot aktiveras för bokning.</p>
                    </div>
                ) : !canRequest ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">Kontot är kopplat till en byggnad men lägenhetsuppgifter saknas. Kontakta ansvarig; skicka inte en ny ansökan.</p> : !fullName.trim() ? (
                    <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">Ditt namn saknas i profilen. Kontakta ansvarig för att komplettera namnet innan du ansöker.</p>
                ) : (
                    <form onSubmit={submit} className="mt-5">
                        <fieldset disabled={busy || loading || Boolean(loadError)} className="min-w-0 space-y-4">
                            <p className="text-sm text-slate-600">Namn: <span className="font-semibold">{fullName}</span></p>
                            <div className="space-y-2"><label htmlFor="join-building-code" className="text-sm font-semibold">Byggnadskod</label><input id="join-building-code" className={field} required autoComplete="off" spellCheck={false} value={code} onChange={(event) => { setCode(event.target.value); setError(""); setMessage(""); }} /></div>
                            <div className="space-y-2"><label htmlFor="join-apartment" className="text-sm font-semibold">Lägenhetsnummer</label><input id="join-apartment" className={field} required maxLength={40} autoComplete="off" value={apartment} onChange={(event) => { setApartment(event.target.value); setError(""); setMessage(""); }} /></div>
                            <button type="submit" className={`${primary} w-full`}>{busy ? "Skickar ansökan..." : "Skicka ansökan"}</button>
                        </fieldset>
                    </form>
                )}
                <button type="button" disabled={loading || busy} onClick={() => { setMessage(""); setRefresh((value) => value + 1); }} className="mt-5 min-h-11 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 disabled:opacity-50">Kontrollera status / försök igen</button>
                <p className="mt-3 text-xs leading-5 text-slate-500">Bekräfta din e-postadress innan du ansöker. Uppdatera status här efter att ansvarig har behandlat ansökan.</p>
            </section>
            {requests.length > 0 && <section className={card}>
                <h2 className="mb-4 text-lg font-bold">Dina senaste ansökningar</h2>
                <ul className="space-y-3">{requests.map((request) => <li key={request.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="font-semibold">Lägenhet {request.apartment_number}</p><p className="mt-1 text-sm text-slate-600">{statusLabels[request.status]} · {new Date(request.created_at).toLocaleDateString("sv-SE")}</p>{request.status === "rejected" && <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-red-800">Anledning: {request.decision_reason}</p>}</li>)}</ul>
            </section>}
        </div>
    );
}

export function AdminJoinRequests({ buildingId }: { buildingId: string }) {
    const [client] = useState(() => createClient());
    const [requests, setRequests] = useState<JoinRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [loadError, setLoadError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [filter, setFilter] = useState<"pending" | "all">("pending");
    const [verified, setVerified] = useState<Record<string, boolean>>({});
    const [reasons, setReasons] = useState<Record<string, string>>({});

    useEffect(() => {
        let cancelled = false;
        async function load() {
            setLoading(true); setLoadError("");
            try {
                let query = client.from("join_requests").select(requestFields).eq("building_id", buildingId).order("created_at", { ascending: false }).limit(100);
                if (filter === "pending") query = query.eq("status", "pending");
                const { data, error: queryError } = await query;
                if (queryError) throw queryError;
                if (!cancelled) setRequests((data ?? []) as JoinRequest[]);
            } catch (err) { if (!cancelled) { setLoadError(errorText(err)); setRequests([]); } }
            finally { if (!cancelled) setLoading(false); }
        }
        void load();
        return () => { cancelled = true; };
    }, [client, buildingId, filter, refresh]);

    async function decide(request: JoinRequest, approve: boolean) {
        if (busy) return;
        setError(""); setMessage("");
        if (approve && !verified[request.id]) { setError("Kontrollera personen och lägenheten innan du godkänner."); return; }
        const reason = (reasons[request.id] ?? "").trim();
        if (!approve && !reason) { setError("Ange en anledning som kan visas för sökanden."); return; }
        setBusy(request.id);
        try {
            const result = approve
                ? await client.rpc("approve_join_request", { p_request_id: request.id })
                : await client.rpc("reject_join_request", { p_request_id: request.id, p_reason: reason });
            if (result.error) throw result.error;
            setMessage(approve ? "Ansökan är godkänd och kontot kopplat till lägenheten." : "Ansökan är avslagen. Anledningen visas för sökanden.");
            setVerified((values) => ({ ...values, [request.id]: false }));
            setRefresh((value) => value + 1);
        } catch (err) { setError(errorText(err)); }
        finally { setBusy(""); }
    }

    return (
        <section className={`${card} mb-6`}>
            <h2 className="text-xl font-bold">Anslutningsförfrågningar</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">Kontrollera namn och lägenhet mot byggnadens boendeuppgifter. Byggnadskoden är inte i sig ett bevis på boende.</p>
            <div className="my-4 flex flex-wrap items-center gap-3"><label htmlFor="join-request-filter" className="text-sm font-semibold">Visa</label><select id="join-request-filter" className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm" disabled={Boolean(busy)} value={filter} onChange={(event) => { setFilter(event.target.value as "pending" | "all"); setError(""); setMessage(""); }}><option value="pending">Väntande</option><option value="all">Alla statusar</option></select><button type="button" disabled={loading || Boolean(busy)} onClick={() => { setError(""); setRefresh((value) => value + 1); }} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-600 disabled:opacity-50">Uppdatera</button></div>
            {error && <p role="alert" dir="auto" className="mb-4 break-words rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800">{error}</p>}
            {message && <p role="status" className="mb-4 rounded-xl bg-teal-50 p-4 text-sm leading-6 text-teal-900">{message}</p>}
            {loading ? <p role="status" className="text-sm text-slate-500">Hämtar ansökningar...</p> : loadError ? <p role="alert" className="break-words text-sm text-red-700">{loadError}</p> : requests.length === 0 ? <p className="text-sm text-slate-500">Inga ansökningar att visa.</p> : (
                <ul className="space-y-4">{requests.map((request) => <li key={request.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <h3 className="break-words font-bold">{request.applicant_name}</h3>
                    <p className="mt-1 break-words text-sm text-slate-600">{request.applicant_email}</p>
                    <p className="mt-3 font-semibold">Lägenhet {request.apartment_number}</p>
                    <p className="mt-1 text-xs text-slate-500">{statusLabels[request.status]} · {new Date(request.created_at).toLocaleDateString("sv-SE")}</p>
                    {request.status === "pending" ? <fieldset disabled={Boolean(busy)} className="mt-4 min-w-0 space-y-4">
                        <label className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" checked={Boolean(verified[request.id])} onChange={(event) => setVerified((values) => ({ ...values, [request.id]: event.target.checked }))} className="mt-1 h-5 w-5 shrink-0 accent-teal-700" /><span>Jag har kontrollerat att personen tillhör lägenheten.</span></label>
                        <button type="button" disabled={!verified[request.id]} onClick={() => void decide(request, true)} className={`${primary} w-full`}>{busy === request.id ? "Behandlar..." : "Godkänn och koppla konto"}</button>
                        <div className="border-t border-slate-200 pt-4"><label htmlFor={`reject-${request.id}`} className="mb-2 block text-xs font-semibold text-slate-600">Anledning vid avslag — visas för sökanden</label><textarea id={`reject-${request.id}`} rows={2} maxLength={1000} className={field} value={reasons[request.id] ?? ""} onChange={(event) => setReasons((values) => ({ ...values, [request.id]: event.target.value }))} /><button type="button" onClick={() => void decide(request, false)} className="mt-3 min-h-11 w-full rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700">Avslå ansökan</button></div>
                    </fieldset> : request.decision_reason ? <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">Anledning: {request.decision_reason}</p> : null}
                </li>)}</ul>
            )}
            <p className="mt-4 text-xs leading-5 text-slate-500">Visar högst 100 av de senaste ansökningarna för valt filter.</p>
        </section>
    );
}
