"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

interface QuizLockContextValue {
  isQuizExamLocked: boolean;
  setQuizExamLocked: (locked: boolean) => void;
}

const QuizLockContext = createContext<QuizLockContextValue>({
  isQuizExamLocked: false,
  setQuizExamLocked: () => {},
});

export function QuizLockProvider({ children }: { children: ReactNode }) {
  const [isQuizExamLocked, setQuizExamLocked] = useState(false);

  return (
    <QuizLockContext.Provider value={{ isQuizExamLocked, setQuizExamLocked }}>
      {children}
    </QuizLockContext.Provider>
  );
}

export function useQuizLock() {
  return useContext(QuizLockContext);
}
