"use client";

import { createContext, useContext, useState, useCallback } from "react";

export type ToastType = "success" | "error" | "info";

type Toast = { id: number; message: string; type: ToastType };

type ToastContextValue = { toast: (message: string, type?: ToastType) => void };

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let _counter = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((message: string, type: ToastType = "success") => {
    const id = ++_counter;
    setToasts((prev) => [...prev, { id, message, type }]);
    // An error says what happened and how to recover — more words than a
    // "saved", and the one message that must not vanish half-read.
    const lifetime = type === "error" ? 9000 : 4500;
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), lifetime);
  }, []);

  const remove = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const bgMap: Record<ToastType, string> = {
    success: "bg-green-600",
    error: "bg-red-600",
    info: "bg-foreground",
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 sm:bottom-4 right-4 z-50 flex flex-col gap-2 items-end pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.type === "error" ? "alert" : "status"}
              className={`${bgMap[t.type]} text-white rounded-xl px-4 py-3 text-sm font-medium shadow-xl max-w-xs flex items-center gap-3 pointer-events-auto toast-enter`}
            >
              <span className="flex-1">{t.message}</span>
              <button
                type="button"
                onClick={() => remove(t.id)}
                aria-label="Cerrar mensaje"
                className="text-white/70 hover:text-white text-lg leading-none flex-shrink-0"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
