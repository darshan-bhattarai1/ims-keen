import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, ClipboardList, CookingPot, Flame, Gauge, Headset, Heart, LayoutGrid, MapPin, MessageCircle, Package, Phone, RotateCcw, Search, Share2, ShieldCheck, ShoppingCart, SlidersHorizontal, Sparkles, Star, Store, UserRound, Utensils, X } from "lucide-react";
import api, { apiOrigin, messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, EmptyState, Spinner, StatusBadge, Toast, money, useToast } from "./components";
import MessageComposer from "./MessageComposer";
import MessageImage from "./MessageImage";
import MessageProductCard from "./MessageProductCard";
import kitchenShowcase from "./kitchen-showcase.svg";

const imageOf = (item) => {
  const image = item?.images?.[0] || item?.imageUrl || item?.image || "";
  return image.startsWith("/") ? `${apiOrigin}${image}` : image;
};
const assetUrl = (image) => image?.startsWith("/") ? `${apiOrigin}${image}` : image || "";
const variantText = (variant) => {
  const label = String(variant?.label || "").trim();
  const attributes = Object.values(variant?.attributes || {}).filter((value) => value !== "" && value != null).map(String);
  return [label, ...attributes.filter((value) => !label.toLowerCase().includes(value.toLowerCase()))].filter(Boolean).join(", ");
};
const cartItems = () => {
  try { return JSON.parse(localStorage.getItem("ims-cart") || "[]"); } catch { return []; }
};
const saveCart = (items, animation) => {
  localStorage.setItem("ims-cart", JSON.stringify(items));
  window.dispatchEvent(new CustomEvent("ims:cart", { detail: animation }));
};
const formatPrice = (value, currency, rates) => {
  const amount = Number(value || 0) * Number(rates?.[currency] || 1);
  return currency === "NPR"
    ? `NPR ${amount.toLocaleString("en-NP", { maximumFractionDigits: 2 })}`
    : new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
};
const isStorefrontProduct = (product) => !String(product?.sku || "").toUpperCase().startsWith("E2E-");
const SUPPORT_DUMMY_PHONE = "+977 9800000000";
const storeFaqs = [
  ["What is NK Gupta Stores?", "NK Gupta Stores is a Pokhara-based kitchenware store serving customers across Nepal."],
  ["Which brands can I find here?", "The store features NK Gold kitchen essentials and Action Flame products for everyday use."],
  ["What product categories are available?", "Browse cookware, gas stoves, kitchen sets, kitchen tools, pressure cookers, and stainless steel products."],
  ["Are prices visible before I sign in?", "Yes. Product prices and active campaign offers are shown to everyone."],
  ["How do I place an order?", "Browse All products, add items to your cart, and continue through checkout. The checkout page shows the payment options currently available."],
  ["How can I view my order history or contact the store?", "Sign in and open Order history to review your orders and delivery status. You can also use this support panel to message our team."],
  ["Are INR and USD prices live exchange rates?", "No. NPR is the base currency, and INR/USD display values use manually managed rates rather than live exchange rates."],
];
let storeConfigurationRequest;
const storefrontDataCache = new Map();
const wishlistRequests = new Map();
const storefrontCacheTtl = 20_000;
const storefrontRequestTimeoutMs = 15_000;

function StoreRetryState({ title, onRetry }) {
  return <section className="store-request-error" role="alert">
    <div><strong>{title}</strong><p>Check your connection and try again.</p></div>
    <Button type="button" variant="secondary" onClick={onRetry}>Try again</Button>
  </section>;
}

function getCachedStorefrontData(key) {
  const cached = storefrontDataCache.get(key);
  return cached?.expiresAt > Date.now() ? cached.value : undefined;
}

function fetchCachedStorefrontData(key, load, ttl = storefrontCacheTtl) {
  const now = Date.now();
  for (const [cachedKey, entry] of storefrontDataCache) {
    if (entry.expiresAt && entry.expiresAt <= now) storefrontDataCache.delete(cachedKey);
  }
  const cached = storefrontDataCache.get(key);
  if (cached?.expiresAt > now) return Promise.resolve(cached.value);
  if (cached?.promise) return cached.promise;

  const promise = load().then((value) => {
    storefrontDataCache.set(key, { value, expiresAt: Date.now() + ttl });
    return value;
  }).catch((reason) => {
    if (storefrontDataCache.get(key)?.promise === promise) storefrontDataCache.delete(key);
    throw reason;
  });
  storefrontDataCache.set(key, { promise });
  return promise;
}

function fetchStoreCategories() {
  return fetchCachedStorefrontData("public:categories", () => api.get("/public/categories", { timeout: storefrontRequestTimeoutMs }).then(({ data }) => data.data || []));
}

function storeProductsCacheKey(endpoint, query) {
  const normalized = Object.fromEntries(Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== "")
    .sort(([left], [right]) => left.localeCompare(right)));
  normalized.page = Number(query.page || 1);
  normalized.sort = query.sort || "newest";
  return `public:${endpoint}:${JSON.stringify(normalized)}`;
}

function fetchStoreProducts(endpoint, query) {
  return fetchCachedStorefrontData(storeProductsCacheKey(endpoint, query), () => api.get(endpoint, { params: query, timeout: storefrontRequestTimeoutMs })
    .then(({ data }) => (data.data || []).filter(isStorefrontProduct)));
}

function fetchStoreConfiguration() {
  if (!storeConfigurationRequest) {
    storeConfigurationRequest = api.get("/public/currency", { timeout: storefrontRequestTimeoutMs })
      .then(({ data }) => data)
      .finally(() => { storeConfigurationRequest = null; });
  }
  return storeConfigurationRequest;
}

function fetchStoreHomeData() {
  return fetchCachedStorefrontData("store:home", () => Promise.all([
    fetchStoreProducts("/public/products", { limit: 100, sort: "newest" }),
    fetchStoreCategories(),
    api.get("/public/campaigns", { timeout: storefrontRequestTimeoutMs }).then(({ data }) => data.data || []),
    fetchStoreProducts("/public/top-sales", { limit: 100 }),
  ]));
}

function storeHomeViewData([products, categories, campaigns, topSales]) {
  const testimonials = [...products, ...topSales]
    .flatMap((product) => product.reviews || [])
    .filter((review, index, reviews) => review.comment && reviews.findIndex((item) => item.comment === review.comment) === index);
  return {
    products: products.slice(0, 8),
    categories,
    campaigns,
    topSales: topSales.slice(0, 4),
    testimonials,
  };
}

function fetchWishlist(userId) {
  const key = String(userId || "current");
  if (!wishlistRequests.has(key)) {
    const request = api.get("/account/wishlist").finally(() => wishlistRequests.delete(key));
    wishlistRequests.set(key, request);
  }
  return wishlistRequests.get(key);
}

function categoryIcon(name) {
  const category = String(name || "").toLowerCase();
  if (category.includes("gas") || category.includes("stove")) return Flame;
  if (category.includes("pressure")) return Gauge;
  if (category.includes("steel")) return Sparkles;
  if (category.includes("tool")) return Utensils;
  if (category.includes("set")) return Package;
  return CookingPot;
}

function RatingStars({ value, label = "Rating" }) {
  const rating = Math.max(0, Math.min(5, Math.round(Number(value || 0))));
  return <span className="store-rating-stars" role="img" aria-label={`${rating} out of 5 ${label.toLowerCase()} stars`}>
    {Array.from({ length: 5 }, (_, index) => <Star key={index} size={14} fill={index < rating ? "currentColor" : "none"} aria-hidden="true"/>)}
  </span>;
}

function ProductRating({ product }) {
  const average = Number(product.reviews?.averageRating ?? product.averageRating ?? product.rating ?? 0);
  const count = Number(product.reviews?.count ?? product.reviewCount ?? 0);
  if (count < 1) return <span className="store-product-rating-empty"><Star size={12} aria-hidden="true"/>No reviews yet</span>;
  return <span className="store-product-rating">
    <RatingStars value={average} label="average customer rating"/>
    <b>{average.toFixed(1)}</b><small>({count})</small>
  </span>;
}

function displaySpecValue(value) {
  if (Array.isArray(value)) return value.join(", ");
  if (value && typeof value === "object") return Object.entries(value).filter(([, entry]) => entry !== "" && entry != null).map(([key, entry]) => `${key}: ${Array.isArray(entry) ? entry.join(", ") : entry}`).join(", ");
  return String(value ?? "");
}

