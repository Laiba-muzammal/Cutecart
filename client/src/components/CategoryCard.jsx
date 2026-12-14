import { Link } from "react-router-dom";
import { motion } from "framer-motion";

export function CategoryCard({ category, index = 0 }) {
  const categoryParam = category.slug || category.name;
  const count = category.productCount ?? category.count ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: Math.min(index, 10) * 0.05, duration: 0.3 }}
    >
      <Link
        to={`/shop?category=${encodeURIComponent(categoryParam)}`}
        className="group flex flex-col items-center gap-3 p-6 rounded-2xl bg-card shadow-card hover:shadow-glow transition-all duration-300 hover:-translate-y-1"
      >
        <span className="text-4xl group-hover:animate-wiggle" aria-hidden="true">
          {category.icon || "✨"}
        </span>
        <h2 className="font-semibold text-foreground text-center">
          {category.name}
        </h2>
        <span className="text-xs text-muted-foreground">{count} items</span>
      </Link>
    </motion.div>
  );
}
