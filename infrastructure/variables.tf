variable "account_id" {
  type        = string
  description = "Cloudflare account that owns the Workers, domains, and Zero Trust organization."
  default     = "7512ee540130ed1366a5034ae53d3c58"
}

variable "preview_hostname" {
  type        = string
  description = "Public hostname of the preview Worker, as routed in wrangler.jsonc."
  default     = "preview.utxowear.com"
}

variable "stripe_webhook_path" {
  type        = string
  description = "Path that Stripe delivers sandbox events to without an Access login."
  default     = "/api/stripe-webhook"
}
