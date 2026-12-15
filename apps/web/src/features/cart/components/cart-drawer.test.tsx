import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/app/analytics/faro", () => ({ captureAnalyticsEvent }));
import { CartProvider, useCart } from "@/features/cart";
import { CartDrawer } from "./cart-drawer";
import type { CatalogBranch, CatalogProduct } from "@/features/catalog/types";

const mockBranch: CatalogBranch = {
  id: "b-centro",
  name: "Centro",
  slug: "centro",
  address: "San Martín 450",
  phone: "351-4210001",
  whatsappNumber: "5493514210001",
};

const mockProducts: CatalogProduct[] = [
  {
    id: "p-almendras",
    categoryId: "c-frutos-secos",
    name: "Almendras Nonpareil",
    description: null,
    saleUnit: "WEIGHT",
    imageUrl: null,
    price: 1450,
    promotionalPrice: null,
  },
  {
    id: "p-nueces",
    categoryId: "c-frutos-secos",
    name: "Nueces Mariposa",
    description: null,
    saleUnit: "WEIGHT",
    imageUrl: null,
    price: 1900,
    promotionalPrice: 1600,
  },
];

const [almondProduct] = mockProducts;
if (!almondProduct) throw new Error("Expected an almond product fixture");

describe("CartDrawer", () => {
  it.each([undefined, "250g", "invalid"])(
    "blocks checkout for missing or obsolete weight %s",
    (portion) => {
      const open = vi.spyOn(window, "open").mockImplementation(() => null);
      const spice: CatalogProduct = {
        ...almondProduct,
        weightOptionsGrams: [25, 50, 75, 100],
        defaultWeightGrams: 25,
        priceReferenceGrams: 100,
        price: 10500,
      };
      function Trigger() {
        const { addProduct } = useCart();
        return (
          <>
            <button onClick={() => addProduct("centro", spice.id, 1, portion as never)}>
              Add spice
            </button>
            <CartDrawer
              isOpen
              onClose={() => {}}
              branch={mockBranch}
              products={[spice]}
            />
          </>
        );
      }
      render(
        <CartProvider>
          <Trigger />
        </CartProvider>
      );
      fireEvent.click(screen.getByText("Add spice"));
      expect(screen.getByRole("alert")).toHaveTextContent(/Revisá las cantidades/);
      const submit = screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/ });
      expect(submit).toBeDisabled();
      fireEvent.click(submit);
      expect(open).not.toHaveBeenCalled();
      expect(captureAnalyticsEvent).not.toHaveBeenCalledWith(
        "whatsapp_checkout_clicked",
        expect.anything()
      );
      fireEvent.click(screen.getByRole("button", { name: /Eliminar Almendras/ }));
      expect(screen.getByText("Tu pedido está vacío")).toBeInTheDocument();
      open.mockRestore();
    }
  );

  it("keeps configured spice portions separate and sends exact cart totals", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const spice: CatalogProduct = {
      ...almondProduct,
      weightOptionsGrams: [25, 50],
      defaultWeightGrams: 25,
      price: 10500,
    };
    function Trigger() {
      const { addProduct } = useCart();
      return (
        <>
          <button
            onClick={() => {
              addProduct("centro", spice.id, 3, "25g");
              addProduct("centro", spice.id, 1, "50g");
            }}
          >
            Add spice
          </button>
          <CartDrawer isOpen onClose={() => {}} branch={mockBranch} products={[spice]} />
        </>
      );
    }
    render(
      <CartProvider>
        <Trigger />
      </CartProvider>
    );
    fireEvent.click(screen.getByText("Add spice"));
    expect(screen.getByText(/75 g en total/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/ }));
    const [call] = open.mock.calls;
    if (!call) throw new Error("Expected checkout to open WhatsApp");
    const message = decodeURIComponent(String(call[0]));
    expect(message).toContain("787,50");
    expect(message).toContain("1.312,50");
    expect(message).toContain("25g");
    expect(message).toContain("50g");
    open.mockRestore();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    captureAnalyticsEvent.mockClear();
  });

  it("renders empty state when there are no items in cart", () => {
    render(
      <CartProvider>
        <CartDrawer
          isOpen={true}
          onClose={vi.fn()}
          branch={mockBranch}
          products={mockProducts}
        />
      </CartProvider>
    );

    expect(screen.getByRole("dialog", { name: /tu pedido/i })).toBeInTheDocument();
    expect(screen.getByText("Tu pedido está vacío")).toBeInTheDocument();
  });

  it("renders products, allows quantity changes, and opens WhatsApp on submit", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const onClose = vi.fn();

    function TestCartTrigger() {
      const { addProduct } = useCart();
      return (
        <div>
          <button
            type="button"
            onClick={() => addProduct("centro", "p-almendras", 1, "1kg")}
          >
            Add Almendras
          </button>
          <CartDrawer
            isOpen={true}
            onClose={onClose}
            branch={mockBranch}
            products={mockProducts}
          />
        </div>
      );
    }

    render(
      <CartProvider>
        <TestCartTrigger />
      </CartProvider>
    );

    // Initially empty
    expect(screen.getByText("Tu pedido está vacío")).toBeInTheDocument();

    // Add item
    fireEvent.click(screen.getByText("Add Almendras"));
    expect(captureAnalyticsEvent).toHaveBeenLastCalledWith("add_to_cart", {
      product_id: "p-almendras",
      portion: "1kg",
      quantity: 1,
    });

    // Item rendered
    expect(screen.getByText("Almendras Nonpareil")).toBeInTheDocument();
    expect(screen.getAllByText(/Sucursal Centro/).length).toBeGreaterThan(0);
    expect(screen.getByText("Total Estimado")).toBeInTheDocument();

    // Delivery fulfillment radiogroup is accessible
    expect(
      screen.getByRole("radiogroup", { name: "Modalidad de entrega" })
    ).toBeInTheDocument();
    const pickupRadio = screen.getByRole("radio", { name: /Retiro en mostrador/i });
    const deliveryRadio = screen.getByRole("radio", { name: /Envío a domicilio/i });
    expect(pickupRadio).toHaveAttribute("aria-checked", "true");
    expect(deliveryRadio).toHaveAttribute("aria-checked", "false");

    fireEvent.click(deliveryRadio);
    expect(pickupRadio).toHaveAttribute("aria-checked", "false");
    expect(deliveryRadio).toHaveAttribute("aria-checked", "true");

    // Increase quantity with stepper
    const incrementBtn = screen.getByRole("button", {
      name: "Aumentar cantidad de Almendras Nonpareil",
    });
    fireEvent.click(incrementBtn);
    expect(captureAnalyticsEvent).toHaveBeenLastCalledWith("add_to_cart", {
      product_id: "p-almendras",
      product_name: "Almendras Nonpareil",
      portion: "1kg",
      is_on_sale: false,
      quantity: 1,
    });

    // Quantity should be 2
    expect(screen.getByText("2")).toBeInTheDocument();

    // Type customer name
    const nameInput = screen.getByPlaceholderText("Ingresá tu nombre y apellido");
    fireEvent.change(nameInput, { target: { value: "Carlos Pérez" } });

    // Submit WhatsApp
    const submitBtn = screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/i });
    fireEvent.click(submitBtn);

    expect(openSpy).toHaveBeenCalled();
    const calledUrl = openSpy.mock.calls[0]![0] as string;
    expect(calledUrl).toContain("https://wa.me/5493514210001?text=");
    expect(decodeURIComponent(calledUrl)).toContain("Carlos Pérez");
    expect(decodeURIComponent(calledUrl)).toContain("2x Almendras Nonpareil");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("whatsapp_checkout_clicked", {
      cart_items_count: 2,
      estimated_total: 2900,
      fulfillment: "delivery",
    });

    openSpy.mockRestore();
  });

  it("requires confirmation before clearing the cart", () => {
    function TestCartTrigger() {
      const { addProduct } = useCart();
      return (
        <div>
          <button type="button" onClick={() => addProduct("centro", "p-almendras")}>
            Add Almendras
          </button>
          <CartDrawer
            isOpen={true}
            onClose={vi.fn()}
            branch={mockBranch}
            products={mockProducts}
          />
        </div>
      );
    }

    render(
      <CartProvider>
        <TestCartTrigger />
      </CartProvider>
    );

    fireEvent.click(screen.getByText("Add Almendras"));
    expect(screen.getByText("Almendras Nonpareil")).toBeInTheDocument();

    // First click on Vaciar carrito shows confirmation controls instead of clearing immediately
    fireEvent.click(screen.getByRole("button", { name: "Vaciar carrito" }));
    expect(screen.getByText("Almendras Nonpareil")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Confirmar vaciar carrito" })
    ).toBeInTheDocument();

    // Cancel keeps the cart intact
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("Almendras Nonpareil")).toBeInTheDocument();

    // Click Vaciar again and confirm
    fireEvent.click(screen.getByRole("button", { name: "Vaciar carrito" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar vaciar carrito" }));
    expect(screen.getByText("Tu pedido está vacío")).toBeInTheDocument();
  });

  it("renders all 3 cart items without false alert when active catalog page only contains 1", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const unitProduct: CatalogProduct = {
      id: "p-galletas",
      categoryId: "c-snacks",
      name: "Galletas de Arroz",
      description: null,
      saleUnit: "UNIT",
      imageUrl: null,
      price: 1200,
      promotionalPrice: null,
    };
    const [firstProduct, secondProduct] = mockProducts;
    if (!firstProduct || !secondProduct) throw new Error("Expected mock products");
    const almendras: CatalogProduct = firstProduct;
    const nueces: CatalogProduct = secondProduct;

    function Trigger() {
      const { addProduct } = useCart();
      return (
        <>
          <button
            type="button"
            onClick={() => {
              addProduct("centro", almendras.id, 1, "250g", almendras.name, almendras);
              addProduct("centro", nueces.id, 1, "500g", nueces.name, nueces);
              addProduct("centro", unitProduct.id, 1, undefined, unitProduct.name, unitProduct);
            }}
          >
            Add 3 items
          </button>
          <CartDrawer
            isOpen
            onClose={vi.fn()}
            branch={mockBranch}
            products={[unitProduct]}
            authoritativeProducts={[almendras, nueces, unitProduct]}
            isAuthoritativeLoaded
          />
        </>
      );
    }

    render(
      <CartProvider>
        <Trigger />
      </CartProvider>
    );

    fireEvent.click(screen.getByText("Add 3 items"));

    expect(screen.getByText("Almendras Nonpareil")).toBeInTheDocument();
    expect(screen.getByText("Nueces Mariposa")).toBeInTheDocument();
    expect(screen.getByText("Galletas de Arroz")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/i });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    expect(openSpy).toHaveBeenCalledTimes(1);
    const message = decodeURIComponent(String(openSpy.mock.calls[0]![0]));
    expect(message).toContain("Almendras Nonpareil");
    expect(message).toContain("Nueces Mariposa");
    expect(message).toContain("Galletas de Arroz");
    openSpy.mockRestore();
  });

  it("flags out-of-stock products, disables increment/checkout, and clears alert on removal", () => {
    const unitProduct: CatalogProduct = {
      id: "p-galletas",
      categoryId: "c-snacks",
      name: "Galletas de Arroz",
      description: null,
      saleUnit: "UNIT",
      imageUrl: null,
      price: 1200,
      promotionalPrice: null,
    };
    const almond: CatalogProduct = almondProduct;
    const outOfStockProduct: CatalogProduct = {
      ...almond,
      isOutOfStock: true,
    };

    function Trigger() {
      const { addProduct } = useCart();
      return (
        <>
          <button
            type="button"
            onClick={() => {
              addProduct("centro", almond.id, 1, "250g", almond.name, almond);
              addProduct("centro", unitProduct.id, 1, undefined, unitProduct.name, unitProduct);
            }}
          >
            Add items
          </button>
          <CartDrawer
            isOpen
            onClose={vi.fn()}
            branch={mockBranch}
            products={[unitProduct]}
            authoritativeProducts={[outOfStockProduct, unitProduct]}
            isAuthoritativeLoaded
          />
        </>
      );
    }

    render(
      <CartProvider>
        <Trigger />
      </CartProvider>
    );

    fireEvent.click(screen.getByText("Add items"));
    expect(screen.getByRole("alert")).toHaveTextContent(/sin stock/i);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("cart_checkout_blocked", {
      cart_items_count: 2,
      block_reason: "out_of_stock",
    });
    expect(
      screen.getByRole("button", { name: "Aumentar cantidad de Almendras Nonpareil" })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/i })
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar Almendras Nonpareil" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/i })
    ).toBeEnabled();
  });

  it("renders unavailable/orphaned lines with delete action and clears alert when removed", () => {
    function Trigger() {
      const { addProduct } = useCart();
      return (
        <>
          <button
            type="button"
            onClick={() => {
              addProduct("centro", "p-deleted", 1);
            }}
          >
            Add orphan
          </button>
          <CartDrawer
            isOpen
            onClose={vi.fn()}
            branch={mockBranch}
            products={mockProducts}
            authoritativeProducts={[]}
            isAuthoritativeLoaded
          />
        </>
      );
    }

    render(
      <CartProvider>
        <Trigger />
      </CartProvider>
    );

    fireEvent.click(screen.getByText("Add orphan"));
    expect(screen.getByText("Producto no disponible")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Revisá las cantidades/);

    fireEvent.click(screen.getByRole("button", { name: "Eliminar Producto no disponible" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Tu pedido está vacío")).toBeInTheDocument();
  });

  it("treats combo products with WEIGHT saleUnit and no portion as valid", () => {
    const weightCombo: CatalogProduct = {
      ...almondProduct,
      id: "p-combo",
      name: "Combo Desayuno",
      saleUnit: "WEIGHT",
      isCombo: true,
    };

    function Trigger() {
      const { addProduct } = useCart();
      return (
        <>
          <button
            type="button"
            onClick={() =>
              addProduct("centro", weightCombo.id, 1, undefined, weightCombo.name, weightCombo)
            }
          >
            Add combo
          </button>
          <CartDrawer
            isOpen
            onClose={vi.fn()}
            branch={mockBranch}
            products={[weightCombo]}
          />
        </>
      );
    }

    render(
      <CartProvider>
        <Trigger />
      </CartProvider>
    );

    fireEvent.click(screen.getByText("Add combo"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Enviar Pedido por WhatsApp/i })
    ).toBeEnabled();
  });
});
