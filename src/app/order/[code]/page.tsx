import { OrderFormPage } from "@/components/orders/order-form-page";

export const metadata = {
  title: { absolute: "Order form · Heaven's Leaf Cigars" },
  description: "Wholesale order form for Heaven's Leaf Cigars.",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function OrderByCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <OrderFormPage code={code.toLowerCase()} />;
}
