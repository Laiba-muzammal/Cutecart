import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { useCart } from "@/context/CartContext";
import { motion } from "framer-motion";
import { ShoppingCart } from "lucide-react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import {
  fetchProducts,
  formatPkr,
  NEUTRAL_IMAGE_PLACEHOLDER,
} from "@/lib/api";
import { usePageMeta } from "@/lib/usePageMeta";

const MOOD_COLLECTIONS = [
  {
    id: "pastel-desk",
    theme: "Pastel Desk",
    subtitle: "Organizers, pouches & desk aesthetic",
    category: "desk-organizers",
  },
  {
    id: "study-mode",
    theme: "Study Mode",
    subtitle: "Planners, study trackers & highlighters",
    category: "planners",
  },
  {
    id: "art-corner",
    theme: "Art Corner",
    subtitle: "Brush pens, watercolors & drawing pads",
    category: "art-supplies",
  },
  {
    id: "cute-gifting",
    theme: "Cute Gifting",
    subtitle: "Curated stationery gift sets & bundles",
    category: "gift-sets",
  },
];

const MoodBoard = () => {
  usePageMeta({
    title: "Stationery Mood Board | CuteCart",
    description:
      "Shop curated aesthetic stationery mood boards in PKR: Pastel Desk, Study Mode, Art Corner, and Cute Gifting.",
  });

  const { addToCart } = useCart();

  const moodQueries = useQueries({
    queries: MOOD_COLLECTIONS.map((mood) => ({
      queryKey: ["mood-board", mood.category],
      queryFn: () => fetchProducts({ category: mood.category, pageSize: 3 }),
    })),
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 py-12 px-4">
        <div className="container mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-10"
          >
            <h1 className="text-4xl font-bold mb-2">
              Stationery <span className="text-gradient">Mood Board</span> 🎨
            </h1>
            <p className="text-muted-foreground">
              Curated matching sets from real store catalogues in PKR
            </p>
          </motion.div>

          <div className="grid md:grid-cols-2 gap-8">
            {MOOD_COLLECTIONS.map((board, idx) => {
              const q = moodQueries[idx];
              const boardProducts = q.data?.data || [];
              const total = boardProducts.reduce(
                (sum, p) => sum + Number(p.price || 0),
                0
              );

              return (
                <motion.div
                  key={board.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.08 }}
                  className="rounded-2xl bg-card shadow-card p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <h2 className="font-bold text-xl">{board.theme}</h2>
                      <Link
                        to={`/shop?category=${encodeURIComponent(board.category)}`}
                        className="text-xs text-primary hover:underline"
                      >
                        View all
                      </Link>
                    </div>
                    <p className="text-sm text-muted-foreground mb-4">
                      {board.subtitle}
                    </p>

                    {q.isLoading ? (
                      <div className="grid grid-cols-3 gap-3 mb-4">
                        {[0, 1, 2].map((n) => (
                          <div
                            key={n}
                            className="aspect-square rounded-xl bg-secondary/60 animate-pulse"
                          />
                        ))}
                      </div>
                    ) : q.isError ? (
                      <div className="py-6 text-center text-sm text-destructive">
                        Could not load {board.theme} items.{" "}
                        <button
                          type="button"
                          className="underline"
                          onClick={() => q.refetch()}
                        >
                          Retry
                        </button>
                      </div>
                    ) : boardProducts.length === 0 ? (
                      <p className="py-6 text-sm text-muted-foreground">
                        No products available in this mood yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 gap-3 mb-5">
                        {boardProducts.map((p) => (
                          <Link
                            key={p.id}
                            to={`/product/${p.slug || p.id}`}
                            className="group block space-y-1.5"
                          >
                            <div className="aspect-square rounded-xl overflow-hidden bg-secondary/40">
                              <img
                                src={p.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER}
                                alt={p.name}
                                width={200}
                                height={200}
                                loading="lazy"
                                decoding="async"
                                onError={(e) => {
                                  if (
                                    e.currentTarget.src !==
                                    NEUTRAL_IMAGE_PLACEHOLDER
                                  ) {
                                    e.currentTarget.src =
                                      NEUTRAL_IMAGE_PLACEHOLDER;
                                  }
                                }}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </div>
                            <p className="text-xs font-medium line-clamp-1 group-hover:text-primary">
                              {p.name}
                            </p>
                            <p className="text-xs text-primary font-semibold">
                              {formatPkr(p.price)}
                            </p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center pt-3 border-t">
                    <span className="font-bold text-primary">
                      Set Total: {formatPkr(total)}
                    </span>
                    <Button
                      size="sm"
                      disabled={boardProducts.length === 0}
                      onClick={() =>
                        boardProducts.forEach((p) =>
                          addToCart({
                            ...p,
                            price: Number(p.price),
                            image: p.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER,
                          })
                        )
                      }
                    >
                      <ShoppingCart className="h-4 w-4 mr-1" /> Add Set
                    </Button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default MoodBoard;
