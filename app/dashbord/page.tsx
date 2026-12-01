"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { LaundrySupport } from "@/components/laundry-support";
import { MemberJoinPanel, AdminJoinRequests } from "@/components/building-membership";

type DashboardTab = "book" | "bookings" | "issues" | "admin" | "account";

type Machine = {
    id: string;
    name: string;
};

type TimeSlot = {
    id: string;
    start_time: string;
    end_time: string;
};

type Booking = {
    id: string;
    booking_date: string;
    machine_id?: string;
    time_slot_id?: string;
    machine: Machine | null;
    time_slot: TimeSlot | null;
};

export default function DashboardPage() {
    const [activeTab, setActiveTab] = useState<DashboardTab>("book");
    const [account, setAccount] = useState<{
        full_name: string;
        apartment_number: string;
        email: string;
        building_id: string | null;
        role: string;
    } | null>(null);
    const [accountLoading, setAccountLoading] = useState(true);
    const [profileVersion, setProfileVersion] = useState(0);
    const refreshProfile = useCallback(() => {
        setProfileVersion((value) => value + 1);
    }, []);
    const [accountError, setAccountError] = useState("");

    useEffect(() => {
        let cancelled = false;
        async function loadAccount() {
            setAccountLoading(true);
            setAccountError("");
            try {
                const client = createClient();
                const { data: authData, error: authError } = await client.auth.getUser();
                if (authError) throw authError;
                if (!authData.user) throw new Error("Logga in igen för att visa ditt konto.");
                const { data, error: profileError } = await client
                    .from("profiles")
                    .select("full_name, apartment_number, building_id, role")
                    .eq("id", authData.user.id)
                    .single();
                if (profileError) throw profileError;
                if (!cancelled) {
                    setAccount({
                        full_name: data.full_name ?? "",
                        apartment_number: data.apartment_number ?? "",
                        email: authData.user.email ?? "",
                        building_id: data.building_id ?? null,
                        role: data.role ?? "resident",
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    setAccountError(err instanceof Error ? err.message : "Kunde inte hämta kontot.");
                }
            } finally {
                if (!cancelled) setAccountLoading(false);
            }
        }
        void loadAccount();
        return () => { cancelled = true; };
    }, [activeTab, profileVersion]);

    const router = useRouter();
    const supabase = createClient();

    const [machines, setMachines] = useState<Machine[]>([]);
    const [timeSlots, setTimeSlots] = useState<TimeSlot[]>([]);
    const [bookings, setBookings] = useState<Booking[]>([]);
    const [bookedSlotIds, setBookedSlotIds] = useState<string[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [isUnderMaintenance, setIsUnderMaintenance] = useState(false);
    const [maintenanceVersion, setMaintenanceVersion] = useState(0);

    useEffect(() => {
        const refreshAvailability = () => setMaintenanceVersion((value) => value + 1);
        window.addEventListener("focus", refreshAvailability);
        return () => window.removeEventListener("focus", refreshAvailability);
    }, []);
    const [slotsError, setSlotsError] = useState("");

    const [selectedMachine, setSelectedMachine] = useState("");
    const [selectedSlot, setSelectedSlot] = useState("");
    const [selectedDate, setSelectedDate] = useState("");

    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        checkUser();
    }, []);

    async function checkUser() {
        const {
            data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
            router.push("/auth/login");
            return;
        }

        setCheckingUser(false);
        await loadData();
    }
    const [checkingUser, setCheckingUser] = useState(true);
    useEffect(() => {
        if (account?.building_id) void loadData();
    }, [account?.building_id]);

    useEffect(() => {
        let cancelled = false;

        async function loadBookedSlots() {
            setSelectedSlot("");
            setBookedSlotIds([]);
            setIsUnderMaintenance(false);
            setSlotsError("");

            if (!selectedMachine || !selectedDate) {
                setLoadingSlots(false);
                return;
            }

            if (!account?.building_id) {
                setSlotsError("Ditt konto måste kopplas till en byggnad innan du kan boka.");
                setLoadingSlots(false);
                return;
            }

            setLoadingSlots(true);

            try {
                const client = createClient();

                const { data, error } = await client.rpc("get_booked_slots", {
                    p_machine_id: selectedMachine,
                    p_booking_date: selectedDate,
                });

                if (cancelled) return;

                if (error) {
                    setSlotsError(error.message);
                    return;
                }

                const slots = (data ?? []) as { time_slot_id: string }[];

                const { data: maintenanceData, error: maintenanceError } = await client
                    .from("maintenance_periods")
                    .select("id")
                    .eq("building_id", account.building_id)
                    .lte("start_date", selectedDate)
                    .gte("end_date", selectedDate)
                    .or(`machine_id.is.null,machine_id.eq.${selectedMachine}`);

                if (cancelled) return;
                if (maintenanceError) {
                    setSlotsError(maintenanceError.message);
                    return;
                }

                setIsUnderMaintenance((maintenanceData ?? []).length > 0);
                setBookedSlotIds(slots.map((slot) => slot.time_slot_id));
            } catch (error) {
                if (!cancelled) {
                    setSlotsError(
                        error instanceof Error
                            ? error.message
                            : "تعذر تحميل الفترات المتاحة."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoadingSlots(false);
                }
            }
        }

        void loadBookedSlots();

        return () => {
            cancelled = true;
        };
    }, [selectedMachine, selectedDate, bookings, account?.building_id, maintenanceVersion]);

    async function loadData() {
        const { data: machinesData, error: machinesError } = await supabase
            .from("machines")
            .select("id, name");

        if (machinesError) {
            setError(machinesError.message);
            return;
        }

        setMachines(machinesData ?? []);

        const { data: slotsData, error: slotsError } = await supabase
            .from("time_slots")
            .select("id, start_time, end_time");

        if (slotsError) {
            setError(slotsError.message);
            return;
        }

        setTimeSlots(slotsData ?? []);

        const { data: bookingsData, error: bookingsError } = await supabase
            .from("bookings")
            .select(
                `
        id,
        booking_date,
        machine_id,
        time_slot_id,
        machine:machines(id, name),
        time_slot:time_slots(id, start_time, end_time)
      `
            );

        if (bookingsError) {
            setError(bookingsError.message);
            return;
        }

        setBookings((bookingsData as unknown as Booking[]) ?? []);
    }

    async function handleBooking(event: React.FormEvent) {
        event.preventDefault();
        setLoading(true);
        setError("");
        setMessage("");

        if (!selectedMachine || !selectedSlot || !selectedDate) {
            setError(
                "Välj tvättmaskin, datum och tid. اختري الغسالة والتاريخ والوقت."
            );
            setLoading(false);
            return;
        }

        if (loadingSlots || slotsError || isUnderMaintenance || bookedSlotIds.includes(selectedSlot)) {
            setError(isUnderMaintenance
                ? "Maskinen är under underhåll detta datum. الغسالة تحت الصيانة في هذا اليوم."
                : "Kontrollera tillgängliga tider och försök igen.");
            setLoading(false);
            return;
        }

        const { error } = await supabase.from("bookings").insert({
            machine_id: selectedMachine,
            time_slot_id: selectedSlot,
            booking_date: selectedDate,
            status: "booked",
        });

        if (error) {
            setMaintenanceVersion((value) => value + 1);
            if (error.code === "23505") {
                setError(
                    "Den här tiden är redan bokad. Välj en annan tid. هذه الفترة محجوزة بالفعل، اختاري وقتًا آخر."
                );
            } else {
                setError(error.message);
            }

            setLoading(false);
            return;
        }

        setMessage("Bokning skapad! تم إنشاء الحجز بنجاح.");
        setSelectedMachine("");
        setSelectedSlot("");
        await loadData();
        setLoading(false);
    }

    async function handleCancel(bookingId: string) {
        // نمسح الرسائل السابقة قبل بدء العملية.
        setError("");
        setMessage("");

        try {
            const { error: cancelError } = await supabase
                .from("bookings")
                .delete()
                .eq("id", bookingId);

            if (cancelError) {
                setError(cancelError.message);
                return;
            }

            await loadData();
            setMessage("Bokningen är avbokad. تم إلغاء الحجز.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Kunde inte avboka. تعذر إلغاء الحجز، حاولي مرة أخرى."
            );
        }
    }

    async function handleLogout() {
        await supabase.auth.signOut();
        router.push("/auth/login");
        router.refresh();
    }
    function clearFeedback() {
        setError("");
        setMessage("");
    }
    const needsMembership = Boolean(account && (
        !account.building_id ||
        (account.role !== "admin" && !account.apartment_number.trim())
    ));
    const limitedNavigation = !account || needsMembership;
    const navigation: { id: DashboardTab; label: string; path: string }[] = [
        { id: "book", label: limitedNavigation ? "Anslut" : "Boka", path: "M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" },
        { id: "bookings", label: "Bokningar", path: "m4 6 1 1 2-2m3 1h10M4 12l1 1 2-2m3 1h10M4 18l1 1 2-2m3 1h10" },
        { id: "issues", label: "Felanmälan", path: "m12 3 10 18H2L12 3Zm0 6v5m0 3v.01" },
        ...(account?.role === "admin" ? [{ id: "admin" as const, label: "Admin", path: "M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-7 3v4" }] : []),
        { id: "account", label: "Konto", path: "M20 21v-2a8 8 0 0 0-16 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
    ].filter((tab) => !limitedNavigation || tab.id === "book" || tab.id === "account") as { id: DashboardTab; label: string; path: string }[];
    return (
        <main lang="sv" className="min-h-screen bg-slate-50 text-slate-900" style={{ colorScheme: "light" }}>
            {checkingUser ? (
                <div role="status" className="flex min-h-screen items-center justify-center px-6">
                    <div className="text-center">
                        <div className="mx-auto mb-4 h-10 w-10 animate-pulse rounded-2xl bg-teal-200" />
                        <p className="text-sm font-medium text-slate-600">Laddar din tvättstuga...</p>
                    </div>
                </div>
            ) : (
                <>
                    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
                        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
                            <div className="flex items-center gap-3">
                                <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-700 text-white">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-7 w-7">
                                        <rect x="4" y="2" width="16" height="20" rx="3" />
                                        <path d="M4 7h16M7 4.5h.01M10 4.5h.01" />
                                        <circle cx="12" cy="14" r="4.5" />
                                        <path d="M8 14c2-2 6 2 8 0" />
                                    </svg>
                                </span>
                                <div>
                                    <p className="text-xl font-bold tracking-tight">TvättTid</p>
                                    <p className="text-xs text-slate-500">Din gemensamma tvättstuga</p>
                                </div>
                            </div>
                            <span className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800">Tvättstuga</span>
                        </div>
                    </header>

                    <div className="mx-auto w-full max-w-2xl px-4 pt-6 sm:px-6" style={{ paddingBottom: "calc(7rem + env(safe-area-inset-bottom, 0px))" }}>
                        <section className="mb-6">
                            <p className="mb-2 text-xs font-bold uppercase tracking-widest text-teal-700">EN ENKLARE VARDAG</p>
                            <h1 className="text-3xl font-bold tracking-tight">
                                {needsMembership && activeTab !== "account" ? "Anslut till din byggnad" : activeTab === "book" ? "Boka din nästa tvättid" : activeTab === "bookings" ? "Dina bokningar" : activeTab === "issues" ? "Felanmälan" : activeTab === "admin" ? "Administration" : "Mitt konto"}
                            </h1>
                            <p className="mt-2 text-sm leading-6 text-slate-500">
                                {needsMembership && activeTab !== "account" ? "Skicka en ansökan så att ansvarig kan kontrollera ditt konto och din lägenhet." : activeTab === "book" ? "Välj maskin, datum och en tid som passar dig." : activeTab === "bookings" ? "Se dina bokningar och avboka när planerna ändras." : activeTab === "issues" ? "Anmäl problem och följ dina ärenden." : activeTab === "admin" ? "Hantera byggnadens felanmälningar och underhåll." : "Dina uppgifter för den gemensamma tvättstugan."}
                            </p>
                        </section>

                        {error && (
                            <div role="alert" dir="auto" className="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">
                                <p className="min-w-0 flex-1 break-words">{error}</p>
                                <button type="button" onClick={() => setError("")} aria-label="Stäng felmeddelande" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-red-100">
                                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg>
                                </button>
                            </div>
                        )}
                        {message && (
                            <div role="status" dir="auto" className="mb-4 flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm leading-6 text-teal-900">
                                <p className="min-w-0 flex-1 break-words">{message}</p>
                                <button type="button" onClick={() => setMessage("")} aria-label="Stäng meddelande" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-teal-100">
                                    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg>
                                </button>
                            </div>
                        )}

                        {accountLoading && !account ? (
                            <p role="status" className="rounded-2xl bg-white p-5 text-sm text-slate-500">Kontrollerar ditt konto...</p>
                        ) : accountError && activeTab !== "account" ? (
                            <div className="rounded-2xl bg-red-50 p-5 text-sm text-red-800">
                                <p role="alert" className="break-words">{accountError}</p>
                                <button type="button" onClick={refreshProfile} className="mt-3 min-h-11 rounded-xl border border-red-200 px-4 font-semibold">Försök igen</button>
                            </div>
                        ) : needsMembership && activeTab !== "account" ? (
                            <MemberJoinPanel
                                fullName={account?.full_name ?? ""}
                                canRequest={!account?.building_id}
                                onMembershipChange={refreshProfile}
                            />
                        ) : (
                            <>
                        <div hidden={activeTab !== "book"}>
                            <div className="mb-4 rounded-2xl border border-teal-100 bg-teal-50 p-4 text-sm leading-6 text-teal-900">
                                Du kan boka högst två tvättider per vecka, måndag–söndag. Avboka en tid om du inte kan använda den.
                            </div>
                            <form
                                onSubmit={handleBooking}
                                aria-busy={loading}
                                className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
                            >
                                <div className="mb-7 border-b border-slate-100 pb-5">
                                    <h2 className="text-xl font-bold">
                                        Boka en tvättid
                                    </h2>
                                    <p className="mt-1 text-sm text-slate-500">
                                        Tre enkla steg, sedan är det klart.
                                    </p>
                                </div>

                                <div className="mb-6">
                                    <label
                                        htmlFor="machine"
                                        className="mb-3 flex items-center gap-2 text-sm font-semibold"
                                    >
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-50 text-xs text-teal-800">
                                            1
                                        </span>
                                        Välj tvättmaskin
                                    </label>

                                    <select
                                        id="machine"
                                        value={selectedMachine}
                                        onChange={(event) => {
                                            clearFeedback();
                                            setSelectedMachine(event.target.value);
                                            setSelectedSlot("");
                                        }}
                                        required
                                        disabled={loading}
                                        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:opacity-50"
                                    >
                                        <option value="">
                                            Välj en tvättmaskin
                                        </option>

                                        {machines.map((machine) => (
                                            <option
                                                key={machine.id}
                                                value={machine.id}
                                            >
                                                {machine.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="mb-6">
                                    <label
                                        htmlFor="booking-date"
                                        className="mb-3 flex items-center gap-2 text-sm font-semibold"
                                    >
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-50 text-xs text-teal-800">
                                            2
                                        </span>
                                        Välj datum
                                    </label>

                                    <input
                                        id="booking-date"
                                        type="date"
                                        value={selectedDate}
                                        onChange={(event) => {
                                            clearFeedback();
                                            setSelectedDate(event.target.value);
                                            setSelectedSlot("");
                                        }}
                                        required
                                        disabled={loading}
                                        style={{ colorScheme: "light" }}
                                        className="block min-h-12 w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:opacity-50"
                                    />
                                </div>

                                <fieldset
                                    disabled={
                                        !selectedMachine ||
                                        !selectedDate ||
                                        loadingSlots ||
                                        isUnderMaintenance ||
                                        loading ||
                                        Boolean(slotsError)
                                    }
                                    className="mb-6 min-w-0"
                                >
                                    <legend className="mb-3 flex items-center gap-2 text-sm font-semibold">
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-50 text-xs text-teal-800">
                                            3
                                        </span>
                                        Välj tid
                                    </legend>

                                    {!selectedMachine || !selectedDate ? (
                                        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm leading-6 text-slate-500">
                                            Välj tvättmaskin och datum för att se tider.
                                        </div>
                                    ) : loadingSlots ? (
                                        <p
                                            role="status"
                                            className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500"
                                        >
                                            Hämtar lediga tider...
                                        </p>
                                    ) : slotsError ? (
                                        <p className="text-sm text-slate-500">
                                            Tiderna kunde inte hämtas.
                                        </p>
                                    ) : isUnderMaintenance ? (
                                        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
                                            <p className="font-bold">Under underhåll</p>
                                            <p className="mt-1">Den här maskinen går inte att boka detta datum. Välj ett annat datum eller en annan maskin.</p>
                                        </div>
                                    ) : timeSlots.length === 0 ? (
                                        <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">
                                            Inga tider har lagts till ännu.
                                        </p>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-3">
                                            {timeSlots.map((slot) => {
                                                const isBooked =
                                                    bookedSlotIds.includes(slot.id);

                                                const isSelected =
                                                    selectedSlot === slot.id;

                                                return (
                                                    <button
                                                        key={slot.id}
                                                        type="button"
                                                        disabled={isBooked}
                                                        aria-pressed={isSelected}
                                                        onClick={() => {
                                                            clearFeedback();
                                                            setSelectedSlot(slot.id);
                                                        }}
                                                        className={`min-h-20 rounded-2xl border p-3 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${isBooked
                                                            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                                                            : isSelected
                                                                ? "border-teal-700 bg-teal-700 text-white shadow-sm"
                                                                : "border-slate-200 bg-white text-slate-800 hover:border-teal-500 hover:bg-teal-50"
                                                            }`}
                                                    >
                                                        <span className="block text-sm font-bold">
                                                            {slot.start_time.slice(0, 5)}
                                                            {" – "}
                                                            {slot.end_time.slice(0, 5)}
                                                        </span>

                                                        <span
                                                            className={`mt-1 block text-xs ${isBooked
                                                                ? "text-slate-500"
                                                                : isSelected
                                                                    ? "text-teal-50"
                                                                    : "text-teal-700"
                                                                }`}
                                                        >
                                                            {isBooked
                                                                ? "Upptagen"
                                                                : isSelected
                                                                    ? "Vald tid"
                                                                    : "Ledig"}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </fieldset>

                                {slotsError && (
                                    <p
                                        role="alert"
                                        className="mb-4 break-words rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
                                    >
                                        Kunde inte hämta tider: {slotsError}
                                    </p>
                                )}





                                <button
                                    type="submit"
                                    disabled={
                                        loading ||
                                        loadingSlots ||
                                        isUnderMaintenance ||
                                        Boolean(slotsError) ||
                                        !selectedMachine ||
                                        !selectedDate ||
                                        !selectedSlot ||
                                        bookedSlotIds.includes(selectedSlot)
                                    }
                                    className="min-h-14 w-full rounded-2xl bg-teal-700 px-5 py-4 text-base font-bold text-white transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                                >
                                    {loading
                                        ? "Bokar din tid..."
                                        : "Bekräfta bokning"}
                                </button>
                            </form>
                        </div>

                        <div hidden={activeTab !== "bookings"}>
                            <section className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                                <div className="mb-6 flex items-center justify-between gap-3">
                                    <h2 className="text-xl font-bold">
                                        Mina bokningar
                                    </h2>

                                    <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-600">
                                        {bookings.length}
                                    </span>
                                </div>

                                {bookings.length === 0 ? (
                                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-10 text-center">
                                        <p className="font-semibold text-slate-700">
                                            Ingen tvättid bokad
                                        </p>
                                        <p className="mt-2 text-sm leading-6 text-slate-500">
                                            När du bokar en tid visas den här.
                                        </p>
                                    </div>
                                ) : (
                                    <ul className="space-y-4">
                                        {bookings.map((booking) => (
                                            <li
                                                key={booking.id}
                                                className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                                            >
                                                <div className="mb-3 flex items-start justify-between gap-3">
                                                    <h3 className="font-bold text-slate-900">
                                                        {booking.machine?.name ??
                                                            "Tvättmaskin"}
                                                    </h3>

                                                    <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800">
                                                        Bokad
                                                    </span>
                                                </div>

                                                <p className="text-sm text-slate-500">
                                                    Datum
                                                </p>
                                                <p className="mt-1 font-medium">
                                                    {booking.booking_date}
                                                </p>

                                                <p className="mt-3 text-sm text-slate-500">
                                                    Tid
                                                </p>
                                                <p className="mt-1 font-medium">
                                                    {booking.time_slot?.start_time.slice(
                                                        0,
                                                        5
                                                    ) ?? "—"}
                                                    {" – "}
                                                    {booking.time_slot?.end_time.slice(
                                                        0,
                                                        5
                                                    ) ?? "—"}
                                                </p>

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleCancel(booking.id)
                                                    }
                                                    className="mt-5 min-h-11 w-full rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                                                >
                                                    Avboka tid
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                <p className="mt-5 text-xs leading-5 text-slate-500">
                                    Kan du inte använda din tid? Avboka så att
                                    någon annan kan boka den.
                                </p>
                            </section>
                        </div>

                        {(activeTab === "issues" || activeTab === "admin") && (
                            accountLoading ? (
                                <p role="status" className="rounded-2xl bg-white p-5 text-sm text-slate-500">Kontrollerar kontouppgifter...</p>
                            ) : accountError ? (
                                <p role="alert" className="break-words rounded-2xl bg-red-50 p-5 text-sm text-red-800">{accountError}</p>
                            ) : (
                                <>
                                    {activeTab === "admin" && account?.role === "admin" && account.building_id && (
                                        <AdminJoinRequests buildingId={account.building_id} />
                                    )}
                                <LaundrySupport
                                    key={activeTab}
                                    mode={activeTab}
                                    buildingId={account?.building_id ?? null}
                                    isAdmin={account?.role === "admin"}
                                    machines={machines}
                                    onMaintenanceChange={() => setMaintenanceVersion((value) => value + 1)}
                                />
                                </>
                            )
                        )}

                        {activeTab === "account" && (
                            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                                <div className="mb-6 flex items-center gap-3 border-b border-slate-100 pb-5">
                                    <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-teal-700">
                                        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></svg>
                                    </span>
                                    <div><h2 className="text-lg font-bold">Kontouppgifter</h2><p className="mt-1 text-xs text-slate-500">Ditt konto i TvättTid</p></div>
                                </div>
                                {accountLoading ? <p role="status" className="py-4 text-sm text-slate-500">Hämtar dina uppgifter...</p> : accountError ? (
                                    <p role="alert" className="break-words rounded-xl bg-red-50 p-4 text-sm text-red-800">{accountError}</p>
                                ) : account ? (
                                    <dl className="space-y-5">
                                        <div><dt className="text-xs font-medium text-slate-500">Namn</dt><dd className="mt-1 break-words font-semibold">{account.full_name || "Ej angivet"}</dd></div>
                                        <div><dt className="text-xs font-medium text-slate-500">E-post</dt><dd className="mt-1 break-words text-sm font-medium">{account.email || "Ej angivet"}</dd></div>
                                        <div><dt className="text-xs font-medium text-slate-500">Lägenhetsnummer</dt><dd className="mt-1 font-semibold">{account.apartment_number || "Ej angivet"}</dd></div>
                                    </dl>
                                ) : null}
                                <p className="mt-6 rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-500">Behöver dina lägenhetsuppgifter ändras? Kontakta ansvarig för din tvättstuga.</p>
                                <button type="button" onClick={handleLogout} className="mt-6 min-h-12 w-full rounded-xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-50">Logga ut</button>
                            </section>
                        )}
                            </>
                        )}

                        <p className="mt-6 text-center text-xs text-slate-400">TvättTid · Enklare att dela tvättstuga</p>
                    </div>

                    <nav aria-label="Huvudmeny" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
                        <div className={`mx-auto grid max-w-2xl gap-1 px-2 py-2 ${limitedNavigation ? "grid-cols-2" : account?.role === "admin" ? "grid-cols-5" : "grid-cols-4"}`}>
                            {navigation.map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    aria-current={activeTab === tab.id ? "page" : undefined}
                                    onClick={() => {
                                        setActiveTab(tab.id);
                                        setMaintenanceVersion((value) => value + 1);
                                        clearFeedback();
                                        window.scrollTo({ top: 0 });
                                    }}
                                    className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-xs font-semibold transition ${activeTab === tab.id ? "bg-teal-50 text-teal-800" : "text-slate-500 hover:bg-slate-50"}`}
                                >
                                    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={tab.path} /></svg>
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </nav>
                </>
            )}
        </main>
    );
}