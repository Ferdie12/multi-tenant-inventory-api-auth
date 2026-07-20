#!/usr/bin/env python3
"""Generate the printable project guide from the current public contract."""

from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "output" / "pdf" / "multi-tenant-inventory-guide.pdf"

NAVY = colors.HexColor("#17324D")
BLUE = colors.HexColor("#1478B8")
PALE_BLUE = colors.HexColor("#EAF4FA")
PALE_GREEN = colors.HexColor("#EAF7F0")
PALE_GRAY = colors.HexColor("#F3F5F7")
TEXT = colors.HexColor("#23384D")
MUTED = colors.HexColor("#5C7285")
BORDER = colors.HexColor("#C8D6E2")


def styles():
    sheet = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "GuideTitle",
            parent=sheet["Title"],
            fontName="Helvetica-Bold",
            fontSize=28,
            leading=34,
            textColor=NAVY,
            alignment=TA_CENTER,
            spaceAfter=8 * mm,
        ),
        "subtitle": ParagraphStyle(
            "GuideSubtitle",
            parent=sheet["Normal"],
            fontName="Helvetica",
            fontSize=13,
            leading=19,
            textColor=MUTED,
            alignment=TA_CENTER,
            spaceAfter=7 * mm,
        ),
        "h1": ParagraphStyle(
            "GuideH1",
            parent=sheet["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=19,
            leading=24,
            textColor=NAVY,
            spaceAfter=5 * mm,
        ),
        "h2": ParagraphStyle(
            "GuideH2",
            parent=sheet["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=13,
            leading=17,
            textColor=BLUE,
            spaceBefore=4 * mm,
            spaceAfter=2 * mm,
        ),
        "body": ParagraphStyle(
            "GuideBody",
            parent=sheet["BodyText"],
            fontName="Helvetica",
            fontSize=9.4,
            leading=14,
            textColor=TEXT,
            spaceAfter=2.4 * mm,
        ),
        "small": ParagraphStyle(
            "GuideSmall",
            parent=sheet["BodyText"],
            fontName="Helvetica",
            fontSize=8.3,
            leading=12,
            textColor=TEXT,
        ),
        "table_header": ParagraphStyle(
            "GuideTableHeader",
            parent=sheet["BodyText"],
            fontName="Helvetica-Bold",
            fontSize=8.3,
            leading=12,
            textColor=colors.white,
        ),
        "code": ParagraphStyle(
            "GuideCode",
            parent=sheet["Code"],
            fontName="Courier",
            fontSize=7.5,
            leading=10.5,
            textColor=TEXT,
            leftIndent=3 * mm,
            rightIndent=3 * mm,
            borderColor=BORDER,
            borderWidth=0.5,
            borderPadding=3 * mm,
            backColor=PALE_GRAY,
            spaceAfter=3 * mm,
        ),
        "callout": ParagraphStyle(
            "GuideCallout",
            parent=sheet["BodyText"],
            fontName="Helvetica",
            fontSize=9,
            leading=14,
            textColor=TEXT,
            borderColor=BLUE,
            borderWidth=0.7,
            borderPadding=3 * mm,
            backColor=PALE_BLUE,
            spaceBefore=2 * mm,
            spaceAfter=4 * mm,
        ),
    }


S = styles()


def p(text, style="body"):
    return Paragraph(text, S[style])


def bullet(text):
    return p(f"- {text}")


def code(text):
    escaped = (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\n", "<br/>")
        .replace(" ", "&nbsp;")
    )
    return Paragraph(escaped, S["code"])


def table(rows, widths, header=True):
    converted = [
        [
            Paragraph(str(cell), S["table_header" if header and row_index == 0 else "small"])
            for cell in row
        ]
        for row_index, row in enumerate(rows)
    ]
    result = Table(converted, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    commands = [
        ("GRID", (0, 0), (-1, -1), 0.45, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("ROWBACKGROUNDS", (0, 1 if header else 0), (-1, -1), [colors.white, PALE_GRAY]),
    ]
    if header:
        commands.extend(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ]
        )
    result.setStyle(TableStyle(commands))
    return result


def page_chrome(canvas, document):
    canvas.saveState()
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.4)
    canvas.line(18 * mm, 16 * mm, A4[0] - 18 * mm, 16 * mm)
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 10 * mm, "Multi-tenant Inventory API")
    canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {document.page}")
    canvas.restoreState()


