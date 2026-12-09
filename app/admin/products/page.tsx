"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Heart,
  Loader2,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ProductImageCompliancePanel } from "@/components/admin/ProductImageCompliancePanel";
// import { VirtualTryOnPanel } from "@/components/admin/VirtualTryOnPanel"; // temporarily disabled
import { LocalizedInput } from "@/components/form/LocalizedInput";
import { ImageUploader } from "@/components/media/ImageUploader";
import { MultiImageUploader, type GalleryImage } from "@/components/media/MultiImageUploader";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { useLanguages } from "@/hooks/api/use-i18n";
import { useInspectProductImage } from "@/hooks/api/use-image-compliance";
import {
  useCategories,
  useCreateProduct,
  useDeleteProduct,
  useProducts,
  useToggleProductStatus,
  useUpdateProduct,
} from "@/hooks/api/use-catalog";
import { getApiErrorMessage } from "@/lib/api/client";
import type {
  EntityStatus,
  HoodieValidationResult,
  ImageInspectionRecord,
  LocalizedString,
  ProductImageItem,
  ProductRecord,
  ProductVariant,
  UpsertProductPayload,
} from "@/lib/api/types";

const PRODUCT_TYPES = [
  "Hoodie",
  "T-Shirt",
  "Shoes",
  "Outerwear",
  "Knitwear",
  "Bottoms",
  "Accessories",
] as const;

const SUBCATEGORIES_BY_TYPE: Record<string, string[]> = {
  Hoodie: ["Oversized Hoodie", "Zip-Up Hoodie", "Pullover Hoodie"],
  "T-Shirt": ["Oversized T-Shirt", "Regular T-Shirt"],
  Shoes: ["Sneakers", "Running Shoes", "Casual Shoes"],
};

const REQUIRED_SUBCATEGORY_TYPES = new Set(["Shoes", "Hoodie", "T-Shirt"]);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function emptyVariants(type: string): ProductVariant[] {
  if (type === "Shoes") {
    return ["40", "41", "42", "43", "44"].map((size) => ({
      id: `v-${size.toLowerCase()}`,
      size,
      stock: 10,
      available: true,
    }));
  }
  return ["S", "M", "L", "XL"].map((size) => ({
    id: `v-${size.toLowerCase()}`,
    size,
    stock: 15,
    available: true,
  }));
}

interface AccordionItem {
  title: string;
  body: string;
}

interface AttributeRow {
  key: string;
  value: string;
}

interface ProductFormState {
  id?: number;
  slug: string;
  slugEdited: boolean;
  name: LocalizedString;
  title: LocalizedString;
  description: LocalizedString;
  category_id: string;
  product_type: string;
  subcategory: string;
  price: string;
  discount_price: string;
  stock_quantity: string;
  status: EntityStatus;
  thumbnail_url: string;
  thumbnail_id: number | null;
  source_image_url: string;
  source_media_id: number | null;
  gallery: GalleryImage[];
  badge: string;
  fit_note: string;
  accordion: AccordionItem[];
  variants: ProductVariant[];
  attributes: AttributeRow[];
  hoodie_validation: HoodieValidationResult | null;
}

const DEFAULT_FORM: ProductFormState = {
  slug: "",
  slugEdited: false,
  name: { en: "" },
  title: { en: "" },
  description: { en: "" },
  category_id: "",
  product_type: "Hoodie",
  subcategory: "Oversized Hoodie",
  price: "",
  discount_price: "",
  stock_quantity: "25",
  status: "enable",
  thumbnail_url: "",
  thumbnail_id: null,
  source_image_url: "",
  source_media_id: null,
  gallery: [],
  badge: "New Season",
  fit_note: "Relaxed architectural fit. True to size.",
  accordion: [
    { title: "Fabric & Construction", body: "Heavyweight brushed cotton fleece, 460 GSM." },
    { title: "Care & Delivery", body: "Cold gentle wash. Express worldwide shipping." },
  ],
  variants: emptyVariants("Hoodie"),
  attributes: [
    { key: "Material", value: "100% Organic Cotton" },
    { key: "Fit", value: "Relaxed" },
  ],
  hoodie_validation: null,
};


