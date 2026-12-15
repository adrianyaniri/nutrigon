import { useEffect, useId, useMemo, useState } from "react";
import { Check, CheckCircle2, ShieldCheck, ShoppingBag, Store, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/atoms/product-image";
import { useCart } from "@/features/cart";
import {
  getEffectivePortionPrice,
  getRegularPortionPrice,
  getPortionOptions,
  getDefaultPortion,
  referencePrice,
  getPriceReferenceGrams,
  formatWeight,
  multiplyPrice,
  portionGrams,
  type WeightPortion,
} from "@/features/catalog/lib/portion-pricing";
import { getEffectivePrice } from "@/features/catalog/lib/filter-products";
import type { CatalogBranch, CatalogCategory, CatalogProduct } from "../types";
import { useDialogFocusTrap } from "@/hooks";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils/cn";

export interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: CatalogProduct | null;
  branch?: CatalogBranch | null;
  categories: readonly CatalogCategory[];
}

export function ProductModal({
  isOpen,
  onClose,
  product,
  branch,
  categories,
}: ProductModalProps) {
  const { addProduct } = useCart();
  const defaultPortion = getDefaultPortion(product ?? {});
  const [portionChoice, setSelectedPortion] = useState<WeightPortion>(defaultPortion);
  const portionOptions = getPortionOptions(product ?? {});
  const selectedPortion = portionOptions.some((option) => option.value === portionChoice)
    ? portionChoice
    : defaultPortion;
  const [quantity, setQuantity] = useState(1);
  const [isAddedFeedback, setIsAddedFeedback] = useState(false);

  const modalRef = useDialogFocusTrap<HTMLDivElement>({
    isOpen,
    onClose,
  });
  const modalTitleId = useId();
  const portionLabelId = useId();

  // Reset state when opening a new product
  useEffect(() => {
    if (isOpen) {
      setSelectedPortion(defaultPortion);
      setQuantity(1);
      setIsAddedFeedback(false);
    }
  }, [isOpen, product?.id, defaultPortion]);

  const categoryName = useMemo(() => {
    if (!product) return "Dietética";
    if (product.isCombo) return "Combo Especial";
    const cat = categories.find((c) => c.id === product.categoryId);
    return cat ? cat.name : "Dietética";
  }, [product, categories]);

  if (!isOpen || !product) return null;

  const isOutOfStock = Boolean(product.isOutOfStock);
  const isWeight = product.saleUnit === "WEIGHT" && !product.isCombo;
  const baseEffectivePrice = getEffectivePrice(product);
  const unitCalculatedPrice = isWeight
    ? getEffectivePortionPrice(product, selectedPortion)
    : baseEffectivePrice;
  const regularUnitPrice = isWeight
    ? getRegularPortionPrice(product, selectedPortion)
    : product.price;
  const selectedOnSale = unitCalculatedPrice < regularUnitPrice;
  const totalPrice = multiplyPrice(unitCalculatedPrice, quantity);

  function handleAddToCart() {
    if (!product || product.isOutOfStock) return;
    const branchSlug = branch?.slug ?? "centro";
    addProduct(
      branchSlug,
      product.id,
      quantity,
      isWeight ? selectedPortion : undefined,
      product.name,
      product
    );

    setIsAddedFeedback(true);
    setTimeout(() => {
      setIsAddedFeedback(false);
      onClose();
    }, 700);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={modalTitleId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-background/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog Card (Dual-Canvas: Bottom-sheet on mobile, centered split on desktop) */}
      <div
        ref={modalRef}
        className={cn(
          "relative z-10 flex w-full max-w-4xl flex-col rounded-t-3xl sm:rounded-2xl border border-border bg-card shadow-2xl overflow-hidden max-h-[92dvh] sm:max-h-[85vh]",
          "animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200"
        )}
      >
        {/* Mobile Drag Indicator */}
        <div className="flex sm:hidden justify-center items-center pt-3 pb-1">
          <div className="w-12 h-1.5 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar modal de producto"
          className="absolute right-4 top-4 z-20 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-background/80 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors backdrop-blur-sm active:scale-95 border border-border/60"
        >
          <X className="size-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12 overflow-y-auto overscroll-contain">
          {/* Left Column: Visual & Organic Authenticity Badges */}
          <div className="md:col-span-5 relative bg-brand-surface/40 border-b md:border-b-0 md:border-r border-border p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="relative aspect-square sm:aspect-4/3 md:aspect-square w-full rounded-2xl overflow-hidden bg-brand-surface border border-border shadow-sm">
                <div className={cn("h-full w-full", isOutOfStock && "opacity-60")}>
                  <ProductImage src={product.imageUrl} alt={product.name} />
                </div>
                <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-card/85 backdrop-blur-md border border-border text-[11px] font-medium text-foreground shadow-xs">
                    <Store className="size-3.5 text-primary" />
                    <span>Sucursal {branch?.name ?? "Nutrigon"}</span>
                  </div>
                  {isOutOfStock && (
                    <span className="inline-flex items-center rounded-full border border-rose-500/40 bg-rose-950/90 px-2.5 py-1 text-[11px] font-semibold text-rose-200 shadow-xs">
                      Sin stock
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed">
                {product.description ??
                  "Frutos secos y alimentos naturales seleccionados para sumar a tu pedido."}
              </p>
            </div>

            <div className="pt-3 border-t border-border flex items-center gap-2 text-[11px] text-muted-foreground">
              <CheckCircle2 className="size-4 text-primary shrink-0" />
              <span>Stock fresco garantizado · Balanza comercial INTI</span>
            </div>
          </div>

          {/* Right Column: Customization Flow & Portion Stepper */}
          <div className="md:col-span-7 p-5 sm:p-6 md:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Category & Title */}
              <div>
                <span className="text-xs font-bold tracking-wider uppercase text-primary">
                  {categoryName}
                </span>
                <h2
                  id={modalTitleId}
                  className="font-headline text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-foreground mt-1"
                >
                  {product.name}
                </h2>
                <div className="flex flex-wrap items-baseline gap-2.5 mt-2">
                  <span className="font-headline text-2xl sm:text-3xl font-black text-primary tracking-tight">
                    {formatPrice(unitCalculatedPrice)}
                  </span>
                  {selectedOnSale && (
                    <span className="text-base sm:text-lg text-muted-foreground line-through decoration-muted-foreground/60">
                      {formatPrice(regularUnitPrice)}
                    </span>
                  )}
                  {selectedOnSale && (
                    <span className="inline-flex items-center text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      Ahorrás {formatPrice(regularUnitPrice - unitCalculatedPrice)}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {product.isCombo
                      ? "Precio por combo completo"
                      : isWeight
                        ? `Por ${selectedPortion} · Precio por ${formatWeight(getPriceReferenceGrams(product))}: ${formatPrice(referencePrice(baseEffectivePrice, product))}`
                        : "Precio por unidad"}
                  </span>
                </div>
              </div>

              {/* Included items for Combos */}
              {product.isCombo && product.comboItems && product.comboItems.length > 0 && (
                <div className="space-y-2.5 rounded-2xl border border-border bg-brand-surface/40 p-4">
                  <div className="flex items-center justify-between">
                    <span className="block text-[11px] font-bold tracking-wider uppercase text-muted-foreground">
                      Productos incluidos en el combo
                    </span>
                    {product.promotionalPrice && product.price > product.promotionalPrice && (
                      <span className="text-[11px] font-bold text-emerald-400 font-mono">
                        Ahorro: {formatPrice(product.price - product.promotionalPrice)}
                      </span>
                    )}
                  </div>
                  <ul className="space-y-2 text-xs text-foreground divide-y divide-border/40">
                    {product.comboItems.map((item) => {
                      const qtyLabel =
                        item.saleUnit === "WEIGHT"
                          ? item.quantity < 1
                            ? `${Math.round(item.quantity * 1000)} g`
                            : `${item.quantity} kg`
                          : `${item.quantity} un.`;

                      return (
                        <li
                          key={item.productId}
                          className="flex items-center justify-between pt-1.5 first:pt-0"
                        >
                          <div className="flex flex-col pr-2">
                            <span className="font-medium text-foreground">{item.productName}</span>
                            {item.unitPrice ? (
                              <span className="text-[11px] text-muted-foreground">
                                Precio regular: {formatPrice(item.unitPrice * item.quantity)}
                              </span>
                            ) : null}
                          </div>
                          <span className="font-semibold text-primary shrink-0 bg-surface-elevated px-2 py-0.5 rounded border border-border/40 text-xs">
                            {qtyLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {product.promotionalPrice && product.price > product.promotionalPrice && (
                    <div className="pt-2.5 border-t border-border flex items-center justify-between text-xs font-semibold">
                      <span className="text-muted-foreground">Suma precio regular individual:</span>
                      <span className="text-muted-foreground line-through">{formatPrice(product.price)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Weight Portion Selector (for WEIGHT products) */}
              {isWeight && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label
                      id={portionLabelId}
                      className="text-[11px] font-bold tracking-wider uppercase text-muted-foreground"
                    >
                      Seleccionar gramaje
                    </label>
                    <span className="text-xs font-semibold text-primary">
                      {selectedPortion} seleccionados
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-labelledby={portionLabelId}
                    onKeyDown={(e) => {
                      if (
                        ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(
                          e.key
                        )
                      ) {
                        e.preventDefault();
                        const currentIndex = portionOptions.findIndex(
                          (o) => o.value === selectedPortion
                        );
                        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                          const nextIndex = (currentIndex + 1) % portionOptions.length;
                          const option = portionOptions[nextIndex];
                          if (!option) return;
                          setSelectedPortion(option.value);
                          e.currentTarget
                            .querySelectorAll<HTMLButtonElement>('[role="radio"]')
                            [nextIndex]?.focus();
                        } else {
                          const prevIndex =
                            (currentIndex - 1 + portionOptions.length) %
                            portionOptions.length;
                          const option = portionOptions[prevIndex];
                          if (!option) return;
                          setSelectedPortion(option.value);
                          e.currentTarget
                            .querySelectorAll<HTMLButtonElement>('[role="radio"]')
                            [prevIndex]?.focus();
                        }
                      }
                    }}
                    className="grid grid-cols-2 gap-2 sm:gap-2.5"
                  >
                    {portionOptions.map((option) => {
                      const isSelected = selectedPortion === option.value;
                      const optPrice = getEffectivePortionPrice(product, option.value);

                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-label={`${option.value} ${formatPrice(optPrice)}`}
                          aria-checked={isSelected}
                          tabIndex={isSelected ? 0 : -1}
                          onClick={() => setSelectedPortion(option.value)}
                          className={cn(
                            "flex min-h-[44px] flex-col justify-between p-3 rounded-xl border text-left transition-all active:scale-[0.98]",
                            isSelected
                              ? "border-primary bg-primary/10 text-foreground font-semibold shadow-xs"
                              : "border-border bg-brand-surface/40 text-muted-foreground hover:border-border/80 hover:text-foreground"
                          )}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span
                              className={cn(
                                "font-headline text-sm font-bold",
                                isSelected ? "text-primary" : "text-foreground"
                              )}
                            >
                              {option.label}
                            </span>
                            {isSelected && (
                              <Check className="size-4 text-primary" aria-hidden="true" />
                            )}
                          </div>

                          <div className="flex items-center justify-between w-full mt-2">
                            <span
                              className={cn(
                                "font-headline text-xs font-semibold tabular-nums",
                                isSelected
                                  ? "text-primary font-bold"
                                  : "text-muted-foreground"
                              )}
                            >
                              {formatPrice(optPrice)}
                            </span>
                            {option.badge && (
                              <span
                                className={cn(
                                  "text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full",
                                  isSelected
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-muted text-muted-foreground"
                                )}
                              >
                                {option.badge}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity Stepper */}
              <div className="flex items-center justify-between p-3.5 rounded-2xl border border-border bg-brand-surface/40">
                <div className="flex flex-col min-w-0 pr-2">
                  <span className="font-headline text-xs font-bold text-foreground">
                    Cantidad
                  </span>
                  <span className="text-[11px] text-muted-foreground truncate">
                    {isWeight
                      ? `Cada porción: ${formatWeight(portionGrams(selectedPortion))}`
                      : "Unidades para el pedido"}
                  </span>
                </div>

                {/* Tactile Counter (min 44px touch) */}
                <div className="inline-flex items-center rounded-full border border-border bg-card p-0.5 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
                    aria-label="Disminuir cantidad"
                    disabled={quantity <= 1}
                    className="min-h-[44px] min-w-[44px] size-11 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 disabled:opacity-40 transition-all"
                  >
                    <span className="text-base font-bold leading-none">−</span>
                  </button>
                  <span className="w-9 text-center font-headline text-sm font-bold tabular-nums text-foreground select-none">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((prev) => prev + 1)}
                    aria-label="Aumentar cantidad"
                    className="min-h-[44px] min-w-[44px] size-11 flex items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95 transition-all"
                  >
                    <span className="text-base font-bold leading-none">+</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Add Action & Total */}
            <div className="pt-4 border-t border-border space-y-2.5">
              {isOutOfStock ? (
                <Button
                  type="button"
                  disabled
                  className="w-full min-h-[48px] rounded-xl font-headline font-bold text-sm sm:text-base tracking-wide bg-muted text-muted-foreground cursor-not-allowed"
                >
                  Sin stock
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={handleAddToCart}
                  className={cn(
                    "w-full min-h-[48px] rounded-xl font-headline font-bold text-sm sm:text-base tracking-wide flex items-center justify-center gap-2.5 shadow-lg shadow-brand-gold/15 active:scale-[0.99] transition-all",
                    isAddedFeedback
                      ? "bg-status-success text-white hover:bg-status-success/90"
                      : "bg-primary text-primary-foreground hover:bg-brand-gold-hover"
                  )}
                >
                  {isAddedFeedback ? (
                    <>
                      <Check className="size-5" />
                      <span>✓ ¡Agregado al pedido!</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="size-5" />
                      <span>Agregar al Pedido · {formatPrice(totalPrice)}</span>
                    </>
                  )}
                </Button>
              )}

              <div className="flex items-center justify-center gap-1.5 text-center text-muted-foreground text-[11px]">
                <ShieldCheck className="size-3.5 text-primary shrink-0" />
                <span>Fraccionado higiénico con balanza certificada</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
