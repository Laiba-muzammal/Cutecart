import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Heart, ShoppingCart, Store, PackageCheck, AlertTriangle } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { useCart } from "@/context/CartContext";
import {
  fetchProductById,
  formatPkr,
  NEUTRAL_IMAGE_PLACEHOLDER,
} from "@/lib/api";
import { usePageMeta } from "@/lib/usePageMeta";

const ProductDetail = () => {
  const { id } = useParams();
  const { addToCart, addToWishlist, isInWishlist } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [quantity, setQuantity] = useState(1);

  const productQuery = useQuery({
    queryKey: ["product", id],
    queryFn: () => fetchProductById(id),
    enabled: Boolean(id),
    retry: (count, err) => err?.status !== 404 && err?.status !== 400 && count < 2,
  });

  const product = productQuery.data?.data;
  const variants = product?.variants || [];

  useEffect(() => {
    if (variants.length > 0 && !variants.some((v) => v.id === selectedVariantId)) {
      const firstInStock = variants.find((v) => v.inStock) || variants[0];
      setSelectedVariantId(firstInStock.id);
      setQuantity(1);
    }
  }, [variants, selectedVariantId]);

  const activeVariant =
    variants.find((v) => v.id === selectedVariantId) || variants[0] || null;
  const activePrice = activeVariant ? activeVariant.price : product?.price;
  const activeStock = activeVariant
    ? activeVariant.availableStock
    : product?.availableStock ?? 0;
  const isAvailable = activeStock > 0;
  const inWishlist = product ? isInWishlist(product.id) : false;

  const displayImage =
    activeVariant?.imageUrl || product?.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER;

  usePageMeta({
    title: product
      ? `${product.seoTitle || product.name} | CuteCart Stationery`
      : "Product | CuteCart Stationery",
    description:
      product?.seoDescription ||
      product?.description ||
      "Shop aesthetic stationery in PKR on CuteCart.",
    image: product?.imageUrl,
  });

  const jsonLd = product
    ? {
        "@context": "https://schema.org",
        "@type": "Product",
        name: product.name,
        image: product.imageUrl || undefined,
        description: product.description,
        sku: activeVariant?.sku || variants[0]?.sku,
        offers: {
          "@type": "Offer",
          price: String(activePrice || product.price || "0.00"),
          priceCurrency: "PKR",
          availability: isAvailable
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        },
      }
    : null;

  const handleAddToCart = () => {
    if (!product || !isAvailable) return;
    const item = {
      id: activeVariant ? activeVariant.id : product.id,
      productId: product.id,
      variantId: activeVariant?.id,
      sku: activeVariant?.sku,
      name: activeVariant ? `${product.name} (${activeVariant.title})` : product.name,
      price: Number(activePrice),
      image: activeVariant?.imageUrl || product.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER,
      storeId: product.store?.id,
    };
    for (let i = 0; i < quantity; i += 1) {
      addToCart(item);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 py-10 px-4">
        <div className="container mx-auto max-w-5xl">
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary mb-6"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Shop
          </Link>

          {productQuery.isLoading ? (
            <div className="grid md:grid-cols-2 gap-8">
              <div className="aspect-square rounded-2xl bg-secondary/60 animate-pulse" />
              <div className="space-y-4">
                <div className="h-8 w-2/3 rounded bg-secondary/60 animate-pulse" />
                <div className="h-6 w-1/3 rounded bg-secondary/60 animate-pulse" />
                <div className="h-24 w-full rounded bg-secondary/60 animate-pulse" />
              </div>
            </div>
          ) : productQuery.isError ? (
            <div className="text-center py-16 rounded-2xl bg-card p-8 shadow-card">
              <h1 className="text-2xl font-bold mb-2">
                {productQuery.error?.status === 404
                  ? "Product not found"
                  : "Could not load product"}
              </h1>
              <p className="text-muted-foreground mb-6">
                {productQuery.error?.message || "This product may be unavailable."}
              </p>
              <Button asChild>
                <Link to="/shop">Browse Collection</Link>
              </Button>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-10">
              {/* Product Image */}
              {jsonLd && (
                <script
                  type="application/ld+json"
                  dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
                />
              )}
              <div className="rounded-2xl overflow-hidden bg-secondary/40 shadow-card aspect-square">
                <img
                  src={displayImage}
                  alt={product.name}
                  width={600}
                  height={600}
                  loading="eager"
                  decoding="async"
                  onError={(e) => {
                    if (e.currentTarget.src !== NEUTRAL_IMAGE_PLACEHOLDER) {
                      e.currentTarget.src = NEUTRAL_IMAGE_PLACEHOLDER;
                    }
                  }}
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Details */}
              <div className="space-y-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mb-2">
                    <Link
                      to={`/shop?category=${encodeURIComponent(product.category?.slug || "")}`}
                      className="px-2.5 py-1 rounded-full bg-secondary hover:bg-secondary/80"
                    >
                      {product.category?.name}
                    </Link>
                    {product.store && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary/60">
                        <Store className="h-3 w-3" /> {product.store.name}
                        {product.store.city ? ` • ${product.store.city}` : ""}
                      </span>
                    )}
                  </div>
                  <h1 className="text-3xl font-bold">{product.name}</h1>
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="text-3xl font-bold text-primary">
                    {formatPkr(activePrice)}
                  </span>
                  {activeVariant?.compareAtPrice && (
                    <span className="text-sm text-muted-foreground line-through">
                      {formatPkr(activeVariant.compareAtPrice)}
                    </span>
                  )}
                </div>

                {/* Stock state */}
                <div className="flex items-center gap-2 text-sm">
                  {isAvailable ? (
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        activeVariant?.isLowStock ? "text-amber-600" : "text-emerald-600"
                      }`}
                    >
                      <PackageCheck className="h-4 w-4" />
                      {activeVariant?.isLowStock
                        ? `Low Stock — Only ${activeStock} left`
                        : `In Stock (${activeStock} available)`}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
                      <AlertTriangle className="h-4 w-4" />
                      Out of Stock
                    </span>
                  )}
                </div>

                <p className="text-muted-foreground leading-relaxed">
                  {product.description}
                </p>

                {/* Variant Selector */}
                {variants.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold">
                      Select Option{" "}
                      {activeVariant?.sku && (
                        <span className="font-normal text-muted-foreground">
                          (SKU: {activeVariant.sku})
                        </span>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {variants.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            setQuantity(1);
                          }}
                          className={`px-3.5 py-2 rounded-xl text-sm border transition-all ${
                            v.id === activeVariant?.id
                              ? "border-primary bg-primary/10 text-primary font-semibold"
                              : "border-input bg-background hover:bg-secondary/50"
                          } ${!v.inStock ? "opacity-50" : ""}`}
                        >
                          {v.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quantity & Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className="flex items-center border rounded-xl overflow-hidden">
                    <button
                      type="button"
                      className="px-3 py-2 hover:bg-secondary"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={!isAvailable}
                    >
                      -
                    </button>
                    <span className="px-4 py-2 text-sm font-medium">{quantity}</span>
                    <button
                      type="button"
                      className="px-3 py-2 hover:bg-secondary"
                      onClick={() =>
                        setQuantity((q) => Math.min(Math.max(1, activeStock), q + 1))
                      }
                      disabled={!isAvailable || quantity >= activeStock}
                    >
                      +
                    </button>
                  </div>

                  <Button
                    variant="hero"
                    size="lg"
                    className="flex-1"
                    disabled={!isAvailable}
                    onClick={handleAddToCart}
                  >
                    <ShoppingCart className="h-4 w-4 mr-2" />
                    {isAvailable ? "Add to Cart" : "Out of Stock"}
                  </Button>

                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Add to wishlist"
                    onClick={() =>
                      addToWishlist({
                        ...product,
                        price: Number(activePrice),
                        image: product.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER,
                      })
                    }
                  >
                    <Heart className={`h-4 w-4 ${inWishlist ? "fill-current text-primary" : ""}`} />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default ProductDetail;
