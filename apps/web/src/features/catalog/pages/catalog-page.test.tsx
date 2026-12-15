import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/app/analytics/faro", () => ({ captureAnalyticsEvent }));
import { CartProvider } from "@/features/cart";
import { CatalogLandingPage } from "./catalog-landing-page";
import { CatalogPage } from "./catalog-page";

function renderPage(initialEntry = "/catalogo/centro") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <CartProvider>
          <Routes>
            <Route path="/catalogo" element={<CatalogLandingPage />} />
            <Route path="/catalogo/:branchSlug" element={<CatalogPage />} />
          </Routes>
        </CartProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("CatalogPage & Route-based Branching", () => {
  beforeEach(() => {
    localStorage.clear();
    captureAnalyticsEvent.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders products of the specified branch route", async () => {
    renderPage("/catalogo/centro");
    expect(await screen.findByText("Almendras nonpareil")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Todos los productos"
    );
    expect(screen.getByText(/en Sucursal Centro/)).toBeInTheDocument();
  });

  it("keeps branch category totals when filtering and searching", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");
    const nav = screen.getAllByRole("navigation", { name: "Categorías" })[0]!;
    const expectCounts = () => {
      expect(within(nav).getByRole("button", { name: "Todos 14" })).toBeInTheDocument();
      expect(
        within(nav).getByRole("button", { name: "Frutos Secos 4" })
      ).toBeInTheDocument();
      expect(
        within(nav).getByRole("button", { name: "Suplementos 2" })
      ).toBeInTheDocument();
      expect(within(nav).getByRole("button", { name: "Ofertas 3" })).toBeInTheDocument();
    };
    expectCounts();
    fireEvent.click(within(nav).getByRole("button", { name: "Suplementos 2" }));
    await screen.findByText("Colágeno hidrolizado");
    expectCounts();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar productos" }), {
      target: { value: "zzzz" },
    });
    await screen.findByText("No encontramos productos");
    expectCounts();
  });

  it("filters by search term and offers to clear filters when nothing matches", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar productos" }), {
      target: { value: "quinoa" },
    });
    expect(await screen.findByText("Quinoa real")).toBeInTheDocument();
    expect(screen.queryByText("Almendras nonpareil")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar productos" }), {
      target: { value: "zzzz" },
    });
    expect(await screen.findByText("No encontramos productos")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await screen.findByText("Almendras nonpareil")).toBeInTheDocument();
  });

  it("renders branch info in footer without catalog switching links", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    expect(screen.getByText("Sucursal Sur")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sur" })).not.toBeInTheDocument();
  });

  it("adds UNIT products directly to cart and shows mobile sticky cart dock", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Galletas de arroz");
    expect(screen.getByRole("button", { name: "Mi pedido, vacío" })).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Agregar Galletas de Arroz al pedido" })
    );
    expect(
      screen.getByRole("button", { name: "Mi pedido, 1 producto" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Ver pedido: 1 producto/i })
    ).toBeInTheDocument();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("add_to_cart", {
      product_id: expect.any(String),
      product_name: "Galletas de Arroz",
      category_name: expect.any(String),
      portion: "unit",
      is_on_sale: expect.any(Boolean),
      quantity: 1,
    });
  });

  it("opens portion modal when clicking the choose button on WEIGHT products", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");
    expect(screen.getByRole("button", { name: "Mi pedido, vacío" })).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Elegir gramos de Almendras Nonpareil" })
    );

    // Modal opens instead of directly adding to cart
    expect(
      await screen.findByRole("dialog", { name: "Almendras Nonpareil" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radiogroup", { name: "Seleccionar gramaje" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mi pedido, vacío" })).toBeInTheDocument();

    // Adding from inside the modal updates the cart
    const submitBtn = screen.getByRole("button", { name: /Agregar al Pedido/i });
    fireEvent.click(submitBtn);
    expect(
      await screen.findByRole("button", { name: "Mi pedido, 1 producto" })
    ).toBeInTheDocument();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("add_to_cart", {
      product_id: "p-almendras",
      product_name: "Almendras Nonpareil",
      category_name: "Frutos Secos",
      portion: "250g",
      is_on_sale: expect.any(Boolean),
      quantity: 1,
    });
  });

  it("opens the cart drawer when clicking the cart button in header", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Galletas de arroz");

    fireEvent.click(
      screen.getByRole("button", { name: "Agregar Galletas de Arroz al pedido" })
    );
    const cartButton = screen.getByRole("button", { name: "Mi pedido, 1 producto" });
    fireEvent.click(cartButton);

    expect(await screen.findByRole("dialog", { name: /tu pedido/i })).toBeInTheDocument();
    expect(screen.getByText("Enviar Pedido por WhatsApp")).toBeInTheDocument();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("checkout_started", {
      cart_items_count: 1,
    });
  });

  it("opens the product detail modal when clicking a product card in the grid", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    const heading = screen.getByRole("heading", { name: "Almendras nonpareil" });
    fireEvent.click(heading);

    expect(
      await screen.findByRole("dialog", { name: "Almendras Nonpareil" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radiogroup", { name: "Seleccionar gramaje" })
    ).toBeInTheDocument();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("product_viewed", {
      product_id: expect.any(String),
      product_name: "Almendras Nonpareil",
      product_category: expect.any(String),
      category_name: "Frutos Secos",
      is_on_sale: expect.any(Boolean),
      is_out_of_stock: false,
    });
  });

  it("applies the category from the URL", async () => {
    renderPage("/catalogo/centro?categoria=suplementos");
    expect(await screen.findByText("Colágeno hidrolizado")).toBeInTheDocument();
    expect(screen.queryByText("Almendras nonpareil")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Suplementos");
    const nav = screen.getAllByRole("navigation", { name: "Categorías" })[0]!;
    expect(within(nav).getAllByRole("button").length).toBeGreaterThan(1);
  });

  it("opens mobile category drawer and selects a category", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    // Click "Categorías" drawer trigger on mobile
    const drawerTrigger = screen.getByRole("button", {
      name: "Abrir menú de categorías",
    });
    fireEvent.click(drawerTrigger);

    // Verify modal drawer is open
    expect(await screen.findByRole("dialog", { name: "Categorías" })).toBeInTheDocument();

    // Select "Suplementos" inside drawer
    const drawer = screen.getByRole("dialog", { name: "Categorías" });
    const suplementosOption = within(drawer).getByRole("button", {
      name: /suplementos/i,
    });
    fireEvent.click(suplementosOption);

    // Verify filter applied
    expect(await screen.findByText("Colágeno hidrolizado")).toBeInTheDocument();
    expect(screen.queryByText("Almendras nonpareil")).not.toBeInTheDocument();
  });

  it("shows an actionable branch-not-found state", async () => {
    renderPage("/catalogo/inexistente");
    expect(await screen.findByText("Sucursal no encontrada")).toBeInTheDocument();
    expect(screen.getByText(/La sucursal "inexistente" no existe/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Elegir sucursal" })).toHaveAttribute(
      "href",
      "/catalogo"
    );
  });

  it("renders branch selection when visiting /catalogo root", async () => {
    renderPage("/catalogo");
    expect(
      await screen.findByRole("heading", { name: "Elegí tu sucursal" })
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Centro" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Ver catálogo/i })[0]).toHaveAttribute(
      "href",
      "/catalogo/centro"
    );
  });

  it("displays a read-only branch badge in header so customers cannot switch branches without QR", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    // Static badge is present, not an interactive button
    expect(screen.getByLabelText("Sucursal actual: Centro")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Sucursal actual: Centro/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Seleccionar Sucursal" })
    ).not.toBeInTheDocument();
  });

  it("renders CatalogHero with branch name on root view and hides it when filtering", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    // Hero is visible
    expect(
      screen.getByRole("region", { name: "Presentación de Nutrigon" })
    ).toBeInTheDocument();
    expect(screen.getByText("Comé rico, sano y a tu medida.")).toBeInTheDocument();
    expect(
      screen.getByText(/Precios y disponibilidad para Sucursal Centro/)
    ).toBeInTheDocument();

    // When searching, hero collapses
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar productos" }), {
      target: { value: "quinoa" },
    });
    expect(
      screen.queryByRole("region", { name: "Presentación de Nutrigon" })
    ).not.toBeInTheDocument();
  });

  it("filters category directly via mobile CategoryChips dock without opening drawer", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    // Click the "Suplementos" chip in CategoryChips navigation
    const categoryNavs = screen.getAllByRole("navigation", { name: "Categorías" });
    const mobileChipsNav = categoryNavs[1] ?? categoryNavs[0]!;
    const suplementosChip = within(mobileChipsNav).getByRole("button", {
      name: /suplementos/i,
    });
    fireEvent.click(suplementosChip);

    // Filter applied directly without opening modal drawer
    expect(await screen.findByText("Colágeno hidrolizado")).toBeInTheDocument();
    expect(screen.queryByText("Almendras nonpareil")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Categorías" })).not.toBeInTheDocument();
  });

  it("opens the branch QR modal when clicking the QR share button in the public catalog header", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Almendras nonpareil");

    const qrBtn = screen.getByRole("button", {
      name: /Ver y compartir QR de Sucursal Centro/i,
    });
    fireEvent.click(qrBtn);

    expect(
      await screen.findByRole("dialog", { name: /QR Catálogo Sucursal Centro/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Escaneá con la cámara para acceder al catálogo/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar enlace/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Imprimir cartel/i })).toBeInTheDocument();
  });

  it("keeps all 3 products visible and valid in cart across different category and search filters", async () => {
    renderPage("/catalogo/centro");
    await screen.findByText("Galletas de arroz");

    // 1. Add a UNIT product from the root view
    fireEvent.click(
      screen.getByRole("button", { name: "Agregar Galletas de Arroz al pedido" })
    );

    // 2. Switch to "Suplementos" category and add a product from that category
    const nav = screen.getAllByRole("navigation", { name: "Categorías" })[0]!;
    fireEvent.click(within(nav).getByRole("button", { name: "Suplementos 2" }));
    await screen.findByText("Colágeno hidrolizado");
    fireEvent.click(
      screen.getByRole("button", { name: "Agregar Colágeno Hidrolizado al pedido" })
    );

    // 3. Clear category and search for "quinoa" (WEIGHT product), add via modal
    fireEvent.click(within(nav).getByRole("button", { name: "Todos 14" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar productos" }), {
      target: { value: "quinoa" },
    });
    await screen.findByText("Quinoa real");
    fireEvent.click(
      screen.getByRole("button", { name: "Elegir gramos de Quinoa Real" })
    );
    const productDialog = await screen.findByRole("dialog", { name: "Quinoa Real" });
    fireEvent.click(within(productDialog).getByRole("button", { name: /Agregar al Pedido/i }));

    // Open cart while still filtered to "quinoa" (only 1 of the 3 products is in the filtered page)
    fireEvent.click(screen.getByRole("button", { name: "Mi pedido, 3 productos" }));
    const cartDialog = await screen.findByRole("dialog", { name: /tu pedido/i });

    expect(within(cartDialog).getByText("Galletas de Arroz")).toBeInTheDocument();
    expect(within(cartDialog).getByText("Colágeno Hidrolizado")).toBeInTheDocument();
    expect(within(cartDialog).getByText("Quinoa Real")).toBeInTheDocument();
    expect(within(cartDialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(
      within(cartDialog).getByRole("button", { name: /Enviar Pedido por WhatsApp/i })
    ).toBeEnabled();
  });
});
