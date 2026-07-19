import { prisma } from "../application/database.js";
import { HttpError } from "../error/response-error.js";
import { buildPagination } from "../validation/common.js";
import { validateVariantAttributes } from "../validation/variant.js";

const activeProduct = { archivedAt: null };
const activeVariant = { archivedAt: null };

function conflict(message, code) {
  return new HttpError(409, message, undefined, code);
}

function requireVersion(version) {
  return version === undefined ? {} : { version };
}

export async function createProduct(tenantId, data) {
  return prisma.product.create({ data: { ...data, tenantId } });
}

export async function listProducts(tenantId, { page, limit }) {
  const where = { tenantId, ...activeProduct };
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

export async function getProduct(tenantId, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
    include: { variants: { where: activeVariant } },
  });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

export async function updateProduct(tenantId, productId, input) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: productId, tenantId, ...activeProduct },
      include: { variants: { where: activeVariant } },
    });
    if (!product) throw new HttpError(404, "Product not found");

    const nextSchema = input.variantSchema ?? product.variantSchema;
    if (input.variantSchema) {
      for (const variant of product.variants) {
        try {
          validateVariantAttributes(nextSchema, variant.attributes);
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
          : { variantSchema: input.variantSchema }),
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1)
      throw conflict(
        "Product was modified by another request",
        "CONCURRENT_MODIFICATION",
      );
    return tx.product.findUnique({
      where: { id: productId },
      include: { variants: { where: activeVariant } },
    });
  });
}

export async function archiveProduct(tenantId, productId) {
  return prisma.$transaction(async (tx) => {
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
      where: { id: productId },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
  });
}

export async function createVariant(tenantId, productId, input) {
  const product = await prisma.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
  });
  if (!product) throw new HttpError(404, "Product not found");
  const attributes = validateVariantAttributes(
    product.variantSchema,
    input.attributes,
  );
  return prisma.productVariant.create({
    data: { tenantId, productId: product.id, sku: input.sku, attributes },
  });
}

async function requireProduct(tenantId, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
  });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

export async function listVariants(tenantId, productId) {
  await requireProduct(tenantId, productId);
  return prisma.productVariant.findMany({
    where: { tenantId, productId, ...activeVariant },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function getVariant(tenantId, productId, variantId) {
  await requireProduct(tenantId, productId);
  const variant = await prisma.productVariant.findFirst({
    where: { id: variantId, productId, tenantId, ...activeVariant },
  });
  if (!variant) throw new HttpError(404, "Variant not found");
  return variant;
}

export async function updateVariant(tenantId, productId, variantId, input) {
  return prisma.$transaction(async (tx) => {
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
        : validateVariantAttributes(product.variantSchema, input.attributes);
    const result = await tx.productVariant.updateMany({
      where: {
        id: variantId,
        productId,
        tenantId,
        ...activeVariant,
        ...requireVersion(input.version),
      },
      data: {
        ...(input.sku === undefined ? {} : { sku: input.sku }),
        attributes,
        version: { increment: 1 },
      },
    });
    if (result.count !== 1)
      throw conflict(
        "Variant was modified by another request",
        "CONCURRENT_MODIFICATION",
      );
    return tx.productVariant.findUnique({ where: { id: variantId } });
  });
}

export async function archiveVariant(tenantId, productId, variantId) {
  return prisma.$transaction(async (tx) => {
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
      where: { id: variantId },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
  });
}

async function requireProductInTransaction(tx, tenantId, productId) {
  const product = await tx.product.findFirst({
    where: { id: productId, tenantId, ...activeProduct },
    select: { id: true },
  });
  if (!product) throw new HttpError(404, "Product not found");
}
