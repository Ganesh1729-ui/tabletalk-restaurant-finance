import { z } from "zod";
const scalar = z.union([
  z.string().max(300),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
const name = z
  .string()
  .min(1)
  .max(120)
  .refine((s) => !["__proto__", "prototype", "constructor"].includes(s));
export const filterSchema = z.object({
  field: name,
  op: z.enum([
    "eq",
    "ne",
    "gt",
    "gte",
    "lt",
    "lte",
    "in",
    "not_in",
    "contains",
    "is_blank",
    "not_blank",
  ]),
  value: z.union([scalar, z.array(scalar).max(50)]).optional(),
});
const unit = z.enum(["money", "number", "percent"]);
const calculation = z.object({
  as: name,
  label: name,
  op: z.enum([
    "add",
    "subtract",
    "multiply",
    "divide",
    "percentage",
    "days_between",
  ]),
  left: name,
  right: z.union([name, z.number()]),
  unit: unit.default("number"),
  blankAsZero: z.boolean().default(false),
});
export const querySchema = z.object({
  title: z.string().min(1).max(160),
  sheet: name,
  joins: z
    .array(
      z.object({
        sheet: name,
        on: name,
        target: name,
        fields: z
          .array(z.object({ field: name, as: name }))
          .min(1)
          .max(6),
      }),
    )
    .max(2)
    .default([]),
  derived: z.array(calculation).max(8).default([]),
  transforms: z
    .array(
      z.object({
        as: name,
        label: name,
        field: name,
        op: z.enum(["month", "year", "weekday", "trim", "lowercase"]),
      }),
    )
    .max(6)
    .default([]),
  filters: z.array(filterSchema).max(16).default([]),
  groupBy: z.array(name).max(4).default([]),
  select: z.array(name).max(12).default([]),
  aggregates: z
    .array(
      z.object({
        as: name,
        label: name,
        op: z.enum([
          "sum",
          "avg",
          "median",
          "min",
          "max",
          "count",
          "distinct_count",
        ]),
        field: name.optional(),
        missingAsZero: z.boolean().default(false),
      }),
    )
    .max(8)
    .default([]),
  calculations: z
    .array(calculation.omit({ blankAsZero: true }))
    .max(6)
    .default([]),
  having: z.array(filterSchema).max(6).default([]),
  comparison: z
    .object({
      label: name,
      filters: z.array(filterSchema).min(1).max(10),
      fields: z.array(name).min(1).max(3).optional(),
    })
    .optional(),
  sort: z
    .array(z.object({ field: name, direction: z.enum(["asc", "desc"]) }))
    .max(3)
    .default([]),
  limit: z.number().int().min(1).max(250).default(100),
});
export const analysisSchema = z.object({
  title: z.string().min(1).max(160),
  queries: z.array(querySchema).min(1).max(5),
  notes: z.array(z.string().max(500)).max(6).default([]),
  combinations: z
    .array(
      z.object({
        label: name,
        op: z.enum(["add", "subtract", "divide", "percentage"]),
        left: z.object({ query: z.number().int().min(0).max(4), field: name }),
        right: z.object({ query: z.number().int().min(0).max(4), field: name }),
        unit,
      }),
    )
    .max(4)
    .default([]),
});
export type Query = z.infer<typeof querySchema>;
export type AnalysisPlan = z.infer<typeof analysisSchema>;
export type Filter = z.infer<typeof filterSchema>;
