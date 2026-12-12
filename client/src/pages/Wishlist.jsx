import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Heart, ArrowRight, Trash2, ShoppingCart } from "lucide-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCart } from "@/context/CartContext";
import {
  fetchWishlist,
  formatPkr,
  NEUTRAL_IMAGE_PLACEHOLDER,
  removeWishlistItem,
} from "@/lib/api";
import { usePageMeta } from "@/lib/usePageMeta";

const Wishlist = () => {
  usePageMeta({
    title: "My Wishlist | CuteCart Stationery",
    description: "View and manage your saved CuteCart stationery items.",
  });

  const queryClient = useQueryClient();
  const { addToCart } = useCart();

  const wishlistQuery = useQuery({
    queryKey: ["wishlist"],
    queryFn: fetchWishlist,
  });

  const removeMutation = useMutation({
    mutationFn: removeWishlistItem,
    onSuccess: () => {
      toast.success("Removed from wishlist");
      queryClient.invalidateQueries({ queryKey: ["wishlist"] });
    },
    onError: (err) => toast.error(err.message),
  });

  const items = wishlistQuery.data?.data || [];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 py-8 px-4">
        <div className="container mx-auto">
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-3xl font-bold mb-8"
          >
            My <span className="text-gradient">Wishlist</span> 💕
          </motion.h1>

          {wishlistQuery.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-72 rounded-2xl bg-secondary/60 animate-pulse" />
              ))}
            </div>
          ) : wishlistQuery.isError ? (
            <div className="text-center py-12 rounded-2xl bg-card p-8 shadow-card">
              <p className="text-destructive font-semibold mb-2">
                Could not load wishlist
              </p>
              <p className="text-sm text-muted-foreground mb-4">
                {wishlistQuery.error?.message}
              </p>
              <Button onClick={() => wishlistQuery.refetch()}>Try Again</Button>
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-16">
              <Heart className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h2 className="text-2xl font-bold mb-2">Your wishlist is empty</h2>
              <p className="text-muted-foreground mb-6">
                Save your favorite items to buy them later!
              </p>
              <Button variant="hero" asChild>
                <Link to="/shop">
                  Explore Products
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-card shadow-card overflow-hidden flex flex-col"
                >
                  <Link to={`/product/${item.slug || item.productId}`}>
                    <div className="aspect-square bg-secondary/40 overflow-hidden">
                      <img
                        src={item.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER}
                        alt={item.name}
                        width={400}
                        height={400}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          if (e.currentTarget.src !== NEUTRAL_IMAGE_PLACEHOLDER) {
                            e.currentTarget.src = NEUTRAL_IMAGE_PLACEHOLDER;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </Link>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">
                        {item.category?.name}
                      </p>
                      <Link to={`/product/${item.slug || item.productId}`}>
                        <h3 className="font-semibold hover:text-primary line-clamp-1">
                          {item.name}
                        </h3>
                      </Link>
                      <p className="text-primary font-bold mt-1">
                        {formatPkr(item.price)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={!item.inStock}
                        onClick={() =>
                          addToCart({
                            id: item.productId,
                            name: item.name,
                            price: Number(item.price),
                            image: item.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER,
                          })
                        }
                      >
                        <ShoppingCart className="h-4 w-4 mr-1" />
                        {item.inStock ? "Add to Cart" : "Out of Stock"}
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`Remove ${item.name} from wishlist`}
                        onClick={() => removeMutation.mutate(item.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Wishlist;