def build():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    document = SimpleDocTemplate(
        str(OUTPUT),
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=19 * mm,
        bottomMargin=22 * mm,
        title="Multi-tenant Inventory API Guide",
        author="Multi-tenant Inventory API project",
        subject="Current setup, API contract, Postman, and verification guide",
    )
    story = []

    story.extend(
        [
            Spacer(1, 28 * mm),
            p("Multi-tenant Inventory API", "title"),
            p("Running, testing, API contract, and reviewer guide", "subtitle"),
            table(
                [
                    ["Runtime", "Data", "Validation", "Documentation"],
                    ["Node.js 22 + Express 5", "Prisma + PostgreSQL + Redis", "Joi + HTTP tests", "OpenAPI + Postman + PDF"],
                ],
                [39 * mm, 44 * mm, 38 * mm, 40 * mm],
            ),
            Spacer(1, 10 * mm),
            p(
                "A REST-only inventory backend with strict TypeScript, tenant memberships, dynamic product variants, warehouse stock, atomic adjustments and transfers, archive-safe history, idempotency, server-side search, and latest-login-wins bearer sessions.",
                "callout",
            ),
            Spacer(1, 20 * mm),
            p("Updated 20 July 2026", "subtitle"),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("1. Setup and runtime", "h1"),
            p("Prerequisites", "h2"),
            bullet("Node.js 22 or newer and npm."),
            bullet("PostgreSQL with separate application and test databases."),
            bullet("Redis available through one explicit REDIS_URL."),
            bullet("Postman is optional for the guided API demonstration."),
            p("Create databases", "h2"),
            code("createdb -U postgres inventory\ncreatedb -U postgres inventory_test"),
            p("Configure .env", "h2"),
            code(
                'DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/inventory?schema=public"\n'
                'TEST_DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/inventory_test?schema=public"\n'
                'REDIS_URL="redis://localhost:6379/0"\nPORT=3000\nTRUST_PROXY=0\n'
                'AUTH_TOKEN_SECRET="64_HEXADECIMAL_CHARACTERS"\nAUTH_TOKEN_TTL_SECONDS=3600'
            ),
            p(
                "TEST_DATABASE_URL must identify a different database whose name contains test. The test guard refuses to clear DATABASE_URL. Production rejects the public development token secret and requires 32 random bytes encoded as 64 hexadecimal characters.",
                "callout",
            ),
            p("Install, migrate, verify, and run", "h2"),
            code(
                "npm install\nnpm run db:generate\nnpm run db:migrate\nnpm run db:migrate:test\n"
                "npm test\nnpm run typecheck\nnpm run build\nnpm run dev"
            ),
            p("Health endpoints", "h2"),
            bullet("GET /health and GET /health/live report process liveness without dependency probes."),
            bullet("GET /health/ready checks PostgreSQL and Redis and returns a generic 503 when unavailable."),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("2. Authentication, roles, and sessions", "h1"),
            p("Bearer-only protected API", "h2"),
            p(
                "POST /auth/register atomically creates a User, Tenant, OWNER membership, and first active session. POST /auth/login accepts email and password. GET /auth/me returns the active user, tenant, and role.",
            ),
            code(
                "curl -X POST http://localhost:3000/auth/register \\\n"
                "  -H 'content-type: application/json' \\\n"
                "  -d '{\"tenantName\":\"Acme\",\"name\":\"Owner\",\"email\":\"owner@example.com\",\"password\":\"Correct horse battery staple!\"}'"
            ),
            p(
                "Protected routes accept Authorization: Bearer ACCESS_TOKEN only. The earlier x-tenant-api-key compatibility path is retired because it cannot represent user identity, role authorization, membership revocation, or session replacement. See ADR 0002.",
                "callout",
            ),
            p("Role matrix", "h2"),
            table(
                [
                    ["Capability", "OWNER", "ADMIN"],
                    ["Catalog and inventory reads", "Yes", "Yes"],
                    ["Catalog, warehouse, and stock writes", "Yes", "Yes"],
                    ["List tenant members", "Yes", "Yes"],
                    ["Create, update, or remove ADMIN members", "Yes", "No"],
                ],
                [91 * mm, 34 * mm, 34 * mm],
            ),
            p("Latest login wins", "h2"),
            bullet("Registration establishes the first session generation."),
            bullet("Every successful login atomically advances the membership generation."),
            bullet("Earlier valid tokens return 401 SESSION_REPLACED."),
            bullet("Membership removal immediately revokes authorization."),
            p("Password policy", "h2"),
            p(
                "New passwords use 9-128 Unicode characters, require an uppercase letter and punctuation or symbol, and reject control characters. Login remains backward-compatible with legacy password values and upgrades legacy hashes after a successful login.",
            ),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("3. Architecture and tenant boundary", "h1"),
            p(
                "Bearer middleware verifies the current membership and derives userId, tenantId, and role. Clients never provide the authoritative tenantId. Every tenant-owned service query includes tenant context, and compound foreign keys protect cross-tenant relationships in PostgreSQL.",
                "callout",
            ),
            p("Request flow", "h2"),
            table(
                [
                    ["Layer", "Responsibility"],
                    ["Route", "Maps method and path; applies bearer and role middleware."],
                    ["Controller", "Validates Joi input and formats the response envelope."],
                    ["Service", "Applies tenant-scoped domain rules and transactions."],
                    ["Prisma/PostgreSQL", "Provides constraints, compound ownership, and durable transactions."],
                    ["Redis", "Shares rate-limit counters and participates in readiness."],
                ],
                [42 * mm, 117 * mm],
            ),
            p("Domain model", "h2"),
            table(
                [
                    ["Entity", "Purpose"],
                    ["TenantMembership", "Links one User to one Tenant with OWNER or ADMIN role and session generation."],
                    ["Product", "Defines a merchant-owned SKU and dynamic variant schema."],
                    ["ProductVariant", "Sellable SKU whose attributes satisfy its Product schema."],
                    ["Warehouse", "Tenant-owned physical inventory location."],
                    ["StockLevel", "Current non-negative balance per tenant, variant, and warehouse."],
                    ["InventoryAdjustment", "Immutable delta, balance-after value, reason, actor, and idempotency key."],
                    ["StockTransfer", "Atomic same-variant movement between two Warehouses."],
                    ["AuditEvent", "Tenant-scoped create, update, and archive audit record."],
                ],
                [45 * mm, 114 * mm],
            ),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("4. Catalog, variants, archive, and search", "h1"),
            p("Dynamic variants", "h2"),
            p(
                "A Product defines merchant-controlled string, number, and boolean attribute rules. Joi validates the schema definition, and each Variant payload must satisfy the active Product schema. Schema updates are rejected with 409 SCHEMA_INCOMPATIBLE when an existing Variant would become invalid.",
            ),
            code(
                "POST /products\nAuthorization: Bearer ACCESS_TOKEN\nContent-Type: application/json\n\n"
                "{\n  \"name\": \"Phone\",\n  \"sku\": \"PHONE\",\n  \"variantSchema\": {\n"
                "    \"color\": {\"type\": \"string\", \"required\": true, \"values\": [\"black\", \"white\"]},\n"
                "    \"storage\": {\"type\": \"number\", \"required\": true, \"min\": 128, \"max\": 512}\n  }\n}"
            ),
            p("Archive lifecycle", "h2"),
            bullet("DELETE archives Products, Variants, and Warehouses instead of hard-deleting history."),
            bullet("Positive stock blocks archive with 409; zero stock permits a 204 transition."),
            bullet("Archived resources leave current views but adjustment and transfer history remains readable."),
            bullet("Product SKUs, Variant SKUs, and Warehouse codes remain permanently reserved."),
            p("Optimistic updates", "h2"),
            p(
                "PATCH Product, Variant, and Warehouse requests include version. A stale version returns 409 CONCURRENT_MODIFICATION, preventing silent overwrites.",
            ),
            p("Server-side search", "h2"),
            bullet("GET /products searches Product name, Product SKU, and active Variant SKU."),
            bullet("GET /warehouses searches Warehouse name and code."),
            bullet("GET /warehouses/:warehouseId/inventory searches Product name/SKU and Variant SKU."),
            bullet("Search is trimmed, case-insensitive, partial, tenant-isolated, and paginated after filtering."),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("5. Stock adjustments and transfers", "h1"),
            p(
                "Stock changes run in serializable transactions with guarded conditional updates. Negative balances and PostgreSQL integer overflow are rejected before immutable history is written.",
                "callout",
            ),
            p("Required idempotency", "h2"),
            p(
                "POST /inventory/adjustments and POST /inventory/transfers require Idempotency-Key. Repeating the same key and payload returns the original operation without changing stock. Reusing the key with another payload returns 409 IDEMPOTENCY_CONFLICT.",
            ),
            p("Opening-stock adjustment", "h2"),
            code(
                "curl -X POST http://localhost:3000/inventory/adjustments \\\n"
                "  -H 'content-type: application/json' \\\n"
                "  -H 'authorization: Bearer ACCESS_TOKEN' \\\n"
                "  -H 'idempotency-key: opening-stock-001' \\\n"
                "  -d '{\"variantId\":\"VARIANT_ID\",\"warehouseId\":\"WAREHOUSE_ID\",\"delta\":10,\"reason\":\"opening stock\"}'"
            ),
            p("Warehouse transfer", "h2"),
            code(
                "curl -X POST http://localhost:3000/inventory/transfers \\\n"
                "  -H 'content-type: application/json' \\\n"
                "  -H 'authorization: Bearer ACCESS_TOKEN' \\\n"
                "  -H 'idempotency-key: rebalance-001' \\\n"
                "  -d '{\"variantId\":\"VARIANT_ID\",\"sourceWarehouseId\":\"JAKARTA_ID\",\"targetWarehouseId\":\"BANDUNG_ID\",\"quantity\":4,\"reason\":\"rebalancing\"}'"
            ),
            p("Atomicity guarantees", "h2"),
            bullet("Adjustment updates one StockLevel and writes one ledger entry in the same transaction."),
            bullet("Transfer debits the source, credits the target, stores one transfer, and writes paired ledger entries atomically."),
            bullet("Concurrent withdrawals cannot overdraw stock."),
            bullet("Bearer-authenticated writes retain performedByUserId for audit identity."),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("6. Warehouse inventory and Postman", "h1"),
            p("Warehouse-oriented current view", "h2"),
            p(
                "GET /warehouses/:warehouseId/inventory returns Warehouse identity, totalQuantity across all filtered pages, and paginated Product/Variant Stock Levels. Registered zero balances remain visible; Variants never stocked there are not synthesized. Archived or cross-tenant Warehouses return 404.",
            ),
            p("Postman click-through", "h2"),
            p(
                "Import output/postman/multi-tenant-inventory.postman_collection.json, start the API, and run the collection in its existing order. Scripts capture access tokens and resource IDs automatically. Each run uses a unique suffix and idempotency keys.",
            ),
            table(
                [
                    ["Stage", "What it proves"],
                    ["Smoke and auth", "Liveness, registration, login, /auth/me, bearer rejection."],
                    ["Catalog and Warehouses", "Dynamic schema, Variant validation, two Warehouses."],
                    ["Inventory happy path", "Adjustment, transfer, current stock, summary, history."],
                    ["Business errors", "Validation, insufficient stock, idempotency, same-Warehouse transfer."],
                    ["Tenant isolation", "A second Tenant cannot read or mutate the first Tenant's resources."],
                ],
                [53 * mm, 106 * mm],
            ),
            p("Saved examples", "h2"),
            bullet("Every Postman request has a saved response example for its asserted status."),
            bullet("Opening an Example does not run scripts; use Send or Run collection to populate variables."),
            bullet("Collection variables are refreshed even when an active environment defines the same key."),
            p("Response envelopes", "h2"),
            code(
                "// Success\n{\"status\":\"ok\",\"message\":\"Product created successfully\",\"data\":{...}}\n\n"
                "// Error\n{\"status\":\"error\",\"message\":\"Request validation failed\",\"errors\":[\"sku is required\"]}"
            ),
            PageBreak(),
        ]
    )

    story.extend(
        [
            p("7. OpenAPI, verification, and submission", "h1"),
            p("OpenAPI and Swagger", "h2"),
            bullet("Swagger UI: http://localhost:3000/docs"),
            bullet("OpenAPI 3.1 JSON: http://localhost:3000/openapi.json"),
            bullet("All operations have one domain tag and a unique stable operationId."),
            bullet("Schemas cover accepted input, success/pagination envelopes, domain data, and shared errors."),
            bullet("Status contracts cover validation, bearer authentication, roles, not-found, conflict, throttling, and dependency failure."),
            p("Verification packet", "h2"),
            code(
                "npm run db:generate\nnpm run db:migrate:test\nnpm test\nnpm run typecheck\n"
                "npm run build\nnpx prisma validate\nnpm audit --omit=dev\nnpm run postman:generate"
            ),
            p("Submission artifacts", "h2"),
            table(
                [
                    ["Artifact", "Purpose"],
                    ["README.md", "Primary setup, public contract, endpoint, and behavior reference."],
                    ["docs/architecture-report.md", "Architecture decisions, trade-offs, testing, and AI disclosure."],
                    ["docs/adr/", "Session-generation and bearer-only authentication decisions."],
                    ["docs/running-and-testing-guide.md", "Readable setup and demonstration source."],
                    ["output/pdf/multi-tenant-inventory-guide.pdf", "This printable reviewer guide."],
                    ["output/postman/*.json", "Executable REST workflow and saved examples."],
                ],
                [67 * mm, 92 * mm],
            ),
            p("AI-assisted development disclosure", "h2"),
            p(
                "AI tools assisted with boilerplate, query review, documentation, and test suggestions. Generated work was reviewed against tenant isolation and atomic stock rules, simplified into route-controller-validation-service layers, and verified through HTTP integration tests. No generated code is treated as trusted without review and tests.",
            ),
        ]
    )

    document.build(story, onFirstPage=page_chrome, onLaterPages=page_chrome)


if __name__ == "__main__":
    build()
    print(OUTPUT)
