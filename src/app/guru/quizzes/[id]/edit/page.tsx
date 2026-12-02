"use client";

import { use, Suspense } from "react";
import { GuruQuizBuilder } from "@/components/quiz/GuruQuizBuilder";

export default function EditQuizPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-400">
          Memuat editor kuis...
        </div>
      }
    >
      <GuruQuizBuilder editQuizId={id} />
    </Suspense>
  );
}
