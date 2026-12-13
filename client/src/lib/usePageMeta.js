import { useEffect } from "react";

function upsertMeta(selector, attrName, attrValue, content) {
  if (!content) return;
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function usePageMeta({ title, description, image }) {
  useEffect(() => {
    if (title) {
      document.title = title;
      upsertMeta('meta[property="og:title"]', "property", "og:title", title);
    }
    if (description) {
      upsertMeta('meta[name="description"]', "name", "description", description);
      upsertMeta(
        'meta[property="og:description"]',
        "property",
        "og:description",
        description
      );
    }
    if (image) {
      upsertMeta('meta[property="og:image"]', "property", "og:image", image);
    }
  }, [title, description, image]);
}
