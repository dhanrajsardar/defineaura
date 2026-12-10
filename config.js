// Public browser configuration. Use Dodo Payments hosted links for the checkout URLs.
// Keep Supabase service-role and Dodo webhook secrets out of this file.
window.DEFINE_AURA_CONFIG = {
  MONTHLY_CHECKOUT_URL: "",   // $4.99/mo checkout link
  LIFETIME_CHECKOUT_URL: "",  // $49 Lifetime checkout link
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: ""
};
