import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username."),
  password: z.string().min(1, "Enter your password."),
});

export const passwordChangeSchema = z
  .object({
    password: z.string().min(8, "Use at least eight characters."),
    confirm: z.string().min(1, "Confirm the new password."),
  })
  .refine((value) => value.password === value.confirm, {
    message: "The passwords do not match.",
    path: ["confirm"],
  });

export const itemSchema = z.object({
  name: z.string().trim().min(2, "Enter the item name."),
  sku: z.string().trim().optional(),
  barcode: z.string().trim().optional(),
  category: z.string().trim().min(1, "Select a category."),
  unit: z.enum(["pieces", "bags", "kg", "litres", "boxes", "metres"]),
  costPrice: z.coerce.number().min(0, "Enter a valid cost."),
  sellingPrice: z.coerce.number().min(0, "Enter a valid selling price."),
  quantity: z.coerce.number().min(0, "Enter a valid quantity."),
  reorderLevel: z.coerce.number().min(0, "Enter a reorder level."),
  supplier: z.string().trim(),
  shelfLocation: z.string().trim(),
  notes: z.string().trim(),
});

export const workerSchema = z.object({
  displayName: z.string().trim().min(2, "Enter the worker name."),
  username: z.string().trim().min(3, "Enter a username."),
  password: z.string().min(8, "Use at least eight characters."),
});

export const settingsSchema = z.object({
  companyName: z.string().trim().min(2, "Enter the business name."),
  ownerPhone: z.string().trim(),
  currency: z.string().trim().min(3, "Enter a currency code."),
  largeSaleThreshold: z.coerce.number().min(0, "Enter a valid threshold."),
});

export const stockLineSchema = z.object({
  itemId: z.string().min(1, "Select an item."),
  quantity: z.coerce.number().refine((value) => value !== 0, "Enter a quantity other than zero."),
  unitPrice: z.coerce.number().min(0, "Enter a valid unit amount."),
});
