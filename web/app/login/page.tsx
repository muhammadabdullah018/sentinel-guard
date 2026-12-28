import type { Metadata } from "next";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default function Login() {
  return (
    <main data-world="night" className="grid min-h-dvh place-items-center bg-ground p-6 text-ink">
      <div data-world="lit" className="appear w-full max-w-[420px] rounded-sheet bg-sheet p-8 text-ink shadow-lift">
        <h1 className="text-title">Sentinel-Guard</h1>
        <p className="mb-6 mt-2 text-ink-2">Sign in to check messages and links for phishing.</p>
        <LoginForm />
      </div>
    </main>
  );
}