function ProductCard({ product, currency, rates }) {
  const { user } = useAuth();
  const { wishlistIds, wishlistReady, toggleWishlist } = useStoreContext();
  const navigate = useNavigate();
  const { toast, notify, dismiss } = useToast();
  const [added, setAdded] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const addedTimer = useRef(null);
  const variant = product.variants?.[0];
  const shareUrl = new URL(`/products/${product.id}`, window.location.origin).href;
  const stockLabel = variant?.stockLabel || product.stockLabel;
  const isOutOfStock = stockLabel === "out of stock" && product.availabilityStatus !== "pre-order";
  const isFavorited = wishlistIds.has(String(product.id));
  useEffect(() => () => window.clearTimeout(addedTimer.current), []);
  function add(event) {
    event.preventDefault();
    if (isOutOfStock) {
      notify("This product is currently unavailable", "error");
      return;
    }
    if (!user) {
      navigate("/login", { state: { from: `${window.location.pathname}${window.location.search}` } });
      return;
    }
    const cart = cartItems();
    const variantId = variant?.id || variant?._id;
    const index = cart.findIndex((item) => String(item.productId || item.id || item._id) === String(product.id) && String(item.variantId || "") === String(variantId || ""));
    if (index >= 0) {
      if (cart[index].quantity >= 50) {
        notify("You can add up to 50 of this product variant", "error");
        return;
      }
      cart[index].quantity += 1;
    }
    else cart.push({
      ...product,
      ...(variant || {}),
      productId: product.id,
      variantId,
      variantLabel: variantText(variant),
      variantAttributes: variant?.attributes || {},
      price: variant?.price ?? product.sellingPrice,
      sellingPrice: variant?.price ?? product.sellingPrice,
      stockLabel,
      quantity: 1,
    });
    saveCart(cart, { source: event.currentTarget, image: variant?.image || imageOf(product) });
    setAdded(true);
    window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => setAdded(false), 2500);
  }
  async function toggleFavorite() {
    if (!user) {
      navigate("/login", { state: { from: `${window.location.pathname}${window.location.search}` } });
      return;
    }
    if (user.role !== "customer") {
      notify("Favorites are available to customer accounts", "error");
      return;
    }
    setFavoriteBusy(true);
    try {
      const saved = await toggleWishlist(product.id);
      if (saved !== null) notify(saved ? "Added to your favorites" : "Removed from your favorites", "success");
    } catch (reason) {
      notify(messageOf(reason), "error");
    } finally {
      setFavoriteBusy(false);
    }
  }
  function share() {
    if (typeof navigator.share !== "function") return;
    void navigator.share({ title: product.name, url: shareUrl }).catch((reason) => {
      if (reason?.name !== "AbortError") console.error("Product sharing failed", reason);
    });
  }
  return <article className="store-product" onClick={(event) => {
    if (event.target.closest("a, button")) return;
    navigate(`/products/${product.id}`);
  }}>
    <Link to={`/products/${product.id}`} className="store-product-image">
      {imageOf(product) ? <img src={imageOf(product)} alt={product.name} loading="lazy"/> : <Flame size={38}/>}
    </Link>
    <div className="store-product-quick-actions">
      <button type="button" className={`store-product-icon-action${isFavorited ? " is-favorited" : ""}`} onClick={toggleFavorite} disabled={favoriteBusy || (user?.role === "customer" && !wishlistReady)} aria-label={isFavorited ? `Remove ${product.name} from favorites` : `Add ${product.name} to favorites`} aria-pressed={isFavorited}>
        <Heart size={16} fill={isFavorited ? "currentColor" : "none"} aria-hidden="true"/>
      </button>
      <button type="button" className="store-product-icon-action" onClick={share} aria-label={`Share ${product.name}`}>
        <Share2 size={16} aria-hidden="true"/>
      </button>
    </div>
    <div className="store-product-body">
      <div className="store-product-brand">{product.brand || "NK Gupta Stores"} <span>·</span> {product.category?.name || "Kitchenware"}</div>
      <Link to={`/products/${product.id}`} className="store-product-title">{product.name}</Link>
      <Link to={`/products/${product.id}`} className="store-product-info-link" aria-label={`View rating and price for ${product.name}`}>
        <ProductRating product={product}/>
        <div className="store-price-row"><strong>{formatPrice(product.sellingPrice, currency, rates)}</strong>{product.discountPercent > 0 && <span className="store-discount">{product.discountPercent}% off</span>}</div>
      </Link>
      <div className="store-product-bottom">
        <Link to={`/products/${product.id}`} className="store-product-status-link" aria-label={`View ${product.name} product details: ${product.availabilityStatus === "pre-order" ? "pre-order" : product.stockLabel}`}>
          <StatusBadge value={product.availabilityStatus === "pre-order" ? "pre-order" : product.stockLabel}/>
        </Link>
        <Button onClick={add} disabled={isOutOfStock}>{user ? "Add to cart" : "Sign in to add"}</Button>
      </div>
      <small className={`store-add-confirmation${added ? " is-visible" : ""}`} role="status" aria-live="polite">{added ? "Added to cart" : ""}</small>
    </div>
    <Toast toast={toast} dismiss={dismiss}/>
  </article>;
}

