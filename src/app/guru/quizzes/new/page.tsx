"use client";

import { Suspense } from "react";
import { GuruQuizBuilder } from "@/components/quiz/GuruQuizBuilder";

export default function QuizBuilderPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-400">
          Memuat pembuat kuis...
        </div>
      }
    >
      <GuruQuizBuilder />
    </Suspense>
  );
}
