# This check formats the Marketplace code before linting it in the Worker build.
#!/usr/bin/env bash
set -euo pipefail

bunx prettier --write \
  src/components/shop \
  src/modules/marketplace \
  src/modules/shop/api.ts \
  src/routes/api.marketplace* \
  src/routes/shop.admin.disputes.tsx \
  src/routes/shop.login.tsx \
  'src/routes/shop.orders.$orderNumber.tsx' \
  src/routes/shop.seller.delivery.tsx \
  src/server.ts

bunx eslint --fix \
  src/components/shop/DeliveryPanel.tsx \
  src/modules/marketplace/delivery-code.ts \
  src/modules/marketplace/delivery-code.test.ts \
  src/routes/shop.admin.disputes.tsx \
  src/routes/shop.login.tsx \
  src/routes/shop.seller.delivery.tsx

bunx eslint --fix --rule '{"@typescript-eslint/no-explicit-any":"off"}' \
  src/modules/marketplace/admin.service.server.ts \
  src/modules/marketplace/delivery.service.server.ts \
  src/modules/marketplace/disputes.service.server.ts \
  src/modules/marketplace/seller.workspace.service.server.ts \
  src/modules/shop/api.ts \
  src/routes/api.marketplace* \
  'src/routes/shop.orders.$orderNumber.tsx' \
  src/server.ts
