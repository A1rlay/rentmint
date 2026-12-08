"use client";

import { createContext, useContext, useState, useCallback } from "react";

type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
};

type ConfirmContextValue = {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

const ConfirmContext = createContext<ConfirmContextValue>({
  confirm: () => Promise.resolve(false),
});

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<{
    options: ConfirmOptions;
    resolve: (v: boolean) => void;
  } | null>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => setPending({ options, resolve }));
  }, []);

  function handle(v: boolean) {
    pending?.resolve(v);
    setPending(null);
  }

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {pending && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => handle(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={pending.options.title ? "confirm-title" : undefined}
            aria-describedby="confirm-message"
            className="bg-card border border-card-border rounded-2xl p-6 max-w-sm w-full shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {pending.options.title && (
              <h3 id="confirm-title" className="text-base font-semibold text-foreground">
                {pending.options.title}
              </h3>
            )}
            <p id="confirm-message" className="text-sm text-muted-foreground">
              {pending.options.message}
            </p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => handle(false)}
                className="px-4 py-2 text-sm rounded-lg border border-card-border text-foreground hover:bg-muted transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handle(true)}
                className={`px-4 py-2 text-sm rounded-lg font-semibold text-white transition-opacity hover:opacity-90 ${
                  pending.options.destructive ? "bg-destructive" : "bg-primary"
                }`}
              >
                {pending.options.confirmLabel ?? "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
