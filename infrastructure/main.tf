# Credentials come from the CLOUDFLARE_API_TOKEN environment variable. The token needs
# Account: Access: Apps and Policies Edit, Access: Organizations, Identity Providers, and Groups Read,
# and Account Settings Read. Nothing secret is stored in this configuration or its state.
provider "cloudflare" {}
