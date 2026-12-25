import { createCn } from "cn/config";

/**
 * Joins class names and resolves Tailwind conflicts. Our custom `text-meta` size (globals.css)
 * must be declared here, or it is mistaken for a colour and removes the real text colour.
 */
export const cn = createCn({
  extend: { classGroups: { "font-size": [{ text: ["meta"] }] } },
});
