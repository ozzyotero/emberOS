import { OrderFormPage } from "@/components/orders/order-form-page";

export const metadata = {
  title: { absolute: "Order form · Heaven's Leaf Cigars" },
  description: "Wholesale order form for Heaven's Leaf Cigars.",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function OrderPage() {
  return <OrderFormPage code={null} />;
}
