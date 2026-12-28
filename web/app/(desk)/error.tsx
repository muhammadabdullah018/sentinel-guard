"use client";

export default function ScreenError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-[62ch] p-6 lg:p-8" role="alert">
      <h1 className="text-title">This screen stopped working</h1>
      <p className="mb-6 mt-2">Nothing was scored, so there is no verdict. Try again. If it keeps happening, restart the demo.</p>
      <button className="button button-primary" onClick={reset}>Try again</button>
    </div>
  );
}