export function StoreLayout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [currency, setCurrency] = useState(user?.currencyPreference || localStorage.getItem("ims-currency") || "NPR");
  const [storeName, setStoreName] = useState("NK Gupta Stores");
  const [rates, setRates] = useState({ NPR: 1, INR: 0.625, USD: 0.0071 });
  const [advertisements, setAdvertisements] = useState([]);
  const [sponsoredAds, setSponsoredAds] = useState([]);
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(() => cartItems().reduce((sum, item) => sum + Number(item.quantity || 0), 0));
  const [wishlistIds, setWishlistIds] = useState(() => new Set());
  const [wishlistReady, setWishlistReady] = useState(false);
  const [error, setError] = useState("");
  const floatingCartDock = useRef(null);
  const accountTab = new URLSearchParams(location.search).get("tab") || "";
  const search = new URLSearchParams(location.search).get("search") || "";
  const bottomLinks = {
    forYou: location.pathname === "/home",
    categories: location.pathname === "/categories" || location.pathname === "/products" || location.pathname.startsWith("/products/") || location.pathname.startsWith("/collections/") || location.pathname.startsWith("/brands/"),
    messages: location.pathname === "/account" && accountTab === "messages",
    cart: location.pathname === "/cart",
    account: location.pathname === "/account" && accountTab !== "messages",
  };
  const isCartShortcutVisible = count > 0 && ["/home", "/products", "/categories"].includes(location.pathname);
  const accountHref = user?.role === "admin" ? "/admin" : user ? "/account" : "/login";
  const accountIsActive = bottomLinks.account || (user?.role === "admin" && location.pathname.startsWith("/admin"));
  const messagesHref = user?.role === "admin" ? "/admin/store-tools" : user ? "/account?tab=messages" : "/login";
  useEffect(() => setQuery(search), [search]);
  useEffect(() => {
    let active = true;
    if (user?.role !== "customer" || location.pathname === "/account") {
      setWishlistIds(new Set());
      setWishlistReady(true);
      return () => { active = false; };
    }
    setWishlistReady(false);
    fetchWishlist(user?.id || user?._id).then(({ data }) => {
      if (!active) return;
      const rows = data?.data?.data || data?.data || [];
      setWishlistIds(new Set((Array.isArray(rows) ? rows : []).map((item) => String(item.id || item._id))));
    }).catch((reason) => {
      if (active) setError(messageOf(reason));
    }).finally(() => {
      if (active) setWishlistReady(true);
    });
    return () => { active = false; };
  }, [location.pathname, user?.id, user?._id, user?.role]);
  useEffect(() => {
    fetchStoreConfiguration().then((data) => {
      setRates(data.data || data);
      setStoreName(data.companyName || "NK Gupta Stores");
      setAdvertisements(data.advertisements || (data.advertisement ? [data.advertisement] : []));
      setSponsoredAds(Array.isArray(data.sponsoredAds) ? data.sponsoredAds : []);
    }).catch((reason) => setError(messageOf(reason)));
    const update = (event) => {
      setCount(cartItems().reduce((sum, item) => sum + Number(item.quantity || 0), 0));
      const { source, image } = event.detail || {};
      const target = floatingCartDock.current;
      if (!source || !target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const sourceRect = source.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const size = 44;
      const startX = sourceRect.left + sourceRect.width / 2 - size / 2;
      const startY = sourceRect.top + sourceRect.height / 2 - size / 2;
      const deltaX = targetRect.left + targetRect.width / 2 - (startX + size / 2);
      const deltaY = targetRect.top + targetRect.height / 2 - (startY + size / 2);
      const flyer = document.createElement("div");
      flyer.className = "store-cart-flight";
      flyer.style.left = `${startX}px`;
      flyer.style.top = `${startY}px`;
      if (image) {
        const thumbnail = document.createElement("img");
        thumbnail.src = image;
        thumbnail.alt = "";
        flyer.append(thumbnail);
      } else {
        flyer.textContent = "NK";
      }
      document.body.append(flyer);
      const animation = flyer.animate([
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
        { transform: `translate(${deltaX}px, ${deltaY}px) scale(.25)`, opacity: 0.25 }
      ], { duration: 1600, easing: "cubic-bezier(.42,0,.58,1)" });
      animation.onfinish = () => flyer.remove();
      animation.oncancel = () => flyer.remove();
    };
    window.addEventListener("ims:cart", update);
    return () => window.removeEventListener("ims:cart", update);
  }, []);
  function changeCurrency(value) {
    setCurrency(value);
    localStorage.setItem("ims-currency", value);
    if (user?.role === "customer") api.put("/account/settings/currency", { currencyPreference: value }).catch((reason) => setError(messageOf(reason)));
  }
  async function toggleWishlist(productId) {
    if (!user) {
      navigate("/login", { state: { from: `${location.pathname}${location.search}` } });
      return null;
    }
    if (user.role !== "customer") throw new Error("Favorites are available to customer accounts");
    const id = String(productId);
    const wasSaved = wishlistIds.has(id);
    setWishlistIds((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(id);
      else next.add(id);
      return next;
    });
    try {
      if (wasSaved) await api.delete(`/account/wishlist/${id}`);
      else await api.post("/account/wishlist", { productId: id });
      return !wasSaved;
    } catch (reason) {
      setWishlistIds((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(id);
        else next.delete(id);
        return next;
      });
      throw reason;
    }
  }
  const storeContext = {
    currency,
    rates,
    setCurrency: changeCurrency,
    advertisements,
    sponsoredAds,
    wishlistIds,
    wishlistReady,
    toggleWishlist,
  };
  return <div className="store-shell">
    <header className="store-header">
      <Link to="/home" className="store-logo" aria-label={`${storeName} For You`}><span className="store-logo-mark">NK</span><span><b>{storeName}</b><small>Kitchenware · Pokhara, Nepal</small></span></Link>
      <div className="store-search-column">
        <form className="store-search" onSubmit={(event) => { event.preventDefault(); navigate(`/products?search=${encodeURIComponent(query.trim())}`); }}>
          <Search size={17}/><input aria-label="Search products" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products, brands and categories"/><button type="submit">Search</button>
        </form>
      </div>
      <div className="store-header-actions">
        <label className="currency-select"><span className="sr-only">Currency</span><select aria-label="Currency" value={currency} onChange={(event) => changeCurrency(event.target.value)}><option value="NPR">NPR</option><option value="INR">INR</option><option value="USD">USD</option></select></label>
        {!user && <div className="store-auth-links"><Link to="/login">Sign in</Link><Link to="/register">Create account</Link></div>}
        <Link to="/cart" className={`store-header-cart${bottomLinks.cart ? " active" : ""}`} aria-label={count > 0 ? `Cart, ${count} items` : "Cart"} title="Cart">
          <ShoppingCart size={21} aria-hidden="true"/>
          {count > 0 && <b aria-hidden="true">{count > 99 ? "99+" : count}</b>}
        </Link>
        {user && <Link to={accountHref} className={`store-header-account${accountIsActive ? " active" : ""}`} aria-current={accountIsActive ? "page" : undefined}>
          <UserRound size={17} aria-hidden="true"/><span>Account</span>
        </Link>}
      </div>
    </header>
    <nav className="store-nav" aria-label="Store navigation">
      <div className="store-nav-links">
        <NavLink to="/home" end className="store-bottom-duplicate-link">For You</NavLink>
        <NavLink to="/products">Shop All</NavLink>
        <NavLink to="/categories" end className="store-bottom-duplicate-link">Categories</NavLink>
        <Link to={messagesHref} className={`store-desktop-nav-link${bottomLinks.messages || (user?.role === "admin" && location.pathname === "/admin/store-tools") ? " active" : ""}`}>Messages</Link>
        <NavLink to="/my-orders" className={({ isActive }) => `store-order-history-link${isActive ? " active" : ""}`}><ClipboardList size={15} aria-hidden="true"/><span>Order history</span></NavLink>
      </div>
      <NavLink to="/about" className={({ isActive }) => `store-nav-about${isActive ? " active" : ""}`}>About {storeName}</NavLink>
    </nav>
    <nav className="store-bottom-nav" aria-label="Store shortcuts">
      <Link to="/home" className={bottomLinks.forYou ? "is-active" : ""} aria-current={bottomLinks.forYou ? "page" : undefined}><Sparkles size={21} aria-hidden="true"/><span>For You</span></Link>
      <Link to="/categories" className={location.pathname === "/categories" || bottomLinks.categories ? "is-active" : ""} aria-current={location.pathname === "/categories" || bottomLinks.categories ? "page" : undefined}><LayoutGrid size={21} aria-hidden="true"/><span>Categories</span></Link>
      <Link to={messagesHref} className={bottomLinks.messages ? "is-active" : ""} aria-current={bottomLinks.messages ? "page" : undefined}><MessageCircle size={21} aria-hidden="true"/><span>Messages</span></Link>
      <Link to="/cart" className={`store-bottom-cart${bottomLinks.cart ? " is-active" : ""}`} aria-current={bottomLinks.cart ? "page" : undefined}><ShoppingCart size={21} aria-hidden="true"/><span>Cart</span>{count > 0 && <b aria-label={`${count} items in cart`}>{count > 99 ? "99+" : count}</b>}</Link>
      {user && <Link to={accountHref} className={bottomLinks.account ? "is-active" : ""} aria-current={bottomLinks.account ? "page" : undefined}><UserRound size={21} aria-hidden="true"/><span>Account</span></Link>}
    </nav>
    {error && <div className="store-error" role="status">{error}</div>}
    <main className="store-main"><Outlet context={storeContext}/></main>
    <Link ref={floatingCartDock} to="/cart" className={`store-floating-cart${isCartShortcutVisible ? " is-visible" : ""}`} aria-label={`View cart, ${count} ${count === 1 ? "item" : "items"}`} aria-hidden={!isCartShortcutVisible} tabIndex={isCartShortcutVisible ? 0 : -1}>
      <ShoppingCart size={19} aria-hidden="true"/>
      <span>View cart</span>
      <b>{count > 99 ? "99+" : count}</b>
    </Link>
    <footer className="store-footer">
      <div className="store-footer-main">
        <section className="store-footer-brand">
          <div className="store-footer-brand-lockup"><span className="store-logo-mark">NK</span><span><b>NK Gupta Stores</b><small>Kitchenware · Pokhara, Nepal</small></span></div>
          <p>Genuine kitchen essentials from NK Gold and Action Flame, with convenient delivery in Pokhara, easy returns and secure checkout.</p>
          <Link className="store-footer-cta" to="/products">Explore products <ArrowRight size={15}/></Link>
        </section>
        <nav className="store-footer-column" aria-label="Shop categories">
          <h2>Shop categories</h2>
          <Link to="/products?category=cookware">Cookware</Link>
          <Link to="/products?category=gas-stoves">Gas stoves</Link>
          <Link to="/products?category=kitchen-sets">Kitchen sets</Link>
          <Link to="/products?category=kitchen-tools">Kitchen tools</Link>
          <Link to="/products?category=pressure-cookers">Pressure cookers</Link>
          <Link to="/products?category=stainless-steel">Stainless steel</Link>
        </nav>
        <nav className="store-footer-column" aria-label="Customer support">
          <h2>Support center</h2>
          <Link to="/my-orders">Order history</Link>
          <Link to="/account?tab=returns">Returns &amp; refunds</Link>
          <Link to="/about">FAQs</Link>
          <Link to="/account?tab=messages">Message our team</Link>
        </nav>
        <section className="store-footer-contact">
          <h2>Contact us</h2>
          <p>Customer service</p>
          <Link to="/account?tab=messages">Contact the store team <ArrowRight size={14}/></Link>
          <p>Based in</p>
          <b>Pokhara, Nepal</b>
          <div className="store-footer-contact-details">
            <div><span>Hours</span><b>Sun–Fri, 09:00–18:00</b></div>
            <div><span>Support</span><b>Message us in your account</b></div>
          </div>
          <div className="store-footer-socials" aria-label="Social media profiles">
            <span className="store-footer-social-label">Follow NK Gupta Stores</span>
            <div>
              <span className="store-footer-social-icon facebook" role="img" aria-label="Facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.7 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.6 1.6-1.6h1.6V3.8c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.2V10H7.4v3h2.8v8z"/></svg></span>
              <span className="store-footer-social-icon instagram" role="img" aria-label="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="17.6" cy="6.7" r="1.2" fill="currentColor"/></svg></span>
              <span className="store-footer-social-icon tiktok" role="img" aria-label="TikTok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 4v10.2a4.8 4.8 0 1 1-4-4.7" fill="none" stroke="#25f4ee" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round"/><path d="M16.7 4.2c.5 2.1 1.8 3.4 3.6 3.8" fill="none" stroke="#fe2c55" strokeWidth="3" strokeLinecap="round"/><path d="M16.1 3.5v10.1a4.8 4.8 0 1 1-4-4.7" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M16.7 4.2c.5 2.1 1.8 3.4 3.6 3.8" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"/></svg></span>
              <span className="store-footer-social-icon youtube" role="img" aria-label="YouTube"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6.5 8 5.5-8 5.5z" fill="#fff"/></svg></span>
            </div>
          </div>
        </section>
      </div>
      <div className="store-footer-bottom">
        <span>© {new Date().getFullYear()} NK Gupta Stores · Kitchen essentials for every home</span>
        <div><Link to="/about">About &amp; FAQs</Link><Link to="/privacy-policy">Privacy Policy</Link><Link to="/terms-and-conditions">Terms and Conditions</Link><Link to="/my-orders">Order history</Link></div>
      </div>
    </footer>
  </div>;
}

