"use client";

import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ComponentPropsWithoutRef, FormEvent } from "react";

export function SignUpForm({
  className,
  ...props
}: ComponentPropsWithoutRef<"div">) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeatPassword, setRepeatPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  async function handleSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;
    setError(null);

    const name = fullName.trim();
    if (!name) {
      setError("Ange ditt namn. اكتبي اسمك.");
      return;
    }
    if (password !== repeatPassword) {
      setError("Lösenorden matchar inte. كلمتا المرور غير متطابقتين.");
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createClient();
      const { error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          // Preserve the existing email-confirmation destination.
          emailRedirectTo: `${window.location.origin}/protected`,
          data: {
            full_name: name,
          },
        },
      });
      if (signUpError) throw signUpError;
      router.push("/auth/sign-up-success");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Kunde inte skapa kontot. تعذر إنشاء الحساب، حاولي مرة أخرى."
      );
    } finally {
      setIsLoading(false);
    }
  }

  const inputClass =
    "min-h-12 rounded-xl border-slate-300 bg-white text-base text-slate-900 focus-visible:ring-teal-600";

  return (
    <div className={cn("flex w-full flex-col gap-6", className)} {...props}>
      <Card lang="sv" className="overflow-hidden rounded-3xl border-slate-200 bg-white text-slate-900 shadow-sm">
        <CardHeader className="space-y-3 pb-5">
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">TvättTid</p>
          <CardTitle className="text-2xl font-bold tracking-tight">Skapa ditt konto</CardTitle>
          <CardDescription className="text-sm leading-6 text-slate-500">
            Registrera dig för din gemensamma tvättstuga.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSignUp} aria-busy={isLoading}>
            <fieldset disabled={isLoading} className="min-w-0 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="signup-name">Namn</Label>
                <Input
                  id="signup-name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  placeholder="Ditt namn"
                  maxLength={100}
                  required
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    setError(null);
                  }}
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="signup-email">E-post</Label>
                <Input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="namn@exempel.se"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError(null);
                  }}
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="signup-password">Lösenord</Label>
                <Input
                  id="signup-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  aria-describedby="signup-password-help"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  className={inputClass}
                />
                <p id="signup-password-help" className="text-xs text-slate-500">Använd minst 8 tecken.</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="signup-repeat-password">Bekräfta lösenord</Label>
                <Input
                  id="signup-repeat-password"
                  name="repeat_password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={repeatPassword}
                  onChange={(event) => {
                    setRepeatPassword(event.target.value);
                    setError(null);
                  }}
                  className={inputClass}
                />
              </div>

              <div className="rounded-2xl border border-teal-100 bg-teal-50 p-4 text-sm leading-6 text-teal-900">
                Efter registreringen behöver ditt konto kopplas till rätt byggnad och lägenhet av ansvarig innan du kan boka.
              </div>

              {error && (
                <p role="alert" dir="auto" className="break-words rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">
                  {error}
                </p>
              )}

              <Button type="submit" disabled={isLoading} className="min-h-12 w-full rounded-xl bg-teal-700 text-base font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
                {isLoading ? "Skapar ditt konto..." : "Skapa konto"}
              </Button>
            </fieldset>

            <p className="mt-6 text-center text-sm leading-6 text-slate-500">
              Har du redan ett konto?{" "}
              <Link href="/auth/login" className="font-semibold text-teal-700 underline-offset-4 hover:underline">
                Logga in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}