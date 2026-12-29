import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ProductCard } from "@/components/ProductCard";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { motion, AnimatePresence } from "framer-motion";
import { fetchCategories, fetchProducts } from "@/lib/api";
import { usePageMeta } from "@/lib/usePageMeta";
import { track } from "@/lib/analytics";

const PAGE_SIZE = 12;

const Shop = () => {
  usePageMeta({
    title: "Shop Stationery | CuteCart",
    description:
      "Browse 90+ cute stationery products in PKR across independent Pakistani stores.",
  });
  useEffect(() => {
    track("browse", { page: "shop" });
  }, []);
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState(searchParams.get("q") || "");
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get("q") || "");
  const selectedCategory = searchParams.get("category") || null;
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState(searchParams.get("sort") || "featured");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  const bestsellerOnly = searchParams.get("filter") === "bestseller";

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategories,
  });

  const productsQuery = useQuery({
    queryKey: [
      "products",
      {
        q: debouncedQuery,
        category: selectedCategory,
        minPrice,
        maxPrice,
        inStock: inStockOnly ? "true" : undefined,
        bestseller: bestsellerOnly ? "true" : undefined,
        sort: sortBy,
        page,
        pageSize: PAGE_SIZE,
      },
    ],
    queryFn: () =>
      fetchProducts({
        q: debouncedQuery || undefined,
        category: selectedCategory || undefined,
        minPrice: minPrice || undefined,
        maxPrice: maxPrice || undefined,
        inStock: inStockOnly ? "true" : undefined,
        bestseller: bestsellerOnly ? "true" : undefined,
        sort: sortBy,
        page,
        pageSize: PAGE_SIZE,
      }),
    keepPreviousData: true,
  });

  const categories = categoriesQuery.data?.data || [];
  const products = productsQuery.data?.data || [];
  const meta = productsQuery.data?.meta || { page: 1, totalPages: 1, total: 0 };

  const handleCategoryToggle = (slug) => {
    const next = selectedCategory === slug ? null : slug;
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (next) nextParams.set("category", next);
    else nextParams.delete("category");
    setSearchParams(nextParams, { replace: true });
  };

  const clearFilters = () => {
    setSearchInput("");
    setDebouncedQuery("");
    setMinPrice("");
    setMaxPrice("");
    setInStockOnly(false);
    setSortBy("featured");
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 py-8 px-4">
        <div className="container mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-8"
          >
            <h1 className="text-4xl font-bold mb-2">
              Our <span className="text-gradient">Collection</span> ✨
            </h1>
            <p className="text-muted-foreground">
              Discover adorable stationery across Pakistan (prices in PKR)
            </p>
          </motion.div>

          {/* Search and Filters Bar */}
          <div className="flex flex-col md:flex-row gap-4 mb-8">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Search stationery"
                placeholder="Search notebooks, gel pens, stickers..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-10 rounded-xl"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setShowFilters(!showFilters)}
                className="gap-2"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                Filters
              </Button>
              <label htmlFor="shop-sort" className="sr-only">
                Sort products
              </label>
              <select
                id="shop-sort"
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => {
                  const nextSort = e.target.value;
                  setSortBy(nextSort);
                  setPage(1);
                  const nextParams = new URLSearchParams(searchParams);
                  if (nextSort && nextSort !== "featured") nextParams.set("sort", nextSort);
                  else nextParams.delete("sort");
                  setSearchParams(nextParams, { replace: true });
                }}
                className="px-4 py-2 rounded-xl border border-input bg-background text-sm"
              >
                <option value="featured">Featured</option>
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="name_asc">Name A-Z</option>
                <option value="name_desc">Name Z-A</option>
              </select>
            </div>
          </div>

          {/* Filters Panel */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mb-8 p-6 rounded-2xl bg-card shadow-card overflow-hidden"
              >
                <div className="flex justify-between items-center mb-4">
                  <h2 className="font-semibold">Filters</h2>
                  <Button variant="ghost" size="sm" onClick={clearFilters}>
                    Clear All
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Categories */}
                  <div className="md:col-span-2">
                    <p className="text-sm font-medium mb-3">Category</p>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleCategoryToggle(cat.slug)}
                          className={`px-3 py-1.5 rounded-full text-sm transition-all ${
                            selectedCategory === cat.slug
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                          }`}
                        >
                          {cat.icon} {cat.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Price & Stock */}
                  <div className="space-y-3">
                    <p className="text-sm font-medium">Price Range (PKR)</p>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min="0"
                        placeholder="Min PKR"
                        value={minPrice}
                        onChange={(e) => {
                          setMinPrice(e.target.value);
                          setPage(1);
                        }}
                      />
                      <span className="text-muted-foreground">-</span>
                      <Input
                        type="number"
                        min="0"
                        placeholder="Max PKR"
                        value={maxPrice}
                        onChange={(e) => {
                          setMaxPrice(e.target.value);
                          setPage(1);
                        }}
                      />
                    </div>
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inStockOnly}
                        onChange={(e) => {
                          setInStockOnly(e.target.checked);
                          setPage(1);
                        }}
                        className="rounded"
                      />
                      In stock only
                    </label>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Status & Results */}
          {productsQuery.isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-80 rounded-2xl bg-secondary/60 animate-pulse"
                />
              ))}
            </div>
          ) : productsQuery.isError ? (
            <div className="text-center py-16 rounded-2xl bg-card p-8 shadow-card">
              <p className="text-destructive font-semibold mb-2">
                Could not load products
              </p>
              <p className="text-sm text-muted-foreground mb-4">
                {productsQuery.error?.message || "Please check if the backend server is running."}
              </p>
              <Button onClick={() => productsQuery.refetch()}>Try Again</Button>
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-16 rounded-2xl bg-card p-8 shadow-card">
              <p className="text-lg font-semibold mb-2">No stationery found</p>
              <p className="text-sm text-muted-foreground mb-4">
                Try adjusting your search or clearing the active filters.
              </p>
              <Button variant="outline" onClick={clearFilters}>
                Clear Filters
              </Button>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground mb-4">
                Showing {products.length} of {meta.total} products
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {products.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    index={index}
                    eager={index === 0 && page === 1}
                  />
                ))}
              </div>

              {/* Pagination */}
              {meta.totalPages > 1 && (
                <div className="flex items-center justify-center gap-4 mt-10">
                  <Button
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {meta.page} of {meta.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    disabled={page >= meta.totalPages}
                    onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  >
                    Next <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Shop;