const THUMBNAIL_CHATGPT_PROMPT = `Create a high-quality, full-body studio fashion photograph of a young man standing in a relaxed, natural, and confident pose, wearing the exact clothing item provided in the reference image.

Product Accuracy (Very Important):
Use the provided hoodie as the primary clothing item.
Preserve its original color, fabric texture, design, graphic artwork, typography, print placement, stitching, fit, and overall appearance.
Do not modify, replace, or redesign any part of the original product.
Ensure the hoodie is clearly visible and presented as the main focus of the photograph.

Model & Styling:
A young male fashion model with a natural, attractive appearance.
Relaxed standing pose with realistic body proportions.
Style the outfit with complementary trousers, sneakers, and subtle fashion accessories.
You may creatively add additional props and accessories that complement the provided product.

Studio & Photography:
Professional fashion photography studio setup.
Minimalist background with a sophisticated aesthetic.
Soft, cinematic studio lighting with realistic shadows.
Full-body composition with the model visible from head to toe.
Natural fabric folds, realistic skin texture, and premium editorial photography quality.

Creative Freedom:
You have creative freedom to choose the model's hairstyle, pose, background, footwear, accessories, and additional props. You can use suitable extra props to make the overall composition more stylish and visually appealing.

Final Output:
An ultra-realistic, premium streetwear fashion campaign photograph suitable for an ecommerce product page, fashion brand website, and social media marketing.

Important: The provided clothing item must remain visually identical to the reference image. Prioritize product accuracy over creative modifications.`;

