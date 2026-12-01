"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [apartment, setApartment] = useState("");
  const [buildingCode, setBuildingCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSignup(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");

    const supabase = createClient();

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    if (data.user) {
      const { error: profileError } = await supabase
        .from("profiles")
        .insert({
          id: data.user.id,
          full_name: fullName,
          apartment_number: apartment,
          building_id: buildingCode,
        });

      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }
    }

    setMessage(
      "Konto skapat! Kontrollera din e-post för bekräftelse. تم إنشاء الحساب، تحققي من بريدك الإلكتروني للتأكيد."
    );
    setLoading(false);
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <form
        onSubmit={handleSignup}
        className="w-full max-w-sm bg-white p-6 rounded-xl shadow"
      >
        <h1 className="text-2xl font-bold mb-6 text-center">
          Skapa konto
        </h1>

        <label className="block mb-2 text-sm font-medium">
          Namn
        </label>
        <input
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
          className="w-full border rounded-lg p-3 mb-4"
        />

        <label className="block mb-2 text-sm font-medium">
          Lägenhetsnummer
        </label>
        <input
          value={apartment}
          onChange={(event) => setApartment(event.target.value)}
          required
          className="w-full border rounded-lg p-3 mb-4"
        />

        <label className="block mb-2 text-sm font-medium">
          Byggnadskod
        </label>
        <input
          value={buildingCode}
          onChange={(event) => setBuildingCode(event.target.value)}
          required
          className="w-full border rounded-lg p-3 mb-4"
        />

        <label className="block mb-2 text-sm font-medium">
          E-post
        </label>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          className="w-full border rounded-lg p-3 mb-4"
        />

        <label className="block mb-2 text-sm font-medium">
          Lösenord
        </label>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          minLength={6}
          className="w-full border rounded-lg p-3 mb-4"
        />

        {error && (
          <p className="text-red-600 text-sm mb-4">{error}</p>
        )}

        {message && (
          <p className="text-green-600 text-sm mb-4">{message}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white p-3 rounded-lg font-medium"
        >
          {loading ? "Skapar konto..." : "Skapa konto"}
        </button>

        <p className="text-center text-sm mt-4">
          Har du redan ett konto?{" "}
          <a href="/login" className="text-blue-600">
            Logga in
          </a>
        </p>
      </form>
    </main>
  );
}