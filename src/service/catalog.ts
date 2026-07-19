import { prisma } from "../application/database";
import { HttpError } from "../error/response-error";
import { buildPagination } from "../validation/common";
import { validateVariantAttributes } from "../validation/variant";
import { serializableTransaction } from "../application/transaction";
import { writeAudit } from "./audit";
import type { Prisma } from "@prisma/client";
import type {
  ProductInput,
  ProductQuery,
  ProductUpdateInput,
  VariantInput,
  VariantUpdateInput,
} from "../validation/catalog";
import type { VariantSchema } from "../types/domain";

const activeProduct = { archivedAt: null };
const activeVariant = { archivedAt: null };

function conflict(message: string, code?: string): HttpError {
  return new HttpError(409, message, undefined, code);
}

function requireVersion(version?: number): { version?: number } {
  return version === undefined ? {} : { version };
}

export async function createProduct(
  tenantId: string,
  data: ProductInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const product = await tx.product.create({
      data: { ...data, tenantId, variantSchema: data.variantSchema as Prisma.InputJsonValue },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "CREATE",
      resourceType: "Product",
      resourceId: product.id,
      after: { name: product.name, sku: product.sku },
    });
    return product;
  });
}

export async function listProducts(
  tenantId: string,
  { page, limit, search }: ProductQuery,
) {
  const where: Prisma.ProductWhereInput = {
    tenantId,
    ...activeProduct,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { sku: { contains: search, mode: "insensitive" } },
            {
              variants: {
                some: {
                  ...activeVariant,
                  sku: { contains: search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
  };
  const skip = (page - 1) * limit;
  const [items, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      include: { variants: { where: activeVariant } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip,
      take: limit,
    }),
    prisma.product.count({ where }),
  ]);
  return { items, pagination: buildPagination(page, limit, total) };
}

export async function getProduct(tenantId: string, productId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
    include: { variants: { where: activeVariant } },
  });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

export async function updateProduct(
  tenantId: string,
  productId: string,
  input: ProductUpdateInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, tenantId, ...activeProduct },
      include: { variants: { where: activeVariant } },
    });
    if (!product) throw new HttpError(404, "Product not found");

    const nextSchema = (input.variantSchema ?? product.variantSchema) as VariantSchema;
    if (input.variantSchema) {
      for (const variant of product.variants) {
        try {
          validateVariantAttributes(nextSchema, variant.attributes as Record<string, unknown>);
        } catch (error) {
          throw conflict(
            "Product schema is incompatible with existing variants",
            "SCHEMA_INCOMPATIBLE",
          );
        }
      }
    }

    const updated = await tx.product.updateMany({
      where: {
        id: productId,
        tenantId,
        ...activeProduct,
        ...requireVersion(input.version),
      },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.sku === undefined ? {} : { sku: input.sku }),
        ...(input.variantSchema === undefined
          ? {}
          : { variantSchema: input.variantSchema as Prisma.InputJsonValue }),
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1)
      throw conflict(
        "Product was modified by another request",
        "CONCURRENT_MODIFICATION",
      );
    const result = await tx.product.findUnique({
      where: { id_tenantId: { id: productId, tenantId } },
      include: { variants: { where: activeVariant } },
    });
    if (!result) throw new HttpError(404, "Product not found");
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "UPDATE",
      resourceType: "Product",
      resourceId: productId,
      before: {
        name: product.name,
        sku: product.sku,
        version: product.version,
      },
      after: { name: result.name, sku: result.sku, version: result.version },
    });
    return result;
  });
}

export async function archiveProduct(tenantId: string, productId: string, actorUserId: string) {
  return serializableTransaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, tenantId, ...activeProduct },
      include: {
        variants: { where: activeVariant, include: { stockLevels: true } },
      },
    });
    if (!product) throw new HttpError(404, "Product not found");
    const stock = product.variants.reduce(
      (total, variant) =>
        total +
        variant.stockLevels.reduce((sum, level) => sum + level.quantity, 0),
      0,
    );
    if (stock > 0)
      throw conflict("Product still contains stock", "PRODUCT_HAS_STOCK");
    await tx.productVariant.updateMany({
      where: { productId, tenantId, ...activeVariant },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
    await tx.product.update({
      where: { id_tenantId: { id: productId, tenantId } },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "ARCHIVE",
      resourceType: "Product",
      resourceId: productId,
      before: { archivedAt: null },
      after: { archivedAt: "set" },
    });
  });
}