export function StoreSupportWidget() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [storeName, setStoreName] = useState("NK Gupta Stores");
  const [supportPhone, setSupportPhone] = useState("");
  const [businessHours, setBusinessHours] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportView, setSupportView] = useState("chat");
  const [supportThread, setSupportThread] = useState(null);
  const [supportProducts, setSupportProducts] = useState([]);
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportError, setSupportError] = useState("");
  const [configurationError, setConfigurationError] = useState("");
  const [supportLauncherTop, setSupportLauncherTop] = useState(null);
  const supportLauncherDrag = useRef(null);
  const suppressSupportLauncherClick = useRef(false);
  const displaySupportPhone = supportPhone.replace(/\D/g, "").length >= 8 ? supportPhone : SUPPORT_DUMMY_PHONE;
  const supportPhoneHref = `tel:${displaySupportPhone.replace(/[^\d+]/g, "")}`;

  function getMaximumLauncherTop(launcher) {
    const cart = document.querySelector(".store-floating-cart.is-visible");
    const cartIsVisible = cart && cart.getClientRects().length > 0;
    const bottomLimit = cartIsVisible
      ? cart.getBoundingClientRect().top - launcher.offsetHeight - 10
      : window.innerHeight - launcher.offsetHeight - 12;
    return Math.max(12, bottomLimit);
  }

  useEffect(() => {
    let frame;
    const clampLauncherPosition = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const launcher = document.querySelector(".store-support-launcher");
        if (!launcher) return;
        if (window.matchMedia("(max-width: 680px)").matches) {
          setSupportLauncherTop(null);
          return;
        }
        const maximumTop = getMaximumLauncherTop(launcher);
        setSupportLauncherTop((current) => current === null ? maximumTop : Math.min(current, maximumTop));
      });
    };
    clampLauncherPosition();
    window.addEventListener("resize", clampLauncherPosition);
    window.addEventListener("ims:cart", clampLauncherPosition);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", clampLauncherPosition);
      window.removeEventListener("ims:cart", clampLauncherPosition);
    };
  }, [location.pathname]);

  useEffect(() => {
    fetchStoreConfiguration().then((data) => {
      setStoreName(data.companyName || "NK Gupta Stores");
      setSupportPhone(data.supportPhone || "");
      setBusinessHours(data.businessHours || "");
    }).catch((reason) => setConfigurationError(messageOf(reason)));
  }, []);

  useEffect(() => {
    if (!supportOpen || user?.role !== "customer") return undefined;
    let active = true;
    setSupportLoading(true);
    setSupportError("");
    const loadSupportData = async () => {
      const [threadResult, productsResult] = await Promise.allSettled([
        api.get("/account/messages"),
        api.get("/public/products", { params: { limit: 100, sort: "name" } }),
      ]);
      if (!active) return;
      if (threadResult.status === "fulfilled") setSupportThread(threadResult.value.data?.data || null);
      else setSupportError(messageOf(threadResult.reason));
      if (productsResult.status === "fulfilled") setSupportProducts(productsResult.value.data?.data || []);
      else if (threadResult.status === "fulfilled") setSupportError(messageOf(productsResult.reason));
      setSupportLoading(false);
    };
    void loadSupportData();
    return () => { active = false; };
  }, [supportOpen, user?.id, user?._id, user?.role]);

  async function sendSupportMessage(message) {
    setSupportError("");
    const { data } = await api.post("/account/messages", message);
    setSupportThread(data?.data || null);
  }

  function startSupportLauncherDrag(event) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    supportLauncherDrag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTop: rect.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveSupportLauncher(event) {
    const drag = supportLauncherDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(deltaY) < 4) return;
    drag.moved = true;
    const maximumTop = getMaximumLauncherTop(event.currentTarget);
    setSupportLauncherTop(Math.max(12, Math.min(maximumTop, drag.startTop + deltaY)));
  }

  function endSupportLauncherDrag(event) {
    const drag = supportLauncherDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    supportLauncherDrag.current = null;
    if (drag.moved) {
      suppressSupportLauncherClick.current = true;
      window.setTimeout(() => { suppressSupportLauncherClick.current = false; }, 0);
    }
  }

  function moveSupportLauncherByKey(event) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const maximumTop = getMaximumLauncherTop(event.currentTarget);
    const nextTop = rect.top + (event.key === "ArrowUp" ? -24 : 24);
    setSupportLauncherTop(Math.max(12, Math.min(maximumTop, nextTop)));
  }

  function toggleSupportLauncher() {
    if (suppressSupportLauncherClick.current) {
      suppressSupportLauncherClick.current = false;
      return;
    }
    setSupportOpen((open) => !open);
  }

  return <>
    {supportOpen && <section className="store-support-panel" role="dialog" aria-label="Contact support">
      <header className="store-support-panel-header">
        <Headset size={21} aria-hidden="true"/>
        <div><b>SUPPORT</b><span>{storeName} customer care</span></div>
        <a className="store-support-call-button" href={supportPhoneHref}><Phone size={14} aria-hidden="true"/>Call</a>
        <button type="button" className="store-support-close" onClick={() => setSupportOpen(false)} aria-label="Close support"><X size={20}/></button>
      </header>
      <a className="store-support-phone" href={supportPhoneHref}><Phone size={15} aria-hidden="true"/><span>Prefer to call? <b>{displaySupportPhone}</b></span></a>
      {configurationError && <p className="store-support-error" role="alert">{configurationError}</p>}
      <div className="store-support-tabs" role="tablist" aria-label="Support options">
        <button type="button" role="tab" aria-selected={supportView === "chat"} onClick={() => setSupportView("chat")}>Chat</button>
        <button type="button" role="tab" aria-selected={supportView === "faq"} onClick={() => setSupportView("faq")}>FAQs</button>
      </div>
      {supportView === "faq"
        ? <div className="store-support-faqs" role="tabpanel">
          {storeFaqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        </div>
        : <div className="store-support-chat" role="tabpanel">
          {user?.role === "customer" ? <>
            <div className="store-support-messages" aria-live="polite">
              {supportLoading && <span className="store-support-muted">Loading your conversation…</span>}
              {!supportLoading && !supportThread?.messages?.length && <span className="store-support-muted">Ask us about a product, order, delivery, or return.</span>}
              {supportThread?.messages?.map((message, index) => <article className={`store-support-message ${message.role === "admin" ? "from-store" : "from-customer"}`} key={message._id || `${message.createdAt}-${index}`}>
                <b>{message.role === "admin" ? storeName : "You"}</b><p>{message.body}</p>
                {message.product && <MessageProductCard product={message.product}/>}
                {message.imageUrl && <MessageImage imageUrl={message.imageUrl}/>}
                {message.createdAt && <small>{new Date(message.createdAt).toLocaleString()}</small>}
              </article>)}
            </div>
            {supportError && <p className="store-support-error" role="alert">{supportError}</p>}
            <MessageComposer products={supportProducts} busy={supportLoading} onSend={sendSupportMessage} onError={(message) => setSupportError(message)} placeholder="Write a message..." submitLabel="Send"/>
          </> : <div className="store-support-panel-content">
            <span className="store-support-signin-icon"><MessageCircle size={28} aria-hidden="true"/></span>
            <h2>Sign in to chat with support</h2>
            <p>Sign in to your account to start a conversation with our support team.</p>
            <Button type="button" onClick={() => { setSupportOpen(false); navigate("/login", { state: { from: `${location.pathname}${location.search}` } }); }}>Sign in</Button>
          </div>}
        </div>}
      {businessHours && <small className="store-support-hours">Support hours: {businessHours}</small>}
    </section>}
    <button
      type="button"
      className={`store-support-launcher${supportOpen ? " is-open" : ""}`}
      style={supportLauncherTop === null ? undefined : { top: `${supportLauncherTop}px`, bottom: "auto" }}
      onPointerDown={startSupportLauncherDrag}
      onPointerMove={moveSupportLauncher}
      onPointerUp={endSupportLauncherDrag}
      onPointerCancel={endSupportLauncherDrag}
      onKeyDown={moveSupportLauncherByKey}
      onClick={toggleSupportLauncher}
      aria-label={supportOpen ? "Close support chat" : "Contact support"}
      aria-expanded={supportOpen}
      aria-keyshortcuts="ArrowUp ArrowDown"
      title="Drag vertically to reposition"
    >
      {supportOpen ? <X size={22} aria-hidden="true"/> : <Headset size={22} aria-hidden="true"/>}
    </button>
  </>;
}

function useStoreContext() {
  return useOutletContext() || { currency: "NPR", rates: { NPR: 1 }, advertisements: [], sponsoredAds: [], wishlistIds: new Set(), wishlistReady: true, toggleWishlist: async () => null };
}

