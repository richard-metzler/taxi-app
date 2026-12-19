"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError, type AddressSuggestion } from "@/shared/api";
import type { LatLng } from "@/core/geo";
import { Spinner } from "@/core/widgets/ui";

type Props = {
  label: string;
  value: string;
  placeholder: string;
  near?: LatLng | null;
  onTextChange: (text: string) => void;
  onSelect: (s: AddressSuggestion) => void;
  icon: string;
};

/** Поле адреса с поиском и выбором из подсказок (геокодинг выполняется на сервере). */
export function AddressInput({ label, value, placeholder, near, onTextChange, onSelect, icon }: Props) {
  const [items, setItems] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastQueryRef = useRef("");
  /** Номер актуального запроса: результат устаревшего запроса не должен перезаписывать свежий. */
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const q = value.trim();
    if (q.length < 3 || q === lastQueryRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    const requestId = ++requestIdRef.current;
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const { items } = await api.geocode.search(q, near);
        if (requestId !== requestIdRef.current) return; // устаревший ответ — игнорируем
        lastQueryRef.current = q;
        setItems(items);
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setError(err instanceof ApiError ? err.message : "Ошибка поиска адреса");
      } finally {
        if (requestId === requestIdRef.current) setLoading(false);
      }
    }, 450);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [value, open, near]);

  return (
    <div className="relative">
      <label className="mb-1 block px-1 text-xs font-semibold text-muted">{label}</label>
      <div className="flex items-center gap-2 rounded-2xl border border-black/[0.08] bg-[#F7F7F8] px-3 focus-within:border-[#F2C200] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#FFDB4D]/30">
        <span className="text-lg text-[#21201F]">{icon}</span>
        <input
          className="min-w-0 flex-1 bg-transparent py-3 text-base text-ink outline-none placeholder:text-[#9B9B9B]"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onTextChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {loading ? <Spinner className="h-4 w-4 text-[#21201F]" /> : null}
      </div>
      {open && (items.length > 0 || error) && (
        <ul className="relative z-50 mt-1.5 max-h-52 overflow-y-auto rounded-[20px] border border-black/[0.06] bg-white p-1.5 shadow-[0_8px_24px_rgba(20,21,23,0.14)]">
          {error ? <li className="px-3 py-2 text-sm text-danger">{error}</li> : null}
          {items.slice(0, 5).map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="w-full rounded-xl px-3 py-1.5 text-left text-ink hover:bg-[#F2F3F5] active:bg-[#E8EAED]"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelect(s);
                  lastQueryRef.current = s.address;
                  setItems([]);
                  setOpen(false);
                }}
              >
                <div className="text-sm font-semibold">{s.title}</div>
                {s.subtitle ? <div className="text-xs text-muted">{s.subtitle}</div> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