export async function createVariant(
  tenantId: string,
  productId: string,
  input: VariantInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, tenantId, ...activeProduct },
    });
    if (!product) throw new HttpError(404, "Product not found");
    const attributes = validateVariantAttributes(
      product.variantSchema as VariantSchema,
      input.attributes,
    );
    const variant = await tx.productVariant.create({
      data: { tenantId, productId: product.id, sku: input.sku, attributes: attributes as Prisma.InputJsonValue },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "CREATE",
      resourceType: "ProductVariant",
      resourceId: variant.id,
      after: { productId, sku: variant.sku },
    });
    return variant;
  });
}

async function requireProduct(tenantId: string, productId: string) {
  const product = await prisma.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
  });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

export async function listVariants(tenantId: string, productId: string) {
  await requireProduct(tenantId, productId);
  return prisma.productVariant.findMany({
    where: { tenantId, productId, ...activeVariant },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function getVariant(tenantId: string, productId: string, variantId: string) {
  await requireProduct(tenantId, productId);
  const variant = await prisma.productVariant.findFirst({
    where: { id: variantId, productId, tenantId, ...activeVariant },
  });
  if (!variant) throw new HttpError(404, "Variant not found");
  return variant;
}

export async function updateVariant(
  tenantId: string,
  productId: string,
  variantId: string,
  input: VariantUpdateInput,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, tenantId, ...activeProduct },
    });
    if (!product) throw new HttpError(404, "Product not found");
    const variant = await tx.productVariant.findFirst({
      where: { id: variantId, productId, tenantId, ...activeVariant },
    });
    if (!variant) throw new HttpError(404, "Variant not found");
    const attributes =
      input.attributes === undefined
        ? variant.attributes
        : validateVariantAttributes(product.variantSchema as VariantSchema, input.attributes);
    const updateResult = await tx.productVariant.updateMany({
      where: {
        id: variantId,
        productId,
        tenantId,
        ...activeVariant,
        ...requireVersion(input.version),
      },
      data: {
        ...(input.sku === undefined ? {} : { sku: input.sku }),
        attributes: attributes as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
    if (updateResult.count !== 1)
      throw conflict(
        "Variant was modified by another request",
        "CONCURRENT_MODIFICATION",
      );
    const result = await tx.productVariant.findUnique({
      where: { id_tenantId: { id: variantId, tenantId } },
    });
    if (!result) throw new HttpError(404, "Variant not found");
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "UPDATE",
      resourceType: "ProductVariant",
      resourceId: variantId,
      before: {
        sku: variant.sku,
        attributes: variant.attributes,
        version: variant.version,
      },
      after: {
        sku: result.sku,
        attributes: result.attributes,
        version: result.version,
      },
    });
    return result;
  });
}

export async function archiveVariant(
  tenantId: string,
  productId: string,
  variantId: string,
  actorUserId: string,
) {
  return serializableTransaction(async (tx) => {
    await requireProductInTransaction(tx, tenantId, productId);
    const variant = await tx.productVariant.findFirst({
      where: { id: variantId, productId, tenantId, ...activeVariant },
      include: { stockLevels: true },
    });
    if (!variant) throw new HttpError(404, "Variant not found");
    const stock = variant.stockLevels.reduce(
      (total, level) => total + level.quantity,
      0,
    );
    if (stock > 0)
      throw conflict("Variant still contains stock", "VARIANT_HAS_STOCK");
    await tx.productVariant.update({
      where: { id_tenantId: { id: variantId, tenantId } },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, {
      tenantId,
      actorUserId,
      action: "ARCHIVE",
      resourceType: "ProductVariant",
      resourceId: variantId,
      before: { archivedAt: null },
      after: { archivedAt: "set" },
    });
  });
}

async function requireProductInTransaction(
  tx: Prisma.TransactionClient,
  tenantId: string,
  productId: string,
) {
  const product = await tx.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
    select: { id: true },
  });
  if (!product) throw new HttpError(404, "Product not found");
}
