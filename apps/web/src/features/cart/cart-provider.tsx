import { useMemo, useReducer, type ReactNode } from "react";
import { CartContext, type CartContextValue } from "./cart-context";
import { cartReducer, countCartItems, initialCartState } from "./cart-reducer";
import { captureAnalyticsEvent } from "@/app/analytics/faro";
import { isOnSale } from "@/features/catalog/lib/filter-products";
import { isPortionOnSale } from "@/features/catalog/lib/portion-pricing";

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, initialCartState);

  const value = useMemo<CartContextValue>(
    () => ({
      state,
      itemCount: countCartItems(state),
      addProduct: (branchSlug, productId, quantity, portion, productName, product) => {
        dispatch({ type: "add", branchSlug, productId, quantity, portion, product });
        const resolvedName = productName ?? product?.name;
        const resolvedCategoryName = product?.isCombo
          ? "Combo"
          : product?.categoryName;
        const resolvedPortion =
          portion ??
          (product?.isCombo
            ? "combo"
            : product?.saleUnit === "UNIT"
              ? "unit"
              : undefined);
        const resolvedOnSale = product
          ? product.saleUnit === "WEIGHT" && !product.isCombo && portion
            ? isPortionOnSale(product, portion)
            : isOnSale(product)
          : undefined;
        captureAnalyticsEvent("add_to_cart", {
          product_id: productId,
          ...(resolvedName ? { product_name: resolvedName } : {}),
          ...(resolvedCategoryName ? { category_name: resolvedCategoryName } : {}),
          ...(resolvedPortion ? { portion: resolvedPortion } : {}),
          ...(resolvedOnSale !== undefined ? { is_on_sale: resolvedOnSale } : {}),
          quantity: quantity ?? 1,
        });
      },
      decrementProduct: (productId, portion) =>
        dispatch({ type: "decrement", productId, portion }),
      setProductQuantity: (productId, quantity, portion) =>
        dispatch({ type: "setQuantity", productId, quantity, portion }),
      removeProduct: (productId, portion) =>
        dispatch({ type: "remove", productId, portion }),
      clear: () => dispatch({ type: "clear" }),
      dispatch,
    }),
    [state]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
