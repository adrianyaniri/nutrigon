import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { CartProvider } from "@/features/cart";
import { AnalyticsConsent } from "@/app/analytics/analytics-consent";
import { stopAnalyticsSession, trackPageView } from "@/app/analytics/faro";

/** Layout for the public storefront; owns state shared across public pages (cart). */
export function PublicLayout() {
  const { pathname } = useLocation();

  useEffect(() => {
    trackPageView(pathname);
  }, [pathname]);

  useEffect(() => () => stopAnalyticsSession(), []);

  return (
    <CartProvider>
      <Outlet />
      <AnalyticsConsent />
    </CartProvider>
  );
}
