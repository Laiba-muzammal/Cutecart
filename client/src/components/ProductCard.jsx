import { Button } from "@/components/ui/button";
import { Heart, ShoppingCart } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { addWishlistItem, formatPkr, NEUTRAL_IMAGE_PLACEHOLDER } from "@/lib/api";

export function ProductCard({ product, index = 0, eager = false }) {
  const { addToCart, addToWishlist, isInWishlist, isInCart } = useCart();
  const queryClient = useQueryClient();
  const wishlistMutation = useMutation({
    mutationFn: () => addWishlistItem({ productId: product.id }),
    onSuccess: () => {
      addToWishlist(normalizedForCart);
      queryClient.invalidateQueries({ queryKey: ["wishlist"] });
    },
    onError: (err) => toast.error(err.message),
  });
  const inWishlist = isInWishlist(product.id);
  const inCart = isInCart(product.id);

  const productHref = `/product/${product.slug || product.id}`;
  const imageSrc = product.imageUrl || product.image || NEUTRAL_IMAGE_PLACEHOLDER;
  const categoryName =
    typeof product.category === "string"
      ? product.category
      : product.category?.name || "Stationery";

  const normalizedForCart = {
    ...product,
    price: Number(product.price),
    image: imageSrc,
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.05, duration: 0.35 }}
      className="group relative rounded-2xl bg-card shadow-card overflow-hidden hover:shadow-glow transition-all duration-300"
    >
      {/* Badges */}
      <div className="absolute top-3 left-3 z-10 flex flex-col gap-2">
        {product.isNew && (
          <span className="px-2 py-1 text-xs font-semibold rounded-full bg-accent text-accent-foreground">
            New
          </span>
        )}
        {product.isBestseller && (
          <span className="px-2 py-1 text-xs font-semibold rounded-full bg-primary text-primary-foreground">
            Bestseller
          </span>
        )}
      </div>

      {/* Wishlist button */}
      <button
        type="button"
        aria-label={`Add ${product.name} to wishlist`}
        onClick={() => wishlistMutation.mutate()}
        className={`absolute top-3 right-3 z-10 p-2 rounded-full transition-all duration-300 ${
          inWishlist
            ? "bg-primary text-primary-foreground"
            : "bg-card/80 backdrop-blur text-foreground hover:bg-primary hover:text-primary-foreground"
        }`}
      >
        <Heart className={`h-4 w-4 ${inWishlist ? "fill-current" : ""}`} />
      </button>

      {/* Image */}
      <Link to={productHref}>
        <div className="aspect-square overflow-hidden bg-secondary/50 max-h-64">
          <img
            src={imageSrc}
            alt={product.name}
            width={400}
            height={400}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            onError={(e) => {
              if (e.currentTarget.src !== NEUTRAL_IMAGE_PLACEHOLDER) {
                e.currentTarget.src = NEUTRAL_IMAGE_PLACEHOLDER;
              }
            }}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
          />
        </div>
      </Link>

      {/* Content */}
      <div className="p-4 space-y-3">
        <div>
          <p className="text-xs text-muted-foreground">{categoryName}</p>
          <Link to={productHref}>
            <h3 className="font-semibold text-foreground hover:text-primary transition-colors line-clamp-1">
              {product.name}
            </h3>
          </Link>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-lg font-bold text-primary">
            {formatPkr(product.price)}
          </span>
          <Button
            variant={inCart ? "secondary" : "cart"}
            size="icon"
            disabled={product.inStock === false}
            aria-label={`Add ${product.name} to cart`}
            onClick={() => addToCart(normalizedForCart)}
          >
            <ShoppingCart className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
