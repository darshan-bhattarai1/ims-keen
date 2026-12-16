import { Package } from "lucide-react";
import { Link } from "react-router-dom";
import { apiOrigin } from "./api";
import { money } from "./components";

const idOf = (item) => item?._id || item?.id;

export default function MessageProductCard({ product }) {
  if (!product) return null;
  const productId = idOf(product);
  const image = product.imageUrl || product.images?.[0] || "";
  const imageUrl = image.startsWith("/") ? `${apiOrigin}${image}` : image;
  const content = <>
    {imageUrl ? <img src={imageUrl} alt=""/> : <span className="message-product-card-placeholder"><Package size={18} aria-hidden="true"/></span>}
    <span className="message-product-card-copy">
      <strong>{product.name || "Shared product"}</strong>
      {product.sku && <small>SKU {product.sku}</small>}
      {Number.isFinite(Number(product.sellingPrice)) && <small>{money(product.sellingPrice)}</small>}
    </span>
    <span className="message-product-card-action">{productId ? "View product" : "Product unavailable"}</span>
  </>;

  return productId
    ? <Link className="message-product-card" to={`/products/${productId}`}>{content}</Link>
    : <div className="message-product-card">{content}</div>;
}
