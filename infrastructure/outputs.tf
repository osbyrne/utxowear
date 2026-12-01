output "preview_application_audience" {
  description = "Audience tag of the preview Access application."
  value       = cloudflare_zero_trust_access_application.preview.aud
}

output "preview_stripe_webhook_url" {
  description = "Endpoint to register in the Stripe sandbox."
  value       = "https://${var.preview_hostname}${var.stripe_webhook_path}"
}
