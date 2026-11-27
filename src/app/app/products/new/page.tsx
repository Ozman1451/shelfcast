import { ProductForm } from "@/components/ProductForm";
import { PageHeader } from "@/components/ui";

export default function NewProduct() {
  return (
    <>
      <PageHeader title="New product" sub="Details here pre-fill the YouTube title, description and tags when you schedule a video." />
      <ProductForm />
    </>
  );
}
