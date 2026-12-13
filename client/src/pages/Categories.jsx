import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CategoryCard } from "@/components/CategoryCard";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { fetchCategories } from "@/lib/api";
import { usePageMeta } from "@/lib/usePageMeta";

const Categories = () => {
  usePageMeta({
    title: "Categories | CuteCart Stationery",
    description:
      "Explore stationery categories: notebooks, pens, planners, stickers, washi tape, and more.",
  });
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategories,
  });

  const categories = data?.data || [];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 py-12 px-4">
        <div className="container mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-12"
          >
            <h1 className="text-4xl font-bold mb-2">
              Browse <span className="text-gradient">Categories</span> 🎀
            </h1>
            <p className="text-muted-foreground">
              Find the perfect stationery for every need
            </p>
          </motion.div>

          {isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-36 rounded-2xl bg-secondary/60 animate-pulse"
                />
              ))}
            </div>
          ) : isError ? (
            <div className="text-center py-12 max-w-md mx-auto rounded-2xl bg-card p-6 shadow-card">
              <p className="text-destructive font-semibold mb-2">
                Could not load categories
              </p>
              <p className="text-sm text-muted-foreground mb-4">{error?.message}</p>
              <Button onClick={() => refetch()}>Retry</Button>
            </div>
          ) : categories.length === 0 ? (
            <p className="text-center text-muted-foreground">
              No active categories found.
            </p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
              {categories.map((category, index) => (
                <CategoryCard key={category.id} category={category} index={index} />
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Categories;