export function StoreHome() {
  const { currency, rates, advertisements, sponsoredAds } = useStoreContext();
  const cachedHomeData = getCachedStorefrontData("store:home");
  const [data, setData] = useState(() => cachedHomeData ? storeHomeViewData(cachedHomeData) : null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(cachedHomeData === undefined);
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    if (!data) setLoading(true);
    fetchStoreHomeData().then((homeData) => {
      if (!active) return;
      setData(storeHomeViewData(homeData));
    }).catch((reason) => {
      if (!active) return;
      setError("We couldn't load the store right now.");
      console.error("Unable to load storefront home data:", reason);
    })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retryCount]);
  const featured = data?.products?.[0];
  const sponsoredProducts = advertisements.filter(isStorefrontProduct).slice(0, 4);
  const visibleSponsoredAds = sponsoredAds.filter((ad) => ad.imageUrl).slice(0, 8);
  if (loading && !data) return <Spinner label="Loading the store..."/>;
  if (error && !data) return <StoreRetryState title={error} onRetry={() => setRetryCount((count) => count + 1)}/>;
  return <div className="store-home-page">
    {error && <StoreRetryState title={error} onRetry={() => setRetryCount((count) => count + 1)}/>}
    <section className="store-hero">
      <div className="store-hero-copy"><span className="store-eyebrow">GOOD TO COOK, EVERY DAY</span><h1>Make every meal feel like home.</h1><p>Explore thoughtfully selected cookware and kitchen essentials from NK Gold and Action Flame, with convenient delivery across Pokhara.</p><div className="store-hero-actions"><Link to="/products" className="store-primary-link">Shop kitchen essentials <ArrowRight size={17}/></Link><Link to="/categories" className="store-hero-secondary-link">Explore categories</Link></div><div className="store-proof"><span><b>2</b> trusted brands</span><span><b>Pokhara</b> local delivery</span><span><b>NPR</b> clear prices</span></div></div>
      <div className="store-hero-art"><img src={kitchenShowcase} alt="Illustration of a cooking pot, pan and saucepan"/><div className="store-hero-float"><small>FEATURED THIS WEEK</small><b>{featured?.name || "Kitchenware for your home"}</b>{featured && <span>{formatPrice(featured.sellingPrice, currency, rates)}</span>}</div></div>
    </section>
    <section className="store-section store-category-section" id="store-categories"><div className="store-section-heading"><div><span className="store-eyebrow">EXPLORE THE RANGE</span><h2>Shop by category</h2></div><Link to="/categories">View all <ArrowRight size={15}/></Link></div><div className="store-categories">{data.categories.map((category) => { const Icon = categoryIcon(category.name); return <Link key={category.id} to={`/products?category=${encodeURIComponent(category.slug)}`} className="store-category"><span><Icon size={22} strokeWidth={1.8} aria-hidden="true"/></span><b>{category.name}</b></Link>; })}</div></section>
    {data.campaigns.length > 0 && <section className="store-section"><div className="store-section-heading"><div><span className="store-eyebrow">LIMITED-TIME OFFERS</span><h2>Current offers</h2></div><Link to="/campaigns">All offers <ArrowRight size={15}/></Link></div><div className="store-campaigns">{data.campaigns.slice(0, 2).map((campaign) => <Link to="/campaigns" className="store-campaign" key={campaign.id}>{campaign.bannerImage && <img src={campaign.bannerImage.startsWith("/") ? `${apiOrigin}${campaign.bannerImage}` : campaign.bannerImage} alt=""/>}<div><small>STORE OFFER</small><h3>{campaign.title}</h3>{campaign.percentDiscount > 0 && <b>Save {campaign.percentDiscount}% on selected products</b>}</div></Link>)}</div></section>}
    {visibleSponsoredAds.length > 0 && <section className="store-section store-sponsored-section" aria-label="Sponsored"><div className="store-section-heading"><div><span className="store-eyebrow">SPONSORED</span><h2>From our partners</h2></div></div><div className="store-sponsored-ad-list">{visibleSponsoredAds.map((ad, index) => {
      const destination = ad.linkUrl || "/products";
      const content = <><span className="store-sponsored-ad-image"><img src={assetUrl(ad.imageUrl)} alt=""/></span><span className="store-sponsored-ad-copy"><small>SPONSORED</small><b>{ad.title}</b>{ad.description && <span>{ad.description}</span>}<strong>Explore <ArrowRight size={15}/></strong></span></>;
      return /^https:\/\//i.test(destination)
        ? <a href={destination} target="_blank" rel="noopener noreferrer" className="store-sponsored-ad-card" key={ad.id || `${ad.title}-${index}`}>{content}</a>
        : <Link to={destination.startsWith("/") && !destination.startsWith("//") ? destination : "/products"} className="store-sponsored-ad-card" key={ad.id || `${ad.title}-${index}`}>{content}</Link>;
    })}</div></section>}
    <ProductShelf title="Recently added" eyebrow="NEW IN STORE" products={data.products} currency={currency} rates={rates}/>
    <ProductShelf title="Top sellers" eyebrow="CUSTOMER FAVOURITES" products={data.topSales} currency={currency} rates={rates}/>
    {sponsoredProducts.length > 0 && <section className="store-section store-sponsored-section" aria-label="Featured products"><div className="store-section-heading"><div><span className="store-eyebrow">SHOP HIGHLIGHTS</span><h2>Featured products</h2></div><Link to="/products">See all <ArrowRight size={15}/></Link></div><div className="store-sponsored-list">{sponsoredProducts.map((product) => <Link to={`/products/${product.id}`} className="store-sponsored-card" key={product.id}><span className="store-sponsored-image">{imageOf(product) && <img src={imageOf(product)} alt=""/>}</span><span className="store-sponsored-copy"><small>FEATURED · {product.brand || "NK Gupta Stores"}</small><b>{product.name}</b><span>{product.category?.name || "Kitchen essentials"}</span><strong>{formatPrice(product.sellingPrice, currency, rates)} <ArrowRight size={15}/></strong></span></Link>)}</div></section>}
    <section className="store-brand-banners"><Link to="/brands/nk-gold"><span className="store-eyebrow">TRUSTED QUALITY</span><h2>NK Gold</h2><p>Reliable kitchen essentials with a golden standard of quality.</p><b>Shop NK Gold <ArrowRight size={15}/></b></Link><Link to="/brands/action-flame"><span className="store-eyebrow">MADE FOR EVERYDAY</span><h2>Action Flame</h2><p>Practical cookware made for everyday performance.</p><b>Shop Action Flame <ArrowRight size={15}/></b></Link></section>
    <section className="store-section store-trust-section"><div className="store-section-heading"><div><span className="store-eyebrow">THE NK GUPTA PROMISE</span><h2>Why shop with us</h2><p>Everyday essentials, backed by local service.</p></div></div><div className="store-trust-grid">
      <article><span className="store-trust-icon"><BadgeCheck size={23} aria-hidden="true"/></span><div><h3>Genuine products</h3><p>Quality kitchenware from NK Gold and Action Flame.</p></div></article>
      <article><span className="store-trust-icon"><MapPin size={23} aria-hidden="true"/></span><div><h3>Pokhara delivery</h3><p>Local delivery arranged by our store team.</p></div></article>
      <article><span className="store-trust-icon"><RotateCcw size={23} aria-hidden="true"/></span><div><h3>Easy returns</h3><p>Get help from our team if something is not right.</p></div></article>
      <article><span className="store-trust-icon"><ShieldCheck size={23} aria-hidden="true"/></span><div><h3>Secure checkout</h3><p>Your order details are handled with care.</p></div></article>
    </div></section>
    {data.testimonials.length > 0 && <section className="store-section store-testimonials"><div className="store-section-heading"><div><span className="store-eyebrow">CUSTOMER EXPERIENCES</span><h2>Kind words from our customers</h2></div></div><div className="store-testimonial-grid">{data.testimonials.slice(0, 3).map((review, index) => <article key={`${review.createdAt || ""}-${index}`}><RatingStars value={review.rating || 5}/><p>“{review.comment}”</p><b>NK Gupta Stores customer</b></article>)}</div></section>}
  </div>;
}

export function StoreCategories() {
  const cachedCategories = getCachedStorefrontData("public:categories");
  const [categories, setCategories] = useState(cachedCategories || []);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(cachedCategories === undefined);
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    if (!categories.length) setLoading(true);
    fetchStoreCategories()
      .then((items) => { if (active) setCategories(items); })
      .catch((reason) => {
        if (!active) return;
        setError("Categories couldn't be loaded.");
        console.error("Unable to load storefront categories:", reason);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retryCount]);
  if (loading && !categories.length) return <Spinner label="Loading categories..."/>;
  if (error && !categories.length) return <StoreRetryState title={error} onRetry={() => setRetryCount((count) => count + 1)}/>;
  return <div className="store-category-directory">
    {error && <StoreRetryState title={error} onRetry={() => setRetryCount((count) => count + 1)}/>}
    <div className="store-breadcrumb"><Link to="/home">For You</Link><span>/</span><b>Categories</b></div>
    <header className="store-category-directory-hero">
      <div><span className="store-eyebrow">SHOP BY CATEGORY</span><h1>Find the right kitchen essentials.</h1><p>Choose a category to see only the products in that collection.</p></div>
      <Link to="/products" className="store-primary-link">Shop all products <ArrowRight size={16}/></Link>
    </header>
    {categories.length ? <section className="store-category-directory-grid" aria-label="Product categories">
      {categories.map((category) => {
        const Icon = categoryIcon(category.name);
        const image = assetUrl(category.image);
        return <Link to={`/products?category=${encodeURIComponent(category.slug)}`} className="store-category-directory-card" key={category.id}>
          <span className="store-category-directory-image">{image ? <img src={image} alt=""/> : <Icon size={42} strokeWidth={1.6} aria-hidden="true"/>}</span>
          <span className="store-category-directory-title"><b>{category.name}</b><ArrowRight size={17} aria-hidden="true"/></span>
        </Link>;
      })}
    </section> : <EmptyState title="No categories found"/>}
  </div>;
}

