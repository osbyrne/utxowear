# Cloudflare Access protects the preview deployment. Apply this configuration before the first
# `deploy:preview`, so that the hostname is never publicly reachable.
#
# The two applications were created in the dashboard before this configuration existed. The import
# blocks adopt them, so a lost state file is rebuilt the same way. Their policies are replaced by the
# reusable policies below, which belong to this repository alone: other projects in the account
# share the "Cloudflare account members" policy, and changing it here would affect them.
#
# Not managed here: the Zero Trust organization, the Worker and its custom-domain route
# (wrangler.jsonc), and Worker secrets (`wrangler secret put`).

data "cloudflare_zero_trust_access_identity_providers" "all" {
  account_id = var.account_id
}

locals {
  # Login with a Cloudflare account that is a member of this account.
  cloudflare_login_method_ids = [
    for provider in data.cloudflare_zero_trust_access_identity_providers.all.result :
    provider.id if provider.type == "cloudflare"
  ]
}

resource "cloudflare_zero_trust_access_policy" "preview_operators" {
  account_id = var.account_id
  name       = "utxowear preview operators"
  decision   = "allow"

  include = [{
    cloudflare_account_member = { account_id = var.account_id }
  }]
}

resource "cloudflare_zero_trust_access_policy" "preview_stripe_webhook_delivery" {
  account_id = var.account_id
  name       = "utxowear preview Stripe webhook delivery"
  decision   = "bypass"

  include = [{
    everyone = {}
  }]
}

import {
  to = cloudflare_zero_trust_access_application.preview
  id = "accounts/${var.account_id}/925e6658-f5b4-43ba-9064-d3218a03930a"
}

import {
  to = cloudflare_zero_trust_access_application.preview_stripe_webhook
  id = "accounts/${var.account_id}/cd496b62-7b7d-41f3-b480-3141ce06058e"
}

resource "cloudflare_zero_trust_access_application" "preview" {
  account_id                 = var.account_id
  name                       = "utxowear preview"
  type                       = "self_hosted"
  domain                     = var.preview_hostname
  session_duration           = "24h"
  allowed_idps               = local.cloudflare_login_method_ids
  app_launcher_visible       = false
  auto_redirect_to_identity  = false
  enable_binding_cookie      = false
  options_preflight_bypass   = false
  http_only_cookie_attribute = true

  policies = [{
    id         = cloudflare_zero_trust_access_policy.preview_operators.id
    precedence = 1
  }]
}

# The more specific path takes precedence over the application above. The handler still requires
# a valid Stripe signature and a matching sandbox event mode.
resource "cloudflare_zero_trust_access_application" "preview_stripe_webhook" {
  account_id                 = var.account_id
  name                       = "utxowear preview Stripe webhook"
  type                       = "self_hosted"
  domain                     = "${var.preview_hostname}${var.stripe_webhook_path}"
  session_duration           = "24h"
  app_launcher_visible       = false
  auto_redirect_to_identity  = false
  enable_binding_cookie      = false
  options_preflight_bypass   = false
  http_only_cookie_attribute = true

  policies = [{
    id         = cloudflare_zero_trust_access_policy.preview_stripe_webhook_delivery.id
    precedence = 1
  }]
}
