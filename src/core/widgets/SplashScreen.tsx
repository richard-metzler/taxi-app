import { BrandMark } from "./BrandMark";

/** Стартовый экран: фирменный знак на жёлтом фоне в духе Яндекс Такси. */
export function SplashScreen({ className = "" }: { className?: string }) {
  return (
    <div className={`flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-[#FFDB4D] ${className}`}>
      <BrandMark className="h-24 w-24 drop-shadow-[0_10px_22px_rgba(20,21,23,0.18)]" />
      <span className="mt-3 text-3xl font-black tracking-tight text-[#21201F]">рядом</span>
    </div>
  );
}
