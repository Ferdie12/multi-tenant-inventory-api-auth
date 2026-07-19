# Domain glossary

- **Tenant**: A merchant whose catalog, warehouses, variants, and inventory are isolated from every other merchant.
- **User**: A human identity authenticated by email and password.
- **Tenant membership**: A user's access to one tenant. `OWNER` controls membership changes; `OWNER` and `ADMIN` may list members and manage catalog and inventory resources.
- **Active session**: The latest authenticated token generation for a tenant membership. Issuing a new generation immediately replaces every earlier one.
- **Product**: A tenant-owned catalog item that defines the allowed shape of its variants.
- **Variant schema**: A tenant-defined map of attribute names to string, number, or boolean constraints.
- **Variant**: A sellable SKU whose attributes satisfy its product's variant schema.
- **Warehouse**: A tenant-owned physical stock location.
- **Stock level**: The current quantity of one variant at one warehouse.
- **Warehouse inventory view**: The current stock levels registered at one warehouse, including levels whose quantity has returned to zero.
- **Inventory adjustment**: An immutable record of a quantity change, resulting balance, and optional acting user for bearer-authenticated operations.
- **Archive**: An inactive lifecycle state used instead of hard deletion. Archived resources are hidden from current views, their stock and ledger history remain intact, and their SKU or code stays permanently reserved.
- **Idempotency key**: A tenant-scoped operation key that prevents retried adjustments or transfers from changing stock twice.
