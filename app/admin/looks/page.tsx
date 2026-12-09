"use client";

import { useMemo, useState } from "react";
import {
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { LocalizedInput } from "@/components/form/LocalizedInput";
import { ImageUploader } from "@/components/media/ImageUploader";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { useLanguages } from "@/hooks/api/use-i18n";
import {
  useCreateLook,
  useDeleteLook,
  useLooks,
  useProducts,
  useToggleLookStatus,
  useUpdateLook,
} from "@/hooks/api/use-catalog";
import { getApiErrorMessage } from "@/lib/api/client";
import type {
  EntityStatus,
  LocalizedString,
  LookRecord,
  UpsertLookPayload,
} from "@/lib/api/types";

interface SelectedLookProduct {
  product_id: number;
  pin_left: number;
  pin_top: number;
}

interface LookFormState {
  id?: number;
  name: LocalizedString;
  title: LocalizedString;
  image_url: string;
  image_id: number | null;
  status: EntityStatus;
  sort_order: number;
  products: SelectedLookProduct[];
}

const DEFAULT_FORM: LookFormState = {
  name: { en: "" },
  title: { en: "" },
  image_url: "",
  image_id: null,
  status: "enable",
  sort_order: 0,
  products: [],
};


const LOOK_MAIN_IMAGE_CHATGPT_PROMPT = `Create a high-quality, full-body studio fashion photograph of a stylish model wearing a complete coordinated outfit (a full look).

Look / Outfit Requirements (Very Important):
- Show a complete fashion look on a real human model (male or female).
- The outfit should look premium, cohesive, and editorial.
- Clothing items must be clearly visible and suitable for an ecommerce lookbook.
- Natural fabric texture, realistic fit, and accurate proportions.
- Do not create distorted anatomy or unrealistic fashion styling.

Model & Styling:
- Attractive fashion model with natural, confident presence.
- Relaxed but stylish standing or walking pose.
- Full-body composition (head to toe).
- Complementary footwear and subtle accessories allowed.
- Clean, modern streetwear / contemporary fashion aesthetic.

Studio & Photography:
- Professional fashion photography studio setup.
- Minimalist, sophisticated background.
- Soft cinematic studio lighting with realistic shadows.
- Sharp focus, high resolution, premium campaign quality.

Creative Freedom:
- You may choose model gender, hairstyle, pose, footwear, and minor props.
- Keep the overall mood premium and commercial.

Final Output:
An ultra-realistic fashion lookbook photograph suitable for an ecommerce Look / Outfit page, brand website, and social media marketing.`;

export default function AdminLooksPage() {
  const { localize, formatPrice } = usePreferences();
  const { data: languages = [] } = useLanguages(false);

  const { data: looks = [], isLoading } = useLooks(true);
  const { data: productsData } = useProducts({ limit: 100 }, true);
  const allProducts = productsData?.products ?? [];

  const createMutation = useCreateLook();
  const updateMutation = useUpdateLook();
  const toggleMutation = useToggleLookStatus();
  const deleteMutation = useDeleteLook();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<LookFormState>(DEFAULT_FORM);
  const [productToAdd, setProductToAdd] = useState<string>("");
  const [activePinIndex, setActivePinIndex] = useState<number | null>(null);

  const productById = useMemo(() => {
    const map = new Map<number, (typeof allProducts)[number]>();
    for (const p of allProducts) map.set(p.id, p);
    return map;
  }, [allProducts]);

  const availableProducts = useMemo(() => {
    const selectedIds = new Set(form.products.map((p) => p.product_id));
    return allProducts.filter((p) => !selectedIds.has(p.id));
  }, [allProducts, form.products]);

  const openCreate = () => {
    setForm(DEFAULT_FORM);
    setProductToAdd("");
    setActivePinIndex(null);
    setShowForm(true);
  };

  const openEdit = (look: LookRecord) => {
    setForm({
      id: look.id,
      name: look.name ?? { en: "" },
      title: look.title ?? { en: "" },
      image_url: look.image_url,
      image_id: look.image_id,
      status: look.status,
      sort_order: look.sort_order ?? 0,
      products: (look.products ?? []).map((p) => ({
        product_id: p.id,
        pin_left: p.pin_left ?? 50,
        pin_top: p.pin_top ?? 50,
      })),
    });
    setProductToAdd("");
    setActivePinIndex(null);
    setShowForm(true);
  };

  const addProductToLook = () => {
    const idNum = Number(productToAdd);
    if (!idNum) return;
    if (form.products.some((p) => p.product_id === idNum)) return;

    const index = form.products.length;
    const defaultTop = Math.min(85, 25 + index * 22);

    setForm((prev) => ({
      ...prev,
      products: [
        ...prev.products,
        { product_id: idNum, pin_left: 50, pin_top: defaultTop },
      ],
    }));
    setProductToAdd("");
    setActivePinIndex(index);
  };

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activePinIndex === null || !form.products[activePinIndex]) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const left = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const top = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setForm((prev) => {
      const next = [...prev.products];
      next[activePinIndex] = {
        ...next[activePinIndex],
        pin_left: Math.max(5, Math.min(95, left)),
        pin_top: Math.max(5, Math.min(95, top)),
      };
      return { ...prev, products: next };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!(form.name.en ?? "").trim()) {
      toast.error("Look name (English) is required.");
      return;
    }
    if (!form.image_url.trim()) {
      toast.error("Please upload a main Look image.");
      return;
    }

    const payload: UpsertLookPayload = {
      name: form.name,
      title: form.title,
      image_url: form.image_url.trim(),
      image_id: form.image_id,
      status: form.status,
      sort_order: Number(form.sort_order) || 0,
      products: form.products.map((item, idx) => ({
        product_id: item.product_id,
        pin_left: item.pin_left,
        pin_top: item.pin_top,
        sort_order: idx,
      })),
    };

    if (form.id) {
      updateMutation.mutate(
        { id: form.id, payload },
        {
          onSuccess: (res) => {
            toast.success(res.message || "Look updated.");
            setShowForm(false);
          },
          onError: (err) => toast.error(getApiErrorMessage(err)),
        },
      );
    } else {
      createMutation.mutate(payload, {
        onSuccess: (res) => {
          toast.success(res.message || "Look created.");
          setShowForm(false);
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
      });
    }
  };

  const handleToggle = (look: LookRecord) => {
    const next: EntityStatus = look.status === "enable" ? "disable" : "enable";
    toggleMutation.mutate(
      { id: look.id, status: next },
      {
        onSuccess: () => toast.success(`Look ${next}d.`),
        onError: (err) => toast.error(getApiErrorMessage(err)),
      },
    );
  };

  const handleDelete = (look: LookRecord) => {
    if (!window.confirm(`Delete look "${localize(look.name)}"?`)) return;
    deleteMutation.mutate(look.id, {
      onSuccess: () => toast.success("Look deleted."),
      onError: (err) => toast.error(getApiErrorMessage(err)),
    });
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE3E8] bg-white p-6 shadow-xs">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#56616A] uppercase">
            Product Management
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#18222D]">
            Looks
          </h1>
          <p className="mt-1 text-sm text-[#56616A]">
            Curate full-outfit visual collections with interactive numbered pins linked to live
            products.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[#18222D] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#233142]"
        >
          <Plus className="h-4 w-4" />
          Add Look
        </button>
      </div>

      {/* Create / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-[#DCE3E8] bg-white p-6 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-[#EDF1F4] pb-4">
            <h2 className="text-lg font-semibold text-[#18222D]">
              {form.id ? "Edit Look" : "Create New Look"}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-[#56616A] hover:bg-[#F1F5F8] hover:text-[#18222D]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <LocalizedInput
              label="Look Name *"
              languages={languages}
              value={form.name}
              onChange={(val) => setForm((prev) => ({ ...prev, name: val }))}
              placeholder="e.g. Autumn Knit & Corduroy Look"
            />
            <LocalizedInput
              label="Look Title / Tagline"
              languages={languages}
              value={form.title}
              onChange={(val) => setForm((prev) => ({ ...prev, title: val }))}
              placeholder="e.g. Look 01 · Layered Neutrals"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, status: e.target.value as EntityStatus }))
                }
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D]"
              >
                <option value="enable">Enabled (Public)</option>
                <option value="disable">Disabled (Hidden)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Sort Order
              </label>
              <input
                type="number"
                value={form.sort_order}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) || 0 }))
                }
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D]"
              />
            </div>
          </div>

          {/* Image + Interactive Pin Editor */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <label className="block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Main Look Image *
              </label>
              <p className="text-[11px] text-[#56616A]">
                Main Look Image should be a full outfit photo of a model wearing the complete look.
              </p>

              <div className="rounded-xl border border-[#E6ECF0] bg-[#F8FAFB] p-3.5 space-y-3">
                <p className="text-[11px] font-semibold text-[#18222D] uppercase tracking-wider">
                  How to create this image (ChatGPT)
                </p>
                <ol className="list-decimal list-inside text-xs text-[#56616A] space-y-1">
                  <li>Go to ChatGPT and sign in / create an account</li>
                  <li>Start a new chat</li>
                  <li>Optionally upload reference product images for the look</li>
                  <li>Paste the prompt below and press Enter</li>
                  <li>Download the generated image and upload it here as Main Look Image</li>
                </ol>

                <div className="relative">
                  <textarea
                    readOnly
                    rows={9}
                    className="w-full rounded-lg border border-[#DCE3E8] bg-white px-3 py-2 text-[11px] text-[#18222D] font-mono leading-relaxed"
                    value={LOOK_MAIN_IMAGE_CHATGPT_PROMPT}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(LOOK_MAIN_IMAGE_CHATGPT_PROMPT);
                      toast.success("Prompt copied. Paste it in ChatGPT to generate the Main Look Image.");
                    }}
                    className="absolute top-2 right-2 rounded-md bg-[#18222D] px-2.5 py-1 text-[10px] font-medium text-white hover:bg-black"
                  >
                    Copy Prompt
                  </button>
                </div>
              </div>

              <ImageUploader
                modelName="look"
                folder="vestra/looks"
                defaultPreviewUrl={form.image_url || null}
                aspect="3/4"
                size="md"
                onUploadSuccess={(media) =>
                  setForm((prev) => ({
                    ...prev,
                    image_url: media.secure_url || media.public_url,
                    image_id: media.id,
                  }))
                }
                onRemove={() =>
                  setForm((prev) => ({ ...prev, image_url: "", image_id: null }))
                }
              />

              {form.image_url && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[#56616A]">
                    Interactive Pin Preview — select a product on the right, then click the image
                    to place its numbered pin:
                  </p>
                  <div
                    onClick={handleImageClick}
                    className="relative aspect-[3/4] w-full max-w-[280px] cursor-crosshair overflow-hidden rounded-2xl border border-[#DCE3E8] bg-[#E8EEF2]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={form.image_url}
                      alt="Look pin placement"
                      className="h-full w-full object-cover"
                    />
                    {form.products.map((item, idx) => {
                      const prod = productById.get(item.product_id);
                      const isSelected = activePinIndex === idx;
                      return (
                        <button
                          key={item.product_id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePinIndex(idx);
                          }}
                          style={{ left: `${item.pin_left}%`, top: `${item.pin_top}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2"
                        >
                          <span
                            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold shadow-md ring-4 transition ${
                              isSelected
                                ? "bg-[#18222D] text-white ring-white/70"
                                : "bg-white text-[#18222D] ring-white/40"
                            }`}
                          >
                            {idx + 1}
                          </span>
                          {isSelected && prod && (
                            <span className="absolute top-1/2 left-9 -translate-y-1/2 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#18222D] shadow-md">
                              {localize(prod.name)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Associated Products Picker */}
            <div className="space-y-4 lg:col-span-7">
              <div>
                <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                  Associated Products ({form.products.length})
                </label>
                <div className="flex gap-2">
                  <select
                    value={productToAdd}
                    onChange={(e) => setProductToAdd(e.target.value)}
                    className="flex-1 rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D]"
                  >
                    <option value="">— Select a product to link —</option>
                    {availableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {localize(p.name)} ({formatPrice(p.discount_price ?? p.price, "USD")})
                        {p.status === "disable" ? " [Disabled]" : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addProductToLook}
                    disabled={!productToAdd}
                    className="rounded-xl bg-[#18222D] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>

              {form.products.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CFD8DF] bg-[#F8FAFB] p-6 text-center text-xs text-[#6B7782]">
                  No products linked yet. Add products above to attach numbered pins to this Look.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {form.products.map((item, idx) => {
                    const prod = productById.get(item.product_id);
                    const isSelected = activePinIndex === idx;
                    return (
                      <div
                        key={item.product_id}
                        onClick={() => setActivePinIndex(idx)}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition ${
                          isSelected
                            ? "border-[#18222D] bg-[#F4F7F9]"
                            : "border-[#E6ECF0] bg-white hover:border-[#C5D0D9]"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#18222D] text-xs font-semibold text-white">
                            {idx + 1}
                          </span>
                          {prod?.thumbnail_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={prod.thumbnail_url}
                              alt={localize(prod.name)}
                              className="h-10 w-8 rounded-md object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-8 items-center justify-center rounded-md bg-[#EEF2F5] text-[#8A96A0]">
                              <ImageIcon className="h-3.5 w-3.5" />
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-medium text-[#18222D]">
                              {prod ? localize(prod.name) : `Product #${item.product_id}`}
                            </p>
                            <p className="text-xs text-[#6B7782]">
                              {prod
                                ? `${formatPrice(prod.discount_price ?? prod.price, "USD")} · ${prod.product_type}`
                                : ""}
                              {prod?.status === "disable" && (
                                <span className="ml-1.5 text-amber-700">
                                  (Disabled — hidden on storefront)
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-[11px] text-[#56616A]">
                            <MapPin className="h-3 w-3" /> X%
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={item.pin_left}
                              onChange={(e) => {
                                const next = [...form.products];
                                next[idx] = {
                                  ...next[idx],
                                  pin_left: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                };
                                setForm((prev) => ({ ...prev, products: next }));
                              }}
                              className="w-14 rounded-md border border-[#DCE3E8] bg-white px-2 py-1 text-xs text-[#18222D]"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[11px] text-[#56616A]">
                            Y%
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={item.pin_top}
                              onChange={(e) => {
                                const next = [...form.products];
                                next[idx] = {
                                  ...next[idx],
                                  pin_top: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                };
                                setForm((prev) => ({ ...prev, products: next }));
                              }}
                              className="w-14 rounded-md border border-[#DCE3E8] bg-white px-2 py-1 text-xs text-[#18222D]"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setForm((prev) => ({
                                ...prev,
                                products: prev.products.filter((_, i) => i !== idx),
                              }));
                              if (activePinIndex === idx) setActivePinIndex(null);
                            }}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-[#EDF1F4] pt-4">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-[#DCE3E8] px-4 py-2 text-sm font-medium text-[#56616A] hover:bg-[#F5F7F8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#18222D] px-5 py-2 text-sm font-medium text-white hover:bg-[#233142] disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {form.id ? "Update Look" : "Create Look"}
            </button>
          </div>
        </form>
      )}

      {/* Looks List */}
      <div className="overflow-hidden rounded-2xl border border-[#DCE3E8] bg-white shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-[#56616A]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading looks...
          </div>
        ) : looks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Layers className="h-10 w-10 text-[#A8B4BD]" />
            <p className="mt-3 text-sm font-medium text-[#18222D]">No Looks created yet</p>
            <p className="mt-1 text-xs text-[#56616A]">
              Create a Look with a main outfit image and link multiple products with interactive
              pins.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EDF1F4] bg-[#F8FAFB] text-[11px] font-semibold tracking-wider text-[#56616A] uppercase">
                <tr>
                  <th className="px-5 py-3.5">Look</th>
                  <th className="px-4 py-3.5">Associated Products</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F4]">
                {looks.map((look) => (
                  <tr key={look.id} className="hover:bg-[#FAFCFD]">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-[#E6ECF0] bg-[#F1F5F8]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={look.image_url}
                            alt={localize(look.name)}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="font-medium text-[#18222D]">{localize(look.name)}</p>
                          <p className="text-xs text-[#6B7782]">{localize(look.title)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {look.products.length === 0 ? (
                          <span className="text-xs text-[#8A96A0]">No products linked</span>
                        ) : (
                          look.products.map((p, idx) => (
                            <span
                              key={p.id}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs ${
                                p.status === "enable"
                                  ? "bg-[#EEF2F5] text-[#18222D]"
                                  : "bg-amber-50 text-amber-800"
                              }`}
                            >
                              <span className="font-semibold">{idx + 1}.</span>
                              {localize(p.name)}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggle(look)}
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium transition ${
                          look.status === "enable"
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {look.status === "enable" ? "Enabled" : "Disabled"}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(look)}
                          title="Edit look"
                          className="rounded-lg p-1.5 text-[#56616A] hover:bg-[#F1F5F8] hover:text-[#18222D]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(look)}
                          title="Delete look"
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
