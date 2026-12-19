import type { ReactNode } from "react";

/**
 * Единый набор линейных иконок «Рядом»: рисуем сами, чтобы не использовать
 * фирменную графику и эмодзи в интерфейсе. Толщина штриха и скругления
 * подобраны под спокойную светлую тему приложения.
 */
export type IconName =
  | "arrow-left"
  | "chevron-right"
  | "chevron-down"
  | "user"
  | "users"
  | "clock"
  | "map"
  | "taxi"
  | "car"
  | "target"
  | "pin"
  | "flag"
  | "phone"
  | "edit"
  | "shield"
  | "compass"
  | "swap"
  | "logout"
  | "check"
  | "close"
  | "plus"
  | "wallet"
  | "receipt"
  | "star"
  | "chat"
  | "calendar"
  | "comment"
  | "baby"
  | "paw"
  | "ski"
  | "accessibility"
  | "info"
  | "sliders"
  | "bag";

const PATHS: Record<IconName, ReactNode> = {
  "arrow-left": <path d="M15 5l-7 7 7 7" />,
  "chevron-right": <path d="M9.5 5.5L16 12l-6.5 6.5" />,
  "chevron-down": <path d="M5.5 9l6.5 6.5L18.5 9" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.6-3.6 3.4-6 7-6s6.4 2.4 7 6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19c.5-3 2.7-5 5.5-5s5 2 5.5 5M16 5.7a3 3 0 0 1 0 5.6M17 14c2 .5 3.2 2.2 3.5 4.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  map: (
    <>
      <path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z" />
      <path d="M9 4.5v13M15 6.5v13" />
    </>
  ),
  taxi: (
    <>
      <path d="M5 16.5v-4l1.7-4A2 2 0 0 1 8.5 7h7a2 2 0 0 1 1.8 1.5l1.7 4v4" />
      <path d="M4 12.5h16M6 16.5h12v2.5H6zM7 16.5a1.3 1.3 0 1 0 0 .1M17 16.5a1.3 1.3 0 1 0 0 .1M9.5 7V4.5h5V7" />
    </>
  ),
  car: (
    <>
      <path d="M4.5 16v-3.2l1.6-4A2.2 2.2 0 0 1 8.2 7.5h7.6a2.2 2.2 0 0 1 2.1 1.3l1.6 4V16" />
      <path d="M3.5 12.5h17M7 16a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM17 16a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s6.5-5.7 6.5-11a6.5 6.5 0 1 0-13 0c0 5.3 6.5 11 6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4M6 5h10.5l-2 3.5 2 3.5H6" />
    </>
  ),
  phone: (
    <path d="M7.2 4.5h2.2l1.3 3.4-1.7 1.5a12.5 12.5 0 0 0 5.6 5.6l1.5-1.7 3.4 1.3v2.2a2 2 0 0 1-2.2 2C10.8 18.2 5.8 13.2 5.2 6.7a2 2 0 0 1 2-2.2Z" />
  ),
  edit: (
    <>
      <path d="M4 20l4.2-1 10.4-10.4-3.2-3.2L5 15.8 4 20Z" />
      <path d="M13.8 6.8l3.2 3.2" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5l7 2.7v5.3c0 4.2-2.8 7.3-7 9-4.2-1.7-7-4.8-7-9V6.2l7-2.7Z" />
      <path d="M9 12l2.2 2.2L15.3 10" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.2 8.8l-1.9 4.5-4.5 1.9 1.9-4.5 4.5-1.9Z" />
    </>
  ),
  swap: (
    <>
      <path d="M5 8.5h13M15 5.5l3 3-3 3M19 15.5H6M9 12.5l-3 3 3 3" />
    </>
  ),
  logout: (
    <>
      <path d="M10 5H6a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 6 19h4M14 8l4 4-4 4M18 12H9" />
    </>
  ),
  check: <path d="M5 12.5l4.3 4.3L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  wallet: (
    <>
      <path d="M4.5 7.5A2 2 0 0 1 6.5 5.5h10a2 2 0 0 1 2 2v1H6.5a2 2 0 0 0 0 4h13v5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-10Z" />
      <path d="M16 12.5h1" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5v-17Z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  star: <path d="M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8L12 3.8Z" />,
  chat: (
    <>
      <path d="M4.5 5.5h15v11h-8L7 20v-3.5H4.5v-11Z" />
      <path d="M8.5 10h7M8.5 13h4.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
      <path d="M8 3.5v4M16 3.5v4M4 10h16" />
    </>
  ),
  comment: (
    <>
      <path d="M5 5.5h14A1.5 1.5 0 0 1 20.5 7v8a1.5 1.5 0 0 1-1.5 1.5h-8L6 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  baby: (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M6 20c.4-3.5 2.8-6 6-6s5.6 2.5 6 6M9 5.5c1.5-1.5 4-1.8 6-.5" />
    </>
  ),
  paw: (
    <>
      <ellipse cx="7" cy="10" rx="1.7" ry="2.2" />
      <ellipse cx="11" cy="6.5" rx="1.7" ry="2.2" />
      <ellipse cx="15.5" cy="7.5" rx="1.7" ry="2.2" />
      <ellipse cx="18" cy="11.5" rx="1.6" ry="2.1" />
      <path d="M7.5 16.5c0-2.3 2-4 4.5-4s4.5 1.7 4.5 4c0 1.7-1.3 2.7-2.8 2.7-.8 0-1.1-.4-1.7-.4s-.9.4-1.7.4c-1.5 0-2.8-1-2.8-2.7Z" />
    </>
  ),
  ski: (
    <>
      <path d="M5 5l12 12a2.2 2.2 0 0 0 3-3L8 2" />
      <path d="M4 19h16M7 10l3-3" />
    </>
  ),
  accessibility: (
    <>
      <circle cx="12" cy="5.5" r="1.8" />
      <path d="M6 9h12M12 9v5M12 14l-3.5 6M12 14l3.5 6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.2" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  bag: (
    <>
      <rect x="5" y="8" width="14" height="11.5" rx="2.5" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </>
  ),
};

export function Icon({
  name,
  className = "h-5 w-5",
  strokeWidth = 1.8,
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