export function StoreAbout() {
  const [openFaqs, setOpenFaqs] = useState(() => new Set());
  function toggleFaq(index) {
    setOpenFaqs((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }
  return <div className="store-about-page">
    <div className="store-breadcrumb"><Link to="/home">For You</Link><span>/</span><b>About NK Gupta Stores</b></div>
    <section className="store-about-hero">
      <div>
        <span className="store-eyebrow">ABOUT NK GUPTA STORES</span>
        <h1>Kitchen essentials, rooted in Pokhara.</h1>
        <p>NK Gupta Stores brings practical kitchen essentials to homes across Nepal, with a product range from NK Gold and Action Flame.</p>
        <div className="store-about-actions">
          <Link to="/products" className="store-primary-link">Browse all products <ArrowRight size={16}/></Link>
          <Link to="/my-orders" className="store-text-link">Order history</Link>
        </div>
      </div>
      <div className="store-about-stats">
        <div><strong>Pokhara</strong><span>Our home base</span></div>
        <div><strong>2</strong><span>trusted brands</span></div>
        <div><strong>NPR</strong><span>base currency</span></div>
      </div>
    </section>

    <section className="store-about-faq" aria-labelledby="store-about-faq-title">
      <div className="store-about-faq-heading">
        <span className="store-eyebrow">FAQ</span>
        <h2 id="store-about-faq-title">Frequently asked questions</h2>
        <p>Quick answers about our store, products, ordering, and prices.</p>
      </div>
      <div className="store-about-faq-list">
        {storeFaqs.map(([question, answer], index) => {
          const isOpen = openFaqs.has(index);
          const answerId = `store-about-faq-answer-${index}`;
          return <article className={`store-about-faq-item${isOpen ? " open" : ""}`} key={question}>
            <button type="button" className="store-about-faq-question" aria-expanded={isOpen} aria-controls={answerId} onClick={() => toggleFaq(index)}>
              <span>{question}</span><span className="store-about-faq-icon" aria-hidden="true">{isOpen ? "−" : "+"}</span>
            </button>
            <div id={answerId} className={`store-about-faq-answer${isOpen ? " open" : ""}`} aria-hidden={!isOpen}>
              <div className="store-about-faq-answer-inner"><p>{answer}</p></div>
            </div>
          </article>;
        })}
      </div>
    </section>
  </div>;
}

function ProductShelf({ title, eyebrow, products, currency, rates }) {
  return <section className="store-section"><div className="store-section-heading"><div><span className="store-eyebrow">{eyebrow}</span><h2>{title}</h2></div><Link to="/products">Browse products <ArrowRight size={15}/></Link></div>{products.length ? <div className="store-products-grid">{products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product} currency={currency} rates={rates}/>)}</div> : <EmptyState title="Products will appear here" text="Check back soon for new products."/>}</section>;
}