export default function AdminProductsPage() {
  const { localize, formatPrice } = usePreferences();
  const { data: languages = [] } = useLanguages(false);

  // Enabled categories ONLY for product creation/editing (disabled categories cannot be assigned)
  const { data: enabledCategories = [] } = useCategories(false);
  // All categories for filter display
  const { data: allCategories = [] } = useCategories(true);

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState<string>("");
  const [page, setPage] = useState(1);

  const { data: productsData, isLoading } = useProducts(
    {
      search: search.trim() || undefined,
      type: filterType || undefined,
      category_id: filterCategoryId ? Number(filterCategoryId) : undefined,
      page,
      limit: 12,
    },
    true,
  );

  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct();
  const toggleMutation = useToggleProductStatus();
  const deleteMutation = useDeleteProduct();
  const inspectImageMutation = useInspectProductImage();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ProductFormState>(DEFAULT_FORM);
  // const [thumbnailInspection, setThumbnailInspection] = useState<ImageInspectionRecord | null>(null);
  // const [sourceInspection, setSourceInspection] = useState<ImageInspectionRecord | null>(null);
  // const [galleryInspections, setGalleryInspections] = useState<
  //   Record<string, ImageInspectionRecord>
  // >({});

  const products = productsData?.products ?? [];
  const pagination = productsData?.pagination;

  const subcategoryOptions = useMemo(
    () => SUBCATEGORIES_BY_TYPE[form.product_type] ?? [],
    [form.product_type],
  );
  const subcategoryRequired = REQUIRED_SUBCATEGORY_TYPES.has(form.product_type);

  const openCreate = () => {
    setForm({
      ...DEFAULT_FORM,
      variants: emptyVariants("Hoodie"),
      category_id: enabledCategories[0] ? String(enabledCategories[0].id) : "",
    });
    // setThumbnailInspection(null);
    // setSourceInspection(null);
    // setGalleryInspections({});
    setShowForm(true);
  };

  const openEdit = (p: ProductRecord) => {
    const gallery: GalleryImage[] = (p.images ?? []).map((img, idx) => ({
      id: img.id || idx + 1,
      url: img.url,
    }));

    const attrRows = Object.entries(p.attributes ?? {}).map(([key, value]) => ({
      key,
      value: String(value),
    }));

    // If product's existing category is disabled, clear selection so admin must pick an enabled one or leave unassigned
    const isCatEnabled =
      p.category_id != null && enabledCategories.some((c) => c.id === p.category_id);

    setForm({
      id: p.id,
      slug: p.slug,
      slugEdited: true,
      name: p.name ?? { en: "" },
      title: p.title ?? { en: "" },
      description: p.description ?? { en: "" },
      category_id: isCatEnabled ? String(p.category_id) : "",
      product_type: p.product_type || "Hoodie",
      subcategory: p.subcategory || "",
      price: String(p.price ?? ""),
      discount_price: p.discount_price != null ? String(p.discount_price) : "",
      stock_quantity: String(p.stock_quantity ?? 0),
      status: p.status,
      thumbnail_url: p.thumbnail_url || "",
      thumbnail_id: p.thumbnail_id ?? null,
      source_image_url: (p as any).source_image_url || "",
      source_media_id: (p as any).source_media_id ?? null,
      gallery,
      badge: p.detailed_info?.badge ?? "",
      fit_note: p.detailed_info?.fit_note ?? "",
      accordion:
        p.detailed_info?.accordion && p.detailed_info.accordion.length > 0
          ? p.detailed_info.accordion
          : [{ title: "Details", body: "" }],
      variants: p.variants && p.variants.length > 0 ? p.variants : emptyVariants(p.product_type),
      attributes: attrRows.length > 0 ? attrRows : [{ key: "", value: "" }],
      hoodie_validation: p.hoodie_validation ?? null,
    });
    // setThumbnailInspection(null);
    // setSourceInspection(null);
    // setGalleryInspections({});
    setShowForm(true);
  };

  const handleTypeChange = (nextType: string) => {
    const nextSubs = SUBCATEGORIES_BY_TYPE[nextType] ?? [];
    setForm((prev) => ({
      ...prev,
      product_type: nextType,
      subcategory: nextSubs.length > 0 ? nextSubs[0] : "",
      hoodie_validation: nextType === "Hoodie" ? prev.hoodie_validation : null,
      variants: prev.id == null ? emptyVariants(nextType) : prev.variants,
    }));
  };

  const triggerAutoInspectThumbnail = (mediaId: number | null, imageUrl: string) => {
    inspectImageMutation.mutate(
      {
        media_id: mediaId,
        image_url: imageUrl,
        product_type: form.product_type,
        category_id: form.category_id ? Number(form.category_id) : null,
        product_id: form.id ?? null,
        image_role: "thumbnail",
      },
      {
        onSuccess: (res) => {
          // setThumbnailInspection(res);
          if (res.status === "approved") toast.success(res.message);
          else if (res.status === "manual_review") toast.info(res.message);
          else toast.warning(res.message);
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
      },
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const enName = (form.name.en ?? "").trim();
    if (!enName) {
      toast.error("Product name (English) is required.");
      return;
    }

    const finalSlug = slugify(form.slug || enName);
    if (!finalSlug) {
      toast.error("A valid product slug is required.");
      return;
    }

    const priceNum = Number(form.price);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      toast.error("Please enter a valid non-negative price.");
      return;
    }

    const discountNum =
      form.discount_price.trim() !== "" ? Number(form.discount_price) : null;
    if (discountNum !== null && (!Number.isFinite(discountNum) || discountNum > priceNum)) {
      toast.error("Discount price cannot exceed the regular price.");
      return;
    }

    if (subcategoryRequired && !form.subcategory.trim()) {
      toast.error(`Subcategory is required when Product Type is "${form.product_type}".`);
      return;
    }

    // Soft-block policy applies to Product Image (source), NOT thumbnail/model image
    // if (sourceInspection?.status === "rejected") {
    //   toast.error(
    //     "Product Image failed Image Standards compliance. Request AI Correction, upload a compliant image, or click Admin Override.",
    //   );
    //   return;
    // }
    // if (sourceInspection?.status === "corrected_awaiting_approval") {
    //   toast.error(
    //     "An AI-corrected product image is awaiting your review. Please approve or reject it before saving.",
    //   );
    //   return;
    // }

    const images: ProductImageItem[] = form.gallery
      .filter((item) => Boolean(item.url) && !item.url.startsWith("blob:"))
      .map((item, idx) => ({
        id: item.id > 0 ? item.id : idx + 1,
        url: item.url,
      }));

    const attributes: Record<string, string> = {};
    for (const row of form.attributes) {
      if (row.key.trim() && row.value.trim()) {
        attributes[row.key.trim()] = row.value.trim();
      }
    }

    const accordion = form.accordion.filter((a) => a.title.trim() && a.body.trim());

    const payload: UpsertProductPayload = {
      slug: finalSlug,
      name: form.name,
      title: form.title,
      description: form.description,
      detailed_info: {
        badge: form.badge.trim() || undefined,
        fit_note: form.fit_note.trim() || undefined,
        accordion,
      },
      thumbnail_url: form.thumbnail_url.trim(),
      thumbnail_id: form.thumbnail_id,
      source_image_url: form.source_image_url.trim(),
      source_media_id: form.source_media_id,
      images,
      price: priceNum,
      discount_price: discountNum,
      stock_quantity: Math.max(0, Number(form.stock_quantity) || 0),
      category_id: form.category_id ? Number(form.category_id) : null,
      product_type: form.product_type,
      subcategory: form.subcategory.trim(),
      attributes,
      variants: form.variants.filter((v) => v.size.trim()),
      status: form.status,
      hoodie_validation: form.product_type === "Hoodie" ? form.hoodie_validation : null,
    };

    if (form.id) {
      updateMutation.mutate(
        { id: form.id, payload },
        {
          onSuccess: (res) => {
            toast.success(res.message || "Product updated.");
            setShowForm(false);
          },
          onError: (err) => toast.error(getApiErrorMessage(err)),
        },
      );
    } else {
      createMutation.mutate(payload, {
        onSuccess: (res) => {
          toast.success(res.message || "Product created.");
          setShowForm(false);
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
      });
    }
  };

  const handleToggle = (p: ProductRecord) => {
    const next: EntityStatus = p.status === "enable" ? "disable" : "enable";
    toggleMutation.mutate(
      { id: p.id, status: next },
      {
        onSuccess: () => toast.success(`Product ${next}d.`),
        onError: (err) => toast.error(getApiErrorMessage(err)),
      },
    );
  };

  const handleDelete = (p: ProductRecord) => {
    if (!window.confirm(`Delete product "${localize(p.name)}"? This cannot be undone.`)) return;
    deleteMutation.mutate(p.id, {
      onSuccess: () => toast.success("Product deleted."),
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
            Products
          </h1>
          <p className="mt-1 text-sm text-[#56616A]">
            Manage localized products, 3-level classification (Category → Type → Subcategory),
            pricing, media, and Hoodie AI thumbnail verification.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[#18222D] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#233142]"
        >
          <Plus className="h-4 w-4" />
          Add Product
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
              {form.id ? "Edit Product" : "Create New Product"}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-[#56616A] hover:bg-[#F1F5F8] hover:text-[#18222D]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 1. Localized Core Details */}
          <div className="grid gap-5 md:grid-cols-2">
            <LocalizedInput
              label="Product Name *"
              languages={languages}
              value={form.name}
              onChange={(val) =>
                setForm((prev) => ({
                  ...prev,
                  name: val,
                  slug: prev.slugEdited ? prev.slug : slugify(val.en || ""),
                }))
              }
              placeholder="e.g. Heavyweight Merino Hoodie"
            />
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                URL Slug *
              </label>
              <input
                type="text"
                value={form.slug}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    slug: slugify(e.target.value),
                    slugEdited: true,
                  }))
                }
                placeholder="heavyweight-merino-hoodie"
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D] focus:bg-white"
              />
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <LocalizedInput
              label="Product Title / Subtitle"
              languages={languages}
              value={form.title}
              onChange={(val) => setForm((prev) => ({ ...prev, title: val }))}
              placeholder="e.g. 460 GSM Architectural Fleece"
            />
            <LocalizedInput
              label="Description"
              languages={languages}
              multiline
              rows={3}
              value={form.description}
              onChange={(val) => setForm((prev) => ({ ...prev, description: val }))}
              placeholder="Describe fabric, silhouette, and design notes..."
            />
          </div>

          {/* 2. 3-Level Classification: Category -> Type -> Subcategory */}
          <div className="rounded-xl border border-[#E6ECF0] bg-[#F8FAFB] p-4">
            <p className="mb-3 text-xs font-semibold tracking-wider text-[#18222D] uppercase">
              Classification (Category → Product Type → Subcategory)
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#56616A]">
                  Category (Enabled only)
                </label>
                <select
                  value={form.category_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, category_id: e.target.value }))}
                  className="w-full rounded-xl border border-[#DCE3E8] bg-white px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D]"
                >
                  <option value="">— Select Enabled Category —</option>
                  {enabledCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {localize(cat.name)}
                    </option>
                  ))}
                </select>
                {enabledCategories.length === 0 && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    No enabled categories yet. Create one in Categories first.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#56616A]">
                  Product Type *
                </label>
                <select
                  value={form.product_type}
                  onChange={(e) => handleTypeChange(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE3E8] bg-white px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D]"
                >
                  {PRODUCT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#56616A]">
                  Subcategory {subcategoryRequired ? "*" : "(Optional)"}
                </label>
                {subcategoryOptions.length > 0 ? (
                  <select
                    value={form.subcategory}
                    onChange={(e) => setForm((prev) => ({ ...prev, subcategory: e.target.value }))}
                    className="w-full rounded-xl border border-[#DCE3E8] bg-white px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D]"
                  >
                    <option value="">— Select Subcategory —</option>
                    {subcategoryOptions.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={form.subcategory}
                    onChange={(e) => setForm((prev) => ({ ...prev, subcategory: e.target.value }))}
                    placeholder="e.g. Trench Coat, Wool Scarf"
                    className="w-full rounded-xl border border-[#DCE3E8] bg-white px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D]"
                  />
                )}
              </div>
            </div>
          </div>

          {/* 3. Pricing, Inventory & Status */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Price (USD) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.price}
                onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                placeholder="185"
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Discount Price (USD)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.discount_price}
                onChange={(e) => setForm((prev) => ({ ...prev, discount_price: e.target.value }))}
                placeholder="Optional"
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Stock Quantity
              </label>
              <input
                type="number"
                min="0"
                value={form.stock_quantity}
                onChange={(e) => setForm((prev) => ({ ...prev, stock_quantity: e.target.value }))}
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, status: e.target.value as EntityStatus }))
                }
                className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3.5 py-2.5 text-sm text-[#18222D] outline-none focus:border-[#18222D] focus:bg-white"
              >
                <option value="enable">Enabled (Public)</option>
                <option value="disable">Disabled (Hidden)</option>
              </select>
            </div>
          </div>

          {/* 4. Media Upload — Product Image (standards) + Thumbnail (model) + Gallery */}
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Product Image — Image Standards apply */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                    Product Image (Image Standards)
                  </label>
                  {/* <Link
                    href="/admin/image-standards"
                    className="text-[11px] font-medium text-[#18222D] underline underline-offset-2"
                  >
                    Manage Standards
                  </Link> */}
                </div>
                <p className="text-[11px] text-[#56616A]">
                  Clean product photo only. Image Standards compliance applies here.
                </p>
                <ImageUploader
                  modelName="product"
                  folder="vestra/products/source"
                  defaultPreviewUrl={form.source_image_url || null}
                  aspect="4/5"
                  size="md"
                  onUploadSuccess={(media) => {
                    const url = media.secure_url || media.public_url;
                    setForm((prev) => ({
                      ...prev,
                      source_image_url: url,
                      source_media_id: media.id,
                    }));
                    // inspectImageMutation.mutate(
                    //   {
                    //     media_id: media.id,
                    //     image_url: url,
                    //     product_type: form.product_type,
                    //     category_id: form.category_id ? Number(form.category_id) : null,
                    //     product_id: form.id ?? null,
                    //     image_role: "thumbnail",
                    //   },
                    //   {
                    //     onSuccess: (res) => setSourceInspection(res),
                    //     onError: (err) => toast.error(getApiErrorMessage(err)),
                    //   },
                    // );
                  }}
                  onRemove={() => {
                    setForm((prev) => ({
                      ...prev,
                      source_image_url: "",
                      source_media_id: null,
                    }));
                    // setSourceInspection(null);
                  }}
                />
                {/* <ProductImageCompliancePanel
                  inspection={sourceInspection}
                  analyzing={inspectImageMutation.isPending}
                  imageUrl={form.source_image_url}
                  mediaId={form.source_media_id}
                  productType={form.product_type}
                  categoryId={form.category_id ? Number(form.category_id) : null}
                  productId={form.id ?? null}
                  imageRole="thumbnail"
                  onInspectionChange={setSourceInspection}
                  onApplyApprovedImage={(mediaId, imageUrl) =>
                    setForm((prev) => ({
                      ...prev,
                      source_media_id: mediaId,
                      source_image_url: imageUrl,
                    }))
                  }
                /> */}
              </div>

              {/* Thumbnail — Model wearing product (NO Image Standard) */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                  Thumbnail Image (Model Wearing Product)
                </label>
                <p className="text-[11px] text-[#56616A]">
                  Must show a male or female model wearing the product. Image Standards do{" "}
                  <strong>not</strong> apply here.
                </p>

                <div className="rounded-xl border border-[#E6ECF0] bg-[#F8FAFB] p-3.5 space-y-3">
                  <p className="text-[11px] font-semibold text-[#18222D] uppercase tracking-wider">
                    How to create this image (ChatGPT)
                  </p>
                  <ol className="list-decimal list-inside text-xs text-[#56616A] space-y-1">
                    <li>Go to ChatGPT and sign in / create an account</li>
                    <li>Start a new chat</li>
                    <li>Upload your <strong>Product Image</strong></li>
                    <li>Paste the prompt below and press Enter</li>
                    <li>Download the generated image and upload it here as Thumbnail</li>
                  </ol>

                  <div className="relative">
                    <textarea
                      readOnly
                      rows={10}
                      className="w-full rounded-lg border border-[#DCE3E8] bg-white px-3 py-2 text-[11px] text-[#18222D] font-mono leading-relaxed"
                      value={THUMBNAIL_CHATGPT_PROMPT}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(THUMBNAIL_CHATGPT_PROMPT);
                        toast.success("Prompt copied. Paste it in ChatGPT with your product image.");
                      }}
                      className="absolute top-2 right-2 rounded-md bg-[#18222D] px-2.5 py-1 text-[10px] font-medium text-white hover:bg-black"
                    >
                      Copy Prompt
                    </button>
                  </div>
                </div>

                <ImageUploader
                  modelName="product"
                  folder="vestra/products/thumbnail"
                  defaultPreviewUrl={form.thumbnail_url || null}
                  aspect="4/5"
                  size="md"
                  onUploadSuccess={(media) => {
                    const url = media.secure_url || media.public_url;
                    setForm((prev) => ({
                      ...prev,
                      thumbnail_url: url,
                      thumbnail_id: media.id,
                    }));
                  }}
                  onRemove={() => {
                    setForm((prev) => ({
                      ...prev,
                      thumbnail_url: "",
                      thumbnail_id: null,
                      hoodie_validation: null,
                    }));
                  }}
                />
              </div>
            </div>

            {/* Gallery Images */}
            <div className="space-y-4">
              <label className="block text-xs font-semibold tracking-wider text-[#56616A] uppercase">
                Product Gallery Images (Different Angles)
              </label>
              <MultiImageUploader
                value={form.gallery}
                onChange={(next) => setForm((prev) => ({ ...prev, gallery: next }))}
                modelName="product"
                folder="vestra/products/gallery"
                deleteOnRemove={false}
                maxFiles={8}
                columns={4}
                aspect="4/5"
                addLabel="Add gallery photo"
              />

              {form.gallery.filter((g) => g.url && !g.url.startsWith("blob:")).length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-[#E6ECF0] bg-[#F8FAFB] p-3.5">
                  <p className="text-[11px] font-semibold tracking-wider text-[#56616A] uppercase">
                    Gallery Compliance Checks (Optional)
                  </p>
                  <div className="space-y-3">
                    {form.gallery
                      .filter((g) => g.url && !g.url.startsWith("blob:"))
                      .map((img, idx) => {
                        const key = `${img.id}-${idx}`;
                        return (
                          <div key={key} className="space-y-2 rounded-lg border border-[#DCE3E8] bg-white p-2.5">
                            <div className="flex items-center gap-2.5">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={img.url}
                                alt={`Gallery ${idx + 1}`}
                                className="h-10 w-8 rounded object-cover"
                              />
                              <span className="text-xs font-medium text-[#18222D]">
                                Gallery Photo #{idx + 1}
                              </span>
                            </div>
                            {/* <ProductImageCompliancePanel
                              inspection={galleryInspections[key] ?? null}
                              analyzing={false}
                              imageUrl={img.url}
                              mediaId={img.id}
                              productType={form.product_type}
                              categoryId={form.category_id ? Number(form.category_id) : null}
                              productId={form.id ?? null}
                              imageRole="gallery"
                              onInspectionChange={(next) =>
                                // setGalleryInspections((prev) => ({ ...prev, [key]: next }))
                              }
                              onApplyApprovedImage={() => {}}
                            /> */}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          </div>

{/* 6. AI Virtual Try-On — temporarily disabled
          {/* 6. AI Virtual Try-On */}
          {/* <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-3 space-y-3">
              <VirtualTryOnPanel
                productId={form.id ?? null}
                sourceMediaId={form.thumbnail_id}
                sourceImageUrl={form.thumbnail_url || ""}
                productType={form.product_type}
                categoryId={form.category_id ? Number(form.category_id) : null}
                currentThumbnailUrl={form.thumbnail_url || undefined}
                onApplyGeneratedThumbnail={(mediaId, imageUrl) =>
                  setForm((prev) => ({
                    ...prev,
                    thumbnail_id: mediaId ?? prev.thumbnail_id,
                    thumbnail_url: imageUrl,
                  }))
                }
              />
            </div>
          </div> */}


          {/* 5. Detailed Product Info & Variants */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Detailed Info */}
            <div className="space-y-4 rounded-xl border border-[#E6ECF0] bg-[#F8FAFB] p-4">
              <p className="text-xs font-semibold tracking-wider text-[#18222D] uppercase">
                Product Details Page Info
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#56616A]">Badge</label>
                  <input
                    type="text"
                    value={form.badge}
                    onChange={(e) => setForm((prev) => ({ ...prev, badge: e.target.value }))}
                    placeholder="New Season / Limited"
                    className="w-full rounded-lg border border-[#DCE3E8] bg-white px-3 py-2 text-sm text-[#18222D]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#56616A]">Fit Note</label>
                  <input
                    type="text"
                    value={form.fit_note}
                    onChange={(e) => setForm((prev) => ({ ...prev, fit_note: e.target.value }))}
                    placeholder="Model is 6'1 wearing L"
                    className="w-full rounded-lg border border-[#DCE3E8] bg-white px-3 py-2 text-sm text-[#18222D]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#56616A]">Detail Accordions</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        accordion: [...prev.accordion, { title: "", body: "" }],
                      }))
                    }
                    className="text-xs font-medium text-[#18222D] hover:underline"
                  >
                    + Add Section
                  </button>
                </div>
                {form.accordion.map((item, idx) => (
                  <div key={idx} className="space-y-1.5 rounded-lg border border-[#DCE3E8] bg-white p-2.5">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => {
                          const next = [...form.accordion];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setForm((prev) => ({ ...prev, accordion: next }));
                        }}
                        placeholder="Section title"
                        className="flex-1 rounded-md border border-[#E6ECF0] px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            accordion: prev.accordion.filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-md px-2 text-xs text-rose-600 hover:bg-rose-50"
                      >
                        Remove
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={item.body}
                      onChange={(e) => {
                        const next = [...form.accordion];
                        next[idx] = { ...next[idx], body: e.target.value };
                        setForm((prev) => ({ ...prev, accordion: next }));
                      }}
                      placeholder="Section content..."
                      className="w-full rounded-md border border-[#E6ECF0] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Variants & Attributes */}
            <div className="space-y-4 rounded-xl border border-[#E6ECF0] bg-[#F8FAFB] p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold tracking-wider text-[#18222D] uppercase">
                  Size Variants
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      variants: [
                        ...prev.variants,
                        { id: `v-${Date.now()}`, size: "", stock: 10, available: true },
                      ],
                    }))
                  }
                  className="text-xs font-medium text-[#18222D] hover:underline"
                >
                  + Add Size
                </button>
              </div>
              <div className="space-y-2">
                {form.variants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      type="text"
                      value={v.size}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx] = { ...next[idx], size: e.target.value };
                        setForm((prev) => ({ ...prev, variants: next }));
                      }}
                      placeholder="Size (e.g. M)"
                      className="col-span-4 rounded-lg border border-[#DCE3E8] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      value={v.stock}
                      onChange={(e) => {
                        const next = [...form.variants];
                        next[idx] = { ...next[idx], stock: Number(e.target.value) || 0 };
                        setForm((prev) => ({ ...prev, variants: next }));
                      }}
                      placeholder="Stock"
                      className="col-span-3 rounded-lg border border-[#DCE3E8] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <label className="col-span-3 flex items-center gap-1.5 text-xs text-[#56616A]">
                      <input
                        type="checkbox"
                        checked={v.available}
                        onChange={(e) => {
                          const next = [...form.variants];
                          next[idx] = { ...next[idx], available: e.target.checked };
                          setForm((prev) => ({ ...prev, variants: next }));
                        }}
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          variants: prev.variants.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-2 text-right text-xs text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="border-t border-[#DCE3E8] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider text-[#18222D] uppercase">
                    Attributes
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        attributes: [...prev.attributes, { key: "", value: "" }],
                      }))
                    }
                    className="text-xs font-medium text-[#18222D] hover:underline"
                  >
                    + Add Attribute
                  </button>
                </div>
                <div className="space-y-2">
                  {form.attributes.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-2">
                      <input
                        type="text"
                        value={row.key}
                        onChange={(e) => {
                          const next = [...form.attributes];
                          next[idx] = { ...next[idx], key: e.target.value };
                          setForm((prev) => ({ ...prev, attributes: next }));
                        }}
                        placeholder="Key (e.g. Material)"
                        className="col-span-5 rounded-lg border border-[#DCE3E8] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={row.value}
                        onChange={(e) => {
                          const next = [...form.attributes];
                          next[idx] = { ...next[idx], value: e.target.value };
                          setForm((prev) => ({ ...prev, attributes: next }));
                        }}
                        placeholder="Value (e.g. Cotton)"
                        className="col-span-5 rounded-lg border border-[#DCE3E8] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            attributes: prev.attributes.filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-2 text-right text-xs text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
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
              {form.id ? "Update Product" : "Create Product"}
            </button>
          </div>
        </form>
      )}

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#DCE3E8] bg-white p-4 shadow-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A8792]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search products by name, slug, or subcategory..."
            className="w-full rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] py-2 pr-3 pl-9 text-sm text-[#18222D] outline-none focus:border-[#18222D] focus:bg-white"
          />
        </div>

        <select
          value={filterCategoryId}
          onChange={(e) => {
            setFilterCategoryId(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3 py-2 text-sm text-[#18222D]"
        >
          <option value="">All Categories</option>
          {allCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {localize(c.name)} {c.status === "disable" ? "(Disabled)" : ""}
            </option>
          ))}
        </select>

        <select
          value={filterType}
          onChange={(e) => {
            setFilterType(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#DCE3E8] bg-[#F8FAFB] px-3 py-2 text-sm text-[#18222D]"
        >
          <option value="">All Types</option>
          {PRODUCT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Products Table */}
      <div className="overflow-hidden rounded-2xl border border-[#DCE3E8] bg-white shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-[#56616A]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading products...
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Package className="h-10 w-10 text-[#A8B4BD]" />
            <p className="mt-3 text-sm font-medium text-[#18222D]">No products found</p>
            <p className="mt-1 text-xs text-[#56616A]">
              Create your first product to populate the storefront and Shop by Category counts.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EDF1F4] bg-[#F8FAFB] text-[11px] font-semibold tracking-wider text-[#56616A] uppercase">
                <tr>
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-4 py-3.5">Classification</th>
                  <th className="px-4 py-3.5">Price</th>
                  <th className="px-4 py-3.5">Engagement</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F4]">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAFCFD]">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-10 shrink-0 overflow-hidden rounded-lg border border-[#E6ECF0] bg-[#F1F5F8]">
                          {p.thumbnail_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.thumbnail_url}
                              alt={localize(p.name)}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#9AA6B0]">
                              <Package className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 font-medium text-[#18222D]">
                            <span>{localize(p.name)}</span>
                            {p.hoodie_validation?.valid && (
                              <span title="Hoodie thumbnail verified">
                                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#6B7782]">/{p.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="text-xs text-[#18222D]">
                        {p.category_name ? localize(p.category_name) : "Unassigned"}
                        {p.category_status === "disable" && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            Cat Disabled
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#6B7782]">
                        {p.product_type}
                        {p.subcategory ? ` · ${p.subcategory}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      {p.discount_price != null ? (
                        <div>
                          <span className="font-semibold text-[#18222D]">
                            {formatPrice(p.discount_price, "USD")}
                          </span>
                          <span className="ml-1.5 text-xs text-[#8A96A0] line-through">
                            {formatPrice(p.price, "USD")}
                          </span>
                        </div>
                      ) : (
                        <span className="font-semibold text-[#18222D]">
                          {formatPrice(p.price, "USD")}
                        </span>
                      )}
                      <p className="text-[11px] text-[#6B7782]">Stock: {p.stock_quantity}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3 text-xs text-[#56616A]">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3.5 w-3.5 text-rose-500" />
                          {p.likes_count ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5 text-[#56616A]" />
                          {p.comments_count ?? 0}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => handleToggle(p)}
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium transition ${
                          p.status === "enable"
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {p.status === "enable" ? "Enabled" : "Disabled"}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/product/${p.slug}`}
                          target="_blank"
                          title="View product page"
                          className="rounded-lg p-1.5 text-[#56616A] hover:bg-[#F1F5F8] hover:text-[#18222D]"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit product"
                          className="rounded-lg p-1.5 text-[#56616A] hover:bg-[#F1F5F8] hover:text-[#18222D]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p)}
                          title="Delete product"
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

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#EDF1F4] px-5 py-3 text-xs text-[#56616A]">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} products)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#DCE3E8] px-3 py-1.5 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#DCE3E8] px-3 py-1.5 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
