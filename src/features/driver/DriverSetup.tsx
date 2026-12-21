"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { GlassCard, TaxiArt, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { api } from "@/shared/api";
import { clearStoredRole } from "@/shared/role";
import { useSession } from "@/shared/session";
import { Icon } from "@/core/widgets/icons";

/** Сжатие изображения до data URL, чтобы не переполнить память сервера и конверт RPC. */
const MAX_WIDTH = 800;
/** Ограничение на одну картинку после сжатия (в символах data URL), чтобы две фото влезали в конверт RPC. */
const MAX_DATA_URL_CHARS = 4 * 1024 * 1024;

const compressImage = async (file: File): Promise<string> => {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Файл слишком большой — выберите фото до 8 МБ.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        // Не растягиваем картинки уже MAX_WIDTH: scale > 1 только ухудшает качество и раздувает файл.
        const scale = Math.min(1, MAX_WIDTH / img.width);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
        if (dataUrl.length > MAX_DATA_URL_CHARS) {
          reject(new Error("Не удалось сжать фото — выберите снимок с меньшим разрешением."));
          return;
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Не удалось прочитать изображение."));
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
  });
};

const FIELD =
  "w-full rounded-2xl border border-black/[0.08] bg-[#F7F7F8] px-4 py-3 text-base text-ink outline-none transition placeholder:text-[#9B9B9B] focus:border-[#F2C200] focus:bg-white focus:ring-2 focus:ring-[#FFDB4D]/30 disabled:opacity-60";
const LABEL = "mb-1 block text-sm font-bold text-ink";
const FILE_INPUT =
  "w-full text-sm text-muted file:mr-4 file:rounded-xl file:border-0 file:bg-[#FFDB4D] file:px-4 file:py-2 file:text-sm file:font-bold file:text-[#21201F] hover:file:bg-[#F2C200]";

/** Анкета водителя: светлая форма, жёлтая CTA и 3D-машина. */
export function DriverSetup({ onComplete }: { onComplete: () => void }) {
  const router = useRouter();
  const { user } = useSession();
  const [name, setName] = useState(user?.name || "");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [plate, setPlate] = useState("");
  const [color, setColor] = useState("");
  const [vehicleClass, setVehicleClass] = useState("econom");

  const [selfie, setSelfie] = useState<File | null>(null);
  const [licensePhoto, setLicensePhoto] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Возврат к выбору роли: сессия сохраняется, роль меняется на главном экране.
  const switchRole = () => {
    clearStoredRole();
    router.push("/?switch=true");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selfie || !licensePhoto) {
      setError("Пожалуйста, прикрепите селфи и фото прав");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [selfieBase64, licenseBase64] = await Promise.all([
        compressImage(selfie),
        compressImage(licensePhoto),
      ]);

      // JSON через RPC: сессия уходит в конверте, FormData больше не используется.
      await api.driver.register({
        name: name.trim(),
        vehicle: {
          brand: brand.trim(),
          model: model.trim(),
          color: color.trim(),
          plate: plate.trim(),
          class: vehicleClass,
        },
        selfieBase64,
        licenseBase64,
      });

      onComplete();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ошибка отправки";
      setError(
        message.includes("fetch") || message.includes("network")
          ? "Сервер не отвечает. Проверьте интернет и попробуйте ещё раз."
          : message,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-[#F2F3F5] text-ink">
      <TuberBackdrop />
      <TaxiArt view="front" className="pointer-events-none absolute -bottom-6 left-1/2 z-0 h-52 w-80 -translate-x-1/2 opacity-25" />

      <div className="relative z-10 flex flex-1 flex-col">
        <TuberHeader onBack={switchRole} />

        <div className="flex flex-1 flex-col px-4 pb-6 pt-5">
          <GlassCard className="p-6">
            <h1 className="mb-2 text-2xl font-black text-ink">Данные водителя</h1>
            <p className="mb-6 text-sm text-muted">Заполните информацию. Она уйдёт на модерацию администратору.</p>

            {error && (
              <div className="mb-4 rounded-2xl border border-[#D93025]/20 bg-[#FDECEA] p-3 text-sm text-[#B3261E]" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <label className={LABEL}>Ваше имя</label>
                <input type="text" required placeholder="Например: Сергей" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className={LABEL}>Марка автомобиля</label>
                <input type="text" required placeholder="Например: Kia" className={FIELD} value={brand} onChange={(e) => setBrand(e.target.value)} />
              </div>
              <div>
                <label className={LABEL}>Модель автомобиля</label>
                <input type="text" required placeholder="Например: Rio" className={FIELD} value={model} onChange={(e) => setModel(e.target.value)} />
              </div>
              <div>
                <label className={LABEL}>Госномер</label>
                <input type="text" required placeholder="Например: А123ВС70" className={FIELD} value={plate} onChange={(e) => setPlate(e.target.value)} />
              </div>
              <div>
                <label className={LABEL}>Цвет авто</label>
                <input type="text" required placeholder="Например: Белый" className={FIELD} value={color} onChange={(e) => setColor(e.target.value)} />
              </div>
              <div>
                <label className={LABEL}>Класс автомобиля</label>
                <select className={FIELD} value={vehicleClass} onChange={(e) => setVehicleClass(e.target.value)}>
                  <option value="econom" className="bg-white text-ink">Эконом</option>
                  <option value="comfort" className="bg-white text-ink">Комфорт</option>
                  <option value="business" className="bg-white text-ink">Бизнес</option>
                </select>
              </div>

              <div>
                <label className={LABEL}>Селфи</label>
                <input type="file" accept="image/*" capture="user" required className={FILE_INPUT} onChange={(e) => setSelfie(e.target.files?.[0] || null)} />
              </div>
              <div>
                <label className={LABEL}>Фото водительского удостоверения</label>
                <input type="file" accept="image/*" required className={FILE_INPUT} onChange={(e) => setLicensePhoto(e.target.files?.[0] || null)} />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 flex min-h-14 w-full items-center justify-center rounded-2xl bg-[#FFDB4D] text-base font-extrabold text-[#21201F] shadow-[0_4px_12px_rgba(20,21,23,0.10)] disabled:opacity-50"
              >
                {loading ? "Отправляем…" : "Отправить на модерацию"}
              </button>
            </form>
          </GlassCard>
        </div>
      </div>
    </main>
  );
}