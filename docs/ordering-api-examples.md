# Ordering API examples

Run the setup/development commands in the root README first. These PowerShell examples use the public local demo token; the server maps it to Odyssey Kitchen. Swap the token for `demo-restaurant-two` to use Harbour Bowl. IDs from another restaurant do not grant permission.

```powershell
$apiBase = 'http://localhost:8787/api'
$demoHeaders = @{ Authorization = 'Bearer demo-restaurant-one' }
$restaurant = Invoke-RestMethod "$apiBase/restaurant" -Headers $demoHeaders
$settings = Invoke-RestMethod "$apiBase/settings" -Headers $demoHeaders
$menu = Invoke-RestMethod "$apiBase/menu" -Headers $demoHeaders
$customers = Invoke-RestMethod "$apiBase/customers" -Headers $demoHeaders

# Exact patch: pickup fields remain unchanged. The observed version is mandatory.
$settingsBody = @{
  expectedVersion = $settings.version
  patch = @{ deliveryMinimumSubtotalCents = 2000; deliveryFeeCents = 350 }
} | ConvertTo-Json -Depth 8
Invoke-RestMethod "$apiBase/settings" -Method Patch -Headers $demoHeaders -ContentType 'application/json' -Body $settingsBody

# Validity depends on current settings and local opening hours.
$quoteBody = @{
  customerId = $customers[0].id
  fulfillment = 'pickup'
  items = @(@{ menuItemId = $menu[0].id; quantity = 2 })
} | ConvertTo-Json -Depth 8
$quote = Invoke-RestMethod "$apiBase/quotes" -Method Post -Headers $demoHeaders -ContentType 'application/json' -Body $quoteBody
$submitBody = @{
  quoteId = $quote.id
  idempotencyKey = [guid]::NewGuid().ToString()
} | ConvertTo-Json
$order = Invoke-RestMethod "$apiBase/orders" -Method Post -Headers $demoHeaders -ContentType 'application/json' -Body $submitBody

# Reuse precisely this submission body to retrieve the original order.
Invoke-RestMethod "$apiBase/orders" -Method Post -Headers $demoHeaders -ContentType 'application/json' -Body $submitBody
Invoke-RestMethod "$apiBase/orders/$($order.id)" -Headers $demoHeaders

$actionBody = @{ expectedVersion = $order.version; action = 'cancel' } | ConvertTo-Json
Invoke-RestMethod "$apiBase/orders/$($order.id)/actions" -Method Post -Headers $demoHeaders -ContentType 'application/json' -Body $actionBody
```

Additional manual operations use POST `/api/menu` with `{name, description, priceCents, available}`, PATCH `/api/menu/{id}` with `{expectedVersion, patch}`, POST `/api/customers` with `{name, email}`, and GET `/api/customers/{id}`. Read the generated `/openapi.json` for exact schemas. Money is integer cents; server prices and totals are authoritative. Duplicate menu item lines are rejected.

On `VERSION_CONFLICT`, reload the entity and review before resubmitting its current version. On `QUOTE_CHANGED`, request and review a fresh quote before a new submission; never silently accept the reported new total. On `IDEMPOTENCY_CONFLICT`, the identity belongs to another quote; do not alter an already successful retry's payload. Invalid/ineligible requests preserve order state. See [ordering policy](ordering-policy.md) for lifecycle and time assumptions.

Examples are documentation, not a claim that these particular commands were executed. Test and runtime evidence is recorded separately in the requirements matrix.