export function StoreCatalog() {
  const { currency, rates, advertisements } = useStoreContext();
  const routeParams = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const routeBrand = routeParams.brand === "nk-gold" ? "NK Gold" : routeParams.brand === "action-flame" ? "Action Flame" : "";
  const brand = params.get("brand") || routeBrand;
  const collection = params.get("collection") || routeParams.collection || (location.pathname === "/collections/new" ? "new" : location.pathname === "/collections/top-sales" ? "top-sales" : "");
  const page = Number(params.get("page") || 1);
  const endpoint = collection === "new" ? "/public/new" : collection === "top-sales" ? "/public/top-sales" : "/public/products";
  const query = { search: search || undefined, category: category || undefined, brand: brand || undefined, page, limit: 100 };
  const productsCacheKey = storeProductsCacheKey(endpoint, query);
  const cachedProducts = getCachedStorefrontData(productsCacheKey);
  const cachedCategories = getCachedStorefrontData("public:categories");
  const [products, setProducts] = useState(cachedProducts || []);
  const [categories, setCategories] = useState(cachedCategories || []);
  const [loading, setLoading] = useState(cachedProducts === undefined);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [activeAdvertisement, setActiveAdvertisement] = useState(0);
  const advertisementListRef = useRef(null);
  const selectedCategoryName = categories.find((item) => item.slug === category)?.name || "All categories";
  useEffect(() => {
    let active = true;
    const cached = getCachedStorefrontData(productsCacheKey);
    setProducts(cached || []);
    setLoading(cached === undefined);
    setError("");
    fetchStoreProducts(endpoint, query).then((items) => {
      if (active) setProducts(items);
    }).catch((reason) => {
      if (!active) return;
      setError("Products couldn't be loaded.");
      console.error("Unable to load storefront products:", reason);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [productsCacheKey, retryCount]);
  useEffect(() => {
    let active = true;
    fetchStoreCategories().then((items) => {
      if (active) setCategories(items);
    }).catch((reason) => {
      if (!active) return;
      setError("Categories couldn't be loaded.");
      console.error("Unable to load storefront categories for filters:", reason);
    });
    return () => { active = false; };
  }, [retryCount]);
  useEffect(() => {
    setActiveAdvertisement(0);
    advertisementListRef.current?.scrollTo({ left: 0 });
    if (advertisements.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = window.setInterval(() => {
      const list = advertisementListRef.current;
      if (!list || !list.clientWidth) return;
      const current = Math.round(list.scrollLeft / list.clientWidth);
      const next = (current + 1) % advertisements.length;
      list.scrollTo({ left: next * list.clientWidth, behavior: "smooth" });
      setActiveAdvertisement(next);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [advertisements.length]);
  const heading = collection === "new" ? "New arrivals" : collection === "top-sales" ? "Top sellers" : brand ? brand.replace("-", " ") : category ? categories.find((item) => item.slug === category)?.name || "Category products" : "All products";
  function update(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    next.delete("page");
    setParams(next);
  }
  function toggleBrand(selectedBrand, checked) {
    const selected = new Set(brand ? [brand] : ["NK Gold", "Action Flame"]);
    if (checked) selected.add(selectedBrand);
    else selected.delete(selectedBrand);
    const next = new URLSearchParams(params);
    if (selected.size === 1) next.set("brand", [...selected][0]);
    else next.delete("brand");
    next.delete("page");
    if (routeBrand && selected.size !== 1) navigate(`/products${next.size ? `?${next}` : ""}`);
    else setParams(next);
  }
  function updateCollection(selectedCollection) {
    const next = new URLSearchParams(params);
    if (selectedCollection) next.set("collection", selectedCollection);
    else next.delete("collection");
    next.delete("page");
    if (routeBrand) {
      next.delete("brand");
      navigate(`/products${next.size ? `?${next}` : ""}`);
    } else {
      setParams(next);
    }
  }
  function moveAdvertisement(direction) {
    const list = advertisementListRef.current;
    if (!list || advertisements.length < 2 || !list.clientWidth) return;
    const current = Math.round(list.scrollLeft / list.clientWidth);
    const next = (current + direction + advertisements.length) % advertisements.length;
    list.scrollTo({ left: next * list.clientWidth, behavior: "smooth" });
    setActiveAdvertisement(next);
  }
  const brandOptions = ["NK Gold", "Action Flame"];
  const renderProducts = (items) => <div className="store-products-grid">{items.map((product) => <ProductCard key={product.id} product={product} currency={currency} rates={rates}/>)}</div>;
  const featuredProducts = advertisements.length > 0 && !category && <section className="store-catalog-ad-panel" aria-label="Featured products">
    {advertisements.length > 1 && <div className="store-catalog-ad-controls">
      <span>{activeAdvertisement + 1} / {advertisements.length}</span>
      <button type="button" aria-label="Previous featured product" onClick={() => moveAdvertisement(-1)}><ChevronLeft size={16}/></button>
      <button type="button" aria-label="Next featured product" onClick={() => moveAdvertisement(1)}><ChevronRight size={16}/></button>
    </div>}
    <div className="store-catalog-ad-list" ref={advertisementListRef} onScroll={(event) => {
      const list = event.currentTarget;
      if (list.clientWidth) setActiveAdvertisement(Math.round(list.scrollLeft / list.clientWidth));
    }} aria-label="Featured product advertisements">
      {advertisements.map((advertisement) => <Link key={advertisement.id} to={`/products/${advertisement.id}`} className="store-catalog-ad" aria-label={`Featured product: ${advertisement.name}`}>
        {imageOf(advertisement) ? <img src={imageOf(advertisement)} alt={advertisement.name}/> : <span className="store-catalog-ad-placeholder"><Store size={32}/></span>}
        <span className="store-catalog-ad-copy"><small>FEATURED PRODUCT</small><b>{advertisement.name}</b><span>{advertisement.brand}</span><strong>{formatPrice(advertisement.sellingPrice, currency, rates)}</strong></span>
      </Link>)}
    </div>
  </section>;
  return <div className="store-catalog-page">
    <div className="store-breadcrumb"><Link to="/home">For You</Link><span>/</span><b>{heading}</b></div>
    <section className="store-catalog-top">
      <div className="store-catalog-intro">
        <div className="store-catalog-heading">
          <span className="store-eyebrow">KITCHEN ESSENTIALS</span><h1>{heading}</h1>
          <p>Browse our collection and find the right products for your home.</p>
          <details className="store-catalog-filter-dropdown">
            <summary><SlidersHorizontal size={16} aria-hidden="true"/>Filters</summary>
            <div id="store-catalog-filters" className="store-catalog-filter-row" aria-label="Product filters">
              <fieldset className="store-catalog-filter-group">
                <legend>Browse</legend>
                <div className="store-browse-filter-options">{[["", "All products"], ["new", "New arrivals"], ["top-sales", "Top sellers"]].map(([value, label]) => <label key={label}><input type="checkbox" checked={(collection || "") === value} onChange={(event) => updateCollection(event.target.checked ? value : "")}/><span>{label}</span></label>)}</div>
              </fieldset>
              <fieldset className="store-catalog-filter-group">
                <legend>Brands</legend>
                <div className="store-brand-filter-options">{brandOptions.map((option) => <label key={option}><input type="checkbox" checked={!brand || brand === option} onChange={(event) => toggleBrand(option, event.target.checked)}/><span>{option}</span></label>)}</div>
              </fieldset>
              <details className="store-catalog-category-dropdown">
                <summary>Categories <span>{selectedCategoryName}</span></summary>
                <div className="store-catalog-category-options">
                  <label><input type="checkbox" checked={!category} onChange={(event) => { if (event.target.checked) update("category", ""); }}/><span>All categories</span></label>
                  {categories.map((item) => <label key={item.id}><input type="checkbox" checked={category === item.slug} onChange={(event) => update("category", event.target.checked ? item.slug : "")}/><span>{item.name}</span></label>)}
                </div>
              </details>
            </div>
            </details>
          </div>
        </div>
    </section>
    <section className="store-catalog-results">
      <div className="store-filter-bar"><span>{loading ? "Loading products..." : `${products.length} products`}</span></div>
      {error && <StoreRetryState title={error} onRetry={() => setRetryCount((count) => count + 1)}/>}
      {loading ? <Spinner/> : products.length ? <>
        {renderProducts(products.slice(0, 4))}
        {featuredProducts}
        {products.length > 4 && renderProducts(products.slice(4))}
      </> : error ? null : <EmptyState title="No products found" text="Try changing your search or filters."/>}
    </section>
  </div>;
}

export function StoreProductDetail() {
  const { id } = useParams();
  const { currency, rates, wishlistIds, wishlistReady, toggleWishlist } = useStoreContext();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [compareIds, setCompareIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem("ims-compare") || "[]"); } catch { return []; }
  });
  const [comparisonProducts, setComparisonProducts] = useState([]);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { toast, notify, dismiss } = useToast();
  useEffect(() => {
    setLoading(true);
    api.get(`/public/products/${id}`).then(({ data }) => {
      const item = data.data || data;
      setProduct(item);
      setSelectedVariantId(item.variants?.[0]?.id || item.variants?.[0]?._id || "");
      setGalleryIndex(0);
      setQuantity(1);
      if (user?.role === "customer") api.post(`/account/recently-viewed/${id}`).catch((reason) => notify(messageOf(reason), "error"));
    }).catch((reason) => setError(messageOf(reason))).finally(() => setLoading(false));
  }, [id, user?.role]);
  useEffect(() => {
    if (!product?.category?.name) { setRelatedProducts([]); return; }
    api.get("/public/products", { params: { category: product.category.name, limit: 6 } })
      .then(({ data }) => setRelatedProducts((data.data || []).filter((item) => String(item.id) !== String(product.id)).slice(0, 4)))
      .catch((reason) => notify(messageOf(reason), "error"));
  }, [product?.category?.name, product?.id]);
  useEffect(() => {
    if (!compareIds.length) { setComparisonProducts([]); return; }
    let active = true;
    Promise.allSettled(compareIds.map((productId) => api.get(`/public/products/${productId}`).then(({ data }) => data.data || data)))
      .then((results) => {
        if (!active) return;
        const items = [];
        const validIds = [];
        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            items.push(result.value);
            validIds.push(compareIds[index]);
          }
        });
        setComparisonProducts(items);
        if (validIds.length !== compareIds.length) {
          setCompareIds(validIds);
          localStorage.setItem("ims-compare", JSON.stringify(validIds));
        }
      });
    return () => { active = false; };
  }, [compareIds.join("|")]);
  function add(event) {
    if (!product) return;
    const variant = product.variants?.find((item) => String(item.id || item._id || "") === selectedVariantId);
    const stockLabel = variant?.stockLabel || product.stockLabel;
    if (stockLabel === "out of stock" && product.availabilityStatus !== "pre-order") return notify("This product is currently unavailable", "error");
    if (!user) return navigate("/login", { state: { from: `${location.pathname}${location.search}` } });
    const cart = cartItems();
    const variantId = variant?.id || variant?._id;
    const existing = cart.find((item) => String(item.productId || item.id || item._id) === String(product.id) && String(item.variantId || "") === String(variantId || ""));
    const selectedImage = variant?.image || product.images?.[galleryIndex] || imageOf(product);
    const displayPrice = variant?.price ?? product.sellingPrice;
    if (existing) {
      if (existing.quantity + Number(quantity) > 50) return notify("You can add up to 50 of this product variant", "error");
      existing.quantity += Number(quantity);
    }
    else cart.push({
      ...product,
      ...(variant || {}),
      productId: product.id,
      variantId,
      variantLabel: variantText(variant),
      variantAttributes: variant?.attributes || {},
      imageUrl: selectedImage,
      price: displayPrice,
      sellingPrice: displayPrice,
      stockLabel,
      quantity: Number(quantity),
    });
    saveCart(cart, { source: event.currentTarget, image: selectedImage });
    notify("Added to cart", "success", 2500);
  }
  if (loading) return <Spinner/>;
  if (error || !product) return <section className="store-section"><EmptyState title="Product not found" text={error}/></section>;
  const variants = product.variants || [];
  const selectedVariant = variants.find((variant) => String(variant.id || variant._id || "") === selectedVariantId) || variants[0];
  const images = [...new Set([selectedVariant?.image, ...(product.images || []), product.imageUrl].filter(Boolean))];
  const image = images[galleryIndex] || selectedVariant?.image || imageOf(product);
  const isCustomer = user?.role === "customer";
  const isFavorited = wishlistIds.has(String(product.id));
  const stockLabel = selectedVariant?.stockLabel || product.stockLabel;
  const attributeLabel = variantText(selectedVariant);
  const reviewList = Array.isArray(product.reviews) ? product.reviews : product.reviews?.reviews || [];
  const reviewCount = Number(product.reviews?.count ?? product.reviewCount ?? reviewList.length);
  const averageRating = Number(product.reviews?.averageRating ?? product.averageRating ?? product.rating ?? 0);
  const requestHref = `/account?tab=requests&product=${encodeURIComponent(product.name)}&variant=${encodeURIComponent(attributeLabel || selectedVariant?.sku || "")}`;
  const specificationRows = product.specs && !Array.isArray(product.specs)
    ? Object.entries(product.specs).filter(([, value]) => value !== "" && value != null).map(([key, value]) => [key, Array.isArray(value) ? value.join(", ") : value])
    : (product.specs || []).map((spec) => [spec.key, spec.value]);
  async function toggleFavorite() {
    if (!user) return navigate("/login", { state: { from: `${location.pathname}${location.search}` } });
    if (!isCustomer) return notify("Favorites are available to customer accounts", "error");
    setFavoriteBusy(true);
    try {
      const saved = await toggleWishlist(product.id);
      if (saved !== null) notify(saved ? "Added to your favorites" : "Removed from your favorites", "success");
    }
    catch (reason) { notify(messageOf(reason), "error"); }
    finally { setFavoriteBusy(false); }
  }
  async function share() {
    try {
      const result = await shareProductLink(product);
      if (result === "copied") notify("Product link copied", "success");
    } catch (reason) {
      if (reason?.name !== "AbortError") notify(messageOf(reason), "error");
    }
  }
  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="store-product-detail-page">
      <nav className="store-breadcrumb" aria-label="Breadcrumb">
        <Link to="/home">For You</Link><span>/</span><Link to="/products">Categories</Link><span>/</span><b>{product.name}</b>
      </nav>
      <section className="store-detail">
        <div className={`store-detail-image${zoomed ? " is-zoomed" : ""}`} onClick={() => setZoomed((value) => !value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setZoomed((value) => !value); }} role="button" tabIndex={0} aria-label={zoomed ? "Zoom out product image" : "Zoom in product image"}>
          <div className="store-detail-image-topline"><span>{product.brand}</span>{product.isNew && <b>NEW ARRIVAL</b>}</div>
          {image ? <img src={image.startsWith("/") ? `${apiOrigin}${image}` : image} alt={product.name}/> : <Flame size={72}/>}
          <div className="store-detail-image-caption"><span>NK GUPTA STORES</span><b>{product.category?.name || "Kitchenware"}</b></div>
        </div>
        <div className="store-detail-info">
          <div className="store-detail-label-row">
            <span className="store-eyebrow">{product.brand} · {product.category?.name || "Kitchenware"}</span>
            <div className="store-detail-header-actions">
              <div className="store-detail-feature-tags">{product.featured && <span>Featured</span>}{(product.isNew || product.isNewArrival) && <span>New</span>}</div>
              <div className="store-detail-quick-actions">
                <Button type="button" variant="ghost" className="store-detail-icon-action" onClick={toggleFavorite} disabled={favoriteBusy || (isCustomer && !wishlistReady)} aria-label={isFavorited ? "Remove from favorites" : "Add to favorites"} title={isFavorited ? "Remove from favorites" : "Add to favorites"} aria-pressed={isFavorited}><Heart size={16} fill={isFavorited ? "currentColor" : "none"} aria-hidden="true"/></Button>
                <Button type="button" variant="ghost" className="store-detail-icon-action" onClick={share} aria-label={`Share ${product.name}`} title="Share product"><Share2 size={16} aria-hidden="true"/></Button>
              </div>
            </div>
          </div>
          <h1>{product.name}</h1>
          <p>{product.shortDescription || product.description || "A quality kitchenware product from NK Gupta Stores."}</p>
          <div className="store-detail-rating">
            {reviewCount > 0
              ? <><RatingStars value={averageRating} label="average customer rating"/><span>{averageRating.toFixed(1)} · {reviewCount} {reviewCount === 1 ? "review" : "reviews"}</span><a href="#reviews">Read reviews</a></>
              : <span className="store-product-rating-empty"><Star size={13} aria-hidden="true"/>No reviews yet</span>}
          </div>
          {variants.length > 0 && <label className="store-detail-variant-select"><span>Choose variant</span><select value={selectedVariant?.id || selectedVariant?._id || ""} onChange={(event) => { setSelectedVariantId(event.target.value); setGalleryIndex(0); setZoomed(false); }} aria-label="Choose product variant">{variants.map((variant, index) => {
            const label = variantText(variant) || variant.sku || `Variant ${index + 1}`;
            return <option key={variant.id || variant._id || variant.sku || index} value={variant.id || variant._id || ""}>{label}{variant.stockLabel ? ` · ${variant.stockLabel}` : ""}</option>;
          })}</select></label>}
          {images.length > 1 && <div className="store-detail-gallery" aria-label="Product images">{images.map((galleryImage, index) => <button key={`${galleryImage}-${index}`} type="button" className={index === galleryIndex ? "active" : ""} onClick={() => { setGalleryIndex(index); setZoomed(false); }} aria-label={`Show product image ${index + 1}`}><img src={galleryImage.startsWith("/") ? `${apiOrigin}${galleryImage}` : galleryImage} alt=""/></button>)}</div>}
          <div className="store-detail-price-card">
            <div><span>{product.unit ? `Price per ${product.unit}` : "Price"}</span><strong>{selectedVariant?.price != null ? formatPrice(selectedVariant.price, currency, rates) : formatPrice(product.sellingPrice, currency, rates)}</strong></div>
            {product.discountPercent > 0 && <span className="store-detail-discount">{product.discountPercent}% campaign discount</span>}
          </div>
          <div className="store-detail-status"><StatusBadge value={stockLabel || product.availabilityStatus || "in stock"}/><span>{stockLabel === "out of stock" ? (product.availabilityStatus === "pre-order" ? "Available for pre-order" : "Currently out of stock") : stockLabel === "low stock" ? "Limited stock remaining" : "Available to order"}</span></div>
          {(selectedVariant?.sku || product.sku) && <small className="store-sku">SKU {selectedVariant?.sku || product.sku}{attributeLabel ? ` · ${attributeLabel}` : ""}</small>}
          <div className="store-detail-purchase">
            <div className="store-detail-primary-actions">
              <label className="store-quantity"><span>Quantity</span><div className="store-quantity-stepper"><button type="button" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button><input type="number" min="1" max="50" value={quantity} onChange={(event) => setQuantity(Math.min(50, Math.max(1, Number(event.target.value) || 1)))}/><button type="button" aria-label="Increase quantity" disabled={quantity >= 50} onClick={() => setQuantity((value) => Math.min(50, value + 1))}>+</button></div></label>
              {stockLabel === "out of stock" && product.availabilityStatus !== "pre-order" ? <Link to={isCustomer ? requestHref : "/login"} state={!isCustomer ? { from: `/products/${id}` } : undefined} className="store-primary-link store-detail-request">Request this product</Link> : <Button className="store-detail-add-button" onClick={add}><ShoppingCart size={16} aria-hidden="true"/>{user ? "Add to cart" : "Sign in to add"}</Button>}
            </div>
            <div className="store-detail-secondary-actions">
              <Link to="/cart" className="store-text-link"><ShoppingCart size={14} aria-hidden="true"/>Go to cart</Link>
              {isCustomer && <Link to={`/account?tab=messages&productId=${encodeURIComponent(product.id)}`} className="store-text-link"><MessageCircle size={14} aria-hidden="true"/>Ask about this product</Link>}
            </div>
          </div>
          {product.deliveryNote && <p className="store-detail-note"><b>Delivery</b>{product.deliveryNote}</p>}
        </div>
      </section>
      <section className="store-detail-content-grid">
        <section className="store-detail-spec-panel">
          <div className="store-detail-spec-heading"><span className="store-eyebrow">PRODUCT DETAILS</span><h2>Highlights & specifications</h2></div>
          {product.highlights?.length > 0 && <ul className="store-detail-highlights">{product.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>}
          {product.description && <p className="store-detail-description">{product.description}</p>}
          {specificationRows.length > 0 && <div className="store-detail-spec-list">{specificationRows.map(([key, value]) => <div className="detail-row" key={key}><span>{key.replaceAll(/([A-Z])/g, " $1")}</span><b>{displaySpecValue(value)}</b></div>)}</div>}
          {!product.description && !product.highlights?.length && !specificationRows.length && <p className="store-detail-description">Product specifications will be updated soon.</p>}
        </section>
        <section className="store-detail-spec-panel store-detail-tag-panel">
          <div className="store-detail-spec-heading"><span className="store-eyebrow">CARE & SUPPORT</span><h2>Product information</h2></div>
          {product.warrantyMonths > 0 && <div className="detail-row"><span>Warranty</span><b>{product.warrantyMonths} months</b></div>}
          {product.careInstructions && <div className="detail-row"><span>Care instructions</span><b>{product.careInstructions}</b></div>}
          {product.returnPolicyNote && <div className="detail-row"><span>Returns</span><b>{product.returnPolicyNote}</b></div>}
          {product.originCountry && <div className="detail-row"><span>Origin</span><b>{product.originCountry}</b></div>}
          {product.tags?.length > 0 && <div className="store-detail-tag-list">{product.tags.map((tag) => <span className="store-detail-tag" key={tag}>{tag.replaceAll("-", " ")}</span>)}</div>}
        </section>
      </section>
      <section className="store-detail-reviews" id="reviews">
        <div className="store-detail-spec-heading"><span className="store-eyebrow">CUSTOMER FEEDBACK</span><h2>Reviews</h2></div>
        {reviewList.length ? reviewList.map((review, index) => <article className="store-detail-review" key={review.id || review._id || index}><b>{review.customerName || review.user?.name || "Customer"}</b><RatingStars value={review.rating} label="customer rating"/><p>{review.comment}</p></article>) : <p className="muted">No reviews have been published for this product yet.</p>}
      </section>
      {relatedProducts.length > 0 && <section className="store-section store-detail-related"><div className="store-section-heading"><div><span className="store-eyebrow">MORE TO EXPLORE</span><h2>Related products</h2></div><Link to="/products">View all <ArrowRight size={14}/></Link></div><div className="store-products-grid">{relatedProducts.map((item) => <ProductCard key={item.id} product={item} currency={currency} rates={rates}/>)}</div></section>}
      {comparisonProducts.length > 0 && <section className="store-detail-reviews store-detail-compare"><div className="store-detail-spec-heading"><span className="store-eyebrow">PRODUCT COMPARISON</span><h2>Compare selected products</h2></div>{comparisonProducts.length < 2 && <p className="muted">Add another product to compare features side by side.</p>}<div className="store-detail-compare-grid">{comparisonProducts.map((item) => <article key={item.id}><button type="button" className="store-detail-compare-remove" onClick={() => { const next = compareIds.filter((productId) => productId !== item.id); setCompareIds(next); localStorage.setItem("ims-compare", JSON.stringify(next)); }}>Remove</button><b>{item.name}</b><span>{item.brand}</span><span>{item.unit || "pcs"}</span>{item.sellingPrice != null && <strong>{formatPrice(item.sellingPrice, currency, rates)}</strong>}</article>)}</div></section>}
    </div>
  </>;
}

export function StoreCampaigns() {
  const { currency, rates } = useStoreContext();
  const [campaigns, setCampaigns] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => { Promise.all([api.get("/public/campaigns"), api.get("/public/products", { params: { limit: 100 } })]).then(([a, b]) => { setCampaigns(a.data.data || []); setProducts(b.data.data || []); }).catch((reason) => setError(messageOf(reason))).finally(() => setLoading(false)); }, []);
  if (loading) return <Spinner/>;
  if (error) return <EmptyState title="Offers could not be loaded" text={error}/>;
  return <div className="store-offers-page">
    <div className="store-offers-layout">
      <section className="store-catalog-heading"><div><span className="store-eyebrow">SPECIAL PRICES</span><h1>Offers & promotions</h1><p>Discover current offers from NK Gupta Stores.</p></div></section>
      {campaigns.length ? <div className="store-campaigns">{campaigns.map((campaign) => <article key={campaign.id} className="store-campaign">{campaign.bannerImage && <img src={campaign.bannerImage.startsWith("/") ? `${apiOrigin}${campaign.bannerImage}` : campaign.bannerImage} alt=""/>}<div><small>OFFER ENDS {new Date(campaign.endsAt).toLocaleDateString()}</small><h2>{campaign.title}</h2>{campaign.percentDiscount > 0 && <b>Save {campaign.percentDiscount}%</b>}</div></article>)}</div> : <div className="store-offer-empty"><EmptyState title="No active offers" text="Check back soon for new promotions."/></div>}
    </div>
    <ProductShelf title="Featured offers" eyebrow="SELECTED PRODUCTS" products={products} currency={currency} rates={rates}/>
  </div>;
}

export { ProductCard, cartItems, formatPrice, saveCart };
