# Cloudflare Access protects the preview deployment. Apply this configuration before the first
# `deploy:preview`, so that the hostname is never publicly reachable.
#
# Not managed here: the Zero Trust organization (created once in the dashboard), the Worker and its
# custom-domain route (wrangler.jsonc), and Worker secrets (`wrangler secret put`).

resource "cloudflare_zero_trust_access_policy" "preview_operators" {
  account_id = var.account_id
  name       = "Preview operators"
  decision   = "allow"

  include = [{
    cloudflare_account_member = { account_id = var.account_id }
  }]
}

resource "cloudflare_zero_trust_access_policy" "stripe_webhook_delivery" {
  account_id = var.account_id
  name       = "Stripe webhook delivery"
  decision   = "bypass"

  include = [{
    everyone = {}
  }]
}

resource "cloudflare_zero_trust_access_application" "preview" {
  account_id       = var.account_id
  name             = "utxowear preview"
  type             = "self_hosted"
  domain           = var.preview_hostname
  session_duration = "24h"

  policies = [{
    id         = cloudflare_zero_trust_access_policy.preview_operators.id
    precedence = 1
  }]
}

# The more specific path takes precedence over the application above. The handler still requires
# a valid Stripe signature and a matching sandbox event mode.
resource "cloudflare_zero_trust_access_application" "preview_stripe_webhook" {
  account_id       = var.account_id
  name             = "utxowear preview Stripe webhook"
  type             = "self_hosted"
  domain           = "${var.preview_hostname}${var.stripe_webhook_path}"
  session_duration = "24h"

  policies = [{
    id         = cloudflare_zero_trust_access_policy.stripe_webhook_delivery.id
    precedence = 1
  }]
}
