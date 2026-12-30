"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  return (
    <main className="lesson-shell">
      <section className="lesson-message lesson-error-card" role="alert" aria-live="assertive">
        <p className="section-kicker"><span>CLASSROOM INTERRUPTED</span> / TRY AGAIN</p>
        <h1>Something in the classroom went wrong.</h1>
        <p>Your saved topic and teacher should still be available. Retry the page or head back to the landing page.</p>
        <div className="global-error-actions">
          <button className="continue-button" type="button" onClick={reset}>
            <RotateCcw size={16} /> RETRY
          </button>
          <button className="retry-button" type="button" onClick={() => router.push("/")}>
            BACK TO CLASS
          </button>
        </div>
      </section>
    </main>
  );
}
