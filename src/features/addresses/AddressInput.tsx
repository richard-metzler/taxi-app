"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type AddressSuggestion } from "@/shared/api";
import type { LatLng } from "@/core/geo";
import { Spinner } from "@/core/widgets/ui";
import { Icon } from "@/core/widgets/icons";

type Props = {
  label: string;
  value: string;
  placeholder: string;
  near?: LatLng | null;
  onTextChange: (text: string) => void;
  onSelect: (s: AddressSuggestion) => void;
  icon: ReactNode;
  autoFocus?: boolean;
};

/** Поле адреса с поиском и выбором из подсказок (геокодинг выполняется на сервере). */
export function AddressInput({ label, value, placeholder, near, onTextChange, onSelect, icon, autoFocus = false }: Props) {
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
    }, 350);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [value, open, near]);

  const showSuggestions = open && (loading || items.length > 0 || Boolean(error));

  return (
    <div className="relative">
      {label ? <label className="mb-1 block px-1 text-xs font-semibold text-muted">{label}</label> : null}
      <div className="flex min-h-[52px] items-center gap-3 rounded-[18px] border border-transparent bg-[#F2F3F5] px-3.5 transition focus-within:border-[#21201F]/15 focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(255,219,77,0.35)]">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center text-[#21201F]" aria-hidden="true">
          {icon}
        </span>
        <input
          className="min-w-0 flex-1 bg-transparent py-3 text-[16px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-[#9B9B9B]"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => {
            onTextChange(e.target.value);
            setOpen(true);
            lastQueryRef.current = "";
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {loading ? <Spinner className="h-4 w-4 shrink-0 text-[#21201F]" /> : null}
        {!loading && value ? (
          <button
            type="button"
            aria-label="Очистить адрес"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onTextChange("");
              setItems([]);
              lastQueryRef.current = "";
              setOpen(true);
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-muted shadow-[0_1px_4px_rgba(20,21,23,0.10)] transition active:scale-95"
          >
            <Icon name="close" className="h-4 w-4" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      {showSuggestions ? (
        <ul className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-60 overflow-y-auto rounded-[20px] border border-black/[0.06] bg-white p-1.5 shadow-[0_12px_34px_rgba(20,21,23,0.16)]">
          {error ? <li className="px-3 py-2 text-sm text-danger">{error}</li> : null}
          {!loading && items.length === 0 && !error ? (
            <li className="px-3 py-2 text-sm text-muted">Ничего не нашли. Уточните адрес.</li>
          ) : null}
          {items.slice(0, 6).map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-left text-ink transition hover:bg-[#F2F3F5] active:bg-[#E8EAED]"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelect(s);
                  lastQueryRef.current = s.address;
                  setItems([]);
                  setOpen(false);
                }}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F3F5] text-[#21201F]">
                  <Icon name="pin" className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{s.title}</span>
                  {s.subtitle ? <span className="block truncate text-xs text-muted">{s.subtitle}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
