import { useId, useState } from "react";
import { Package } from "lucide-react";
import { apiOrigin } from "./api";
import { money } from "./components";

const idOf = (item) => item?._id || item?.id;

function imageOf(product) {
  const image = product.imageUrl || product.images?.[0] || "";
  return image.startsWith("/") ? `${apiOrigin}${image}` : image;
}

export default function MessageProductPicker({ products, value, onChange }) {
  const selectedProduct = products.find((product) => String(idOf(product)) === value);
  const searchId = useId();
  const [query, setQuery] = useState("");
  const matches = products.filter((product) => (
    `${product.name || ""} ${product.sku || ""} ${product.brand || ""}`.toLowerCase().includes(query.trim().toLowerCase())
  )).slice(0, 6);

  return <div className="message-product-picker">
    <label htmlFor={searchId}>Search products to attach</label>
    <input id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, brand, or SKU"/>
    {selectedProduct && <div className="message-product-selection">
      {imageOf(selectedProduct)
        ? <img src={imageOf(selectedProduct)} alt=""/>
        : <span className="message-product-image-placeholder"><Package size={18} aria-hidden="true"/></span>}
      <span><strong>{selectedProduct.name}</strong><small>{selectedProduct.sku ? `SKU ${selectedProduct.sku}` : selectedProduct.brand}</small></span>
      <button type="button" onClick={() => onChange("")}>Remove</button>
    </div>}
    {(!selectedProduct || query) && <div className="message-product-results" role="listbox" aria-label="Products">
      {matches.map((product) => (
        <button type="button" role="option" aria-selected={String(idOf(product)) === value} className="message-product-option" key={idOf(product)} onClick={() => { onChange(String(idOf(product))); setQuery(""); }}>
          {imageOf(product)
            ? <img src={imageOf(product)} alt=""/>
            : <span className="message-product-image-placeholder"><Package size={18} aria-hidden="true"/></span>}
          <span><strong>{product.name}</strong><small>{product.brand}{product.sku ? ` · SKU ${product.sku}` : ""}</small></span>
          <small>{money(product.sellingPrice)}</small>
        </button>
      ))}
      {!matches.length && <p className="message-product-no-results">No products match your search.</p>}
      {products.length > matches.length && matches.length === 6 && <small className="message-product-refine">Keep typing to narrow the results.</small>}
    </div>}
  </div>;
}
