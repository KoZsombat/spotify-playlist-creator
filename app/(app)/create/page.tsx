import { CreateWizard } from "@/components/create/create-wizard";

export const metadata = { title: "Create a playlist — Crate" };

export default function CreatePage() {
  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="max-w-2xl">
        <p className="eyebrow">Creator</p>
        <h1 className="mt-3 text-display-sm font-semibold tracking-[-0.01em] text-balance sm:text-display">
          Build a playlist from a sentence
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted">
          Four steps: name the playlist, describe the music, add optional picks, then
          review the generated tracks. Nothing is written to Spotify until you publish.
        </p>
      </header>
      <CreateWizard />
    </div>
  );
}
