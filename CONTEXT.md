# Domain glossary

- **Tenant**: A merchant whose catalog, warehouses, variants, and inventory are isolated from every other merchant.
- **User**: A human identity authenticated by email and password.
- **Tenant membership**: A user's access to one tenant, including the `OWNER`, `ADMIN`, or `STAFF` role used to derive tenant context.
- **Product**: A tenant-owned catalog item that defines the allowed shape of its variants.
- **Variant schema**: A tenant-defined map of attribute names to string, number, or boolean constraints.
- **Variant**: A sellable SKU whose attributes satisfy its product's variant schema.
- **Warehouse**: A tenant-owned physical stock location.
- **Stock level**: The current quantity of one variant at one warehouse.
- **Inventory adjustment**: An immutable record of a quantity change, resulting balance, and optional acting user for legacy API-key operations.
